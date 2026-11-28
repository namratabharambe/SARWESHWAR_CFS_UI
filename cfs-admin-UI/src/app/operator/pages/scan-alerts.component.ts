import { Component, inject } from '@angular/core';
import { OperatorStore } from '../operator.store';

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
