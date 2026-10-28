import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { StatCardComponent } from '../shared/stat-card.component';
import { ToastService } from '../shared/toast.service';
import { RoleDraft, RoleFormComponent } from './role-form.component';
import { ALL_PERM_IDS, GROUPS, ROLES } from './roles.data';
import { PermGroup, PermMap, Role } from './roles.models';

interface Pending {
  kind: 'save' | 'delete' | 'switch';
  role?: Role;
}

@Component({
  selector: 'app-sa-roles',
  imports: [PageHeaderComponent, StatCardComponent, RoleFormComponent, ConfirmDialogComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss',
})
export class RolesComponent {
  private readonly toast = inject(ToastService);

  readonly groups = GROUPS;
  readonly totalPerms = ALL_PERM_IDS.length;

  readonly roles = signal<Role[]>(ROLES);
  readonly selectedId = signal(ROLES[0].id);
  readonly search = signal('');
  /** Unsaved edits for the selected custom role, null when untouched */
  readonly draft = signal<PermMap | null>(null);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly menu = signal<{ role: Role; top: number; right: number } | null>(null);
  readonly form = signal<{ role: Role | null } | null>(null);
  readonly pending = signal<Pending | null>(null);

  readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? this.roles()[0]);
  readonly readOnly = computed(() => this.selected().type === 'System');
  readonly perms = computed<PermMap>(() => this.draft() ?? this.selected().perms);
  readonly dirty = computed(() => {
    const d = this.draft();
    return !!d && ALL_PERM_IDS.some((id) => d[id] !== this.selected().perms[id]);
  });
  readonly enabledCount = computed(() => ALL_PERM_IDS.filter((id) => this.perms()[id]).length);

  readonly counts = computed(() => {
    const all = this.roles();
    return { total: all.length, system: all.filter((r) => r.type === 'System').length, custom: all.filter((r) => r.type === 'Custom').length };
  });
  readonly visible = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.roles().filter((r) => !q || r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
  });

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
  isOn(id: string): boolean { return !!this.perms()[id]; }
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
  toggleCollapse(name: string): void {
    this.collapsed.update((s) => { const n = new Set(s); n.has(name) ? n.delete(name) : n.add(name); return n; });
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
    let name = `${role.name} (Copy)`;
    for (let i = 2; this.roles().some((r) => r.name.toLowerCase() === name.toLowerCase()); i++) name = `${role.name} (Copy ${i})`;
    const copy: Role = { ...role, id: `r${Date.now()}`, name, type: 'Custom', users: 0, perms: { ...role.perms } };
    this.roles.update((l) => [...l, copy]);
    if (this.dirty()) this.draft.set(null);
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
    const editing = this.form()?.role;
    if (editing) {
      this.roles.update((l) => l.map((r) => (r.id === editing.id ? { ...r, name: d.name, description: d.description } : r)));
      this.toast.show(`${d.name} was updated.`);
    } else {
      const src = this.roles().find((r) => r.id === d.copyFrom);
      const role: Role = {
        id: `r${Date.now()}`, name: d.name, description: d.description, type: 'Custom', users: 0,
        perms: src ? { ...src.perms } : Object.fromEntries(ALL_PERM_IDS.map((id) => [id, false])),
      };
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
    const lines = [['Role', 'Permission Group', 'Permission', 'Allowed'].map(q).join(',')];
    for (const g of GROUPS) for (const p of g.perms) lines.push([this.selected().name, g.name, p.label, this.isOn(p.id) ? 'Yes' : 'No'].map(q).join(','));
    const file = `permission-matrix-${this.selected().name.toLowerCase().replace(/\s+/g, '-')}.csv`;
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    URL.revokeObjectURL(url);
    this.toast.show(`Exported ${file}${this.dirty() ? ' (includes unsaved changes)' : ''}.`);
  }

  @HostListener('document:click') @HostListener('window:resize') @HostListener('window:scroll') closeMenu(): void {
    if (this.menu()) this.menu.set(null);
  }
}
