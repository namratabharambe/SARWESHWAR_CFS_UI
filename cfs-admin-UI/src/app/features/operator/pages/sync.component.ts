import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { OperatorStore } from '../operator.store';

/** Screen 12: offline queue and sync manager. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-sync',
  imports: [TranslatePipe],
  template: `
    <h1 class="op-title">{{ 'OPERATOR.OFFLINE_UPDATES' | translate }}</h1>
    <p class="op-sub">{{ 'OPERATOR.LAST_SENT' | translate }}: {{ s.queue().lastSync }}</p>
    <div class="op-grid c2 m3">
      <div class="op-card"><span class="op-label">{{ 'OPERATOR.TASKS_PENDING' | translate }}</span><h2>{{ s.queue().tasks }}</h2></div>
      <div class="op-card"><span class="op-label">{{ 'OPERATOR.SCANS_PENDING' | translate }}</span><h2>{{ s.queue().scans }}</h2></div>
      <div class="op-card"><span class="op-label">{{ 'OPERATOR.NOT_SENT' | translate }}</span><h2>{{ s.queue().failed }}</h2></div>
    </div>
    @if (!s.online()) { <p class="op-card warn" role="alert"><span class="material-icons">warning</span> {{ 'OPERATOR.OFFLINE_MOVES_PAUSED' | translate }}</p> }
    <div class="op-grid m2" style="margin-top: 12px">
      <button class="op-btn green" (click)="s.sync()">{{ 'OPERATOR.SEND_NOW' | translate }}</button>
      <button class="op-btn ghost" (click)="showing.set(!showing())">{{ 'OPERATOR.VIEW_PENDING_ITEMS' | translate }}</button>
    </div>
    <label class="op-card op-row op-between toggle">
      <span>{{ 'OPERATOR.WORK_OFFLINE_MODE' | translate }}</span>
      <input type="checkbox" role="switch" [checked]="!s.online()" (change)="s.setOnline(!$any($event.target).checked)" />
    </label>
    @if (showing()) {
      <div class="op-card"><ul>
        @for (i of items(); track i) { <li>{{ i }}</li> } @empty { <li class="op-muted">{{ 'OPERATOR.NOTHING_PENDING' | translate }}</li> }
      </ul></div>
    }
  `,
  styles: `
    h2 { font-size: 34px; margin-top: 6px; } .warn { margin-top: 12px; background: #5a2a00; border-color: var(--orange); font-weight: 700; display: flex; gap: 8px; align-items: center; }
    .toggle { margin: 12px 0; min-height: 60px; } .toggle input { width: 48px; height: 28px; } ul { margin: 0; padding-left: 18px; display: grid; gap: 6px; }
  `,
})
export class SyncComponent {
  readonly s = inject(OperatorStore);
  private readonly i18n = inject(LocalizationService);
  readonly showing = signal(false);
  readonly items = () => [...Array(this.s.queue().tasks).fill(0).map((_, i) => this.i18n.translate('OPERATOR.TASK_COMPLETION_ITEM', { n: i + 1 })), ...Array(this.s.queue().scans).fill(0).map((_, i) => this.i18n.translate('OPERATOR.SCAN_RECORD_ITEM', { n: i + 1 }))];
}
