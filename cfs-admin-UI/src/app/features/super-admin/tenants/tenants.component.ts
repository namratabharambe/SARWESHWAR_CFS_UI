import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { apiError } from '../shared/api-error';
import { ToastService } from '../shared/toast.service';
import { StatusDialogComponent } from '../shared/status-dialog.component';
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
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-tenants',
  imports: [DatePipe, PageHeaderComponent, StatCardComponent, StatusBadgeComponent, TenantFormComponent, TenantDrawerComponent, TenantLogoComponent, DrawerComponent, StatusDialogComponent, TranslatePipe],
  templateUrl: './tenants.component.html',
  styleUrls: ['../shared/filter-bar.scss', './tenants.component.scss'],
})
export class TenantsComponent {
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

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
    if (!total) return this.i18n.translate('SUPER_ADMIN.NO_TENANTS_FOUND');
    const start = (this.currentPage() - 1) * this.pageSize() + 1;
    return this.i18n.translate('SUPER_ADMIN.SHOWING_TENANTS', { start, end: start + this.rows().length - 1, total });
  });

  statusKey(s: TenantStatus): string {
    return (
      {
        Active: 'COMMON.ACTIVE',
        Pending: 'TASKS.STATUS_PENDING',
        Suspended: 'CLIENTS.SUSPENDED',
        Inactive: 'COMMON.INACTIVE',
      }[s] ?? 'COMMON.ACTIVE'
    );
  }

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

  private saveLive(tenant: Tenant | null, draft: TenantDraft): void {
    this.store.save(tenant?.id ?? null, draft).subscribe({
      next: () => {
        this.toast.show(this.i18n.translate('SUPER_ADMIN.SAVED_ENTITY', { name: draft.name }));
        this.form.set(null);
        this.page.set(1);
      },
      error: (e) => this.toast.show(apiError(e, this.i18n.translate('SUPER_ADMIN.TENANT_SAVE_FAILED')), 'error'),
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

  changeStatus(t: Tenant, value: string): void {
    const next = value as TenantStatus;
    this.confirm.set(null);
    if (this.store.live) {
      this.store.setStatus(t.id, next).subscribe({
        next: () => this.toast.show(this.i18n.translate('SUPER_ADMIN.ENTITY_STATUS_NOW', { name: t.name, status: next.toLowerCase() })),
        error: (e) => this.toast.show(apiError(e, this.i18n.translate('SUPER_ADMIN.STATUS_CHANGE_FAILED')), 'error'),
      });
      return;
    }
    this.tenants.update((l) => l.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
