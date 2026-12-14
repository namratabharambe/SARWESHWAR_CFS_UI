import { typeName } from 'app/features/tasks/task-models';
import { ChangeDetectionStrategy, Component, HostListener, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, debounceTime, distinctUntilChanged, switchMap } from 'rxjs';
import { ContainerSearch, Found } from '../../container-search';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { EquipmentStore } from 'app/features/yard-map/components/equipment-master/equipment.store';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { TaskBoardComponent } from '../board/board.component';
import { PageHeaderComponent, TaskActionsComponent } from '../../dialogs/task-header';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { AssignDialogComponent, CancelDialogComponent } from '../../dialogs/task-dialogs';
import { TaskHistoryComponent } from '../../dialogs/task-history';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';
import { PRIORITIES, STATUSES, Task, TaskRef, TaskStore, TYPES, apiError, taskLines } from '../../task-store';
import { TaskApi, TaskQuery, statusOut } from '../../task-api';
import { TaskPrefs } from '../../task-prefs';

interface Filters {
  type: string;
  priority: string;
  status: string;
  operator: string;
  source: string;
  equipment: string;
  container: string;
  location: string;
  from: string; // yyyy-mm-dd
  to: string;
  sla: string;
  q: string; // live toolbar search
}
const EMPTY: Filters = { type: 'All', priority: 'All', status: 'All', operator: 'All', source: 'All', equipment: 'All', container: '', location: 'All', from: '', to: '', sla: 'All', q: '' };
const BLOCKS = ['A', 'B', 'C', 'E'];

const PRIORITY_CLS: Record<string, string> = { High: 'bg-red-400 text-white', Medium: 'bg-amber-400 text-white', Low: 'bg-sky-400 text-white' };
const STATUS_CLS: Record<string, string> = {
  'In Progress': 'bg-sky-400 text-white', 'Arrived at Pickup': 'bg-indigo-400 text-white', 'Pickup Done': 'bg-teal-500 text-white', Assigned: 'bg-emerald-500 text-white', Waiting: 'bg-orange-400 text-white', 'On Hold': 'bg-yellow-300 text-slate-800',
  Completed: 'bg-slate-400 text-white', Failed: 'bg-red-400 text-white', Unassigned: 'bg-slate-200 text-slate-700', Cancelled: 'bg-slate-300 text-slate-600',
};
/** Plain coloured text (no badge) for Priority and Status, like the Cascading column. */
const PRIORITY_TXT: Record<string, string> = { High: 'text-red-600', Medium: 'text-amber-600', Low: 'text-sky-600' };
const STATUS_TXT: Record<string, string> = {
  'In Progress': 'text-sky-600', 'Arrived at Pickup': 'text-indigo-600', 'Pickup Done': 'text-teal-600', Assigned: 'text-emerald-600', Waiting: 'text-orange-500', 'On Hold': 'text-yellow-600',
  Completed: 'text-slate-500', Failed: 'text-red-600', Unassigned: 'text-slate-600 dark:text-slate-300', Cancelled: 'text-slate-400',
};
const SLA_CLS: Record<string, string> = { 'On Track': 'bg-emerald-200 text-emerald-800', 'In Time': 'bg-emerald-200 text-emerald-800', Overdue: 'bg-red-400 text-white' };

const fmt = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');

