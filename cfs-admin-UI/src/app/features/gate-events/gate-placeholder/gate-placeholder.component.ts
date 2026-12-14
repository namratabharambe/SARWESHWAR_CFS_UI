import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from 'shared/pipes';

/**
 * Stand-in for a Gate Events page from PN120 board M09 that a later step builds.
 * Route data: title, board (section name on the board), when (build step/phase), back ({ label, link }).
 */
@Component({
  selector: 'app-gate-placeholder',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center gap-3 rounded-[14px] border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-[#111a2e]">
      <span class="rounded-full bg-brand-accent/25 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-navy dark:text-brand-accent">
        {{ 'GATE_EVENTS.COMING_IN' | translate }} {{ data['when'] }}
      </span>
      <h1 class="text-2xl font-black text-[#0f2851] dark:text-white">{{ data['title'] | translate }}</h1>
      <p class="max-w-md text-xs text-slate-500 dark:text-slate-400">
        {{ 'GATE_EVENTS.BOARD_M09' | translate }} · {{ data['board'] }}
        @if (visitId) { <br />{{ 'GATE_EVENTS.VISIT_LABEL' | translate }}: <span class="font-mono font-semibold">{{ visitId }}</span> }
      </p>
      @if (data['back']; as back) {
        <a [routerLink]="back.link" class="mt-2 rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-dark">
          ← {{ back.label | translate }}
        </a>
      }
    </div>
  `,
})
export class GatePlaceholderComponent {
  private readonly route = inject(ActivatedRoute);
  public readonly data = this.route.snapshot.data;
  public readonly visitId = this.route.snapshot.paramMap.get('visitId');
}
