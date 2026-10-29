import { Component, input, model } from '@angular/core';

/** Card with a title and an optional native <select> range dropdown. Chart goes in as content. */
@Component({
  selector: 'app-sa-chart-card',
  template: `
    <section class="cc">
      <header>
        <h2>{{ title() }}</h2>
        @if (options().length) {
          <select [value]="range()" (change)="range.set($any($event.target).value)" [attr.aria-label]="title() + ' range'">
            @for (o of options(); track o) {
              <option [value]="o" [selected]="o === range()">{{ o }}</option>
            }
          </select>
        }
      </header>
      <ng-content />
    </section>
  `,
  styles: `
    .cc { height: 100%; box-sizing: border-box; padding: 16px; background: var(--sa-card); border: 1px solid var(--sa-border); border-radius: var(--sa-radius); box-shadow: var(--sa-shadow); }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 8px; }
    h2 { margin: 0; font-size: 15px; font-weight: 700; }
    select { font: inherit; font-size: 12px; color: var(--sa-text); padding: 5px 8px; border: 1px solid var(--sa-border); border-radius: 8px; background: #fff; cursor: pointer; }
    select:focus-visible { outline: 2px solid var(--sa-blue); }
  `,
})
export class ChartCardComponent {
  readonly title = input.required<string>();
  readonly options = input<string[]>([]);
  readonly range = model('');
}
