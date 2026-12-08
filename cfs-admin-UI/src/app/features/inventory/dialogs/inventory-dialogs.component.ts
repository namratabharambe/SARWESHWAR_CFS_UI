import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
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
  styles: [
    `
      .lbl { display: block; margin-bottom: 4px; font-size: 11px; font-weight: 700; color: rgb(51 65 85); }
      :host-context(.dark) .lbl { color: rgb(203 213 225); }
      .req { color: rgb(244 63 94); }
      .fld { width: 100%; border-radius: 0.75rem; border: 1px solid rgb(226 232 240); background: #fff; padding: 0.5rem 0.75rem; font-size: 12px; color: rgb(15 23 42); }
      .fld:focus { outline: none; border-color: #dc2626; box-shadow: 0 0 0 3px rgb(220 38 38 / 0.12); }
      .fld.bad { border-color: rgb(248 113 113); }
      :host-context(.dark) .fld { border-color: rgb(51 65 85); background: rgb(30 41 59); color: #fff; }
      .sec { border-radius: 0.75rem; border: 1px solid rgb(226 232 240 / 0.8); padding: 1rem; }
      :host-context(.dark) .sec { border-color: rgb(30 41 59); }
      .sec-title { margin-bottom: 0.75rem; display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: rgb(100 116 139); }
      .hint { margin-top: 3px; font-size: 10.5px; color: rgb(100 116 139); }
      .type-tile { display: flex; height: 40px; cursor: pointer; align-items: center; gap: 8px; border-radius: 0.6rem; border: 1px solid rgb(226 232 240); padding: 0 12px; text-align: left; font-size: 12px; font-weight: 600; color: rgb(51 65 85); }
      .type-tile:hover { border-color: rgb(203 213 225); }
      .type-tile.on { border-color: #dc2626; background: #fef2f2; color: #b91c1c; font-weight: 800; box-shadow: 0 0 0 2px rgb(220 38 38 / 0.12); }
      :host-context(.dark) .type-tile { border-color: rgb(51 65 85); color: rgb(226 232 240); }
      :host-context(.dark) .type-tile.on { border-color: #ef4444; background: rgb(127 29 29 / 0.3); color: #fecaca; }
      .chip { cursor: pointer; border-radius: 999px; border: 1px solid rgb(226 232 240); background: rgb(248 250 252); padding: 2px 10px; font-size: 11px; font-weight: 600; color: rgb(71 85 105); }
      .chip:hover { border-color: #fca5a5; color: #b91c1c; }
      :host-context(.dark) .chip { border-color: rgb(51 65 85); background: rgb(30 41 59); color: rgb(203 213 225); }
    `,
  ],
  template: `
    @if (store.toast()) {
      <div class="fixed bottom-5 right-5 z-[90] flex items-center gap-2 rounded-xl bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl dark:bg-white/95 dark:text-slate-900" role="status">
        <span class="material-icons text-base text-emerald-400">check_circle</span>{{ store.toast() }}
      </div>
    }

    @switch (store.dialog()?.kind) {
      @case ('createHold') {
        <div class="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" (click)="store.close()">
          <form class="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111a2e]"
            role="dialog" aria-labelledby="ch-title" data-create-hold (click)="$event.stopPropagation()" (ngSubmit)="createHold()" novalidate>
            <!-- Header: red, so it is clear this blocks the container -->
            <div class="flex items-center justify-between gap-3 rounded-t-2xl border-b border-red-100 bg-red-50 px-6 py-4 dark:border-red-900/50 dark:bg-red-950/30">
              <div class="flex items-center gap-3">
                <div class="flex h-11 w-11 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm"><span class="material-icons text-2xl">lock</span></div>
                <div>
                  <h2 id="ch-title" class="text-lg font-black tracking-tight text-red-700 dark:text-red-300">Create Hold</h2>
                  <p class="text-xs font-medium text-red-700/80 dark:text-red-300/80">Stops all movement and gate-out of this container until released. Fields with <span class="req">*</span> are required.</p>
                </div>
              </div>
              <button type="button" (click)="store.close()" aria-label="Close"
                class="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-100 dark:border-red-900 dark:bg-slate-900">
                <span class="material-icons-outlined text-lg">close</span>
              </button>
            </div>

            <div class="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 text-xs">
              @if (tried() && !reason().trim()) {
                <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300" role="alert">Please give the reason for the hold.</div>
              }

              <!-- 1. Container being held -->
              @if (container(); as c) {
                <section class="sec">
                  <p class="sec-title"><span class="material-icons-outlined text-sm">inventory_2</span>Container</p>
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-lg font-black tracking-wide text-[#0f2851] dark:text-white" data-hold-container>{{ c.containerNo }}</span>
                    @if (activeCount()) {<span class="rounded-full bg-red-100 px-2 py-0.5 text-[10.5px] font-extrabold uppercase text-red-700 dark:bg-red-950/60 dark:text-red-300">Already {{ activeCount() }} active hold{{ activeCount() > 1 ? 's' : '' }}</span>}
                    @if (c.hazardous) {<span class="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-extrabold uppercase text-amber-800">Hazardous</span>}
                  </div>
                  <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    @for (i of info(); track i[0]) {
                      <div><dt class="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{{ i[0] }}</dt><dd class="truncate font-bold text-slate-800 dark:text-slate-100" [title]="i[1]">{{ i[1] }}</dd></div>
                    }
                  </dl>
                </section>
              }

              <!-- 2. Hold type -->
              <section class="sec">
                <p class="sec-title"><span class="material-icons-outlined text-sm">category</span>Hold Type <span class="req">*</span></p>
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Hold type">
                  @for (t of holdTypes; track t) {
                    <button type="button" role="radio" [attr.aria-checked]="holdType() === t" (click)="holdType.set(t)" class="type-tile" [class.on]="holdType() === t">
                      <span class="material-icons text-[18px]">{{ holdIcon(t) }}</span>{{ t }}
                    </button>
                  }
                </div>
              </section>

              <!-- 3. Hold details -->
              <section class="sec">
                <p class="sec-title"><span class="material-icons-outlined text-sm">gpp_maybe</span>Hold details</p>
                <div class="grid grid-cols-1 gap-3">
                  <div>
                    <label class="lbl flex justify-between" for="dh-reason"><span>Reason for Hold <span class="req">*</span></span><span class="font-medium text-slate-400">{{ reason().length }}/250</span></label>
                    <textarea id="dh-reason" name="reason" rows="3" maxlength="250" class="fld resize-none" [class.bad]="tried() && !reason().trim()"
                      placeholder="Why is this container held? e.g. Mis-declaration suspected, examination required" [ngModel]="reason()" (ngModelChange)="reason.set($event)"></textarea>
                    <div class="mt-1.5 flex flex-wrap gap-1.5">
                      @for (r of quickReasons; track r) {
                        <button type="button" class="chip" (click)="reason.set(r)">{{ r }}</button>
                      }
                    </div>
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label class="lbl" for="dh-material">Material / Cargo</label>
                      <input id="dh-material" name="material" data-hold-material class="fld" maxlength="200" placeholder="e.g. Electronic goods, 120 cartons" [ngModel]="material()" (ngModelChange)="material.set($event)" />
                      <p class="hint">What is inside. Filled from the container's cargo when known.</p>
                    </div>
                    <div>
                      <label class="lbl" for="dh-notes">Notes</label>
                      <textarea id="dh-notes" name="remarks" rows="2" maxlength="500" class="fld resize-none" placeholder="BOE no., officer instructions, reference" [ngModel]="remarks()" (ngModelChange)="remarks.set($event)"></textarea>
                    </div>
                  </div>
                </div>
              </section>

              <!-- What happens -->
              <div class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[11.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-500/10 dark:text-amber-200">
                <p class="mb-1 flex items-center gap-1.5 font-extrabold"><span class="material-icons text-base">info</span>After you create the hold</p>
                <ul class="ml-6 list-disc space-y-0.5 font-medium">
                  <li>The container shows <b>On Hold</b> in Inventory and a red <b>{{ holdType() }}</b> banner on its page.</li>
                  <li>Moving and gating it out are blocked.</li>
                  <li>Only a customs officer can release it (Customs Holds or the container page).</li>
                </ul>
              </div>
            </div>

            <div class="flex items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
              <button type="button" (click)="store.close()"
                class="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">Cancel</button>
              <button type="submit" data-create-hold-submit
                class="flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-600 px-6 py-2 text-xs font-bold text-white shadow-xs transition-all hover:bg-red-700 active:scale-95">
                <span class="material-icons text-sm">lock</span>Create Hold
              </button>
            </div>
          </form>
        </div>
      }
      @case ('releaseHold') {
        <app-modal title="Release Hold" size="sm" (closed)="store.close()">
          <div class="flex flex-col items-center gap-3 text-center text-xs">
            <span class="material-icons text-4xl text-amber-500">warning</span>
            <p class="font-bold text-slate-800 dark:text-slate-100">Are you sure you want to release this hold?</p>
            <p>Hold Ref: <b>{{ holdRef() }}</b><br />Type: <b>{{ holdKind() }}</b></p>
            <label class="flex w-full flex-col gap-1.5 text-left">
              <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Release Note <span class="font-medium normal-case tracking-normal text-slate-400">(optional)</span></span>
              <textarea name="releaseNote" data-release-note rows="2" maxlength="500" [class]="field + ' !h-auto py-2 resize-none'" placeholder="e.g. Examination done, Out of Charge given" [ngModel]="releaseNote()" (ngModelChange)="releaseNote.set($event)"></textarea>
            </label>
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
  public readonly material = signal('');
  public readonly releaseNote = signal('');
  public readonly filterName = signal('');
  public readonly isDefault = signal(false);
  public readonly tried = signal(false);

  /** Common customs reasons, one click to fill Reason. */
  public readonly quickReasons = ['Examination required', 'Mis-declaration suspected', 'Documents pending (BOE)', 'Duty unpaid', 'Restricted / prohibited goods check'];
  /** Container facts shown in Create Hold, so the officer is sure it is the right box. */
  public readonly info = computed<[string, string][]>(() => {
    const c = this.container();
    if (!c) return [];
    return [
      ['Size / Type', c.sizeType || '—'],
      ['Shipping Line', c.line || '—'],
      ['Location', this.slot() || '—'],
      ['Days in Yard', c.daysInYard != null ? String(c.daysInYard) : '—'],
      ['Gate In', this.gateIn() || '—'],
      ['Customer', c.customerName || '—'],
      ['CHA', c.cha || '—'],
      ['Cargo', c.cargoType || c.fullEmpty || '—'],
    ];
  });
  public readonly activeCount = computed(() => {
    const c = this.container();
    return c ? this.store.activeHolds(c).length : 0;
  });

  /** Create Hold opens as a Customs Hold with the container's cargo as the material. */
  private readonly prefill = effect(() => {
    const d = this.store.dialog();
    if (d?.kind !== 'createHold') return;
    untracked(() => {
      this.holdType.set('Customs Hold');
      this.material.set(d.c.cargoDescription ?? '');
    });
  });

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
    this.store.createHold(c, this.holdType(), this.reason().trim(), this.remarks().trim(), this.material().trim());
    this.reset();
    this.store.close();
  }

  public releaseHold(): void {
    const c = this.container();
    if (c) this.store.releaseHold(c, this.holdRef(), this.releaseNote().trim());
    this.releaseNote.set('');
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
    this.material.set('');
    this.filterName.set('');
    this.isDefault.set(false);
    this.tried.set(false);
  }
}
