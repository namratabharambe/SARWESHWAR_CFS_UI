import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { fmtDateTime, locationCode } from 'shared/types/inventory/inventory-view';
import { ContainerCardComponent, printElement } from '../components/container-card/container-card.component';
import { DOC_TYPES, HOLD_TYPES } from '../inventory-detail.data';
import { InventoryStoreService } from '../inventory-store.service';

const BTN = 'cursor-pointer rounded-lg px-4 py-2 text-xs font-bold transition-colors';
const GHOST = `${BTN} border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`;
const YELLOW = `${BTN} bg-brand-accent text-brand-navy hover:bg-brand-accent-dark`;
const BLUE = `${BTN} bg-brand text-white hover:bg-brand-dark`;
const RED = `${BTN} bg-red-600 text-white hover:bg-red-700`;
const FIELD = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

/** The transactional dialogs of Screens 10-12. Hosted once per page; driven by InventoryStoreService.dialog. */
@Component({
  selector: 'app-inventory-dialogs',
  standalone: true,
  imports: [FormsModule, ModalComponent, ContainerCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.toast()) {
      <div class="fixed bottom-5 right-5 z-[90] flex items-center gap-2 rounded-xl bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl dark:bg-white/95 dark:text-slate-900" role="status">
        <span class="material-icons text-base text-emerald-400">check_circle</span>{{ store.toast() }}
      </div>
    }

    @switch (store.dialog()?.kind) {
      @case ('createHold') {
        <app-modal title="Create Hold" size="md" (closed)="store.close()">
          <form class="flex flex-col gap-4 text-xs" (ngSubmit)="createHold()" novalidate>
            <!-- Which container the hold is for -->
            @if (container(); as c) {
              <div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800/60">
                <span class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"><span class="material-icons text-[22px]">lock</span></span>
                <div class="min-w-0 flex-1">
                  <p class="font-mono text-sm font-bold tracking-wide text-slate-900 dark:text-white">{{ c.containerNo }}</p>
                  <p class="mt-0.5 flex flex-wrap gap-x-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span>Location: <b class="text-slate-700 dark:text-slate-200">{{ slot() }}</b></span>
                    @if (gateIn()) {<span>Gate In: <b class="text-slate-700 dark:text-slate-200">{{ gateIn() }}</b></span>}
                  </p>
                </div>
              </div>
            }

            <!-- 1. Hold type -->
            <fieldset class="flex flex-col gap-2">
              <legend class="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Hold Type <span class="text-red-500">*</span></legend>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Hold type">
                @for (t of holdTypes; track t) {
                  <button type="button" role="radio" [attr.aria-checked]="holdType() === t" (click)="holdType.set(t)"
                    class="flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-left text-xs font-semibold transition-colors"
                    [class.border-brand]="holdType() === t" [class.bg-brand/10]="holdType() === t" [class.text-brand]="holdType() === t"
                    [class.border-slate-200]="holdType() !== t" [class.text-slate-700]="holdType() !== t" [class.hover:border-slate-300]="holdType() !== t"
                    [class.dark:border-slate-700]="holdType() !== t" [class.dark:text-slate-200]="holdType() !== t">
                    <span class="material-icons text-[18px]">{{ holdIcon(t) }}</span>{{ t }}
                  </button>
                }
              </div>
            </fieldset>

            <!-- 2. Reason -->
            <label class="flex flex-col gap-1.5">
              <span class="flex items-baseline justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <span>Reason <span class="text-red-500">*</span></span>
                <span class="font-medium normal-case tracking-normal text-slate-400">{{ reason().length }}/250</span>
              </span>
              <textarea name="reason" rows="3" maxlength="250" [class]="field + ' !h-auto py-2 resize-none'" [class.!border-red-400]="tried() && !reason().trim()"
                placeholder="Why is this container being held? e.g. Awaiting customs inspection" [ngModel]="reason()" (ngModelChange)="reason.set($event)"></textarea>
              @if (tried() && !reason().trim()) {<span class="flex items-center gap-1 font-semibold text-red-600"><span class="material-icons text-sm">error</span>Reason is required.</span>}
            </label>

            <!-- 3. Remarks -->
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Remarks <span class="font-medium normal-case tracking-normal text-slate-400">(optional)</span></span>
              <input name="remarks" [class]="field" placeholder="Reference no., contact or other notes" [ngModel]="remarks()" (ngModelChange)="remarks.set($event)" />
            </label>

            <p class="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              <span class="material-icons text-base">info</span>Movement of this container is restricted until the hold is released.
            </p>

            <div class="-mx-1 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button type="button" [class]="ghost" (click)="store.close()">Cancel</button>
              <button type="submit" [class]="yellow + ' inline-flex items-center gap-1.5'"><span class="material-icons text-base">lock</span>Create Hold</button>
            </div>
          </form>
        </app-modal>
      }
      @case ('releaseHold') {
        <app-modal title="Release Hold" size="sm" (closed)="store.close()">
          <div class="flex flex-col items-center gap-3 text-center text-xs">
            <span class="material-icons text-4xl text-amber-500">warning</span>
            <p class="font-bold text-slate-800 dark:text-slate-100">Are you sure you want to release this hold?</p>
            <p>Hold Ref: <b>{{ holdRef() }}</b><br />Type: <b>{{ holdKind() }}</b></p>
            <div class="flex gap-2"><button type="button" [class]="ghost" (click)="store.close()">Cancel</button><button type="button" [class]="yellow" (click)="releaseHold()">Release Hold</button></div>
          </div>
        </app-modal>
      }
      @case ('moveRestriction') {
        <app-modal title="Move Restriction Warning" size="sm" (closed)="store.close()">
          <div class="flex flex-col items-center gap-3 text-center text-xs">
            <span class="material-icons text-4xl text-red-600">error</span>
            <p class="font-bold text-slate-800 dark:text-slate-100">This container has an active hold.<br />Movement is restricted until the hold is released.</p>
            <button type="button" [class]="red + ' w-full'" (click)="store.close()">OK</button>
          </div>
        </app-modal>
      }
      @case ('missingDoc') {
        <app-modal title="Missing Document Alert" size="sm" (closed)="store.close()">
          <div class="flex flex-col items-center gap-3 text-center text-xs">
            <span class="material-icons text-4xl text-amber-500">warning</span>
            <p class="font-bold text-slate-800 dark:text-slate-100">Missing Document Alert</p>
            <p>Required document is missing. BOE document is not available for this container.</p>
            <div class="flex gap-2">
              <label [class]="blue + ' inline-flex items-center'">Upload Document<input type="file" class="sr-only" accept=".pdf,image/*" (change)="uploadBoe($event)" /></label>
              <button type="button" class="cursor-pointer px-2 text-xs font-bold text-brand" (click)="store.close()">Remind Later</button>
            </div>
          </div>
        </app-modal>
      }
      @case ('printCard') {
        <app-modal title="Print Container Card" size="xl" (closed)="store.close()">
          @if (container(); as c) {
            <div #cardHost><app-container-card [c]="c" /></div>
            <div class="mt-3 flex justify-end gap-2"><button type="button" [class]="ghost" (click)="store.close()">Cancel</button><button type="button" [class]="yellow" (click)="print()">Print</button></div>
          }
        </app-modal>
      }
      @case ('saveFilter') {
        <app-modal title="Save Filter" size="sm" (closed)="store.close()">
          <form class="flex flex-col gap-3 text-xs font-bold" (ngSubmit)="saveFilter()">
            <label class="flex flex-col gap-1">Filter Name
              <input name="name" [class]="field" placeholder="Import Containers - April" [ngModel]="filterName()" (ngModelChange)="filterName.set($event)" />
              @if (tried() && !filterName().trim()) {<span class="font-semibold text-red-600">Enter a name.</span>}
            </label>
            <label class="flex items-center gap-2 font-medium"><input type="checkbox" name="def" [ngModel]="isDefault()" (ngModelChange)="isDefault.set($event)" />Set as default view</label>
            <div class="flex justify-end gap-2"><button type="button" [class]="ghost" (click)="store.close()">Cancel</button><button type="submit" [class]="yellow">Save View</button></div>
          </form>
        </app-modal>
      }
    }
  `,
})
export class InventoryDialogsComponent {
  public readonly store = inject(InventoryStoreService);

  public readonly holdTypes = HOLD_TYPES;
  /** Icon per hold type (Create Hold tiles). */
  public holdIcon(t: string): string {
    return ({ 'Customs Hold': 'policy', 'Damage Hold': 'report_problem', 'Finance Hold': 'payments', 'Operational Hold': 'engineering', 'Inspection Hold': 'search' } as Record<string, string>)[t] ?? 'lock';
  }
  public readonly ghost = GHOST;
  public readonly yellow = YELLOW;
  public readonly blue = BLUE;
  public readonly red = RED;
  public readonly field = FIELD;

  public readonly holdType = signal<string>(HOLD_TYPES[0]);
  public readonly reason = signal('');
  public readonly remarks = signal('');
  public readonly filterName = signal('');
  public readonly isDefault = signal(false);
  public readonly tried = signal(false);

  public readonly container = computed(() => {
    const d = this.store.dialog();
    return d && 'c' in d ? d.c : null;
  });
  private readonly hold = computed(() => {
    const d = this.store.dialog();
    return d && d.kind === 'releaseHold' ? d.hold : null;
  });
  public readonly holdRef = computed(() => this.hold()?.ref ?? '');
  public readonly holdKind = computed(() => this.hold()?.type ?? '');
  public readonly gateIn = computed(() => fmtDateTime(this.container()?.arrivalDate));
  public readonly slot = computed(() => (this.container() ? locationCode(this.container()!) : ''));
  private readonly cardHost = viewChild<ElementRef<HTMLElement>>('cardHost');

  public createHold(): void {
    const c = this.container();
    this.tried.set(true);
    if (!c || !this.reason().trim()) return;
    this.store.createHold(c, this.holdType(), this.reason().trim(), this.remarks().trim());
    this.reset();
    this.store.close();
  }

  public releaseHold(): void {
    const c = this.container();
    if (c) this.store.releaseHold(c, this.holdRef());
    this.store.close();
  }

  public uploadBoe(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0];
    const c = this.container();
    if (file && c) this.store.addDoc(c, DOC_TYPES[0], file);
    this.store.close();
  }

  /** Prints just the card, not the page behind the dialog. */
  public print(): void {
    const card = this.cardHost()?.nativeElement.querySelector<HTMLElement>('.cc');
    if (card) printElement(card, this.container()?.containerNo ?? 'Container card');
    this.store.close();
  }

  public saveFilter(): void {
    this.tried.set(true);
    if (!this.filterName().trim()) return;
    this.store.saveFilter(this.filterName().trim(), this.isDefault());
    this.reset();
    this.store.close();
  }

  private reset(): void {
    this.reason.set('');
    this.remarks.set('');
    this.filterName.set('');
    this.isDefault.set(false);
    this.tried.set(false);
  }
}
