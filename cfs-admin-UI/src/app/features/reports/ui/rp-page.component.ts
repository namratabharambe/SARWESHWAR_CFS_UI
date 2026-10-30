import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Common frame for every report screen: title, breadcrumb back to the catalog, a filters slot, then the content. */
@Component({
  selector: 'rp-page',
  standalone: true,
  imports: [RouterLink],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rp-page.component.scss',
  template: `
    <div class="rp-page">
      <header class="rp-head">
        <div class="min-w-0">
          <h1 class="rp-title">{{ title() }}</h1>
          <nav class="rp-crumb" aria-label="Breadcrumb">
            <a routerLink="/reports">Reports</a><span aria-hidden="true">›</span><span>{{ title() }}</span>
          </nav>
          @if (module()) {
            <span class="rp-module">{{ module() }}</span>
          }
        </div>
        <div class="rp-filters"><ng-content select="[filters]" /></div>
      </header>
      <ng-content />
    </div>
  `,
})
export class RpPageComponent {
  public readonly title = input.required<string>();
  public readonly module = input<string>('');
}
