import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Observable, catchError, concat, forkJoin, map, of, switchMap, toArray } from 'rxjs';
import { ClientService } from 'shared/services/client.service';
import { RoleService } from 'shared/services/role.service';
import { SiteService } from 'shared/services/site.service';
import { UserService } from 'shared/services/user.service';
import { Site as ApiSite } from 'shared/types/site/site.interface';
import { UserListItem as ApiUser } from 'shared/types/user/user.interface';
import { apiError } from '../shared/api-error';
import { TenantStore } from '../tenants/tenant-store.service';
import { AvatarComponent } from '../shared/avatar.component';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { DrawerComponent } from '../shared/drawer.component';
import { TenantLogoComponent } from '../tenants/tenant-logo.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { PagerComponent } from '../shared/pager.component';
import { StatCardComponent } from '../shared/stat-card.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { ToastService } from '../shared/toast.service';
import { USER_TONE, UserAction, UserDetailDrawerComponent } from './user-detail-drawer.component';
import { ResetPasswordDialogComponent } from './reset-password-dialog.component';
import { UserFormComponent } from './user-form.component';
import { ALL_SITES, PAGE_SIZES, ROLES, ROLE_SCOPE, STATUSES, TENANT_NAMES, TENANT_SITES, USERS } from './users.data';
import { DrawerTab, User, UserDraft, UserEvent, UserRole, UserStatus } from './users.models';

interface Pending {
  kind: 'unlock' | 'activate' | 'deactivate' | 'bulk-activate' | 'bulk-deactivate';
  user?: User;
}

@Component({
  selector: 'app-sa-users',
  imports: [
    PageHeaderComponent, StatCardComponent, StatusBadgeComponent, PagerComponent, AvatarComponent,
    UserDetailDrawerComponent, UserFormComponent, ConfirmDialogComponent, ResetPasswordDialogComponent, DrawerComponent, TenantLogoComponent,
  ],
  templateUrl: './users.component.html',
  styleUrls: ['../shared/filter-bar.scss', './users.component.scss'],
})
export class UsersComponent {
  private readonly toast = inject(ToastService);

  private readonly api = inject(UserService);
  private readonly roleApi = inject(RoleService);
  private readonly siteApi = inject(SiteService);
  private readonly clientApi = inject(ClientService);
  private readonly tenantStore = inject(TenantStore);
  readonly live = this.tenantStore.live;
  private readonly demo = signal<User[]>(USERS);
  private readonly fromApi = signal<ApiUser[]>([]);
  private readonly apiSites = signal<ApiSite[]>([]);
  /** Every tenant's sites as GET /clients lists them (the Sites screen's data); GET /sites refuses a system-admin token. */
  private realSites() {
    return this.clientApi.listDetails().pipe(
      map((p) => (p.items ?? []).flatMap((c: any) => ((c.sites ?? []) as any[]).map((s) => ({ ...s, clientId: s.clientId ?? c.id }) as ApiSite))),
      catchError(() => this.siteApi.listSites()),
    );
  }
  private readonly apiRoles = signal<string[]>([]);
  private readonly activity = signal<Map<string, UserEvent[]>>(new Map());
  readonly loading = signal(false);
  readonly error = signal('');

  readonly roles = computed<string[]>(() => (this.live ? this.apiRoles() : ROLES));
  readonly tenants = computed(() => (this.live ? this.tenantStore.tenants().map((t) => t.name) : TENANT_NAMES));
  /** Site names by tenant name. */
  readonly tenantSites = computed<Record<string, string[]>>(() => {
    if (!this.live) return TENANT_SITES;
    const names = new Map(this.tenantStore.tenants().map((t) => [t.id, t.name]));
    const out: Record<string, string[]> = {};
    for (const s of this.apiSites()) (out[names.get(s.clientId) ?? ''] ??= []).push(s.name);
    return out;
  });
  readonly allSites = computed(() => (this.live ? this.apiSites().map((s) => s.name) : ALL_SITES));
  readonly statuses = STATUSES;
  readonly pageSizes = PAGE_SIZES;
  readonly tone = USER_TONE;

