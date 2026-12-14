import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

/**
 * Full-screen Scan Container camera (back camera on a tablet; demo mode without one). Used by the task's Pick Container
 * step. ponytail: the read is dummy data (`container` / `iso`) until real OCR exists.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-camera-scan',
  imports: [TranslatePipe],
  template: `
    <div class="cam" role="dialog" aria-modal="true" [attr.aria-label]="'OPERATOR.SCAN_CONTAINER_ARIA' | translate">
      <div class="cam-top">
        <span><span class="material-icons">photo_camera</span> {{ 'OPERATOR.SCAN_CONTAINER_NO' | translate }}</span>
        <button type="button" class="cam-x" (click)="close.emit()" [attr.aria-label]="'OPERATOR.CLOSE_CAMERA' | translate" [title]="'COMMON.CLOSE' | translate"><span class="material-icons">close</span></button>
      </div>
      <div class="cam-view">
        @if (stream()) { <video #cam autoplay playsinline muted></video> }
        @else { <div class="cam-off"><span class="material-icons">no_photography</span><span>{{ camError() || ('OPERATOR.STARTING_CAMERA' | translate) }}</span><small>{{ 'OPERATOR.DEMO_MODE_CAPTURE' | translate }}</small></div> }
        <div class="cam-frame" [class.read]="!!reading()"><i></i><i></i><i></i><i></i></div>
        <p class="cam-hint">{{ (capturing() ? 'OPERATOR.READING_CONTAINER_NO' : 'OPERATOR.ALIGN_CONTAINER_NO') | translate }}</p>
      </div>
      @if (reading(); as r) {
        <div class="cam-result">
          <div><span class="op-label">{{ 'OPERATOR.CONTAINER_READ_DEMO' | translate }}</span><b class="op-mono">{{ r.no }}</b><small class="op-muted">{{ r.iso }} &middot; {{ 'OPERATOR.OCR_CONFIDENCE' | translate }} {{ r.conf }}%</small></div>
          <div class="op-grid c2">
            <button class="op-btn ghost" (click)="reading.set(null)">{{ 'OPERATOR.RETAKE' | translate }}</button>
            <button class="op-btn green" (click)="use.emit(r.no)">{{ 'OPERATOR.USE_THIS_NUMBER' | translate }}</button>
          </div>
        </div>
      } @else {
        <div class="cam-bar"><button type="button" class="shutter" [disabled]="capturing()" (click)="capture()" [attr.aria-label]="'OPERATOR.CAPTURE' | translate" [title]="'OPERATOR.CAPTURE' | translate"><span></span></button></div>
      }
    </div>
  `,
  styles: `
    .cam { position: fixed; inset: 0; z-index: 120; background: #05080f; color: #fff; display: flex; flex-direction: column; }
    .cam-top { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; font-weight: 700; } .cam-top > span { display: flex; align-items: center; gap: 8px; }
    .cam-x { width: 44px; height: 44px; border-radius: 50%; border: 0; background: rgba(255,255,255,.12); color: #fff; cursor: pointer; display: grid; place-items: center; }
    .cam-view { position: relative; flex: 1; overflow: hidden; display: grid; place-items: center; }
    .cam-view video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .cam-off { display: grid; justify-items: center; gap: 6px; color: #94a3b8; text-align: center; padding: 16px; } .cam-off .material-icons { font-size: 48px; } .cam-off small { color: #64748b; }
    .cam-frame { position: absolute; width: min(80%, 520px); aspect-ratio: 4 / 1; border-radius: 8px; box-shadow: 0 0 0 9999px rgba(0,0,0,.45); }
    .cam-frame i { position: absolute; width: 28px; height: 28px; border: 4px solid #fff; }
    .cam-frame i:nth-child(1) { top: -2px; left: -2px; border-right: 0; border-bottom: 0; border-radius: 8px 0 0 0; } .cam-frame i:nth-child(2) { top: -2px; right: -2px; border-left: 0; border-bottom: 0; border-radius: 0 8px 0 0; }
    .cam-frame i:nth-child(3) { bottom: -2px; left: -2px; border-right: 0; border-top: 0; border-radius: 0 0 0 8px; } .cam-frame i:nth-child(4) { bottom: -2px; right: -2px; border-left: 0; border-top: 0; border-radius: 0 0 8px 0; }
    .cam-frame.read i { border-color: #22c55e; }
    .cam-hint { position: absolute; bottom: 16px; left: 0; right: 0; text-align: center; font-size: 14px; text-shadow: 0 1px 3px #000; }
    .cam-bar { display: grid; place-items: center; padding: 18px; }
    .shutter { width: 76px; height: 76px; border-radius: 50%; border: 4px solid #fff; background: transparent; padding: 5px; cursor: pointer; } .shutter span { display: block; width: 100%; height: 100%; border-radius: 50%; background: #fff; } .shutter:disabled { opacity: .5; }
    .cam-result { background: var(--card); color: var(--text); padding: 16px; display: grid; gap: 12px; border-radius: 16px 16px 0 0; } .cam-result b { display: block; font-size: 24px; color: var(--head); margin: 4px 0; }
  `,
})
export class CameraScanComponent {
  /** Dummy OCR result shown after Capture. */
  readonly container = input('');
  readonly iso = input('');
  /** "Use this number": the container number read. */
  readonly use = output<string>();
  readonly close = output<void>();

  private readonly i18n = inject(LocalizationService);
  readonly stream = signal<MediaStream | null>(null);
  readonly camError = signal('');
  readonly capturing = signal(false);
  readonly reading = signal<{ no: string; iso: string; conf: number } | null>(null);
  private readonly cam = viewChild<ElementRef<HTMLVideoElement>>('cam');
  private alive = true;

  constructor() {
    effect(() => {
      const v = this.cam()?.nativeElement;
      if (v) v.srcObject = this.stream();
    });
    inject(DestroyRef).onDestroy(() => {
      this.alive = false;
      this.stream()?.getTracks().forEach((x) => x.stop());
    });
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.getUserMedia) {
      this.camError.set(this.i18n.translate('OPERATOR.CAM_NOT_AVAILABLE'));
      return;
    }
    md.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(
      (st) => (this.alive ? this.stream.set(st) : st.getTracks().forEach((x) => x.stop())),
      () => this.camError.set(this.i18n.translate('OPERATOR.CAM_BLOCKED_OR_NOT_FOUND')),
    );
  }

  /** Shutter: a short "reading" pause, then the dummy OCR result. */
  capture(): void {
    this.capturing.set(true);
    setTimeout(() => {
      if (!this.alive) return;
      this.capturing.set(false);
      this.reading.set({ no: this.container(), iso: this.iso(), conf: 95 });
    }, 1200);
  }
}
