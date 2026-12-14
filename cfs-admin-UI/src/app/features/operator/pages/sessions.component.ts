import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { SESSIONS } from '../operator.data';

/** Screen 16: supervisor view of operator sessions and device health (responsive table). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-sessions',
  imports: [TranslatePipe],
  template: `
    <h1 class="op-title">{{ 'OPERATOR.SESSIONS_TITLE' | translate }}</h1>
    <p class="op-sub">{{ 'OPERATOR.SESSIONS_SUMMARY' | translate:{ total: sessions.length, online: online(), offline: sessions.length - online(), low: low() } }}</p>
    <div class="op-card" style="overflow-x: auto">
      <table class="op-table">
        <thead><tr><th>{{ 'TASKS.OPERATOR' | translate }}</th><th>{{ 'TASKS.EQUIPMENT' | translate }}</th><th>{{ 'TASKS.STATUS' | translate }}</th><th>{{ 'COMMON.LOCATION' | translate }}</th><th>{{ 'NAV.TASKS' | translate }}</th><th>{{ 'OPERATOR.BATTERY' | translate }}</th></tr></thead>
        <tbody>
          @for (r of sessions; track r.badge) {
            <tr>
              <td><b>{{ r.name }}</b><br /><small class="op-muted">{{ r.badge }}</small></td><td>{{ r.equip }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.status === 'Online' ? 'green' : 'red')">{{ statusLabel(r.status) }}</span></td>
              <td>{{ r.location }}</td><td>{{ r.tasks }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.status === 'Offline' ? 'gray' : r.battery < 20 ? 'red' : 'green')">{{ r.status === 'Offline' ? '0%' : r.battery + '%' }}{{ r.status !== 'Offline' && r.battery < 20 ? ' ' + i18n.translate('OPERATOR.LOW') : '' }}</span></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class SessionsComponent {
  readonly i18n = inject(LocalizationService);
  readonly sessions = SESSIONS;
  readonly online = computed(() => SESSIONS.filter((r) => r.status === 'Online').length);
  readonly low = computed(() => SESSIONS.filter((r) => r.status === 'Online' && r.battery < 20).length);
  statusLabel(st: 'Online' | 'Offline'): string {
    return this.i18n.translate(st === 'Online' ? 'COMMON.ONLINE' : 'COMMON.OFFLINE');
  }
}
