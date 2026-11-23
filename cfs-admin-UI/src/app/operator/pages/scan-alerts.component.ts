import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { OperatorStore } from '../operator.store';
import { CameraScanComponent } from '../camera-scan.component';

/**
 * Home tile "Scan Container": the same camera screen as the task's Pick Container step. The number read opens Container
 * Search; closing returns home. ponytail: the read is the operator's current task container (dummy) until real OCR exists.
 */
@Component({
  selector: 'op-scan',
  imports: [CameraScanComponent],
  template: `<op-camera-scan [container]="demo().no" [iso]="demo().iso" (use)="found($event)" (close)="home()" />`,
})
export class ScanComponent {
  private readonly router = inject(Router);
  private readonly s = inject(OperatorStore);
  readonly demo = computed(() => {
    const t = this.s.pending()[0];
    return { no: t?.container || 'GESU1234567', iso: t?.type || '22G1' };
  });
  found(no: string): void {
    void this.router.navigate(['/stacker-operator/search'], { queryParams: { q: no } });
  }
  home(): void {
    void this.router.navigate(['/stacker-operator']);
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
      } @empty { <p class="op-muted">No alerts right now.</p> }
    </div>
  `,
})
export class AlertsComponent {
  readonly s = inject(OperatorStore);
}
