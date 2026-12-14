import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import 'leaflet-rotate'; // map rotation, so this map opens turned like the Yard Map
import { ParkingSlot } from 'app/features/yard-map/yard-map.models';
import { YARD_VIEW, YardMapService } from 'app/features/yard-map/yard-map.service';
import { buildGateLayer } from 'app/features/yard-map/gate-layer';
import { MapFullscreenComponent } from 'app/shared/components/atoms/map-fullscreen/map-fullscreen.component';
import { TranslatePipe } from 'shared/pipes';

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
const TAKEN = '#b91c1c'; // edge of a slot another rule holds
const OCCUPIED = '#ef4444'; // a slot holding a container (red, as in the Yard Map legend)

const esc = (t: string) => t.replace(/[<>&"]/g, '');
/** Hover details of a slot: whether it is free, which rule holds it, and the containers in it per tier. */
function slotTip(s: ParkingSlot, id: string, occ: boolean, sel: boolean, rule?: string): string {
  const state = sel ? '<b style="color:#a16207">Selected for this rule</b>'
    : rule ? `<b style="color:${TAKEN}">Assigned to rule “${esc(rule)}”</b><br><span style="color:#64748b">Cannot be selected for this rule</span>`
    : '<b style="color:#047857">Free to select</b>';
  const tiers = (s.tiers ?? []).slice().sort((a, b) => b.tier - a.tier)
    .map((t) => `<div>Tier ${t.tier === 0 ? 'G' : t.tier} · ${esc(t.containerNo)} · ${t.size} ft</div>`).join('');
  const boxes = tiers || (s.containerNumber ? `<div>${esc(s.containerNumber)}</div>` : '');
  // Two separate facts: what is in the slot now (Yard), and whether this rule can take it (Rule).
  const yard = occ ? '<span style="color:#b91c1c">Containers in slot</span>' : '<span style="color:#047857">No containers</span>';
  return `<div style="font:12px/1.45 Inter,sans-serif"><b>${esc(id)}</b><br>Yard: ${yard}<br>Rule: ${state}${boxes ? `<div style="margin-top:4px;font-family:ui-monospace,monospace;font-size:11px">${boxes}</div>` : ''}</div>`;
}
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
/** An angle kept between -90 and 90, so text never reads upside down. */
const upright = (deg: number): number => ((((deg + 90) % 180) + 180) % 180) - 90;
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
  imports: [MapFullscreenComponent, TranslatePipe],
  styles: [
    `
      :host { display: block; }
      .wrap { position: relative; }
      .wrap:fullscreen .map { height: 100%; border-radius: 0; border: 0; }
      .map { height: var(--map-h, 380px); min-height: 320px; width: 100%; border-radius: 12px; border: 1px solid #d6e0eb; overflow: hidden; background: #0f172a; z-index: 0; }
      :host ::ng-deep .blk-badge { display: flex; align-items: center; justify-content: center; border-radius: 999px; font: 800 11px/1 Inter, sans-serif; color: #fff; background: rgba(15, 23, 42, 0.75); border: 1.5px solid rgba(255, 255, 255, 0.7); }
      :host ::ng-deep .slot-lbl { position: absolute; left: 0; top: 0; white-space: nowrap; pointer-events: none; font: 900 8.5px/1 Inter, sans-serif; letter-spacing: -0.2px; color: #fff; text-shadow: 0 0 2px #000, 0 0 2px #000; }
      :host ::ng-deep .slot-lbl.sel { color: #041d3c; text-shadow: none; }
      :host ::ng-deep .no-labels .slot-lbl { display: none; }
      :host ::ng-deep .blk-badge.on { background: #ffcc00; color: #041d3c; border-color: #fff; box-shadow: 0 0 0 3px rgba(255, 204, 0, 0.35); }
    `,
  ],
  template: `<div class="wrap" #wrap><div #map class="map" role="application" [attr.aria-label]="'TASKS.BLOCK_MAP_ARIA' | translate"></div><app-map-fullscreen [target]="wrap" /></div>`,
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
  private readonly gates$ = inject(YardMapService).loadGates();
  private fitted = '';

  constructor() {
    // Redraw whenever the slots, the chosen blocks or the selection change.
    effect(() => { this.taken(); this.draw(this.slots(), this.blocks(), this.selected(), this.readonly()); });
  }

  ngAfterViewInit(): void {
    // Same default view as the Yard Map (turned so Block A is on top, warehouse level).
    this.map = L.map(this.el().nativeElement, { center: YARD_VIEW.center, zoom: YARD_VIEW.zoom, minZoom: 15, maxZoom: 22, preferCanvas: true, attributionControl: false, rotate: true, bearing: YARD_VIEW.bearing, rotateControl: false, touchRotate: true } as L.MapOptions);
    L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', { maxZoom: 22, maxNativeZoom: 20 }).addTo(this.map);
    this.layer = L.layerGroup().addTo(this.map);
    const map = this.map;
    this.gates$.subscribe((g) => this.map === map && buildGateLayer(map, g, LABEL_ZOOM).addTo(map));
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
        L.polygon(pts, { color, weight: 1.2, opacity: chosen.size ? 0.55 : 0.95, fillColor: occ ? OCCUPIED : color, fillOpacity: occ ? 0.45 : 0.18, interactive: false }).addTo(this.layer);
        continue;
      }
      focus.push(...pts);
      const sel = picked.has(id);
      const other = this.taken()[id];
      // Assigned to another rule: grey with a red dashed edge, and it cannot be picked for this rule.
      const locked = !!other && !sel;
      const poly = L.polygon(pts, sel
        ? { color: SELECTED, weight: 3, opacity: 1, fillColor: SELECTED, fillOpacity: occ ? 0.55 : 0.8 }
        : locked
          ? { color: TAKEN, weight: 2.4, opacity: 1, dashArray: '4 3', fillColor: '#64748b', fillOpacity: 0.7 }
          : { color: occ ? OCCUPIED : color, weight: 2.4, opacity: 1, fillColor: occ ? OCCUPIED : color, fillOpacity: occ ? 0.7 : 0.15 }).addTo(this.layer);
      poly.bindTooltip(slotTip(s, id, occ, sel, other), { sticky: true, direction: 'top' });
      if (!readonly && !locked) poly.on('click', () => this.toggled.emit({ block, id }));
      // The slot's name (e.g. B-9-A) along the slot, as on the Yard Map.
      L.marker([s.lat, s.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<div class="slot-lbl${sel ? ' sel' : ''}" style="transform:translate(-50%,-50%) rotate(${upright(slotAngle(pts) + YARD_VIEW.bearing)}deg)">${id}</div>` }) }).addTo(this.layer);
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
      else this.map.setView(YARD_VIEW.center, YARD_VIEW.zoom);
    }
  }
}
