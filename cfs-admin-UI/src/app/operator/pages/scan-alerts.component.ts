import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { OperatorStore } from '../operator.store';

/** Home tile "Scan Container": camera viewfinder stand-in that hands off to Container Search. */
@Component({
  selector: 'op-scan',
  imports: [RouterLink],
  template: `
    <h1 class="op-title">Scan Container</h1>
    <p class="op-sub">Point the camera at the container stencil.</p>
    <div class="view"><img src="assets/gate/container-stencil.jpg" alt="Camera preview" /><i></i></div>
    <div class="op-grid m2" style="margin-top: 14px">
      <button class="op-btn green" (click)="capture()"><span class="material-icons">photo_camera</span>Capture</button>
      <a class="op-btn ghost" routerLink="/stacker-operator/search">Enter Manually</a>
    </div>
  `,
  styles: `
    .view { position: relative; border-radius: 14px; overflow: hidden; max-width: 720px; } img { width: 100%; height: clamp(220px, 45vh, 420px); object-fit: cover; display: block; }
    i { position: absolute; inset: 20% 12%; border: 3px solid var(--green); border-radius: 10px; }
  `,
})
export class ScanComponent {
  private readonly router = inject(Router);
  capture(): void {
    void this.router.navigate(['/stacker-operator/search'], { queryParams: { q: 'GESU1234567' } });
  }
}

/** Home tile "Alerts". */
@Component({
  selector: 'op-alerts',
  template: `
    <h1 class="op-title">Alerts</h1>
    <div class="op-grid m2">
      @for (a of s.alerts; track a.title) {
        <div class="op-card" [style.border-left]="'6px solid ' + (a.tone === 'danger' ? 'var(--red)' : 'var(--orange)')">
          <div class="op-row op-between"><b>{{ a.title }}</b><span class="op-muted">{{ a.time }}</span></div>
          <p class="op-muted">{{ a.detail }}</p>
        </div>
      }
    </div>
  `,
})
export class AlertsComponent {
  readonly s = inject(OperatorStore);
}
