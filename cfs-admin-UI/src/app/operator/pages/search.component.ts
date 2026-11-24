import { Component, computed, inject, signal } from '@angular/core';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { OpContainer } from '../operator.data';
import { OperatorStore, stamp } from '../operator.store';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { MapFullscreenComponent } from 'app/shared/components/map-fullscreen/map-fullscreen.component';

/** Screen 09: container search and locate with a map pin. */
@Component({
  selector: 'op-search',
  imports: [FormsModule, YardMapComponent, MapFullscreenComponent],
  template: `
    <h1 class="op-title">Container Search</h1>
    <label class="op-field"><span>Container number</span>
      <input type="search" [ngModel]="q()" (ngModelChange)="q.set($event)" placeholder="Type or scan a container no." autocomplete="off" style="text-transform: uppercase" />
    </label>
    <div class="op-grid m2">
      <div>
        <div class="op-row list">
          @for (c of results(); track c.id) {
            <button class="op-btn ghost" [class.sel]="c.id === pick().id" (click)="sel.set(c.id)">{{ c.id }}</button>
          } @empty { <p class="op-muted">No container found.</p> }
        </div>
        @if (pick(); as c) {
          <div class="op-card sum">
            <div class="op-row op-between"><b class="op-mono big">{{ c.id }}</b><span class="op-chip" [class]="'op-chip ' + (c.status === 'On Hold' ? 'red' : 'green')">{{ c.status }}</span></div>
            <p class="op-muted">{{ c.type }}</p>
            <p><span class="op-label">Current Location</span><br /><b>{{ c.loc }}</b></p>
            <p><span class="op-label">Last Move</span><br /><b>{{ c.lastMove }}</b> by {{ c.by }}</p>
            <p><span class="op-label">Next Task</span><br /><b>{{ c.next }}</b></p>
          </div>
        }
      </div>
      <div class="mapbox" #box><app-yard-map /><app-map-fullscreen [target]="box" /></div>
    </div>
  `,
  styles: `
    .list { margin-bottom: 12px; } .list .op-btn { min-height: 44px; font-size: 14px; } .sel { background: var(--blue) !important; }
    .sum { display: grid; gap: 10px; } .big { font-size: 20px; } .mapbox { position: relative; height: 640px; }
  `,
})
export class SearchComponent {
  readonly q = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
  readonly sel = signal('');
  private readonly s = inject(OperatorStore);
  /** One entry per container, from its latest task in the main Tasks module. */
  private readonly containers = computed<OpContainer[]>(() => this.s.tasks().map((t) => {
    const moved = t.status === 'Completed';
    return { id: t.container, type: t.type, status: t.status === 'On Hold' ? 'On Hold' : moved ? 'In Yard' : t.status, loc: slotLabel(moved ? t.dest : t.source, t.containerSize), pos: '', lastMove: stamp(t.updated ?? t.created), by: t.operator, next: moved ? 'No pending task' : `${t.type} ${slotLabel(t.source, t.containerSize)} -> ${slotLabel(t.dest, t.containerSize)} (${t.id})` };
  }));
  readonly results = computed(() => this.containers().filter((c) => c.id.includes(this.q().trim().toUpperCase())).slice(0, 8));
  readonly pick = computed(() => this.results().find((c) => c.id === this.sel()) ?? this.results()[0]);
}
