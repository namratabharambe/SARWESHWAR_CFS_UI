import { DecimalPipe, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, last } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { InventoryApiService, pick, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { Lifecycle, fmtDateTime, lifecycleOf, locationCode, oneRowPerStay } from 'shared/types/inventory/inventory-view';
import { matchesDateFilter, parseAnyDate } from 'shared/utils/date-filter.util';
import { DWELL_BUCKETS } from 'shared/utils/dwell-tiers';
import { RpExportFormat, RpExportScope, RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI } from 'shared/components/rp/rp-widgets';
import { downloadCsv, downloadExcel } from 'shared/components/rp/rp-export';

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
    DecimalPipe,
    NgClass,
    FormsModule,
    RouterLink,
    RpPageComponent,
    DatePickerComponent,
    DateRangePickerComponent,
    DropdownComponent,
    PaginationComponent,
    ...RP_UI,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page
      title="Dwell Time & Aging Analysis"
      [exportable]="false">

      <section class="rounded-[14px] border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-[#111a2e]">
        <div class="mb-4 flex items-center gap-2">
          <h3 class="text-base font-black tracking-tight text-slate-900 dark:text-white">Container Aging Buckets</h3>
          <span
            class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold text-slate-500 dark:border-slate-600 dark:text-slate-400"
            title="Containers in yard grouped by dwell days from gate-in date">i</span>
        </div>

        <div class="flex flex-col items-center gap-6 lg:flex-row lg:items-stretch">
          <!-- Left: Donut + 5 Bucket Legend Pills -->
          <div class="flex flex-col items-center gap-6 sm:flex-row lg:shrink-0">
            <div class="relative flex h-44 w-44 shrink-0 items-center justify-center">
              <svg class="h-full w-full -rotate-90 transform" viewBox="0 0 36 36" role="img" aria-label="Container aging buckets donut">
                <circle cx="18" cy="18" r="15.9155" fill="none" stroke-width="4.4" class="stroke-slate-100 dark:stroke-slate-800/70" />
                @for (b of buckets().items; track b.label) {
                  @if (b.count > 0) {
                    <circle
                      cx="18" cy="18" r="15.9155" fill="none" stroke-width="4.4"
                      class="cursor-pointer transition-opacity duration-150"
                      [attr.stroke]="b.color"
                      [attr.stroke-dasharray]="b.share + ' ' + (100 - b.share)"
                      [attr.stroke-dashoffset]="-b.offset"
                      [style.opacity]="hoverBucket() && hoverBucket() !== b.label ? 0.25 : 1"
                      (mouseenter)="hoverBucket.set(b.label)"
                      (mouseleave)="hoverBucket.set('')" />
                  }
                }
              </svg>
              <div class="pointer-events-none absolute flex flex-col items-center text-center">
                <span class="text-2xl font-black leading-tight text-slate-900 dark:text-white">
                  {{ (hoverBucket() ? hoverBucketCount() : buckets().total) | number }}
                </span>
                <span class="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {{ hoverBucket() || 'Total Containers' }}
                </span>
              </div>
            </div>

            <div class="flex w-full min-w-[235px] flex-col gap-2">
              @for (b of buckets().items; track b.label) {
                <div
                  class="flex cursor-default items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-opacity duration-150 dark:border-slate-800 dark:bg-slate-800/60"
                  [style.opacity]="hoverBucket() && hoverBucket() !== b.label ? 0.45 : 1"
                  (mouseenter)="hoverBucket.set(b.label)"
                  (mouseleave)="hoverBucket.set('')">
                  <div class="flex items-center gap-2">
                    <span class="h-3 w-3 shrink-0 rounded-[4px]" [style.background-color]="b.color"></span>
                    <span class="text-xs font-semibold text-slate-700 dark:text-slate-200">{{ b.label }}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="font-mono text-xs font-extrabold text-slate-900 dark:text-white">{{ b.count | number }}</span>
                    <span class="rounded-full px-2 py-0.5 font-mono text-[11px] font-bold" [ngClass]="b.pillClass">
                      {{ b.share | number:'1.1-1' }}%
                    </span>
                  </div>
                </div>
              }
            </div>
          </div>

          <!-- Vertical Divider -->
          <div class="hidden w-px self-stretch bg-slate-200/80 lg:block dark:bg-slate-800"></div>

          <!-- Right: Bar Chart with Y-axis Label & Floating Count Callout Pills -->
          <div class="flex min-w-0 flex-1 items-center gap-2 w-full">
            <span class="hidden sm:inline-block shrink-0 -rotate-90 whitespace-nowrap text-[11px] font-semibold text-slate-500 dark:text-slate-400" style="margin: 0 -18px;">
              Container Count
            </span>

            <div class="flex-1 min-w-0">
              <div class="relative pt-9">
                <!-- Horizontal Gridlines + Y Ticks aligned to the 168px bar zone -->
                <div class="relative h-[168px] border-b border-slate-200 dark:border-slate-700">
                  <div class="pointer-events-none absolute inset-0 flex flex-col justify-between">
                    @for (t of buckets().ticks; track t) {
                      <div class="relative flex items-center">
                        <span class="w-10 pr-2 text-right font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 -translate-y-1/2">{{ t }}</span>
                        <div class="flex-1 border-t border-slate-100 dark:border-slate-800/80"></div>
                      </div>
                    }
                  </div>

                  <!-- 5 Bars + Floating Count Callouts -->
                  <div class="relative z-10 grid h-full grid-cols-5 items-end gap-3 pl-11 pr-2 sm:gap-5">
                    @for (b of buckets().items; track b.label) {
                      <div
                        class="flex h-full flex-col items-center justify-end"
                        (mouseenter)="hoverBucket.set(b.label)"
                        (mouseleave)="hoverBucket.set('')">
                        <div class="mb-1.5 flex flex-col items-center">
                          <span class="rounded-full border border-slate-100 bg-white px-2.5 py-0.5 font-mono text-xs font-extrabold text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                            {{ b.count | number }}
                          </span>
                          <span class="h-2 w-2 -mt-1 rotate-45 border-r border-b border-slate-100 bg-white dark:border-slate-700 dark:bg-slate-800"></span>
                        </div>
                        <div
                          class="w-full max-w-[92px] rounded-t-lg transition-all duration-500"
                          [style.height.px]="b.barHeightPx"
                          [style.background]="b.gradient"></div>
                      </div>
                    }
                  </div>
                </div>

                <!-- X-axis Labels -->
                <div class="mt-2 grid grid-cols-5 gap-3 pl-11 pr-2 text-center sm:gap-5">
                  @for (b of buckets().items; track b.label) {
                    <span class="truncate text-xs font-semibold text-slate-600 dark:text-slate-300">{{ b.label }}</span>
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head">
          <h3 class="rp-card-title">Container Inventory</h3>
          @if (!agingReady()) {<span class="rp-demo">Loading</span>}
        </div>

        <!-- Toolbar matching Inventory / Gate Operation table: Search on Left, Filters, Clear & Export on Right -->
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div class="relative flex flex-1 min-w-[240px] max-w-md items-center">
            <svg class="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd" />
            </svg>
            <input
              type="text"
              aria-label="Search container inventory"
              class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              placeholder="Search by Container No..."
              [value]="searchQuery()"
              (input)="onSearchInput($any($event.target).value)" />
            @if (searchQuery()) {
              <button
                type="button"
                aria-label="Clear search"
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
              <span>Filters</span>
              @if (activeFilterCount() > 0) {
                <span class="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{{ activeFilterCount() }}</span>
              }
              <svg class="h-3 w-3 transition-transform" [class.rotate-180]="showFilters()" viewBox="0 0 20 20" fill="currentColor"><path d="M5 7l5 6 5-6z" /></svg>
            </button>
            @if (activeFilterCount() > 0 || searchQuery()) {
              <button
                type="button"
                (click)="clearFilters()"
                title="Clear all filters"
                aria-label="Clear all filters"
                class="flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                <span>Clear</span>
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
                title="Export container inventory report">
                <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm3.293-7.707a1 1 0 011.414 0L9 10.586V3a1 1 0 112 0v7.586l1.293-1.293a1 1 0 111.414 1.414l-3 3a1 1 0 01-1.414 0l-3-3a1 1 0 010-1.414z" clip-rule="evenodd" />
                </svg>
                <span>Export</span>
                <svg class="h-3 w-3 transition-transform" [class.rotate-180]="showExportMenu()" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M5 7l5 6 5-6z" />
                </svg>
              </button>

              @if (showExportMenu()) {
                <div
                  role="menu"
                  aria-label="Export options"
                  (click)="$event.stopPropagation()"
                  class="rp-export-menu absolute right-0 z-50 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]">
                  <div class="mb-2">
                    <div class="px-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Data Option
                    </div>
                    <div class="flex flex-col gap-1" role="radiogroup" aria-label="Export data option">
                      @for (opt of exportScopeOptions; track opt.id) {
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
                      Format
                    </div>
                    <div class="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Export format">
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
                    <span>Export {{ selectedExportScope() === 'all' ? 'All Data' : 'Current Data' }} ({{ selectedExportFormat() === 'excel' ? 'Excel' : 'CSV' }})</span>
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
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Sort by</label>
                <app-dropdown [options]="sortOptions" [value]="draft().sort" (valueChange)="setDraft('sort', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Container No</label>
                <input
                  type="text"
                  placeholder="e.g. MSCU1234567"
                  [ngModel]="draft().containerNo"
                  (ngModelChange)="setDraft('containerNo', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Dwell (Days)</label>
                <app-dropdown [options]="dwellRangeOptions" [value]="draft().dwellRange" (valueChange)="setDraft('dwellRange', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Yard Location</label>
                <input
                  type="text"
                  placeholder="e.g. A-12 or —"
                  [ngModel]="draft().yardLocation"
                  (ngModelChange)="setDraft('yardLocation', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Status</label>
                <app-dropdown [options]="statusOptions" [value]="draft().status" (valueChange)="setDraft('status', $event)" [fullWidth]="true" size="sm" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Customer</label>
                <input
                  type="text"
                  placeholder="e.g. Acme Imports"
                  [ngModel]="draft().customer"
                  (ngModelChange)="setDraft('customer', $event)"
                  (keydown.enter)="applyDraft()"
                  class="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Date</label>
                <app-date-picker [value]="draft().date" (valueChange)="setDraft('date', $event)" placeholder="Select date" />
              </div>
              <div>
                <label class="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Date range</label>
                <app-date-range-picker
                  [from]="draft().rangeFrom"
                  [to]="draft().rangeTo"
                  (fromChange)="setDraft('rangeFrom', $event)"
                  (toChange)="setDraft('rangeTo', $event)" />
              </div>
            </div>
            <div class="mt-4 flex justify-end gap-2">
              <button
                type="button"
                (click)="clearFilters()"
                class="h-9 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Reset</button>
              <button
                type="button"
                (click)="applyDraft()"
                class="h-9 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark cursor-pointer">Apply</button>
            </div>
          </div>
        }

        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead>
              <tr>
                <th>Container No</th>
                <th>Gate In</th>
                <th>Dwell (Days)</th>
                <th>Yard Location</th>
                <th>Status</th>
                <th>Customer</th>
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
                    <span class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold" [ngClass]="lifecycleClass(lifecycleOf(c))">{{ lifecycleOf(c) }}</span>
                  </td>
                  <td>{{ customerCha(c) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="ctr">No containers found.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination
          [totalItems]="totalItems()"
          [currentPage]="currentPage()"
          [pageSize]="pageSize()"
          [pageSizeOptions]="[10, 25, 50]"
          itemLabel="containers"
          (pageChange)="setPage($event)"
          (pageSizeChange)="setPageSize($event)" />
      </section>
    </rp-page>
  `,
})
export class DwellAgingComponent implements OnInit, OnDestroy {
  private readonly api = inject(InventoryApiService, { optional: true });
  private readonly auth = inject(AuthService, { optional: true });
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
  public readonly hoverBucket = signal<string>('');

  public readonly top = signal<ContainerInventoryItem[]>([]);
  public readonly agingReady = signal<boolean>(false);
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);
  public readonly totalItems = signal<number>(0);

  // Export dropdown state inside Container Inventory toolbar
  public readonly showExportMenu = signal<boolean>(false);
  public readonly selectedExportScope = signal<RpExportScope>('current');
  public readonly selectedExportFormat = signal<RpExportFormat>('csv');
  public readonly exportScopeOptions: readonly { id: RpExportScope; label: string }[] = [
    { id: 'current', label: 'Current Data' },
    { id: 'all', label: 'All Data' },
  ];
  public readonly exportFormatOptions: readonly { id: RpExportFormat; label: string; icon: string }[] = [
    { id: 'csv', label: 'CSV', icon: 'description' },
    { id: 'excel', label: 'Excel', icon: 'table_view' },
  ];

  // Inventory-style search + collapsible table filters matching the columns + Date / Date range
  public readonly searchQuery = signal<string>('');
  public readonly appliedFilter = signal<ContainerDraftFilter>({ ...DEFAULT_FILTER });
  public readonly draft = signal<ContainerDraftFilter>({ ...DEFAULT_FILTER });
  public readonly showFilters = signal<boolean>(false);

  public readonly sortOptions: { label: string; value: ContainerReportSort }[] = [
    { label: 'Default', value: 'default' },
    { label: 'Gate In: newest first', value: 'gatein-desc' },
    { label: 'Gate In: oldest first', value: 'gatein-asc' },
    { label: 'Dwell: high to low', value: 'dwell-desc' },
    { label: 'Dwell: low to high', value: 'dwell-asc' },
    { label: 'Container No: A–Z', value: 'container-asc' },
    { label: 'Container No: Z–A', value: 'container-desc' },
    { label: 'Yard Location', value: 'location-asc' },
    { label: 'Customer', value: 'customer-asc' },
  ];

  public readonly dwellRangeOptions: { label: string; value: DwellRangeFilter }[] = [
    { label: 'All', value: 'All' },
    { label: '0–3 Days', value: '0-3' },
    { label: '4–7 Days', value: '4-7' },
    { label: '8–15 Days', value: '8-15' },
    { label: '16–30 Days', value: '16-30' },
    { label: '15+ Days', value: '15+' },
    { label: '> 30 Days', value: '30+' },
  ];

  public readonly statusOptions = ['All', 'Gate In', 'In Yard', 'Overstay', 'Location Updated', 'Gate Out'].map((v) => ({ label: v, value: v }));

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
    const dStr = f.date.trim();
    const rangeStart = parseAnyDate(f.rangeFrom)?.setHours(0, 0, 0, 0);
    const rangeEnd = parseAnyDate(f.rangeTo)?.setHours(23, 59, 59, 999);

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
      if (dStr && !(matchesDateFilter(c.arrivalDate, dStr) || matchesDateFilter(c.lastUpdated, dStr))) return false;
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
  public readonly buckets = computed(() => {
    const counts = this.summaryCounts() ?? DWELL_BUCKETS.map(() => 0);
    const total = this.summaryTotal() ?? counts.reduce((a, b) => a + b, 0);
    const maxVal = Math.max(...counts, 1);
    const rawStep = maxVal / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / mag;
    const niceNorm = norm <= 1 ? 1 : norm <= 1.25 ? 1.25 : norm <= 1.5 ? 1.5 : norm <= 1.75 ? 1.75 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    const step = Math.max(1, Math.ceil(niceNorm * mag));
    const axisMax = step * 4;
    const ticks = [4, 3, 2, 1, 0].map((i) => step * i);

    const gradients = [
      'linear-gradient(180deg, #16a34a 0%, #0b7a47 100%)',
      'linear-gradient(180deg, #86efac 0%, #4ade80 100%)',
      'linear-gradient(180deg, #fde047 0%, #eab308 100%)',
      'linear-gradient(180deg, #fb923c 0%, #ea580c 100%)',
      'linear-gradient(180deg, #f87171 0%, #dc2626 100%)',
    ];
    const pillClasses = [
      'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
      'bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-300',
      'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
      'bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
      'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    ];

    let offset = 0;
    const items = DWELL_BUCKETS.map((b, i) => {
      const count = counts[i] ?? 0;
      const share = total ? Math.round((count / total) * 1000) / 10 : 0;
      const barHeightPx = count > 0 ? Math.max(6, Math.round((count / axisMax) * 168)) : 0;
      const row = {
        label: `${b.label} Days`,
        color: b.color,
        count,
        share,
        offset,
        barHeightPx,
        gradient: gradients[i],
        pillClass: pillClasses[i],
      };
      offset += share;
      return row;
    });

    return {
      labels: items.map((x) => x.label),
      data: counts,
      colors: items.map((x) => x.color),
      total,
      ticks,
      items,
    };
  });

  public readonly hoverBucketCount = computed(() => this.buckets().items.find((b) => b.label === this.hoverBucket())?.count ?? 0);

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

  private performExport(format: RpExportFormat, exportRows: ContainerInventoryItem[]): void {
    const sections = [
      {
        title: 'Container Aging Buckets',
        head: ['Aging Bucket', 'Containers'],
        rows: this.buckets().labels.map((l, i) => [l, this.buckets().data[i]]),
      },
      {
        title: 'Container Inventory',
        head: ['Container No', 'Gate In', 'Dwell (Days)', 'Yard Location', 'Status', 'Customer'],
        rows: exportRows.map((c) => [c.containerNo, this.gateIn(c), c.daysInYard, locationCode(c), lifecycleOf(c), this.customerCha(c)]),
      },
    ];

    if (format === 'excel') {
      downloadExcel('dwell-time-aging-analysis', 'Dwell Time & Aging Analysis', 'Current yard', sections);
    } else {
      downloadCsv('dwell-time-aging-analysis', 'Dwell Time & Aging Analysis', 'Current yard', sections);
    }
  }
}
