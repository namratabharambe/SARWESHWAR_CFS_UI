import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PrefItem } from 'app/features/tasks/task-prefs';
import { TaskNotifier } from 'app/features/tasks/task-notifier';
import { OP_COLUMNS, OP_KPIS, OP_TASK, OP_TILES, OpGroup, OperatorPrefs } from '../operator-prefs';

/** Stacker Operator display settings: on/off switches, same layout as the Task module's settings. */
@Component({
  selector: 'op-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sw { position: relative; display: inline-block; width: 44px; height: 24px; flex-shrink: 0; border-radius: 999px; background: #cbd5e1; transition: background 0.15s; }
    .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
    .sw.on { background: #16a34a; }
    .sw.on::after { transform: translateX(20px); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
  `,
  template: `
    <div class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-xl font-black tracking-tight text-[#0f2851] dark:text-white">Operator Display Settings</h2>
          <p class="text-sm text-slate-500 dark:text-slate-400">Switch on what you want to see. Changes apply right away and are remembered on this device.</p>
        </div>
        <button type="button" class="h-9 cursor-pointer rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800" (click)="reset()">Reset to default</button>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        @for (g of groups; track g.id) {
          <section class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0b1324]">
            <div class="mb-3 flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <span class="material-icons-outlined flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">{{ g.icon }}</span>
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white">{{ g.title }}</h3>
                <p class="text-xs text-slate-500 dark:text-slate-400">{{ g.hint }}</p>
              </div>
            </div>
            <ul class="flex flex-col">
              @for (i of g.items; track i.key) {
                <li>
                  <div class="flex items-center gap-1">
                    @if (i.children) {
                      <!-- opens the list of rows this switch covers -->
                      <button type="button" class="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" (click)="toggleOpen(i.key)" [attr.aria-expanded]="open().has(i.key)" [title]="open().has(i.key) ? 'Hide rows' : 'Show rows'">
                        <span class="material-icons text-lg transition-transform" [class.rotate-90]="open().has(i.key)">chevron_right</span>
                      </button>
                    }
                    <button type="button" role="switch" [attr.aria-checked]="prefs.shows(g.id, i.key)" [disabled]="i.locked" (click)="flip(g.id, i)"
                      class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60">
                      <span>{{ i.label }}@if (i.children) {<span class="ml-1 text-xs text-slate-500">({{ i.children.length }} rows)</span>}</span>
                      <span class="sw" [class.on]="prefs.shows(g.id, i.key)"></span>
                    </button>
                  </div>
                  @if (i.children && open().has(i.key)) {
                    <ul class="ml-8 border-l border-slate-200 pl-2 dark:border-slate-700">
                      @for (c of i.children; track c.key) {
                        <li>
                          <button type="button" role="switch" [attr.aria-checked]="prefs.shows(g.id, c.key)" [disabled]="!prefs.shows(g.id, i.key)" (click)="flip(g.id, c)"
                            class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60">
                            <span>{{ c.label }}</span>
                            <span class="sw" [class.on]="prefs.shows(g.id, c.key)"></span>
                          </button>
                        </li>
                      }
                    </ul>
                  }
                </li>
              }
            </ul>
          </section>
        }
      </div>
    </div>
  `,
})
export class SettingsComponent {
  readonly prefs = inject(OperatorPrefs);
  readonly groups = [
    { id: 'kpis' as const, icon: 'dashboard', title: 'Home summary cards', hint: 'Count cards at the top of the operator home', items: OP_KPIS },
    { id: 'tiles' as const, icon: 'apps', title: 'Home tiles', hint: 'Big buttons on the operator home (Tasks always shows)', items: OP_TILES },
    { id: 'columns' as const, icon: 'table_chart', title: 'Task list columns', hint: 'Columns of the task list (Task ID always shows)', items: OP_COLUMNS },
    { id: 'task' as const, icon: 'article', title: 'Task screen', hint: 'Sections and buttons when a task is opened (the Task tab always shows)', items: OP_TASK },
  ];
  /** Switches whose row list is opened (e.g. Task card details). */
  readonly open = signal<Set<string>>(new Set());
  toggleOpen(k: string): void {
    const s = new Set(this.open());
    s.has(k) ? s.delete(k) : s.add(k);
    this.open.set(s);
  }
  private readonly notifier = inject(TaskNotifier);
  flip(g: OpGroup, i: PrefItem): void {
    const on = !this.prefs.shows(g, i.key);
    this.prefs.set(g, i.key, on);
    this.notifier.show(`${i.label} is now ${on ? 'shown' : 'hidden'}.`, 'info');
  }
  reset(): void {
    this.prefs.reset();
    this.notifier.show('Display settings are back to default. Everything is shown again.', 'info');
  }
}
