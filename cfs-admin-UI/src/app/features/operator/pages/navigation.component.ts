import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { Task } from 'app/features/tasks/task-store';
import { OperatorStore } from '../operator.store';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from 'shared/pipes';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { MapFullscreenComponent } from 'app/shared/components/atoms/map-fullscreen/map-fullscreen.component';

/** Screen 13: full-bleed live turn-by-turn navigation (best in landscape). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-navigation',
  imports: [YardMapComponent, RouterLink, MapFullscreenComponent, TranslatePipe],
  template: `
    <div class="nav" #box>
      <app-yard-map />
      <app-map-fullscreen [target]="box" />
      <div class="top op-card op-row op-between">
        @if (first(); as t) { <span><b>{{ 'OPERATOR.NEXT_TASK' | translate }}</b> · <span class="op-mono">{{ t.container }}</span> &middot; {{ slot(t.source, t.containerSize) }} &rarr; {{ slot(t.dest, t.containerSize) }}</span> } @else { <span class="op-muted">{{ 'OPERATOR.NO_OPEN_TASKS' | translate }}</span> }
        <span class="op-chip orange">{{ 'OPERATOR.ETA_LABEL' | translate }} 2 min · 120 m</span>
        @if (first(); as t) { <a class="op-btn ghost" [routerLink]="['/stacker-operator/task', t.id]">{{ 'OPERATOR.OPEN_TASK' | translate }}</a> }
      </div>
      <div class="bar">
        <span class="material-icons">turn_right</span>
        <span><b>120 m {{ 'OPERATOR.AHEAD_LOWER' | translate }}</b><br />{{ 'OPERATOR.FOLLOW_ROUTE_PICKUP' | translate }} {{ first()?.source }}</span>
        <span class="op-chip red"><span class="material-icons" style="font-size:14px">warning</span>{{ 'OPERATOR.SAFETY_ZONE_KEEP_CLEAR' | translate }}</span>
        <span class="op-spacer" style="flex:1"></span><span>{{ 'OPERATOR.ETA_LABEL' | translate }} 2 min</span>
      </div>
    </div>
  `,
  styles: `
    .nav { position: relative; height: calc(100dvh - 230px); min-height: 420px; }
    .top { position: absolute; left: 70px; right: 230px; top: 12px; z-index: 500; background: var(--card); padding: 8px 12px; }
    .top .op-btn { min-height: 40px; }
    .bar { position: absolute; z-index: 500; left: 12px; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; background: var(--blue); border-radius: 14px; padding: 12px 16px; font-size: 16px; }
    .bar .material-icons { font-size: 36px; }
    @media (min-width: 1024px) { .nav { height: calc(100dvh - 230px); } }
  `,
})
export class NavigationComponent {
  readonly slot = slotLabel;
  private readonly s = inject(OperatorStore);
  readonly first = (): Task | undefined => this.s.pending()[0];
}
