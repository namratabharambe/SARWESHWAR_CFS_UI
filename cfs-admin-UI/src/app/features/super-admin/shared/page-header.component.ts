import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';

/** Breadcrumb + title + subtitle, with a projected actions slot on the right. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-page-header',
  imports: [TranslatePipe],
  template: `
    <nav class="crumbs" [attr.aria-label]="'SUPER_ADMIN.BREADCRUMB' | translate">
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
  `,
})
export class PageHeaderComponent {
  readonly crumbs = input.required<string[]>();
  readonly title = input.required<string>();
  readonly subtitle = input('');
}
