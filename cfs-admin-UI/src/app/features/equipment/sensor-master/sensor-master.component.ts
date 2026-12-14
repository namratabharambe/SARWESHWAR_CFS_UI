import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { GATE_CAMERAS, GateCamera, REACH_STACKERS, SensorHealth, SensorStatus, StackerDevice, StackerDeviceKind, minutesAgo } from './sensor-master.data';

type View = 'gate' | 'stacker';

const KIND_ICON: Record<StackerDeviceKind, string> = { 'Edge Box': 'memory', Camera: 'videocam', 'Proximity Sensor': 'sensors' };

/**
 * Equipment > Sensor Master: the gate cameras (3 at Gate In, 3 at Gate Out) and the health of each reach stacker's
 * devices (edge box, cameras, proximity sensors). Sample data until the device health API exists.
 */
@Component({
  selector: 'app-sensor-master',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative w-full rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs md:p-6 dark:border-slate-800 dark:bg-[#111a2e]">
      <!-- Gate Cameras / Reach Stacker Sensor Health: page links like Gate Events > Inbound (Truck Queue, Exception Arrivals, ...) -->
      <nav class="mb-4 flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800" aria-label="Sensor Master pages">
        @for (t of tabs; track t.id) {
          <a [routerLink]="t.link" [attr.aria-current]="view() === t.id ? 'page' : null"
            class="-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
            [class]="view() === t.id ? 'border-brand text-brand dark:text-blue-300' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'">
            <span>{{ t.label }}</span>
            <!-- Same Demo mark as Gate Events > Inbound: sample data until the device health API is connected -->
            <span class="rounded-full border border-dashed border-current px-1.5 text-[9px] font-extrabold uppercase opacity-80" title="Sample data: live device health is not available yet">Demo</span>
          </a>
        }
      </nav>

      @if (view() === 'gate') {
        <!-- Gate cameras: Gate In and Gate Out, 3 each -->
        <div class="grid gap-4 xl:grid-cols-2">
          @for (g of gateGroups; track g.gate) {
            <section class="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800" [attr.aria-label]="g.gate + ' cameras'">
              <header class="flex items-center justify-between border-b border-slate-200 bg-[#f4f7fb] px-4 py-3 dark:border-slate-800 dark:bg-[#17233d]">
                <span class="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
                  <span class="material-icons text-base" [class]="g.gate === 'Gate In' ? 'text-emerald-600' : 'text-rose-600'">{{ g.gate === 'Gate In' ? 'login' : 'logout' }}</span>{{ g.gate }}
                </span>
              </header>
              <div class="overflow-x-auto">
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-slate-100 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <th class="px-4 py-2.5">Camera</th><th class="px-4 py-2.5">Position</th><th class="px-4 py-2.5">IP / Stream</th>
                      <th class="px-4 py-2.5">Status</th><th class="px-4 py-2.5">Health</th><th class="px-4 py-2.5">Last frame</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    @for (c of g.cameras; track c.id) {
                      <tr class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td class="px-4 py-3">
                          <div class="font-bold text-slate-900 dark:text-white">{{ c.name }}</div>
                          <div class="font-mono text-[10px] text-slate-500">{{ c.id }} · {{ c.type }}</div>
                        </td>
                        <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ c.position }}</td>
                        <td class="px-4 py-3">
                          <div class="font-mono text-[11px] text-slate-700 dark:text-slate-300">{{ c.ip }}</div>
                          <div class="text-[10px] text-slate-500">{{ c.resolution }} · {{ c.fps }} fps</div>
                        </td>
                        <td class="px-4 py-3"><span class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold" [class]="statusTone(c.status)"><span class="h-1.5 w-1.5 rounded-full" [class]="statusDot(c.status)"></span>{{ c.status }}</span></td>
                        <td class="px-4 py-3" [title]="c.note"><span class="font-bold" [class]="healthTone(c.health)">{{ c.health }}</span><div class="text-[10px] text-slate-500">{{ c.note }}</div></td>
                        <td class="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">{{ ago(c.lastFrameMin) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
        </div>
      } @else {
        <!-- Reach stacker devices: edge box, cameras, proximity sensors -->
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <label for="sm-stacker" class="text-xs font-bold text-slate-600 dark:text-slate-300">Reach stacker</label>
          <select id="sm-stacker" [value]="stackerId()" (change)="stackerId.set($any($event.target).value)"
            class="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-brand dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <option value="">All reach stackers</option>
            @for (s of stackers; track s.id) {<option [value]="s.id">{{ s.id }} · {{ s.name }}</option>}
          </select>
        </div>
        <div class="grid gap-4">
          @for (s of shownStackers(); track s.id) {
            <section class="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800" [attr.aria-label]="s.name">
              <header class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#f4f7fb] px-4 py-3 dark:border-slate-800 dark:bg-[#17233d]">
                <span class="inline-flex items-center gap-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
                  <span class="material-icons-outlined text-base text-brand">precision_manufacturing</span>{{ s.id }} · {{ s.name }}
                </span>
                <span class="rounded-full px-2 py-0.5 text-[11px] font-bold" [class]="healthPill(worst(s.devices))">{{ worst(s.devices) }}</span>
              </header>
              <div class="overflow-x-auto">
                <table class="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr class="border-b border-slate-100 text-[11px] font-bold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <th class="px-4 py-2.5">Device</th><th class="px-4 py-2.5">Type</th><th class="px-4 py-2.5">Mounted</th><th class="px-4 py-2.5">Reading</th>
                      <th class="px-4 py-2.5">Status</th><th class="px-4 py-2.5">Health</th><th class="px-4 py-2.5">Last seen</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    @for (d of s.devices; track d.id) {
                      <tr class="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                        <td class="px-4 py-3"><div class="font-bold text-slate-900 dark:text-white">{{ d.name }}</div><div class="font-mono text-[10px] text-slate-500">{{ d.id }}</div></td>
                        <td class="px-4 py-3"><span class="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300"><span class="material-icons-outlined text-sm text-slate-400">{{ icon(d.kind) }}</span>{{ d.kind }}</span></td>
                        <td class="px-4 py-3 text-slate-700 dark:text-slate-300">{{ d.mount }}</td>
                        <td class="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-800 dark:text-slate-200">{{ d.reading }}</td>
                        <td class="px-4 py-3"><span class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold" [class]="statusTone(d.status)"><span class="h-1.5 w-1.5 rounded-full" [class]="statusDot(d.status)"></span>{{ d.status }}</span></td>
                        <td class="px-4 py-3" [title]="d.note"><span class="font-bold" [class]="healthTone(d.health)">{{ d.health }}</span><div class="text-[10px] text-slate-500">{{ d.note }}</div></td>
                        <td class="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">{{ ago(d.lastSeenMin) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class SensorMasterComponent {
  /** Each page has its own address: /equipment/sensors (Gate Cameras) and /equipment/sensors/stackers. */
  readonly tabs: { id: View; label: string; link: string }[] = [
    { id: 'gate', label: 'Gate Cameras', link: '/equipment/sensors' },
    { id: 'stacker', label: 'Reach Stacker Sensor Health', link: '/equipment/sensors/stackers' },
  ];
  /** The page this route shows (route data `view`; Gate Cameras by default). */
  readonly view = signal<View>(inject(ActivatedRoute, { optional: true })?.snapshot?.data?.['view'] === 'stacker' ? 'stacker' : 'gate');
  readonly gateGroups: { gate: GateCamera['gate']; cameras: GateCamera[] }[] = (['Gate In', 'Gate Out'] as const).map((gate) => ({ gate, cameras: GATE_CAMERAS.filter((c) => c.gate === gate) }));
  readonly stackers = REACH_STACKERS;
  /** '' = every reach stacker. */
  readonly stackerId = signal('');
  readonly shownStackers = computed(() => (this.stackerId() ? this.stackers.filter((s) => s.id === this.stackerId()) : this.stackers));

  readonly ago = minutesAgo;
  icon(k: StackerDeviceKind): string {
    return KIND_ICON[k];
  }
  /** The machine's overall health: its worst device. */
  worst(devices: StackerDevice[]): SensorHealth {
    return devices.some((d) => d.health === 'Critical') ? 'Critical' : devices.some((d) => d.health === 'Warning') ? 'Warning' : 'Good';
  }
  statusTone(s: SensorStatus): string {
    return s === 'Online' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : s === 'Degraded' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
  }
  statusDot(s: SensorStatus): string {
    return s === 'Online' ? 'bg-emerald-500' : s === 'Degraded' ? 'bg-amber-500' : 'bg-rose-500';
  }
  healthTone(h: SensorHealth): string {
    return h === 'Good' ? 'text-emerald-600' : h === 'Warning' ? 'text-amber-600' : 'text-rose-600';
  }
  healthPill(h: SensorHealth): string {
    return h === 'Good' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : h === 'Warning' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
  }
}