  /** Live: users from the API, joined with tenant and site names. Demo: sample data. */
  readonly users = computed<User[]>(() => {
    if (!this.live) return this.demo();
    const tenants = new Map(this.tenantStore.tenants().map((t) => [t.id, t.name]));
        return this.fromApi().map((a) => {
      const tenant = a.clientName ?? tenants.get(a.clientId ?? '') ?? 'Platform';
      const ids = a.assignedSites ?? [];
      return {
        id: a.id, firstName: a.firstName, lastName: a.lastName, username: a.userName, name: a.fullName || `${a.firstName} ${a.lastName}`.trim() || a.userName, email: a.email ?? a.userName, phone: a.mobileNumber ?? '',
        role: (a.roleName || ids[0]?.role || (a.isSystemAdmin ? 'SystemAdmin' : '')) as UserRole, tenant,
        sites: !ids.length && (a.isSystemAdmin || tenant === 'Platform') ? ['All Sites'] : ids.map((x) => x.siteName),
        status: (a.status || (a.isActive ? 'Active' : 'Inactive')) as UserStatus, lastLogin: a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : null,
        createdOn: (a.createdAt ?? '').slice(0, 10), twoFactor: !!a.twoFactorEnabled, events: this.activity().get(a.id) ?? [],
      } satisfies User;
    });
  });

  constructor() {
    this.tenantStore.refresh();
    this.load();
  }

