import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { LiveRefreshService } from 'core/services/live-refresh.service';
import { FormsModule } from '@angular/forms';
import { ContainerNoDirective, cleanContainerNo } from 'shared/directives/container-no.directive';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { InventoryApiService, pick } from 'shared/services/inventory-api.service';
import { HOLD_TYPES } from '../inventory/inventory-detail.data';
import { CUSTOMS_HOLD_TYPE, CustomsHold, CustomsHoldService, holdError } from './customs-hold.service';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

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
 * Customs Holds (customs officers): every container on hold at the site, with why it was held and what is inside;
 * release with an optional note. List, counts, create and release all go to the inventory API (see CustomsHoldService),
 * so a hold made here also shows in Inventory (On Hold) and on the container's Holds tab, for everyone.
 * Opened with ?container=XXXX1234567 (from Gate Events / Inventory / the dashboard) the New Hold form opens for it.
 */
@Component({
  selector: 'app-customs-holds',
  standalone: true,
  imports: [FormsModule, RouterLink, ContainerNoDirective, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customs-holds.component.html',
  styleUrl: './customs-holds.component.scss',
})
export class CustomsHoldsComponent implements OnInit {
  public readonly store = inject(CustomsHoldService);
  private readonly api = inject(InventoryApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(LocalizationService);

  public readonly tabs: Tab[] = ['Active', 'Released', 'All'];
  public readonly holdTypes = HOLD_TYPES;
  public readonly tab = signal<Tab>('Active');
  public readonly search = signal('');
  public readonly toast = signal('');

  /** KPI cards from GET /inventory/holds/summary ('…' until it answers). */
  public readonly kpis = computed(() => {
    const k = this.store.summary();
    const v = (n: number | undefined) => (k ? n ?? 0 : '…');
    return [
      { key: 'onHold', label: 'CUSTOMS.KPI_ON_HOLD', value: v(k?.onHold), icon: 'lock', tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' },
      { key: 'heldOver48h', label: 'CUSTOMS.KPI_HELD_OVER_48H', value: v(k?.heldOver48h), icon: 'schedule', tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
      { key: 'heldToday', label: 'CUSTOMS.KPI_HELD_TODAY', value: v(k?.heldToday), icon: 'add_circle_outline', tone: 'bg-blue-50 text-brand dark:bg-blue-950/60 dark:text-blue-400' },
      { key: 'releasedToday', label: 'CUSTOMS.KPI_RELEASED_TODAY', value: v(k?.releasedToday), icon: 'lock_open', tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' },
    ];
  });

  /** The page of holds the API returned for the tab and search. */
  public readonly rows = this.store.holds;
  /** Count shown on a tab: on hold from the summary; the open tab's total from the list. */
  public count(t: Tab): number | null {
    if (t === this.tab()) return this.store.total();
    return t === 'Active' ? this.store.summary()?.onHold ?? null : null;
  }
  public setTab(t: Tab): void {
    this.tab.set(t);
    this.store.load({ status: t === 'All' ? undefined : t });
  }
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Search runs on the server, 300 ms after typing stops. */
  public setSearch(v: string): void {
    this.search.set(v);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.store.load({ search: v.trim() || undefined }), 300);
  }
  // ---- Paging
  public readonly page = computed(() => this.store.query().page);
  public readonly pages = computed(() => Math.max(1, Math.ceil(this.store.total() / this.store.query().pageSize)));
  public readonly range = computed(() => {
    const { page, pageSize } = this.store.query();
    const total = this.store.total();
    if (!total) return '';
    return this.i18n.translate('CUSTOMS.PAGING_RANGE', {
      start: (page - 1) * pageSize + 1,
      end: Math.min(total, page * pageSize),
      total,
    });
  });
  public goPage(p: number): void {
    if (p >= 1 && p <= this.pages() && p !== this.page()) this.store.load({ page: p });
  }
  /** List and counts again, after a change. */
  public refresh(): void {
    this.store.load();
    this.store.loadSummary();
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
  /** Hold types already active on the container (activeHoldTypes of GET /inventory/containers/{no}). */
  private readonly heldTypes = signal<string[]>([]);
  public readonly validNo = computed(() => CONTAINER_NO.test(this.containerNo()));
  /** The API refuses a second active hold of the same type (409), so the form says so up front. */
  public readonly alreadyHeld = computed(() => this.validNo() && this.heldTypes().some((t) => t.toLowerCase() === this.type().toLowerCase()));
  public readonly saving = signal(false);
  public readonly formError = signal('');

  /** Live data: new holds and releases show without a Refresh click (saves, every 30 s while visible). */
  private readonly live = inject(LiveRefreshService)
    .watch()
    .subscribe(() => {
      this.store.load({}, true);
      this.store.loadSummary();
    });

  public ngOnInit(): void {
    this.store.load({ status: 'Active', search: undefined, page: 1 });
    this.store.loadSummary();
    this.destroyRef.onDestroy(() => clearTimeout(this.searchTimer));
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
    this.heldTypes.set([]);
    this.formError.set('');
    if (no) this.setContainer(no);
    this.formOpen.set(true);
  }

  /** Upper-cases the number and, once it is complete, looks it up in inventory to fill size, line, location and cargo. */
  public setContainer(v: string): void {
    const no = cleanContainerNo(v);
    this.containerNo.set(no);
    this.found.set('');
    this.heldTypes.set([]);
    this.formError.set('');
    if (!CONTAINER_NO.test(no)) return;
    this.api.containerDetail(no).subscribe({
      next: (r) => {
        if (this.containerNo() !== no || !r) return;
        const size = pick(r, 'sizeType', 'size');
        const line = pick(r, 'line', 'shippingLine');
        const location = pick(r, 'yardSlot', 'currentLocation', 'location');
        const cargo = pick(r, 'cargoDescription', 'cargoType', 'commodity');
        const types = pick(r, 'activeHoldTypes');
        this.heldTypes.set(Array.isArray(types) ? types.map(String) : []);
        this.found.set([size, line, location].filter(Boolean).join(' · ') || 'found');
        if (cargo && !this.material()) this.material.set(String(cargo));
      },
      error: () => {},
    });
  }

  public create(): void {
    this.tried.set(true);
    if (!this.validNo() || !this.reason().trim() || this.alreadyHeld() || this.saving() || !this.store.canManage()) return;
    this.saving.set(true);
    this.formError.set('');
    this.store.create({ containerNo: this.containerNo(), type: this.type(), reason: this.reason(), material: this.material(), notes: this.notes() }).subscribe({
      next: (h) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.tab.set('Active');
        this.store.load({ status: 'Active' });
        this.store.loadSummary();
        this.say(this.i18n.translate('CUSTOMS.TOAST_HELD', { containerNo: h.containerNo, ref: h.ref }));
        if (this.route.snapshot.queryParamMap.keys.length) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
      },
      // 400 bad number, 403 not a customs officer, 404 not in the yard here, 409 already on this type of hold
      error: (e) => {
        this.saving.set(false);
        this.formError.set(holdError(e, this.i18n.translate('CUSTOMS.CREATE_FAILED')));
      },
    });
  }

  // ---- Release
  public readonly releasing = signal<CustomsHold | null>(null);
  public readonly releaseNote = signal('');
  public readonly releaseError = signal('');
  public readonly releaseBusy = signal(false);
  public openRelease(h: CustomsHold): void {
    if (!this.store.canManage()) return;
    this.releaseNote.set('');
    this.releaseError.set('');
    this.releasing.set(h);
  }
  public release(): void {
    const h = this.releasing();
    if (!h || this.releaseBusy()) return;
    this.releaseBusy.set(true);
    this.releaseError.set('');
    this.store.release(h, this.releaseNote()).subscribe({
      next: () => {
        this.releaseBusy.set(false);
        this.releasing.set(null);
        this.refresh();
        this.say(this.i18n.translate('CUSTOMS.TOAST_RELEASED', { ref: h.ref, containerNo: h.containerNo }));
      },
      // 403 not a customs officer, 404 not found here, 409 already released (the list is refreshed to show it)
      error: (e) => {
        this.releaseBusy.set(false);
        this.releaseError.set(holdError(e, this.i18n.translate('CUSTOMS.RELEASE_FAILED')));
        if ((e as { status?: number })?.status === 409) this.refresh();
      },
    });
  }

  private say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast() === msg && this.toast.set(''), 3500);
  }
}
