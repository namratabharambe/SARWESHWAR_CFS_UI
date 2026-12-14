import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from '../../dialogs/task-header';
import { DropLocation, TaskApi } from '../../task-api';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { apiError } from '../../task-store';

/** Drop locations: where each DROP task is to place its container (GET /tasks/drop-locations). */
@Component({
  selector: 'app-drop-locations',
  standalone: true,
  imports: [PageHeaderComponent, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="task-page flex flex-col gap-3">
      <app-page-header [title]="'TASKS.DROP_LOCATIONS_TITLE' | translate">
        <button type="button" class="flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50" (click)="load()"><span class="material-icons text-lg">refresh</span>{{ 'COMMON.REFRESH' | translate }}</button>
      </app-page-header>
      <section class="t-card overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111a2e]">
        <table class="w-full text-left text-[13px] text-slate-800 dark:text-slate-200">
          <thead class="bg-slate-100 font-bold text-[#0f2851] dark:bg-slate-800/60 dark:text-slate-100">
            <tr>@for (h of headKeys; track h) {<th class="whitespace-nowrap px-3 py-3">{{ h | translate }}</th>}</tr>
          </thead>
          <tbody>
            @for (r of rows(); track r.taskId) {
              <tr class="border-t border-slate-200 dark:border-slate-800">
                <td class="px-3 py-2.5"><a [routerLink]="['/tasks', r.taskId]" class="font-medium text-blue-700 hover:underline dark:text-sky-400">{{ r.taskId }}</a></td>
                <td class="px-3 py-2.5">{{ r.containerNo }}</td>
                <td class="px-3 py-2.5">{{ r.cycle }}</td>
                <td class="px-3 py-2.5 font-semibold">{{ r.location }}</td>
                <td class="px-3 py-2.5">{{ r.taskType }}</td>
                <td class="px-3 py-2.5">{{ r.tierNo ?? '—' }}</td>
                <td class="px-3 py-2.5">{{ r.status }}</td>
                <td class="px-3 py-2.5">{{ r.priority }}</td>
                <td class="px-3 py-2.5">{{ r.source || '—' }}</td>
                <td class="px-3 py-2.5">{{ r.equipmentId || '—' }}</td>
                <td class="px-3 py-2.5">{{ r.operatorName || ('COMMON.UNASSIGNED' | translate) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ r.due ? fmt(r.due) : '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ r.createdAt ? fmt(r.createdAt) : '—' }}</td>
              </tr>
            } @empty {
              <tr><td [attr.colspan]="headKeys.length" class="py-12 text-center text-slate-500">{{ loading() ? ('TASKS.LOADING_DROP_LOCATIONS' | translate) : error() || ('TASKS.NO_DROP_LOCATIONS' | translate) }}</td></tr>
            }
          </tbody>
        </table>
      </section>
    </div>
  `,
})
export class DropLocationsComponent {
  private readonly api = inject(TaskApi);
  private readonly i18n = inject(LocalizationService);
  readonly headKeys = ['TASKS.COL_TASK_ID', 'COMMON.CONTAINER', 'TASKS.CYCLE', 'COMMON.LOCATION', 'COMMON.TYPE', 'TASKS.TIER', 'COMMON.STATUS', 'TASKS.PRIORITY', 'TASKS.SOURCE', 'TASKS.EQUIPMENT', 'TASKS.OPERATOR', 'TASKS.DUE', 'COMMON.CREATED'];
  readonly rows = signal<DropLocation[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  fmt = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');

  constructor() {
    this.load();
  }
  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.dropLocations().subscribe({
      next: (r) => { this.rows.set(r); this.loading.set(false); },
      error: (e) => { this.rows.set([]); this.loading.set(false); this.error.set(apiError(e, this.i18n.translate('TASKS.DROP_LOCATIONS_LOAD_ERROR'))); },
    });
  }
}
