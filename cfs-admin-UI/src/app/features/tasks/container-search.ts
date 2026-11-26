import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Cascade, ContainerMoveRequest, TaskApi, containerTypeOf } from './task-api';
import { InventoryApiService, realValue, rowsOf } from 'shared/services/inventory-api.service';
import { Container } from './task-models';

const EMPTY_CONTAINER = { sizeType: '', location: '', detail: '', suggested: { slot: '', score: 0, tags: [] }, alternatives: [] };

/** A container found by search: a yard record and/or a gate event. */
export interface Found extends Container {
  hint?: string; // short location shown in the suggestion list
  gate?: { status: string; truck?: string; driver?: string; at?: string };
  /** the containers stacked above, with their yard locations (dig-out order) */
  aboveDetail?: Container[];
  /** True when the container's latest gate event is a Gate Out: it has left the yard. */
  gatedOut?: boolean;
  /** ISO type code read at the gate (22G1, 45R1...). */
  isoCode?: string;
  /** Container type from the inventory record (Dry, Reefer, Tank...), else from the ISO code. */
  containerType?: string;
  /** Movement category (Import Loaded, Export CFS, etc.). */
  movementCategory?: string;
  /** Special handling instructions (Customs Examination, Hazardous, etc.). */
  specialHandling?: string;
  /** The Parking AI container-move request the suggestions came from (Re-run Optimization sends it again). */
  moveRequest?: ContainerMoveRequest;
  /** Parking AI cascading pick for a container under others: each blocker and the AI's buffer slots (Cascading planner). */
  cascade?: Cascade;
  /** GET /inventory/containers `containerType` / `movementCategory` / `specialHandling` ('' when the API sends "-"). */
  category?: ContainerCategory;
}

export interface ContainerCategory { containerType: string; movementCategory: string; specialHandling: string }

/** DRY / OPEN_TOP / reefer -> Dry / Open Top / Reefer. */
const typeLabel = (t: unknown): string | undefined =>
  t ? String(t).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()) : undefined;

const OUT_STATUS = /depart|exit|gate.?out|left/i;
/** A real value, or '' for none: null, "-", and the "STRING" / "null" placeholders the API sends for a database null. */
const real = (v: unknown): string => realValue(v);
/** When a stay last changed: its gate-out, else gate-in, else last update. */
const stayTime = (r: any): number => Date.parse(r.gateOutAt ?? r.gateInAt ?? r.lastUpdatedAt ?? '') || 0;

export function extractContainerType(source: any): string {
  if (!source) return '';
  if (Array.isArray(source.details)) {
    const found = source.details.find((d: any) => /container.?type/i.test(d?.label ?? ''));
    if (found?.value && real(found.value)) return real(found.value);
  }
  // Only the inventory's Container Type (Container Details). Never By Cargo (cargoType) or the ISO / YardOps "type":
  // a container without a Container Type sends none.
  return real(source.containerType) || real(source.ContainerType) || real(source.container_type) || real(source.category?.containerType) || '';
}

export function extractMovementCategory(source: any): string {
  if (!source) return '';
  if (Array.isArray(source.details)) {
    const found = source.details.find((d: any) => /movement/i.test(d?.label ?? ''));
    if (found?.value && real(found.value)) return real(found.value);
  }
  return (
    real(source.movementCategory) ||
    real(source.MovementCategory) ||
    real(source.movement_category) ||
    real(source.movement) ||
    real(source.category?.movementCategory) ||
    ''
  );
}

export function extractSpecialHandling(source: any): string {
  if (!source) return '';
  if (Array.isArray(source.details)) {
    const found = source.details.find((d: any) => /special/i.test(d?.label ?? ''));
    if (found?.value && real(found.value)) return real(found.value);
  }
  return (
    real(source.specialHandling) ||
    real(source.SpecialHandling) ||
    real(source.special_handling) ||
    real(source.handling) ||
    real(source.category?.specialHandling) ||
    ''
  );
}

/**
 * One row of GET /inventory/containers as a search hit. The inventory record already has everything the task screens
 * need: size, ISO code, the current yard location (B-2-B-3, updated when a drop task completes), yard status and gate
 * times. No yard slot yet ("-") means the container is still at the gate.
 */