@Component({
  selector: 'app-task-list',
  standalone: true,
  imports: [FormsModule, RouterLink, TaskHistoryComponent, AssignDialogComponent, CancelDialogComponent, DropdownComponent, DateRangePickerComponent, PageHeaderComponent, TaskActionsComponent, TaskBoardComponent, PaginationComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host {
        display: block;
      }
      .lbl {
        display: block;
        margin-bottom: 4px;
        font-size: 12px;
        font-weight: 600;
        color: #334155;
      }
      .ctl {
        width: 100%;
        height: 36px;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        background-color: #fff;
        padding: 0 10px;
        font-size: 13px;
        color: #0f172a;
      }
      :host-context(.dark) .ctl,
      :host-context(.dark) .lbl {
        background-color: #111a2e;
        border-color: #334155;
        color: #e2e8f0;
      }
      .btn {
        height: 36px;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        background: #fff;
        padding: 0 14px;
        font-size: 13px;
        font-weight: 600;
        color: #0f172a;
        cursor: pointer;
      }
      :host-context(.dark) .btn {
        background: #111a2e;
        border-color: #334155;
        color: #e2e8f0;
      }
      .chip {
        display: inline-block;
        border-radius: 999px;
        padding: 1px 10px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
      }
      .menu {
        position: absolute;
        right: 0;
        top: 40px;
        z-index: 30;
        min-width: 190px;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        background: #fff;
        padding: 4px;
        box-shadow: 0 10px 25px rgba(0, 0, 0, 0.12);
      }
      .menu.row-menu {
        position: fixed;
        right: auto;
        z-index: 50;
      }
      :host-context(.dark) .menu {
        background: #111a2e;
        border-color: #1e293b;
      }
      .menu button {
        display: block;
        width: 100%;
        border-radius: 6px;
        padding: 7px 10px;
        text-align: left;
        font-size: 13px;
        cursor: pointer;
      }
      .menu button:hover:not(:disabled) {
        background: #f1f5f9;
      }
      :host-context(.dark) .menu button:hover:not(:disabled) {
        background: #1e293b;
      }
      .menu button:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      th {
        white-space: nowrap;
      }
      table th,
      table td {
        border: 1px solid #e2e8f0;
      }
      :host-context(.dark) table th,
      :host-context(.dark) table td {
        border-color: #334155;
      }
    `,
  ],
  template: `
    <div class="flex flex-col gap-3" [class.task-page]="!embedded()" (click)="menu.set('')">

      <!-- Header -->
      @if (embedded()) {
        @if (showTitle()) {
        <header class="flex min-h-11 items-center justify-between gap-2">
          <h2 class="text-xl font-extrabold tracking-tight text-[#0f2851] dark:text-white">{{ 'TASKS.TASK_LIST' | translate }}</h2>
        </header>
        }
      } @else {
        <app-page-header [title]="'TASKS.TASK_LIST_GRID_TITLE' | translate">
          <app-task-actions />
        </app-page-header>
      }

      <section class="t-card overflow-visible rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111a2e]">
        <!-- Toolbar: search left; Filters / Clear / Export right (same as Gate Events) -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div class="relative flex min-w-[260px] max-w-lg flex-1 items-center">
            <span class="material-icons-outlined pointer-events-none absolute left-3 text-base text-slate-400">search</span>
            <input type="text" [ngModel]="applied().q" (ngModelChange)="onSearch($event)" [placeholder]="'TASKS.SEARCH_LIST_PLACEHOLDER' | translate"
              class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
            @if (applied().q) {<button type="button" class="absolute right-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-600" (click)="onSearch('')" [attr.aria-label]="'TASKS.CLEAR_SEARCH' | translate">✕</button>}
          </div>

          <div class="flex flex-wrap items-center gap-2.5" (click)="$event.stopPropagation()">
            <button type="button" (click)="filtersOpen.set(!showFilters())" [attr.aria-expanded]="showFilters()"
              class="flex h-9 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-all"
              [class]="showFilters() || activeFilterCount() > 0 ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" /></svg>
              <span>{{ 'COMMON.FILTERS' | translate }}</span>
              @if (activeFilterCount() > 0) {<span class="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{{ activeFilterCount() }}</span>}
              <svg class="h-3 w-3 transition-transform" [class.rotate-180]="showFilters()" viewBox="0 0 20 20" fill="currentColor"><path d="M5 7l5 6 5-6z" /></svg>
            </button>
            @if (activeFilterCount() > 0 || applied().q) {
              <button type="button" (click)="reset()" [title]="'FILTER.CLEAR_ALL' | translate" [attr.aria-label]="'FILTER.CLEAR_ALL' | translate"
                class="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                <span>{{ 'COMMON.CLEAR' | translate }}</span>
              </button>
            }
            <div class="relative">
              <button type="button" (click)="toggleMenu('export')" aria-haspopup="menu" [attr.aria-expanded]="menu() === 'export'"
                class="flex h-9 cursor-pointer items-center gap-2 rounded-xl bg-brand-accent px-4 text-xs font-bold text-brand-navy shadow-xs transition-all hover:bg-brand-accent-dark active:scale-95">
                <span class="material-icons-outlined text-base">file_download</span><span>{{ 'COMMON.EXPORT' | translate }}</span>
                <svg class="h-3 w-3 transition-transform" [class.rotate-180]="menu() === 'export'" viewBox="0 0 20 20" fill="currentColor"><path d="M5 7l5 6 5-6z" /></svg>
              </button>
              @if (menu() === 'export') {
                <div role="menu" class="absolute right-0 z-50 mt-1.5 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]">
                  <button type="button" role="menuitem" (click)="exportTasks('CSV')" class="block w-full cursor-pointer px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">{{ 'COMMON.EXPORT_CSV' | translate }}</button>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Collapsible filter panel (existing task filter fields) -->
        @if (showFilters()) {
          <div class="border-b border-slate-100 bg-slate-50/60 px-4 py-4 dark:border-slate-800 dark:bg-[#0f172a]">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              @for (f of selects(); track f.key) {
                <div>
                  <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ f.label }}</label>
                  <app-dropdown [options]="f.options" [value]="draft[f.key]" (valueChange)="setDraft(f.key, $event)" [fullWidth]="true" size="sm" />
                </div>
              }
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'TABLE.CONTAINER_NO' | translate }}</label>
                <div class="relative">
                  <input type="text" [placeholder]="'TASKS.SEARCH_CONTAINER' | translate" autocomplete="off" [ngModel]="draft.container"
                    (ngModelChange)="onContainerType($event)" (focus)="cOpen.set(true)" (blur)="closeSuggestions()" (keydown.enter)="cOpen.set(false); search()"
                    class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
                  @if (cOpen() && draft.container.trim() && cHits().length) {
                    <ul class="absolute left-0 right-0 top-10 z-40 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]" role="listbox">
                      @for (h of cHits(); track h.no) {
                        <li role="option" tabindex="0" class="flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800" (mousedown)="pickContainer(h.no)">
                          <span><b>{{ h.no }}</b><span class="ml-1.5 text-slate-500">{{ h.sizeType }}</span></span>
                          <span class="rounded-full px-1.5 text-[10px] font-bold" [class]="h.gate ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'">{{ h.gate?.status || ('TASKS.YARD' | translate) }}</span>
                        </li>
                      }
                    </ul>
                  }
                </div>
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'TASKS.DUE_TIME' | translate }}</label>
                <app-date-range-picker [from]="draft.from" [to]="draft.to" (fromChange)="setDraft('from', $event)" (toChange)="setDraft('to', $event)" />
              </div>
            </div>
            <div class="mt-4 flex justify-end gap-2">
              <button type="button" (click)="reset()" class="h-9 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50">{{ 'COMMON.RESET' | translate }}</button>
              <button type="button" (click)="search()" class="h-9 cursor-pointer rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark">{{ 'COMMON.APPLY' | translate }}</button>
            </div>
          </div>
        }

        @if (view() === 'list') {
        <div class="overflow-x-auto">
          <table class="w-full text-left text-[13px] text-slate-800 dark:text-slate-200">
            <thead class="bg-slate-100 text-[13px] font-bold text-[#0f2851] dark:bg-slate-800/60 dark:text-slate-100">
              <tr>
                <th class="px-3 py-3">{{ 'TASKS.TASK_ID' | translate }}</th><th class="px-2 py-3">{{ 'TASKS.CASCADING' | translate }}</th>@if (shows('type')) {<th class="px-2 py-3">{{ 'TABLE.TYPE' | translate }}</th>}@if (shows('priority')) {<th class="px-2 py-3">{{ 'TABLE.PRIORITY' | translate }}</th>}@if (shows('status')) {<th class="px-2 py-3">{{ 'TABLE.STATUS' | translate }}</th>}
                @if (shows('container')) {<th class="px-2 py-3">{{ 'TABLE.CONTAINER_NO' | translate }}</th>}@if (shows('source')) {<th class="px-2 py-3">{{ 'TASKS.SOURCE' | translate }}</th>}@if (shows('dest')) {<th class="px-2 py-3">{{ 'TASKS.DESTINATION' | translate }}</th>}@if (shows('equipment')) {<th class="px-2 py-3">{{ 'TABLE.EQUIPMENT' | translate }}</th>}
                @if (shows('operator')) {<th class="px-2 py-3">{{ 'TABLE.OPERATOR' | translate }}</th>}@if (shows('due')) {<th class="px-2 py-3">{{ 'TASKS.DUE_TIME' | translate }}</th>}@if (shows('sla')) {<th class="px-2 py-3">{{ 'TABLE.SLA' | translate }}</th>}@if (shows('created')) {<th class="px-2 py-3">{{ 'COMMON.CREATED' | translate }}</th>}@if (shows('updated')) {<th class="px-2 py-3">{{ 'COMMON.UPDATED' | translate }}</th>}@if (shows('actions')) {<th class="px-2 py-3 text-center">{{ 'COMMON.ACTIONS' | translate }}</th>}
              </tr>
            </thead>
            <tbody>
              @for (l of lines(); track l.t.id) {
                @let t = l.t;
                @let sub = l.role === 'Sub';
                <!-- One task = one block: a cascading task's rows share one colour, light up together and open the Main task -->
                <tr class="cursor-pointer" [class]="hoverGroup() === l.gi ? 'bg-sky-50 dark:bg-sky-950/40' : l.gi % 2 ? 'bg-slate-50 dark:bg-slate-800/30' : 'bg-white dark:bg-transparent'"
                  (mouseenter)="hoverGroup.set(l.gi)" (mouseleave)="hoverGroup.set(-1)" (click)="viewTask(l.head)">
                  @if (l.span) {<td class="px-3 py-2.5" [attr.rowspan]="l.span"><a [routerLink]="['/tasks', t.id]" (click)="$event.stopPropagation()" class="font-medium text-blue-700 hover:underline dark:text-sky-400">{{ t.id }}</a></td>}
                  <td class="px-2 py-2.5 font-semibold" [title]="sub ? t.id : ''" [class]="sub ? 'text-amber-600' : l.role ? 'text-violet-600' : 'text-slate-400'">{{ l.role || '—' }}</td>
                  @if (shows('type') && l.span) {<td class="px-2 py-2.5" [attr.rowspan]="l.span">{{ typeName(t.type) }}</td>}
                  @if (shows('priority') && l.span) {<td class="px-2 py-2.5 font-semibold" [attr.rowspan]="l.span" [class]="pTxt[t.priority]">{{ priorityKey(t.priority) | translate }}</td>}
                  @if (shows('status')) {<td class="px-2 py-2.5 font-semibold" [class]="stTxt[t.status]">{{ statusKey(t.status) | translate }}</td>}
                  @if (shows('container')) {<td class="px-2 py-2.5">{{ t.container }}</td>}
                  @if (shows('source')) {<td class="px-2 py-2.5">{{ slot(t.source, t.containerSize) }}</td>}
                  @if (shows('dest')) {<td class="px-2 py-2.5">{{ slot(t.dest, t.containerSize) }}</td>}
                  @if (shows('equipment')) {<td class="px-2 py-2.5">{{ t.equipment }}</td>}
                  @if (shows('operator') && l.span) {<td class="px-2 py-2.5" [attr.rowspan]="l.span">{{ l.op }}</td>}
                  @if (shows('due')) {<td class="px-2 py-2.5 whitespace-nowrap">{{ fmt(t.due) }}</td>}
                  @if (shows('sla')) {<td class="px-2 py-2.5"><span class="chip" [class]="slaCls[t.sla]">{{ slaKey(t.sla) | translate }}</span></td>}
                  @if (shows('created')) {<td class="px-2 py-2.5 whitespace-nowrap">{{ fmt(t.created) }}</td>}
                  @if (shows('updated')) {<td class="px-2 py-2.5 whitespace-nowrap">{{ fmt(t.updated ?? t.created) }}</td>}
                  @if (shows('actions')) {
                  <td class="relative px-2 py-2.5 text-center" (click)="$event.stopPropagation()">
                    <button class="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700" (click)="toggleRowMenu('row-' + t.id, $event)" [attr.aria-label]="'COMMON.ROW_ACTIONS' | translate"><span class="material-icons text-lg">more_vert</span></button>
                    @if (menu() === 'row-' + t.id) {
                      <div class="menu row-menu" [style.top.px]="rowPos().top" [style.left.px]="rowPos().left">
                        <button (click)="viewTask(t)">{{ 'COMMON.VIEW_DETAILS' | translate }}</button>
                        <button (click)="openHistory(t)">{{ 'TASKS.VIEW_HISTORY' | translate }}</button>
                        <button (click)="openAssign(l.ids)">{{ (l.op === 'Unassigned' ? (l.ids.length > 1 ? 'TASKS.ASSIGN_WHOLE_CASCADE' : 'TASKS.ASSIGN') : (l.ids.length > 1 ? 'TASKS.REASSIGN_WHOLE_CASCADE' : 'TASKS.REASSIGN')) | translate }}</button>
                        <button [disabled]="t.status === 'Completed'" (click)="cancelTasks([t.id])">{{ 'TASKS.CANCEL_TASK' | translate }}</button>
                      </div>
                    }
                  </td>
                  }
                </tr>
              } @empty {
                <tr><td colspan="20" class="py-12 text-center text-slate-500">{{ 'TASKS.NO_TASKS_MATCH' | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        <!-- Same pager as Gate Events: GET /tasks?page=N&pageSize=10 first; a new Rows per page asks again from page 1 -->
        <app-pagination [totalItems]="total()" [currentPage]="page()" [pageSize]="pageSize()" [pageSizeOptions]="sizes"
          [itemLabel]="'TASKS.ITEMS_LABEL' | translate" (pageChange)="go($event)" (pageSizeChange)="setSize($event)" />
        } @else {
          <div class="p-4"><app-task-board [tasks]="filtered()" /></div>
        }
      </section>

      @if (historyOf()) {
        <app-task-history [container]="historyOf()" (closed)="historyOf.set('')" />
      }

      <!-- Screen 11 dialogs -->
      @if (assignIds().length) {
        <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="assignIds.set([])">
          <div (click)="$event.stopPropagation()" class="w-full max-w-md">
            <app-assign-dialog [count]="assignIds().length > 1 ? assignIds().length : 0" [initial]="assignIds().length === 1 ? opOf(assignIds()[0]) : ''" (confirmed)="confirmAssign($event)" (closed)="assignIds.set([])" />
          </div>
        </div>
      }
      @if (cancelIds().length) {
        <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" (click)="cancelIds.set([])">
          <div (click)="$event.stopPropagation()" class="w-full max-w-md">
            <app-cancel-dialog [count]="cancelIds().length" (confirmed)="confirmCancel()" (closed)="cancelIds.set([])" />
          </div>
        </div>
      }
    </div>
  `,
})
export class TaskListComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly i18n = inject(LocalizationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly containers = inject(ContainerSearch);

  readonly types = TYPES;
  readonly priorities = PRIORITIES;
  readonly statuses = STATUSES;
  private readonly ref = inject(TaskRef);
  readonly operators = this.ref.operators;
  readonly blocks = BLOCKS;
  readonly sizes = [10, 15, 50, 100];
  private readonly prefs = inject(TaskPrefs);
  shows = (k: string) => this.prefs.shows('columns', k);
  /** Dropdown filter fields (existing task filters), rendered in the Gate-Events-style panel. */
  private readonly registered = inject(EquipmentStore);
  private readonly equipmentIds = computed(() => [...new Set([...this.registered.registered().map((m) => m.id), ...this.rows().map((t) => t.equipment)].filter(Boolean))].sort());
  readonly selects = computed<{ key: keyof Filters; label: string; options: { value: string; label: string }[] }[]>(() => [
    { key: 'type', label: this.i18n.translate('TASKS.TASK_TYPE'), options: this.opts(TYPES) },
    { key: 'priority', label: this.i18n.translate('COMMON.PRIORITY'), options: this.opts(PRIORITIES, (v) => this.i18n.translate(this.priorityKey(v))) },
    { key: 'status', label: this.i18n.translate('COMMON.STATUS'), options: this.opts(STATUSES.filter((s) => s !== 'Waiting' && s !== 'On Hold'), (v) => this.i18n.translate(this.statusKey(v))) },
    { key: 'operator', label: this.i18n.translate('TASKS.ASSIGNED_OPERATOR'), options: this.opts(['Unassigned', ...this.ref.operators()], (v) => v === 'Unassigned' ? this.i18n.translate('TASKS.UNASSIGNED') : v) },
    { key: 'source', label: this.i18n.translate('TASKS.SOURCE'), options: [{ value: 'All', label: this.i18n.translate('COMMON.ALL') }, ...BLOCKS.map((b) => ({ value: b, label: `${this.i18n.translate('YARD.BLOCK')} ${b}` }))] },
    { key: 'equipment', label: this.i18n.translate('TABLE.EQUIPMENT'), options: this.opts(this.equipmentIds()) },
    { key: 'location', label: this.i18n.translate('TABLE.LOCATION'), options: [{ value: 'All', label: this.i18n.translate('COMMON.ALL') }, ...BLOCKS.map((b) => ({ value: b, label: `${this.i18n.translate('YARD.BLOCK')} ${b}` }))] },
    { key: 'sla', label: this.i18n.translate('TABLE.SLA'), options: this.opts(['On Time', 'At Risk', 'Overdue'], (v) => this.i18n.translate(this.slaKey(v))) },
  ]);
  readonly pCls = PRIORITY_CLS;
  readonly stCls = STATUS_CLS;
  readonly pTxt = PRIORITY_TXT;
  readonly stTxt = STATUS_TXT;
  readonly slaCls = SLA_CLS;
  readonly fmt = fmt;

  readonly embedded = input(false);
  /** Embedded: its own "Task List" heading; off when the page header already says it (Workbench with visuals hidden). */
  readonly showTitle = input(true);
  readonly view = signal<'list' | 'board'>(this.route.snapshot.data['view'] ?? 'list');
  readonly filtersOpen = signal(false);
  readonly showFilters = computed(() => this.filtersOpen()); // never auto-expands; only the Filters button opens it
  draft: Filters = { ...EMPTY };
  readonly applied = signal<Filters>({ ...EMPTY });
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly selected = signal<Set<string>>(new Set());
  readonly menu = signal('');
  readonly assignIds = signal<string[]>([]);
  readonly cancelIds = signal<string[]>([]);
  /** Container whose task history drawer is open ('' = closed). */
  readonly historyOf = signal('');
  openHistory(t: Task): void {
    this.menu.set('');
    this.historyOf.set(t.container);
  }

  readonly filtered = computed(() => {
    const f = this.applied();
    const c = f.container.trim().toLowerCase();
    const q = f.q.trim().toLowerCase();
    const from = f.from ? new Date(f.from).getTime() : 0;
    const to = f.to ? new Date(f.to).getTime() + 86_400_000 : Infinity;
    return this.store.latest().filter(
      (t) =>
        (f.type === 'All' || t.type === f.type) &&
        (f.priority === 'All' || t.priority === f.priority) &&
        (f.status === 'All' || t.status === f.status) &&
        (f.operator === 'All' || t.operator === f.operator) &&
        (f.source === 'All' || t.source.startsWith(f.source)) &&
        (f.equipment === 'All' || t.equipment === f.equipment) &&
        (!c || t.container.toLowerCase().includes(c)) &&
        (!q || t.container.toLowerCase().includes(q) || t.id.toLowerCase().includes(q) || t.operator.toLowerCase().includes(q)) &&
        (f.location === 'All' || t.source.startsWith(f.location) || t.dest.startsWith(f.location)) &&
        t.due >= from && t.due < to &&
        (f.sla === 'All' || (f.sla === 'Overdue' ? t.sla === 'Overdue' : f.sla === 'On Time' ? t.sla !== 'Overdue' : false)),
    );
  });
  /**
   * List view with no filter: the table asks the server for one page (GET /tasks?view=latest&page=N&pageSize=10) instead
   * of loading every task. Any filter, or the board, uses the full list and filters it here.
   */
  readonly serverMode = computed(() => this.view() === 'list' && (Object.keys(EMPTY) as (keyof Filters)[]).every((k) => this.applied()[k] === EMPTY[k]));
  private readonly api = inject(TaskApi);
  private readonly serverRows = signal<Task[]>([]);
  private readonly serverTotal = signal(0);
  private readonly tick = signal(0);
  private pageSub?: Subscription;
  private readonly loadPage = effect(() => {
    if (!this.serverMode()) return;
    const q: TaskQuery = { view: 'latest', sort: '-updatedAt', page: this.page(), pageSize: this.pageSize() };
    this.store.changed();
    this.tick();
    untracked(() => {
      this.pageSub?.unsubscribe();
      this.pageSub = this.api.listPage(q).subscribe({
        next: (r) => (this.serverRows.set(r.items), this.serverTotal.set(r.total || r.items.length)),
        error: (e) => this.say(apiError(e, this.i18n.translate('TASKS.UNABLE_TO_LOAD_TASKS')), 'error'),
      });
    });
  });
  readonly total = computed(() => (this.serverMode() ? this.serverTotal() : this.filtered().length));
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly rows = computed(() => (this.serverMode() ? this.serverRows() : this.filtered().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize())));
  /** Main task with its Sub tasks under it; Task ID, Type, Priority and Operator merged over the group. */
  /**
   * Table lines, each with its task's number on the page (`gi`, for the alternating row colour and the shared hover) and
   * `head`, the task a click opens: the Main task of a cascading task, else the task itself.
   */
  readonly lines = computed(() => {
    let gi = -1;
    let head: Task | undefined;
    // Server-paged list: only the tasks already loaded (reading store.tasks() would load every task, 100 per call).
    return taskLines(this.rows(), this.serverMode() ? this.store.everyTask() : this.store.tasks()).map((l) => {
      if (l.span) { gi++; head = l.t; }
      return { ...l, gi, head: head! };
    });
  });
  /** Task (gi) under the mouse: all its rows are highlighted together. */
  readonly hoverGroup = signal(-1);
  readonly allOnPageSelected = computed(() => this.rows().length > 0 && this.rows().every((t) => this.selected().has(t.id)));
  readonly selectedIds = computed(() => [...this.selected()]);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pageSub?.unsubscribe());
    // Loaded once when opened; no timed re-checks. Live updates (SignalR, when enabled) reload only when the backend
    // sends a task event; otherwise Refresh reloads.
    this.store.watchLive().pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe();
    this.cTyped
      .pipe(debounceTime(250), distinctUntilChanged(), switchMap((q) => this.containers.search(q)), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((hits) => this.cHits.set(hits));
    // Drill-down links from the workbench: ?status=&type=&priority=&sla=&q=
    this.route.queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((q) => {
      const f = { ...EMPTY };
      if (q.get('status') && q.get('status') !== 'All') f.status = q.get('status')!;
      if (q.get('type')) f.type = q.get('type')!;
      if (q.get('priority')) f.priority = q.get('priority')!;
      if (q.get('sla')) f.sla = q.get('sla')!;
      if (q.get('q')) f.q = q.get('q')!;
      this.draft = f;
      this.applied.set({ ...f });
      this.page.set(1);
    });
  }

  @HostListener('document:keydown.escape') onEsc(): void {
    this.menu.set('');
    this.assignIds.set([]);
  }

  private opts(list: string[], labelFn?: (v: string) => string): { value: string; label: string }[] {
    return [{ value: 'All', label: this.i18n.translate('COMMON.ALL') }, ...list.map((v) => ({ value: v, label: labelFn ? labelFn(v) : typeName(v) }))];
  }

  priorityKey(priority: string): string {
    switch (priority) {
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      default: return priority;
    }
  }

  statusKey(status: string): string {
    switch (status) {
      case 'Unassigned': return 'TASKS.STATUS_UNASSIGNED';
      case 'Assigned': return 'TASKS.STATUS_ASSIGNED';
      case 'In Progress': return 'TASKS.STATUS_IN_PROGRESS';
      case 'Arrived at Pickup': return 'TASKS.STATUS_ARRIVED_PICKUP';
      case 'Pickup Done': return 'TASKS.STATUS_PICKUP_DONE';
      case 'Waiting': return 'TASKS.STATUS_WAITING';
      case 'On Hold': return 'TASKS.STATUS_ON_HOLD';
      case 'Completed': return 'TASKS.STATUS_COMPLETED';
      case 'Failed': return 'TASKS.STATUS_FAILED';
      case 'Cancelled': return 'TASKS.STATUS_CANCELLED';
      default: return status;
    }
  }

  slaKey(sla: string): string {
    switch (sla) {
      case 'On Time': return 'TASKS.SLA_ON_TIME';
      case 'On Track': return 'TASKS.ON_TRACK';
      case 'In Time': return 'TASKS.SLA_IN_TIME';
      case 'At Risk': return 'TASKS.SLA_AT_RISK';
      case 'Overdue': return 'TASKS.OVERDUE';
      default: return sla;
    }
  }
  readonly cOpen = signal(false);
  readonly cHits = signal<Found[]>([]);
  private readonly cTyped = new Subject<string>();
  onContainerType(v: string): void {
    this.setDraft('container', v);
    this.cOpen.set(true);
    this.cTyped.next(v);
  }
  pickContainer(no: string): void {
    this.setDraft('container', no);
    this.cOpen.set(false);
  }
  closeSuggestions(): void {
    setTimeout(() => this.cOpen.set(false), 120);
  }
  setDraft(key: keyof Filters, value: string): void {
    this.draft = { ...this.draft, [key]: value };
  }
  onSearch(q: string): void {
    this.applied.update((f) => ({ ...f, q }));
    this.page.set(1);
  }
  /** Number of panel filters applied (search box not counted). */
  readonly activeFilterCount = computed(() => {
    const f = this.applied();
    return (
      (['type', 'priority', 'status', 'operator', 'source', 'equipment', 'location', 'sla'] as const).filter((k) => f[k] !== 'All').length +
      (f.container.trim() ? 1 : 0) +
      (f.from || f.to ? 1 : 0)
    );
  });

  toggleMenu(name: string): void {
    this.menu.set(this.menu() === name ? '' : name);
  }
  readonly rowPos = signal({ top: 0, left: 0 });
  /** Row menu is fixed-positioned so the table's scroll area never clips it; opens upward near the bottom of the screen. */
  toggleRowMenu(name: string, e: Event): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const want = { top: r.bottom + 170 > window.innerHeight ? r.top - 4 - 150 : r.bottom + 4, left: Math.max(8, r.right - 190) };
    // A transformed/filtered ancestor becomes the containing block of `fixed`: make the position relative to it.
    for (let a = (e.currentTarget as HTMLElement).parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.transform !== 'none' || s.filter !== 'none' || s.perspective !== 'none' || /transform|filter|perspective/.test(s.willChange) || /paint|layout/.test(s.contain)) {
        const b = a.getBoundingClientRect();
        want.top -= b.top + a.clientTop;
        want.left -= b.left + a.clientLeft;
        break;
      }
    }
    this.rowPos.set(want);
    this.toggleMenu(name);
  }
  search(): void {
    this.applied.set({ ...this.draft });
    this.page.set(1);
    this.selected.set(new Set());
  }
  reset(): void {
    this.draft = { ...EMPTY };
    this.search();
  }
  go(p: number): void {
    this.page.set(Math.min(Math.max(p, 1), this.pageCount()));
  }
  setSize(n: number): void {
    this.pageSize.set(n);
    this.page.set(1);
  }
  toggle(id: string): void {
    const s = new Set(this.selected());
    s.has(id) ? s.delete(id) : s.add(id);
    this.selected.set(s);
  }
  toggleAll(checked: boolean): void {
    const s = new Set(this.selected());
    this.rows().forEach((t) => (checked ? s.add(t.id) : s.delete(t.id)));
    this.selected.set(s);
  }

  openAssign(ids: string[]): void {
    this.menu.set('');
    this.assignIds.set(ids);
  }
  opOf(id: string): string {
    return (this.rows().find((t) => t.id === id) ?? this.store.everyTask().find((t) => t.id === id))?.operator ?? '';
  }
  confirmAssign(operator: string): void {
    const ids = this.assignIds();
    this.store.assign(ids, operator).subscribe({
      next: () => this.say(this.i18n.translate(ids.length > 1 ? 'TASKS.TASKS_ASSIGNED_TO' : 'TASKS.TASK_ASSIGNED_TO', { count: ids.length, operator })),
      error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.ASSIGN_FAILED')), 'error'),
    });
    this.assignIds.set([]);
    this.selected.set(new Set());
  }
  bulkPriority(p: Task['priority']): void {
    const n = this.selected().size;
    this.store.update(this.selectedIds(), { priority: p }).subscribe({
      next: () => this.say(this.i18n.translate('TASKS.TASKS_PRIORITY_SET', { count: n, priority: this.i18n.translate(this.priorityKey(p)) })),
      error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.PRIORITY_FAILED')), 'error'),
    });
    this.selected.set(new Set());
  }
  cancelTasks(ids: string[]): void {
    this.menu.set('');
    this.cancelIds.set(ids);
  }
  confirmCancel(): void {
    const ids = this.cancelIds();
    this.store.remove(ids).subscribe({
      next: () => this.say(this.i18n.translate('TASKS.TASKS_CANCELLED', { count: ids.length }), 'warning'),
      error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.CANCEL_FAILED')), 'error'),
    });
    this.cancelIds.set([]);
    this.selected.set(new Set());
  }
  viewTask(t: Task): void {
    this.router.navigate(['/tasks', t.id]);
  }

  /** Server-side export (CSV or PDF) of the tasks that match the applied filters (GET /tasks/export?Format=). */
  exportTasks(format: 'CSV' | 'PDF'): void {
    const f = this.applied();
    const q: TaskQuery = {
      view: 'latest',
      type: f.type !== 'All' ? f.type.toUpperCase() : undefined,
      priority: f.priority !== 'All' ? f.priority.toUpperCase() : undefined,
      status: f.status !== 'All' ? statusOut(f.status as Task['status']) : undefined,
      operatorId: f.operator !== 'All' && f.operator !== 'Unassigned' ? this.ref.operatorId(f.operator) : undefined,
      equipmentId: f.equipment !== 'All' ? this.ref.equipmentId(f.equipment) : undefined,
      q: (f.q || f.container).trim() || undefined,
      dueFrom: f.from || undefined,
      dueTo: f.to || undefined,
      sla: f.sla !== 'All' ? f.sla.toUpperCase().replace(' ', '_') : undefined,
      sort: '-updatedAt',
    };
    this.store.exportFile(q, format).subscribe({
      next: (blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = format === 'PDF' ? 'tasks.pdf' : 'tasks.csv';
        a.click();
        URL.revokeObjectURL(a.href);
        this.say(this.i18n.translate('TASKS.EXPORT_DOWNLOADED', { format }), 'info');
      },
      error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.EXPORT_FAILED')), 'error'),
    });
  }
  private say(msg: string, kind: ToastKind = 'success'): void {
    this.notifier.show(msg, kind);
  }
}
