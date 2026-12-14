import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type Tone = 'blue' | 'green' | 'gold' | 'red' | 'orange' | 'purple' | 'neutral';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-stat-card',
  template: `
    <article class="sc">
      <span class="sc__icon sc__icon--{{ tone() }}"><span class="material-icons-outlined">{{ icon() }}</span></span>
      <div class="sc__body">
        <span class="sc__label">{{ label() }}</span>
        <strong class="sc__value">{{ value() }}@if (unit()) {<small> {{ unit() }}</small>}</strong>
        <span class="sc__sub sc__sub--{{ subTone() }}">{{ sub() }}</span>
      </div>
    </article>
  `,
  styles: `
    .sc { display: flex; gap: 14px; align-items: center; height: 100%; box-sizing: border-box; padding: 16px; background: var(--sa-card); border: 1px solid var(--sa-border); border-radius: var(--sa-radius); box-shadow: var(--sa-shadow); }
    .sc__icon { flex-shrink: 0; width: 48px; height: 48px; border-radius: 12px; display: grid; place-items: center; .material-icons-outlined { font-size: 26px; } }
    .sc__icon--blue { background: #e6f0fa; color: var(--sa-blue); }
    .sc__icon--green { background: #e3f6ee; color: var(--sa-success); }
    .sc__icon--gold { background: #fff6d6; color: #b58900; }
    .sc__icon--red { background: #fdeaea; color: var(--sa-error); }
    .sc__icon--orange { background: #fff0d9; color: #d97706; }
    .sc__icon--purple { background: #ece8fa; color: #5b44b5; }
    .sc__icon--neutral { background: #eef2f6; color: var(--sa-muted); }
    .sc__body { display: flex; flex-direction: column; min-width: 0; }
    .sc__label { font-size: 13px; color: var(--sa-muted); }
    .sc__value { font-size: 24px; line-height: 1.2; white-space: nowrap; small { font-size: 12px; font-weight: 500; color: var(--sa-muted); } }
    .sc__sub { font-size: 12px; }
    .sc__sub--green { color: var(--sa-success); }
    .sc__sub--neutral { color: var(--sa-muted); }
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly unit = input('');
  readonly sub = input('');
  readonly subTone = input<'green' | 'neutral'>('green');
  readonly icon = input.required<string>();
  readonly tone = input<Tone>('blue');
}
