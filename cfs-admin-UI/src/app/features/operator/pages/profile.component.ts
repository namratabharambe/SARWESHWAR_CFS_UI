import { ChangeDetectionStrategy, Component, DestroyRef, NgZone, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { OPERATOR } from '../operator.data';
import { OperatorStore } from '../operator.store';
import { AuthService } from 'core/services/auth/auth.service';
import { LOGOUT_WARNING, activeTask } from '../active-task';

/** Shift length used for "Remaining" and the ring. ponytail: fixed 8 h; read it from the roster when the API has one. */
const SHIFT_MS = 8 * 3_600_000;

/** Today's shift on this tablet: when it started, break time so far, the break running now, and whether it ended. */
interface Shift { day: string; start: number; breakMs: number; breakAt: number | null; ended: boolean }

const today = () => new Date().toDateString();
const dur = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * Screen 11: Break / Status. Live shift timers (started the first time the operator opens the module today, kept per
 * user on this tablet), Start / End Break with a running break timer, End Shift, and links to tasks, updates, history,
 * settings and logout.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-profile',
  imports: [RouterLink, TranslatePipe],
  template: `
    <div class="op-head"><a class="op-back" routerLink="/stacker-operator" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></a><h1 class="op-title">{{ 'OPERATOR.NAV_BREAK_STATUS' | translate }}</h1></div>

    <section class="hero op-card" [class.brk]="status().tone === 'orange'" [class.end]="status().tone === 'red'">
      <span class="avatar material-icons">{{ status().icon }}</span>
      <div class="who">
        <span class="op-label">{{ 'OPERATOR.CURRENT_STATUS' | translate }}</span>
        <h2>{{ status().text }}</h2>
        <span class="op-muted">{{ s.name() }} · {{ op.badge }} · {{ op.equipment }}</span>
        @if (onBreak()) {<p class="brk-timer"><span class="material-icons">timer</span>{{ 'OPERATOR.ON_BREAK_FOR' | translate }} <b>{{ breakNow() }}</b></p>}
      </div>
      <div class="ring" [style.--p]="pct() + '%'" [attr.aria-label]="pct() + '% ' + ('OPERATOR.OF_SHIFT' | translate)"><b>{{ pct() }}%</b><span>{{ 'OPERATOR.OF_SHIFT' | translate }}</span></div>
    </section>

    <div class="stats">
      @for (k of times(); track k.label) {
        <div class="op-card stat"><span class="material-icons" [style.color]="k.color">{{ k.icon }}</span><div><span class="op-label">{{ k.label }}</span><b>{{ k.value }}</b></div></div>
      }
    </div>

    @if (!shift().ended) {
      <div class="main-acts">
        <button class="big" [class.resume]="onBreak()" (click)="toggle()">
          <span class="material-icons">{{ onBreak() ? 'play_arrow' : 'free_breakfast' }}</span>
          <span><b>{{ (onBreak() ? 'OPERATOR.END_BREAK' : 'OPERATOR.START_BREAK') | translate }}</b><span class="sub">{{ (onBreak() ? 'OPERATOR.END_BREAK_SUB' : 'OPERATOR.START_BREAK_SUB') | translate }}</span></span>
        </button>
        <button class="big warn" (click)="endShift()"><span class="material-icons">logout</span><span><b>{{ 'OPERATOR.END_SHIFT' | translate }}</b><span class="sub">{{ 'OPERATOR.END_SHIFT_SUB' | translate }}</span></span></button>
      </div>
    }

    <div class="acts">
      <a class="act" routerLink="/stacker-operator/tasks"><span class="material-icons">assignment</span><b>{{ 'OPERATOR.MY_TASKS' | translate }}</b><small>{{ s.pending().length }} {{ 'OPERATOR.PENDING_LOWER' | translate }}</small></a>
      <a class="act" routerLink="/stacker-operator/sync"><span class="material-icons">sync</span><b>{{ 'OPERATOR.OFFLINE_UPDATES' | translate }}</b><small>{{ (s.online() ? 'ALERTS.STATUS_ONLINE' : 'ALERTS.STATUS_OFFLINE') | translate }}</small></a>
      <a class="act" routerLink="/stacker-operator/history"><span class="material-icons">history</span><b>{{ 'OPERATOR.HISTORY_TITLE' | translate }}</b><small>{{ 'OPERATOR.MOVES_AND_SCANS' | translate }}</small></a>
      <a class="act" routerLink="/stacker-operator/settings"><span class="material-icons">settings</span><b>{{ 'SHELL.SETTINGS' | translate }}</b><small>{{ 'OPERATOR.SCREEN_OPTIONS' | translate }}</small></a>
      <button class="act bad" (click)="logout()"><span class="material-icons">power_settings_new</span><b>{{ 'OPERATOR.LOGOUT' | translate }}</b><small>{{ 'OPERATOR.PAUSE_SHIFT_EXIT' | translate }}</small></button>
    </div>
  `,
  styles: `
    .hero { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 12px; border-left: 6px solid var(--green); }
    .hero.brk { border-left-color: var(--orange); } .hero.end { border-left-color: var(--red); }
    .avatar { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 32px; color: #fff; background: var(--green); }
    .brk .avatar { background: var(--orange); } .end .avatar { background: var(--red); }
    .who { flex: 1; min-width: 180px; } .who h2 { font-size: 26px; font-weight: 900; margin: 2px 0; color: var(--head); }
    .brk-timer { display: inline-flex; align-items: center; gap: 6px; margin-top: 6px !important; padding: 4px 12px; border-radius: 999px; background: rgba(217, 119, 6, .12); color: var(--orange); font-size: 14px; font-weight: 600; }
    .brk-timer .material-icons { font-size: 18px; } .brk-timer b { font-variant-numeric: tabular-nums; }
    .ring { --p: 0%; width: 88px; height: 88px; border-radius: 50%; display: grid; place-content: center; text-align: center; background: radial-gradient(closest-side, var(--card) 76%, transparent 78%), conic-gradient(var(--blue) var(--p), var(--inset) 0); transition: --p .4s; }
    .ring b { font-size: 19px; color: var(--head); } .ring span { font-size: 10px; color: var(--muted); }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    @media (min-width: 900px) { .stats { grid-template-columns: repeat(4, 1fr); } }
    .stat { display: flex; align-items: center; gap: 12px; } .stat .material-icons { font-size: 28px; }
    .stat b { display: block; font-size: 19px; color: var(--head); margin-top: 2px; font-variant-numeric: tabular-nums; }
    .main-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
    .big { display: flex; align-items: center; justify-content: center; gap: 14px; min-height: 76px; padding: 12px 18px; border-radius: 14px; border: 0; cursor: pointer; text-align: left; color: #fff; background: var(--orange); font: inherit; box-shadow: 0 4px 14px -4px rgba(0, 0, 0, .3); transition: transform .1s, filter .15s; }
    .big:hover { filter: brightness(1.05); } .big:active { transform: scale(.98); }
    .big.resume { background: var(--green); } .big.warn { background: #0f2851; }
    .big .material-icons { font-size: 34px; } .big b { display: block; font-size: 18px; }
    /* Not <small>: the app styles every <small> grey (!important), unreadable on these coloured buttons */
    .big .sub { display: block; margin-top: 2px; font-size: 14px; font-weight: 500; color: rgba(255, 255, 255, .92); }
    .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (min-width: 900px) { .acts { grid-template-columns: repeat(5, 1fr); } }
    .act { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 16px 10px; border-radius: 14px; border: 1px solid var(--line); background: var(--card); color: var(--text); cursor: pointer; text-decoration: none; font: inherit; transition: border-color .15s; }
    .act .material-icons { font-size: 28px; color: var(--blue); } .act b { color: var(--head); font-size: 15px; } .act small { color: var(--muted); font-size: 12px; }
    .act.bad .material-icons { color: var(--red); } .act:hover { border-color: var(--blue); }
  `,
})
export class ProfileComponent {
  readonly s = inject(OperatorStore);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(LocalizationService);
  readonly op = OPERATOR;

