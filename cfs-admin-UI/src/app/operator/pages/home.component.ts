import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OPERATOR } from '../operator.data';
import { OperatorStore } from '../operator.store';
import { OperatorPrefs } from '../operator-prefs';
import { Task, taskLines } from 'app/features/tasks/task-store';

/** Number of tasks, a cascading task (Main + its Sub tasks) counted once, as on the Tasks tabs. */
const tasksCount = (list: Task[]) => taskLines(list).filter((l) => l.span).length;

/** Screen 02: operator home with six touch tiles. */
@Component({
  selector: 'op-home',
  imports: [RouterLink],
  template: `
    <!-- Cards / tiles switched off in Settings leave no gap: the grid uses as many columns as there are items -->
    @if (kpis().length) {
    <div class="kpis" [style.--n]="kpis().length">
      @for (k of kpis(); track k[0]) {
        @if (k[4]) {
          <a class="op-card kpi link" routerLink="/stacker-operator/tasks" [queryParams]="k[4]"><span class="material-icons" [style.color]="k[3]">{{ k[2] }}</span><div><span class="op-label">{{ k[0] }}</span><b>{{ k[1] }}</b></div></a>
        } @else {
          <div class="op-card kpi"><span class="material-icons" [style.color]="k[3]">{{ k[2] }}</span><div><span class="op-label">{{ k[0] }}</span><b>{{ k[1] }}</b></div></div>
        }
      }
    </div>
    }
    <section class="op-card banner">
      <p class="op-muted">Good Morning,</p>
      <p class="op-title">{{ s.name() }}</p>
      <p class="op-muted">{{ op.equipment }}</p>
      <span class="op-chip" [class.green]="s.online()" [class.red]="!s.online()"><i class="op-dot" [class.off]="!s.online()"></i>{{ s.online() ? 'Online' : 'Offline' }}</span>
    </section>
    <div class="tiles" [style.--n]="tiles().length" [style.--m]="Math.min(tiles().length, 2)" [style.--d]="Math.min(tiles().length, 3)">
      @for (t of tiles(); track t.label) {
        <a class="tile" [class.alerts]="t.key === 'alerts'" [routerLink]="t.link" [style.--c]="t.color">
          @if (t.badge) { <b>{{ t.badge }}</b> }
          <span class="material-icons">{{ t.icon }}</span>{{ t.label }}
        </a>
      }
    </div>
  `,
  styles: `
    .kpis { display: grid; grid-template-columns: repeat(var(--n, 5), minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
    .kpi { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 10px 6px; min-width: 0; }
    .kpi.link { text-decoration: none; color: inherit; cursor: pointer; } .kpi.link:hover { border-color: var(--blue); }
    .kpi .material-icons { font-size: 24px; } .kpi b { display: block; font-size: 20px; color: var(--head); } .kpi .op-label { font-size: 10px; line-height: 1.2; }
    @media (min-width: 900px) { .kpis { gap: 14px; } .kpi { flex-direction: row; text-align: left; gap: 12px; padding: 14px; } .kpi .material-icons { font-size: 30px; } .kpi b { font-size: 24px; } .kpi .op-label { font-size: 12px; } }
    .banner { margin-bottom: 14px; background: linear-gradient(120deg, #0f2851, #0066ff); color: #fff; display: grid; gap: 4px; justify-items: start; }
    .banner .op-muted { color: #cfe0ff; } .banner .op-title { color: #fff; }
    .tiles { display: grid; grid-template-columns: repeat(var(--m, 2), 1fr); gap: 14px; margin-bottom: 14px; }
    @media (min-width: 900px) { .banner .op-muted { color: #cfe0ff; } .banner .op-title { color: #fff; }
    .tiles { grid-template-columns: repeat(var(--d, 3), 1fr); } }
    .tile { position: relative; background: var(--c); color: #fff; border-radius: 16px; min-height: 120px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-weight: 700; font-size: 17px; text-decoration: none; text-align: center; }
    .tile .material-icons { font-size: 38px; }
    .tile b { position: absolute; top: 10px; right: 10px; background: var(--red); border: 2px solid #fff; border-radius: 999px; min-width: 26px; padding: 1px 6px; font-size: 13px; }
    .tile.alerts b { background: var(--yellow); color: #000; }
  `,
})
export class HomeComponent {
  readonly s = inject(OperatorStore);
  readonly Math = Math;
  readonly op = OPERATOR;
  /** [label, value, icon, colour, tasks-page query params when the card opens the task list] */
  private readonly prefs = inject(OperatorPrefs);
  /** Cards and tiles switched on in Settings (key per item, see operator-prefs). */
  readonly kpis = () => this.allKpis().filter((_, i) => this.prefs.shows('kpis', ['total', 'pending', 'completed', 'alerts', 'queue'][i]));
  private readonly allKpis = (): [string, number, string, string, Record<string, string | null>?][] => [
    ['Total Tasks', tasksCount(this.s.tasks()), 'format_list_numbered', '#7c3aed', { tab: 'all' }],
    ['Pending Tasks', tasksCount(this.s.pending()), 'assignment', '#0066ff', { tab: null }],
    ['Completed Today', this.s.completedToday(), 'task_alt', '#12a150'],
    ['Alerts', this.s.alerts.length, 'notifications_active', '#e5322d'],
    ['Waiting to Send', this.s.queue().tasks + this.s.queue().scans, 'sync_problem', '#d97706'],
  ];
  readonly tiles = () => this.allTiles().filter((t) => this.prefs.shows('tiles', t.key));
  private readonly allTiles = () => [
    { key: 'tasks', label: 'Tasks', icon: 'assignment', link: '/stacker-operator/tasks', color: '#1f6fff', badge: 0 },
    { key: 'scan', label: 'Scan Container', icon: 'qr_code_scanner', link: '/stacker-operator/scan', color: '#12a150', badge: 0 },
    { key: 'manual', label: 'Manual Move', icon: 'swap_horiz', link: '/stacker-operator/manual-move', color: '#d97706', badge: 0 },
    { key: 'search', label: 'Container Search', icon: 'search', link: '/stacker-operator/search', color: '#475569', badge: 0 },
    { key: 'alerts', label: 'Alerts', icon: 'notifications', link: '/stacker-operator/alerts', color: '#e5322d', badge: this.s.alerts.length },
    { key: 'status', label: 'Break / Status', icon: 'free_breakfast', link: '/stacker-operator/profile', color: '#7c3aed', badge: 0 },
  ];
}
