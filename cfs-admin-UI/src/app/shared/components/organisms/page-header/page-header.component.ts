import { BackButtonComponent } from 'shared/components/atoms/back-button/back-button.component';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface BreadcrumbItem {
  label: string;
  url?: string;
}

@Component({
  selector: 'app-page-header',
  standalone: true,
  imports: [RouterLink, BackButtonComponent],
  templateUrl: './page-header.component.html',
  styleUrls: ['./page-header.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  public readonly breadcrumbs = input<BreadcrumbItem[]>([]);
  public readonly title = input.required<string>();
  public readonly subtitle = input<string>('');
  public readonly tag = input<string>('');
  /** Show a back arrow before the title; `backFallback` is used when there is no previous page. */
  public readonly back = input(false);
  public readonly backFallback = input('/admin');
  public readonly tagColor = input<'blue' | 'teal' | 'purple' | 'default'>('default');
  public readonly actionLabel = input<string>('');
  public readonly actionIcon = input<string>('add');
  public readonly action = output<void>();

  public onAction(): void {
    this.action.emit();
  }
}
