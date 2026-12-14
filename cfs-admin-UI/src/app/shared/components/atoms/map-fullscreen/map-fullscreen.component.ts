import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/**
 * Full screen button for a map box, like the Yard Map's: puts `target` (the map and everything drawn over it) in the
 * browser's full screen; the button again or Esc restores it. Leaflet re-sizes itself on the resize this causes.
 * Place it inside `target`, which needs position: relative.
 */
@Component({
  selector: 'app-map-fullscreen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:fullscreenchange)': 'sync()' },
  template: `
    <button type="button" class="mfs" (click)="toggle()" [title]="on() ? 'Exit full screen (Esc)' : 'Full screen map'" [attr.aria-label]="on() ? 'Exit full screen' : 'Full screen map'">
      <span class="material-icons">{{ on() ? 'fullscreen_exit' : 'fullscreen' }}</span>
    </button>
  `,
  styles: `
    :host { position: absolute; top: 10px; right: 10px; z-index: 1000; }
    .mfs { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); cursor: pointer; pointer-events: auto; }
    .mfs:hover { background: #f1f5f9; }
    .material-icons { font-size: 20px; }
  `,
})
export class MapFullscreenComponent {
  readonly target = input.required<HTMLElement>();
  readonly on = signal(false);

  sync(): void {
    this.on.set(document.fullscreenElement === this.target());
  }

  toggle(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.target().requestFullscreen?.();
  }
}
