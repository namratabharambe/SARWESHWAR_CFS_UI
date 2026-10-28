import { AfterViewInit, Component, ElementRef, HostListener, input, output, viewChild } from '@angular/core';

/** Centered dialog shell. Content goes in the default slot, buttons in `[footer]`. Esc / backdrop / X close it. */
@Component({
  selector: 'app-sa-modal',
  template: `
    <div class="bd" (mousedown)="onBackdrop($event)">
      <div #box class="box" role="dialog" aria-modal="true" [attr.aria-labelledby]="'m-title'" tabindex="-1" [style.max-width.px]="width()">
        <header>
          <div>
            <h2 id="m-title">{{ title() }}</h2>
            @if (subtitle()) {
              <p>{{ subtitle() }}</p>
            }
          </div>
          <button type="button" (click)="closed.emit()" aria-label="Close dialog"><span class="material-icons">close</span></button>
        </header>
        <div class="body"><ng-content /></div>
        <footer><ng-content select="[footer]" /></footer>
      </div>
    </div>
  `,
  styles: `
    .bd { position: fixed; inset: 0; z-index: 100; background: rgba(4, 29, 60, 0.55); display: grid; place-items: center; padding: 16px; }
    .box { width: 100%; max-height: calc(100vh - 32px); display: flex; flex-direction: column; background: #fff; border-radius: 14px; box-shadow: 0 20px 50px rgba(4, 29, 60, 0.35); outline: none; }
    header { display: flex; justify-content: space-between; gap: 12px; padding: 18px 20px 12px; border-bottom: 1px solid var(--sa-border); }
    h2 { margin: 0; font-size: 18px; }
    p { margin: 4px 0 0; font-size: 13px; color: var(--sa-muted); }
    header button { align-self: flex-start; background: none; border: 0; color: var(--sa-muted); cursor: pointer; border-radius: 6px; }
    header button:focus-visible { outline: 2px solid var(--sa-blue); }
    .body { padding: 16px 20px; overflow-y: auto; }
    footer { display: flex; justify-content: flex-end; gap: 10px; padding: 12px 20px 16px; border-top: 1px solid var(--sa-border); }
    @media (max-width: 600px) { .bd { padding: 0; align-items: end; } .box { max-width: none !important; border-radius: 14px 14px 0 0; } }
  `,
})
export class ModalComponent implements AfterViewInit {
  readonly title = input.required<string>();
  readonly subtitle = input('');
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
