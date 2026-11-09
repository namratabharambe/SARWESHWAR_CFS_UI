import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HOLD_TYPES } from '../cha.data';
import { ChaStore } from '../cha.store';

/** Place Hold dialog. Pass `container` to fix the box (Container Detail); leave it empty to pick one (Holds page). */
@Component({
  selector: 'cha-place-hold',
  imports: [FormsModule],
  template: `
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Place hold" (click)="closed.emit()">
      <form class="dlg" style="text-align:left;display:grid;gap:12px" (click)="$event.stopPropagation()" (ngSubmit)="submit()">
        <h3 style="margin:0">Place Hold{{ container() ? ' on ' + container() : '' }}</h3>
        <p style="margin:0">A hold stops this container moving until it is released.</p>
        @if (!container()) {
          <label class="field" [class.field--err]="tried() && !box.trim()">Container No.
            <input name="box" [(ngModel)]="box" list="cha-hold-boxes" placeholder="Type or pick a container number" autocomplete="off" />
            <datalist id="cha-hold-boxes">@for (c of store.containers(); track c.no) { <option [value]="c.no"></option> }</datalist>
          </label>
        }
        <label class="field">Hold type<select name="type" [(ngModel)]="type">@for (t of types; track t) { <option>{{ t }}</option> }</select></label>
        <label class="field" [class.field--err]="tried() && !reason.trim()">Reason<input name="reason" [(ngModel)]="reason" maxlength="300" placeholder="e.g. Document pending" /></label>
        <label class="field">Remarks (optional)<textarea name="remarks" [(ngModel)]="remarks" maxlength="1000"></textarea></label>
        @if (error()) { <p role="alert" style="color:var(--sa-error)">{{ error() }}</p> }
        <div class="actions" style="margin:0">
          <button type="button" class="btn btn--o" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn btn--y" [disabled]="busy()">Place Hold</button>
        </div>
      </form>
    </div>
  `,
})
export class PlaceHoldComponent {
  readonly store = inject(ChaStore);
  readonly container = input('');
  readonly closed = output<void>();
  readonly types = HOLD_TYPES;
  readonly tried = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  box = '';
  type: string = HOLD_TYPES[0];
  reason = '';
  remarks = '';

  submit(): void {
    this.tried.set(true);
    const no = (this.container() || this.box).trim();
    if (!no || !this.reason.trim() || this.busy()) return;
    this.busy.set(true);
    this.store.placeHold(no, this.type, this.reason.trim(), this.remarks.trim()).subscribe((err) => {
      this.busy.set(false);
      if (err) this.error.set(err);
      else this.closed.emit();
    });
  }
}
