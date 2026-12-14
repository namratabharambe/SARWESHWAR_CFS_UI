import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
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
  imports: [FormsModule, RpPageComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'INVENTORY.ADVANCED_SEARCH_TITLE' | translate" [heading]="true" backLink="/inventory" [backLabel]="'INVENTORY.BACK_TO_INVENTORY' | translate">
      <div class="rp-tabs" role="tablist">
        <button type="button" role="tab" [class.on]="tab() === 'search'" (click)="tab.set('search')">{{ 'INVENTORY.ADVANCED_SEARCH' | translate }}</button>
        <button type="button" role="tab" [class.on]="tab() === 'saved'" (click)="tab.set('saved')">{{ 'INVENTORY.SAVED_FILTERS' | translate }} ({{ store.savedFilters().length }})</button>
      </div>

      @if (tab() === 'search') {
        <form class="rp-card flex flex-col gap-4" (ngSubmit)="search()">
          <div class="grid gap-3 md:grid-cols-3">
            @for (f of textFields(); track f.key) {
              <label class="flex flex-col gap-1 text-xs font-bold">{{ f.label }}
                <input class="rp-input" [name]="f.key" [placeholder]="f.ph" [ngModel]="q()[f.key]" (ngModelChange)="set(f.key, $event)" />
              </label>
            }
            @for (f of selectFields(); track f.key) {
              <label class="flex flex-col gap-1 text-xs font-bold">{{ f.label }}
                <select class="rp-select" [name]="f.key" [ngModel]="q()[f.key]" (ngModelChange)="set(f.key, $event)">
                  <option value="">{{ f.all }}</option>
                  @for (o of f.options; track o.value) {<option [value]="o.value">{{ o.label }}</option>}
                </select>
              </label>
            }
            <!-- One field per date range: From - To side by side -->
            @for (f of dateRanges(); track f.label) {
              <fieldset class="flex flex-col gap-1 text-xs font-bold">
                <legend class="mb-1">{{ f.label }}</legend>
                <div class="flex items-center gap-2">
                  <input class="rp-input min-w-0 flex-1" type="date" [name]="f.from" [attr.aria-label]="f.label + ' ' + ('INVENTORY.FROM' | translate)" [max]="q()[f.to] || null" [ngModel]="q()[f.from]" (ngModelChange)="set(f.from, $event)" />
                  <span style="color: var(--rp-muted)">{{ 'INVENTORY.TO' | translate }}</span>
                  <input class="rp-input min-w-0 flex-1" type="date" [name]="f.to" [attr.aria-label]="f.label + ' ' + ('INVENTORY.TO' | translate)" [min]="q()[f.from] || null" [ngModel]="q()[f.to]" (ngModelChange)="set(f.to, $event)" />
                </div>
              </fieldset>
            }
          </div>
          <p class="text-[11px]" style="color: var(--rp-muted)">{{ 'INVENTORY.TRUCK_FILTER_NOTE' | translate }}</p>
          <div class="flex justify-end gap-2">
            <button type="button" class="rp-btn" (click)="clear()">{{ 'INVENTORY.CLEAR_ALL' | translate }}</button>
            <button type="submit" class="rp-btn accent"><span class="material-icons-outlined">search</span>{{ 'INVENTORY.SEARCH_CONTAINERS' | translate }}</button>
          </div>
        </form>
      } @else {
        <section class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'INVENTORY.SAVED_FILTERS' | translate }}</h3></div>
          <div class="rp-table-wrap">
            <table class="rp-table">
              <thead><tr><th>{{ 'COMMON.NAME' | translate }}</th><th>{{ 'INVENTORY.CRITERIA' | translate }}</th><th class="ctr">{{ 'COMMON.ACTIONS' | translate }}</th></tr></thead>
              <tbody>
                @for (f of store.savedFilters(); track f.id) {
                  <tr>
                    <td class="font-bold">{{ f.name }} @if (f.isDefault) {<span class="rp-pill blue">{{ 'COMMON.DEFAULT' | translate }}</span>}</td>
                    <td>{{ describe(f) }}</td>
                    <td class="ctr">
                      <button type="button" class="rp-btn" (click)="store.applyFilter(f)">{{ 'COMMON.APPLY' | translate }}</button>
                      <button type="button" class="rp-icon-btn danger" [title]="'COMMON.DELETE' | translate" (click)="store.deleteFilter(f.id)"><span class="material-icons-outlined">delete</span></button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="3" class="ctr">{{ 'INVENTORY.NO_SAVED_FILTERS' | translate }}</td></tr>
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
  private readonly i18n = inject(LocalizationService);

  public readonly tab = signal<'search' | 'saved'>('search');
  public readonly q = signal<AdvancedQuery>({ ...EMPTY_ADVANCED, ...(this.inventory.advanced() ?? {}) });

  public readonly textFields = computed<{ key: TextKey; label: string; ph: string }[]>(() => [
    { key: 'containerNo', label: this.i18n.translate('GATE_EVENTS.CONTAINER_NUMBER'), ph: 'GESU1234567' },
    { key: 'boe', label: this.i18n.translate('INVENTORY.BOE_NUMBER'), ph: this.i18n.translate('INVENTORY.ENTER_BOE') },
    { key: 'booking', label: this.i18n.translate('INVENTORY.BOOKING_NUMBER'), ph: this.i18n.translate('INVENTORY.ENTER_BOOKING') },
    { key: 'truck', label: this.i18n.translate('GATE_EVENTS.TRUCK_NUMBER'), ph: this.i18n.translate('INVENTORY.ENTER_TRUCK') },
    { key: 'customer', label: this.i18n.translate('INVENTORY.CUSTOMER_CHA'), ph: this.i18n.translate('INVENTORY.SELECT_CUSTOMER_CHA') },
    { key: 'dwellMin', label: this.i18n.translate('INVENTORY.DWELL_MIN'), ph: this.i18n.translate('INVENTORY.MIN') },
    { key: 'dwellMax', label: this.i18n.translate('INVENTORY.DWELL_MAX'), ph: this.i18n.translate('INVENTORY.MAX') },
  ]);
  /** Gate In / Gate Out date ranges, each one field with From and To. */
  public readonly dateRanges = computed<{ label: string; from: DateKey; to: DateKey }[]>(() => [
    { label: this.i18n.translate('INVENTORY.GATE_IN_DATE'), from: 'gateInFrom', to: 'gateInTo' },
    { label: this.i18n.translate('INVENTORY.GATE_OUT_DATE'), from: 'gateOutFrom', to: 'gateOutTo' },
  ]);

  /**
   * Shipping lines and yard blocks from GET /inventory/lookups (loaded once by the inventory service), plus any
   * containers already in memory. Opening this screen no longer downloads every container (GET /inventory/containers,
   * all pages of 200) just to fill two dropdowns: the search itself runs on the server (/containers/records).
   */
  public readonly selectFields = computed<{ key: SelectKey; label: string; all: string; options: { value: string; label: string }[] }[]>(() => {
    const list = this.inventory.containers();
    const lk = this.inventory.lookups();
    const uniq = (f: (c: (typeof list)[number]) => string | undefined, extra: string[] = []) => [...new Set([...extra, ...list.map(f)].filter((v): v is string => !!v))].sort();
    const yn = YES_NO.map((v) => ({ value: v, label: this.i18n.translate(v === 'Yes' ? 'COMMON.YES' : 'COMMON.NO') }));
    return [
      { key: 'size', label: this.i18n.translate('FILTER.SIZE'), all: this.i18n.translate('INVENTORY.ALL_SIZES'), options: ['20', '40', '45'].map((v) => ({ value: v, label: v })) },
      { key: 'type', label: this.i18n.translate('FILTER.TYPE'), all: this.i18n.translate('INVENTORY.ALL_TYPES'), options: ['Dry', 'HC', 'Reefer', 'Tank'].map((v) => ({ value: v, label: v })) },
      { key: 'status', label: this.i18n.translate('COMMON.STATUS'), all: this.i18n.translate('COMMON.ALL_STATUSES'), options: ['In Yard', 'Import', 'Export', 'Gate-Out', 'Outbound', 'Special Hold'].map((v) => ({ value: v, label: v })) },
      { key: 'line', label: this.i18n.translate('FILTER.LINE'), all: this.i18n.translate('INVENTORY.SELECT_SHIPPING_LINE'), options: uniq((c) => c.line, lk.lines).map((v) => ({ value: v, label: v })) },
      { key: 'block', label: this.i18n.translate('FILTER.BLOCK'), all: this.i18n.translate('INVENTORY.ALL_BLOCKS'), options: uniq((c) => c.block, lk.blocks).map((v) => ({ value: v, label: v })) },
      { key: 'hazardous', label: this.i18n.translate('INVENTORY.HAZARDOUS'), all: this.i18n.translate('COMMON.ALL'), options: yn },
      { key: 'reefer', label: this.i18n.translate('INVENTORY.REEFER'), all: this.i18n.translate('COMMON.ALL'), options: yn },
      { key: 'hold', label: this.i18n.translate('INVENTORY.HOLD_STATUS'), all: this.i18n.translate('COMMON.ALL'), options: yn },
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
    if (f.search) parts.unshift(`${this.i18n.translate('COMMON.SEARCH')}: ${f.search}`);
    if (f.advanced) parts.push(this.i18n.translate('INVENTORY.ADVANCED_SEARCH').toLowerCase());
    return parts.join(' · ') || this.i18n.translate('INVENTORY.NO_FILTERS');
  }
}
