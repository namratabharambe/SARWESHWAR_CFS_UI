import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { ContainerNoDirective } from 'shared/directives/container-no.directive';
import { AddInventoryFormData, ContainerFullEmpty, ContainerYardStatus } from 'shared/types/inventory/inventory.interface';
import { checkContainer, FULL_EMPTY, isoSizeType, SIZE_TYPES, tidyContainerNo, YARD_STATUSES } from '../../bulk/container-template';

/** What the form sends: the container's basic data, and for an edit the reason for the change. */
export interface ContainerFormValue {
  data: AddInventoryFormData;
  reason: string;
}

const TIERS = ['', 'G', '1', '2', '3'];

/**
 * The basic inventory data of one container, shared by Inventory > Add one container and Container Detail > Edit, so
 * both ask for the same fields with the same checks as the Excel upload:
 * Container (number, ISO code, size/type, line, full/empty, hazardous), Cargo & documents (customer, booking, seal,
 * weight) and, when adding, Yard location (status, block, row, bay, tier). An edit that changes the container number
 * asks for a reason.
 */
@Component({
  selector: 'app-container-form',
  standalone: true,
  imports: [FormsModule, ContainerNoDirective, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .lbl { display: block; margin-bottom: 4px; font-size: 11px; font-weight: 700; color: rgb(51 65 85); }
      :host-context(.dark) .lbl { color: rgb(203 213 225); }
      .req { color: rgb(244 63 94); }
      .fld { width: 100%; border-radius: 0.75rem; border: 1px solid rgb(226 232 240); background: #fff; padding: 0.5rem 0.75rem; font-size: 12px; color: rgb(15 23 42); }
      .fld:focus { outline: none; border-color: var(--color-brand, #2563eb); box-shadow: 0 0 0 3px rgb(37 99 235 / 0.15); }
      :host-context(.dark) .fld { border-color: rgb(51 65 85); background: rgb(30 41 59); color: #fff; }
      .sec { border-radius: 0.75rem; border: 1px solid rgb(226 232 240 / 0.8); padding: 1rem; }
      :host-context(.dark) .sec { border-color: rgb(30 41 59); }
      .sec-title { margin-bottom: 0.75rem; display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: rgb(100 116 139); }
      .hint { margin-top: 3px; font-size: 10.5px; color: rgb(100 116 139); }
    `,
  ],
  template: `
    <div class="flex flex-col gap-4 text-xs">
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300" role="alert" data-error>{{ error() }}</div>
      }

      <!-- Container -->
      <section class="sec">
        <p class="sec-title"><span class="material-icons-outlined text-sm">inventory_2</span>{{ 'INVENTORY.CONTAINER' | translate }}</p>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="sm:col-span-2">
            <label class="lbl" for="cf-no">{{ 'GATE_EVENTS.COL_CONTAINER' | translate }} <span class="req">*</span></label>
            <input id="cf-no" appContainerNo class="fld font-mono font-bold uppercase" [ngModel]="containerNo()" (ngModelChange)="containerNo.set($event)" placeholder="e.g. MSCU1234567" data-field="containerNo" />
            @if (mode() === 'edit' && changedNo()) {
              <p class="hint">{{ 'INVENTORY.WAS_CONTAINER_NOTE' | translate:{ no: initial()?.containerNo } }}</p>
            } @else {
              <p class="hint">{{ 'INVENTORY.CONTAINER_FORMAT_HINT' | translate }}</p>
            }
          </div>
          <div>
            <label class="lbl" for="cf-iso">{{ 'GATE_EVENTS.ISO_CODE' | translate }}</label>
            <input id="cf-iso" class="fld font-mono uppercase" [ngModel]="isoCode()" (ngModelChange)="onIso($event)" placeholder="e.g. 45G1" maxlength="4" data-field="isoCode" />
            <p class="hint">{{ 'INVENTORY.ISO_CODE_HINT' | translate }}</p>
          </div>
          <div>
            <label class="lbl" for="cf-size">{{ 'GATE_EVENTS.COL_SIZE_TYPE' | translate }} <span class="req">*</span></label>
            <select id="cf-size" class="fld" [ngModel]="sizeType()" (ngModelChange)="sizeType.set($event)" data-field="sizeType">
              <option value="">{{ 'COMMON.SELECT' | translate }}</option>
              @for (s of sizeTypes; track s) {<option [value]="s">{{ s }}</option>}
            </select>
          </div>
          <div>
            <label class="lbl" for="cf-line">{{ 'FILTER.LINE' | translate }} <span class="req">*</span></label>
            <input id="cf-line" class="fld uppercase" [ngModel]="line()" (ngModelChange)="line.set($event)" list="cf-lines" placeholder="e.g. MSK" data-field="line" />
            <datalist id="cf-lines">@for (l of lines; track l) {<option [value]="l"></option>}</datalist>
          </div>
          <div>
            <label class="lbl" for="cf-fe">{{ 'INVENTORY.FULL_EMPTY_SPACED' | translate }} <span class="req">*</span></label>
            <select id="cf-fe" class="fld" [ngModel]="fullEmpty()" (ngModelChange)="fullEmpty.set($event)" data-field="fullEmpty">
              @for (f of fullEmptyOptions; track f) {<option [value]="f">{{ (f === 'Full' ? 'INVENTORY.FULL_LADEN' : 'INVENTORY.EMPTY') | translate }}</option>}
            </select>
          </div>
          <label class="flex cursor-pointer items-center gap-2 pt-1 font-bold text-slate-700 dark:text-slate-300 sm:col-span-3">
            <input type="checkbox" class="h-4 w-4 rounded border-slate-300" [ngModel]="isHazardous()" (ngModelChange)="isHazardous.set($event)" data-field="isHazardous" />
            {{ 'INVENTORY.HAZARDOUS_CARGO_DG' | translate }}
          </label>
        </div>
      </section>

      <!-- Cargo & documents -->
      <section class="sec">
        <p class="sec-title"><span class="material-icons-outlined text-sm">description</span>{{ 'INVENTORY.CARGO_AND_DOCUMENTS' | translate }}</p>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label class="lbl" for="cf-cust">{{ 'INVENTORY.CUSTOMER_CHA' | translate }}</label>
            <input id="cf-cust" class="fld" [ngModel]="customerName()" (ngModelChange)="customerName.set($event)" placeholder="e.g. ABC Exports Pvt Ltd" data-field="customerName" />
          </div>
          <div>
            <label class="lbl" for="cf-bkg">{{ 'INVENTORY.BOOKING_BL_NO' | translate }}</label>
            <input id="cf-bkg" class="fld font-mono" [ngModel]="bookingNo()" (ngModelChange)="bookingNo.set($event)" placeholder="e.g. BKG123456" data-field="bookingNo" />
          </div>
          <div>
            <label class="lbl" for="cf-seal">{{ 'GATE_EVENTS.SEAL_NO_LABEL' | translate }}</label>
            <input id="cf-seal" class="fld font-mono" [ngModel]="sealNo()" (ngModelChange)="sealNo.set($event)" placeholder="e.g. SL998877" data-field="sealNo" />
          </div>
          <div>
            <label class="lbl" for="cf-wt">{{ 'INVENTORY.GROSS_WEIGHT_KG' | translate }}</label>
            <input id="cf-wt" class="fld" type="number" min="0" [ngModel]="grossWeightKg()" (ngModelChange)="grossWeightKg.set($event)" placeholder="e.g. 24500" data-field="grossWeightKg" />
          </div>
        </div>
      </section>

      <!-- Yard location: only when adding (moves have their own action) -->
      @if (mode() === 'add') {
        <section class="sec">
          <p class="sec-title"><span class="material-icons-outlined text-sm">place</span>{{ 'TABLE.YARD_LOCATION' | translate }}</p>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div class="col-span-2 sm:col-span-1">
              <label class="lbl" for="cf-ys">{{ 'INVENTORY.YARD_STATUS' | translate }}</label>
              <select id="cf-ys" class="fld" [ngModel]="yardStatus()" (ngModelChange)="yardStatus.set($event)" data-field="yardStatus">
                @for (y of yardStatuses; track y) {<option [value]="y">{{ y }}</option>}
              </select>
            </div>
            <div><label class="lbl" for="cf-blk">{{ 'FILTER.BLOCK' | translate }}</label><input id="cf-blk" class="fld font-mono uppercase" [ngModel]="block()" (ngModelChange)="block.set($event)" placeholder="A" data-field="block" /></div>
            <div><label class="lbl" for="cf-row">{{ 'FILTER.ROW' | translate }}</label><input id="cf-row" class="fld font-mono uppercase" [ngModel]="row()" (ngModelChange)="row.set($event)" placeholder="A" data-field="row" /></div>
            <div><label class="lbl" for="cf-bay">{{ 'FILTER.BAY' | translate }}</label><input id="cf-bay" class="fld font-mono" [ngModel]="bay()" (ngModelChange)="bay.set($event)" placeholder="01" data-field="bay" /></div>
            <div>
              <label class="lbl" for="cf-tier">{{ 'FILTER.TIER' | translate }}</label>
              <select id="cf-tier" class="fld" [ngModel]="tier()" (ngModelChange)="tier.set($event)" data-field="tier">
                @for (t of tiers; track t) {<option [value]="t">{{ t || '—' }}</option>}
              </select>
            </div>
          </div>
        </section>
      }

      @if (mode() === 'edit') {
        <section class="sec">
          <label class="lbl" for="cf-reason">{{ 'INVENTORY.REASON_FOR_CHANGE' | translate }} @if (changedNo()) {<span class="req">*</span>}</label>
          <input id="cf-reason" class="fld" [ngModel]="reason()" (ngModelChange)="reason.set($event)" [placeholder]="'INVENTORY.REASON_CHANGE_PLACEHOLDER' | translate" maxlength="200" data-field="reason" />
        </section>
      }
    </div>
  `,
})
export class ContainerFormComponent {
  private readonly i18n = inject(LocalizationService);
  public readonly mode = input<'add' | 'edit'>('add');
  /** Values to start from (Edit: the container as it is). */
  public readonly initial = input<Partial<AddInventoryFormData> | null>(null);
  /** Shown above the fields: a failed check or the API's message. */
  public readonly error = input('');
  public readonly submitted = output<ContainerFormValue>();
  public readonly invalid = output<string>();

  public readonly sizeTypes = SIZE_TYPES;
  public readonly fullEmptyOptions = FULL_EMPTY;
  public readonly yardStatuses = YARD_STATUSES;
  public readonly tiers = TIERS;
  public readonly lines = ['MSK', 'MSC', 'CMA', 'COSCO', 'HMM', 'OOCL', 'ONE', 'HPL', 'EMC', 'YML', 'ZIM', 'PIL', 'WHL', 'TSL'];

  public readonly containerNo = signal('');
  public readonly isoCode = signal('');
  public readonly sizeType = signal('');
  public readonly line = signal('');
  public readonly fullEmpty = signal<ContainerFullEmpty>('Full');
  public readonly isHazardous = signal(false);
  public readonly customerName = signal('');
  public readonly bookingNo = signal('');
  public readonly sealNo = signal('');
  public readonly grossWeightKg = signal<number | null>(null);
  public readonly yardStatus = signal<ContainerYardStatus>('In Yard');
  public readonly block = signal('');
  public readonly row = signal('');
  public readonly bay = signal('');
  public readonly tier = signal('');
  public readonly reason = signal('');

  constructor() {
    effect(() => {
      const v = this.initial();
      untracked(() => this.reset(v));
    });
  }

  /** The number typed differs from the container's (edit). */
  public changedNo(): boolean {
    const was = this.initial()?.containerNo;
    return !!was && tidyContainerNo(this.containerNo()) !== tidyContainerNo(was);
  }

  /** A known ISO code fills Size/Type. */
  public onIso(v: string): void {
    const iso = (v ?? '').toUpperCase();
    this.isoCode.set(iso);
    const size = isoSizeType(iso);
    if (size) this.sizeType.set(size);
  }

  public reset(v: Partial<AddInventoryFormData> | null = null): void {
    this.containerNo.set(v?.containerNo ?? '');
    this.isoCode.set(v?.isoCode ?? '');
    this.sizeType.set(SIZE_TYPES.includes(v?.sizeType ?? '') ? v!.sizeType! : (v?.sizeType ?? ''));
    this.line.set(v?.line ?? '');
    this.fullEmpty.set(v?.fullEmpty === 'Empty' ? 'Empty' : 'Full');
    this.isHazardous.set(!!v?.isHazardous);
    this.customerName.set(v?.customerName ?? '');
    this.bookingNo.set(v?.bookingNo ?? '');
    this.sealNo.set(v?.sealNo ?? '');
    this.grossWeightKg.set(v?.grossWeightKg ?? null);
    this.yardStatus.set(v?.yardStatus ?? 'In Yard');
    this.block.set(v?.block && v.block !== '-' ? v.block : '');
    this.row.set(v?.row && v.row !== '-' ? v.row : '');
    this.bay.set(v?.bay && v.bay !== '-' ? v.bay : '');
    this.tier.set(v?.tier && v.tier !== '-' ? v.tier : '');
    this.reason.set('');
  }

  /** Checks the fields (same rules as the Excel upload) and sends them; problems go out through `invalid`. */
  public submit(): void {
    const { data, errors } = checkContainer({
      containerNo: this.containerNo(),
      isoCode: this.isoCode(),
      sizeType: this.sizeType(),
      line: this.line(),
      fullEmpty: this.fullEmpty(),
      yardStatus: this.yardStatus(),
      block: this.block(),
      row: this.row(),
      bay: this.bay(),
      tier: this.tier(),
      customerName: this.customerName(),
      bookingNo: this.bookingNo(),
      sealNo: this.sealNo(),
      grossWeightKg: this.grossWeightKg() == null ? '' : String(this.grossWeightKg()),
      isHazardous: this.isHazardous() ? 'Yes' : 'No',
    });
    if (this.mode() === 'edit' && this.changedNo() && this.reason().trim().length < 3) errors.push(this.i18n.translate('INVENTORY.REASON_CHANGE_REQUIRED'));
    if (!data || errors.length) {
      this.invalid.emit(errors.join('. ') + '.');
      return;
    }
    this.submitted.emit({ data, reason: this.reason().trim() });
  }
}
