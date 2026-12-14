import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

export type AlertDialogKind = 'ack' | 'snooze' | 'resolve' | 'alarmTest' | 'resend' | 'assign';

export interface AlertDialog {
  kind: AlertDialogKind;
  /** e.g. the alert / incident id, shown in the toast. */
  ref?: string;
  /** Called with the chosen value (snooze minutes, resolve notes, assignee) when the user confirms. */
  done?: (value: string) => void;
}

export interface AlertPreview {
  title: string;
  text: string;
  location: string;
  x: number;
  y: number;
  link?: string;
}

/** Screen 11 (Popups & Overlays): one place to open the acknowledge / snooze / resolve / alarm test / resend / assign popups and the alert preview tooltip. */
@Injectable({ providedIn: 'root' })
export class AlertDialogs {
  readonly dialog = signal<AlertDialog | null>(null);
  readonly preview = signal<AlertPreview | null>(null);
  readonly toast = signal('');

  open(d: AlertDialog): void {
    this.preview.set(null);
    this.dialog.set(d);
  }
  close(): void {
    this.dialog.set(null);
  }
  say(m: string): void {
    this.toast.set(m);
    setTimeout(() => this.toast.set(''), 3000);
  }
}

const CARD = 'w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#0b1324]';
const H = 'text-lg font-extrabold text-[#0f2851] dark:text-white';
const CANCEL = 'flex-1 cursor-pointer rounded-lg border border-slate-300 bg-slate-100 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200';
const OK = 'flex-1 cursor-pointer rounded-lg py-2.5 text-sm font-bold ';
const FIELD = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100';

