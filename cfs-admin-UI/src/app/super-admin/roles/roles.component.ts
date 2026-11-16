import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { RoleService } from 'shared/services/role.service';
import { UserService } from 'shared/services/user.service';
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

  constructor() {
    if (!this.live) return;
    // Live: the role names come from the portal API. It stores no permissions, so the matrix stays on screen only.
    this.roles.set([ROLES[0]]);
    forkJoin({ roles: this.roleApi.listRoles(), users: this.userApi.listUsers() }).subscribe(({ roles, users }) => {
      const count = (name: string) => users.filter((u) => (u.role ?? u.roles?.[0]) === name).length;
      this.roles.set([ROLES[0], ...roles.map((r) => ({ id: r.id, name: r.name, description: r.description ?? '', type: 'System' as const, users: count(r.name), perms: {} }))]);
    });
  }

  /** Live: roles and permissions can't be created, changed or deleted until the backend supports it. */
  private blocked(): boolean {
    if (this.live) this.toast.show('Creating, editing and deleting roles or permissions is not connected to the backend yet.', 'info');
    return this.live;
  }
  /** Unsaved edits for the selected custom role, null when untouched */
  readonly draft = signal<PermMap | null>(null);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly menu = signal<{ role: Role; top: number; right: number } | null>(null);
  readonly form = signal<{ role: Role | null } | null>(null);
  readonly pending = signal<Pending | null>(null);

  private readonly portal = computed<PermGroup[]>(() => portalGroups(this.auth.moduleCatalog()));
  private readonly admin = computed<PermGroup[]>(() => adminGroups());

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? this.roles()[0]);
  /** Only Super Admin is fixed (full access); every other role, system or custom, can be edited. */
  readonly readOnly = computed(() => !!this.selected().fullAccess);
  /** Super Admin manages the Administration console; every other role uses the admin portal. */
  readonly isConsoleRole = computed(() => this.selected().id === 'super-admin');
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
    if (p.kind === 'save') return { title: 'Save Changes', message: `Save permission changes for ${this.selected().name}? These are stored in local prototype data only.`, label: 'Save Changes', danger: false };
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
