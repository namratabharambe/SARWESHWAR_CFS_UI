import { Component, input, output, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ADMIN_NAV } from './nav.data';

@Component({
  selector: 'app-sa-sidebar',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <aside class="sb" [class.sb--open]="open()" aria-label="Primary">
      <div class="sb__brand">
        <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <path d="M3 3h10l14 12-14 12H3l14-12z" fill="#ffcc00" />
        </svg>
        <div>
          <strong>Prosper</strong>
          <small>SMARTYARD 2.0</small>
        </div>
        <button type="button" class="sb__close" (click)="closed.emit()" aria-label="Close menu">
          <span class="material-icons">close</span>
        </button>
      </div>

      <nav class="sb__nav">
        <button
          type="button"
          class="sb__group"
          [class.is-open]="adminOpen()"
          [attr.aria-expanded]="adminOpen()"
          (click)="adminOpen.set(!adminOpen())">
          <span class="material-icons-outlined">admin_panel_settings</span>Administration
          <span class="material-icons sb__chev">expand_more</span>
        </button>
        @if (adminOpen()) {
          <div class="sb__sub">
            @for (n of admin; track n.slug) {
              <a [routerLink]="['/super-admin', n.slug]" routerLinkActive="is-active" (click)="closed.emit()">
                <span class="material-icons-outlined">{{ n.icon }}</span>{{ n.label }}
              </a>
            }
          </div>
        }
      </nav>
    </aside>
  `,
  styles: `
    .sb {
      width: 240px;
      flex-shrink: 0;
      background: var(--sa-navy-dark);
      color: #c9d6e6;
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 0;
      height: 100vh;
      z-index: 50;
    }
    .sb__brand {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 16px 18px;
      color: #fff;
      strong { display: block; font-size: 20px; line-height: 1.1; }
      small { font-size: 10px; letter-spacing: 0.14em; color: #9fb3cc; }
    }
    .sb__close { display: none; margin-left: auto; background: none; border: 0; color: #fff; cursor: pointer; }
    .sb__nav { flex: 1; overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
    a, .sb__group {
      display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box;
      padding: 9px 12px; border-radius: 8px; border: 0; background: none;
      color: inherit; font: inherit; font-size: 13px; text-decoration: none; cursor: pointer; text-align: left;
      .material-icons-outlined { font-size: 19px; }
      &:hover { background: rgba(255, 255, 255, 0.07); }
      &:focus-visible { outline: 2px solid var(--sa-yellow); outline-offset: -2px; }
    }
    a.is-active { background: var(--sa-yellow); color: var(--sa-navy-dark); font-weight: 600; }
    .sb__group.is-open { background: rgba(255, 255, 255, 0.08); color: #fff; font-weight: 600; }
    .sb__chev { margin-left: auto; font-size: 18px; transition: transform 0.15s; }
    .is-open .sb__chev { transform: rotate(180deg); }
    .sb__sub { display: flex; flex-direction: column; gap: 2px; margin-left: 14px; padding-left: 8px; border-left: 1px solid rgba(255, 255, 255, 0.12); }
    .sb__sub a { padding: 7px 10px; font-size: 12.5px; }
    .sb__settings { margin: 8px 10px 14px; width: auto; border-top: 1px solid rgba(255, 255, 255, 0.1); border-radius: 0 0 8px 8px; padding-top: 14px; }
    @media (max-width: 900px) {
      .sb { position: fixed; left: 0; top: 0; transform: translateX(-100%); transition: transform 0.2s; }
      .sb--open { transform: none; }
      .sb__close { display: block; }
    }
  `,
})
export class SidebarComponent {
  readonly open = input(false);
  readonly closed = output<void>();
  readonly adminOpen = signal(true);
  readonly admin = ADMIN_NAV;
}
