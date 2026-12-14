import { ChangeDetectionStrategy, Component, HostListener, input, output } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';

/**
 * Right-hand drawer shell shared by Tenants, Sites and Users: dims the page, slides in from the right, fills the full
 * height (header and footer stay put; the drawer's own body scrolls), closes on Esc or a click outside.
 * Put one full-height component inside; it gets the whole drawer.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-drawer',
  imports: [TranslatePipe],
  template: `
    <div class="bd" (click)="closed.emit()" aria-hidden="true"></div>
    <aside class="dw" role="dialog" aria-modal="true" [attr.aria-label]="label() || ('COMMON.DETAILS' | translate)"><ng-content /></aside>
  `,
  styles: `
    .bd { position: fixed; inset: 0; z-index: 70; background: rgba(4, 29, 60, 0.4); animation: fade 0.2s ease-out; }
    .dw {
      position: fixed; top: 0; right: 0; bottom: 0; z-index: 80; width: min(480px, 100%);
      display: grid; grid-template-rows: minmax(0, 1fr); background: var(--sa-bg);
      box-shadow: -10px 0 30px rgba(4, 29, 60, 0.28); animation: slide 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes slide { from { transform: translateX(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .bd, .dw { animation: none; } }
  `,
})
export class DrawerComponent {
  readonly label = input('');
  readonly closed = output<void>();

  /** Esc closes the drawer, unless a dialog is open on top of it (that dialog handles Esc itself). */
  @HostListener('document:keydown.escape') onEsc(): void {
    if (!document.querySelector('app-sa-modal')) this.closed.emit();
  }
}
