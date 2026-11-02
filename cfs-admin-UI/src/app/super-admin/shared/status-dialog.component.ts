import { Component, OnInit, input, output, signal } from '@angular/core';
import { ModalComponent } from './modal.component';

/** "Manage Status": pick one of the allowed statuses from a dropdown and save. */
@Component({
  selector: 'app-sa-status-dialog',
  imports: [ModalComponent],
  template: `
    <app-sa-modal title="Manage Status" [subtitle]="name()" [width]="420" (closed)="cancelled.emit()">
      <label for="sd-status">Status</label>
      <select id="sd-status" [value]="value()" (change)="value.set($any($event.target).value)">
        @for (o of options(); track o) { <option [value]="o">{{ o }}</option> }
      </select>
      <ng-container footer>
        <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
        <button type="button" class="btn btn--primary" [disabled]="value() === current()" (click)="saved.emit(value())">Save Status</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    label { display: block; font-size: 12px; font-weight: 600; color: var(--sa-muted); margin-bottom: 4px; }
    select { width: 100%; font: inherit; font-size: 14px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; }
    select:focus-visible { outline: 2px solid var(--sa-blue); }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class StatusDialogComponent implements OnInit {
  readonly name = input('');
  readonly current = input('');
  readonly options = input<string[]>([]);
  readonly saved = output<string>();
  readonly cancelled = output<void>();
  readonly value = signal('');
  ngOnInit(): void { this.value.set(this.current()); }
}
