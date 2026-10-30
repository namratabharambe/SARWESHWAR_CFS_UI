import { ChangeDetectionStrategy, Component, input, output, ViewEncapsulation } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Frame for a report screen. Inside a domain page (tabs above) it shows only the filters and Export button; standalone
 * pages (catalog, builder, scheduled) pass `heading` and optionally `backLink` to get a title with a back arrow.
 */
@Component({
  selector: 'rp-page',
  standalone: true,
  imports: [RouterLink],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './rp-page.component.scss',
  template: `
    <div class="rp-page">
      <div class="rp-head">
        @if (heading()) {
          <div class="flex items-center gap-2">
            @if (backLink()) {
              <a class="rp-icon-btn" [routerLink]="backLink()" [attr.aria-label]="backLabel()" [title]="backLabel()"><span class="material-icons-outlined">arrow_back</span></a>
            }
            <h1 class="rp-title">{{ title() }}</h1>
          </div>
        } @else {
          <h2 class="sr-only">{{ title() }}</h2>
        }
        <div class="rp-filters">
          <ng-content select="[filters]" />
          @if (exportable()) {
            <button type="button" class="rp-btn accent" (click)="exported.emit()" title="Export this report as CSV">
              <span class="material-icons-outlined">download</span>Export
            </button>
          }
        </div>
      </div>
      <ng-content />
    </div>
  `,
})
export class RpPageComponent {
  public readonly title = input.required<string>();
  public readonly heading = input<boolean>(false);
  public readonly backLink = input<string>('');
  public readonly backLabel = input<string>('Back to all reports');
  public readonly exportable = input<boolean>(false);
  public readonly exported = output<void>();
}
