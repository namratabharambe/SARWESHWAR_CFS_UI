import { Component, ViewEncapsulation, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { OperatorStore } from './operator.store';

const NAV = [
  ['search', 'search', 'Search'],
  ['sync', 'sync', 'Updates'],
  ['history', 'history', 'History'],
];

/** Stacker Operator section inside the CFS shell: header with back arrow and Search / Sync / History icons, the page, and the shared modal. */
@Component({
  selector: 'app-operator-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  encapsulation: ViewEncapsulation.None,
  styleUrl: './operator.scss',
  template: `
    <div class="op flex flex-col gap-4">
      <header class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div class="flex items-center gap-3">
          @if (!atHome()) {
            <button type="button" (click)="back()" class="op-back" aria-label="Back" title="Back"><span class="material-icons">arrow_back</span></button>
          }
          <div>
          <h1 class="text-[28px] md:text-3xl font-black tracking-tight text-[#0f2851] dark:text-white leading-tight">Stacker Operator</h1>
          </div>
        </div>
        <div class="flex items-center gap-2">
          @for (n of nav; track n[0]) {
            <a [routerLink]="n[0]" routerLinkActive="on" class="op-icon" [attr.aria-label]="n[2]" [title]="n[2]"><span class="material-icons">{{ n[1] }}</span></a>
          }
        </div>
      </header>
      <router-outlet />

      @if (s.modal(); as m) {
        <div class="op-backdrop" (click)="s.closeModal()">
          <div [class]="'op-modal ' + m.tone" role="alertdialog" aria-modal="true" (click)="$event.stopPropagation()">
            <div class="ic"><span class="material-icons">{{ m.icon }}</span></div>
            <h2>{{ m.title }}</h2>
            <p>{{ m.body }}</p>
            <div class="acts">
              @for (a of m.actions; track a.label) {
                <button [class]="'op-btn block ' + (a.tone ?? 'primary')" (click)="s.closeModal(); a.run?.()">{{ a.label }}</button>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class OperatorLayoutComponent {
  readonly s = inject(OperatorStore);
  readonly nav = NAV;
  private readonly router = inject(Router);
  private readonly url = toSignal(this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map((e) => (e as NavigationEnd).urlAfterRedirects)), { initialValue: this.router.url });
  /** Path below /stacker-operator, e.g. ['task', 'TSK-1']. */
  private readonly parts = computed(() => this.url().split('?')[0].split('/').filter(Boolean).slice(1));
  readonly atHome = computed(() => this.parts().length === 0);

  /** Task and blocked screens go back to the task list, Stack Details to the 3D yard, everything else to Home. */
  back(): void {
    const [page] = this.parts();
    void this.router.navigate(['/stacker-operator', ...(page === 'task' || page === 'blocked' ? ['tasks'] : page === 'stack' ? ['twin'] : [])]);
  }
}
