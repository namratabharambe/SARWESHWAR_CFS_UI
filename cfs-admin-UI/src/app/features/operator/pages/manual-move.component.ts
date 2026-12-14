import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { REASONS } from '../operator.data';
import { OperatorStore } from '../operator.store';

/** Reason tiles: [reason, icon]. */
const REASON_ICONS: Record<string, string> = {
  'Yard Reorganization': 'grid_view', 'Truck Missed': 'local_shipping', 'Damaged Container': 'report_problem',
  'Customer Request': 'support_agent', 'Equipment Positioning': 'precision_manufacturing', Other: 'more_horiz',
};
/** ISO 6346 shape: 4 letters + 7 digits. */
const ISO = /^[A-Z]{4}\d{7}$/;

/**
 * Screen 07: audited non-planned move in three steps (Container, From → To, Reason) that tick off as they are filled,
 * with a live summary above Confirm. A known container (from the Tasks module) fills its last location as Move From.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-manual-move',
  imports: [FormsModule, RouterLink, TranslatePipe],
  template: `
    <!-- Title on the left, the three steps centred in the same row -->
    <div class="mm-top">
      <div class="op-head"><a class="op-back" routerLink="/stacker-operator" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></a><h1 class="op-title">{{ 'TASKS.MANUAL_MOVE' | translate }}</h1></div>
      <ol class="mm-steps" [attr.aria-label]="'OPERATOR.PROGRESS_ARIA' | translate">
        @for (st of steps(); track st.n) {
          <li [class.done]="st.ok"><b>@if (st.ok) {<span class="material-icons">check</span>} @else {{{ st.n }}}</b>{{ st.label | translate }}</li>
        }
      </ol>
      <span aria-hidden="true"></span>
    </div>
    <p class="op-sub">{{ 'OPERATOR.MANUAL_MOVE_SUB' | translate }}</p>

    <form (ngSubmit)="submit()">
      <div class="mm-grid">
        <!-- 1. Container -->
        <section class="op-card mm-card" [class.ok]="containerOk()">
          <h2 class="mm-h"><span class="num">1</span>{{ 'COMMON.CONTAINER' | translate }}</h2>
          <div class="mm-input big" [class.valid]="containerOk()">
            <span class="material-icons">inventory_2</span>
            <input name="c" [ngModel]="container()" (ngModelChange)="setContainer($event)" (keydown.enter)="$event.preventDefault(); search()" placeholder="e.g. GESU1234567" autocomplete="off" maxlength="11" [attr.aria-label]="'COMMON.CONTAINER_NUMBER' | translate" />
            @if (container()) {<button type="button" class="mm-clear" (click)="setContainer('')" [attr.aria-label]="'TASKS.CLEAR_CONTAINER' | translate"><span class="material-icons">close</span></button>}
            <button type="button" class="mm-scan" (click)="search()" [attr.aria-label]="'TASKS.SEARCH_CONTAINER' | translate" [title]="'TASKS.SEARCH_CONTAINER' | translate"><span class="material-icons">search</span></button>
          </div>
          @if (container() && !containerOk()) {<p class="mm-hint warn"><span class="material-icons">info</span>{{ 'OPERATOR.ISO_FORMAT_HINT' | translate }}</p>}
          @if (known(); as k) {
            <p class="mm-hint ok"><span class="material-icons">check_circle</span>{{ 'OPERATOR.KNOWN_CONTAINER_LAST_AT' | translate }} <b>{{ k.loc }}</b></p>
          }
          @if (suggest().length) {
            <div class="mm-chips" [attr.aria-label]="'OPERATOR.MATCHING_CONTAINERS' | translate">
              @for (c of suggest(); track c.id) {<button type="button" class="mm-chip" (click)="setContainer(c.id)">{{ c.id }}</button>}
            </div>
          } @else if (searched() && container() && !known()) {
            <p class="mm-hint warn"><span class="material-icons">search_off</span>{{ 'OPERATOR.NO_CONTAINER_IN_TASKS_MOVE' | translate }}</p>
          }
        </section>

        <!-- 2. From -> To -->
        <section class="op-card mm-card" [class.ok]="!!from().trim() && !!to().trim()">
          <h2 class="mm-h"><span class="num">2</span>{{ 'OPERATOR.MOVE_STEP' | translate }}</h2>
          <div class="mm-route">
            <label class="mm-loc"><span class="op-label">{{ 'COMMON.FROM' | translate }}</span>
              <div class="mm-input"><span class="material-icons from">trip_origin</span>
                <input name="f" [ngModel]="from()" (ngModelChange)="from.set($event)" placeholder="e.g. A-12-3-1" autocomplete="off" />
              </div>
            </label>
            <button type="button" class="mm-swap" (click)="swap()" [disabled]="!from() && !to()" [title]="'OPERATOR.SWAP_FROM_TO' | translate" [attr.aria-label]="'OPERATOR.SWAP_FROM_TO' | translate"><span class="material-icons">swap_horiz</span></button>
            <label class="mm-loc"><span class="op-label">{{ 'COMMON.TO' | translate }}</span>
              <div class="mm-input"><span class="material-icons to">location_on</span>
                <input name="t" [ngModel]="to()" (ngModelChange)="to.set($event)" placeholder="e.g. C-3-1-2" autocomplete="off" />
              </div>
            </label>
          </div>
          @if (same()) {<p class="mm-hint warn"><span class="material-icons">info</span>{{ 'OPERATOR.SAME_FROM_TO_WARN' | translate }}</p>}
        </section>

        <!-- 3. Reason -->
        <section class="op-card mm-card wide" [class.ok]="!!reason()">
          <h2 class="mm-h"><span class="num">3</span>{{ 'COMMON.REASON' | translate }} <small>({{ 'OPERATOR.MANDATORY_LOWER' | translate }})</small></h2>
          <div class="mm-reasons" role="radiogroup" [attr.aria-label]="'COMMON.REASON' | translate">
            @for (r of reasons; track r) {
              <button type="button" role="radio" class="mm-reason" [class.on]="reason() === r" [attr.aria-checked]="reason() === r" (click)="reason.set(r)">
                <span class="material-icons">{{ icon(r) }}</span>{{ reasonKey(r) | translate }}
              </button>
            }
          </div>
          <label class="mm-notes"><span class="op-label">{{ 'COMMON.NOTES' | translate }} {{ (reason() === 'Other' ? 'OPERATOR.DESCRIBE_REASON_HINT' : 'OPERATOR.OPTIONAL_PAREN') | translate }}</span>
            <input name="n" [ngModel]="notes()" (ngModelChange)="notes.set($event)" [placeholder]="'OPERATOR.SUPERVISOR_NOTES_PLACEHOLDER' | translate" autocomplete="off" />
          </label>
        </section>
      </div>

      <!-- Live summary + actions -->
      <div class="op-card mm-sum">
        <div class="mm-line">
          <b class="mono">{{ container() || ('COMMON.CONTAINER' | translate) }}</b>
          <span class="mm-pill">{{ from() || ('COMMON.FROM' | translate) }}</span>
          <span class="material-icons arrow">east</span>
          <span class="mm-pill to">{{ to() || ('COMMON.TO' | translate) }}</span>
          @if (reason()) {<span class="op-chip">{{ reasonKey(reason()) | translate }}</span>}
        </div>
        <div class="mm-acts">
          <button type="button" class="op-btn ghost" (click)="reset()" [disabled]="!dirty()"><span class="material-icons">restart_alt</span>{{ 'COMMON.RESET' | translate }}</button>
          <button class="op-btn green" type="submit" [disabled]="!ready()"><span class="material-icons">check_circle</span>{{ 'OPERATOR.CONFIRM_MANUAL_MOVE' | translate }}</button>
        </div>
      </div>
    </form>
  `,
  styles: `
    .mm-top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; margin-bottom: 4px; }
    .mm-top .op-head { margin: 0; }
    @media (max-width: 899px) { .mm-top { grid-template-columns: 1fr; } }
    .mm-steps { list-style: none; margin: 0; padding: 0; display: flex; gap: 8px; flex-wrap: wrap; }
    .mm-steps li { display: flex; align-items: center; gap: 8px; padding: 6px 14px 6px 6px; border-radius: 999px; background: var(--inset); border: 1px solid var(--line); color: var(--muted); font-weight: 700; font-size: 14px; transition: all .2s; }
    .mm-steps b { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--card); border: 2px solid var(--line); font-size: 13px; }
    .mm-steps b .material-icons { font-size: 18px; }
    .mm-steps li.done { color: var(--head); border-color: var(--green); }
    .mm-steps li.done b { background: var(--green); border-color: var(--green); color: #fff; }

    .mm-grid { display: grid; gap: 12px; grid-template-columns: 1fr; }
    @media (min-width: 900px) { .mm-grid { grid-template-columns: 1fr 1fr; } .mm-card.wide { grid-column: 1 / -1; } }
    .mm-card { border-left: 4px solid var(--line); transition: border-color .2s; }
    .mm-card.ok { border-left-color: var(--green); }
    .mm-h { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 800; color: var(--head); margin-bottom: 12px; }
    .mm-h small { font-size: 12px; font-weight: 600; color: var(--muted); }
    .mm-h .num { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; background: #1d4ed8; color: #fff; font-size: 13px; }
    .mm-card.ok .mm-h .num { background: var(--green); }

    .mm-input { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 0 6px 0 12px; border: 1.5px solid var(--line); border-radius: 12px; background: var(--card); transition: border-color .15s, box-shadow .15s; }
    .mm-input.valid { border-color: var(--green); }
    .mm-input > .material-icons { color: var(--muted); }
    .mm-input .from { color: var(--blue); } .mm-input .to { color: var(--red); }
    .mm-input input { flex: 1; min-width: 0; height: 48px; border: 0; outline: 0; background: transparent; color: var(--text); font-size: 16px; font-weight: 600; text-transform: uppercase; }
    .mm-input input::placeholder { text-transform: none; font-weight: 500; color: var(--muted); }
    .mm-input.big input { font: 700 20px ui-monospace, Consolas, monospace; letter-spacing: 1px; }
    .mm-clear, .mm-scan { display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 10px; background: transparent; color: var(--muted); cursor: pointer; }
    .mm-clear:hover { background: var(--inset); }
    .mm-scan { background: #1d4ed8; color: #fff; }

    .mm-hint { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 13px; }
    .mm-hint .material-icons { font-size: 18px; }
    .mm-hint.ok { color: var(--green); } .mm-hint.warn { color: var(--orange); }
    .mm-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .mm-chip { min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--inset); color: var(--text); font: 600 13px ui-monospace, Consolas, monospace; cursor: pointer; }
    .mm-chip:hover { border-color: var(--blue); color: var(--blue); }

    .mm-route { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: end; gap: 8px; }
    .mm-loc .op-label { display: block; margin-bottom: 4px; }
    .mm-swap { margin-bottom: 6px; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line); background: var(--card); color: var(--blue); cursor: pointer; }
    .mm-swap:hover:not(:disabled) { border-color: var(--blue); }
    .mm-swap:disabled { opacity: .4; cursor: default; }

    .mm-reasons { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    @media (min-width: 900px) { .mm-reasons { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
    .mm-reason { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 64px; padding: 8px 6px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--inset); color: var(--text); font: 700 13px Inter, sans-serif; text-align: center; cursor: pointer; transition: all .15s; }
    .mm-reason .material-icons { font-size: 24px; color: var(--muted); }
    .mm-reason:hover { border-color: var(--blue); }
    .mm-reason.on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; box-shadow: 0 4px 12px -2px rgba(29, 78, 216, .45); }
    .mm-reason.on .material-icons { color: #fff; }
    .mm-notes { display: block; margin-top: 10px; } .mm-notes .op-label { display: block; margin-bottom: 4px; }
    .mm-notes input { width: 100%; height: 44px; border: 1.5px solid var(--line); border-radius: 12px; padding: 0 12px; background: var(--card); color: var(--text); font: 500 15px Inter, sans-serif; }
    .mm-notes input:focus { outline: 0; border-color: var(--blue); }

    /* Always in view: sticks just above the fixed bottom bar while the page scrolls */
    :host-context(.bar-off) .mm-sum { bottom: 72px; } /* bottom bar hidden: just above the Menu button */
    .mm-sum { position: sticky; bottom: 88px; z-index: 5; margin-top: 12px; box-shadow: 0 -4px 16px -6px rgba(0, 0, 0, .18); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .mm-line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
    .mm-line .mono { font: 700 17px ui-monospace, Consolas, monospace; color: var(--head); }
    .mm-pill { padding: 4px 12px; border-radius: 999px; background: var(--inset); border: 1px solid var(--line); font-weight: 700; font-size: 14px; color: var(--blue); }
    .mm-pill.to { color: var(--red); }
    .mm-line .arrow { color: var(--muted); }
    .mm-acts { display: flex; gap: 10px; }
    .mm-acts .op-btn { min-height: 52px; }
  `,
})
export class ManualMoveComponent {
  private readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);
  readonly reasons = REASONS;
  readonly container = signal('');
  readonly from = signal('');
  readonly to = signal('');
  readonly notes = signal('');
  readonly reason = signal('');

  /** Containers from the Tasks module with their last location (destination once completed, else the source). */
  private readonly containers = computed(() => {
    const seen = new Map<string, { id: string; loc: string }>();
    for (const t of [...this.s.tasks()].sort((a, b) => (b.updated ?? b.created ?? 0) - (a.updated ?? a.created ?? 0))) {
      if (t.container && !seen.has(t.container))
        seen.set(t.container, { id: t.container, loc: slotLabel(t.status === 'Completed' ? t.dest : t.source, t.containerSize) });
    }
    return [...seen.values()];
  });
  readonly containerOk = computed(() => ISO.test(this.container()));
  readonly known = computed(() => this.containers().find((c) => c.id === this.container()));
  /** Search pressed: matches show from the first character (else from three). */
  readonly searched = signal(false);
  /** Up to six matches (none when it is already an exact match). */
  readonly suggest = computed(() => {
    const q = this.container();
    return (this.searched() || q.length >= 3) && !this.known() ? this.containers().filter((c) => c.id.includes(q)).slice(0, 6) : [];
  });
  readonly same = computed(() => !!this.from().trim() && this.from().trim().toUpperCase() === this.to().trim().toUpperCase());
  readonly steps = computed(() => [
    { n: 1, label: 'COMMON.CONTAINER', ok: this.containerOk() },
    { n: 2, label: 'OPERATOR.FROM_TO', ok: !!this.from().trim() && !!this.to().trim() && !this.same() },
    { n: 3, label: 'COMMON.REASON', ok: !!this.reason() },
  ]);

  reasonKey(r: string): string {
    return `OPERATOR.REASON_${r.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  }
  readonly ready = computed(() => this.steps().every((x) => x.ok) && (this.reason() !== 'Other' || !!this.notes().trim()));
  readonly dirty = computed(() => !!(this.container() || this.from() || this.to() || this.reason() || this.notes()));

  icon(r: string): string {
    return REASON_ICONS[r] ?? 'label';
  }

  /** Search icon / Enter: shows the matching containers (an exact match fills Move From). */
  search(): void {
    this.searched.set(true);
    this.setContainer(this.container(), true);
  }

  /** Upper-case, no spaces; a known container fills Move From with its last location when From is still empty. */
  setContainer(v: string, keepSearch = false): void {
    if (!keepSearch) this.searched.set(false);
    this.container.set((v ?? '').replace(/\s+/g, '').toUpperCase());
    const k = this.known();
    if (k && !this.from().trim() && k.loc && k.loc !== '--') this.from.set(k.loc);
  }

  swap(): void {
    const f = this.from();
    this.from.set(this.to());
    this.to.set(f);
  }

  reset(): void {
    [this.container, this.from, this.to, this.notes, this.reason].forEach((x) => x.set(''));
  }

  submit(): void {
    if (!this.ready()) return;
    this.s.logManual(this.container(), "40' Dry");
    this.s.confirm({
      icon: 'check_circle',
      tone: 'ok',
      title: this.i18n.translate('OPERATOR.MANUAL_MOVE_LOGGED'),
      body: `${this.container()} ${this.i18n.translate('OPERATOR.MOVED_FROM')} ${this.from().trim()} ${this.i18n.translate('COMMON.TO_LOWER')} ${this.to().trim()}. ${this.i18n.translate('COMMON.REASON')}: ${this.i18n.translate(this.reasonKey(this.reason()))}.`,
      actions: [
        { label: this.i18n.translate('OPERATOR.VIEW_HISTORY'), run: () => void this.router.navigate(['/stacker-operator/history']) },
        { label: this.i18n.translate('COMMON.DONE'), tone: 'ghost', run: () => void this.router.navigate(['/stacker-operator']) },
      ],
    });
  }
}
