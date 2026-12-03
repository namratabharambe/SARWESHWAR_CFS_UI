import { Component, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { Location } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, interval, map } from 'rxjs';
import { OperatorStore } from './operator.store';
import { OperatorPrefs } from './operator-prefs';
import { Task, TaskStore, chainOrder } from 'app/features/tasks/task-store';

const NAV = [
  ['search', 'search', 'Search'],
  ['settings', 'settings', 'Settings'],
];

/** Stacker Operator section inside the CFS shell: header with back arrow and Search / Sync / History icons, the page, and the shared modal. */
@Component({
  selector: 'app-operator-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  encapsulation: ViewEncapsulation.None,
  styleUrl: './operator.scss',
  template: `
    <div class="op flex flex-col gap-4" [class.bar-off]="!barOpen()">
      <!-- No header row on the Yard Map, task, task list, Container Search, Manual Move, Alerts and Break / Status screens (each has its own Back) -->
      @if (!fullScreen()) {
        <header class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div class="flex items-center gap-3">
            @if (!atHome()) {
              <button type="button" (click)="back()" class="op-back" aria-label="Back" title="Back"><span class="material-icons">arrow_back</span></button>
            }
            <div>
            <h1 class="text-[28px] md:text-3xl font-black tracking-tight text-[#0f2851] dark:text-white leading-tight">Stacker Operator</h1>
            </div>
            <!-- Cascading task opened: the chain in work order (first Sub ... Main) with each step's progress -->
            @if (prefs.shows('task', 'chain') && chain(); as c) {
              <nav class="op-chain" aria-label="Cascading task progress">
                @for (x of c.steps; track x.t.id; let last = $last) {
                  <a [routerLink]="s.canOpen(x.t) ? ['/stacker-operator', 'task', x.t.id] : null" (click)="s.canOpen(x.t) || s.deny(x.t)"
                    [class]="'step ' + x.state" [class.here]="x.t.id === c.open" [title]="x.t.id + ' · ' + x.t.container + ' · ' + x.t.status">
                    <span class="material-icons">{{ x.state === 'done' ? 'check_circle' : x.state === 'active' ? 'play_circle' : 'radio_button_unchecked' }}</span>
                    <b>{{ x.label }}</b><small>{{ x.t.status }}</small>
                  </a>
                  @if (!last) {<span class="material-icons arrow">chevron_right</span>}
                }
                <span class="done-count">{{ c.done }}/{{ c.steps.length }} done</span>
              </nav>
            }
          </div>
          <div class="flex items-center gap-2">
            @for (n of nav; track n[0]) {
              <a [routerLink]="n[0]" routerLinkActive="on" class="op-icon" [attr.aria-label]="n[2]" [title]="n[2]"><span class="material-icons">{{ n[1] }}</span></a>
            }
          </div>
        </header>
      }
      <router-outlet />

      <!-- Main options, always at hand at the bottom (the CFS sidebar is hidden here; ☰ in the top bar opens it) -->
      @if (parts()[0] !== 'task') {
      @if (barOpen()) {
      <nav class="op-tabbar" aria-label="Stacker Operator">
        <!-- Corner handle: hides the bar (a Menu button then brings it back) -->
        <button type="button" class="op-bar-toggle" (click)="toggleBar()" aria-label="Hide menu bar" title="Hide menu bar"><span class="material-icons">expand_more</span></button>
        @for (b of bar; track b[0]) {
          <a [routerLink]="b[0]" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: b[0] === '/stacker-operator' }">
            <span class="material-icons">{{ b[1] }}</span>{{ b[2] }}
            @if (b[0] === 'alerts' && s.alerts.length) { <b>{{ s.alerts.length }}</b> }
          </a>
        }
      </nav>
      } @else {
        <!-- Bar hidden: always-visible button in the corner to open it again -->
        <button type="button" class="op-bar-open" (click)="toggleBar()" aria-label="Show menu bar" title="Show menu bar">
          <span class="material-icons">expand_less</span>Menu
          @if (s.alerts.length) { <b>{{ s.alerts.length }}</b> }
        </button>
      }
      }

      @if (s.modal(); as m) {
        <div class="op-backdrop" (click)="s.closeModal()">
          <div [class]="'op-modal ' + m.tone" role="alertdialog" aria-modal="true" (click)="$event.stopPropagation()">
            <div class="ic"><span class="material-icons">{{ m.icon }}</span></div>
            <h2>{{ m.title }}</h2>
            <p>{{ m.body }}</p>
            <div class="acts">
              @for (a of m.actions; track a.label) {
                <button [class]="'op-btn block ' + (a.tone ?? 'primary')" (click)="s.closeModal(); a.run?.()">{{ a.label }}</button>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class OperatorLayoutComponent {
  readonly s = inject(OperatorStore);
  readonly prefs = inject(OperatorPrefs);
  private readonly tasks = inject(TaskStore);
  /**
   * New / changed tasks (created in the Tasks module or on another device) show here without a reload: while the operator
   * module is open and the tab visible, one 1-row call every 15 s; the task list reloads only when that newest task changes.
   * ponytail: polling; switch to a push channel (SignalR) if the backend gets one.
   */
  private readonly watch = this.tasks.watch().pipe(takeUntilDestroyed()).subscribe();
  /** Every 15 s while the tab is visible: the yard's pick / drop for a task the operator is working on (see autoProgress). */
  private readonly yardWatch =
    typeof document === 'undefined'
      ? undefined
      : interval(15_000).pipe(filter(() => document.visibilityState === 'visible'), takeUntilDestroyed()).subscribe(() => this.s.recheckYard());
  readonly nav = NAV;
  /** Bottom menu bar shown (default) or hidden behind the corner Menu button; remembered on this tablet. */
  readonly barOpen = signal(typeof localStorage === 'undefined' || localStorage.getItem('op.bar') !== 'closed');
  toggleBar(): void {
    this.barOpen.update((o) => !o);
    localStorage.setItem('op.bar', this.barOpen() ? 'open' : 'closed');
  }
  /** Bottom bar: [route, icon, label]. */
  readonly bar = [
    ['/stacker-operator', 'home', 'Home'], ['tasks', 'assignment', 'Tasks'], ['manual-move', 'swap_horiz', 'Manual Move'], ['search', 'search', 'Container Search'],
    ['yard-map', 'location_on', 'Yard Map'], ['alerts', 'notifications', 'Alerts'], ['profile', 'free_breakfast', 'Break / Status'],
  ];
  private readonly router = inject(Router);
  private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map((e) => (e as NavigationEnd).urlAfterRedirects)), { initialValue: this.router.url });
  /** Path below /stacker-operator, e.g. ['task', 'TSK-1']. */
  readonly parts = computed(() => this.url().split('?')[0].split('/').filter(Boolean).slice(1));
  readonly atHome = computed(() => this.parts().length === 0);
  /**
   * Screens without the header row: Yard Map (map + toolbar), task (focus view, no bottom bar), task list (Back in its
   * tab row), Container Search (Back beside the search bar), Manual Move, Alerts and Break / Status (Back beside the title).
   */
  readonly fullScreen = computed(() => ['yard-map', 'task', 'tasks', 'search', 'manual-move', 'alerts', 'profile'].includes(this.parts()[0]));

  /**
   * The cascading chain of the task on screen (task or blocked screen): Sub 1 ... Sub n, then Main, in work order,
   * each with its state; null for a task that is not part of a chain.
   */
  readonly chain = computed(() => {
    const [page, id] = this.parts();
    if ((page !== 'task' && page !== 'blocked') || !id) return null;
    const all = this.s.tasks();
    const main = all.find((m) => m.id === id && m.subTasks?.length) ?? all.find((m) => m.subTasks?.some((x) => x.id === id));
    if (!main) return null;
    const live = (t: Task) => all.find((x) => x.id === t.id) ?? t; // latest status from the list
    const order = chainOrder(main).map(live);
    const steps = order.map((t, i) => ({
      t,
      label: t.id === main.id ? 'Main' : `Sub ${i + 1}`,
      state: t.status === 'Completed' ? 'done' : ['In Progress', 'Arrived at Pickup', 'Pickup Done'].includes(t.status) ? 'active' : 'todo',
    }));
    return { steps, open: id, done: steps.filter((x) => x.state === 'done').length };
  });

  private readonly location = inject(Location);
  /**
   * Back = the previous screen the operator was on. Only when there is no earlier screen in the app (page opened
   * directly): task and blocked screens go to the task list, Stack Details to the 3D yard, everything else to Home.
   */
  back(): void {
    // Angular stamps history.state.navigationId; > 1 means an earlier screen of this app is in the history.
    if ((history.state?.navigationId ?? 0) > 1) return this.location.back();
    const [page] = this.parts();
    void this.router.navigate(['/stacker-operator', ...(page === 'task' || page === 'blocked' ? ['tasks'] : page === 'stack' ? ['twin'] : [])]);
  }
}
