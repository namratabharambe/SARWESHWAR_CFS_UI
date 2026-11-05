import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { OPERATOR } from '../operator.data';
import { OperatorStore } from '../operator.store';

/** Screen 11: operator profile, shift timers and session controls. */
@Component({
  selector: 'op-profile',
  imports: [RouterLink],
  template: `
    <div class="op-card op-row op-between" style="margin-bottom: 12px">
      <div><h1 class="op-title">{{ op.name }}</h1><span class="op-muted">{{ op.badge }} · {{ op.equipment }}</span></div>
      <span class="op-chip" [class.green]="s.duty() === 'On Duty'" [class.orange]="s.duty() !== 'On Duty'">{{ s.shiftEnded() ? 'Shift Ended' : s.duty() }}</span>
    </div>
    <div class="op-grid c2 m3 d3 st">
      @for (k of times; track k[0]) { <div class="op-card"><span class="op-label">{{ k[0] }}</span><h2>{{ k[1] }}</h2></div> }
    </div>
    <div class="op-grid m2 acts">
      <button class="op-btn" (click)="toggle()">{{ s.duty() === 'On Duty' ? 'Start Break' : 'End Break' }}</button>
      <button class="op-btn orange" (click)="endShift()">End Shift</button>
      <a class="op-btn ghost" routerLink="/stacker-operator/tasks">View My Tasks</a>
      <a class="op-btn ghost" routerLink="/stacker-operator/sync">Settings &amp; Sync</a>
      <button class="op-btn danger" (click)="logout()">Logout</button>
    </div>
  `,
  styles: `.st { margin-bottom: 12px; } h2 { font-size: 22px; margin-top: 6px; } .acts { gap: 12px; }`,
})
export class ProfileComponent {
  readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  readonly op = OPERATOR;
  readonly times = [['Shift Start', '06:00, 23 Apr 2024'], ['Elapsed Time', '4h 24m'], ['Break Time', '30m'], ['Remaining', '3h 36m']];

  toggle(): void {
    this.s.duty.set(this.s.duty() === 'On Duty' ? 'On Break' : 'On Duty');
  }

  endShift(): void {
    this.s.confirm({ icon: 'logout', tone: 'warn', title: 'End Shift?', body: 'Your shift will close and unfinished tasks return to the dispatcher.', actions: [{ label: 'End Shift', tone: 'danger', run: () => this.s.shiftEnded.set(true) }, { label: 'Cancel', tone: 'ghost' }] });
  }

  /** There is no login screen in this module, so logout just pauses the shift and returns Home. */
  logout(): void {
    this.s.confirm({ icon: 'pause_circle', tone: 'warn', title: 'Logout?', body: 'Your shift will be paused until you sign back in.', actions: [{ label: 'Pause Shift & Logout', tone: 'danger', run: () => { this.s.duty.set('On Break'); void this.router.navigate(['/stacker-operator']); } }, { label: 'Stay Logged In', tone: 'ghost' }] });
  }
}
