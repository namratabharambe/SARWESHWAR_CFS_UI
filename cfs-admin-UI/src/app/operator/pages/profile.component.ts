import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OPERATOR } from '../operator.data';
import { OperatorStore } from '../operator.store';
import { AuthService } from 'core/auth/auth.service';
import { LOGOUT_WARNING, activeTask } from '../active-task';

/** Screen 11: Break / Status - operator status, shift timers and session controls. */
@Component({
  selector: 'op-profile',
  imports: [RouterLink],
  template: `
    <section class="hero op-card" [class.brk]="status().tone === 'orange'" [class.end]="status().tone === 'red'">
      <span class="avatar material-icons">{{ status().icon }}</span>
      <div class="who">
        <span class="op-label">Current status</span>
        <h1>{{ status().text }}</h1>
        <span class="op-muted">{{ s.name() }} · {{ op.badge }} · {{ op.equipment }}</span>
      </div>
      <div class="ring" [style.--p]="pct + '%'"><b>{{ pct }}%</b><span>of shift</span></div>
    </section>

    <div class="stats">
      @for (k of times; track k.label) {
        <div class="op-card stat"><span class="material-icons" [style.color]="k.color">{{ k.icon }}</span><div><span class="op-label">{{ k.label }}</span><b>{{ k.value }}</b></div></div>
      }
    </div>

    <div class="acts">
      @if (!s.shiftEnded()) {
        <button class="act" [class.on]="s.duty() !== 'On Duty'" (click)="toggle()">
          <span class="material-icons">{{ s.duty() === 'On Duty' ? 'free_breakfast' : 'play_arrow' }}</span>
          <b>{{ s.duty() === 'On Duty' ? 'Start Break' : 'End Break' }}</b>
          <small>{{ s.duty() === 'On Duty' ? 'Pause task assignment' : 'Resume task assignment' }}</small>
        </button>
        <button class="act warn" (click)="endShift()"><span class="material-icons">logout</span><b>End Shift</b><small>Close the shift</small></button>
      }
      <a class="act" routerLink="/stacker-operator/tasks"><span class="material-icons">assignment</span><b>My Tasks</b><small>{{ s.pending().length }} pending</small></a>
      <a class="act" routerLink="/stacker-operator/sync"><span class="material-icons">sync</span><b>Offline Updates</b><small>{{ s.online() ? 'Online' : 'Offline' }}</small></a>
      <button class="act bad" (click)="logout()"><span class="material-icons">power_settings_new</span><b>Logout</b><small>Pause shift &amp; exit</small></button>
    </div>
  `,
  styles: `
    .hero { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 14px; border-left: 6px solid var(--green, #12a150); }
    .hero.brk { border-left-color: #d97706; } .hero.end { border-left-color: #e5322d; }
    .avatar { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 32px; color: #fff; background: #12a150; }
    .brk .avatar { background: #d97706; } .end .avatar { background: #e5322d; }
    .who { flex: 1; min-width: 180px; } .who h1 { font-size: 26px; margin: 2px 0; color: var(--head); }
    .ring { --p: 0%; width: 84px; height: 84px; border-radius: 50%; display: grid; place-content: center; text-align: center; background: radial-gradient(closest-side, var(--card) 76%, transparent 78%), conic-gradient(#0066ff var(--p), var(--inset) 0); }
    .ring b { font-size: 18px; color: var(--head); } .ring span { font-size: 10px; color: var(--muted); }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    @media (min-width: 900px) { .stats { grid-template-columns: repeat(4, 1fr); } }
    .stat { display: flex; align-items: center; gap: 12px; } .stat .material-icons { font-size: 28px; } .stat b { display: block; font-size: 18px; color: var(--head); margin-top: 2px; }
    .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (min-width: 900px) { .acts { grid-template-columns: repeat(3, 1fr); } }
    .act { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 18px 10px; border-radius: 14px; border: 1px solid var(--line); background: var(--card); color: var(--text); cursor: pointer; text-decoration: none; font: inherit; }
    .act .material-icons { font-size: 30px; color: #0066ff; } .act b { color: var(--head); font-size: 15px; } .act small { color: var(--muted); font-size: 12px; }
    .act.on { background: #12a150; border-color: #12a150; } .act.on .material-icons, .act.on b, .act.on small { color: #fff; }
    .act.warn .material-icons { color: #d97706; } .act.bad .material-icons { color: #e5322d; } .act:hover { border-color: #0066ff; }
  `,
})
export class ProfileComponent {
  readonly s = inject(OperatorStore);
  readonly op = OPERATOR;
  readonly pct = 55;
  readonly times = [
    { label: 'Shift Start', value: '06:00 AM', icon: 'schedule', color: '#0066ff' },
    { label: 'Elapsed', value: '4h 24m', icon: 'timer', color: '#12a150' },
    { label: 'Break Time', value: '30m', icon: 'free_breakfast', color: '#d97706' },
    { label: 'Remaining', value: '3h 36m', icon: 'hourglass_bottom', color: '#7c3aed' },
  ];
  readonly status = computed(() =>
    this.s.shiftEnded() ? { text: 'Shift Ended', icon: 'nights_stay', tone: 'red' } : this.s.duty() === 'On Duty' ? { text: 'On Duty', icon: 'engineering', tone: 'green' } : { text: 'On Break', icon: 'free_breakfast', tone: 'orange' },
  );

  toggle(): void {
    this.s.duty.set(this.s.duty() === 'On Duty' ? 'On Break' : 'On Duty');
    this.s.say(this.s.duty() === 'On Break' ? 'You are on break. Enjoy your break!' : 'Welcome back. You are on duty again.', 'info');
  }

  endShift(): void {
    this.s.confirm({ icon: 'logout', tone: 'warn', title: 'End Shift?', body: 'Your shift will close and unfinished tasks return to the dispatcher.', actions: [{ label: 'End Shift', tone: 'danger', run: () => { this.s.shiftEnded.set(true); this.s.say('Your shift has ended. Thank you for your work today!', 'info'); } }, { label: 'Cancel', tone: 'ghost' }] });
  }

  private readonly auth = inject(AuthService);

  /** Signs out; warns first when a started task is not finished (it reopens at the same step on the next login). */
  logout(): void {
    const open = activeTask(this.s.key());
    this.s.confirm({ icon: open ? 'warning' : 'logout', tone: 'warn', title: 'Logout?', body: open ? `${LOGOUT_WARNING} (${open})` : 'You will be signed out.', actions: [{ label: 'OK', tone: 'danger', run: () => this.auth.logout() }, { label: 'Cancel', tone: 'ghost' }] });
  }
}
