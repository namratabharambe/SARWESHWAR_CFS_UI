import { Component, HostListener, computed, inject, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from 'core/auth/auth.service';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';

interface Notice {
  title: string;
  time: string;
  unread: boolean;
}

@Component({
  selector: 'app-sa-topbar',
  imports: [RouterLink],
  template: `
    <header class="tb">
      <!-- Port skyline banner (inline SVG, no external asset) -->
      <svg class="tb__banner" viewBox="0 0 600 64" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
        <g fill="#0d477e" opacity="0.55">
          <rect x="300" y="44" width="40" height="20" /><rect x="342" y="38" width="40" height="26" />
          <rect x="384" y="44" width="40" height="20" /><rect x="426" y="34" width="40" height="30" />
          <rect x="468" y="42" width="40" height="22" /><rect x="510" y="46" width="40" height="18" />
          <rect x="552" y="40" width="48" height="24" />
        </g>
        <g stroke="#2a6aa6" stroke-width="3" fill="none" opacity="0.7">
          <path d="M360 64V8h70M360 8l-18 14M430 8v16M470 64V14h80M470 14l-16 12M550 14v14" />
        </g>
      </svg>

      <button type="button" class="tb__menu" (click)="menu.emit()" aria-label="Open menu">
        <span class="material-icons">menu</span>
      </button>
      <p class="tb__tag">Smarter Yards. Safer Operations.</p>

      <div class="tb__right">
        <div class="tb__pop">
          <button
            type="button"
            class="tb__icon"
            (click)="toggle('notif'); $event.stopPropagation()"
            [attr.aria-expanded]="panel() === 'notif'"
            aria-label="Notifications">
            <span class="material-icons-outlined">notifications</span>
            @if (unread() > 0) {
              <span class="tb__badge">{{ unread() }}</span>
            }
          </button>
          @if (panel() === 'notif') {
            <div class="tb__menu-box tb__notif" (click)="$event.stopPropagation()" role="dialog" aria-label="Notifications">
              <div class="tb__notif-head">
                <strong>Notifications</strong>
                @if (unread() > 0) {
                  <button type="button" (click)="markAllRead()">Mark all read</button>
                }
              </div>
              @for (n of notices(); track n.title) {
                <div class="tb__notice" [class.is-unread]="n.unread">
                  <span>{{ n.title }}</span><small>{{ n.time }}</small>
                </div>
              }
            </div>
          }
        </div>

        <div class="tb__pop">
          <button
            type="button"
            class="tb__profile"
            (click)="toggle('profile'); $event.stopPropagation()"
            [attr.aria-expanded]="panel() === 'profile'"
            aria-haspopup="menu">
            <span class="tb__avatar">{{ initials() }}</span>
            <span class="tb__who"><strong>{{ displayName() }}</strong><small>Super Admin</small></span>
            <span class="material-icons">expand_more</span>
          </button>
          @if (panel() === 'profile') {
            <div class="tb__menu-box tb__prof" role="menu" (click)="$event.stopPropagation()">
              <a role="menuitem" routerLink="/super-admin/settings" (click)="panel.set(null)">
                <span class="material-icons-outlined">settings</span>Settings
              </a>
              <a role="menuitem" href="#" (click)="signOut($event)">
                <span class="material-icons-outlined">logout</span>Sign out
              </a>
            </div>
          }
        </div>
      </div>
    </header>
  `,
  styles: `
    .tb {
      position: relative; display: flex; align-items: center; gap: 12px; height: 64px; padding: 0 24px;
      background: var(--sa-navy); color: #fff; z-index: 30;
    }
    .tb__banner { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .tb > *:not(.tb__banner) { position: relative; }
    .tb__tag { margin: 0; font-size: 14px; font-weight: 500; letter-spacing: 0.02em; }
    .tb__menu { display: none; background: none; border: 0; color: #fff; cursor: pointer; }
    .tb__right { margin-left: auto; display: flex; align-items: center; gap: 14px; }
    .tb__pop { position: relative; }
    button { font: inherit; }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--sa-yellow); outline-offset: 2px; }
    .tb__icon { position: relative; width: 38px; height: 38px; border-radius: 50%; border: 0; cursor: pointer; background: rgba(255,255,255,.12); color: #fff; display: grid; place-items: center; }
    .tb__badge { position: absolute; top: -3px; right: -3px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: var(--sa-error); font-size: 11px; font-weight: 700; display: grid; place-items: center; }
    .tb__profile { display: flex; align-items: center; gap: 10px; background: none; border: 0; color: #fff; cursor: pointer; }
    .tb__avatar { width: 34px; height: 34px; border-radius: 50%; background: var(--sa-yellow); color: var(--sa-navy-dark); font-weight: 700; font-size: 13px; display: grid; place-items: center; }
    .tb__who { display: flex; flex-direction: column; text-align: left; line-height: 1.2; strong { font-size: 13px; } small { font-size: 11px; color: #b6c6db; } }
    .tb__menu-box { position: absolute; right: 0; top: calc(100% + 10px); background: #fff; color: var(--sa-text); border: 1px solid var(--sa-border); border-radius: var(--sa-radius); box-shadow: 0 8px 24px rgba(6,39,70,.18); }
    .tb__notif { width: 320px; max-width: calc(100vw - 32px); }
    .tb__notif-head { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border-bottom: 1px solid var(--sa-border); font-size: 13px;
      button { background: none; border: 0; color: var(--sa-blue); font-size: 12px; cursor: pointer; font-weight: 600; } }
    .tb__notice { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; font-size: 13px; border-bottom: 1px solid var(--sa-border);
      small { color: var(--sa-muted); font-size: 11px; } &.is-unread { background: #f3f8fd; font-weight: 600; } &:last-child { border: 0; } }
    .tb__prof { width: 180px; padding: 6px;
      a { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 8px; color: inherit; text-decoration: none; font-size: 13px; &:hover { background: #f3f8fd; } .material-icons-outlined { font-size: 18px; } } }
    @media (max-width: 900px) {
      .tb { padding: 0 12px; }
      .tb__menu { display: block; }
      .tb__who, .tb__profile .material-icons { display: none; }
      .tb__tag { font-size: 12px; }
    }
    @media (max-width: 520px) { .tb__tag { display: none; } }
  `,
})
export class TopbarComponent {
  readonly auth = inject(SuperAdminAuthService);
  private readonly cfs = inject(AuthService);
  readonly displayName = computed(() => this.auth.user()?.name ?? this.cfs.userName());
  private readonly router = inject(Router);
  readonly initials = computed(() => this.displayName().split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase());
  readonly menu = output<void>();
  readonly panel = signal<'notif' | 'profile' | null>(null);
  readonly notices = signal<Notice[]>([
    { title: 'New tenant registered: ABC Logistics Ltd.', time: '10 mins ago', unread: true },
    { title: 'API key generated for ABC Logistics', time: '2 hours ago', unread: true },
    { title: 'Weekly platform report is ready', time: 'Yesterday', unread: true },
  ]);
  readonly unread = () => this.notices().filter((n) => n.unread).length;

  toggle(p: 'notif' | 'profile'): void {
    this.panel.update((cur) => (cur === p ? null : p));
  }
  signOut(e: Event): void {
    e.preventDefault();
    this.auth.logout();
    if (this.cfs.authenticated()) this.cfs.logout();
    this.router.navigateByUrl('/login');
  }
  markAllRead(): void {
    this.notices.update((l) => l.map((n) => ({ ...n, unread: false })));
  }
  @HostListener('document:click') closeOnOutside(): void {
    this.panel.set(null);
  }
  @HostListener('document:keydown.escape') closeOnEsc(): void {
    this.panel.set(null);
  }
}
