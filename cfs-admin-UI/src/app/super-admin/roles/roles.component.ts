import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { RoleService } from 'shared/services/role.service';
import { UserService } from 'shared/services/user.service';
import { PermissionGroupDto, Role as ApiRole } from 'shared/types/role/role.interface';
import { apiError } from '../shared/api-error';
import { TenantStore } from '../tenants/tenant-store.service';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { ToastService } from '../shared/toast.service';
import { adminGroups, portalGroups } from './permission-catalog';
import { RoleDraft, RoleFormComponent } from './role-form.component';
import { ROLES } from './roles.data';
import { PermGroup, PermMap, Role } from './roles.models';

interface Pending {
  kind: 'save' | 'delete' | 'switch';
  role?: Role;
}

/**
 * Roles & Permissions. The matrix follows the modules themselves: Super Admin sees the Administration console
 * modules, every other role sees the admin portal modules (read from the portal's navigation, so a module added
 * there appears here automatically). Super Admin always has full access; every other role can be edited.
 */
@Component({
  selector: 'app-sa-roles',
  imports: [PageHeaderComponent, RoleFormComponent, ConfirmDialogComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  private readonly roleApi = inject(RoleService);
  private readonly userApi = inject(UserService);
  readonly live = inject(TenantStore).live;
  readonly roles = signal<Role[]>(ROLES);
  readonly selectedId = signal(ROLES[0].id);

  /** Live and the API has the Roles & Permissions endpoints (GET /roles returns isSystem / permissions). */
  readonly connected = signal(false);
  /** Matrix rows from GET /api/permissions; empty = use the local catalog. */
  private readonly apiGroups = signal<PermissionGroupDto[]>([]);
  readonly busy = signal(false);

  constructor() {
    if (!this.live) return;
    this.roles.set([ROLES[0]]);
    this.load();
  }

  /** Live: GET /roles + GET /permissions (+ users, only to count them when the API gives no userCount). */
  private load(selectId?: string): void {
    forkJoin({ roles: this.roleApi.listRoles(), users: this.userApi.listUsers(), groups: this.roleApi.listPermissions() }).subscribe(({ roles, users, groups }) => {
      const count = (name: string) => users.filter((u) => (u.role ?? u.roles?.[0]) === name).length;
      const connected = roles.some((r) => typeof r.isSystem === 'boolean' || Array.isArray(r.permissions));
      this.connected.set(connected);
      this.apiGroups.set(groups ?? []);
      if (!connected) {
        // Older backend: names only, nothing can be saved (same as before the API was extended).
        this.roles.set([ROLES[0], ...roles.map((r) => ({ id: String(r.id), name: r.name, description: r.description ?? '', type: 'System' as const, users: count(r.name), perms: {} }))]);
        return;
      }
      const list = roles.map((r) => this.toRole(r, count(r.name)));
      // Full-access role (SystemAdmin) first, then system roles, then custom ones.
      list.sort((a, b) => Number(!!b.fullAccess) - Number(!!a.fullAccess) || Number(b.type === 'System') - Number(a.type === 'System'));
      this.roles.set(list.length ? list : [ROLES[0]]);
      this.draft.set(null);
      const keep = selectId ?? this.selectedId();
      this.selectedId.set(list.some((r) => r.id === keep) ? keep : (list[0]?.id ?? ROLES[0].id));
    });
  }

  private toRole(r: ApiRole, counted = 0): Role {
    return {
      id: String(r.id),
      apiId: r.id,
      apiName: r.name,
      name: r.displayName || r.name,
      description: r.description ?? '',
      type: r.isSystem ? 'System' : 'Custom',
      users: r.userCount ?? counted,
      perms: Object.fromEntries((r.permissions ?? []).map((c) => [c, true])),
      fullAccess: !!r.fullAccess,
    };
  }

  /** Puts the role the API returned in place of the old one (or reloads when it returned no body). */
  private apply(r: ApiRole | null | undefined, id: string): void {
    if (!r || r.id === undefined || r.id === null) return this.load(id || undefined);
    const next = this.toRole(r, this.roles().find((x) => x.id === id)?.users ?? 0);
    this.roles.update((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? next : x)) : [...l, next]));
    this.draft.set(null);
    this.selectedId.set(next.id);
  }

  /** Runs an API write: one at a time, shows the server's message on failure. */
  private run<T>(call: Observable<T>, fail: string, done: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call.subscribe({
      next: (v) => { this.busy.set(false); done(v); },
      error: (e) => { this.busy.set(false); this.toast.show(apiError(e, fail), 'error'); },
    });
  }

  /** Live on an older backend: roles and permissions can't be created, changed or deleted yet. */
  private blocked(): boolean {
    const no = this.live && !this.connected();
    if (no) this.toast.show('Creating, editing and deleting roles or permissions is not connected to the backend yet.', 'info');
    return no;
  }
  /** Unsaved edits for the selected custom role, null when untouched */
  readonly draft = signal<PermMap | null>(null);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly menu = signal<{ role: Role; top: number; right: number } | null>(null);
  readonly form = signal<{ role: Role | null } | null>(null);
  readonly pending = signal<Pending | null>(null);

  /** API catalog for one portal, as matrix groups; null when the API has none. */
  private fromApi(portal: 'Admin' | 'Site'): PermGroup[] | null {
    const g = this.apiGroups().filter((x) => x.portal === portal);
    return g.length ? g.map((x) => ({ id: x.groupCode, name: x.groupName, icon: x.icon ?? undefined, perms: x.permissions.map((p) => ({ id: p.code, label: p.label })) })) : null;
  }
  private readonly portal = computed<PermGroup[]>(() => this.fromApi('Site') ?? portalGroups(this.auth.moduleCatalog()));
  private readonly admin = computed<PermGroup[]>(() => this.fromApi('Admin') ?? adminGroups());

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? this.roles()[0]);
  /** Only Super Admin is fixed (full access); every other role, system or custom, can be edited. */
  readonly readOnly = computed(() => !!this.selected().fullAccess);
  /** Super Admin manages the Administration console; every other role uses the admin portal. */
  readonly isConsoleRole = computed(() => this.selected().id === 'super-admin' || !!this.selected().fullAccess);
  readonly groups = computed<PermGroup[]>(() => (this.isConsoleRole() ? this.admin() : this.portal()));
  readonly allIds = computed(() => this.groups().flatMap((g) => g.perms.map((p) => p.id)));

  readonly perms = computed<PermMap>(() => this.draft() ?? this.selected().perms);
  readonly dirty = computed(() => {
    const d = this.draft();
    return !!d && this.allIds().some((id) => !!d[id] !== !!this.selected().perms[id]);
  });
  readonly enabledCount = computed(() => this.allIds().filter((id) => this.isOn(id)).length);

  readonly confirmCopy = computed(() => {
    const p = this.pending();
    if (!p) return null;
    if (p.kind === 'save') return { title: 'Save Changes', message: `Save permission changes for ${this.selected().name}?${this.connected() ? ' Users with this role get them at their next sign-in or token refresh.' : ' These are stored in local prototype data only.'}`, label: 'Save Changes', danger: false };
    if (p.kind === 'switch') return { title: 'Discard Changes', message: `You have unsaved changes to ${this.selected().name}. Discard them and switch roles?`, label: 'Discard & Switch', danger: true };
    return { title: 'Delete Role', message: `Delete the custom role ${p.role!.name}? This cannot be undone in this prototype.`, label: 'Delete', danger: true };
  });

  // ---- selection ----
  select(role: Role): void {
    this.menu.set(null);
    if (role.id === this.selectedId()) return;
    if (this.dirty()) return this.pending.set({ kind: 'switch', role });
    this.go(role.id);
  }
  private go(id: string): void {
    this.draft.set(null);
    this.selectedId.set(id);
  }

  // ---- permissions ----
  /** On when switched on for the role, or when the role has full access and nothing says otherwise. */
  isOn(id: string): boolean {
    return this.perms()[id] ?? !!this.selected().fullAccess;
  }
  toggle(id: string, on: boolean): void {
    if (this.readOnly()) return;
    this.draft.set({ ...this.perms(), [id]: on });
  }
  groupState(g: PermGroup): { on: number; all: boolean; some: boolean } {
    const on = g.perms.filter((p) => this.isOn(p.id)).length;
    return { on, all: on === g.perms.length, some: on > 0 && on < g.perms.length };
  }
  toggleGroup(g: PermGroup, on: boolean): void {
    if (this.readOnly()) return;
    const next = { ...this.perms() };
    g.perms.forEach((p) => (next[p.id] = on));
    this.draft.set(next);
  }
  toggleCollapse(id: string): void {
    this.collapsed.update((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  discard(): void { this.draft.set(null); }

  // ---- role menu ----
  openMenu(e: MouseEvent, role: Role): void {
    e.stopPropagation();
    if (this.menu()?.role.id === role.id) return this.menu.set(null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menu.set({ role, top: r.bottom + 4, right: window.innerWidth - r.right });
  }
  edit(role: Role): void { this.menu.set(null); this.form.set({ role }); }
  duplicate(role: Role): void {
    this.menu.set(null);
    if (this.blocked()) return;
    let name = `${role.name} (Copy)`;
    for (let i = 2; this.roles().some((r) => r.name.toLowerCase() === name.toLowerCase()); i++) name = `${role.name} (Copy ${i})`;
    if (this.connected()) {
      return this.run(this.roleApi.createRole({ displayName: name, description: role.description || name, scope: 'Site', copyPermissionsFromRoleId: role.apiId }), `Could not duplicate ${role.name}.`, (r) => {
        this.apply(r, String(r?.id ?? ''));
        this.toast.show(`Created ${name}.`);
      });
    }
    const copy: Role = { ...role, id: `r${Date.now()}`, name, type: 'Custom', users: 0, perms: { ...role.perms }, fullAccess: false };
    this.roles.update((l) => [...l, copy]);
    this.draft.set(null);
    this.selectedId.set(copy.id);
    this.toast.show(`Created ${name}.`);
  }
  askDelete(role: Role): void {
    this.menu.set(null);
    if (role.type === 'System') return this.toast.show('System roles are protected and cannot be deleted.', 'error');
    if (role.users > 0) return this.toast.show(`${role.name} still has ${role.users} assigned user${role.users === 1 ? '' : 's'}. Reassign them before deleting this role.`, 'error');
    this.pending.set({ kind: 'delete', role });
  }

  // ---- create / edit details ----
  saveRole(d: RoleDraft): void {
    if (this.blocked()) return this.form.set(null);
    const editing = this.form()?.role;
    if (this.connected()) {
      if (editing?.type === 'System' && d.name !== editing.name) return this.toast.show("System roles can't be renamed. Only the description can change.", 'error');
      const src = this.roles().find((r) => r.id === d.copyFrom);
      const call = editing
        ? this.roleApi.updateRole(editing.apiId!, { displayName: d.name, description: d.description })
        : this.roleApi.createRole({ displayName: d.name, description: d.description, scope: 'Site', ...(src ? { copyPermissionsFromRoleId: src.apiId } : {}) });
      return this.run(call, editing ? `Could not update ${editing.name}.` : `Could not create ${d.name}.`, (r) => {
        this.form.set(null);
        this.apply(r, editing ? editing.id : String(r?.id ?? ''));
        this.toast.show(editing ? `${d.name} was updated.` : `${d.name} was created. Configure its permissions on the right.`);
      });
    }
    if (editing) {
      this.roles.update((l) => l.map((r) => (r.id === editing.id ? { ...r, name: d.name, description: d.description } : r)));
      this.toast.show(`${d.name} was updated.`);
    } else {
      const src = this.roles().find((r) => r.id === d.copyFrom);
      const role: Role = { id: `r${Date.now()}`, name: d.name, description: d.description, type: 'Custom', users: 0, perms: src ? { ...src.perms } : {} };
      this.roles.update((l) => [...l, role]);
      this.draft.set(null);
      this.selectedId.set(role.id);
      this.toast.show(`${role.name} was created. Configure its permissions on the right.`);
    }
    this.form.set(null);
  }

  // ---- confirm ----
  confirmPending(): void {
    const p = this.pending();
    this.pending.set(null);
    if (!p) return;
    if (p.kind === 'switch') return this.go(p.role!.id);
    if (this.blocked()) return;
    if (this.connected()) return this.confirmLive(p);
    if (p.kind === 'save') {
      const d = this.draft();
      const id = this.selectedId();
      if (d) this.roles.update((l) => l.map((r) => (r.id === id ? { ...r, perms: d } : r)));
      this.draft.set(null);
      return this.toast.show(`Permissions for ${this.selected().name} were saved (local prototype data).`);
    }
    const gone = p.role!;
    this.roles.update((l) => l.filter((r) => r.id !== gone.id));
    if (this.selectedId() === gone.id) this.go(this.roles()[0].id);
    this.toast.show(`${gone.name} was deleted.`);
  }

  private confirmLive(p: Pending): void {
    if (p.kind === 'save') {
      const role = this.selected();
      // PUT replaces the whole list: keep codes this matrix doesn't show (the other portal's) and send the visible ones as ticked.
      const shown = new Set(this.allIds());
      const codes = [...Object.keys(role.perms).filter((c) => role.perms[c] && !shown.has(c)), ...this.allIds().filter((id) => this.isOn(id))];
      return this.run(this.roleApi.savePermissions(role.apiId!, codes), `Could not save permissions for ${role.name}.`, (r) => {
        this.apply(r, role.id);
        this.toast.show(`Permissions for ${role.name} were saved.`);
      });
    }
    if (p.kind !== 'delete') return;
    const gone = p.role!;
    this.run(this.roleApi.deleteRole(gone.apiId!), `Could not delete ${gone.name}.`, () => {
      this.roles.update((l) => l.filter((r) => r.id !== gone.id));
      if (this.selectedId() === gone.id) this.go(this.roles()[0].id);
      this.toast.show(`${gone.name} was deleted.`);
    });
  }

  // ---- export ----
  exportMatrix(): void {
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [['Role', 'Module', 'Permission', 'Allowed'].map(q).join(',')];
    for (const g of this.groups()) for (const p of g.perms) lines.push([this.selected().name, g.name, p.label, this.isOn(p.id) ? 'Yes' : 'No'].map(q).join(','));
    const file = `permission-matrix-${this.selected().name.toLowerCase().replace(/\s+/g, '-')}.csv`;
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    URL.revokeObjectURL(url);
    this.toast.show(`Exported ${file}${this.dirty() ? ' (includes unsaved changes)' : ''}.`);
  }

  /** Hand-off for the backend team: the exact POST /roles and PUT /roles/{id}/permissions bodies for the selected role, including unsaved ticks. */
  exportSpec(): void {
    const r = this.selected();
    const spec = {
      createRole: { displayName: r.name, description: r.description, scope: this.isConsoleRole() ? 'Admin' : 'Site' },
      savePermissions: { permissions: this.allIds().filter((id) => this.isOn(id)) },
    };
    const file = `role-spec-${r.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    URL.revokeObjectURL(url);
    this.toast.show(`Exported ${file}.`);
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
