import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { ParkingSlot } from 'app/features/yard-map/yard-map.models';

export interface GridCell {
  /** The slot's name, e.g. A-12-C-1: exactly one square on the map. */
  id: string;
  row: string;
  bay: string;
  occupied: boolean;
}

const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
const blockOf = (s: ParkingSlot) => (s.block ?? '').toUpperCase();
/** One square on the map = one ground slot. Its id is the slot's own name, e.g. A-12-C-1. */
export const cellId = (s: ParkingSlot): string => (s.name || s.code || s.id || '').trim().toUpperCase();
const isOccupied = (s: ParkingSlot) => s.status === 'occupied' || !!s.tiers?.length;

/** Ground slots of one block from the yard-map slots: one cell per square drawn on the map, in row then bay order. */
export function blockCells(slots: ParkingSlot[], block: string): GridCell[] {
  const m = new Map<string, GridCell>();
  for (const s of slots) {
    if (blockOf(s) !== block || !s.polygonPoints || s.polygonPoints.length < 3) continue;
    const id = cellId(s);
    if (!id || m.has(id)) continue;
    m.set(id, { id, row: String(s.row ?? '').toUpperCase(), bay: String(s.bay ?? ''), occupied: isOccupied(s) });
  }
  return [...m.values()].sort((a, b) => a.row.localeCompare(b.row) || num(a.bay) - num(b.bay) || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/** Block colours of the Yard Map screen, so this map reads the same. */
const BLOCK_COLOR: Record<string, string> = {
  A: '#0072B2', B: '#E69F00', BX: '#E69F00', C: '#009E73', CX: '#009E73', ED: '#009E73', D: '#D55E00', E: '#CC79A7', EX: '#CC79A7', E9: '#CC79A7',
  F: '#56B4E9', '14': '#56B4E9', G: '#F0E442', H: '#7851A9', I: '#5a85b0', HS: '#D55E00',
};
const SELECTED = '#facc15'; // the Yard Map's highlight yellow
/** Angle (deg) of the slot's long edge on screen, kept between -90 and 90 so the name never reads upside down. */
function slotAngle(pts: [number, number][]): number {
  const edge = (a: [number, number], b: [number, number]) => {
    const dx = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
    const dy = -(b[0] - a[0]); // screen y grows downward
    return { len: Math.hypot(dx, dy), deg: (Math.atan2(dy, dx) * 180) / Math.PI };
  };
  const e1 = edge(pts[0], pts[1]);
  const e2 = edge(pts[1], pts[2]);
  let deg = (e1.len >= e2.len ? e1 : e2).deg;
  if (deg > 90) deg -= 180;
  if (deg <= -90) deg += 180;
  return deg;
}
/** Slot names are drawn only from this zoom in; further out they would pile on top of each other. */
const LABEL_ZOOM = 19;

/**
 * The real yard map (satellite) with every block's ground slots drawn as squares. The chosen blocks are highlighted and
 * zoomed to; their squares show empty / occupied / selected, and a click selects or clears one.
 */
@Component({
  selector: 'app-block-map',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .map { height: var(--map-h, 380px); min-height: 320px; width: 100%; border-radius: 12px; border: 1px solid #d6e0eb; overflow: hidden; background: #0f172a; z-index: 0; }
      :host ::ng-deep .blk-badge { display: flex; align-items: center; justify-content: center; border-radius: 999px; font: 800 11px/1 Inter, sans-serif; color: #fff; background: rgba(15, 23, 42, 0.75); border: 1.5px solid rgba(255, 255, 255, 0.7); }
      :host ::ng-deep .slot-lbl { position: absolute; left: 0; top: 0; white-space: nowrap; pointer-events: none; font: 900 8.5px/1 Inter, sans-serif; letter-spacing: -0.2px; color: #fff; text-shadow: 0 0 2px #000, 0 0 2px #000; }
      :host ::ng-deep .slot-lbl.sel { color: #041d3c; text-shadow: none; }
      :host ::ng-deep .no-labels .slot-lbl { display: none; }
      :host ::ng-deep .blk-badge.on { background: #ffcc00; color: #041d3c; border-color: #fff; box-shadow: 0 0 0 3px rgba(255, 204, 0, 0.35); }
    `,
  ],
  template: `<div #map class="map" role="application" aria-label="Yard map with the ground slots of each block"></div>`,
})
export class BlockMapComponent implements AfterViewInit, OnDestroy {
  readonly slots = input<ParkingSlot[]>([]);
  /** Blocks of the rule: highlighted, zoomed to, and clickable. */
  readonly blocks = input<string[]>([]);
  /** Selected ground-slot ids per block. */
  readonly selected = input<Record<string, string[]>>({});
  readonly readonly = input(false);
  /** Slot name -> name of another rule that already holds it; drawn dashed and named in the tooltip. */
  readonly taken = input<Record<string, string>>({});
  readonly toggled = output<{ block: string; id: string }>();

  private readonly el = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private map?: L.Map;
  private layer?: L.LayerGroup;
  private fitted = '';

  constructor() {
    // Redraw whenever the slots, the chosen blocks or the selection change.
    effect(() => { this.taken(); this.draw(this.slots(), this.blocks(), this.selected(), this.readonly()); });
  }

  ngAfterViewInit(): void {
    this.map = L.map(this.el().nativeElement, { center: [18.9031, 73.0466], zoom: 18, minZoom: 15, maxZoom: 22, preferCanvas: true, attributionControl: false });
    L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', { maxZoom: 22, maxNativeZoom: 20 }).addTo(this.map);
    this.layer = L.layerGroup().addTo(this.map);
    const map = this.map;
    const labels = () => map.getContainer().classList.toggle('no-labels', map.getZoom() < LABEL_ZOOM);
    map.on('zoomend', labels);
    labels();
    // The popup animates in, so the container size is only final a moment later.
    setTimeout(() => { this.map?.invalidateSize(); this.fitted = ''; this.draw(this.slots(), this.blocks(), this.selected(), this.readonly()); }, 250);
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private draw(slots: ParkingSlot[], blocks: string[], selected: Record<string, string[]>, readonly: boolean): void {
    if (!this.map || !this.layer) return;
    this.layer.clearLayers();
    const chosen = new Set(blocks);
    const picked = new Set(Object.values(selected).flat());
    const focus: L.LatLngExpression[] = [];
    const centers = new Map<string, { lat: number; lng: number; n: number }>();
    const drawn = new Set<string>();

    for (const s of slots) {
      if (!s.polygonPoints || s.polygonPoints.length < 3) continue;
      const block = blockOf(s);
      const id = cellId(s);
      const pts = s.polygonPoints.map((p) => [p.lat, p.lng] as [number, number]);
      const c = centers.get(block) ?? { lat: 0, lng: 0, n: 0 };
      centers.set(block, { lat: c.lat + s.lat, lng: c.lng + s.lng, n: c.n + 1 });

      const key = (s.name || s.code || s.id).trim().toLowerCase();
      if (drawn.has(key)) continue; // same slot listed twice
      drawn.add(key);
      const color = BLOCK_COLOR[block] ?? '#06b6d4';
      const occ = isOccupied(s);

      // Every block is drawn as on the Yard Map; blocks that are not chosen are a little fainter and not clickable.
      if (!chosen.has(block) || !id) {
        L.polygon(pts, { color, weight: 1.2, opacity: chosen.size ? 0.55 : 0.95, fillColor: color, fillOpacity: occ ? 0.38 : 0.18, interactive: false }).addTo(this.layer);
        continue;
      }
      focus.push(...pts);
      const sel = picked.has(id);
      const other = this.taken()[id];
      const poly = L.polygon(pts, sel
        ? { color: SELECTED, weight: 3, opacity: 1, fillColor: SELECTED, fillOpacity: occ ? 0.55 : 0.8 }
        : { color: other ? '#ffffff' : color, weight: 2.4, opacity: 1, dashArray: other ? '4 3' : undefined, fillColor: color, fillOpacity: occ ? 0.7 : other ? 0.4 : 0.15 }).addTo(this.layer);
      poly.bindTooltip(`${id} · ${occ ? 'occupied' : 'empty'}${sel ? ' · selected' : ''}${other ? ` · allotted to ${other}` : ''}`, { sticky: true, direction: 'top' });
      if (!readonly) poly.on('click', () => this.toggled.emit({ block, id }));
      // The slot's name (e.g. B-9-A) along the slot, as on the Yard Map.
      L.marker([s.lat, s.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="slot-lbl${sel ? ' sel' : ''}" style="transform:translate(-50%,-50%) rotate(${slotAngle(pts)}deg)">${id}</div>` }) }).addTo(this.layer);
    }

    // Block name badges, the chosen ones highlighted.
    for (const [block, c] of centers) {
      if (!block) continue;
      const on = chosen.has(block);
      const size = on ? 26 : 20;
      L.marker([c.lat / c.n, c.lng / c.n], { interactive: false, icon: L.divIcon({ className: '', iconSize: [size, size], html: `<div class="blk-badge${on ? ' on' : ''}" style="width:${size}px;height:${size}px">${block}</div>` }) }).addTo(this.layer);
    }

    // Zoom to the chosen blocks only when that set changes, so a click on a square does not move the map.
    const key = [...chosen].sort().join(',');
    if (key !== this.fitted) {
      this.fitted = key;
      if (focus.length) this.map.fitBounds(L.latLngBounds(focus), { padding: [24, 24], maxZoom: 21 });
      else this.map.setView([18.9031, 73.0466], 18);
    }
  }
}
