import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { TranslatePipe } from 'app/shared/pipes';

/**
 * Yard Map in the operator module: the real Yard Map module overview (search, filters, layers, full screen), compact
 * (panels start as icons), with Back first in its toolbar row.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-yard-map',
  imports: [YardMapComponent, TranslatePipe],
  template: `
    <app-yard-map class="op-full" [compact]="true">
      <button yardToolbarStart type="button" (click)="back()" class="op-back sm" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></button>
    </app-yard-map>
  `,
})
export class OpYardMapComponent {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  /** Previous screen when there is one in the app (as the operator header's Back), else operator Home. */
  back(): void {
    if ((history.state?.navigationId ?? 0) > 1) return this.location.back();
    void this.router.navigate(['/stacker-operator']);
  }
}
