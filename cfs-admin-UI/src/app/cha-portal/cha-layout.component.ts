import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { Component, DestroyRef, ViewEncapsulation, inject, signal } from '@angular/core';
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
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent],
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
          <label class="search">
            <span class="material-icons">search</span>
            <input #q placeholder="Search containers, BOE, DO, request no..." (keydown.enter)="search(q.value)" aria-label="Search" />
          </label>
          <span class="sp"></span>
          <span class="chip" [style.background]="store.live() ? '#e3f6ee' : '#fef3d9'" [style.color]="store.live() ? 'var(--sa-success)' : '#92400e'">{{ store.live() ? 'Live data' : 'Demo data' }}</span>
          <button type="button" class="bell" (click)="alertsOpen.set(!alertsOpen())" aria-label="Notifications" aria-haspopup="true" [attr.aria-expanded]="alertsOpen()">
            <span class="material-icons-outlined">notifications</span>
            @if (store.unread()) { <b>{{ store.unread() }}</b> }
          </button>
          <button type="button" class="user" (click)="signOut()" title="Sign out" aria-label="Sign out">
            <i>JD</i><div><strong>{{ user.name }}</strong><small>{{ user.org }}</small></div>
            <span class="material-icons">logout</span>
          </button>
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
  readonly user = CHA_DEMO;
  readonly open = signal(false);
  readonly alertsOpen = signal(false);
  readonly alertIcon = alertIcon;
  readonly alertTone = alertTone;

  constructor() {
    // A popup belongs to the page that opened it.
    this.router.events.pipe(filter((e) => e instanceof NavigationStart), takeUntilDestroyed()).subscribe(() => { this.store.closePopup(); this.alertsOpen.set(false); });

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

  openAlert(a: Alert): void {
    this.store.readAlert(a.id);
    this.alertsOpen.set(false);
    this.router.navigateByUrl(alertLink(a.type));
  }

  search(q: string): void { this.router.navigate(['/cha/containers'], { queryParams: { q: q.trim() || null } }); }

  signOut(): void {
    this.store.logout();
    this.router.navigateByUrl('/login');
  }

  tone = (k: string) => (k === 'confirm' ? 'warning' : k);
  icon = (k: string) => ({ success: 'check_circle', warning: 'warning', error: 'cancel', info: 'info', confirm: 'help_outline' })[k] ?? 'info';
}
