import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from './modal.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-confirm',
  imports: [ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal [title]="title()" [width]="440" (closed)="cancelled.emit()">
      <p class="msg">{{ message() }}</p>
      <ng-container footer>
        <button type="button" class="btn" (click)="cancelled.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="button" class="btn" [class.btn--danger]="danger()" [class.btn--primary]="!danger()" (click)="confirmed.emit()">
          {{ confirmLabel() || ('COMMON.CONFIRM' | translate) }}
        </button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .msg { margin: 0; font-size: 14px; line-height: 1.5; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn--danger { background: var(--sa-error); border-color: var(--sa-error); color: #fff; }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class ConfirmDialogComponent {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('');
  readonly danger = input(false);
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
}
