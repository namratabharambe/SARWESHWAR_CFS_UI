import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, input, model, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../shared/avatar.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { SITES } from '../sites/sites.data';
import { PERM_GROUPS, ROLE_PERMS } from './users.data';
import { DrawerTab, PermLevel, User, UserStatus } from './users.models';

export type UserAction = 'edit' | 'reset' | 'resend' | 'unlock' | 'activate' | 'deactivate';
const LEVEL_CAPS: Record<PermLevel, string[]> = {
  Manage: ['View', 'Create', 'Edit', 'Manage'], Edit: ['View', 'Edit'], Create: ['View', 'Create'], View: ['View'], None: [],
};
export const USER_TONE: Record<UserStatus, 'success' | 'neutral' | 'error' | 'warning'> = {
  Active: 'success', Inactive: 'neutral', Locked: 'error', Invited: 'warning',
};

@Component({
  selector: 'app-sa-user-drawer',
  imports: [DatePipe, RouterLink, AvatarComponent, StatusBadgeComponent],
  template: `
    <section class="dr" aria-label="User details">
      <header>
        <h2>User Details</h2>
        <div class="hd">
          <div class="more">
            <button type="button" class="x" (click)="toggleMore($event)" aria-haspopup="menu" [attr.aria-expanded]="moreOpen()" aria-label="More actions">
              <span class="material-icons">more_vert</span>
            </button>
            @if (moreOpen()) {
              <div class="mm" role="menu" (click)="$event.stopPropagation()">
                @for (a of actions(); track a.id) {
                  <button type="button" role="menuitem" [class.danger]="a.danger" (click)="pick(a.id)"><span class="material-icons-outlined">{{ a.icon }}</span>{{ a.label }}</button>
                }
              </div>
            }
          </div>
          <button type="button" class="x" (click)="closed.emit()" aria-label="Close user details"><span class="material-icons">close</span></button>
        </div>
      </header>

      <div class="who">
        <app-sa-avatar [name]="user().name" [size]="56" />
        <div>
          <strong class="nm">{{ user().name }}</strong>
          <small>{{ user().email }}</small>
          <div class="badges"><span class="role role--{{ roleKey() }}">{{ user().role }}</span><app-sa-status-badge [label]="user().status" [tone]="tone[user().status]" /></div>
        </div>
      </div>

      <div class="tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="tab.set(t.id)">{{ t.label }}</button>
        }
      </div>

      <div class="pane" role="tabpanel">
        @switch (tab()) {
          @case ('overview') {
            <dl>
              <dt>Full Name</dt><dd>{{ user().name }}</dd>
              <dt>Username</dt><dd>{{ user().username || '—' }}</dd>
              <dt>Email</dt><dd>{{ user().email }}</dd>
              <dt>Phone Number</dt><dd>{{ user().phone }}</dd>
              <dt>Account Status</dt><dd>{{ user().status }}</dd>
              <dt>Assigned Role</dt><dd><span class="role role--{{ roleKey() }}">{{ user().role }}</span></dd>
              <dt>Tenant</dt><dd>{{ user().tenant }}</dd>
              <dt>Assigned Site</dt><dd>{{ user().sites.join(', ') }}</dd>
              <dt>Created Date</dt><dd>{{ user().createdOn | date: 'dd MMM yyyy' }}</dd>
              <dt>Last Login</dt><dd>{{ user().lastLogin ?? 'Never signed in' }}</dd>
              <dt>Two-Factor Auth</dt>
              <dd><app-sa-status-badge [label]="user().twoFactor ? 'Enabled' : 'Not enabled'" [tone]="user().twoFactor ? 'success' : 'neutral'" /></dd>
              @if (user().status === 'Invited') { <dt>Invitation</dt><dd>Pending, expires in {{ user().invitationExpiry }}</dd> }
            </dl>
            <h3>Assigned Sites</h3>
            <div class="chips">@for (s of user().sites; track s) { <span>{{ s }}</span> }</div>
          }
          @case ('permissions') {
            <p class="lead">Assigned role: <span class="role role--{{ roleKey() }}">{{ user().role }}</span></p>
            <table>
              <thead><tr><th>Permission Group</th>@for (c of caps; track c) { <th class="c">{{ c }}</th> }</tr></thead>
              <tbody>
                @for (p of perms(); track p.group) {
                  <tr><td>{{ p.group }}</td>
                    @for (c of caps; track c) {
                      <td class="c">
                        @if (p.caps.includes(c)) { <span class="material-icons ok" [attr.aria-label]="c + ' allowed'">check_circle</span> }
                        @else { <span class="material-icons no" [attr.aria-label]="c + ' not allowed'">remove</span> }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
            <p class="note">Read-only summary for this role. The full permission editor is a separate screen.</p>
          }
          @case ('sites') {
            @if (siteRows().length) {
              <table>
                <thead><tr><th>Site</th><th>Code</th><th>Location</th><th>Access</th><th></th></tr></thead>
                <tbody>
                  @for (s of siteRows(); track s.name) {
                    <tr><td>{{ s.name }}</td><td>{{ s.code }}</td><td>{{ s.location }}</td><td><app-sa-status-badge label="Granted" tone="success" /></td>
                      <td><a class="lnk" routerLink="/super-admin/sites" [queryParams]="{ site: s.code }" [attr.aria-label]="'Open ' + s.name + ' details'">View</a></td></tr>
                  }
                </tbody>
              </table>
              @if (user().sites[0] === 'All Sites') { <p class="note">Super Admins have access to every site.</p> }
            } @else {
              <div class="empty"><span class="material-icons-outlined">location_off</span><strong>No sites assigned</strong><small>This user has no site access yet. Use Edit User to assign one.</small></div>
            }
          }
          @case ('activity') {
            <p class="note top">Illustrative mock events, not from a real backend.</p>
            <ul class="tl">@for (e of user().events; track $index) { <li><span>{{ e.text }}</span><small>{{ e.when }}@if (e.actor) { · by {{ e.actor }} }</small></li> }</ul>
          }
        }
      </div>

      <footer>
        <button type="button" class="btn" (click)="action.emit('edit')"><span class="material-icons">edit</span>Edit User</button>
        <button type="button" class="btn" (click)="action.emit('reset')"><span class="material-icons">lock_reset</span>Reset Password</button>
        @if (user().status === 'Invited') {
          <button type="button" class="btn" (click)="action.emit('resend')"><span class="material-icons">forward_to_inbox</span>Resend Invitation</button>
        }
        @if (user().status === 'Locked') {
          <button type="button" class="btn" (click)="action.emit('unlock')"><span class="material-icons">lock_open</span>Unlock Account</button>
        }
        @if (user().status === 'Inactive') {
          <button type="button" class="btn" (click)="action.emit('activate')"><span class="material-icons">check_circle</span>Activate User</button>
        } @else if (user().status !== 'Invited') {
          <button type="button" class="btn btn--danger" (click)="action.emit('deactivate')"><span class="material-icons">block</span>Deactivate User</button>
        }
      </footer>
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .dr { display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--sa-card); }
    header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 4px; }
    h2 { margin: 0; font-size: 16px; }
    .hd { display: flex; align-items: center; gap: 2px; }
    .more { position: relative; }
    .mm { position: absolute; right: 0; top: calc(100% + 4px); z-index: 5; min-width: 190px; padding: 6px; background: #fff; border: 1px solid var(--sa-border); border-radius: 10px; box-shadow: 0 8px 24px rgba(6, 39, 70, 0.18);
      button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; border-radius: 6px; background: none; font: inherit; font-size: 13px; color: var(--sa-text); cursor: pointer; text-align: left; &:hover { background: #f3f8fd; } .material-icons-outlined { font-size: 18px; } &.danger { color: var(--sa-error); } } }
    .badges { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
    .c { text-align: center; } .ok { color: var(--sa-success); font-size: 18px; } .no { color: #c0cbd8; font-size: 18px; }
    .lnk { color: var(--sa-blue); font-weight: 600; font-size: 12px; text-decoration: none; &:hover { text-decoration: underline; } }
    .empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 28px 12px; text-align: center; color: var(--sa-muted); .material-icons-outlined { font-size: 34px; } strong { color: var(--sa-text); } small { font-size: 12px; } }
    .x { background: none; border: 0; cursor: pointer; color: var(--sa-muted); border-radius: 6px; }
    .who { display: flex; gap: 12px; align-items: center; padding: 8px 16px 12px; small { display: block; font-size: 12px; color: var(--sa-muted); } }
    .nm { display: block; font-size: 15px; }
    .tabs { display: flex; gap: 4px; padding: 0 12px; border-bottom: 1px solid var(--sa-border); overflow-x: auto;
      button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 9px 10px; font: inherit; font-size: 13px; color: var(--sa-muted); cursor: pointer; white-space: nowrap; margin-bottom: -1px;
        &.on { color: var(--sa-text); font-weight: 600; border-bottom-color: var(--sa-yellow); } } }
    .pane { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px; }
    dl { display: grid; grid-template-columns: 130px 1fr; gap: 9px 12px; margin: 0 0 14px; font-size: 12.5px; }
    dt { color: var(--sa-muted); } dd { margin: 0; font-weight: 600; word-break: break-word; }
    h3 { margin: 14px 0 8px; font-size: 13px; small { font-weight: 400; color: var(--sa-muted); } }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; span { padding: 3px 10px; border-radius: 999px; background: #e6f0fa; color: var(--sa-blue); font-size: 12px; } }
    .role { display: inline-block; padding: 2px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; background: #eef2f6; color: #4b5f7a;
      &--super-admin { background: #ece8fa; color: #5b44b5; } &--tenant-admin { background: #e0eefb; color: #0d477e; } &--site-admin { background: #dcf4f4; color: #0e8a8a; } &--viewer { background: #fff0d1; color: #8a5a00; } }
    .lead { margin: 0 0 10px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { text-align: left; background: #f3f8fd; padding: 8px; font-size: 11.5px; }
    td { padding: 8px; border-top: 1px solid var(--sa-border); }
    .lvl { padding: 2px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; background: #eef2f6; color: #6b7d95;
      &--Manage { background: #e3f6ee; color: #067a55; } &--Edit { background: #e0eefb; color: #0d477e; } &--Create { background: #ece8fa; color: #5b44b5; } &--View { background: #fff6d6; color: #8a6a00; } }
    .note { margin: 10px 0 0; font-size: 12px; color: var(--sa-muted); &.top { margin: 0 0 10px; } }
    .tl { list-style: none; margin: 0; padding: 0 0 0 14px; border-left: 2px solid var(--sa-border);
      li { position: relative; padding: 0 0 12px 10px; font-size: 12.5px; &::before { content: ''; position: absolute; left: -20px; top: 4px; width: 8px; height: 8px; border-radius: 50%; background: var(--sa-blue); }
        small { display: block; color: var(--sa-muted); font-size: 11px; } } }
    footer { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--sa-border); background: #f7fafd; }
    .btn { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; font: inherit; font-size: 12.5px; font-weight: 600; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 17px; }
      &--danger { color: var(--sa-error); border-color: #f5b5b5; } }
    button:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class UserDetailDrawerComponent {
  readonly user = input.required<User>();
  readonly tab = model<DrawerTab>('overview');
  readonly closed = output<void>();
  readonly action = output<UserAction>();

  readonly tone = USER_TONE;
  readonly tabs: { id: DrawerTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'permissions', label: 'Roles & Permissions' },
    { id: 'sites', label: 'Sites' },
    { id: 'activity', label: 'Activity' },
  ];

  readonly roleKey = computed(() => this.user().role.toLowerCase().replace(/\s+/g, '-'));
  readonly caps = ['View', 'Create', 'Edit', 'Manage'] as const;
  readonly perms = computed(() => PERM_GROUPS.map((group, i) => ({ group, caps: LEVEL_CAPS[ROLE_PERMS[this.user().role]?.[i] ?? 'None'] })));
  readonly moreOpen = signal(false);
  readonly actions = computed(() => {
    const st = this.user().status;
    const a: { id: UserAction; label: string; icon: string; danger?: boolean }[] = [
      { id: 'edit', label: 'Edit User', icon: 'edit' },
      { id: 'reset', label: 'Reset Password', icon: 'lock_reset' },
    ];
    if (st === 'Invited') a.push({ id: 'resend', label: 'Resend Invitation', icon: 'forward_to_inbox' });
    if (st === 'Locked') a.push({ id: 'unlock', label: 'Unlock Account', icon: 'lock_open' });
    if (st === 'Inactive') a.push({ id: 'activate', label: 'Activate User', icon: 'check_circle' });
    else if (st !== 'Invited') a.push({ id: 'deactivate', label: 'Deactivate User', icon: 'block', danger: true });
    return a;
  });
  toggleMore(e: Event): void { e.stopPropagation(); this.moreOpen.update((v) => !v); }
  pick(id: UserAction): void { this.moreOpen.set(false); this.action.emit(id); }
  @HostListener('document:click') closeMore(): void { if (this.moreOpen()) this.moreOpen.set(false); }
  readonly siteRows = computed(() => {
    const names = this.user().sites[0] === 'All Sites' ? SITES.map((s) => s.name) : this.user().sites;
    return names.map((n) => SITES.find((s) => s.name === n)).filter((s): s is NonNullable<typeof s> => !!s);
  });
}
