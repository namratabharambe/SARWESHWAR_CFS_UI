import { Component, computed } from '@angular/core';
import { SESSIONS } from '../operator.data';

/** Screen 16: supervisor view of operator sessions and device health (responsive table). */
@Component({
  selector: 'op-sessions',
  template: `
    <h1 class="op-title">Operator Sessions &amp; Device Health</h1>
    <p class="op-sub">{{ sessions.length }} Devices ({{ online() }} Online, {{ sessions.length - online() }} Offline, {{ low() }} Low Battery)</p>
    <div class="op-card" style="overflow-x: auto">
      <table class="op-table">
        <thead><tr><th>Operator</th><th>Equipment</th><th>Status</th><th>Location</th><th>Tasks</th><th>Battery</th></tr></thead>
        <tbody>
          @for (r of sessions; track r.badge) {
            <tr>
              <td><b>{{ r.name }}</b><br /><small class="op-muted">{{ r.badge }}</small></td><td>{{ r.equip }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.status === 'Online' ? 'green' : 'red')">{{ r.status }}</span></td>
              <td>{{ r.location }}</td><td>{{ r.tasks }}</td>
              <td><span class="op-chip" [class]="'op-chip ' + (r.status === 'Offline' ? 'gray' : r.battery < 20 ? 'red' : 'green')">{{ r.status === 'Offline' ? '0%' : r.battery + '%' }}{{ r.status !== 'Offline' && r.battery < 20 ? ' Low' : '' }}</span></td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class SessionsComponent {
  readonly sessions = SESSIONS;
  readonly online = computed(() => SESSIONS.filter((r) => r.status === 'Online').length);
  readonly low = computed(() => SESSIONS.filter((r) => r.status === 'Online' && r.battery < 20).length);
}
