import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, effect, inject, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import 'leaflet-rotate'; // map rotation, so this map opens turned like the Yard Map
import { ParkingSlot } from '../../yard-map.models';
import { YARD_VIEW } from '../../yard-map.service';
import { YardZoneRecord, zoneHasSlot, zoneOutlines } from './zone-category-master.models';
import { stackOf } from '../utilization-heatmap/utilization-heatmap.models';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

const esc = (t: string) => t.replace(/[&<>"']/g, '');
const blockOf = (s: ParkingSlot) => (s.block ?? '').trim().toUpperCase();

/**
 * Zone form map: the yard (satellite, turned like the Yard Map) zoomed to the picked blocks. The zone's slots are filled
 * in its colour with the zone boundary around them, other zones are shown dashed, and a click on a slot of a picked
 * block adds or removes its stack (1, 3, 5 ...).
 */
@Component({
  selector: 'app-zone-preview-map',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .map { height: 260px; width: 100%; border-radius: 12px; border: 1px solid #d6e0eb; overflow: hidden; background: #0f172a; z-index: 0; }
      :host ::ng-deep .zp-badge { display: flex; align-items: center; justify-content: center; border-radius: 999px; font: 800 11px/1 Inter, sans-serif; color: #fff; background: rgba(15, 23, 42, 0.75); border: 1.5px solid rgba(255, 255, 255, 0.7); }
      :host ::ng-deep .zp-badge.on { background: #ffcc00; color: #041d3c; border-color: #fff; }
      :host ::ng-deep .zp-stack { font: 900 10px/1 ui-monospace, monospace; color: #fff; text-shadow: 0 0 3px #000, 0 0 2px #000; white-space: nowrap; transform: translate(-50%, -50%); }
    `,
  ],
  template: `<div #map class="map" role="application" [attr.aria-label]="'YARD.ZONE_PREVIEW_ARIA' | translate"></div>`,
})
export class ZonePreviewMapComponent implements AfterViewInit, OnDestroy {
  readonly slots = input<ParkingSlot[]>([]);
  readonly blocks = input<string[]>([]);
  /** Stack numbers of the zone; empty = every stack of the blocks. */
  readonly stacks = input<number[]>([]);
  /** Zone colour ('' = none: the slots are only outlined). */
  readonly color = input<string>('');
  readonly zoneId = input<string>('');
  /** Other zones, drawn dashed so overlaps are visible. */
  readonly otherZones = input<YardZoneRecord[]>([]);
  /** A slot of a picked block was clicked: add / remove its stack. */
  readonly stackToggled = output<number>();

  private readonly el = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private readonly ngZone = inject(NgZone);
  private readonly i18n = inject(LocalizationService);
  private map?: L.Map;
  private layer?: L.LayerGroup;
  private fitted = '';

  constructor() {
    effect(() => this.draw(this.slots(), this.blocks(), this.stacks(), this.color(), this.zoneId(), this.otherZones()));
  }

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      this.map = L.map(this.el().nativeElement, {
        center: YARD_VIEW.center, zoom: YARD_VIEW.zoom, minZoom: 15, maxZoom: 22, attributionControl: false,
        rotate: true, bearing: YARD_VIEW.bearing, rotateControl: false, touchRotate: true,
      } as L.MapOptions);
      L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', { maxZoom: 22, maxNativeZoom: 20 }).addTo(this.map);
      this.layer = L.layerGroup().addTo(this.map);
      this.draw(this.slots(), this.blocks(), this.stacks(), this.color(), this.zoneId(), this.otherZones());
      // The modal animates in, so the container size is only final a moment later.
      setTimeout(() => {
        this.map?.invalidateSize();
        this.fitted = '';
        this.draw(this.slots(), this.blocks(), this.stacks(), this.color(), this.zoneId(), this.otherZones());
      }, 250);
    });
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private draw(slots: ParkingSlot[], blocks: string[], stacks: number[], color: string, zoneId: string, others: YardZoneRecord[]): void {
    if (!this.map || !this.layer) return;
    const layer = this.layer;
    layer.clearLayers();
    const zone = { blocks, stacks };
    const tint = color || '#facc15';
    const chosen = new Set(blocks);
    const focus: L.LatLngExpression[] = [];
    const centers = new Map<string, { lat: number; lng: number; n: number }>();
    const stackCenters = new Map<string, { lat: number; lng: number; n: number }>();
    const drawn = new Set<string>();

    for (const s of slots) {
      if (!s.polygonPoints || s.polygonPoints.length < 3) continue;
      const key = (s.name || s.code || s.id).trim().toLowerCase();
      if (drawn.has(key)) continue;
      drawn.add(key);
      const block = blockOf(s);
      const c = centers.get(block) ?? { lat: 0, lng: 0, n: 0 };
      centers.set(block, { lat: c.lat + s.lat, lng: c.lng + s.lng, n: c.n + 1 });
      const pts = s.polygonPoints.map((p) => [p.lat, p.lng] as [number, number]);

      if (!chosen.has(block)) {
        L.polygon(pts, { color: '#94a3b8', weight: 1, opacity: chosen.size ? 0.45 : 0.9, fillOpacity: 0.08, interactive: false }).addTo(layer);
        continue;
      }
      focus.push(...pts);
      const inZone = zoneHasSlot(zone, s);
      const stack = stackOf(s);
      if (stack != null) {
        const sk = `${block}|${stack}`;
        const sc = stackCenters.get(sk) ?? { lat: 0, lng: 0, n: 0 };
        stackCenters.set(sk, { lat: sc.lat + s.lat, lng: sc.lng + s.lng, n: sc.n + 1 });
      }
      const poly = L.polygon(pts, inZone
        ? { color: tint, weight: 1.5, opacity: 1, fillColor: tint, fillOpacity: 0.55 }
        : { color: '#e2e8f0', weight: 1, opacity: 0.9, fillColor: '#0f172a', fillOpacity: 0.25 }).addTo(layer);
      poly.bindTooltip(
        `<b>${esc(s.name)}</b><br>${esc(this.i18n.translate('YARD.STACK'))} ${stack ?? '—'} · ${esc(this.i18n.translate(inZone ? 'YARD.IN_THIS_ZONE' : 'YARD.NOT_IN_THIS_ZONE'))}${stack != null ? `<br><span style="color:#64748b">${esc(this.i18n.translate(stacks.includes(stack) ? 'YARD.CLICK_TO_REMOVE_STACK' : 'YARD.CLICK_TO_ADD_STACK', { stack }))}</span>` : ''}`,
        { sticky: true, direction: 'top' }
      );
      if (stack != null) poly.on('click', () => this.ngZone.run(() => this.stackToggled.emit(stack)));
    }

    // Other zones: dashed outlines in their colour.
    for (const z of others) {
      if (z.status !== 'Active') continue;
      for (const outline of zoneOutlines(z, slots)) {
        L.polygon(outline.map((p) => [p.lat, p.lng] as [number, number]), { color: z.colorHex || '#64748b', weight: 2, dashArray: '6 5', fill: false, interactive: false }).addTo(layer);
      }
    }

    // This zone's boundary.
    for (const outline of zoneOutlines(zone, slots)) {
      L.polygon(outline.map((p) => [p.lat, p.lng] as [number, number]), { color: tint, weight: 3.5, opacity: 1, fill: false, interactive: false }).addTo(layer);
    }

    // Stack numbers of the picked blocks (click a slot to pick its stack).
    for (const [sk, c] of stackCenters) {
      const stack = sk.split('|')[1];
      L.marker([c.lat / c.n, c.lng / c.n], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="zp-stack">${esc(stack)}</div>` }) }).addTo(layer);
    }

    // Block badges, the picked ones highlighted; the zone ID on the first picked block.
    for (const [block, c] of centers) {
      if (!block) continue;
      const on = chosen.has(block);
      const label = on && block === blocks[0] && zoneId ? `${block} · ${esc(zoneId)}` : block;
      const w = on ? Math.max(26, label.length * 8 + 12) : 20;
      const h = on ? 24 : 20;
      L.marker([c.lat / c.n, c.lng / c.n], { interactive: false, icon: L.divIcon({ className: '', iconSize: [w, h], html: `<div class="zp-badge${on ? ' on' : ''}" style="width:${w}px;height:${h}px">${label}</div>` }) }).addTo(layer);
    }

    // Zoom to the picked blocks when that set changes (a row click does not move the map).
    const key = [...chosen].sort().join(',');
    if (key !== this.fitted) {
      this.fitted = key;
      if (focus.length) this.map.fitBounds(L.latLngBounds(focus), { padding: [20, 20], maxZoom: 21 });
      else this.map.setView(YARD_VIEW.center, YARD_VIEW.zoom - 1);
    }
  }
}
