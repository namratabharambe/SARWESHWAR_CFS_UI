import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CONTAINERS, Container, SettingsStore, TaskStore, TPriority } from '../../task-store';

interface Planned {
  seq: number;
  container: Container;
  title: string;
  sub: string;
  priority: TPriority;
  source: string;
  dest: string;
}

const CHIP: Record<string, string> = { High: 'bg-red-200 text-red-800', Medium: 'bg-amber-200 text-amber-800', Low: 'bg-sky-200 text-sky-800' };

@Component({
  selector: 'app-cascading-planner',
  standalone: true,
  imports: [BackLinkComponent, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .panel { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      .h { margin-bottom: 10px; font-size: 18px; font-weight: 800; color: #0f2851; }
      :host-context(.dark) .h { color: #fff; }
      .ctl { width: 100%; height: 40px; border: 1px solid #cbd5e1; border-radius: 8px 0 0 8px; padding: 0 12px; font-size: 14px; background-color: #fff; color: #0f172a; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #334155; color: #e2e8f0; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link to="/tasks" /></div>

      <div class="panel overflow-hidden">
        <h1 class="border-b border-slate-200 bg-slate-100 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/50 text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">Cascading Moves Planner</h1>

        <div class="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <!-- Target -->
          <section>
            <h2 class="h">Target Container</h2>
            <div class="flex">
              <div class="relative flex-1">
                <input class="ctl !pr-9 uppercase" [(ngModel)]="query" (keyup.enter)="lookup()" list="cascade-containers" placeholder="Container No." />
                <datalist id="cascade-containers">@for (c of all; track c.no) {<option [value]="c.no">{{ c.sizeType }} · {{ c.location }}</option>}</datalist>
                <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>
              </div>
              <button class="h-10 rounded-r-lg bg-blue-600 px-4 text-white" (click)="lookup()" aria-label="Search"><span class="material-icons text-lg">search</span></button>
            </div>
            @if (error()) {<p class="mt-1 text-xs font-semibold text-red-600">{{ error() }}</p>}
            @if (target(); as c) {
              <div class="mt-3 flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40">
                <div class="h-20 w-36 shrink-0 rounded-md shadow-inner"
                  style="background-image: repeating-linear-gradient(90deg, rgba(255,255,255,.35) 0 3px, transparent 3px 14px), linear-gradient(135deg,#cbd5e1,#64748b)"></div>
                <div>
                  <div class="text-lg font-bold text-slate-900 dark:text-white">{{ c.no }}</div>
                  <div class="text-slate-700 dark:text-slate-300">{{ c.sizeType }}</div>
                  <div class="text-slate-700 dark:text-slate-300">Location: {{ c.location }}</div>
                </div>
              </div>
            }
          </section>

          <!-- Plan -->
          <section class="border-slate-200 lg:border-l lg:pl-6 dark:border-slate-800">
            <h2 class="h">Containers Above ({{ blockers().length }} found)</h2>
            <div class="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-100 font-bold text-[#0f2851] dark:bg-slate-800 dark:text-slate-100">
                  <tr><th class="px-3 py-2">Seq</th><th class="px-3 py-2">Container No.</th><th class="px-3 py-2">Type</th><th class="px-3 py-2">Location</th></tr>
                </thead>
                <tbody>
                  @for (b of blockers(); track b.no; let i = $index) {
                    <tr class="border-t border-slate-200 dark:border-slate-700"><td class="px-3 py-2">{{ i + 1 }}</td><td class="px-3 py-2">{{ b.no }}</td><td class="px-3 py-2">{{ b.sizeType }}</td><td class="px-3 py-2">{{ b.location }}</td></tr>
                  } @empty {
                    <tr><td colspan="4" class="px-3 py-4 text-center text-slate-500">{{ target() ? 'No containers above - direct move.' : 'Select a target container.' }}</td></tr>
                  }
                </tbody>
              </table>
            </div>

            <h2 class="h mt-5">Planned Linked Tasks ({{ plan().length }})</h2>
            <ol>
              @for (p of plan(); track p.seq; let last = $last) {
                <li class="flex gap-3">
                  <div class="flex flex-col items-center">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-white">{{ p.seq }}</span>
                    @if (!last) {<span class="w-0.5 flex-1 bg-emerald-500"></span>}
                  </div>
                  <div class="mb-3 flex flex-1 items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 dark:border-slate-700">
                    <div><div class="font-semibold text-slate-900 dark:text-white">{{ p.title }}</div><div class="text-sm text-slate-600 dark:text-slate-400">{{ p.sub }}</div></div>
                    <span class="rounded-full px-3 py-0.5 text-sm font-semibold" [class]="chip[p.priority]">{{ p.priority }}</span>
                  </div>
                </li>
              }
            </ol>

            <div class="mt-2 flex justify-end gap-3">
              <a routerLink="/tasks" class="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</a>
              <a routerLink="/yard-map" class="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">Preview on Yard Map</a>
              <button class="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50" [disabled]="!plan().length || creating()" (click)="create()">Create Linked Tasks</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
})
export class CascadingPlannerComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly router = inject(Router);
  private readonly settings = inject(SettingsStore);

  readonly all = CONTAINERS;
  readonly chip = CHIP;
  query = 'TCLU9876543'; // pre-filled as in Fig 6.1
  readonly target = signal<Container | undefined>(CONTAINERS.find((c) => c.no === 'TCLU9876543'));
  readonly error = signal('');
  readonly creating = signal(false);

  readonly blockers = computed(() =>
    (this.target()?.above ?? []).map((no) => CONTAINERS.find((c) => c.no === no)).filter((c): c is Container => !!c),
  );

  /** One temp-slot move per blocker (dig-out order), then the target's final move. */
  readonly plan = computed<Planned[]>(() => {
    const t = this.target();
    if (!t) return [];
    const TEMP_SLOT = this.settings.settings().tempArea; // Screen 09 default temporary area
    const temps = this.blockers().map((b, i) => ({
      seq: i + 1,
      container: b,
      title: `Move ${b.no} → ${TEMP_SLOT}`,
      sub: `Suggested: ${b.alternatives[0]?.slot ?? b.suggested.slot}`,
      priority: (i === 0 ? 'High' : 'Medium') as TPriority,
      source: b.location,
      dest: TEMP_SLOT,
    }));
    return [
      ...temps,
      { seq: temps.length + 1, container: t, title: `Move ${t.no} → ${t.suggested.slot}`, sub: 'Final destination', priority: 'Medium', source: t.location, dest: t.suggested.slot },
    ];
  });

  lookup(): void {
    const c = CONTAINERS.find((x) => x.no === this.query.trim().toUpperCase());
    this.target.set(c);
    this.error.set(c ? '' : 'Container not found. Try: ' + CONTAINERS.map((x) => x.no).join(', '));
  }

  create(): void {
    if (this.target()?.hold) return void this.notifier.show(`Container is on HOLD (${this.target()!.hold}) - request approval first.`, 'warning');
    this.creating.set(true);
    const now = Date.now();
    const group = `CASC-${now}`;
    let prev: string | undefined;
    const ids: string[] = [];
    this.plan().forEach((p, i) => {
      const t = this.store.add({
        type: 'Cascading', priority: p.priority, status: i === 0 ? 'Unassigned' : 'Waiting', container: p.container.no, source: p.source, dest: p.dest,
        equipment: 'RTG01', operator: 'Unassigned', due: now + (i + 1) * 3_600_000, sla: 'On Track', created: now, site: 'Main Yard',
        dependsOn: prev ? [prev] : undefined, parent: group,
      });
      ids.push(t.id);
      prev = t.id;
    });
    this.notifier.show(`${ids.length} linked tasks created (${ids[0]} – ${ids[ids.length - 1]})`);
    setTimeout(() => this.router.navigate(['/tasks/list'], { queryParams: { type: 'Cascading' } }), 1200);
  }
}