  private load(): void {
    if (!this.live) return;
    this.loading.set(true);
    this.error.set('');
    forkJoin({ users: this.api.listDetails(), sites: this.realSites(), roles: this.roleApi.listRoles() }).subscribe({
      next: ({ users, sites, roles }) => {
        this.fromApi.set(users.items ?? []);
        this.apiSites.set(sites ?? []);
        this.apiRoles.set((roles ?? []).map((r) => r.name));
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); this.error.set('Users could not be loaded. Check your connection and try again.'); },
    });
  }

  readonly search = signal('');
  readonly role = signal<UserRole | ''>('');
  readonly tenant = signal('');
  readonly site = signal('');
  readonly status = signal<UserStatus | ''>('');
  readonly page = signal(1);
  readonly pageSize = signal(PAGE_SIZES[0]);
  readonly selected = signal<ReadonlySet<string>>(new Set());

  readonly detailId = signal<string | null>(null);
  readonly tab = signal<DrawerTab>('overview');
  readonly menu = signal<{ user: User; top: number; right: number } | null>(null);
  readonly form = signal<{ user: User | null; mode?: 'invite' | 'create' } | null>(null);
  readonly pending = signal<Pending | null>(null);
  readonly resetFor = signal<User | null>(null);

  readonly detail = computed(() => this.users().find((u) => u.id === this.detailId()) ?? null);
  readonly counts = computed(() => {
    const all = this.users();
    const n = (s: UserStatus) => all.filter((u) => u.status === s).length;
    return { total: all.length, active: n('Active'), inactive: n('Inactive'), locked: n('Locked') };
  });

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.users().filter(
      (u) =>
        (!this.role() || u.role === this.role()) &&
        (!this.tenant() || u.tenant === this.tenant()) &&
        (!this.site() || u.sites.includes(this.site())) &&
        (!this.status() || u.status === this.status()) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)),
    );
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize())));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly rows = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });
  readonly rangeText = computed(() => {
    const total = this.filtered().length;
    if (!total) return 'No users found';
    const start = (this.currentPage() - 1) * this.pageSize() + 1;
    return `Showing ${start}–${start + this.rows().length - 1} of ${total} users`;
  });
  readonly selectedOnPage = computed(() => this.rows().filter((u) => this.selected().has(u.id)).length);
  readonly existingEmails = computed(() => this.users().map((u) => u.email.toLowerCase()));
  readonly hasFilters = computed(() => !!(this.search() || this.role() || this.tenant() || this.site() || this.status()));

  /** Siblings of a tenant filter: only offer that tenant's sites once chosen. */
  readonly siteFilterOptions = computed(() => (this.tenant() ? this.tenantSites()[this.tenant()] ?? [] : this.allSites()));

  readonly confirmCopy = computed(() => {
    const p = this.pending();
    if (!p) return null;
    if (p.kind === 'bulk-activate' || p.kind === 'bulk-deactivate') {
      const n = this.bulkTargets(p.kind === 'bulk-activate').length;
      const verb = p.kind === 'bulk-activate' ? 'Activate' : 'Deactivate';
      return { title: `${verb} Users`, message: `${verb} ${n} selected user${n === 1 ? '' : 's'}?`, label: verb, danger: p.kind === 'bulk-deactivate' };
    }
    const u = p.user!.name;
    switch (p.kind) {
      case 'unlock': return { title: 'Unlock Account', message: `Unlock ${u}'s account and set it to Active?`, label: 'Unlock', danger: false };
      case 'activate': return { title: 'Activate User', message: `Activate ${u}?`, label: 'Activate', danger: false };
      default: return { title: 'Deactivate User', message: `Deactivate ${u}? They will no longer be able to sign in.`, label: 'Deactivate', danger: true };
    }
  });

  setSearch(v: string): void { this.search.set(v); this.page.set(1); }
  setRole(v: string): void { this.role.set(v as UserRole | ''); this.page.set(1); }
  setTenant(v: string): void {
    this.tenant.set(v);
    if (this.site() && !this.siteFilterOptions().includes(this.site())) this.site.set('');
    this.page.set(1);
  }
  setSite(v: string): void { this.site.set(v); this.page.set(1); }
  setStatus(v: string): void { this.status.set(v as UserStatus | ''); this.page.set(1); }
  setPageSize(v: number): void { this.pageSize.set(v); this.page.set(1); }
  reset(): void { this.search.set(''); this.role.set(''); this.tenant.set(''); this.site.set(''); this.status.set(''); this.page.set(1); }

  toggleRow(id: string): void {
    this.selected.update((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  toggleAllOnPage(checked: boolean): void {
    this.selected.update((s) => { const n = new Set(s); this.rows().forEach((u) => (checked ? n.add(u.id) : n.delete(u.id))); return n; });
  }
  clearSelection(): void { this.selected.set(new Set()); }

  openDetail(u: User, tab: DrawerTab = 'overview'): void {
    this.menu.set(null);
    this.tab.set(tab);
    this.detailId.set(u.id);
    if (this.live) {
      this.api.activity(u.id).subscribe({
        next: (l) => this.activity.update((m) => new Map(m).set(u.id, (l ?? []).map((e) => ({ when: new Date(e.time).toLocaleString(), text: e.title || e.description })))),
        error: () => undefined,
      });
    }
  }
  openMenu(e: MouseEvent, user: User): void {
    e.stopPropagation();
    if (this.menu()?.user.id === user.id) return this.menu.set(null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menu.set({ user, top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  /** Single entry point for row-menu and drawer actions. */
  act(kind: UserAction, user: User): void {
    this.menu.set(null);
    if (kind === 'edit') return this.form.set({ user });
    if (kind === 'reset') return this.resetFor.set(user);
    if (kind === 'resend') {
      if (this.live) {
        return void this.api.resendInvitation(user.id).subscribe({
          next: () => this.toast.show(`Invitation resent to ${user.email}. It is valid for 48 hours.`),
          error: (e) => this.toast.show(apiError(e, 'The invitation could not be resent.'), 'error'),
        });
      }
      this.log(user.id, 'Invitation resend simulated');
      return this.toast.show(`Resend simulated for ${user.name}. No email was sent in this prototype.`, 'info');
    }
    if (kind === 'deactivate' && this.wouldRemoveLastSuperAdmin([user.id])) return this.blockLastSuperAdmin();
    this.pending.set({ kind, user });
  }

  confirmPending(): void {
    const p = this.pending();
    this.pending.set(null);
    if (!p) return;
    if (p.kind === 'bulk-activate' || p.kind === 'bulk-deactivate') return this.applyBulk(p.kind === 'bulk-activate');
    const user = p.user!;
    if (this.live) {
      const done = `${user.name} was ${p.kind === 'deactivate' ? 'deactivated' : p.kind === 'unlock' ? 'unlocked' : 'activated'}.`;
      return p.kind === 'unlock'
        ? this.runLive(this.api.unlock(user.id), done, 'The account could not be unlocked.')
        : this.setActiveLive([user.id], p.kind !== 'deactivate', done);
    }
    switch (p.kind) {
      case 'unlock': this.setStatus1(user.id, 'Active', 'Account unlocked'); return this.toast.show(`${user.name}'s account was unlocked.`);
      case 'activate': this.setStatus1(user.id, 'Active', 'Account activated'); return this.toast.show(`${user.name} was activated.`);
      case 'deactivate': this.setStatus1(user.id, 'Inactive', 'Account deactivated'); return this.toast.show(`${user.name} was deactivated.`);
    }
  }

  confirmReset(): void {
    const u = this.resetFor();
    this.resetFor.set(null);
    if (!u) return;
    if (this.live) {
      this.runLive(this.api.resetPassword(u.id), `A password reset was requested for ${u.email}.`, 'The reset request failed.');
      return;
    }
    this.log(u.id, 'Password reset requested (simulated)');
    this.toast.show(`Password reset request simulated for ${u.name}. No email was sent and no password was generated or shown.`);
  }

  // ---- bulk ----
  private bulkTargets(activate: boolean): User[] {
    const from: UserStatus[] = activate ? ['Inactive', 'Locked'] : ['Active'];
    return this.users().filter((u) => this.selected().has(u.id) && from.includes(u.status));
  }
  askBulk(activate: boolean): void {
    const targets = this.bulkTargets(activate);
    if (!targets.length) return this.toast.show(`None of the selected users can be ${activate ? 'activated' : 'deactivated'}.`, 'info');
    if (!activate && this.wouldRemoveLastSuperAdmin(targets.map((u) => u.id))) return this.blockLastSuperAdmin();
    this.pending.set({ kind: activate ? 'bulk-activate' : 'bulk-deactivate' });
  }
  private applyBulk(activate: boolean): void {
    const ids = new Set(this.bulkTargets(activate).map((u) => u.id));
    if (this.live) {
      this.setActiveLive([...ids], activate, `${ids.size} user${ids.size === 1 ? '' : 's'} ${activate ? 'activated' : 'deactivated'}.`);
      return this.clearSelection();
    }
    const to: UserStatus = activate ? 'Active' : 'Inactive';
    this.demo.update((l) => l.map((u) => (ids.has(u.id) ? { ...u, status: to, events: [{ when: 'Just now', actor: 'Super Admin', text: `Account ${activate ? 'activated' : 'deactivated'} (bulk)` }, ...u.events] } : u)));
    this.toast.show(`${ids.size} user${ids.size === 1 ? '' : 's'} ${activate ? 'activated' : 'deactivated'}.`);
    this.clearSelection();
  }

  // ---- last Super Admin guard ----
  private wouldRemoveLastSuperAdmin(removing: string[]): boolean {
    const activeSA = this.users().filter((u) => u.role === 'Super Admin' && u.status === 'Active');
    return activeSA.length > 0 && activeSA.every((u) => removing.includes(u.id));
  }
  private blockLastSuperAdmin(): void {
    this.toast.show('The last active Super Admin cannot be deactivated or demoted.', 'error');
  }

  // ---- save (invite / edit) ----
  private setActiveLive(ids: string[], active: boolean, message: string): void {
    this.runLive(this.api.bulkStatus(ids, active ? 'Active' : 'Inactive'), message, 'The status could not be changed.');
  }
  private runLive(call: import('rxjs').Observable<unknown>, message: string, failure: string): void {
    call.subscribe({
      next: () => { this.toast.show(message); this.load(); },
      error: (e) => { this.toast.show(apiError(e, failure), 'error'); this.load(); },
    });
  }

  /** Live: edit changes name and phone; a new user is invited by email or created directly with password. */
  private saveLive(editing: User | null, d: UserDraft): void {
    const first = d.firstName.trim();
    // The server requires a last name: when left empty keep the user's existing one.
    const last = d.lastName.trim() || this.fromApi().find((u) => u.id === editing?.id)?.lastName || first;
    const clientId = this.tenantStore.tenants().find((t) => t.name === d.tenant)?.id;
    const siteId = this.apiSites().find((x) => x.name === d.site && x.clientId === clientId)?.id;
    const isCreate = d.mode === 'create';
    const call = editing
      ? this.api.updateDetails(editing.id, { firstName: first, lastName: last, email: editing.email, mobileNumber: d.phone || null }).pipe(switchMap(() => this.changeRole(editing, d)))
      : isCreate
      ? this.api.createUser({
          UserName: d.username.trim() || d.email,
          Password: d.password,
          FirstName: first,
          LastName: last,
          Email: d.email,
          MobileNumber: d.phone || null,
          ClientId: clientId,
          SiteId: siteId,
          Role: d.role,
          SiteRoles: siteId ? [{ SiteId: siteId, Role: d.role }] : undefined,
        })
      : this.api.invite({ userName: d.username.trim() || d.email, firstName: first, lastName: last, email: d.email, mobileNumber: d.phone || null, clientId, role: d.role, siteIds: siteId ? [siteId] : [] });
    call.subscribe({
      next: () => {
        this.toast.show(editing ? `${d.name.trim()} was updated.` : isCreate ? `User ${d.name.trim()} was created successfully.` : `Invitation sent to ${d.email}.`);
        this.form.set(null);
        this.load();
        this.tenantStore.refresh();
      },
      error: (e) => this.toast.show(apiError(e, 'The user could not be saved.'), 'error'),
    });
  }

  /**
   * Edit User: a changed role or site is saved through the user's roles. The new role is given first (a site role when a
   * site is picked, else a client role, as when the user is created), then the old ones are taken away, so the user is
   * never left without a role. Nothing is called when role and site are unchanged.
   */
  private changeRole(editing: User, d: UserDraft): Observable<unknown> {
    const a = this.fromApi().find((u) => u.id === editing.id);
    if (!a || a.isSystemAdmin || !d.role) return of(null);
    const clientId = a.clientId ?? this.tenantStore.tenants().find((t) => t.name === editing.tenant)?.id;
    const siteId = d.site ? this.apiSites().find((x) => x.name === d.site && (!clientId || x.clientId === clientId))?.id : undefined;
    const oldSites = a.assignedSites ?? [];
    const sameSite = !!siteId && oldSites.length === 1 && oldSites[0].siteId === siteId && oldSites[0].role === d.role;
    const sameClient = !siteId && !oldSites.length && a.roleName === d.role;
    if (sameSite || sameClient) return of(null);
    if (!siteId && !clientId) return of(null);

    const give = siteId ? this.api.assignSiteRole(a.id, { SiteId: siteId, Role: d.role }) : this.api.assignClientRole(a.id, { ClientId: clientId!, Role: d.role });
    // Old roles to take away: every site role other than the new one, and the client role when it differs. One that is
    // already gone (404) is fine.
    const removals = [
      ...oldSites.filter((x) => !(x.siteId === siteId && x.role === d.role)).map((x) => this.api.removeSiteRole(a.id, x.siteId, x.role)),
      ...(clientId && a.roleName && !oldSites.some((x) => x.role === a.roleName) && (siteId || a.roleName !== d.role) ? [this.api.removeClientRole(a.id, clientId, a.roleName)] : []),
    ].map((r$) => r$.pipe(catchError((e) => (e?.status === 404 ? of(null) : (this.toast.show(apiError(e, 'The old role could not be removed; the user may have both roles.'), 'error'), of(null))))));
    return give.pipe(switchMap(() => (removals.length ? concat(...removals).pipe(toArray()) : of(null))));
  }

  save(d: UserDraft): void {
    const editing = this.form()?.user;
    if (this.live) return this.saveLive(editing ?? null, d);
    const scope = ROLE_SCOPE[d.role] ?? { tenant: true, site: true };
    const tenant = scope.tenant ? d.tenant : 'Platform';
    const sites = d.role === 'Super Admin' ? ['All Sites'] : d.role === 'Tenant Admin' ? this.tenantSites()[tenant] ?? [] : [d.site];
    if (editing) {
      if (editing.role === 'Super Admin' && d.role !== 'Super Admin' && this.wouldRemoveLastSuperAdmin([editing.id])) return this.blockLastSuperAdmin();
      const roleChanged = editing.role !== d.role;
      this.demo.update((l) =>
        l.map((u) => u.id === editing.id
          ? { ...u, name: d.name.trim(), phone: d.phone, role: d.role, tenant, sites, events: roleChanged ? [{ when: 'Just now', actor: 'Super Admin', text: `Role changed to ${d.role}` }, ...u.events] : u.events }
          : u),
      );
      this.toast.show(`${d.name.trim()} was updated.`);
    } else {
      const isCreate = d.mode === 'create';
      const user: User = {
        id: `u${Date.now()}`, name: d.name.trim(), username: d.username.trim(), email: d.email, phone: d.phone || '—', role: d.role, tenant, sites,
        status: isCreate ? 'Active' : 'Invited', lastLogin: null, createdOn: new Date().toISOString().slice(0, 10), twoFactor: false, invitationExpiry: isCreate ? undefined : d.invitationExpiry,
        events: isCreate
          ? [{ when: 'Just now', actor: 'Super Admin', text: 'User created directly with password' }, { when: 'Just now', actor: 'Super Admin', text: 'Account created' }]
          : [{ when: 'Just now', actor: 'Super Admin', text: `Invitation recorded (expires in ${d.invitationExpiry}), simulated` }, { when: 'Just now', actor: 'Super Admin', text: 'Account created' }],
      };
      this.demo.update((l) => [user, ...l]);
      this.page.set(1);
      this.toast.show(isCreate ? `User ${user.name} was created successfully.` : `Invitation recorded for ${user.name}. No email was sent in this prototype.`);
    }
    this.form.set(null);
  }

  private setStatus1(id: string, status: UserStatus, text: string): void {
    this.demo.update((l) => l.map((u) => (u.id === id ? { ...u, status, events: [{ when: 'Just now', text }, ...u.events] } : u)));
  }
  private log(id: string, text: string): void {
    this.demo.update((l) => l.map((u) => (u.id === id ? { ...u, events: [{ when: 'Just now', text }, ...u.events] } : u)));
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
