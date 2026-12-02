import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { InventoryService } from 'shared/services/inventory.service';
import { AdvancedQuery, advancedIsEmpty, EMPTY_ADVANCED } from 'shared/types/inventory/inventory-view';
import { InventoryStoreService, SavedFilter } from '../inventory-store.service';

type TextKey = 'containerNo' | 'boe' | 'booking' | 'truck' | 'customer' | 'dwellMin' | 'dwellMax';
type DateKey = 'gateInFrom' | 'gateInTo' | 'gateOutFrom' | 'gateOutTo';
type SelectKey = 'size' | 'type' | 'status' | 'line' | 'block' | 'hazardous' | 'reefer' | 'hold';

const YES_NO = ['Yes', 'No'];

/** Screen 02: Advanced Search & Filters (query builder) with a Saved Filters tab. Search Containers filters the inventory list. */
@Component({
  selector: 'app-inventory-advanced-search',
  standalone: true,
  imports: [FormsModule, RpPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Advanced Search & Filters" [heading]="true" backLink="/inventory" backLabel="Back to inventory">
      <div class="rp-tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'search'" (click)="tab.set('search')">Advanced Search</button>
        <button type="button" role="tab" [class.on]="tab() === 'saved'" (click)="tab.set('saved')">Saved Filters ({{ store.savedFilters().length }})</button>
      </div>

      @if (tab() === 'search') {
        <form class="rp-card flex flex-col gap-4" (ngSubmit)="search()">
          <div class="grid gap-3 md:grid-cols-3">
            @for (f of textFields; track f.key) {
              <label class="flex flex-col gap-1 text-xs font-bold">{{ f.label }}
                <input class="rp-input" [name]="f.key" [placeholder]="f.ph" [ngModel]="q()[f.key]" (ngModelChange)="set(f.key, $event)" />
              </label>
            }
            @for (f of selectFields(); track f.key) {
              <label class="flex flex-col gap-1 text-xs font-bold">{{ f.label }}
                <select class="rp-select" [name]="f.key" [ngModel]="q()[f.key]" (ngModelChange)="set(f.key, $event)">
                  <option value="">{{ f.all }}</option>
                  @for (o of f.options; track o) {<option [value]="o">{{ o }}</option>}
                </select>
              </label>
            }
            <!-- One field per date range: From - To side by side -->
            @for (f of dateRanges; track f.label) {
              <fieldset class="flex flex-col gap-1 text-xs font-bold">
                <legend class="mb-1">{{ f.label }}</legend>
                <div class="flex items-center gap-2">
                  <input class="rp-input min-w-0 flex-1" type="date" [name]="f.from" [attr.aria-label]="f.label + ' from'" [max]="q()[f.to] || null" [ngModel]="q()[f.from]" (ngModelChange)="set(f.from, $event)" />
                  <span style="color: var(--rp-muted)">to</span>
                  <input class="rp-input min-w-0 flex-1" type="date" [name]="f.to" [attr.aria-label]="f.label + ' to'" [min]="q()[f.from] || null" [ngModel]="q()[f.to]" (ngModelChange)="set(f.to, $event)" />
                </div>
              </fieldset>
            }
          </div>
          <p class="text-[11px]" style="color: var(--rp-muted)">Truck Number is not sent: the records search has no truck filter.</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="rp-btn" (click)="clear()">Clear All</button>
            <button type="submit" class="rp-btn accent"><span class="material-icons-outlined">search</span>Search Containers</button>
          </div>
        </form>
      } @else {
        <section class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Saved Filters</h3></div>
          <div class="rp-table-wrap">
            <table class="rp-table">
              <thead><tr><th>Name</th><th>Criteria</th><th class="ctr">Actions</th></tr></thead>
              <tbody>
                @for (f of store.savedFilters(); track f.id) {
                  <tr>
                    <td class="font-bold">{{ f.name }} @if (f.isDefault) {<span class="rp-pill blue">Default</span>}</td>
                    <td>{{ describe(f) }}</td>
                    <td class="ctr">
                      <button type="button" class="rp-btn" (click)="store.applyFilter(f)">Apply</button>
                      <button type="button" class="rp-icon-btn danger" title="Delete" (click)="store.deleteFilter(f.id)"><span class="material-icons-outlined">delete</span></button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="ctr">No saved filters yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </rp-page>
  `,
})
export class AdvancedSearchComponent {
  public readonly store = inject(InventoryStoreService);
  private readonly inventory = inject(InventoryService);
  private readonly router = inject(Router);

  public readonly tab = signal<'search' | 'saved'>('search');
  public readonly q = signal<AdvancedQuery>({ ...EMPTY_ADVANCED, ...(this.inventory.advanced() ?? {}) });

  public readonly textFields: { key: TextKey; label: string; ph: string }[] = [
    { key: 'containerNo', label: 'Container Number', ph: 'GESU1234567' },
    { key: 'boe', label: 'BOE Number', ph: 'Enter BOE number' },
    { key: 'booking', label: 'Booking Number', ph: 'Enter booking number' },
    { key: 'truck', label: 'Truck Number', ph: 'Enter truck number' },
    { key: 'customer', label: 'Customer / CHA', ph: 'Select customer / CHA' },
    { key: 'dwellMin', label: 'Dwell Days (Min)', ph: 'Min' },
    { key: 'dwellMax', label: 'Dwell Days (Max)', ph: 'Max' },
  ];
  /** Gate In / Gate Out date ranges, each one field with From and To. */
  public readonly dateRanges: { label: string; from: DateKey; to: DateKey }[] = [
    { label: 'Gate In Date', from: 'gateInFrom', to: 'gateInTo' },
    { label: 'Gate Out Date', from: 'gateOutFrom', to: 'gateOutTo' },
  ];

  /**
   * Shipping lines and yard blocks from GET /inventory/lookups (loaded once by the inventory service), plus any
   * containers already in memory. Opening this screen no longer downloads every container (GET /inventory/containers,
   * all pages of 200) just to fill two dropdowns: the search itself runs on the server (/containers/records).
   */
  public readonly selectFields = computed<{ key: SelectKey; label: string; all: string; options: string[] }[]>(() => {
    const list = this.inventory.containers();
    const lk = this.inventory.lookups();
    const uniq = (f: (c: (typeof list)[number]) => string | undefined, extra: string[] = []) => [...new Set([...extra, ...list.map(f)].filter((v): v is string => !!v))].sort();
    return [
      { key: 'size', label: 'Size', all: 'All Sizes', options: ['20', '40', '45'] },
      { key: 'type', label: 'Type', all: 'All Types', options: ['Dry', 'HC', 'Reefer', 'Tank'] },
      { key: 'status', label: 'Status', all: 'All Statuses', options: ['In Yard', 'Import', 'Export', 'Gate-Out', 'Outbound', 'Special Hold'] },
      { key: 'line', label: 'Shipping Line', all: 'Select shipping line', options: uniq((c) => c.line, lk.lines) },
      { key: 'block', label: 'Yard Block', all: 'All Blocks', options: uniq((c) => c.block, lk.blocks) },
      { key: 'hazardous', label: 'Hazardous', all: 'All', options: YES_NO },
      { key: 'reefer', label: 'Reefer', all: 'All', options: YES_NO },
      { key: 'hold', label: 'Hold Status', all: 'All', options: YES_NO },
    ];
  });

  public set(key: keyof AdvancedQuery, val: string): void {
    this.q.update((q) => ({ ...q, [key]: val ?? '' }));
  }

  public clear(): void {
    this.q.set({ ...EMPTY_ADVANCED });
    this.inventory.setAdvanced(null);
  }

  public search(): void {
    this.inventory.setAdvanced(advancedIsEmpty(this.q()) ? null : this.q());
    void this.router.navigate(['/inventory']);
  }

  public describe(f: SavedFilter): string {
    const parts = Object.entries(f.quick).filter(([, v]) => v !== 'All').map(([k, v]) => `${k}: ${v}`);
    if (f.search) parts.unshift(`search: ${f.search}`);
    if (f.advanced) parts.push('advanced search');
    return parts.join(' · ') || 'No filters';
  }
}
