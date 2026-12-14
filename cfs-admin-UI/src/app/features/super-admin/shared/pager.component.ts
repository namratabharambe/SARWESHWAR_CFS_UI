import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';

/** Record summary + page buttons + page-size select. Stateless: parent owns page and size. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-pager',
  imports: [TranslatePipe],
  template: `
    <footer class="foot">
      <span>{{ text() }}</span>
      <div class="pager">
        <button type="button" (click)="pageChange.emit(page() - 1)" [disabled]="page() === 1" [attr.aria-label]="'PAGINATION.PREVIOUS_PAGE' | translate">
          <span class="material-icons">chevron_left</span>
        </button>
        @for (p of pages(); track p) {
          <button type="button" [class.on]="p === page()" [attr.aria-current]="p === page() ? 'page' : null" (click)="pageChange.emit(p)">{{ p }}</button>
        }
        <button type="button" (click)="pageChange.emit(page() + 1)" [disabled]="page() === pageCount()" [attr.aria-label]="'PAGINATION.NEXT_PAGE' | translate">
          <span class="material-icons">chevron_right</span>
        </button>
        <select (change)="sizeChange.emit(+$any($event.target).value)" [attr.aria-label]="'PAGINATION.ROWS_PER_PAGE' | translate">
          @for (s of sizes(); track s) { <option [value]="s" [selected]="s === size()">{{ 'PAGINATION.PER_PAGE' | translate:{ count: s } }}</option> }
        </select>
      </div>
    </footer>
  `,
  styles: `
    .foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; font-size: 12px; color: var(--sa-muted); }
    .pager { display: flex; align-items: center; gap: 6px; }
    button { min-width: 30px; height: 30px; border: 1px solid var(--sa-border); border-radius: 6px; background: #fff; color: var(--sa-text); font: inherit; font-size: 12px; cursor: pointer; display: grid; place-items: center; padding: 0; }
    button .material-icons { font-size: 18px; }
    button.on { background: var(--sa-blue); border-color: var(--sa-blue); color: #fff; }
    button:disabled { opacity: 0.45; cursor: default; }
    button:focus-visible, select:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    select { margin-left: 6px; font: inherit; font-size: 12px; padding: 5px 8px; border: 1px solid var(--sa-border); border-radius: 6px; background: #fff; color: var(--sa-text); }
  `,
})
export class PagerComponent {
  readonly page = input.required<number>();
  readonly pageCount = input.required<number>();
  readonly size = input.required<number>();
  readonly sizes = input<number[]>([10, 25, 50]);
  readonly text = input('');
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();
  readonly pages = () => Array.from({ length: this.pageCount() }, (_, i) => i + 1);
}
