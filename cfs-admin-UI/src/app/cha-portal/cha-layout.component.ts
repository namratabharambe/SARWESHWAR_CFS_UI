import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { Component, DestroyRef, ElementRef, ViewEncapsulation, computed, effect, inject, signal, viewChild } from '@angular/core';
import { AuthService } from 'core/auth/auth.service';
import { ProfileDialogComponent } from '../layout/shell/profile-dialog.component';
import { NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ToastHostComponent } from '../super-admin/shared/toast-host.component';
import { Alert, alertIcon, alertLink, alertTone } from './cha.data';
import { CHA_DEMO, ChaStore } from './cha.store';

const NAV = [
  { to: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: 'containers', label: 'Container Search', icon: 'search' },
  { to: 'holds', label: 'Customs Holds', icon: 'front_hand' },
  { to: 'requests', label: 'My Requests', icon: 'assignment' },
  { to: 'appointments', label: 'Appointments', icon: 'event' },
  { to: 'documents', label: 'Documents', icon: 'description' },
  { to: 'reports', label: 'Reports', icon: 'bar_chart' },
  { to: 'audit', label: 'Administration', icon: 'admin_panel_settings' },
];

@Component({
  selector: 'app-cha-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent, ProfileDialogComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: './cha.scss',
  template: `
    <div class="cha">
      <aside class="cha-sb" [class.open]="open()" aria-label="Primary">
        <div class="brand">
          <img src="assets/images/logo.png" alt="Prosper" />
          <div><strong>Prosper</strong><small>SMARTYARD 2.0</small></div>
          <button type="button" class="close" (click)="open.set(false)" aria-label="Close menu"><span class="material-icons">close</span></button>
        </div>
        <nav>
          @for (n of nav; track n.to) {
            <a class="item" [routerLink]="['/cha', n.to]" routerLinkActive="active" (click)="open.set(false)">
              <span class="material-icons-outlined">{{ n.icon }}</span>{{ n.label }}
            </a>
          }
        </nav>
      </aside>
      @if (open()) { <div class="cha__backdrop" (click)="open.set(false)" aria-hidden="true"></div> }

      <div class="cha__main">
        <header class="cha-top">
          <button type="button" class="menu" (click)="open.set(true)" aria-label="Open menu"><span class="material-icons">menu</span></button>
          <select aria-label="Terminal"><option>All Terminals</option><option>Nhava Sheva CFS</option><option>Mundra CFS</option></select>
          @if (searchOpen()) {
            <label class="search">
              <span class="material-icons">search</span>
              <input #q id="cha-top-search" placeholder="Search containers, BOE, DO, request no..." aria-label="Search"
                (keydown.enter)="search(q.value)" (keydown.escape)="searchOpen.set(false)" (blur)="q.value.trim() || searchOpen.set(false)" />
            </label>
          } @else {
            <button type="button" class="icon-btn" (click)="openSearch()" aria-label="Search" title="Search"><span class="material-icons">search</span></button>
          }
          <span class="sp"></span>
          <span class="chip" [style.background]="store.live() ? '#e3f6ee' : '#fef3d9'" [style.color]="store.live() ? 'var(--sa-success)' : '#92400e'">{{ store.live() ? 'Live data' : 'Demo data' }}</span>
          <button type="button" class="bell" (click)="alertsOpen.set(!alertsOpen()); userOpen.set(false)" aria-label="Notifications" aria-haspopup="true" [attr.aria-expanded]="alertsOpen()">
            <span class="material-icons-outlined">notifications</span>
            @if (store.unread()) { <b>{{ store.unread() }}</b> }
          </button>
          <!-- Account avatar + popover: same look and actions as the main CFS shell. -->
          <div class="relative" (keydown.escape)="userOpen.set(false)">
            <button type="button"
              class="user-avatar-btn flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-black tracking-wider text-white shadow-md shadow-blue-600/25 transition-transform duration-200 hover:scale-105 active:scale-95"
              (click)="toggleUser()" aria-haspopup="true" [attr.aria-expanded]="userOpen()" [attr.aria-label]="'Account: ' + me().name" [title]="'Account: ' + me().name">
              {{ me().initials }}
            </button>
            @if (userOpen()) {
              <div class="fixed inset-0 z-40" (click)="userOpen.set(false)" aria-hidden="true"></div>
              <div class="absolute top-12 right-0 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl" role="menu" aria-label="Account">
                <div class="mb-3 flex items-center gap-3 border-b border-slate-100 pb-3">
                  <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 font-bold text-white shadow-sm">{{ me().initials }}</div>
                  <div class="flex flex-col overflow-hidden">
                    <span class="truncate text-xs font-bold text-slate-900" [title]="me().name">{{ me().name }}</span>
                    <span class="truncate text-[11px] font-semibold text-blue-600">{{ me().role }}</span>
                    <span class="truncate text-[10px] text-slate-400" [title]="me().site">{{ me().site }}</span>
                  </div>
                </div>
                <div class="flex flex-col gap-1">
                  <button type="button" role="menuitem" (click)="openProfile()"
                    class="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100">
                    <span class="material-icons-outlined text-base text-slate-400">account_circle</span>
                    <span>My Profile</span>
                  </button>
                </div>
                <div class="mt-2 border-t border-slate-100 pt-2">
                  <button type="button" role="menuitem" (click)="signOut()"
                    class="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-bold text-rose-600 transition-all hover:bg-rose-100">
                    <span class="material-icons-outlined text-sm">logout</span>
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            }
          </div>
        </header>

        @if (alertsOpen()) {
          <div class="notif-backdrop" (click)="alertsOpen.set(false)" aria-hidden="true"></div>
          <section class="notif" role="dialog" aria-label="Notifications" (keydown.escape)="alertsOpen.set(false)">
            <header>
              <strong>Notifications</strong>
              @if (store.unread()) { <span class="chip">{{ store.unread() }} new</span> }
              <span class="sp"></span>
              <button type="button" class="link" (click)="store.readAll()" [disabled]="!store.unread()">Mark all as read</button>
            </header>
            <ul>
              @for (a of store.alerts(); track a.id) {
                <li>
                  <button type="button" [class.unread]="!a.read" (click)="openAlert(a)">
                    <i [class]="alertTone(a.sev)"><span class="material-icons-outlined">{{ alertIcon(a.type) }}</span></i>
                    <span><strong>{{ a.title }}</strong><small>{{ a.msg }}</small></span>
                    <time>{{ a.time }}</time>
                  </button>
                </li>
              } @empty {
                <li class="empty">{{ store.live() ? 'The alert feed is not connected to a data source yet.' : 'No notifications.' }}</li>
              }
            </ul>
            <footer><a routerLink="/cha/alerts" (click)="alertsOpen.set(false)">View all notifications</a></footer>
          </section>
        }

        @if (profileOpen()) { <app-profile-dialog (closed)="profileOpen.set(false)" /> }

        <main class="cha__content"><router-outlet /></main>
        <footer class="cha__foot"><span>Prosper SmartYard 2.0 · Customs / CHA Portal</span><span>Faster Clearances. Complete Visibility.</span></footer>
      </div>

      @if (store.popup(); as p) {
        <div class="overlay" role="dialog" aria-modal="true" [attr.aria-label]="p.title" (click)="store.closePopup()">
          <div class="dlg" (click)="$event.stopPropagation()">
            <i class="t-{{ tone(p.kind) }}"><span class="material-icons">{{ icon(p.kind) }}</span></i>
            <h3>{{ p.title }}</h3>
            <p>{{ p.text }}</p>
            <div class="actions">
              @if (p.secondary) { <button type="button" class="btn btn--o" (click)="store.closePopup()">{{ p.secondary }}</button> }
              <button type="button" class="btn btn--y" (click)="p.onPrimary?.(); store.closePopup()">{{ p.primary }}</button>
            </div>
          </div>
        </div>
      }
      <app-sa-toasts />
    </div>
  `,
})
export class ChaLayoutComponent {
  readonly store = inject(ChaStore);
  private readonly router = inject(Router);
  readonly nav = NAV;
  private readonly auth = inject(AuthService);
  readonly open = signal(false);
  readonly userOpen = signal(false);
  readonly profileOpen = signal(false);

