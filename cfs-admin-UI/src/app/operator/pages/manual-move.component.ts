import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { REASONS } from '../operator.data';
import { OperatorStore } from '../operator.store';

/** Screen 07: audited non-planned move; a reason code is mandatory. */
@Component({
  selector: 'op-manual-move',
  imports: [FormsModule],
  template: `
    <h1 class="op-title">Manual Move</h1>
    <p class="op-sub">Non-planned move. Every field except notes is required and the move is audited.</p>
    <form class="op-grid m2" (ngSubmit)="submit()">
      <div class="op-card">
        <label class="op-field"><span>Container No.</span>
          <div class="op-row" style="flex-wrap: nowrap">
            <input name="c" [(ngModel)]="container" placeholder="e.g. GESU1234567" autocomplete="off" required style="text-transform: uppercase" />
            <button type="button" class="op-btn ghost" aria-label="Scan" (click)="container = 'GESU1234567'"><span class="material-icons">qr_code_scanner</span></button>
          </div>
        </label>
        <label class="op-field"><span>Move From (block / row / slot)</span><input name="f" [(ngModel)]="from" placeholder="Block A-12, Row 3, Slot 5" required /></label>
        <label class="op-field"><span>Move To (block / row / slot)</span><input name="t" [(ngModel)]="to" placeholder="Block C-03, Row 1, Slot 2" required /></label>
      </div>
      <div class="op-card">
        <fieldset class="reasons"><legend class="op-label">Reason (mandatory)</legend>
          @for (r of reasons; track r) { <label class="op-row"><input type="radio" name="r" [value]="r" [(ngModel)]="reason" /> {{ r }}</label> }
        </fieldset>
        <label class="op-field" style="margin-top: 12px"><span>Notes (optional)</span><textarea name="n" [(ngModel)]="notes" rows="3"></textarea></label>
      </div>
      <div style="grid-column: 1 / -1">
        <button class="op-btn green block" type="submit" [disabled]="!container.trim() || !from.trim() || !to.trim() || !reason()">Confirm Manual Move</button>
      </div>
    </form>
  `,
  styles: `
    fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: 4px; }
    .reasons label { min-height: 44px; } .reasons input { width: 22px; height: 22px; }
  `,
})
export class ManualMoveComponent {
  private readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  readonly reasons = REASONS;
  container = '';
  from = '';
  to = '';
  notes = '';
  readonly reason = signal('');

  submit(): void {
    this.s.logManual(this.container.trim().toUpperCase(), "40' Dry");
    this.s.confirm({ icon: 'check_circle', tone: 'ok', title: 'Manual Move Logged', body: `${this.container.toUpperCase()} moved to ${this.to}. Reason: ${this.reason()}.`, actions: [{ label: 'View History', run: () => void this.router.navigate(['/stacker-operator/history']) }, { label: 'Done', tone: 'ghost', run: () => void this.router.navigate(['/stacker-operator']) }] });
  }
}
