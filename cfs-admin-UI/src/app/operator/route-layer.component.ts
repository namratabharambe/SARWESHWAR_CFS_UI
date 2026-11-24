import { Component, DestroyRef, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import * as L from 'leaflet';
import type { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { YardMapService } from 'app/features/yard-map/yard-map.service';
import { LL, Spot, buildGrid, endSpot, findRoute, slotLabel, startPoint, usable } from './yard-routing';

const esc = (t: string) => t.replace(/[<>&"]/g, '');
const pin = (kind: 'Pickup' | 'Destination', label: string, color: string, icon: string) =>
  L.divIcon({ className: 'op-pin-host', iconSize: [0, 0], html: `<div class="op-pin" style="--c:${color}"><b><i class="material-icons">${icon}</i></b><span><em>${kind}</em> ${esc(label)}</span></div>` });
const car = L.divIcon({ className: 'op-pin-host', iconSize: [0, 0], html: '<div class="op-car"></div>' });
/** Slot labels appear from this zoom level (slots are ~5 x 3 m, so they are big enough to read from here). */
const LABEL_ZOOM = 20;

/**
 * Draws the task's route on the real Yard Map's own Leaflet map, so it pans and zooms with the map:
 *  - a Pickup pin and a Destination pin, labelled with the exact yard slot (e.g. "Pickup B-25-F"),
 *  - the route from pickup to destination along the yard aisles (gates at their real Gate In / Gate Out spot), with direction arrows,
 *  - the stacker marker for the current step,
 *  - when zoomed in, a Block-Bay-Row label (C-27-A) on every slot square, with the two task slots highlighted.
 * The map is read from the embedded Yard Map component; the Yard Map module itself is not changed.
 */
@Component({
  selector: 'op-route-layer',
  host: { style: 'position:absolute;inset:0;pointer-events:none;z-index:500;display:block' },
  template: `
    @if (warn(); as w) { <div class="warn" role="status">{{ w }}</div> }
    <div class="legend" role="status">
      <div><i class="dot g"></i><b>Pickup</b> {{ source() || '—' }} @if (!ends().a) {<em class="nf">Not found on the yard map</em>}</div>
      <div><i class="dot r"></i><b>Destination</b> {{ dest() || '—' }} @if (!ends().b) {<em class="nf">Not found on the yard map</em>}</div>
    </div>`,
  styles: `.legend { position: absolute; left: 12px; bottom: 12px; padding: 8px 12px; border-radius: 10px; background: #fff; border: 1px solid #cbd5e1; color: #0f172a; font: 500 12px Inter, sans-serif; box-shadow: 0 2px 8px rgba(0, 0, 0, .25); display: grid; gap: 4px; } .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; } .dot.g { background: #12a150; } .dot.r { background: #e5322d; } .nf { margin-left: 6px; color: #b91c1c; font-style: normal; font-weight: 700; } .warn { position: absolute; left: 12px; top: 12px; max-width: 75%; padding: 8px 12px; border-radius: 10px; background: #fff7ed; border: 1px solid #fdba74; color: #9a3412; font: 600 12px Inter, sans-serif; box-shadow: 0 2px 8px rgba(0, 0, 0, .25); }`,
})
export class RouteLayerComponent {
  readonly yard = input.required<YardMapComponent>();
  readonly source = input.required<string>();
  readonly dest = input.required<string>();
  /** 0 go to pickup, 1 pick, 2 move to destination, 3 drop. */
  readonly stage = input(0);
  readonly warn = signal('');

  private readonly yardService = inject(YardMapService);
  private readonly all = this.yardService.slots;
  /** Gate In / Gate Out from api/yard/geofences: a gate pickup / destination is drawn and routed at the real gate. */
  private readonly gates = this.yardService.gates;
  /** Yard slots with usable coordinates. */
  private readonly slots = computed(() => usable(this.all()));
  private readonly ready = signal(false);
  private map!: L.Map;
  private readonly group = L.layerGroup();
  private readonly arrows = L.layerGroup();
  private readonly labels = L.layerGroup();
  private line: LL[] = [];
  private hot = new Set<string>();
  private lastKey = '';
  private readonly onZoom = () => this.drawArrows();
  private readonly onMove = () => this.drawLabels();

  readonly ends = computed(() => ({
    a: endSpot(this.slots(), this.gates(), this.source(), 'source'),
    b: endSpot(this.slots(), this.gates(), this.dest(), 'dest'),
  }));

  constructor() {
    this.yardService.loadGates().subscribe();
    let raf = 0;
    let tries = 0;
    afterNextRender(() => {
      // the Yard Map creates its Leaflet map after its first render: wait for it
      const wait = () => {
        const m = (this.yard() as unknown as { map: L.Map | null }).map;
        if (m) {
          this.map = m;
          this.labels.addTo(m);
          this.group.addTo(m);
          this.arrows.addTo(m);
          m.on('zoomend', this.onZoom);
          m.on('moveend', this.onMove);
          this.ready.set(true);
        } else if (tries++ < 300) raf = requestAnimationFrame(wait);
        else this.warn.set('The yard map did not load, so the route cannot be drawn.');
      };
      wait();
    });
    effect(() => {
      if (!this.ready()) return;
      const { a, b } = this.ends();
      const stage = this.stage();
      untracked(() => this.draw(a, b, stage));
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(raf);
      try {
        this.map?.off('zoomend', this.onZoom);
        this.map?.off('moveend', this.onMove);
        this.group.remove();
        this.arrows.remove();
        this.labels.remove();
      } catch {
        /* the map was already removed with the Yard Map */
      }
    });
  }

  private draw(a: Spot | null, b: Spot | null, stage: number): void {
    this.group.clearLayers();
    this.arrows.clearLayers();
    this.line = [];
    this.hot = new Set([a?.label, b?.label].filter((x): x is string => !!x));
    this.drawLabels();
    // A gate / truck-lane end is drawn at the nearest truck-parking spot; label it with the task's own text, not that spot's code.
    // A gate end found at the real gate is labelled GATE IN / GATE OUT.
    const name = (s: { label: string }, text: string) => (/^GATE (IN|OUT)$/.test(s.label) ? s.label : /LANE|TRUCK|GATE|PARK|DOCK/i.test(text) ? text.trim().toUpperCase() : s.label);
    if (a) L.marker(a.ll, { icon: pin('Pickup', name(a, this.source()), '#12a150', 'my_location'), zIndexOffset: 1000, interactive: false }).addTo(this.group);
    if (b) L.marker(b.ll, { icon: pin('Destination', name(b, this.dest()), '#e5322d', 'flag'), zIndexOffset: 1000, interactive: false }).addTo(this.group);
    if (!a || !b) {
      if (a || b) this.map.flyTo((a ?? b)!.ll, 20.5, { duration: 1 });
      return;
    }

    // Route over the open aisles between the blocks (see yard-routing.ts), so a gate pickup / drop leaves or enters the
    // yard through the real gate. If routing fails for any reason, fall back to a straight line.
    let start: LL = [a.ll[0] - 0.0004, a.ll[1] - 0.0004];
    let approach: LL[] = stage === 0 ? [start, a.ll] : [];
    this.line = [a.ll, b.ll];
    try {
      const grid = buildGrid(this.slots());
      this.line = findRoute(grid, a.ll, b.ll);
      if (stage === 0) {
        start = startPoint(grid);
        approach = findRoute(grid, start, a.ll);
      }
    } catch (e) {
      console.error('Route could not be calculated, drawing a straight line.', e);
    }
    if (approach.length) L.polyline(approach, { color: '#64748b', weight: 4, dashArray: '2 9', opacity: 0.9, interactive: false }).addTo(this.group);
    L.polyline(this.line, { color: '#ffffff', weight: 11, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(this.group);
    L.polyline(this.line, { color: '#1a73e8', weight: 6, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(this.group);
    L.polyline(this.line, { color: '#8ab4f8', weight: 3, lineCap: 'round', className: 'op-route-flow', interactive: false }).addTo(this.group);
    const at: LL = stage === 0 ? start : stage === 2 ? this.line[Math.floor(this.line.length / 2)] : stage === 3 ? b.ll : a.ll;
    L.marker(at, { icon: car, zIndexOffset: 1100, interactive: false }).addTo(this.group);
    this.drawArrows();

    // camera follows the step
    const key = `${this.source()}|${this.dest()}|${stage}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    if (stage === 1) this.map.flyTo(a.ll, 20.5, { duration: 1 });
    else if (stage === 3) this.map.flyTo(b.ll, 20.5, { duration: 1 });
    else this.map.flyToBounds(L.latLngBounds([...(stage === 0 ? approach : []), ...this.line]), { padding: [70, 70], maxZoom: 20, duration: 1 });
  }

  /** Direction arrows every ~90 px along the path; re-spaced on zoom so they stay readable. */
  private drawArrows(): void {
    this.arrows.clearLayers();
    if (!this.map || this.line.length < 2) return;
    const px = this.line.map((p) => this.map.latLngToContainerPoint(p));
    let next = 45;
    let done = 0;
    for (let i = 0; i < px.length - 1; i++) {
      const [p, n] = [px[i], px[i + 1]];
      const len = p.distanceTo(n);
      if (!len) continue;
      const ang = (Math.atan2(n.y - p.y, n.x - p.x) * 180) / Math.PI;
      for (; next - done < len; next += 90) {
        const d = next - done;
        const q = L.point(p.x + ((n.x - p.x) * d) / len, p.y + ((n.y - p.y) * d) / len);
        L.marker(this.map.containerPointToLatLng(q), {
          interactive: false,
          icon: L.divIcon({ className: 'op-pin-host', iconSize: [18, 18], iconAnchor: [9, 9], html: `<svg width="18" height="18" viewBox="-9 -9 18 18" style="transform:rotate(${ang}deg)"><polygon points="-6,-6 7,0 -6,6" fill="#fff" stroke="#1a73e8" stroke-width="2" stroke-linejoin="round"/></svg>` }),
        }).addTo(this.arrows);
      }
      done += len;
    }
  }

  /** Block-Bay-Row label on every slot square in view once zoomed in. */
  private drawLabels(): void {
    this.labels.clearLayers();
    if (!this.map) return;
    const z = this.map.getZoom();
    if (z < LABEL_ZOOM) return;
    const view = this.map.getBounds().pad(0.1);
    const size = z >= 21.5 ? 11 : z >= 20.5 ? 9.5 : 8;
    let shown = 0;
    for (const s of this.slots()) {
      if (!view.contains([s.lat, s.lng])) continue;
      if (++shown > 800) break;
      const text = slotLabel(s);
      if (!text) continue;
      L.marker([s.lat, s.lng], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: 'op-slot-host', iconSize: [0, 0], html: `<span class="op-slot${this.hot.has(text) ? ' hot' : ''}" style="font-size:${size}px">${esc(text)}</span>` }),
      }).addTo(this.labels);
    }
  }
}
