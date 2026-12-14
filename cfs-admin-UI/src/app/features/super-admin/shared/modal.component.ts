import { ChangeDetectionStrategy, AfterViewInit, Component, ElementRef, HostListener, input, output, viewChild } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';

/** Centered dialog shell. Content goes in the default slot, buttons in `[footer]`. Esc / backdrop / X close it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-modal',
  imports: [TranslatePipe],
  template: `
    <div class="bd" (mousedown)="onBackdrop($event)">
      <div #box class="box" role="dialog" aria-modal="true" [attr.aria-labelledby]="'m-title'" tabindex="-1" [style.max-width.px]="width()">
        <header>
          @if (icon()) {
            <span class="ic"><span class="material-icons-outlined">{{ icon() }}</span></span>
          }
          <div class="tt">
            <h2 id="m-title">{{ title() }}</h2>
            @if (subtitle()) {
              <p>{{ subtitle() }}</p>
            }
          </div>
          <button type="button" (click)="closed.emit()" [attr.aria-label]="'SUPER_ADMIN.CLOSE_DIALOG' | translate"><span class="material-icons">close</span></button>
        </header>
        <div class="body"><ng-content /></div>
        <footer><ng-content select="[footer]" /></footer>
      </div>
    </div>
  `,
  styles: `
    .bd { position: fixed; inset: 0; z-index: 100; background: rgba(4, 29, 60, 0.55); display: grid; place-items: center; padding: 16px; animation: fade 0.18s ease-out; }
    .box { width: 100%; max-height: calc(100vh - 32px); display: flex; flex-direction: column; background: #fff; border-radius: 14px; box-shadow: 0 20px 50px rgba(4, 29, 60, 0.35); outline: none; overflow: hidden;
      animation: pop 0.24s cubic-bezier(0.2, 0.8, 0.2, 1); }
    header { display: flex; align-items: center; gap: 12px; padding: 16px 20px; background: var(--sa-navy); color: #fff; border-bottom: 3px solid var(--sa-yellow); }
    .ic { flex-shrink: 0; width: 38px; height: 38px; border-radius: 10px; background: var(--sa-yellow); color: var(--sa-navy-dark); display: grid; place-items: center; .material-icons-outlined { font-size: 22px; } }
    .tt { flex: 1; min-width: 0; }
    h2 { margin: 0; font-size: 17px; color: #fff !important; }
    p { margin: 2px 0 0; font-size: 12.5px; color: #b9c8dc; }
    header button { align-self: flex-start; background: none; border: 0; color: #c9d6e6; cursor: pointer; border-radius: 6px; }
    header button:hover { color: #fff; }
    header button:focus-visible { outline: 2px solid var(--sa-yellow); }
    .body { padding: 18px 20px; overflow-y: auto; }
    footer { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 20px 16px; border-top: 1px solid var(--sa-border); background: #f7fafd; }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes pop { from { opacity: 0; transform: translateY(14px) scale(0.97); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .bd, .box { animation: none; } }
    @media (max-width: 600px) { .bd { padding: 0; align-items: end; } .box { max-width: none !important; border-radius: 14px 14px 0 0; } }
  `,
})
export class ModalComponent implements AfterViewInit {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly icon = input('');
  readonly width = input(560);
  readonly closed = output<void>();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  ngAfterViewInit(): void {
    this.box().nativeElement.focus();
  }
  onBackdrop(e: MouseEvent): void {
    if (e.target === e.currentTarget) this.closed.emit();
  }
  @HostListener('document:keydown.escape') onEsc(): void {
    this.closed.emit();
  }
}
