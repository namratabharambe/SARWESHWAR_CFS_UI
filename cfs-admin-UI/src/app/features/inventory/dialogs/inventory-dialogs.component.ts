import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { fmtDateTime, locationCode } from 'shared/types/inventory/inventory-view';
import { DOC_TYPES, HOLD_TYPES } from '../inventory-detail.data';
import { InventoryStoreService } from '../inventory-store.service';

const BTN = 'cursor-pointer rounded-lg px-4 py-2 text-xs font-bold transition-colors';
const GHOST = `${BTN} border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200`;
const YELLOW = `${BTN} bg-brand-accent text-brand-navy hover:bg-brand-accent-dark`;
const BLUE = `${BTN} bg-brand text-white hover:bg-brand-dark`;
const RED = `${BTN} bg-red-600 text-white hover:bg-red-700`;
const FIELD = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

/** Seeded pseudo QR so the card looks right in the demo. ponytail: not scannable; swap for a QR library when printing is real. */
function qrCells(text: string): boolean[][] {
  const n = 21;
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const finder = (r: number, c: number) => {
    const inBox = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      if (inBox(r0, c0)) {
        const dr = r - r0, dc = c - c0;
        return dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
      }
    }
    return null;
  };
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      const f = finder(r, c);
      if (f !== null) return f;
      h = Math.imul(h ^ (r * 31 + c), 2654435761) >>> 0;
      return (h & 8) === 8;
    }),
  );
}

/** The transactional dialogs of Screens 10-12. Hosted once per page; driven by InventoryStoreService.dialog. */
@Component({
  selector: 'app-inventory-dialogs',
  standalone: true,
  imports: [FormsModule, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.toast()) {
      <div class="fixed bottom-5 right-5 z-[90] flex items-center gap-2 rounded-xl bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl dark:bg-white/95 dark:text-slate-900" role="status">
        <span class="material-icons text-base text-emerald-400">check_circle</span>{{ store.toast() }}
      </div>
    }

    @switch (store.dialog()?.kind) {
      @case ('createHold') {
        <app-modal title="Create Hold" size="sm" (closed)="store.close()">
          <form class="flex flex-col gap-3 text-xs font-bold" (ngSubmit)="createHold()">
            <label class="flex flex-col gap-1">Hold Type
              <select name="type" [class]="field" [ngModel]="holdType()" (ngModelChange)="holdType.set($event)">
                @for (t of holdTypes; track t) {<option>{{ t }}</option>}
              </select>
            </label>
            <label class="flex flex-col gap-1">Reason
              <textarea name="reason" rows="2" [class]="field + ' !h-auto py-2'" placeholder="Enter reason for hold" [ngModel]="reason()" (ngModelChange)="reason.set($event)"></textarea>
              @if (tried() && !reason().trim()) {<span class="font-semibold text-red-600">Reason is required.</span>}
            </label>
            <label class="flex flex-col gap-1">Remarks (Optional)
              <input name="remarks" [class]="field" [ngModel]="remarks()" (ngModelChange)="remarks.set($event)" />
            </label>
            <div class="flex justify-end gap-2"><button type="button" [class]="ghost" (click)="store.close()">Cancel</button><button type="submit" [class]="yellow">Create Hold</button></div>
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
        <app-modal title="Print Container Card" size="sm" (closed)="store.close()">
          @if (container(); as c) {
            <div class="flex items-center gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
              <div class="flex flex-col gap-1 text-xs">
                <span class="text-sm font-black text-brand-navy dark:text-white">Prosper <span class="text-amber-500">SmartYard</span></span>
                <span class="text-base font-black tracking-wide">{{ c.containerNo }}</span>
                <span>{{ c.sizeType }} · {{ c.cargoType ?? 'Import' }}</span>
                <span>Gate-in {{ gateIn() }}</span>
                <span>Location · Yard <b>{{ slot() }}</b></span>
              </div>
              <svg viewBox="0 0 21 21" class="h-24 w-24 shrink-0" shape-rendering="crispEdges" role="img" aria-label="QR code (demo)">
                @for (row of qr(); track $index; let r = $index) {
                  @for (on of row; track $index; let col = $index) {
                    @if (on) {<rect [attr.x]="col" [attr.y]="r" width="1" height="1" fill="currentColor" />}
                  }
                }
              </svg>
            </div>
            <p class="mt-1 text-[10px] text-slate-400">QR is a placeholder (demo).</p>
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
  public readonly qr = computed(() => qrCells(this.container()?.containerNo ?? ''));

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

  public print(): void {
    window.print();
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
