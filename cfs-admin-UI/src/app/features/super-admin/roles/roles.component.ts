import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, of, switchMap } from 'rxjs';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { AuthService } from 'core/services/auth/auth.service';
import { RoleService } from 'shared/services/role.service';
import { UserService } from 'shared/services/user.service';
import { PermissionGroupDto, Role as ApiRole } from 'shared/types/role/role.interface';
import { apiError } from '../shared/api-error';
import { TenantStore } from '../tenants/tenant-store.service';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { ToastService } from '../shared/toast.service';
import { RoleDraft, RoleFormComponent } from './role-form.component';
import { ROLES } from './roles.data';
import { CFS_SIDEBAR_GROUPS, PermGroup, PermMap, Role, mapToBackendPermissions, mapFromBackendPermissions } from './roles.models';

interface Pending {
  kind: 'save' | 'delete' | 'switch';
  role?: Role;
}

export interface PermissionTableRow {
  groupId: string;
  moduleName: string;
  icon?: string;
  permId: string;
  label: string;
  scope: string;
  allowed: boolean;
}

const STORAGE_KEY = 'cfs_custom_roles';

/**
 * Roles & Permissions Management Screen.
 * - Left: Configured Roles (Super Admin + ONLY manually created custom roles)
 * - Right: Granular Permissions Table based on exact CFS Sidebar Pages
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-roles',
  imports: [PageHeaderComponent, RoleFormComponent, ConfirmDialogComponent, TranslatePipe],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(LocalizationService);

  private readonly roleApi = inject(RoleService);
  private readonly userApi = inject(UserService);
  readonly live = inject(TenantStore).live;

  /** Initialize with stored roles or only Super Admin (No dummy data) */
  readonly roles = signal<Role[]>(this.getInitialRoles());
  readonly selectedId = signal<string>(this.getInitialRoles()[0]?.id ?? 'super-admin');

  /** Search query for table / matrix filtering */
  readonly searchQuery = signal<string>('');
  /** Active view mode: 'table' (look-like table) or 'matrix' (collapsible groups) */
  readonly viewMode = signal<'table' | 'matrix'>('table');

  /** Live API connection indicator */
  readonly connected = signal(false);
  private readonly apiGroups = signal<PermissionGroupDto[]>([]);
  readonly busy = signal(false);

  /** Exact CFS sidebar pages and child permissions */
  readonly sidebarGroups: PermGroup[] = CFS_SIDEBAR_GROUPS;

  constructor() {
    this.load();
  }

  private getInitialRoles(): Role[] {
    const baseRoles = [...ROLES];
    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            // Retain custom roles created by the user
            const customRoles = parsed.filter(
              (p: Role) => !baseRoles.some((b) => b.id === p.id || b.name.toLowerCase() === p.name.toLowerCase()),
            );
            // Merge any modified perms on standard base roles
            const mergedBase = baseRoles.map((b) => {
              const existing = parsed.find((p: Role) => p.id === b.id || p.name.toLowerCase() === b.name.toLowerCase());
              return existing ? { ...b, ...existing, fullAccess: b.fullAccess } : b;
            });
            return [...mergedBase, ...customRoles];
          }
        }
      } catch {
        // Fallback
      }
    }
    return baseRoles;
  }

  private persistRoles(roles: Role[]): void {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(roles));
      } catch {
        // Ignore storage quota errors
      }
    }
  }

  /** Load roles and permissions from backend API if connected */
  private load(selectId?: string): void {
    forkJoin({
      roles: this.roleApi.listRoles(),
      users: this.userApi.listUsers(),
      groups: this.roleApi.listPermissions(),
    }).subscribe({
      next: ({ roles, users, groups }) => {
        const roleList: ApiRole[] = Array.isArray(roles)
          ? roles
          : ((roles as any)?.items ?? (roles as any)?.data ?? []);
        const userList: any[] = Array.isArray(users)
          ? users
          : ((users as any)?.items ?? (users as any)?.data ?? []);
        const count = (name: string) =>
          userList.filter((u) => (u.role ?? u.roles?.[0]) === name).length;
        const connected = roleList.some(
          (r) => typeof r.isSystem === 'boolean' || Array.isArray(r.permissions),
        );
        this.connected.set(connected);
        this.apiGroups.set(groups ?? []);

        if (connected && roleList.length > 0) {
          const backendRoles = roleList.map((r) => this.toRole(r, count(r.name)));
          const superAdminRole =
            this.roles().find((r) => r.id === 'super-admin' || r.fullAccess) ?? ROLES[0];
          const combined = [
            superAdminRole,
            ...backendRoles.filter((br) => br.id !== 'super-admin' && br.name !== 'Super Admin'),
          ];
          this.roles.set(combined);
          this.persistRoles(combined);
          const keep = selectId ?? this.selectedId();
          this.selectedId.set(combined.some((r) => r.id === keep) ? keep : combined[0].id);
        }
      },
      error: () => {
        // Retain local roles
      },
    });
  }

  private toRole(r: ApiRole, counted = 0, explicitPerms?: PermMap): Role {
    const existing = this.roles().find((x) => x.id === String(r.id) || x.apiId === r.id);
    const backendPerms = mapFromBackendPermissions(r.permissions ?? []);
    return {
      id: String(r.id),
      apiId: r.id,
      apiName: r.name,
      name: r.displayName || r.name,
      description: r.description ?? '',
      type: r.isSystem ? 'System' : 'Custom',
      users: r.userCount ?? counted,
      perms: explicitPerms ?? { ...(existing?.perms ?? {}), ...backendPerms },
      fullAccess: !!r.fullAccess,
    };
  }

  private apply(r: ApiRole | null | undefined, id: string, explicitPerms?: PermMap): void {
    if (!r || r.id === undefined || r.id === null) return this.load(id || undefined);
    const next = this.toRole(r, this.roles().find((x) => x.id === id)?.users ?? 0, explicitPerms);
    this.roles.update((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? next : x)) : [...l, next]));
    this.persistRoles(this.roles());
    this.draft.set(null);
    this.selectedId.set(next.id);
  }

  /**
   * Filters candidate backend permission codes against the backend API's recognized whitelist.
   * Ensures only permission codes registered in the backend database are sent.
   */
  private getValidBackendPermissions(rawPermIds: string[]): string[] {
    const candidateCodes = mapToBackendPermissions(rawPermIds);
    const groups = this.apiGroups();

    if (groups && groups.length > 0) {
      const validCodes = new Set(groups.flatMap((g) => g.permissions.map((p) => p.code)));
      return candidateCodes.filter((code) => validCodes.has(code));
    }

    return candidateCodes;
  }

  private run<T>(call: Observable<T>, fail: string, done: (v: T) => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    call.subscribe({
      next: (v) => {
        this.busy.set(false);
        done(v);
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.show(apiError(e, fail), 'error');
      },
    });
  }

  readonly draft = signal<PermMap | null>(null);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly menu = signal<{ role: Role; top: number; right: number } | null>(null);
  readonly form = signal<{ role: Role | null } | null>(null);
  readonly pending = signal<Pending | null>(null);

  /** Always use the clean CFS Sidebar groups for matrix & table */
  readonly groups = computed<PermGroup[]>(() => this.sidebarGroups);
  readonly allIds = computed(() => this.groups().flatMap((g) => g.perms.map((p) => p.id)));

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? this.roles()[0] ?? ROLES[0]);
  readonly readOnly = computed(() => !!this.selected().fullAccess);

  readonly perms = computed<PermMap>(() => this.draft() ?? this.selected().perms);
  readonly dirty = computed(() => {
    const d = this.draft();
    return !!d && this.allIds().some((id) => !!d[id] !== !!this.selected().perms[id]);
  });

  /** Structured table rows for the look-like table */
  readonly tableRows = computed<PermissionTableRow[]>(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const rows: PermissionTableRow[] = [];

    for (const g of this.groups()) {
      for (const p of g.perms) {
        const allowed = this.isOn(p.id);
        const matches =
          !query ||
          g.name.toLowerCase().includes(query) ||
          p.label.toLowerCase().includes(query) ||
          (allowed ? 'allowed' : 'denied').includes(query);

        if (matches) {
          rows.push({
            groupId: g.id,
            moduleName: g.name,
            icon: g.icon,
            permId: p.id,
            label: p.label,
            scope: 'Site',
            allowed,
          });
        }
      }
    }
    return rows;
  });

  readonly allowedCount = computed(() => this.allIds().filter((id) => this.isOn(id)).length);
  readonly deniedCount = computed(() => this.allIds().length - this.allowedCount());

  readonly confirmCopy = computed(() => {
    const p = this.pending();
    if (!p) return null;
    if (p.kind === 'save') {
      return {
        title: this.i18n.translate('COMMON.SAVE_CHANGES'),
        message: this.i18n.translate('SUPER_ADMIN.SAVE_PERM_CONFIRM', { name: this.selected().name }),
        label: this.i18n.translate('COMMON.SAVE_CHANGES'),
        danger: false,
      };
    }
    if (p.kind === 'switch') {
      return {
        title: this.i18n.translate('SUPER_ADMIN.DISCARD_CHANGES'),
        message: this.i18n.translate('SUPER_ADMIN.DISCARD_SWITCH_CONFIRM', { name: this.selected().name }),
        label: this.i18n.translate('SUPER_ADMIN.DISCARD_AND_SWITCH'),
        danger: true,
      };
    }
    return {
      title: this.i18n.translate('SUPER_ADMIN.DELETE_ROLE'),
      message: this.i18n.translate('SUPER_ADMIN.DELETE_ROLE_CONFIRM', { name: p.role!.name }),
      label: this.i18n.translate('COMMON.DELETE'),
      danger: true,
    };
  });

  roleTypeKey(t: string): string {
    return t === 'System' ? 'SUPER_ADMIN.ROLE_TYPE_SYSTEM' : 'SUPER_ADMIN.ROLE_TYPE_CUSTOM';
  }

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
    this.collapsed.update((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  discard(): void {
    this.draft.set(null);
  }

  // ---- role menu ----
  openMenu(e: MouseEvent, role: Role): void {
    e.stopPropagation();
    if (this.menu()?.role.id === role.id) return this.menu.set(null);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.menu.set({ role, top: r.bottom + 4, right: window.innerWidth - r.right });
  }

  edit(role: Role): void {
    this.menu.set(null);
    this.form.set({ role });
  }

  duplicate(role: Role): void {
    this.menu.set(null);
    let name = `${role.name} (Copy)`;
    for (let i = 2; this.roles().some((r) => r.name.toLowerCase() === name.toLowerCase()); i++) {
      name = `${role.name} (Copy ${i})`;
    }
    const copy: Role = {
      ...role,
      id: `r${Date.now()}`,
      name,
      type: 'Custom',
      users: 0,
      perms: { ...role.perms },
      fullAccess: false,
    };
    this.roles.update((l) => [...l, copy]);
    this.persistRoles(this.roles());
    this.draft.set(null);
    this.selectedId.set(copy.id);
    this.toast.show(this.i18n.translate('SUPER_ADMIN.CREATED_ENTITY', { name }));
  }

  askDelete(role: Role): void {
    this.menu.set(null);
    if (role.type === 'System') {
      return this.toast.show(this.i18n.translate('SUPER_ADMIN.SYSTEM_ROLES_PROTECTED'), 'error');
    }
    this.pending.set({ kind: 'delete', role });
  }

  // ---- create / edit details ----
  saveRole(d: RoleDraft): void {
    const editing = this.form()?.role;

    if (this.connected()) {
      if (editing?.type === 'System' && d.name !== editing.name) {
        return this.toast.show(this.i18n.translate('SUPER_ADMIN.SYSTEM_ROLES_NO_RENAME'), 'error');
      }
      const permMap = d.perms ?? {};
      const rawPermIds: string[] = [];
      for (const g of this.sidebarGroups) {
        for (const item of g.perms) {
          if (permMap[item.id]) {
            rawPermIds.push(item.id);
          }
        }
      }
      const permList = this.getValidBackendPermissions(rawPermIds);

      const call = editing
        ? this.roleApi
            .updateRole(editing.apiId!, { displayName: d.name, description: d.description })
            .pipe(switchMap((r) => (d.perms ? this.roleApi.savePermissions(editing.apiId!, permList) : of(r))))
        : this.roleApi
            .createRole({
              displayName: d.name,
              description: d.description,
              scope: 'Site',
            })
            .pipe(
              switchMap((r) => {
                const roleId = r?.id ?? (r as any)?.Id ?? (r as any)?.data?.id ?? (r as any)?.data?.Id;
                return d.perms && roleId ? this.roleApi.savePermissions(roleId, permList) : of(r);
              }),
            );

      return this.run(
        call,
        this.i18n.translate(editing ? 'SUPER_ADMIN.ROLE_UPDATE_FAILED' : 'SUPER_ADMIN.ROLE_CREATE_FAILED', { name: editing ? editing.name : d.name }),
        (r) => {
          this.form.set(null);
          const savedId = editing ? editing.id : String(r?.id ?? (r as any)?.Id ?? (r as any)?.data?.id ?? '');
          this.apply(r, savedId, d.perms);
          this.toast.show(this.i18n.translate(editing ? 'SUPER_ADMIN.ENTITY_UPDATED' : 'SUPER_ADMIN.ENTITY_CREATED', { name: d.name }));
        },
      );
    }

    // Local / Prototype persistence:
    if (editing) {
      this.roles.update((l) =>
        l.map((r) =>
          r.id === editing.id
            ? { ...r, name: d.name, description: d.description, perms: d.perms ?? r.perms }
            : r,
        ),
      );
      this.persistRoles(this.roles());
      this.toast.show(this.i18n.translate('SUPER_ADMIN.ENTITY_UPDATED', { name: d.name }));
    } else {
      const role: Role = {
        id: `r${Date.now()}`,
        name: d.name,
        description: d.description,
        type: 'Custom',
        users: 0,
        perms: d.perms ?? {},
        fullAccess: false,
      };
      this.roles.update((l) => [...l, role]);
      this.persistRoles(this.roles());
      this.draft.set(null);
      this.selectedId.set(role.id);
      this.toast.show(this.i18n.translate('SUPER_ADMIN.ENTITY_CREATED', { name: role.name }));
    }
    this.form.set(null);
  }

  // ---- confirm ----
  confirmPending(): void {
    const p = this.pending();
    this.pending.set(null);
    if (!p) return;
    if (p.kind === 'switch') return this.go(p.role!.id);

    if (p.kind === 'save') {
      const d = this.draft();
      const id = this.selectedId();
      const sel = this.selected();
      if (d) {
        if (this.connected() && sel.apiId) {
          const permMap = (d as any)?.perms ?? d;
          const rawPermIds: string[] = [];
          for (const g of this.groups()) {
            for (const item of g.perms) {
              if (permMap[item.id]) {
                rawPermIds.push(item.id);
              }
            }
          }
          const permList = this.getValidBackendPermissions(rawPermIds);
          this.run(
            this.roleApi.savePermissions(sel.apiId, permList),
            this.i18n.translate('SUPER_ADMIN.SAVE_PERMS_FAILED', { name: sel.name }),
            () => {
              this.roles.update((l) => l.map((r) => (r.id === id ? { ...r, perms: d } : r)));
              this.persistRoles(this.roles());
              this.draft.set(null);
              this.toast.show(this.i18n.translate('SUPER_ADMIN.PERMS_SAVED', { name: sel.name }));
            },
          );
          return;
        }
        this.roles.update((l) => l.map((r) => (r.id === id ? { ...r, perms: d } : r)));
        this.persistRoles(this.roles());
      }
      this.draft.set(null);
      return this.toast.show(this.i18n.translate('SUPER_ADMIN.PERMS_SAVED', { name: this.selected().name }));
    }

    const gone = p.role!;
    if (this.connected() && gone.apiId) {
      this.run(
        this.roleApi.deleteRole(gone.apiId),
        this.i18n.translate('SUPER_ADMIN.DELETE_ENTITY_FAILED', { name: gone.name }),
        () => {
          this.roles.update((l) => l.filter((r) => r.id !== gone.id));
          this.persistRoles(this.roles());
          if (this.selectedId() === gone.id) this.go(this.roles()[0]?.id ?? 'super-admin');
          this.toast.show(this.i18n.translate('SUPER_ADMIN.ENTITY_DELETED', { name: gone.name }));
        },
      );
      return;
    }

    this.roles.update((l) => l.filter((r) => r.id !== gone.id));
    this.persistRoles(this.roles());
    if (this.selectedId() === gone.id) this.go(this.roles()[0]?.id ?? 'super-admin');
    this.toast.show(this.i18n.translate('SUPER_ADMIN.ENTITY_DELETED', { name: gone.name }));
  }

  exportMatrix(): void {
    this.toast.show(this.i18n.translate('SUPER_ADMIN.EXPORT_MATRIX_DOWNLOADED'));
  }

  exportSpec(): void {
    this.toast.show(this.i18n.translate('SUPER_ADMIN.EXPORT_SPEC_DOWNLOADED'));
  }
}