export function fromInventory(r: any): Found {
  const no = String(r.containerNo ?? r.containerNumber ?? '').trim().toUpperCase();
  const slot = r.yardSlot;
  const location = real(r.currentLocation) || (slot ? [slot.block, slot.row, slot.bay, slot.tier].map(real).filter(Boolean).join('-') : '');
  const gatedOut = !!r.gateOutAt || OUT_STATUS.test(String(r.yardStatus ?? ''));
  const at = r.gateInAt ? new Date(r.gateInAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : undefined;
  const cType = extractContainerType(r);
  const mCategory = extractMovementCategory(r);
  const sHandling = extractSpecialHandling(r);
  return {
    no,
    sizeType: real(r.sizeType),
    isoCode: real(r.isoCode) || undefined,
    location: location || 'GATE',
    detail: slot ? `Block ${real(slot.block) || '-'}, Row ${real(slot.row) || '-'}, Bay ${real(slot.bay) || '-'}, Tier ${real(slot.tier) || '-'}` : location ? location : 'At gate (not yet placed in yard)',
    hold: Number(r.activeHolds) > 0 ? 'Hold' : undefined,
    hint: location || 'At gate',
    gate: { status: String(r.yardStatus ?? ''), at },
    gatedOut,
    movementCategory: mCategory || undefined,
    specialHandling: sHandling || undefined,
    category: { containerType: cType, movementCategory: mCategory, specialHandling: sHandling },
    suggested: { slot: '', score: 0, tags: [] },
    alternatives: [],
  };
}

/** A task can be created only for a container that is gated in and has not gated out since. */
export const isGatedOut = (h: Found): boolean => !!h.gatedOut || OUT_STATUS.test(h.gate?.status ?? '');

/**
 * One container lookup for every task screen (Create Task, Manual Move, Cascading, task list filter): search and
 * location from the inventory API (GET /inventory/containers); holds, the containers above and the AI recommendation
 * from YardOps / Parking AI once a container is picked.
 */
@Injectable({ providedIn: 'root' })
export class ContainerSearch {
  private readonly api = inject(TaskApi);
  private readonly inventory = inject(InventoryApiService, { optional: true });

  /**
   * Type-ahead (2+ characters): GET /inventory/containers?search=…, one call. A container can have several stays
   * (gate in, gate out, gate in again): the newest one decides where it is and whether it is still in the yard.
   */
  search(q: string): Observable<Found[]> {
    const query = q.trim().toUpperCase();
    if (query.length < 2 || !this.inventory) return of([]);
    return this.inventory.containers({ search: query, page: 1, pageSize: 20 }).pipe(
      map((r) => {
        const newest = new Map<string, any>();
        for (const row of rowsOf(r)) {
          const no = String(row.containerNo ?? row.containerNumber ?? '').trim().toUpperCase();
          if (!no.includes(query)) continue;
          const seen = newest.get(no);
          if (!seen || stayTime(row) > stayTime(seen)) newest.set(no, row);
        }
        return [...newest.values()].map(fromInventory).slice(0, 10);
      }),
      catchError(() => of([] as Found[])),
    );
  }

  /** Type-ahead for screens that create tasks: only containers still in the yard (gated in, not gated out). */
  searchInYard(q: string): Observable<Found[]> {
    return this.search(q).pipe(map((list) => list.filter((h) => !isGatedOut(h))));
  }

  /** One container by number (Task Detail, task list): its inventory record, then the full details as Create Task loads them. */
  lookup(no: string): Observable<Found> {
    const q = no.trim().toUpperCase();
    return this.search(q).pipe(switchMap((hits) => this.load(hits.find((h) => h.no === q) ?? ({ ...EMPTY_CONTAINER, no: q } as Found))));
  }

  /**
   * Everything the task screens need for one container. Location, size and ISO code come from the inventory record the
   * search found (`base`), and the AI plans from that same location (one call). The YardOps container record is read
   * for the containers stacked above it; holds from YardOps.
   */
  load(base: Found, opts: { taskType?: string } = {}): Observable<Found> {
    const fromInventory = !!base.gate; // a search hit; a number not found there falls back to the YardOps record
    return forkJoin({
      c: this.api.container(base.no).pipe(catchError(() => of(undefined))),
      holds: this.api.holds(base.no).pipe(catchError(() => of([] as { type: string }[]))),
      inv: (this.inventory?.containerDetail(base.no) ?? of(undefined)).pipe(catchError(() => of(undefined))),
    }).pipe(
      switchMap(({ c, holds, inv }) => {
        const above = c?.above ?? base.above ?? [];
        const detail$ = above.length
          ? forkJoin(above.map((no) => this.api.container(no).pipe(catchError(() => of({ ...EMPTY_CONTAINER, no, location: '' } as Container)))))
          : of([] as Container[]);
        // Size, most trusted first: the inventory record (list row, then detail), then the YardOps record.
        const size = base.sizeType || String(inv?.sizeType ?? '') || c?.sizeType || '';
        const iso = base.isoCode || (inv?.isoCode ? String(inv.isoCode) : undefined);
        const cargo = containerTypeOf(iso, size) ?? 'DRY';
        const hold = holds[0]?.type || base.hold || c?.hold;
        const weight = Number(inv?.grossWeightKg);
        // AI suggestions: Parking AI container-move only (best slot + the other slots it returns). It plans from the same
        // place the screen shows (the inventory location, e.g. B-2-B-2, or GATE when not placed yet).
        const shown = (fromInventory ? base.location : c?.location || base.location) || 'GATE';
        // Container Type from the inventory only (detail, else the search row's Container Details); the YardOps record's
        // containerType is the ISO type (Dry / Reefer), not this.
        const cType = base.category ? base.category.containerType : extractContainerType(inv);
        const mCategory =
          extractMovementCategory(inv) ||
          extractMovementCategory(base) ||
          extractMovementCategory(c) ||
          '';
        const sHandling =
          extractSpecialHandling(inv) ||
          extractSpecialHandling(base) ||
          extractSpecialHandling(c) ||
          '';

        const moveRequest: ContainerMoveRequest = {
          container_number: base.no,
          size: /4[05]/.test(size) ? 40 : 20,
          source_location: shown,
          ...(weight > 0 ? { weight_kg: weight } : {}),
          cargo_type: cargo,
          is_reefer: cargo === 'REEFER',
          requires_power: cargo === 'REEFER',
          hold_type: hold ? hold.toUpperCase() : 'NONE',
          top_k: 3,
          // The task type picked on Create Task, sent exactly as the screen shows it.
          ...(opts.taskType ? { task_type: opts.taskType } : {}),
          ...(cType ? { container_type: cType } : {}),
          ...(mCategory ? { movement_category: mCategory } : {}),
          ...(sHandling ? { special_handling: sHandling } : {}),
        };
        const move$ = this.api.containerMove(moveRequest).pipe(catchError(() => of(undefined)));
        return forkJoin({ aboveDetail: detail$, move: move$ }).pipe(
          map(({ aboveDetail, move }): Found => {
            // Containers above, from Parking AI's cascading plan when it has one (container no., size, current slot and
            // its buffer slots); it is current, while the YardOps record may not list them. Dig-out order: step 1 first.
            const steps = move?.cascade?.steps ?? [];
            if (steps.length) {
              aboveDetail = steps.map((s): Container => ({
                no: s.containerNo,
                sizeType: s.size ? `${s.size}` : '',
                location: s.from,
                detail: s.instruction,
                suggested: s.options[0] ?? { slot: s.buffer, score: 0, tags: [] },
                alternatives: s.options.slice(1),
              }));
            }
            return {
              ...(c ?? {}),
              ...base,
              // Where the container is: the inventory record (kept current by the backend, e.g. after a drop task).
              location: fromInventory ? base.location : c?.location || base.location,
              detail: fromInventory ? base.detail : c?.detail || base.detail,
              hint: fromInventory ? base.hint : c?.location || base.hint,
              sizeType: size,
              isoCode: iso,
              containerType: typeLabel(containerTypeOf(iso, size)), // the ISO type (Dry / Reefer ...), shown as 40 · Dry (45G1)
              movementCategory: mCategory || undefined,
              specialHandling: sHandling || undefined,
              category: { containerType: cType, movementCategory: mCategory, specialHandling: sHandling },
              hold,
              above: steps.length ? steps.map((s) => s.containerNo) : above,
              suggested: move?.suggested ?? base.suggested,
              alternatives: move?.suggested ? move.alternatives : base.alternatives,
              aboveDetail,
              moveRequest,
              cascade: move?.cascade,
            };
          }),
        );
      }),
    );
  }
}