  private readonly storeKey = `op-shift:${this.s.key()}`;
  /** Today's shift, restored from this tablet; a new day (or none saved) starts now. */
  readonly shift = signal<Shift>(this.load());
  /** Ticks every second (the break timer shows seconds). */
  readonly now = signal(Date.now());

  constructor() {
    // Restore the break / ended state into the operator store (the task screens read it from there).
    this.s.duty.set(this.shift().breakAt ? 'On Break' : 'On Duty');
    if (this.shift().ended) this.s.shiftEnded.set(true);
    const ngZone = inject(NgZone);
    const id = ngZone.runOutsideAngular(() =>
      setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        ngZone.run(() => this.now.set(Date.now()));
      }, 1000),
    );
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  readonly onBreak = computed(() => !!this.shift().breakAt);
  private readonly breakTotal = computed(() => this.shift().breakMs + (this.shift().breakAt ? this.now() - this.shift().breakAt! : 0));
  readonly breakNow = computed(() => {
    const ms = this.shift().breakAt ? this.now() - this.shift().breakAt! : 0;
    const sec = Math.floor(ms / 1000);
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  });
  private readonly elapsed = computed(() => this.now() - this.shift().start);
  readonly pct = computed(() => Math.min(100, Math.round((this.elapsed() / SHIFT_MS) * 100)));
  readonly times = computed(() => [
    { label: this.i18n.translate('OPERATOR.SHIFT_START'), value: clock(this.shift().start), icon: 'schedule', color: 'var(--blue)' },
    { label: this.i18n.translate('OPERATOR.ELAPSED'), value: dur(this.elapsed()), icon: 'timer', color: 'var(--green)' },
    { label: this.i18n.translate('OPERATOR.BREAK_TIME'), value: dur(this.breakTotal()), icon: 'free_breakfast', color: 'var(--orange)' },
    { label: this.i18n.translate('OPERATOR.REMAINING'), value: dur(SHIFT_MS - this.elapsed()), icon: 'hourglass_bottom', color: '#7c3aed' },
  ]);
  readonly status = computed(() =>
    this.shift().ended
      ? { text: this.i18n.translate('OPERATOR.SHIFT_ENDED'), icon: 'nights_stay', tone: 'red' }
      : this.onBreak()
        ? { text: this.i18n.translate('OPERATOR.ON_BREAK'), icon: 'free_breakfast', tone: 'orange' }
        : { text: this.i18n.translate('OPERATOR.ON_DUTY'), icon: 'engineering', tone: 'green' },
  );

  toggle(): void {
    const t = Date.now();
    const sh = this.shift();
    this.save(sh.breakAt ? { ...sh, breakMs: sh.breakMs + (t - sh.breakAt), breakAt: null } : { ...sh, breakAt: t });
    this.s.duty.set(this.onBreak() ? 'On Break' : 'On Duty');
    this.s.say(this.i18n.translate(this.onBreak() ? 'OPERATOR.ON_BREAK_TOAST' : 'OPERATOR.BACK_ON_DUTY_TOAST'), 'info');
  }

  endShift(): void {
    this.s.confirm({ icon: 'logout', tone: 'warn', title: this.i18n.translate('OPERATOR.END_SHIFT_CONFIRM_TITLE'), body: this.i18n.translate('OPERATOR.END_SHIFT_CONFIRM_BODY'), actions: [{ label: this.i18n.translate('OPERATOR.END_SHIFT'), tone: 'danger', run: () => {
      const sh = this.shift();
      this.save({ ...sh, ended: true, breakMs: sh.breakMs + (sh.breakAt ? Date.now() - sh.breakAt : 0), breakAt: null });
      this.s.duty.set('On Duty');
      this.s.shiftEnded.set(true);
      this.s.say(this.i18n.translate('OPERATOR.SHIFT_ENDED_TOAST'), 'info');
    } }, { label: this.i18n.translate('COMMON.CANCEL'), tone: 'ghost' }] });
  }

  /** Signs out; warns first when a started task is not finished (it reopens at the same step on the next login). */
  logout(): void {
    const open = activeTask(this.s.key());
    this.s.confirm({ icon: open ? 'warning' : 'logout', tone: 'warn', title: this.i18n.translate('OPERATOR.LOGOUT_CONFIRM_TITLE'), body: open ? `${this.i18n.translate('OPERATOR.LOGOUT_OPEN_TASK_WARNING')} (${open})` : this.i18n.translate('OPERATOR.SIGN_OUT_MSG'), actions: [{ label: this.i18n.translate('COMMON.OK'), tone: 'danger', run: () => this.auth.logout() }, { label: this.i18n.translate('COMMON.CANCEL'), tone: 'ghost' }] });
  }

  private load(): Shift {
    try {
      const v = JSON.parse(localStorage.getItem(this.storeKey) ?? 'null') as Shift | null;
      if (v && v.day === today()) return v;
    } catch { /* bad data: start fresh */ }
    const fresh: Shift = { day: today(), start: Date.now(), breakMs: 0, breakAt: null, ended: false };
    localStorage.setItem(this.storeKey, JSON.stringify(fresh));
    return fresh;
  }

  private save(v: Shift): void {
    this.shift.set(v);
    localStorage.setItem(this.storeKey, JSON.stringify(v));
  }
}
