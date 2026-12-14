import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, last } from 'rxjs';
import { AuthService } from 'core/services/auth/auth.service';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { TimeRangePickerComponent, filterWindow } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { InventoryApiService, pick, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { Lifecycle, fmtDateTime, lifecycleOf, locationCode, oneRowPerStay } from 'shared/types/inventory/inventory-view';
import { parseAnyDate } from 'shared/utility/date-filter.util';
import { DWELL_BUCKETS } from 'shared/utility/dwell-tiers';
import { RpExportFormat, RpExportScope, RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI } from 'shared/components/organisms/rp/rp-widgets';
import { downloadCsv, downloadExcel } from 'shared/components/organisms/rp/rp-export';

export type DwellRangeFilter = 'All' | '0-3' | '4-7' | '8-15' | '16-30' | '15+' | '30+';
export type ContainerReportSort =
  | 'default'
  | 'gatein-desc'
  | 'gatein-asc'
  | 'dwell-desc'
  | 'dwell-asc'
  | 'container-asc'
  | 'container-desc'
  | 'location-asc'
  | 'customer-asc';

interface ContainerDraftFilter {
  sort: ContainerReportSort;
  containerNo: string;
  dwellRange: DwellRangeFilter;
  yardLocation: string;
  status: string;
  customer: string;
  date: string;
  rangeFrom: string;
  rangeTo: string;
  /** Time range "HH:mm" ('' = none) on the gate-in time, as on Inventory: From on the first day, To on the last. */
  timeFrom: string;
  timeTo: string;
}

const DEFAULT_FILTER: ContainerDraftFilter = {
  sort: 'default',
  containerNo: '',
  dwellRange: 'All',
  yardLocation: '',
  status: 'All',
  customer: '',
  date: '',
  rangeFrom: '',
  rangeTo: '',
  timeFrom: '',
  timeTo: '',
};

function matchesDwellRange(age: number, range: DwellRangeFilter): boolean {
  switch (range) {
    case '0-3':
      return age >= 0 && age <= 3;
    case '4-7':
      return age >= 4 && age <= 7;
    case '8-15':
      return age >= 8 && age <= 15;
    case '16-30':
      return age >= 16 && age <= 30;
    case '15+':
      return age >= 15;
    case '30+':
      return age > 30;
    default:
      return true;
  }
}

/**
 * Screen 9: Containers & Inventory (Dwell Time & Aging Analysis).
 * Shows the Container Aging Buckets chart and the paginated / filtered
 * Container Inventory table from GET /inventory/containers.
 */
@Component({
  selector: 'app-report-dwell-aging',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    RpPageComponent,
    DatePickerComponent,
    DateRangePickerComponent,
    TimeRangePickerComponent,
    DropdownComponent,
    PaginationComponent,
    ...RP_UI,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .ag-card { container-type: inline-size; display: flex; flex-direction: column; }
      .ag-body { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 18px; }
      .ag-donut { position: relative; width: 168px; height: 168px; flex-shrink: 0; }
      .ag-donut svg { width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
      .ag-donut circle { transition: stroke-width 0.15s ease; cursor: pointer; }
      .ag-track { stroke: var(--rp-line); }
      .ag-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; pointer-events: none; }
      .ag-center b { font-size: 26px; font-weight: 900; line-height: 1.05; color: var(--rp-text); }
      .ag-center span { max-width: 110px; font-size: 11px; font-weight: 600; color: var(--rp-muted); }
      .ag-legend { display: flex; width: 100%; max-width: 340px; flex-direction: column; gap: 4px; }
      .ag-legend li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 38px; grid-template-areas: 'dot lbl num pct' 'bar bar bar bar'; align-items: center; column-gap: 8px; row-gap: 3px; padding: 5px 8px; border-radius: 8px; font-size: 12px; transition: background 0.15s, opacity 0.15s; cursor: default; }
      .ag-legend li:hover { background: var(--rp-soft); }
      .ag-legend li.dim { opacity: 0.45; }
      .ag-legend i { grid-area: dot; width: 10px; height: 10px; border-radius: 3px; }
      .ag-legend .lbl { grid-area: lbl; font-weight: 600; color: var(--rp-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ag-legend b { grid-area: num; font-weight: 800; color: var(--rp-text); }
      .ag-legend .pct { grid-area: pct; text-align: right; font-weight: 700; color: var(--rp-muted); }
      .ag-legend .bar { grid-area: bar; height: 4px; border-radius: 9999px; background: var(--rp-line); overflow: hidden; }
      .ag-legend .bar em { display: block; height: 100%; border-radius: inherit; }
      @container (min-width: 460px) {
        .ag-body { flex-direction: row; justify-content: space-evenly; }
        .ag-legend { max-width: 260px; }
      }
    `,
  ],
  template: `
    <rp-page
      [title]="'REPORTS.TAB_DWELL_AGING_TITLE' | translate"
      [exportable]="false">

      <!-- Two visuals, report-card style: share donut (2/5) + count per dwell bucket (3/5); they stack on smaller screens -->
      <section class="rp-grid" style="--cols: 5">
        <div class="rp-card rp-span-2 ag-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">{{ 'REPORTS.CONTAINER_AGING_BUCKETS' | translate }}</h3>
            <span class="material-icons-outlined text-base" style="color: var(--rp-muted)" [title]="'REPORTS.AGING_BUCKETS_INFO' | translate">info</span>
          </div>
          <!-- Ring on top and legend under it in a narrow card; side by side when the card is wide -->
          <div class="ag-body">
            <div class="ag-donut">
              <svg viewBox="0 0 42 42" role="img" [attr.aria-label]="buckets().total + ' ' + ('REPORTS.CONTAINERS_BY_DWELL_DAYS_LOWER' | translate)">
                <circle cx="21" cy="21" r="15.915" fill="none" class="ag-track" stroke-width="5" />
                @for (a of agingArcs(); track a.label) {
                  @if (a.dash > 0) {
                    <circle cx="21" cy="21" r="15.915" fill="none" pathLength="100" [attr.stroke]="a.color" [attr.stroke-width]="agHover() === a.label ? 6.5 : 5"
                      [attr.stroke-dasharray]="a.dash + ' ' + (100 - a.dash)" [attr.stroke-dashoffset]="a.offset" (mouseenter)="agHover.set(a.label)" (mouseleave)="agHover.set('')" />
                  }
                }
              </svg>
              <div class="ag-center">
                <b>{{ (agHovered()?.count ?? buckets().total).toLocaleString('en-US') }}</b>
                <span>{{ agHovered()?.label ?? ('REPORTS.KPI_TOTAL_CONTAINERS' | translate) }}</span>
              </div>
            </div>
            <ul class="ag-legend">
              @for (a of agingArcs(); track a.label) {
                <li [class.dim]="agHover() && agHover() !== a.label" (mouseenter)="agHover.set(a.label)" (mouseleave)="agHover.set('')">
                  <i [style.background]="a.color"></i>
                  <span class="lbl">{{ a.label }}</span>
                  <b>{{ a.count.toLocaleString('en-US') }}</b>
                  <span class="pct">{{ a.pct }}%</span>
                  <span class="bar"><em [style.width.%]="a.pct" [style.background]="a.color"></em></span>
                </li>
              }
            </ul>
          </div>
        </div>
        <div class="rp-card rp-span-3 flex flex-col">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.CONTAINERS_BY_DWELL_DAYS' | translate }}</h3><span class="text-xs font-semibold" style="color: var(--rp-muted)">{{ 'REPORTS.CONTAINERS_IN_YARD' | translate }}</span></div>
          <div class="flex flex-1 flex-col justify-center">
            <rp-chart [labels]="buckets().labels" [bars]="agingBars()" [showLegend]="false" [label]="'REPORTS.CONTAINERS_BY_DWELL_DAYS' | translate" />
          </div>
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head">
          <h3 class="rp-card-title">{{ 'REPORTS.CONTAINER_INVENTORY' | translate }}</h3>
          @if (!agingReady()) {<span class="rp-demo">{{ 'COMMON.LOADING' | translate }}</span>}
        </div>

        <!-- Toolbar matching Inventory / Gate Operation table: Search on Left, Filters, Clear & Export on Right -->
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div class="relative flex flex-1 min-w-[240px] max-w-md items-center">
            <svg class="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd" />
            </svg>
            <input
              type="text"
              [attr.aria-label]="'REPORTS.SEARCH_INVENTORY_ARIA' | translate"
              class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              [placeholder]="'REPORTS.SEARCH_BY_CONTAINER_PLACEHOLDER' | translate"
              [value]="searchQuery()"
              (input)="onSearchInput($any($event.target).value)" />
            @if (searchQuery()) {
              <button
                type="button"
                [attr.aria-label]="'COMMON.CLEAR_SEARCH' | translate"
                class="absolute right-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                (click)="clearSearch()">✕</button>
            }
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              (click)="toggleFilters()"
              [attr.aria-expanded]="showFilters()"
              class="flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-all cursor-pointer"
              [class.border-brand]="showFilters() || activeFilterCount() > 0"
              [class.bg-brand/10]="showFilters() || activeFilterCount() > 0"
              [class.text-brand]="showFilters() || activeFilterCount() > 0"
              [class.border-slate-200]="!showFilters() && activeFilterCount() === 0"
              [class.text-slate-600]="!showFilters() && activeFilterCount() === 0">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" /></svg>
              <span>{{ 'COMMON.FILTERS' | translate }}</span>
              @if (activeFilterCount() > 0) {
                <span class="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{{ activeFilterCount() }}</span>
              }
              <svg class="h-3 w-3 transition-transform" [class.rotate-180]="showFilters()" viewBox="0 0 20 20" fill="currentColor"><path d="M5 7l5 6 5-6z" /></svg>
            </button>
            @if (activeFilterCount() > 0 || searchQuery()) {
              <button
                type="button"
                (click)="clearFilters()"
                [title]="'COMMON.CLEAR_FILTERS' | translate"
                [attr.aria-label]="'COMMON.CLEAR_FILTERS' | translate"
                class="flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                <span>{{ 'COMMON.CLEAR' | translate }}</span>
              </button>
            }

            <!-- Export Button with Data Option (Current Data / All Data) & Format (CSV / Excel) Dropdown -->
            <div class="relative" data-dwell-export-menu>
              <button
                type="button"
                class="btn-export-main flex h-9 items-center gap-2 rounded-xl bg-brand-accent px-4 text-xs font-bold text-brand-navy shadow-xs transition-all hover:bg-brand-accent-dark active:scale-95 cursor-pointer"
                (click)="toggleExportMenu($event)"
                aria-haspopup="menu"
                [attr.aria-expanded]="showExportMenu()"
                [title]="'REPORTS.EXPORT_CONTAINER_INVENTORY_TITLE' | translate">
                <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd" />
                </svg>
                <span>{{ 'COMMON.EXPORT' | translate }}</span>
                <svg class="h-3 w-3 transition-transform" [class.rotate-180]="showExportMenu()" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M5 7l5 6 5-6z" />
                </svg>
              </button>

              @if (showExportMenu()) {
                <div
                  role="menu"
                  [attr.aria-label]="'REPORTS.EXPORT_OPTIONS' | translate"
                  (click)="$event.stopPropagation()"
                  class="rp-export-menu absolute right-0 z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]">
                  <div class="mb-2">
                    <div class="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {{ 'REPORTS.DATA_OPTION' | translate }}
                    </div>
                    <div class="flex flex-col gap-1" role="radiogroup" [attr.aria-label]="'REPORTS.EXPORT_DATA_OPTION' | translate">
                      @for (opt of exportScopeOptions(); track opt.id) {
                        <button
                          type="button"
                          role="menuitemradio"
                          [attr.aria-checked]="selectedExportScope() === opt.id"
                          (click)="selectedExportScope.set(opt.id)"
                          class="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors cursor-pointer"
                          [class.bg-blue-50]="selectedExportScope() === opt.id"
                          [class.text-brand]="selectedExportScope() === opt.id"
                          [class.dark:bg-blue-950/60]="selectedExportScope() === opt.id"
                          [class.dark:text-blue-300]="selectedExportScope() === opt.id"
                          [class.text-slate-700]="selectedExportScope() !== opt.id"
                          [class.hover:bg-slate-50]="selectedExportScope() !== opt.id"
                          [class.dark:text-slate-200]="selectedExportScope() !== opt.id"
                          [class.dark:hover:bg-slate-800]="selectedExportScope() !== opt.id">
                          <span>{{ opt.label }}</span>
                          @if (selectedExportScope() === opt.id) {
                            <span class="material-icons-outlined text-sm">check</span>
                          }
                        </button>
                      }
                    </div>
                  </div>

                  <div class="my-2 border-t border-slate-100 dark:border-slate-800"></div>

                  <div class="mb-2.5">
                    <div class="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {{ 'REPORTS.FORMAT' | translate }}
                    </div>
                    <div class="grid grid-cols-2 gap-1.5" role="radiogroup" [attr.aria-label]="'REPORTS.EXPORT_FORMAT_ARIA' | translate">
                      @for (fmt of exportFormatOptions; track fmt.id) {
                        <button
                          type="button"
                          role="menuitemradio"
                          [attr.aria-checked]="selectedExportFormat() === fmt.id"
                          (click)="selectedExportFormat.set(fmt.id)"
                          class="flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer"
                          [class.border-brand]="selectedExportFormat() === fmt.id"
                          [class.bg-blue-50]="selectedExportFormat() === fmt.id"
                          [class.text-brand]="selectedExportFormat() === fmt.id"
                          [class.dark:border-blue-500]="selectedExportFormat() === fmt.id"
                          [class.dark:bg-blue-950/60]="selectedExportFormat() === fmt.id"
                          [class.dark:text-blue-300]="selectedExportFormat() === fmt.id"
                          [class.border-slate-200]="selectedExportFormat() !== fmt.id"
                          [class.text-slate-600]="selectedExportFormat() !== fmt.id"
                          [class.hover:bg-slate-50]="selectedExportFormat() !== fmt.id"
                          [class.dark:border-slate-700]="selectedExportFormat() !== fmt.id"
                          [class.dark:text-slate-300]="selectedExportFormat() !== fmt.id"
                          [class.dark:hover:bg-slate-800]="selectedExportFormat() !== fmt.id">
                          <span class="material-icons-outlined text-sm">{{ fmt.icon }}</span>
                          <span>{{ fmt.label }}</span>
                        </button>
                      }
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    (click)="confirmTableExport()"
                    class="btn-confirm-export flex w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-brand-dark cursor-pointer">
                    <span class="material-icons-outlined text-sm">download</span>
                    <span>{{ 'COMMON.EXPORT' | translate }} {{ (selectedExportScope() === 'all' ? 'REPORTS.ALL_DATA' : 'REPORTS.CURRENT_DATA') | translate }} ({{ selectedExportFormat() === 'excel' ? 'Excel' : 'CSV' }})</span>
                  </button>
                </div>
              }
            </div>
          </div>
        </div>

        <!-- Collapsible filter panel matching the table fields + Date and Date range -->
        @if (showFilters()) {
          <div class="mb-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#0f172a]">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.SORT_BY' | translate }}</label>
                <app-dropdown [options]="sortOptions()" [value]="draft().sort" (valueChange)="setDraft('sort', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.CONTAINER_NO' | translate }}</label>
                <input
                  type="text"
                  [placeholder]="'REPORTS.CONTAINER_NO_PLACEHOLDER' | translate"
                  [ngModel]="draft().containerNo"
                  (ngModelChange)="setDraft('containerNo', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.DWELL_DAYS' | translate }}</label>
                <app-dropdown [options]="dwellRangeOptions()" [value]="draft().dwellRange" (valueChange)="setDraft('dwellRange', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.YARD_LOCATION' | translate }}</label>
                <input
                  type="text"
                  [placeholder]="'REPORTS.YARD_LOC_PLACEHOLDER' | translate"
                  [ngModel]="draft().yardLocation"
                  (ngModelChange)="setDraft('yardLocation', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'COMMON.STATUS' | translate }}</label>
                <app-dropdown [options]="statusOptions()" [value]="draft().status" (valueChange)="setDraft('status', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'COMMON.CUSTOMER' | translate }}</label>
                <input
                  type="text"
                  [placeholder]="'REPORTS.CUSTOMER_PLACEHOLDER' | translate"
                  [ngModel]="draft().customer"
                  (ngModelChange)="setDraft('customer', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'COMMON.DATE' | translate }}</label>
                <app-date-picker [value]="draft().date" (valueChange)="setDraft('date', $event)" [placeholder]="'COMMON.SELECT_DATE' | translate" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.DATE_RANGE' | translate }}</label>
                <app-date-range-picker
                  [from]="draft().rangeFrom"
                  [to]="draft().rangeTo"
                  (fromChange)="setDraft('rangeFrom', $event)"
                  (toChange)="setDraft('rangeTo', $event)" />
              </div>
              <div>
                <!-- Time range on the gate-in time, as on Inventory -->
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{{ 'REPORTS.TIME_RANGE_LABEL' | translate }}</label>
                <app-time-range-picker data-dwell-time-range [from]="draft().timeFrom" [to]="draft().timeTo"
                  (fromChange)="setDraft('timeFrom', $event)" (toChange)="setDraft('timeTo', $event)" />
              </div>
            </div>
            <div class="mt-4 flex justify-end gap-2">
              <button
                type="button"
                (click)="clearFilters()"
                class="h-9 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{{ 'COMMON.RESET' | translate }}</button>
              <button
                type="button"
                (click)="applyDraft()"
                class="h-9 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark cursor-pointer">{{ 'COMMON.APPLY' | translate }}</button>
            </div>
          </div>
        }

        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead>
              <tr>
                <th>{{ 'REPORTS.CONTAINER_NO' | translate }}</th>
                <th>{{ 'REPORTS.GATE_IN' | translate }}</th>
                <th>{{ 'REPORTS.DWELL_DAYS' | translate }}</th>
                <th>{{ 'REPORTS.YARD_LOCATION' | translate }}</th>
                <th>{{ 'COMMON.STATUS' | translate }}</th>
                <th>{{ 'COMMON.CUSTOMER' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              @for (c of top(); track c.id) {
                <tr>
                  <td><a [routerLink]="['/inventory/container', c.containerNo]">{{ c.containerNo }}</a></td>
                  <td class="whitespace-nowrap">{{ gateIn(c) }}</td>
                  <td class="font-mono font-bold" [style.color]="c.daysInYard > 7 ? '#d93025' : null">{{ c.daysInYard }}</td>
                  <td class="font-mono font-bold">{{ locationCode(c) }}</td>
                  <td>
                    <span class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold" [class]="lifecycleClass(lifecycleOf(c))">{{ lifecycleOf(c) }}</span>
                  </td>
                  <td>{{ customerCha(c) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="ctr">{{ 'INVENTORY.NO_CONTAINERS_FOUND' | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination
          [totalItems]="totalItems()"
          [currentPage]="currentPage()"
          [pageSize]="pageSize()"
          [pageSizeOptions]="[10, 25, 50]"
          [itemLabel]="'INVENTORY.CONTAINERS_LOWER' | translate"
          (pageChange)="setPage($event)"
          (pageSizeChange)="setPageSize($event)" />
      </section>
    </rp-page>
  `,
})
export class DwellAgingComponent implements OnInit, OnDestroy {
  private readonly api = inject(InventoryApiService, { optional: true });
  private readonly auth = inject(AuthService, { optional: true });
  private readonly i18n = inject(LocalizationService);
  private siteEffectInitialized = false;
  private summarySub?: Subscription;
  private containersSub?: Subscription;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private allFilteredRows: ContainerInventoryItem[] = [];

  public readonly lifecycleOf = lifecycleOf;
  public readonly locationCode = locationCode;
  public readonly gateIn = (c: ContainerInventoryItem): string => fmtDateTime(c.arrivalDate || c.lastUpdated);
  public readonly customerCha = (c: ContainerInventoryItem): string => [c.customerName, c.cha].filter((v) => !!v).join(' / ') || '—';

  public lifecycleClass(s: Lifecycle): string {
    const tone: Record<Lifecycle, string> = {
      'Gate In': 'border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
      'In Yard': 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
      Overstay: 'border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300',
      'Location Updated': 'border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
      'Gate Out': 'border border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/60 dark:text-purple-300',
    };
    return tone[s];
  }

  public readonly summaryCounts = signal<number[] | null>(null);
  public readonly summaryTotal = signal<number | null>(null);

  public readonly top = signal<ContainerInventoryItem[]>([]);
  public readonly agingReady = signal<boolean>(false);
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly totalItems = signal<number>(0);

  // Export dropdown state inside Container Inventory toolbar
  public readonly showExportMenu = signal<boolean>(false);
  public readonly selectedExportScope = signal<RpExportScope>('current');
  public readonly selectedExportFormat = signal<RpExportFormat>('csv');
  public readonly exportScopeOptions = computed<readonly { id: RpExportScope; label: string }[]>(() => [
    { id: 'current', label: this.i18n.translate('REPORTS.CURRENT_DATA') },
    { id: 'all', label: this.i18n.translate('REPORTS.ALL_DATA') },
  ]);
  public readonly exportFormatOptions: readonly { id: RpExportFormat; label: string; icon: string }[] = [
    { id: 'csv', label: 'CSV', icon: 'description' },
    { id: 'excel', label: 'Excel', icon: 'table_view' },
  ];

  // Inventory-style search + collapsible table filters matching the columns + Date / Date range
  public readonly searchQuery = signal<string>('');
  public readonly appliedFilter = signal<ContainerDraftFilter>({ ...DEFAULT_FILTER });
  public readonly draft = signal<ContainerDraftFilter>({ ...DEFAULT_FILTER });
  public readonly showFilters = signal<boolean>(false);

  public readonly sortOptions = computed<{ label: string; value: ContainerReportSort }[]>(() => [
    { label: this.i18n.translate('COMMON.DEFAULT'), value: 'default' },
    { label: this.i18n.translate('REPORTS.GATE_IN_NEWEST'), value: 'gatein-desc' },
    { label: this.i18n.translate('REPORTS.GATE_IN_OLDEST'), value: 'gatein-asc' },
    { label: this.i18n.translate('REPORTS.DWELL_HIGH_LOW'), value: 'dwell-desc' },
    { label: this.i18n.translate('REPORTS.DWELL_LOW_HIGH'), value: 'dwell-asc' },
    { label: this.i18n.translate('REPORTS.SORT_CONTAINER_AZ'), value: 'container-asc' },
    { label: this.i18n.translate('REPORTS.SORT_CONTAINER_ZA'), value: 'container-desc' },
    { label: this.i18n.translate('REPORTS.YARD_LOCATION'), value: 'location-asc' },
    { label: this.i18n.translate('COMMON.CUSTOMER'), value: 'customer-asc' },
  ]);

  public readonly dwellRangeOptions = computed<{ label: string; value: DwellRangeFilter }[]>(() => [
    { label: this.i18n.translate('COMMON.ALL'), value: 'All' },
    { label: `0–3 ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '0-3' },
    { label: `4–7 ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '4-7' },
    { label: `8–15 ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '8-15' },
    { label: `16–30 ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '16-30' },
    { label: `15+ ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '15+' },
    { label: `> 30 ${this.i18n.translate('REPORTS.DAYS_WORD')}`, value: '30+' },
  ]);

  public readonly statusOptions = computed(() => ['All', 'Gate In', 'In Yard', 'Overstay', 'Location Updated', 'Gate Out'].map((v) => ({ label: v === 'All' ? this.i18n.translate('COMMON.ALL') : v, value: v })));

  public readonly activeFilterCount = computed<number>(() => {
    const f = this.appliedFilter();
    let count = 0;
    if (f.sort !== 'default') count++;
    if (f.containerNo.trim()) count++;
    if (f.dwellRange !== 'All') count++;
    if (f.yardLocation.trim()) count++;
    if (f.status && f.status !== 'All') count++;
    if (f.customer.trim()) count++;
    if (f.date.trim()) count++;
    if (f.rangeFrom.trim() || f.rangeTo.trim()) count++;
    if (f.timeFrom || f.timeTo) count++;
    return count;
  });

  /** True when any filter/sort other than API `search` requires client-side evaluation across all /inventory/containers pages. */
  public readonly hasClientFilters = computed<boolean>(() => {
    const f = this.appliedFilter();
    const bothSearchAndContainer = !!this.searchQuery().trim() && !!f.containerNo.trim();
    return (
      f.sort !== 'default' ||
      f.dwellRange !== 'All' ||
      !!f.yardLocation.trim() ||
      (!!f.status && f.status !== 'All') ||
      !!f.customer.trim() ||
      !!f.date.trim() ||
      !!f.rangeFrom.trim() ||
      !!f.rangeTo.trim() ||
      !!f.timeFrom ||
      !!f.timeTo ||
      bothSearchAndContainer
    );
  });

  constructor() {
    if (this.auth) {
      effect(() => {
        this.auth?.selectedSiteId();
        this.auth?.selectedClientId();
        if (!this.siteEffectInitialized) {
          this.siteEffectInitialized = true;
          return;
        }
        this.currentPage.set(1);
        untracked(() => this.loadData());
      });
    }
  }

  public ngOnInit(): void {
    this.loadData();
  }

  public ngOnDestroy(): void {
    this.summarySub?.unsubscribe();
    this.containersSub?.unsubscribe();
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  }

  private filterAndSortRows(rows: ContainerInventoryItem[]): ContainerInventoryItem[] {
    const f = this.appliedFilter();
    const q = this.searchQuery().trim().toLowerCase();
    const cNo = f.containerNo.replace(/\s+/g, '').toLowerCase();
    const loc = f.yardLocation.trim().toLowerCase();
    const st = f.status && f.status !== 'All' ? f.status : '';
    const cust = f.customer.trim().toLowerCase();
    // Date / Date range / Time range as one window on the gate-in time (as Inventory filters).
    const { start: rangeStart, end: rangeEnd } = filterWindow(f);

    let out = rows.filter((c) => {
      if (
        q &&
        !c.containerNo.toLowerCase().includes(q) &&
        !this.gateIn(c).toLowerCase().includes(q) &&
        !this.customerCha(c).toLowerCase().includes(q) &&
        !locationCode(c).toLowerCase().includes(q)
      ) {
        return false;
      }
      if (cNo && !c.containerNo.replace(/\s+/g, '').toLowerCase().includes(cNo)) return false;
      if (!matchesDwellRange(c.daysInYard, f.dwellRange)) return false;
      if (loc && !locationCode(c).toLowerCase().includes(loc)) return false;
      if (st && lifecycleOf(c) !== st) return false;
      if (cust && !this.customerCha(c).toLowerCase().includes(cust)) return false;
      if (rangeStart !== undefined || rangeEnd !== undefined) {
        const t = parseAnyDate(c.arrivalDate || c.lastUpdated)?.getTime() ?? 0;
        if ((rangeStart !== undefined && t < rangeStart) || (rangeEnd !== undefined && t > rangeEnd)) return false;
      }
      return true;
    });

    const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    const gateInMs = (c: ContainerInventoryItem) => parseAnyDate(c.arrivalDate || c.lastUpdated)?.getTime() ?? 0;
    switch (f.sort) {
      case 'gatein-desc':
        out = [...out].sort((a, b) => gateInMs(b) - gateInMs(a) || text(a.containerNo, b.containerNo));
        break;
      case 'gatein-asc':
        out = [...out].sort((a, b) => gateInMs(a) - gateInMs(b) || text(a.containerNo, b.containerNo));
        break;
      case 'dwell-desc':
        out = [...out].sort((a, b) => b.daysInYard - a.daysInYard || text(a.containerNo, b.containerNo));
        break;
      case 'dwell-asc':
        out = [...out].sort((a, b) => a.daysInYard - b.daysInYard || text(a.containerNo, b.containerNo));
        break;
      case 'container-asc':
        out = [...out].sort((a, b) => text(a.containerNo, b.containerNo));
        break;
      case 'container-desc':
        out = [...out].sort((a, b) => text(b.containerNo, a.containerNo));
        break;
      case 'location-asc':
        out = [...out].sort((a, b) => text(locationCode(a), locationCode(b)) || text(a.containerNo, b.containerNo));
        break;
      case 'customer-asc':
        out = [...out].sort((a, b) => text(this.customerCha(a), this.customerCha(b)) || text(a.containerNo, b.containerNo));
        break;
      default:
        break;
    }
    return out;
  }

  private applyClientSlice(): void {
    const start = (this.currentPage() - 1) * this.pageSize();
    this.totalItems.set(this.allFilteredRows.length);
    this.top.set(this.allFilteredRows.slice(start, start + this.pageSize()));
  }

  public loadSummary(): void {
    if (!this.api) {
      this.summaryCounts.set(DWELL_BUCKETS.map(() => 0));
      this.summaryTotal.set(0);
      return;
    }

    this.summarySub?.unsubscribe();
    this.summarySub = this.api.dwellSummary().subscribe({
      next: (s) => {
        const raw = pick(s, 'tiers', 'distribution', 'buckets');
        const arr = Array.isArray(raw) ? raw : [];
        const counts = arr.map((x) => (typeof x === 'number' ? x : Number(pick(x, 'count', 'containers', 'total') ?? NaN)));
        if (counts.length === DWELL_BUCKETS.length && counts.every((x) => !isNaN(x))) {
          this.summaryCounts.set(counts);
          const apiTotal = Number(pick(s, 'inYard', 'total', 'totalContainers', 'totalInYard'));
          this.summaryTotal.set(!isNaN(apiTotal) && apiTotal >= 0 ? apiTotal : counts.reduce((a, b) => a + b, 0));
        } else {
          this.summaryCounts.set(DWELL_BUCKETS.map(() => 0));
          this.summaryTotal.set(0);
        }
      },
      error: () => {
        this.summaryCounts.set(DWELL_BUCKETS.map(() => 0));
        this.summaryTotal.set(0);
      },
    });
  }

  public loadData(): void {
    this.loadSummary();
    this.loadContainers();
  }

  public loadContainers(): void {
    if (!this.api) {
      this.top.set([]);
      this.totalItems.set(0);
      this.agingReady.set(true);
      return;
    }

    this.containersSub?.unsubscribe();
    this.agingReady.set(false);
    const search = (this.appliedFilter().containerNo || this.searchQuery()).trim() || undefined;

    if (this.hasClientFilters()) {
      this.containersSub = this.api.allContainers({ search }).subscribe({
        next: (rawRows) => {
          const mapped = oneRowPerStay((Array.isArray(rawRows) ? rawRows : []).map(toInventoryItem));
          this.allFilteredRows = this.filterAndSortRows(mapped);
          this.applyClientSlice();
          this.agingReady.set(true);
        },
        error: () => {
          this.allFilteredRows = [];
          this.top.set([]);
          this.totalItems.set(0);
          this.agingReady.set(true);
        },
      });
      return;
    }

    this.allFilteredRows = [];
    this.containersSub = this.api.containers({ page: this.currentPage(), pageSize: this.pageSize(), search }).subscribe({
      next: (res) => {
        const rows = oneRowPerStay(rowsOf(res).map(toInventoryItem));
        this.top.set(rows);
        this.totalItems.set(Number(pick(res, 'total', 'totalCount') ?? rows.length) || 0);
        this.agingReady.set(true);
      },
      error: () => {
        this.top.set([]);
        this.totalItems.set(0);
        this.agingReady.set(true);
      },
    });
  }

  public onSearchInput(value: string): void {
    this.searchQuery.set(value);
    this.currentPage.set(1);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => {
      this.loadContainers();
    }, 300);
  }

  public clearSearch(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchQuery.set('');
    this.currentPage.set(1);
    this.loadContainers();
  }

  public toggleFilters(): void {
    if (!this.showFilters()) {
      this.draft.set({ ...this.appliedFilter() });
    }
    this.showFilters.update((v) => !v);
  }

  public setDraft<K extends keyof ContainerDraftFilter>(key: K, value: ContainerDraftFilter[K]): void {
    this.draft.update((d) => {
      const next = { ...d, [key]: value ?? DEFAULT_FILTER[key] };
      if (value && key === 'date') {
        next.rangeFrom = '';
        next.rangeTo = '';
      }
      if (value && (key === 'rangeFrom' || key === 'rangeTo')) {
        next.date = '';
      }
      return next;
    });
  }

  public applyDraft(): void {
    const d = this.draft();
    this.appliedFilter.set({
      sort: d.sort || 'default',
      containerNo: (d.containerNo || '').trim(),
      dwellRange: d.dwellRange || 'All',
      yardLocation: (d.yardLocation || '').trim(),
      status: d.status || 'All',
      customer: (d.customer || '').trim(),
      date: (d.date || '').trim(),
      rangeFrom: (d.rangeFrom || '').trim(),
      rangeTo: (d.rangeTo || '').trim(),
      timeFrom: d.timeFrom || '',
      timeTo: d.timeTo || '',
    });
    this.currentPage.set(1);
    this.showFilters.set(false);
    this.loadContainers();
  }

  public clearFilters(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchQuery.set('');
    this.draft.set({ ...DEFAULT_FILTER });
    this.appliedFilter.set({ ...DEFAULT_FILTER });
    this.currentPage.set(1);
    this.showFilters.set(false);
    this.loadContainers();
  }

  public setPage(page: number): void {
    this.currentPage.set(page);
    if (this.hasClientFilters()) {
      this.applyClientSlice();
    } else {
      this.loadContainers();
    }
  }

  public setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
    if (this.hasClientFilters()) {
      this.applyClientSlice();
    } else {
      this.loadContainers();
    }
  }

  /** Containers per dwell tier from GET /inventory/dwell/summary for the Container Aging Buckets widget. */
  /** Containers per dwell bucket (0-3 / 4-7 / 8-15 / 16-30 / 30+ days), from the summary counts. */
  public readonly buckets = computed(() => {
    const counts = this.summaryCounts() ?? DWELL_BUCKETS.map(() => 0);
    const total = this.summaryTotal() ?? counts.reduce((a, b) => a + b, 0);
    const items = DWELL_BUCKETS.map((b, i) => ({ label: `${b.label} Days`, color: b.color, count: counts[i] ?? 0 }));
    return { labels: items.map((x) => x.label), data: items.map((x) => x.count), colors: items.map((x) => x.color), total, items };
  });
  /** Donut arcs of the aging buckets (pathLength 100), with each bucket's share. */
  public readonly agingArcs = computed(() => {
    const total = this.buckets().items.reduce((a, b) => a + b.count, 0) || 1;
    let used = 0;
    return this.buckets().items.map((b) => {
      const dash = (b.count / total) * 100;
      const arc = { label: b.label, color: b.color, count: b.count, dash, offset: -used, pct: Math.round(dash) };
      used += dash;
      return arc;
    });
  });
  public readonly agHover = signal('');
  public readonly agHovered = computed(() => this.agingArcs().find((a) => a.label === this.agHover()));
  public readonly agingBars = computed(() => [{ name: 'Containers', color: this.buckets().colors[0], data: this.buckets().data, colors: this.buckets().colors }]);

  @HostListener('document:click', ['$event'])
  public closeExportMenu(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (this.showExportMenu() && target && !target.closest('[data-dwell-export-menu]')) {
      this.showExportMenu.set(false);
    }
  }

  public toggleExportMenu(event: Event): void {
    event.stopPropagation();
    this.showExportMenu.update((open) => !open);
  }

  public confirmTableExport(): void {
    this.showExportMenu.set(false);
    this.export(this.selectedExportFormat(), this.selectedExportScope());
  }

  public export(format: RpExportFormat = 'csv', scope: RpExportScope = 'current'): void {
    if (scope === 'all') {
      if (this.hasClientFilters()) {
        this.performExport(format, this.allFilteredRows);
        return;
      }

      if (this.api) {
        const search = (this.appliedFilter().containerNo || this.searchQuery()).trim() || undefined;
        this.api
          .allContainers({ search })
          .pipe(last())
          .subscribe({
            next: (rawRows) => {
              const mapped = oneRowPerStay((Array.isArray(rawRows) ? rawRows : []).map(toInventoryItem));
              this.performExport(format, this.filterAndSortRows(mapped));
            },
            error: () => this.performExport(format, this.top()),
          });
        return;
      }
    }

    this.performExport(format, this.top());
  }

  /** Export period: the gate-in window picked in the filters, else the current yard. */
  public periodLabel(): string {
    const { start, end } = filterWindow(this.appliedFilter());
    if (start === undefined && end === undefined) return this.i18n.translate('REPORTS.CURRENT_YARD');
    const f = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    return `${this.i18n.translate('REPORTS.GATE_IN')} ${start !== undefined ? f(start) : '…'} – ${end !== undefined ? f(end) : '…'}`;
  }

  private performExport(format: RpExportFormat, exportRows: ContainerInventoryItem[]): void {
    const title = this.i18n.translate('REPORTS.TAB_DWELL_AGING_TITLE');
    const sections = [
      {
        title: this.i18n.translate('REPORTS.CONTAINER_AGING_BUCKETS'),
        head: [this.i18n.translate('REPORTS.AGING_BUCKET'), this.i18n.translate('COMMON.CONTAINERS')],
        rows: this.buckets().labels.map((l, i) => [l, this.buckets().data[i]]),
      },
      {
        title: this.i18n.translate('REPORTS.CONTAINER_INVENTORY'),
        head: [this.i18n.translate('REPORTS.CONTAINER_NO'), this.i18n.translate('REPORTS.GATE_IN'), this.i18n.translate('REPORTS.DWELL_DAYS'), this.i18n.translate('REPORTS.YARD_LOCATION'), this.i18n.translate('COMMON.STATUS'), this.i18n.translate('COMMON.CUSTOMER')],
        rows: exportRows.map((c) => [c.containerNo, this.gateIn(c), c.daysInYard, locationCode(c), lifecycleOf(c), this.customerCha(c)]),
      },
    ];

    if (format === 'excel') {
      downloadExcel('dwell-time-aging-analysis', title, this.periodLabel(), sections);
    } else {
      downloadCsv('dwell-time-aging-analysis', title, this.periodLabel(), sections);
    }
  }
}