  /** Who is signed in: the real CFS account on a live session, the demo CHA otherwise. */
  readonly me = computed(() => {
    if (!this.store.live()) return { name: CHA_DEMO.name, initials: 'JD', role: 'CHA', site: CHA_DEMO.org };
    const siteId = this.auth.selectedSiteId();
    const site = this.auth.accessibleUserSites().find((s) => (s.siteId ?? s.id) === siteId || s.id === siteId);
    return { name: this.auth.userName(), initials: this.auth.userInitials(), role: this.auth.userRoleDisplay(), site: site?.name ?? '' };
  });
  readonly alertsOpen = signal(false);
  readonly searchOpen = signal(false);
  /** The search field exists only while open: focus it as soon as it is rendered. */
  private readonly searchField = viewChild<ElementRef<HTMLInputElement>>('q');
  private readonly focusSearch = effect(() => this.searchField()?.nativeElement.focus());
  readonly alertIcon = alertIcon;
  readonly alertTone = alertTone;

  constructor() {
    // A popup belongs to the page that opened it.
    this.router.events.pipe(filter((e) => e instanceof NavigationStart), takeUntilDestroyed()).subscribe(() => { this.store.closePopup(); this.alertsOpen.set(false); this.userOpen.set(false); });

    // The app-wide dark theme turns text near-white, which vanishes on this portal's light surfaces; restore it on exit.
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.remove('dark');
    root.setAttribute('data-mode', 'light');
    inject(DestroyRef).onDestroy(() => {
      if (!wasDark) return;
      root.classList.add('dark');
      root.setAttribute('data-mode', 'dark');
    });
  }

  toggleUser(): void {
    this.alertsOpen.set(false);
    this.userOpen.set(!this.userOpen());
  }

  /** Live: the app's shared My Profile dialog (view, edit, reset password). Demo: no stored record, so a short summary. */
  openProfile(): void {
    this.userOpen.set(false);
    if (this.store.live()) { this.profileOpen.set(true); return; }
    const m = this.me();
    this.store.open({ kind: 'info', title: 'My Profile', text: `${m.name} · ${m.role} · ${m.site}. This is the demo account, so profile details cannot be edited.`, primary: 'OK' });
  }

  openAlert(a: Alert): void {
    this.store.readAlert(a.id);
    this.alertsOpen.set(false);
    this.router.navigateByUrl(alertLink(a.type));
  }

  openSearch(): void {
    this.searchOpen.set(true);
  }

  search(q: string): void { this.router.navigate(['/cha/containers'], { queryParams: { q: q.trim() || null } }); }

  signOut(): void {
    this.store.logout();
    this.router.navigateByUrl('/login');
  }

  tone = (k: string) => (k === 'confirm' ? 'warning' : k);
  icon = (k: string) => ({ success: 'check_circle', warning: 'warning', error: 'cancel', info: 'info', confirm: 'help_outline' })[k] ?? 'info';
}
