import { Component, input, model } from '@angular/core';

/** Breadcrumb + title + subtitle, with an optional date-range select and a projected actions slot on the right. */
@Component({
  selector: 'app-sa-page-header',
  template: `
    <nav class="crumbs" aria-label="Breadcrumb">
      @for (c of crumbs(); track c; let last = $last) {
        @if (last) { <strong>{{ c }}</strong> } @else { {{ c }} / }
      }
    </nav>
    <div class="head">
      <div>
        <h1>{{ title() }}</h1>
        <p>{{ subtitle() }}</p>
      </div>
      <div class="actions">
        @if (ranges().length) {
          <label class="range">
            <span class="material-icons-outlined">calendar_today</span>
            <select (change)="range.set($any($event.target).value)" aria-label="Date range">
              @for (r of ranges(); track r) {
                <option [value]="r" [selected]="r === range()">{{ r }}</option>
              }
            </select>
          </label>
        }
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    .crumbs { font-size: 12px; color: var(--sa-muted); margin-bottom: 8px; strong { color: var(--sa-text); font-weight: 600; } }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 24px; }
    p { margin: 4px 0 0; font-size: 13px; color: var(--sa-muted); }
    .actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .range { display: flex; align-items: center; gap: 8px; padding: 6px 10px; background: #fff; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-muted);
      .material-icons-outlined { font-size: 18px; }
      select { border: 0; background: none; font: inherit; font-size: 13px; color: var(--sa-text); cursor: pointer; }
      &:focus-within { outline: 2px solid var(--sa-blue); } }
  `,
})
export class PageHeaderComponent {
  readonly crumbs = input.required<string[]>();
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly ranges = input<string[]>([]);
  readonly range = model('');
}
