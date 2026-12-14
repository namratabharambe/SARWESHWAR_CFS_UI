import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from 'app/shared/pipes';
import { ADMIN_NAV } from './nav.data';

const KEY = 'sa_sidebar_collapsed';

/** Sidebar styled like the CFS admin portal: gradient navy, yellow active pill, grouped sub-menu, collapse button. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-sidebar',
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <aside class="sb" [class.sb--open]="open()" [class.sb--collapsed]="collapsed()" [attr.aria-label]="'SUPER_ADMIN.PRIMARY_NAV' | translate">
      <div class="brand">
        <img src="assets/images/logo.png" alt="Prosper" class="brand-logo" />
        <div class="brand-copy">
          <strong>PROSPER SMARTYARD</strong>
          <small>{{ 'SUPER_ADMIN.CONSOLE_TITLE' | translate }}</small>
        </div>
        <button type="button" class="brand-close" (click)="closed.emit()" [attr.aria-label]="'SUPER_ADMIN.CLOSE_MENU' | translate">
          <span class="material-icons">close</span>
        </button>
      </div>

      <nav class="nav" [attr.aria-label]="'SUPER_ADMIN.ADMINISTRATION' | translate">
        @if (collapsed()) {
          @for (n of admin; track n.slug) {
            <a class="item item--icon" [routerLink]="['/super-admin', n.slug]" routerLinkActive="active" [title]="navKey(n.slug) | translate" [attr.aria-label]="navKey(n.slug) | translate" (click)="closed.emit()">
              <span class="material-icons-outlined">{{ n.icon }}</span>
            </a>
          }
        } @else {
          <button type="button" class="item parent" [class.parent--open]="adminOpen()" [attr.aria-expanded]="adminOpen()" (click)="adminOpen.set(!adminOpen())">
            <span class="left"><span class="material-icons-outlined">admin_panel_settings</span>{{ 'SUPER_ADMIN.ADMINISTRATION' | translate }}</span>
            <span class="material-icons chev" [class.chev--up]="adminOpen()">expand_more</span>
          </button>
          @if (adminOpen()) {
            <div class="sub">
              @for (n of admin; track n.slug) {
                <a class="sub-item sub-item--{{ n.slug }}" [routerLink]="['/super-admin', n.slug]" routerLinkActive="sub-active" (click)="closed.emit()">{{ navKey(n.slug) | translate }}</a>
              }
            </div>
          }
        }
      </nav>

      <button type="button" class="collapse" (click)="toggleCollapse()" [attr.aria-label]="(collapsed() ? 'SUPER_ADMIN.EXPAND_SIDEBAR' : 'SUPER_ADMIN.COLLAPSE_SIDEBAR') | translate">
        <span class="material-icons">{{ collapsed() ? 'chevron_right' : 'chevron_left' }}</span>
        @if (!collapsed()) { <span>{{ 'SHELL.COLLAPSE' | translate }}</span> }
      </button>
    </aside>
  `,
  styles: `
    .sb {
      width: 240px; flex-shrink: 0; position: sticky; top: 0; height: 100vh; z-index: 45; box-sizing: border-box;
      display: flex; flex-direction: column; padding: 0 10px 14px; overflow-x: hidden; overflow-y: auto;
      background: linear-gradient(180deg, #07264f 0%, #041d3c 60%, #03142b 100%); color: #f1f5f9;
      box-shadow: 4px 0 24px rgba(0, 0, 0, 0.25); border-right: 1px solid rgba(255, 255, 255, 0.06);
      transition: width 0.2s ease, transform 0.25s ease;
      &::-webkit-scrollbar { width: 4px; } &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.15); border-radius: 4px; }
    }
    .brand { height: 68px; display: flex; align-items: center; gap: 10px; padding: 12px 6px; margin-bottom: 10px; flex-shrink: 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
    .brand-logo { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; background: #fff; padding: 1px; flex-shrink: 0; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4); }
    .brand-copy { display: flex; flex-direction: column; overflow: hidden; min-width: 0; }
    .brand-copy strong { font-size: 13.5px; font-weight: 700; color: #fff; line-height: 1.2; letter-spacing: 0.02em; white-space: nowrap; }
    .brand-copy small { font-size: 10.5px; color: #c5dcf4; line-height: 1.2; margin-top: 2px; white-space: nowrap; }
    .brand-close { display: none; margin-left: auto; background: none; border: 0; color: #fff; cursor: pointer; }

    .nav { flex: 1; display: flex; flex-direction: column; gap: 3px; }
    .item {
      width: 100%; height: 40px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 0 12px; border: 0; border-radius: 10px; background: transparent;
      color: #cbd5e1; font: inherit; font-size: 13.5px; font-weight: 500; text-decoration: none; text-align: left; cursor: pointer; transition: all 0.15s ease;
      .material-icons-outlined { font-size: 20px; }
      &:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
      &:focus-visible { outline: 2px solid #ffcc00; outline-offset: -2px; }
      &.active { background: linear-gradient(90deg, #d19a00 0%, #f2b800 28%, #ffcc00 60%, #ffd84d 100%); color: #041d3c !important; font-weight: 700; box-shadow: 0 4px 14px rgba(255, 204, 0, 0.25); }
      &--icon { justify-content: center; padding: 0; }
    }
    .parent { justify-content: space-between; &--open { background: rgba(255, 255, 255, 0.08); color: #fff; } }
    .left { display: flex; align-items: center; gap: 12px; }
    .chev { font-size: 18px; color: #94a3b8; transition: transform 0.2s ease; &--up { transform: rotate(180deg); } }

    .sub { display: flex; flex-direction: column; gap: 2px; padding: 6px; margin: 2px 0 6px; background: rgba(4, 15, 38, 0.55); border: 1px solid rgba(255, 255, 255, 0.05); border-radius: 10px; }
    .sub-item {
      height: 32px; display: flex; align-items: center; padding: 0 12px; border-radius: 6px; color: #cbd5e1; font-size: 12.5px; font-weight: 500; text-decoration: none; transition: all 0.15s ease;
      &:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
      &:focus-visible { outline: 2px solid #ffcc00; outline-offset: -2px; }
      &.sub-active { background: linear-gradient(90deg, #d19a00 0%, #f2b800 28%, #ffcc00 60%, #ffd84d 100%); color: #041d3c; font-weight: 700; box-shadow: 0 4px 14px rgba(255, 204, 0, 0.25); }
    }

    .collapse { margin-top: 4px; display: flex; gap: 8px; align-items: center; justify-content: center; padding: 8px 12px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.06); color: #c5dcf4; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; transition: background 0.18s ease;
      &:hover { background: rgba(255, 255, 255, 0.12); color: #fff; } &:focus-visible { outline: 2px solid #ffcc00; } .material-icons { font-size: 18px; } }

    .sb--collapsed { width: 72px; padding: 0 8px 14px; .brand { justify-content: center; padding: 12px 0; } .brand-copy { display: none; } }

    @media (max-width: 900px) {
      .sb { position: fixed; left: 0; top: 0; width: 240px; transform: translateX(-100%); }
      .sb--open { transform: none; z-index: 50; }
      .sb--collapsed { width: 240px; }
      .brand-close { display: block; }
    }
  `,
})
export class SidebarComponent {
  readonly open = input(false);
  readonly closed = output<void>();
  readonly adminOpen = signal(true);
  readonly collapsed = signal(this.restore());
  readonly admin = ADMIN_NAV;

  navKey(slug: string): string {
    return (
      {
        dashboard: 'NAV.DASHBOARD',
        tenants: 'SUPER_ADMIN.NAV_TENANTS',
        sites: 'SUPER_ADMIN.NAV_SITES',
        users: 'NAV.USERS',
        'roles-permissions': 'SUPER_ADMIN.NAV_ROLES_PERMS',
        'subscription-plans': 'SUPER_ADMIN.NAV_PLANS',
      }[slug] ?? 'NAV.DASHBOARD'
    );
  }

  toggleCollapse(): void {
    this.collapsed.update((c) => !c);
    try { localStorage.setItem(KEY, this.collapsed() ? '1' : '0'); } catch { /* ignore */ }
  }

  private restore(): boolean {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  }
}
