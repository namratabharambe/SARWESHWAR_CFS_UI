import { CommonModule, DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  output,
  signal,
  untracked,
  effect,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { YardMapService } from '../../yard-map.service';
import { buildGateLayer } from '../../gate-layer';
import { PaginationComponent } from 'shared/components/molecules';
import { BlockHeatmapRecord, buildStackHeatmap, summarize } from './utilization-heatmap.models';
import { ZoneStore } from '../zone-category-master/zone-store.service';
import { YARD_VIEW } from '../../yard-map.service';
import 'leaflet-rotate'; // turned like the Yard Map
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

const esc = (t: string) => t.replace(/[&<>"']/g, '');

@Component({
  selector: 'app-utilization-heatmap',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, PaginationComponent, TranslatePipe],
  templateUrl: './utilization-heatmap.component.html',
  styleUrls: ['./utilization-heatmap.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UtilizationHeatmapComponent implements AfterViewInit, OnDestroy {
  public readonly back = output<void>();

  public readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('heatmapLeafletMap');
  private map: L.Map | null = null;
  private layerGroup: L.LayerGroup | null = null;
  private readonly yard = inject(YardMapService);
  private readonly zones = inject(ZoneStore);
  private readonly i18n = inject(LocalizationService);
  private readonly gates$ = this.yard.loadGates();

  // Active Sub Tab: 'heatmap' | 'capacity'
  public readonly activeSubTab = signal<'heatmap' | 'capacity'>('heatmap');

  // View By Selection
  public readonly viewBy = signal<string>('Occupancy Rate');
  public readonly viewByOptions = ['Occupancy Rate', 'Dwell Time', 'Equipment Density', 'Turnover Rate'];

  // Data
  /** One cell per block + stack (A-1, A-3, A-5 ...) from the yard slots; category = the zone the stack is in. */
  public readonly blockRecords = computed<BlockHeatmapRecord[]>(() => {
    this.zones.zones(); // re-read when zones change
    return buildStackHeatmap(this.yard.placedSlots(), (s) => this.zones.zoneOf(s)?.category ?? '');
  });
  public readonly capacitySummary = computed(() => summarize(this.blockRecords()));

  constructor() {
    this.zones.load();
    // Redraw the cells when the slots / containers / zones change.
    effect(() => {
      this.blockRecords();
      untracked(() => {
        const first = !this.fitted && this.blockRecords().length > 0;
        this.renderHeatmapPolygons();
        if (first && this.map) this.recenter();
      });
    });
  }
  private fitted = false;

  // Pagination for Capacity Setup Table
  public readonly currentCapacityPage = signal<number>(1);
  public readonly capacityPageSize = signal<number>(10);
  public readonly pageSizeOptions = [5, 10, 20, 50];

  public readonly paginatedBlockRecords = computed(() => {
    const list = this.blockRecords();
    const p = this.currentCapacityPage();
    const s = this.capacityPageSize();
    const start = (p - 1) * s;
    return list.slice(start, start + s);
  });

  public setCapacityPage(page: number | string): void {
    if (typeof page !== 'number') return;
    this.currentCapacityPage.set(page);
  }

  public onCapacityPageSizeChange(newSize: any): void {
    this.capacityPageSize.set(Number(newSize));
    this.currentCapacityPage.set(1);
  }

  // Selected block for quick details
  public readonly selectedBlock = signal<BlockHeatmapRecord | null>(null);

  // Feedback toast
  public readonly toastMessage = signal<string>('');

  public ngAfterViewInit(): void {
    setTimeout(() => {
      this.initHeatmapMap();
    }, 80);
  }

  public ngOnDestroy(): void {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  public switchSubTab(tab: 'heatmap' | 'capacity'): void {
    this.activeSubTab.set(tab);
    if (tab === 'heatmap') {
      setTimeout(() => {
        if (!this.map) {
          this.initHeatmapMap();
        } else {
          this.map.invalidateSize();
          this.recenter();
        }
      }, 60);
    }
  }

  private initHeatmapMap(): void {
    const el = this.mapContainer()?.nativeElement;
    if (!el) return;

    if (this.map) {
      try {
        this.map.remove();
      } catch (e) {
        // ignore
      }
      this.map = null;
    }

    this.map = L.map(el, {
      center: YARD_VIEW.center,
      zoom: 18,
      zoomControl: false,
      attributionControl: false,
      rotate: true,
      bearing: YARD_VIEW.bearing,
      rotateControl: false,
      touchRotate: true,
    } as L.MapOptions);

    // High-resolution Google Satellite Tiles
    L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      maxZoom: 22,
      maxNativeZoom: 20,
    }).addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);
    this.map.on('zoomend', () => this.syncLabelZoom());
    this.syncLabelZoom();
    const gateMap = this.map;
    this.gates$.subscribe((g) => this.map === gateMap && buildGateLayer(gateMap, g).addTo(gateMap));
    this.renderHeatmapPolygons();

    // Invalidate size to guarantee perfect rendering
    setTimeout(() => {
      this.map?.invalidateSize();
      this.recenter();
    }, 120);
  }

  public renderHeatmapPolygons(): void {
    if (!this.map || !this.layerGroup) return;
    this.layerGroup.clearLayers();

    const cells = this.blockRecords();
    if (cells.length) this.fitted = true;
    const blockCenters = new Map<string, { lat: number; lng: number; n: number }>();

    for (const b of cells) {
      const color = this.getColorForPercent(b.occupancyPercent);
      const c = blockCenters.get(b.block) ?? { lat: 0, lng: 0, n: 0 };
      blockCenters.set(b.block, { lat: c.lat + b.centerLat * b.slots, lng: c.lng + b.centerLng * b.slots, n: c.n + b.slots });

      // One cell per stack (all rows of that stack number), coloured by its occupancy.
      const polygon = L.polygon(b.bounds, { color: '#ffffff', weight: 1.2, opacity: 0.9, fillColor: color, fillOpacity: 0.72 });

      // Stack number and occupancy, shown when zoomed in (the cells are one slot wide).
      const marker = L.marker([b.centerLat, b.centerLng], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          html: `<div class="hm-stack-lbl" style="position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000;pointer-events:none;user-select:none;white-space:nowrap;font-family:ui-monospace,monospace;line-height:1.05;">
              <span style="font-size:11px;font-weight:900;">${b.stack}</span>
              <span style="font-size:9.5px;font-weight:800;">${b.occupancyPercent}%</span>
            </div>`,
        }),
      });

      polygon.on('click', () => {
        this.selectedBlock.set(b);
        this.toastMessage.set(
          this.i18n.translate('YARD.HEATMAP_STACK_TOAST', {
            block: b.block,
            stack: b.stack,
            pct: b.occupancyPercent,
            occupied: b.occupied,
            total: b.totalCapacity,
          })
        );
        setTimeout(() => this.toastMessage.set(''), 3000);
      });

      polygon.bindTooltip(
        `<div style="font-family:sans-serif;font-size:12px;padding:4px 6px;">
          <div style="font-weight:bold;color:#071330;font-size:13px;margin-bottom:3px;">${esc(this.i18n.translate('YARD.BLOCK'))} ${esc(b.block)} · ${esc(this.i18n.translate('YARD.STACK'))} ${b.stack}${b.category ? ` (${esc(b.category)})` : ''}</div>
          <div>${esc(this.i18n.translate('YARD.OCCUPANCY'))}: <b>${b.occupancyPercent}%</b></div>
          <div>${esc(this.i18n.translate('YARD.CAPACITY'))}: <b>${b.totalCapacity}</b> ${esc(this.i18n.translate('YARD.POSITIONS'))} (${b.slots} ${esc(this.i18n.translate('YARD.SLOTS_X_TIERS'))})</div>
          <div>${esc(this.i18n.translate('YARD.OCCUPIED'))}: <b>${b.occupied}</b> | ${esc(this.i18n.translate('YARD.AVAILABLE'))}: <b>${b.available}</b></div>
          <div>${esc(this.i18n.translate('YARD.BLOCKED_BUFFER'))}: <b>${b.blocked}</b></div>
        </div>`,
        { direction: 'top', opacity: 0.96, sticky: true },
      );

      this.layerGroup.addLayer(polygon);
      this.layerGroup.addLayer(marker);
    }

    // Block letter at the middle of each block, at every zoom.
    for (const [block, c] of blockCenters) {
      if (!c.n) continue;
      this.layerGroup.addLayer(
        L.marker([c.lat / c.n, c.lng / c.n], {
          interactive: false,
          zIndexOffset: 500,
          icon: L.divIcon({
            className: '',
            iconSize: [0, 0],
            html: `<div class="hm-block-lbl" style="position:absolute;transform:translate(-50%,-50%);padding:2px 9px;border-radius:999px;background:rgba(15,23,42,.8);border:1.5px solid rgba(255,255,255,.8);color:#fff;font:900 13px/1.2 Inter,sans-serif;white-space:nowrap;pointer-events:none;">${esc(this.i18n.translate('YARD.BLOCK'))} ${esc(block)}</div>`,
          }),
        }),
      );
    }
  }

  /** Stack labels only from this zoom in; further out they would pile on top of each other. */
  private syncLabelZoom(): void {
    const el = this.map?.getContainer();
    if (!el || !this.map) return;
    el.classList.toggle('hm-far', this.map.getZoom() < 19);
  }

  private getColorForPercent(pct: number): string {
    if (pct <= 20) return '#0284c7'; // Blue (Low)
    if (pct <= 40) return '#10b981'; // Green (Moderate)
    if (pct <= 60) return '#eab308'; // Yellow (Medium)
    if (pct <= 80) return '#f97316'; // Orange (High)
    return '#ef4444'; // Red (Critical)
  }

  public zoomIn(): void {
    this.map?.zoomIn();
  }

  public zoomOut(): void {
    this.map?.zoomOut();
  }

  public recenter(): void {
    if (!this.map) return;
    const pts = this.blockRecords().flatMap((b) => b.bounds);
    if (!pts.length) {
      this.map.setView(YARD_VIEW.center, 18);
      return;
    }
    this.map.fitBounds(L.latLngBounds(pts), { padding: [35, 35], maxZoom: 19 });
  }

  public viewByKey(val: string): string {
    switch (val) {
      case 'Occupancy Rate': return 'YARD.OCCUPANCY_RATE';
      case 'Dwell Time': return 'YARD.DWELL_TIME';
      case 'Equipment Density': return 'YARD.EQUIPMENT_DENSITY';
      case 'Turnover Rate': return 'YARD.TURNOVER_RATE';
      default: return val;
    }
  }

  public onViewByChange(val: string): void {
    this.viewBy.set(val);
    this.toastMessage.set(
      this.i18n.translate('YARD.VIEWING_HEATMAP_BY', { view: this.i18n.translate(this.viewByKey(val)) })
    );
    setTimeout(() => this.toastMessage.set(''), 2500);
  }

  public onBack(): void {
    this.back.emit();
  }
}
