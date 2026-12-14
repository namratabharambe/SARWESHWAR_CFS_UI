import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { OperatorStore, stamp } from '../operator.store';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { MapFullscreenComponent } from 'app/shared/components/atoms/map-fullscreen/map-fullscreen.component';
import { TranslatePipe } from 'app/shared/pipes';

interface Found { id: string; size: string; status: string; loc: string; lastMove: string; by: string; next: string }

/** Screen 09: container search and locate: search + quick select + details on the left, the yard map (pinned) on the right. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-search',
  imports: [FormsModule, RouterLink, YardMapComponent, MapFullscreenComponent, TranslatePipe],
  template: `
    <div class="wrap">
      <!-- Big search box across the full width, above the list and the map -->
      <section class="op-card find">
        <h2 class="h big"><span class="material-icons">search</span>{{ 'OPERATOR.SEARCH_CONTAINER' | translate }}</h2>
        <!-- Back to the Stacker Operator home, in one row with the search bar -->
        <div class="findrow">
          <a class="op-back" routerLink="/stacker-operator" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></a>
          <label class="sbox big"><span class="material-icons">search</span>
            <input type="search" [ngModel]="q()" (ngModelChange)="q.set($event); sel.set('')" [placeholder]="'OPERATOR.SEARCH_CONTAINER_PH' | translate" autocomplete="off" [attr.aria-label]="'TASKS.CONTAINER_NUMBER' | translate" />
          </label>
        </div>
      </section>
      <div class="side">

        <section class="op-card">
          <h2 class="h"><span class="material-icons">history</span>{{ (q().trim() ? 'OPERATOR.MATCHES' : 'OPERATOR.RECENT_QUICK_SELECT') | translate }}</h2>
          <div class="chips">
            @for (c of results(); track c.id) {
              <button type="button" class="chip" [class.on]="c.id === pick().id" (click)="sel.set(c.id)">{{ c.id }}</button>
            } @empty { <p class="op-muted">{{ 'OPERATOR.NO_CONTAINER_FOUND' | translate }}</p> }
          </div>
        </section>

        @if (pick(); as c) {
          <section class="op-card det">
            <div class="top"><b>{{ c.id }}</b>
              <span class="op-chip" [class.green]="c.status === 'In Yard'" [class.red]="c.status === 'On Hold'">
                @if (c.status === 'In Yard') {<span class="material-icons" style="font-size:16px">check</span>}{{ statusLabel(c.status) }}</span>
            </div>
            <div class="grid">
              <div><span class="material-icons">location_on</span><p><span class="op-label">{{ 'OPERATOR.CURRENT_LOCATION' | translate }}</span><b>{{ c.loc }}</b></p></div>
              <div><span class="material-icons">view_week</span><p><span class="op-label">{{ 'OPERATOR.CONTAINER_SIZE' | translate }}</span><b>{{ c.size }}</b></p></div>
              <div><span class="material-icons">event</span><p><span class="op-label">{{ 'OPERATOR.LAST_MOVE' | translate }}</span><b>{{ c.lastMove }}</b><small>{{ 'OPERATOR.BY_AUTHOR' | translate:{ author: c.by || '--' } }}</small></p></div>
              <div><span class="material-icons">assignment</span><p><span class="op-label">{{ 'OPERATOR.NEXT_TASK' | translate }}</span><b>{{ c.next }}</b></p></div>
            </div>
            @if (located() === false) { <p class="op-muted miss">{{ 'OPERATOR.NOT_ON_YARD_MAP' | translate }}</p> }
          </section>
        }
      </div>

      <div class="mapbox" #box><app-yard-map /><app-map-fullscreen [target]="box" /></div>
    </div>
  `,
  styles: `
    /* Two columns down to the bottom bar (64px top bar, bottom-bar room, shell zoom 0.88; no header row here); one column on phones. */
    .wrap { display: grid; gap: 14px; grid-template-columns: 1fr; }
    @media (min-width: 900px) { .wrap { grid-template-columns: minmax(320px, 38%) 1fr; grid-template-rows: auto minmax(0, 1fr); height: calc(100dvh / 0.88 - 190px); min-height: 560px; } }
    .find { grid-column: 1 / -1; }
    .findrow { display: flex; align-items: center; gap: 10px; }
    .findrow .op-back { flex: none; } .findrow .sbox { flex: 1; min-width: 0; }
    .h.big { font-size: 26px; gap: 12px; } .h.big .material-icons { font-size: 32px; }
    .sbox.big { padding: 0 18px; border-width: 2px; border-radius: 14px; }
    .sbox.big .material-icons { font-size: 30px; }
    .sbox.big input { min-height: 68px; font-size: 22px; font-weight: 600; letter-spacing: 0.5px; }
    .side { display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow-y: auto; }
    .h { display: flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 800; color: var(--head); margin-bottom: 10px; }
    .h .material-icons { color: var(--muted); }
    .sbox { display: flex; align-items: center; gap: 8px; border: 1px solid var(--line); border-radius: 12px; padding: 0 12px; background: var(--card); }
    .sbox .material-icons { color: var(--muted); }
    .sbox input { flex: 1; min-height: 48px; border: 0; outline: 0; background: transparent; color: var(--text); font-size: 15px; text-transform: uppercase; }
    .sbox input::placeholder { text-transform: none; }
    .chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
    .chip { min-height: 44px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--text); font: 600 14px ui-monospace, Consolas, monospace; cursor: pointer; }
    .chip.on { background: var(--blue); border-color: var(--blue); color: #fff; }
    .det .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
    .det .top b { font: 900 22px ui-monospace, Consolas, monospace; color: var(--head); }
    .det .grid { display: grid; grid-template-columns: 1fr 1fr; }
    .det .grid > div { display: flex; gap: 10px; padding: 12px 8px; border-bottom: 1px solid var(--line); }
    .det .grid > div:nth-child(odd) { border-right: 1px solid var(--line); }
    .det .grid > div:nth-last-child(-n+2) { border-bottom: 0; }
    .det .grid .material-icons { color: var(--blue); }
    .det .grid p { display: grid; gap: 2px; min-width: 0; } .det .grid b { color: var(--head); word-break: break-word; } .det small { color: var(--muted); }
    .miss { margin-top: 8px; }
    .mapbox { position: relative; height: 100%; min-height: 420px; border-radius: 14px; overflow: hidden; }
  `,
})
export class SearchComponent {
  readonly q = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
  readonly sel = signal('');
  private readonly s = inject(OperatorStore);
  private readonly i18n = inject(LocalizationService);
  private readonly map = viewChild(YardMapComponent);
  /** One entry per container, from its latest task in the main Tasks module (newest first = the recent ones). */
  private readonly containers = computed<Found[]>(() => {
    const seen = new Set<string>();
    return [...this.s.tasks()]
      .sort((a, b) => (b.updated ?? b.created ?? 0) - (a.updated ?? a.created ?? 0))
      .filter((t) => !!t.container && !seen.has(t.container) && !!seen.add(t.container))
      .map((t) => {
        const moved = t.status === 'Completed';
        return {
          id: t.container, size: t.containerSize ? `${t.containerSize}'` : '--', status: t.status === 'On Hold' ? 'On Hold' : moved ? 'In Yard' : t.status,
          loc: slotLabel(moved ? t.dest : t.source, t.containerSize), lastMove: stamp(t.updated ?? t.created), by: t.operator,
          next: moved ? this.i18n.translate('OPERATOR.NO_PENDING_TASK') : `${t.type} ${slotLabel(t.source, t.containerSize)} -> ${slotLabel(t.dest, t.containerSize)} (${t.id})`,
        };
      });
  });

  statusLabel(status: string): string {
    if (status === 'In Yard') return this.i18n.translate('OPERATOR.IN_YARD');
    if (status === 'On Hold') return this.i18n.translate('TASKS.STATUS_ON_HOLD');
    return status;
  }
  readonly results = computed(() => this.containers().filter((c) => c.id.includes(this.q().trim().toUpperCase())).slice(0, 8));
  readonly pick = computed(() => this.results().find((c) => c.id === this.sel()) ?? this.results()[0]);
  /** Whether the picked container was found on the map (null until the map has slots). */
  readonly located = signal<boolean | null>(null);

  /** Pin the picked container on the map; again once the map's slots arrive. */
  private readonly pin = effect(() => {
    const m = this.map(), c = this.pick();
    if (!m || !c || !m.allSlots().length) return;
    this.located.set(untracked(() => m.locateContainer(c.id, false)));
  });
}
