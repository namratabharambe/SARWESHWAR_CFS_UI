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
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { YardMapService } from '../../yard-map.service';
import { buildGateLayer } from '../../gate-layer';
import { PaginationComponent } from 'shared/components/molecules';
import {
  BlockHeatmapRecord,
  EXACT_BLOCK_HEATMAP_DATA,
  EXACT_YARD_CAPACITY_SUMMARY,
  YardCapacitySummary,
} from './utilization-heatmap.models';

@Component({
  selector: 'app-utilization-heatmap',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, PaginationComponent],
  templateUrl: './utilization-heatmap.component.html',
  styleUrls: ['./utilization-heatmap.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UtilizationHeatmapComponent implements AfterViewInit, OnDestroy {
  public readonly back = output<void>();

  public readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('heatmapLeafletMap');
  private map: L.Map | null = null;
  private layerGroup: L.LayerGroup | null = null;
  private readonly gates$ = inject(YardMapService).loadGates();

  // Active Sub Tab: 'heatmap' | 'capacity'
  public readonly activeSubTab = signal<'heatmap' | 'capacity'>('heatmap');

  // View By Selection
  public readonly viewBy = signal<string>('Occupancy Rate');
  public readonly viewByOptions = ['Occupancy Rate', 'Dwell Time', 'Equipment Density', 'Turnover Rate'];

  // Data
  public readonly blockRecords = signal<BlockHeatmapRecord[]>([...EXACT_BLOCK_HEATMAP_DATA]);
  public readonly capacitySummary = signal<YardCapacitySummary>(EXACT_YARD_CAPACITY_SUMMARY);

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
      center: [18.90295, 73.04695],
      zoom: 18,
      zoomControl: false,
      attributionControl: false,
    });

    // High-resolution Google Satellite Tiles
    L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      maxZoom: 22,
      maxNativeZoom: 20,
    }).addTo(this.map);

    this.layerGroup = L.layerGroup().addTo(this.map);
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

    const blocks = this.blockRecords();

    blocks.forEach((b) => {
      const color = this.getColorForPercent(b.occupancyPercent);

      // Polygon layer matching screenshot with dotted/solid border
      const polygon = L.polygon(b.bounds, {
        color: '#ffffff',
        weight: 2,
        dashArray: '4, 4',
        fillColor: color,
        fillOpacity: 0.72,
      });

      // Centered badge matching exact screenshot style
      const labelIcon = L.divIcon({
        className: 'heatmap-block-badge',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;color:#ffffff;text-shadow:0 2px 6px rgba(0,0,0,0.9);pointer-events:none;user-select:none;">
            <span style="font-size:16px;font-weight:900;letter-spacing:0.5px;line-height:1.1;">${b.block}</span>
            <span style="font-size:17px;font-weight:900;line-height:1.2;margin-top:2px;">${b.occupancyPercent}%</span>
          </div>
        `,
        iconSize: [80, 50],
        iconAnchor: [40, 25],
      });

      const marker = L.marker([b.centerLat, b.centerLng], {
        icon: labelIcon,
        interactive: false,
      });

      polygon.on('click', () => {
        this.selectedBlock.set(b);
        this.toastMessage.set(`Block ${b.block}: ${b.occupancyPercent}% Occupancy (${b.occupied}/${b.totalCapacity} slots)`);
        setTimeout(() => this.toastMessage.set(''), 3000);
      });

      polygon.bindTooltip(
        `
        <div style="font-family:sans-serif;font-size:12px;padding:4px 6px;">
          <div style="font-weight:bold;color:#071330;font-size:13px;margin-bottom:3px;">Block ${b.block} (${b.category})</div>
          <div>Occupancy: <b>${b.occupancyPercent}%</b></div>
          <div>Capacity: <b>${b.totalCapacity}</b> slots</div>
          <div>Occupied: <b>${b.occupied}</b> | Available: <b>${b.available}</b></div>
          <div>Blocked / Buffer: <b>${b.blocked}</b></div>
        </div>
        `,
        { direction: 'top', opacity: 0.96 }
      );

      this.layerGroup!.addLayer(polygon);
      this.layerGroup!.addLayer(marker);
    });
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
    const allBounds = L.latLngBounds(
      this.blockRecords().flatMap((b) => b.bounds)
    );
    this.map.fitBounds(allBounds, { padding: [35, 35], maxZoom: 19 });
  }

  public onViewByChange(val: string): void {
    this.viewBy.set(val);
    this.toastMessage.set(`Viewing heatmap by: ${val}`);
    setTimeout(() => this.toastMessage.set(''), 2500);
  }

  public onBack(): void {
    this.back.emit();
  }
}
