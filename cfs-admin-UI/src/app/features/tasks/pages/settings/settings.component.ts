import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BackLinkComponent } from '../../dialogs/task-header';
import { COLUMNS, DETAIL, FIELDS, PrefItem, TaskPrefs, VISUALS } from '../../task-prefs';
import { TranslatePipe } from 'shared/pipes';

/** Task display settings: simple on/off switches for what the Task screens show. */
@Component({
  selector: 'app-rehandle-settings',
  standalone: true,
  imports: [BackLinkComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .sw { position: relative; display: inline-block; width: 44px; height: 24px; flex-shrink: 0; border-radius: 999px; background: #cbd5e1; transition: background 0.15s; }
      .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
      .sw.on { background: #16a34a; }
      .sw.on::after { transform: translateX(20px); }
      button:disabled { opacity: 0.55; cursor: not-allowed; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link /></div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 class="text-2xl font-black tracking-tight text-[#0f2851] dark:text-white">{{ 'TASKS.DISPLAY_SETTINGS_TITLE' | translate }}</h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">{{ 'TASKS.DISPLAY_SETTINGS_HINT' | translate }}</p>
        </div>
        <button type="button" class="h-9 cursor-pointer rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800" (click)="prefs.reset()">{{ 'COMMON.RESET_TO_DEFAULT' | translate }}</button>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        @for (g of groups; track g.id) {
          <section class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0b1324]">
            <div class="mb-3 flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <span class="material-icons-outlined flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">{{ g.icon }}</span>
              <div>
                <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ g.title | translate }}</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">{{ g.hint | translate }}</p>
              </div>
            </div>
            <ul class="flex flex-col">
              @for (i of g.items; track i.key) {
                <li>
                  <button type="button" role="switch" [attr.aria-checked]="prefs.shows(g.id, i.key)" [disabled]="i.locked" (click)="flip(g.id, i)"
                    class="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60">
                    <span>{{ itemKey(g.id, i.key) | translate }}</span>
                    <span class="sw" [class.on]="prefs.shows(g.id, i.key)"></span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    </div>
  `,
})
export class RehandleSettingsComponent {
  readonly prefs = inject(TaskPrefs);
  readonly groups = [
    { id: 'visuals' as const, icon: 'dashboard', title: 'TASKS.PREF_VISUALS_TITLE', hint: 'TASKS.PREF_VISUALS_HINT', items: VISUALS },
    { id: 'columns' as const, icon: 'table_chart', title: 'TASKS.PREF_COLUMNS_TITLE', hint: 'TASKS.PREF_COLUMNS_HINT', items: COLUMNS },
    { id: 'fields' as const, icon: 'edit_note', title: 'TASKS.PREF_FIELDS_TITLE', hint: 'TASKS.PREF_FIELDS_HINT', items: FIELDS },
    { id: 'detail' as const, icon: 'article', title: 'TASKS.PREF_DETAIL_TITLE', hint: 'TASKS.PREF_DETAIL_HINT', items: DETAIL },
  ];
  itemKey(g: string, k: string): string {
    return `TASKS.PREF_${g.toUpperCase()}_${k.toUpperCase()}`;
  }
  flip(g: 'visuals' | 'columns' | 'fields' | 'detail', i: PrefItem): void {
    this.prefs.set(g, i.key, !this.prefs.shows(g, i.key));
  }
}