/** Host for the alert popups. Add `<app-alert-dialogs />` once on the Alerts page. */
@Component({
  selector: 'app-alert-dialogs',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (svc.toast()) {
      <div class="fixed right-5 top-5 z-[1100] flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xl" role="status">
        <span class="text-emerald-400">✓</span>{{ svc.toast() }}
      </div>
    }

    @if (svc.preview(); as p) {
      <div class="pointer-events-none fixed z-[1000] w-64 rounded-xl bg-[#0f2851] p-3 text-xs text-white shadow-2xl" [style.left.px]="p.x" [style.top.px]="p.y">
        <div class="flex items-center gap-1.5 text-sm font-extrabold"><span class="text-amber-300">⚠</span>{{ p.title }}</div>
        <div class="mt-1 text-slate-200">{{ p.text }}</div>
        <div class="text-slate-300">{{ 'COMMON.LOCATION' | translate }}: {{ p.location }}</div>
        <div class="mt-1 font-bold text-amber-300">{{ 'ALERTS.VIEW_DETAIL' | translate }}</div>
      </div>
    }

    @if (svc.dialog(); as d) {
      <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" (click)="svc.close()">
        <div [class]="card" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          @switch (d.kind) {
            @case ('ack') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_ACK_TITLE' | translate }}</h2>
              <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{{ 'ALERTS.DIALOG_ACK_DESC' | translate }}</p>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-blue-600 text-white hover:bg-blue-700'" (click)="confirm(i18n.translate('ALERTS.TOAST_ACKNOWLEDGED'))">{{ 'ALERTS.ACKNOWLEDGE' | translate }}</button>
              </div>
            }
            @case ('snooze') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_SNOOZE_TITLE' | translate }}</h2>
              <div class="mt-3 flex justify-center">
                <select [class]="field + ' !w-auto'" [(ngModel)]="minutes" [attr.aria-label]="'ALERTS.SNOOZE_DURATION' | translate">
                  @for (m of snoozeOptions; track m) {<option [ngValue]="m">{{ m }} {{ 'ALERTS.MINUTES_LOWER' | translate }}</option>}
                </select>
              </div>
              <p class="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">{{ 'ALERTS.DIALOG_SNOOZE_DESC' | translate }}</p>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-amber-400 text-slate-900 hover:bg-amber-500'" (click)="confirm(i18n.translate('ALERTS.TOAST_SNOOZED_PREFIX') + ' ' + minutes + ' ' + i18n.translate('ALERTS.MINUTES_LOWER') + '.', '' + minutes)">{{ 'ALERTS.SNOOZE' | translate }}</button>
              </div>
            }
            @case ('resolve') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_RESOLVE_TITLE' | translate }}</h2>
              <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{{ 'ALERTS.DIALOG_RESOLVE_DESC' | translate }}</p>
              <textarea [class]="field + ' mt-3'" rows="3" [placeholder]="'ALERTS.RESOLVE_NOTES_PLACEHOLDER' | translate" [(ngModel)]="notes"></textarea>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-emerald-600 text-white hover:bg-emerald-700'" (click)="confirm(i18n.translate('ALERTS.TOAST_RESOLVED'), notes)">{{ 'ALERTS.RESOLVE' | translate }}</button>
              </div>
            }
            @case ('alarmTest') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_ALARM_TEST_TITLE' | translate }}</h2>
              <div class="mt-3 flex items-center gap-4">
                <span class="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-rose-100 text-3xl dark:bg-rose-950/40">🚨</span>
                <div><div class="text-base font-extrabold text-slate-900 dark:text-white">{{ 'ALERTS.TEST_ALARM_SYSTEM' | translate }}</div>
                  <div class="text-sm text-slate-600 dark:text-slate-300">{{ 'ALERTS.DIALOG_ALARM_TEST_DESC' | translate }}</div></div>
              </div>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-amber-400 text-slate-900 hover:bg-amber-500'" (click)="confirm(i18n.translate('ALERTS.TOAST_ALARM_STARTED'))">{{ 'ALERTS.RUN_TEST' | translate }}</button>
              </div>
            }
            @case ('resend') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_RESEND_TITLE' | translate }}</h2>
              <div class="mt-3 flex items-start gap-3">
                <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-950/40">✈</span>
                <div><div class="text-sm font-bold text-slate-900 dark:text-white">{{ 'ALERTS.RESEND_QUESTION' | translate }}</div>
                  <div class="text-sm text-slate-600 dark:text-slate-300">{{ 'ALERTS.DIALOG_RESEND_DESC' | translate }}</div></div>
              </div>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-blue-600 text-white hover:bg-blue-700'" (click)="confirm(i18n.translate('ALERTS.TOAST_RESENT'))">{{ 'ALERTS.RESEND' | translate }}</button>
              </div>
            }
            @case ('assign') {
              <h2 [class]="h">{{ 'ALERTS.DIALOG_ASSIGN_TITLE' | translate }}</h2>
              <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">{{ 'ALERTS.DIALOG_ASSIGN_DESC' | translate }}</p>
              <select [class]="field + ' mt-3'" [(ngModel)]="assignee" [attr.aria-label]="'ALERTS.ASSIGN_TO' | translate">
                @for (a of assignees; track a) {<option [ngValue]="a">{{ a | translate }}</option>}
              </select>
              <div class="mt-4 flex gap-3">
                <button [class]="cancel" (click)="svc.close()">{{ 'COMMON.CANCEL' | translate }}</button>
                <button [class]="ok + 'bg-blue-600 text-white hover:bg-blue-700'" (click)="confirm(i18n.translate('ALERTS.TOAST_ASSIGNED_PREFIX') + ' ' + i18n.translate(assignee) + '.', i18n.translate(assignee))">{{ 'TASKS.ASSIGN' | translate }}</button>
              </div>
            }
          }
        </div>
      </div>
    }
  `,
})
export class AlertDialogsComponent {
  protected readonly svc = inject(AlertDialogs);
  protected readonly i18n = inject(LocalizationService);
  protected readonly card = CARD;
  protected readonly h = H;
  protected readonly cancel = CANCEL;
  protected readonly ok = OK;
  protected readonly field = FIELD;
  protected readonly snoozeOptions = [5, 15, 30, 60];
  protected readonly assignees = ['ALERTS.TEAM_SECURITY', 'ALERTS.TEAM_GATE_OPS', 'ALERTS.TEAM_YARD_SUPERVISOR', 'ALERTS.TEAM_IT_SUPPORT', 'ALERTS.TEAM_SITE_ADMIN'];
  protected minutes = 15;
  protected notes = '';
  protected assignee = 'ALERTS.TEAM_SECURITY';

  protected confirm(message: string, value = ''): void {
    const d = this.svc.dialog();
    this.svc.close();
    this.notes = '';
    d?.done?.(value);
    this.svc.say(d?.ref ? `${d.ref}: ${message}` : message);
  }
}
