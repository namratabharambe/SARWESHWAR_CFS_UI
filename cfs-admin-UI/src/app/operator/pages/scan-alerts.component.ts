import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OperatorStore } from '../operator.store';

/** Home tile "Alerts". */
@Component({
  selector: 'op-alerts',
  imports: [RouterLink],
  template: `
    <div class="op-head"><a class="op-back" routerLink="/stacker-operator" aria-label="Back" title="Back"><span class="material-icons">arrow_back</span></a><h1 class="op-title">Alerts</h1></div>
    @if (s.alerts.length) {
      <div class="op-grid m2">
        @for (a of s.alerts; track a.title) {
          <div class="op-card" [style.border-left]="'6px solid ' + (a.tone === 'danger' ? 'var(--red)' : 'var(--orange)')">
            <div class="op-row op-between"><b>{{ a.title }}</b><span class="op-muted">{{ a.time }}</span></div>
            <p class="op-muted">{{ a.detail }}</p>
          </div>
        }
      </div>
    } @else {
      <!-- Nothing to do: a clear symbol in the middle of the screen -->
      <div class="none" role="status">
        <span class="ring"><span class="material-icons">notifications_off</span></span>
        <b>No alerts right now</b>
        <p class="op-muted">You are all clear. New alerts will show here.</p>
      </div>
    }
  `,
  styles: `
    .none { min-height: calc(100dvh / 0.88 - 260px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; }
    .ring { display: grid; place-items: center; width: 120px; height: 120px; border-radius: 50%; background: #e8f7ee; color: var(--green); margin-bottom: 6px; }
    .ring .material-icons { font-size: 64px; }
    :host-context(.dark) .ring { background: rgba(18, 161, 80, 0.15); }
    .none b { font-size: 22px; color: var(--head); }
    .none p { font-size: 15px; }
  `,
})
export class AlertsComponent {
  readonly s = inject(OperatorStore);
}
