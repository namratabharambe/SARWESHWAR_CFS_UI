import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { SiteService } from 'shared/services/site.service';
import { ClientService } from 'shared/services/client.service';
import { SiteDetail as ApiSite, SiteFields } from 'shared/types/site/site.interface';
import { apiError } from '../shared/api-error';
import { ToastService } from '../shared/toast.service';
import { TenantStore } from '../tenants/tenant-store.service';
import { StatusDialogComponent } from '../shared/status-dialog.component';
import { DateRangeService } from '../shared/date-range.service';
import { DrawerComponent } from '../shared/drawer.component';
import { ModalComponent } from '../shared/modal.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { PagerComponent } from '../shared/pager.component';
import { StatCardComponent } from '../shared/stat-card.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { SITE_TONE, SiteDetailDrawerComponent } from './site-detail-drawer.component';
import { SiteFormComponent } from './site-form.component';
import { TenantLogoComponent } from '../tenants/tenant-logo.component';
import { COUNTRIES, PAGE_SIZES, REGIONS, SITES, STATUSES, TREND } from './sites.data';
import { DrawerTab, Region, Site, SiteDraft, SiteLocation, SiteStatus, SiteUser } from './sites.models';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-sites',
  imports: [
    PageHeaderComponent, StatCardComponent, StatusBadgeComponent, PagerComponent, SiteDetailDrawerComponent,
    SiteFormComponent, StatusDialogComponent, ModalComponent, DrawerComponent, TenantLogoComponent, TranslatePipe,
  ],
  templateUrl: './sites.component.html',
  styleUrls: ['../shared/filter-bar.scss', './sites.component.scss'],
})
export class SitesComponent {
  constructor() {
    this.tenantStore.refresh();
    this.load();
  }

  private load(): void {
    if (!this.live) return;
    this.loading.set(true);
    this.error.set('');
    this.api.listDetails().subscribe({
      next: (p) => (Array.isArray(p?.items) && p.items.length ? this.show(p.items) : this.loadFromTenants()),
      // GET /sites refuses a system-admin token ("Token does not contain a valid client_id/client_ids claim"), so fall back.
      error: () => this.loadFromTenants(),
    });
  }

  /** Every tenant's sites, as GET /clients lists them (the same data the Tenants screen shows). */
  private loadFromTenants(): void {
    this.clients.listDetails().subscribe({
      next: (p) => this.show((p.items ?? []).flatMap((c) => ((c as { sites?: Partial<ApiSite>[] }).sites ?? []).map((s) => ({ ...s, clientId: c.id, clientName: c.name }) as ApiSite))),
      error: () => { this.loading.set(false); this.error.set(this.i18n.translate('SUPER_ADMIN.SITES_LOAD_FAILED')); },
    });
  }

  private show(items: ApiSite[]): void {
    this.fromApi.set(items);
    this.loading.set(false);
  }

  private toSite(a: ApiSite, tenant: string, i: number): Site {
    const city = a.city ?? '', state = a.state ?? '';
    return {
      id: a.id, tenant, name: a.name ?? '', code: a.code ?? '', type: a.type ?? '', address: a.address ?? '', city, state,
      location: [city, state].filter(Boolean).join(', '), region: (a.region ?? '') as Region, country: a.country ?? '',
      status: (a.status || (a.isActive ? 'Active' : 'Inactive')) as SiteStatus, contactEmail: a.contactEmail ?? '', contactPhone: a.contactPhone ?? '',
      timeZone: a.timeZone ?? '', operatingHours: a.operatingHours ?? '',
      metrics: a.drawerCounts ?? { areas: 0, yardBlocks: 0, gates: 0, equipment: 0 },
      config: { dateFormat: a.dateFormat ?? '', defaultCapacity: a.defaultContainerCapacity ?? 0, gateOperation: !!a.gateOperationEnabled, notifications: !!a.notificationsEnabled },
      locations: (a.locations ?? []).map((l) => ({ ...l, status: l.status === 'Active' ? 'Active' : 'Inactive' })),
      users: [], icon: 'warehouse', hue: (['blue', 'teal', 'amber', 'purple', 'red', 'green'] as const)[i % 6],
    };
  }

  readonly statuses = STATUSES;
  readonly regions = REGIONS;
  readonly countries = COUNTRIES;
  readonly pageSizes = PAGE_SIZES;
  readonly tone = SITE_TONE;

