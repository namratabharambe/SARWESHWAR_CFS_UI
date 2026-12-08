import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, of, switchMap, tap, catchError } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { InventoryApiService, pick, rowsOf } from 'shared/services/inventory-api.service';

/** One hold put on a container (customs or other), with why, what is inside and how it was released. */
export interface CustomsHold {
  /** Our reference, e.g. HOLD20261208-001. */
  ref: string;
  /** The API's id for the hold, once known (needed to release it there). */
  id?: string;
  containerNo: string;
  type: string;
  /** Why the container is held. */
  reason: string;
  /** What is in the container (cargo / material). */
  material: string;
  /** Free notes (BOE no., officer instructions, ...). */
  notes: string;
  createdBy: string;
  /** ISO time. */
  createdAt: string;
  status: 'Active' | 'Released';
  releasedAt?: string;
  releasedBy?: string;
  /** Optional note given on release. */
  releaseNote?: string;
  size?: string;
  line?: string;
  location?: string;
}

export interface NewCustomsHold {
  containerNo: string;
  type: string;
  reason: string;
  material: string;
  notes: string;
  size?: string;
  line?: string;
  location?: string;
}

export const CUSTOMS_HOLDS_KEY = 'cfs.customs.holds.v1';
export const CUSTOMS_HOLD_TYPE = 'Customs Hold';

const read = (): CustomsHold[] => {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CUSTOMS_HOLDS_KEY) : null;
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

/**
 * Register of the holds made in the portal. Every create and release is also sent to the inventory API
 * (POST /inventory/containers/{no}/holds, POST /inventory/holds/{id}/release). The API has no "all holds" list yet
 * (GET /inventory/holds is 404), so the Customs Holds screen lists this register; it is kept in the browser until the
 * backend adds that list.
 */
@Injectable({ providedIn: 'root' })
export class CustomsHoldService {
  private readonly api = inject(InventoryApiService);
  private readonly auth = inject(AuthService);

  public readonly holds = signal<CustomsHold[]>(read());
  public readonly active = computed(() => this.holds().filter((h) => h.status === 'Active'));
  public readonly released = computed(() => this.holds().filter((h) => h.status === 'Released'));
  /** Only customs officers may create or release holds; everyone else sees them read-only. */
  public readonly canManage = computed(() => this.auth.isCustomsOfficer());
  private readonly heldNos = computed(() => new Set(this.active().map((h) => h.containerNo.toUpperCase())));
  private seq = 0;

  public isHeld(containerNo: string | undefined | null): boolean {
    return !!containerNo && this.heldNos().has(containerNo.toUpperCase());
  }
  public holdsOf(containerNo: string): CustomsHold[] {
    const no = containerNo.toUpperCase();
    return this.holds().filter((h) => h.containerNo.toUpperCase() === no);
  }
  public find(ref: string): CustomsHold | undefined {
    return this.holds().find((h) => h.ref === ref);
  }

  /** Records the hold straight away and sends it to the API; the API's id is kept when it answers. */
  public create(d: NewCustomsHold): CustomsHold | null {
    if (!this.canManage()) return null;
    const now = new Date();
    const day = now.toISOString().slice(0, 10).replace(/-/g, '');
    const n = this.holds().filter((h) => h.ref.startsWith(`HOLD${day}`)).length + ++this.seq;
    const hold: CustomsHold = {
      ref: `HOLD${day}-${String(n).padStart(3, '0')}`,
      containerNo: d.containerNo.trim().toUpperCase(),
      type: d.type || CUSTOMS_HOLD_TYPE,
      reason: d.reason.trim(),
      material: d.material.trim(),
      notes: d.notes.trim(),
      createdBy: this.auth.userName(),
      createdAt: now.toISOString(),
      status: 'Active',
      size: d.size,
      line: d.line,
      location: d.location,
    };
    this.save([hold, ...this.holds()]);
    this.api
      .createHold(hold.containerNo, { ref: hold.ref, type: hold.type, reason: hold.reason, remarks: hold.notes || undefined, material: hold.material || undefined, notes: hold.notes || undefined })
      .subscribe({
        next: (r) => {
          const id = pick(r ?? {}, 'id', 'holdId');
          if (id) this.patch(hold.ref, { id: String(id) });
        },
        error: () => {},
      });
    return hold;
  }

  /** Marks the hold released (with an optional note) and releases it on the API. */
  public release(ref: string, note = ''): Observable<unknown> {
    const h = this.find(ref);
    if (!h || h.status === 'Released' || !this.canManage()) return of(null);
    this.patch(ref, { status: 'Released', releasedAt: new Date().toISOString(), releasedBy: this.auth.userName(), releaseNote: note.trim() || undefined });
    const id$ = h.id ? of(h.id) : this.api.holds(h.containerNo).pipe(map((r) => pick(rowsOf(r).find((x: any) => pick(x, 'ref', 'holdRef') === ref) ?? {}, 'id', 'holdId')), catchError(() => of(null)));
    return id$.pipe(
      switchMap((id) => (id ? this.api.releaseHold(String(id), note.trim() || undefined) : of(null))),
      tap({ error: () => {} }),
      catchError(() => of(null)),
    );
  }

  private patch(ref: string, p: Partial<CustomsHold>): void {
    this.save(this.holds().map((h) => (h.ref === ref ? { ...h, ...p } : h)));
  }
  private save(list: CustomsHold[]): void {
    this.holds.set(list);
    try {
      localStorage.setItem(CUSTOMS_HOLDS_KEY, JSON.stringify(list));
    } catch {
      /* storage full or blocked: the list still works for this session */
    }
  }
}
