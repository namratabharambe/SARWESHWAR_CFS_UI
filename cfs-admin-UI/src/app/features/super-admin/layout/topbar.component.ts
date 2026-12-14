import { ChangeDetectionStrategy, Component, HostListener, computed, inject, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { AuthService } from 'core/services/auth/auth.service';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';
import { DateRangeService } from '../shared/date-range.service';
import { ProfileService } from '../shared/profile.service';
import { TenantStore } from '../tenants/tenant-store.service';
import { DashboardApi, ago } from '../dashboard/dashboard-api.service';
import { ProfileDialogComponent } from './profile-dialog.component';

interface Notice {
  id?: string;
  title: string;
  time: string;
  unread: boolean;
}

/** Top bar styled like the CFS admin portal: light bar, bordered action buttons, context pill, blue avatar. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-topbar',
  imports: [DateRangePresetPickerComponent, ProfileDialogComponent, TranslatePipe],
  template: `
    <header class="tb">
      <button type="button" class="tb__menu" (click)="menu.emit()" [attr.aria-label]="'SUPER_ADMIN.OPEN_MENU' | translate">
        <span class="material-icons-outlined">menu</span>
      </button>

      <div class="tb__left">
        <div class="pill"><div class="chip"><small>{{ 'SUPER_ADMIN.PLATFORM_LABEL' | translate }}</small><strong>Prosper SmartYard 2.0</strong></div></div>
        <div class="pill"><div class="chip"><small>{{ 'SUPER_ADMIN.CONSOLE_LABEL' | translate }}</small><strong>{{ 'SUPER_ADMIN.SUPER_ADMIN' | translate }}</strong></div></div>
      </div>

      <div class="tb__right">
        <app-date-range-preset-picker [value]="dates.range()" (valueChange)="dates.range.set($event)" />

        <div class="tb__pop">
          <button type="button" class="action" (click)="toggle('notif'); $event.stopPropagation()" [attr.aria-expanded]="panel() === 'notif'" [attr.aria-label]="'SUPER_ADMIN.NOTIFICATIONS' | translate">
            <span class="material-icons-outlined">notifications</span>
            @if (unread() > 0) {
              <span class="badge">{{ unread() }}</span>
            }
          </button>
          @if (panel() === 'notif') {
            <div class="box notif" (click)="$event.stopPropagation()" role="dialog" [attr.aria-label]="'SUPER_ADMIN.NOTIFICATIONS' | translate">
              <div class="notif__head">
                <strong>{{ 'SUPER_ADMIN.NOTIFICATIONS' | translate }}</strong>
                @if (unread() > 0) {
                  <button type="button" (click)="markAllRead()">{{ 'ALERTS.MARK_ALL_READ' | translate }}</button>
                }
              </div>
              @for (n of notices(); track $index) {
                <div class="notice" [class.is-unread]="n.unread" (click)="read(n)">
                  <span>{{ n.title }}</span><small>{{ n.time }}</small>
                </div>
              } @empty {
                <div class="notice"><span>{{ 'SUPER_ADMIN.NO_NOTIFICATIONS' | translate }}</span></div>
              }
            </div>
          }
        </div>

        <div class="tb__pop">
          <button type="button" class="avatar" (click)="toggle('profile'); $event.stopPropagation()" [attr.aria-expanded]="panel() === 'profile'" aria-haspopup="menu"
            [attr.aria-label]="'SUPER_ADMIN.ACCOUNT_MENU_FOR' | translate:{ name: displayName() }" [title]="displayName() + ' · ' + i18n.translate('SUPER_ADMIN.SUPER_ADMIN')">{{ initials() }}</button>
          @if (panel() === 'profile') {
            <div class="box prof" role="menu" (click)="$event.stopPropagation()">
              <div class="prof__who"><strong>{{ displayName() }}</strong><small>{{ profile.profile().email || ('SUPER_ADMIN.SUPER_ADMIN' | translate) }}</small></div>
              <button type="button" role="menuitem" (click)="openProfile()">
                <span class="material-icons-outlined">account_circle</span>{{ 'SHELL.MY_PROFILE' | translate }}
              </button>
              <a role="menuitem" href="#" (click)="signOut($event)">
                <span class="material-icons-outlined">logout</span>{{ 'SHELL.SIGN_OUT' | translate }}
              </a>
            </div>
          }
        </div>
      </div>
    </header>

    @if (profileOpen()) {
      <app-sa-profile-dialog (closed)="profileOpen.set(false)" />
    }
  `,
  styles: `
    .tb {
      position: sticky; top: 0; z-index: 40; height: 64px; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 24px;
      background: rgba(255, 255, 255, 0.96); border-bottom: 1px solid rgba(226, 232, 240, 0.85); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03); color: var(--sa-text);
    }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    .tb__menu { display: none; background: none; border: 0; color: #334155; cursor: pointer; .material-icons-outlined { font-size: 26px; } }
    .tb__left { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .tb__right { display: flex; align-items: center; gap: 10px; }
    .tb__pop { position: relative; }

    .action { position: relative; width: 38px; height: 38px; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; cursor: pointer;
      border: 1px solid rgba(226, 232, 240, 0.85); background: rgba(248, 250, 252, 0.7); color: #475569; transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
      .material-icons-outlined { font-size: 21px; }
      &:hover { background: #fff; border-color: #cbd5e1; color: #0f172a; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05); transform: translateY(-1px); }
    }
    .badge { position: absolute; top: -5px; right: -5px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; display: grid; place-items: center; border-radius: 9px; background: var(--sa-error); color: #fff; font-size: 11px; font-weight: 700; }

    .pill { display: flex; align-items: center; gap: 12px; height: 42px; padding: 4px 14px; box-sizing: border-box; background: rgba(241, 245, 249, 0.7); border: 1px solid rgba(226, 232, 240, 0.9); border-radius: 12px; }
    .chip { display: flex; flex-direction: column; justify-content: center; line-height: 1.15; min-width: 0;
      small { font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; color: #64748b; }
      strong { font-size: 12.5px; color: #0f172a; white-space: nowrap; } }

    .avatar { width: 38px; height: 38px; display: grid; place-items: center; border: 0; border-radius: 10px; cursor: pointer; color: #fff; font: inherit; font-size: 13px; font-weight: 700;
      background: linear-gradient(135deg, #0171fd, #0069bc); box-shadow: 0 2px 8px rgba(1, 113, 253, 0.3); transition: transform 0.15s ease; &:hover { transform: translateY(-1px); } }

    .box { position: absolute; right: 0; top: calc(100% + 10px); z-index: 60; background: #fff; color: var(--sa-text); border: 1px solid var(--sa-border); border-radius: var(--sa-radius); box-shadow: 0 8px 24px rgba(6, 39, 70, 0.18); }
    .notif { width: 320px; max-width: calc(100vw - 32px); }
    .notif__head { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border-bottom: 1px solid var(--sa-border); font-size: 13px;
      button { background: none; border: 0; color: var(--sa-blue); font-size: 12px; cursor: pointer; font-weight: 600; } }
    .notice { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; font-size: 13px; border-bottom: 1px solid var(--sa-border);
      small { color: var(--sa-muted); font-size: 11px; } &.is-unread { background: #f3f8fd; font-weight: 600; } &:last-child { border: 0; } }
    .prof { width: 200px; padding: 6px;
      a, button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border: 0; background: none; font: inherit; text-align: left; cursor: pointer; border-radius: 8px; color: inherit; text-decoration: none; font-size: 13px; &:hover { background: #f3f8fd; } .material-icons-outlined { font-size: 18px; } } }
    .prof__who { display: flex; flex-direction: column; padding: 8px 10px 10px; margin-bottom: 4px; border-bottom: 1px solid var(--sa-border); strong { font-size: 13px; } small { font-size: 11.5px; color: var(--sa-muted); } }

    @media (max-width: 1100px) { .pill { display: none; } }
    @media (max-width: 900px) { .tb { padding: 0 12px; } .tb__menu { display: block; } }
  `,
})
export class TopbarComponent {
  readonly i18n = inject(LocalizationService);
  readonly menu = output<void>();
  readonly panel = signal<'notif' | 'profile' | null>(null);
  private readonly live = inject(TenantStore).live;
  private readonly dashApi = inject(DashboardApi);
  readonly notices = signal<Notice[]>(this.live ? [] : [
    { title: 'New tenant registered: ABC Logistics Ltd.', time: '10 mins ago', unread: true },
    { title: 'API key generated for ABC Logistics', time: '2 hours ago', unread: true },
    { title: 'Weekly platform report is ready', time: 'Yesterday', unread: true },
  ]);

  constructor() {
    if (!this.live) return;
    this.dashApi.notifications().subscribe({
      next: (r) => this.notices.set((r.items ?? []).map((n) => ({ id: n.id, title: n.title + (n.message ? `: ${n.message}` : ''), time: ago(n.createdAt), unread: !n.isRead }))),
      error: () => undefined,
    });
  }
  readonly unread = () => this.notices().filter((n) => n.unread).length;

  readonly auth = inject(SuperAdminAuthService);
  readonly dates = inject(DateRangeService);
  private readonly cfs = inject(AuthService);
  private readonly router = inject(Router);
  readonly profile = inject(ProfileService);
  readonly profileOpen = signal(false);
  readonly displayName = computed(() => this.profile.profile().name);
  readonly initials = computed(() => this.displayName().split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase());

  toggle(p: 'notif' | 'profile'): void {
    this.panel.update((cur) => (cur === p ? null : p));
  }
  openProfile(): void {
    this.panel.set(null);
    this.profileOpen.set(true);
  }
  signOut(e: Event): void {
    e.preventDefault();
    this.auth.logout();
    if (this.cfs.authenticated()) this.cfs.logout();
    this.router.navigateByUrl('/login');
  }
  markAllRead(): void {
    if (this.live) this.dashApi.markAllRead().subscribe({ error: () => undefined });
    this.notices.update((l) => l.map((n) => ({ ...n, unread: false })));
  }
  read(n: Notice): void {
    if (!n.unread) return;
    if (this.live && n.id) this.dashApi.markRead(n.id).subscribe({ error: () => undefined });
    this.notices.update((l) => l.map((x) => (x === n ? { ...x, unread: false } : x)));
  }
  @HostListener('document:click') closeOnOutside(): void {
    this.panel.set(null);
  }
  @HostListener('document:keydown.escape') closeOnEsc(): void {
    this.panel.set(null);
  }
}
