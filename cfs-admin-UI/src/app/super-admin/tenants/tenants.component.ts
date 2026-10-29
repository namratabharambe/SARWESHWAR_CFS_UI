import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../shared/toast.service';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { DateRangeService } from '../shared/date-range.service';
import { DrawerComponent } from '../shared/drawer.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { StatCardComponent } from '../shared/stat-card.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { TenantDrawerComponent } from './tenant-drawer.component';
import { TenantLogoComponent } from './tenant-logo.component';
import { TenantStore } from './tenant-store.service';
import { TenantFormComponent, TenantFormMode } from './tenant-form.component';
import { PAGE_SIZES, PLANS, STATUSES, TREND } from './tenants.data';
import { Tenant, TenantDraft, TenantPlan, TenantStatus } from './tenants.models';

const BADGE_TONE: Record<TenantStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  Active: 'success',
  Pending: 'warning',
  Suspended: 'error',
  Inactive: 'neutral',
};

@Component({
  selector: 'app-sa-tenants',
  imports: [DatePipe, PageHeaderComponent, StatCardComponent, StatusBadgeComponent, TenantFormComponent, TenantDrawerComponent, TenantLogoComponent, DrawerComponent, ConfirmDialogComponent],
  templateUrl: './tenants.component.html',
  styleUrls: ['../shared/filter-bar.scss', './tenants.component.scss'],
})
export class TenantsComponent {
  private readonly router = inject(Router);

  constructor() {
    this.store.refresh();
  }

  readonly statuses = STATUSES;
  readonly plans = PLANS;
  readonly pageSizes = PAGE_SIZES;
  readonly tone = BADGE_TONE;

  private readonly store = inject(TenantStore);
  private readonly toast = inject(ToastService);
  readonly tenants = this.store.tenants;
  readonly loading = this.store.loading;
  readonly error = this.store.error;
  readonly range = inject(DateRangeService).trendKey;
  readonly search = signal('');
  readonly status = signal<TenantStatus | ''>('');
  readonly plan = signal<TenantPlan | ''>('');
  readonly page = signal(1);
  readonly pageSize = signal(PAGE_SIZES[0]);
  readonly detailId = signal<string | null>(null);

  readonly menu = signal<{ tenant: Tenant; top: number; right: number } | null>(null);
  readonly form = signal<{ mode: TenantFormMode; tenant: Tenant | null } | null>(null);
  readonly detail = computed(() => this.tenants().find((t) => t.id === this.detailId()) ?? null);
  readonly confirm = signal<Tenant | null>(null);

  readonly trend = computed(() => TREND[this.range()]);
  readonly counts = computed(() => {
    const all = this.tenants();
    const n = (s: TenantStatus) => all.filter((t) => t.status === s).length;
    return { total: all.length, active: n('Active'), inactive: n('Inactive'), suspended: n('Suspended') };
  });

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.tenants().filter(
      (t) =>
        (!this.status() || t.status === this.status()) &&
        (!this.plan() || t.plan === this.plan()) &&
        (!q || [t.name, t.code, t.domain, t.contactName, t.contactEmail].some((v) => v.toLowerCase().includes(q))),
    );
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize())));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly rows = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });
  readonly pages = computed(() => Array.from({ length: this.pageCount() }, (_, i) => i + 1));
  readonly rangeText = computed(() => {
    const total = this.filtered().length;
    if (!total) return 'No tenants found';
    const start = (this.currentPage() - 1) * this.pageSize() + 1;
    return `Showing ${start}–${start + this.rows().length - 1} of ${total} tenants`;
  });

  readonly existingCodes = computed(() => this.tenants().map((t) => t.code));
  readonly hasFilters = computed(() => !!(this.search() || this.status() || this.plan()));

  setSearch(v: string): void { this.search.set(v); this.page.set(1); }
  setStatus(v: string): void { this.status.set(v as TenantStatus | ''); this.page.set(1); }
  setPlan(v: string): void { this.plan.set(v as TenantPlan | ''); this.page.set(1); }
  setPageSize(v: string): void { this.pageSize.set(Number(v)); this.page.set(1); }
  reset(): void { this.search.set(''); this.status.set(''); this.plan.set(''); this.page.set(1); }


  openDetail(t: Tenant): void {
    this.menu.set(null);
    this.detailId.set(t.id);
  }

  openMenu(e: MouseEvent, tenant: Tenant): void {
    e.stopPropagation();
    if (this.menu()?.tenant.id === tenant.id) return this.menu.set(null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menu.set({ tenant, top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  openForm(mode: TenantFormMode, tenant: Tenant | null = null): void {
    this.menu.set(null);
    this.form.set({ mode, tenant });
  }
  manageSites(): void {
    this.menu.set(null);
    this.detailId.set(null);
    this.router.navigate(['/super-admin/sites']);
  }
  askToggle(t: Tenant): void {
    this.menu.set(null);
    this.confirm.set(t);
  }

  save(draft: TenantDraft): void {
    const f = this.form();
    if (this.store.live) return this.saveLive(f?.tenant ?? null, draft);
    if (f?.tenant) {
      this.tenants.update((l) => l.map((t) => (t.id === f.tenant!.id ? { ...t, ...draft } : t)));
    } else {
      const added: Tenant = { ...draft, code: draft.code || this.makeCode(draft.name), id: `t${Date.now()}`, users: 0, status: 'Pending', icon: 'business', hue: 'blue' };
      this.tenants.update((l) => [added, ...l]);
      this.page.set(1);
    }
    this.form.set(null);
  }

  /** Live: the API stores the name only, so the other fields are not kept. */
  private saveLive(tenant: Tenant | null, draft: TenantDraft): void {
    const call = tenant ? this.store.rename(tenant.id, draft.name) : this.store.create(draft.name);
    call.subscribe({
      next: () => {
        this.toast.show(`${draft.name} was saved. Domain, plan, contact and logo are not stored by the backend yet.`);
        this.form.set(null);
        this.page.set(1);
      },
      error: (e) => this.toast.show(e?.error?.message || e?.error?.detail || 'The tenant could not be saved.', 'error'),
    });
  }

  /** Three letters of the name plus a number, unique among the current tenants. */
  private makeCode(name: string): string {
    const letters = (name.replace(/[^a-z]/gi, '').toUpperCase() + 'XXX').slice(0, 3);
    const taken = new Set(this.tenants().map((t) => t.code));
    let n = this.tenants().length + 1;
    while (taken.has(letters + String(n).padStart(3, '0'))) n++;
    return letters + String(n).padStart(3, '0');
  }

  /** Active -> Suspended; anything else -> Active. Never deletes. */
  confirmToggle(): void {
    const t = this.confirm();
    if (!t) return;
    if (this.store.live) {
      this.store.setActive(t.id, t.status !== 'Active').subscribe({
        next: () => this.toast.show(`${t.name} is now ${t.status === 'Active' ? 'inactive' : 'active'}.`),
        error: () => this.toast.show('The status could not be changed.', 'error'),
      });
      this.confirm.set(null);
      return;
    }
    const next: TenantStatus = t.status === 'Active' ? 'Suspended' : 'Active';
    this.tenants.update((l) => l.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
    this.confirm.set(null);
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