  private readonly api = inject(SiteService);
  private readonly clients = inject(ClientService);
  private readonly tenantStore = inject(TenantStore);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(LocalizationService);
  readonly live = this.tenantStore.live;
  private readonly demo = signal<Site[]>(SITES);
  private readonly fromApi = signal<ApiSite[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  /** Live: sites from the API, with the tenant name looked up by client id. Demo: sample data. */
  readonly sites = computed<Site[]>(() => {
    if (!this.live) return this.demo();
    const names = new Map(this.tenantStore.tenants().map((t) => [t.id, t.name]));
    return this.fromApi().map((a, i) => this.toSite(a, names.get(a.clientId) ?? '', i));
  });
  readonly range = inject(DateRangeService).trendKey;
  readonly search = signal('');
  readonly status = signal<SiteStatus | ''>('');
  readonly region = signal<Region | ''>('');
  readonly country = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(PAGE_SIZES[0]);

  readonly detailId = signal<string | null>(
    SITES.find((s) => s.code === inject(ActivatedRoute).snapshot.queryParamMap.get('site'))?.id ?? null,
  );
  readonly tab = signal<DrawerTab>('overview');
  readonly menu = signal<{ site: Site; top: number; right: number } | null>(null);
  readonly form = signal<{ site: Site | null } | null>(null);
  readonly confirm = signal<Site | null>(null);
  readonly mapFor = signal<Site | null>(null);

  readonly detail = computed(() => this.sites().find((s) => s.id === this.detailId()) ?? null);
  readonly trend = computed(() => TREND[this.range()]);
  readonly counts = computed(() => {
    const all = this.sites();
    const n = (s: SiteStatus) => all.filter((x) => x.status === s).length;
    return { total: all.length, active: n('Active'), inactive: n('Inactive'), locations: all.reduce((a, s) => a + s.locations.length, 0) };
  });

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.sites().filter(
      (s) =>
        (!this.status() || s.status === this.status()) &&
        (!this.region() || s.region === this.region()) &&
        (!this.country() || s.country === this.country()) &&
        (!q || [s.tenant, s.name, s.code, s.location, s.country].some((v) => v.toLowerCase().includes(q))),
    );
  });
  /** Filtered sites grouped by owning tenant, in first-seen order. */
  readonly groups = computed(() => {
    const map = new Map<string, Site[]>();
    for (const site of this.filtered()) map.set(site.tenant, [...(map.get(site.tenant) ?? []), site]);
    return [...map].map(([tenant, sites]) => ({ tenant, sites }));
  });
  /** Pagination counts tenants, so a tenant's sites are never split across pages. */
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.groups().length / this.pageSize())));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly pageGroups = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.groups().slice(start, start + this.pageSize());
  });
  readonly rangeText = computed(() => {
    const total = this.groups().length;
    if (!total) return this.i18n.translate('SUPER_ADMIN.NO_SITES_FOUND');
    const start = (this.currentPage() - 1) * this.pageSize() + 1;
    const sites = this.pageGroups().reduce((n, g) => n + g.sites.length, 0);
    return this.i18n.translate('SUPER_ADMIN.SHOWING_SITE_GROUPS', {
      start,
      end: start + this.pageGroups().length - 1,
      total,
      tenantWord: this.i18n.translate(total === 1 ? 'SUPER_ADMIN.TENANT_SINGULAR' : 'SUPER_ADMIN.TENANT_PLURAL'),
      sites,
      siteWord: this.i18n.translate(sites === 1 ? 'SUPER_ADMIN.SITE_SINGULAR' : 'SUPER_ADMIN.SITE_PLURAL'),
    });
  });

  statusKey(s: SiteStatus): string {
    return (
      {
        Active: 'COMMON.ACTIVE',
        Maintenance: 'SUPER_ADMIN.STATUS_MAINTENANCE',
        Inactive: 'COMMON.INACTIVE',
      }[s] ?? 'COMMON.ACTIVE'
    );
  }
  readonly existingCodes = computed(() => this.sites().map((s) => s.code));
  readonly hasFilters = computed(() => !!(this.search() || this.status() || this.region() || this.country()));

  setSearch(v: string): void { this.search.set(v); this.page.set(1); }
  setStatus(v: string): void { this.status.set(v as SiteStatus | ''); this.page.set(1); }
  setRegion(v: string): void { this.region.set(v as Region | ''); this.page.set(1); }
  setCountry(v: string): void { this.country.set(v); this.page.set(1); }
  setPageSize(v: number): void { this.pageSize.set(v); this.page.set(1); }
  reset(): void { this.search.set(''); this.status.set(''); this.region.set(''); this.country.set(''); this.page.set(1); }


  openDetail(site: Site, tab: DrawerTab = 'overview'): void {
    this.menu.set(null);
    this.tab.set(tab);
    this.detailId.set(site.id);
  }
  openMenu(e: MouseEvent, site: Site): void {
    e.stopPropagation();
    if (this.menu()?.site.id === site.id) return this.menu.set(null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menu.set({ site, top: r.bottom + 4, right: window.innerWidth - r.right });
  }
  openForm(site: Site | null): void {
    this.menu.set(null);
    this.form.set({ site });
  }

  save(d: SiteDraft): void {
    const editing = this.form()?.site;
    if (this.live) return this.saveLive(editing ?? null, d);
    if (editing) {
      this.demo.update((l) =>
        l.map((s) =>
          s.id === editing.id
            ? { ...s, ...d, location: d.city !== s.city || d.state !== s.state ? `${d.city} (${d.state})` : s.location }
            : s,
        ),
      );
    } else {
      const added: Site = {
        ...d, id: `s${Date.now()}`, location: `${d.city} (${d.state})`,
        metrics: { areas: 0, yardBlocks: 0, gates: 0, equipment: 0 },
        config: { dateFormat: 'DD MMM YYYY', defaultCapacity: 5000, gateOperation: false, notifications: true },
        locations: [], users: [], icon: 'warehouse', hue: 'blue',
      };
      this.demo.update((l) => [...l, added]);
      this.page.set(this.pageCount());
    }
    this.form.set(null);
  }

  private saveLive(site: Site | null, d: SiteDraft): void {
    const clientId = this.tenantStore.tenants().find((t) => t.name === d.tenant)?.id;
    if (!clientId) return this.toast.show(this.i18n.translate('SUPER_ADMIN.CHOOSE_TENANT_FOR_SITE'), 'error');
    const body: SiteFields = {
      clientId, name: d.name, code: d.code, type: d.type, address: d.address, city: d.city, state: d.state, region: d.region,
      country: d.country, contactEmail: d.contactEmail, contactPhone: d.contactPhone, status: d.status, timeZone: d.timeZone, operatingHours: d.operatingHours,
    };
    (site ? this.api.updateDetailed(site.id, body) : this.api.createDetailed(body)).subscribe({
      next: () => {
        this.toast.show(this.i18n.translate('SUPER_ADMIN.SAVED_ENTITY', { name: d.name }));
        this.form.set(null);
        this.load();
        this.tenantStore.refresh();
      },
      error: (e) => this.toast.show(apiError(e, this.i18n.translate('SUPER_ADMIN.SITE_SAVE_FAILED')), 'error'),
    });
  }

  askStatus(site: Site): void {
    this.menu.set(null);
    this.confirm.set(site);
  }
  setSiteStatus(id: string, value: string): void {
    const status = value as SiteStatus;
    this.confirm.set(null);
    if (this.live) {
      this.api.setStatus(id, status).subscribe({
        next: () => this.load(),
        error: (e) => this.toast.show(apiError(e, this.i18n.translate('SUPER_ADMIN.STATUS_CHANGE_FAILED')), 'error'),
      });
      return;
    }
    this.demo.update((l) => l.map((s) => (s.id === id ? { ...s, status } : s)));
  }

  addLocation(loc: Omit<SiteLocation, 'id'>): void {
    if (this.live) {
      return void this.api.addLocation(this.detailId()!, loc).subscribe({
        next: () => { this.toast.show(this.i18n.translate('SUPER_ADMIN.ADDED_ENTITY', { name: loc.name })); this.load(); },
        error: (e) => this.toast.show(apiError(e, this.i18n.translate('SUPER_ADMIN.LOCATION_ADD_FAILED')), 'error'),
      });
    }
    this.patchDetail((s) => ({ ...s, locations: [...s.locations, { ...loc, id: `${s.id}-l${Date.now()}` }] }));
  }
  assignUser(u: SiteUser): void {
    if (this.live) return this.toast.show(this.i18n.translate('SUPER_ADMIN.ASSIGN_USER_NOT_CONNECTED'), 'info');
    this.patchDetail((s) => ({ ...s, users: [...s.users, u] }));
  }
  private patchDetail(fn: (s: Site) => Site): void {
    const id = this.detailId();
    this.demo.update((l) => l.map((s) => (s.id === id ? fn(s) : s)));
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
