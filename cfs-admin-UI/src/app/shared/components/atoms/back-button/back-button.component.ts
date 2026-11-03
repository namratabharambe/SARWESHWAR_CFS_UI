import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

/** Back arrow: returns to the previous page; with no in-app history it goes to `fallback`. */
@Component({
  selector: 'app-back-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      (click)="back()"
      title="Back"
      aria-label="Back"
      class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200 dark:hover:bg-slate-800">
      <span class="material-icons text-xl">arrow_back</span>
    </button>
  `,
})
export class BackButtonComponent {
  public readonly fallback = input('/admin');
  private readonly location = inject(Location);
  private readonly router = inject(Router);

  public back(): void {
    // Angular stamps history.state.navigationId; > 1 means we navigated here from another page of the app.
    if ((history.state?.navigationId ?? 0) > 1) this.location.back();
    else this.router.navigateByUrl(this.fallback());
  }
}
