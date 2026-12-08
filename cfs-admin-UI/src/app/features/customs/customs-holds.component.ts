import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ContainerNoDirective, cleanContainerNo } from 'shared/directives/container-no.directive';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { InventoryApiService, pick } from 'shared/services/inventory-api.service';
import { HOLD_TYPES } from '../inventory/inventory-detail.data';
import { CUSTOMS_HOLD_TYPE, CustomsHold, CustomsHoldService } from './customs-hold.service';

/** ISO 6346 container number: 4 letters + 7 digits. */
export const CONTAINER_NO = /^[A-Z]{4}\d{7}$/;

/** "3d 4h", "5h 10m", "12m": how long a hold has been on. */
export function heldFor(fromIso: string, toIso?: string, now = Date.now()): string {
  const ms = Math.max(0, (toIso ? Date.parse(toIso) : now) - Date.parse(fromIso));
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

export const fmtWhen = (iso?: string): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

type Tab = 'Active' | 'Released' | 'All';

/**
 * Customs Holds (customs officers): every container on hold, with why it was held and what is inside; release with an
 * optional note. A hold made here also shows in Inventory (On Hold) and on the container's Holds tab.
 * Opened with ?container=XXXX1234567 (from Gate Events / Inventory / the dashboard) the New Hold form opens for it.
 */
@Component({
  selector: 'app-customs-holds',
  standalone: true,
  imports: [NgClass, FormsModule, RouterLink, ContainerNoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customs-holds.component.html',
  styleUrl: './customs-holds.component.scss',
})
export class CustomsHoldsComponent implements OnInit {
  public readonly store = inject(CustomsHoldService);
  private readonly api = inject(InventoryApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  public readonly tabs: Tab[] = ['Active', 'Released', 'All'];
  public readonly holdTypes = HOLD_TYPES;
  public readonly tab = signal<Tab>('Active');
  public readonly search = signal('');
  public readonly toast = signal('');

  public readonly kpis = computed(() => {
    const now = Date.now();
    const today = new Date().toDateString();
    const active = this.store.active();
    return [
      { label: 'On Hold', value: active.length, icon: 'lock', tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' },
      { label: 'Held over 48h', value: active.filter((h) => now - Date.parse(h.createdAt) > 48 * 3_600_000).length, icon: 'schedule', tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
      { label: 'Held Today', value: this.store.holds().filter((h) => new Date(h.createdAt).toDateString() === today).length, icon: 'add_circle_outline', tone: 'bg-blue-50 text-brand dark:bg-blue-950/60 dark:text-blue-400' },
      { label: 'Released Today', value: this.store.released().filter((h) => h.releasedAt && new Date(h.releasedAt).toDateString() === today).length, icon: 'lock_open', tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' },
    ];
  });

  public readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    const t = this.tab();
    return this.store
      .holds()
      .filter((h) => t === 'All' || h.status === t)
      .filter((h) => !q || [h.containerNo, h.reason, h.material, h.notes, h.ref, h.type].some((v) => (v ?? '').toLowerCase().includes(q)));
  });
  public count(t: Tab): number {
    return t === 'All' ? this.store.holds().length : t === 'Active' ? this.store.active().length : this.store.released().length;
  }
  public duration(h: CustomsHold): string {
    return heldFor(h.createdAt, h.releasedAt);
  }
  public when = fmtWhen;
  public over48(h: CustomsHold): boolean {
    return Date.now() - Date.parse(h.createdAt) > 48 * 3_600_000;
  }
  public meta(h: CustomsHold): string {
    return [h.size, h.line, h.location].filter(Boolean).join(' · ') || '—';
  }

  // ---- New hold
  public readonly formOpen = signal(false);
  public readonly containerNo = signal('');
  public readonly type = signal<string>(CUSTOMS_HOLD_TYPE);
  public readonly reason = signal('');
  public readonly material = signal('');
  public readonly notes = signal('');
  public readonly tried = signal(false);
  public readonly found = signal('');
  private info: { size?: string; line?: string; location?: string } = {};
  public readonly validNo = computed(() => CONTAINER_NO.test(this.containerNo()));
  public readonly alreadyHeld = computed(() => this.validNo() && this.store.isHeld(this.containerNo()));

  public ngOnInit(): void {
    const no = this.route.snapshot.queryParamMap.get('container');
    if (no != null || this.route.snapshot.queryParamMap.has('new')) this.openNew(no ?? '');
  }

  public openNew(no = ''): void {
    if (!this.store.canManage()) return;
    this.containerNo.set('');
    this.type.set(CUSTOMS_HOLD_TYPE);
    this.reason.set('');
    this.material.set('');
    this.notes.set('');
    this.tried.set(false);
    this.found.set('');
    this.info = {};
    if (no) this.setContainer(no);
    this.formOpen.set(true);
  }

  /** Upper-cases the number and, once it is complete, looks it up in inventory to fill size, line, location and cargo. */
  public setContainer(v: string): void {
    const no = cleanContainerNo(v);
    this.containerNo.set(no);
    this.found.set('');
    this.info = {};
    if (!CONTAINER_NO.test(no)) return;
    this.api.containerDetail(no).subscribe({
      next: (r) => {
        if (this.containerNo() !== no || !r) return;
        const size = pick(r, 'sizeType', 'size');
        const line = pick(r, 'line', 'shippingLine');
        const location = pick(r, 'yardSlot', 'currentLocation', 'location');
        const cargo = pick(r, 'cargoDescription', 'cargoType', 'commodity');
        this.info = { size: size ? String(size) : undefined, line: line ? String(line) : undefined, location: location ? String(location) : undefined };
        this.found.set([size, line, location].filter(Boolean).join(' · ') || 'found');
        if (cargo && !this.material()) this.material.set(String(cargo));
      },
      error: () => {},
    });
  }

  public create(): void {
    this.tried.set(true);
    if (!this.validNo() || !this.reason().trim()) return;
    const h = this.store.create({ containerNo: this.containerNo(), type: this.type(), reason: this.reason(), material: this.material(), notes: this.notes(), ...this.info });
    if (!h) return;
    this.formOpen.set(false);
    this.tab.set('Active');
    this.say(`${h.containerNo} is now on hold (${h.ref}).`);
    if (this.route.snapshot.queryParamMap.keys.length) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  // ---- Release
  public readonly releasing = signal<CustomsHold | null>(null);
  public readonly releaseNote = signal('');
  public openRelease(h: CustomsHold): void {
    if (!this.store.canManage()) return;
    this.releaseNote.set('');
    this.releasing.set(h);
  }
  public release(): void {
    const h = this.releasing();
    if (!h) return;
    this.store.release(h.ref, this.releaseNote()).subscribe();
    this.releasing.set(null);
    this.say(`Hold ${h.ref} released. ${h.containerNo} is free to move.`);
  }

  private say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast() === msg && this.toast.set(''), 3500);
  }
}
