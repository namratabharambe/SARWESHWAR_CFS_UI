import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import {
  Chart, Field, OPS, Period, ReportSources, Row, Rule, SOURCES, SavedReport, SourceId,
  applyFilters, cellText, groupCounts, savedReports, sortRows, sourceOf, toCsv,
} from '../custom-report';

const STEPS = [
  { title: 'REPORTS.STEP_DATA_TITLE', hint: 'REPORTS.STEP_DATA_HINT' },
  { title: 'REPORTS.STEP_COLUMNS_TITLE', hint: 'REPORTS.STEP_COLUMNS_HINT' },
  { title: 'REPORTS.STEP_FILTERS_TITLE', hint: 'REPORTS.STEP_FILTERS_HINT' },
  { title: 'REPORTS.STEP_SUMMARY_TITLE', hint: 'REPORTS.STEP_SUMMARY_HINT' },
  { title: 'REPORTS.STEP_SAVE_TITLE', hint: 'REPORTS.STEP_SAVE_HINT' },
];
const PERIODS: { id: Period; label: string }[] = [
  { id: 'all', label: 'REPORTS.PERIOD_ALL' }, { id: 'today', label: 'REPORTS.PERIOD_TODAY' }, { id: '7d', label: 'REPORTS.PERIOD_7D' }, { id: '30d', label: 'REPORTS.PERIOD_30D' },
];
const COLORS = ['#1d78d8', '#16aa69', '#f0a000', '#7c4dd8', '#e04848', '#29a3e8', '#f07a2a', '#6b7c93'];
const PREVIEW_ROWS = 50;

/**
 * Custom Report Builder: pick a data source, choose and order columns, filter, group with a chart, then save the report
 * to run again or download. The live preview on the right uses the real data (latest 200 records of the source).
 */
@Component({
  selector: 'app-report-builder',
  standalone: true,
  imports: [FormsModule, RpPageComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .cr-intro { margin-top: -6px; color: var(--rp-muted); font-size: 13px; }
      .cr-layout { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); align-items: start; }
      @media (min-width: 1200px) { .cr-layout { grid-template-columns: minmax(380px, 440px) minmax(0, 1fr); } .cr-preview { position: sticky; top: 12px; } }

      .cr-stepper { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; margin-bottom: 18px; }
      .cr-step { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; border-radius: 10px; font-size: 11px; font-weight: 700; color: var(--rp-muted); cursor: pointer; background: none; border: 0; text-align: center; }
      .cr-step:hover:not(:disabled) { background: var(--rp-soft); }
      .cr-step:disabled { opacity: 0.45; cursor: default; }
      .cr-step .dot { display: flex; width: 28px; height: 28px; align-items: center; justify-content: center; border-radius: 9999px; background: var(--rp-head); border: 1px solid var(--rp-line); font-size: 12px; color: var(--rp-muted); }
      .cr-step.done .dot { background: #16aa69; border-color: #16aa69; color: #fff; }
      .cr-step.on { color: var(--rp-accent); }
      .cr-step.on .dot { background: var(--rp-accent); border-color: var(--rp-accent); color: #fff; box-shadow: 0 0 0 4px var(--rp-soft); }
      .cr-step small { display: block; font-weight: 500; font-size: 10px; color: var(--rp-muted); }

      .cr-q { font-size: 16px; font-weight: 800; color: var(--rp-text); }
      .cr-sub { margin: 2px 0 14px; font-size: 12px; color: var(--rp-muted); }
      .cr-label { display: block; margin-bottom: 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--rp-muted); }

      .cr-src { display: flex; gap: 12px; align-items: flex-start; width: 100%; padding: 14px; border: 1.5px solid var(--rp-line); border-radius: 14px; background: var(--rp-surface); text-align: left; cursor: pointer; transition: border-color 0.15s, box-shadow 0.15s; }
      .cr-src:hover { border-color: var(--rp-accent); }
      .cr-src.on { border-color: var(--rp-accent); box-shadow: 0 0 0 3px var(--rp-soft); }
      .cr-ic { display: flex; flex-shrink: 0; width: 40px; height: 40px; align-items: center; justify-content: center; border-radius: 12px; background: var(--rp-soft); color: var(--rp-accent); }
      .cr-src b { display: block; font-size: 14px; color: var(--rp-text); }
      .cr-src span.t { display: block; margin-top: 2px; font-size: 12px; color: var(--rp-muted); }
      .cr-check { margin-left: auto; color: var(--rp-accent); }

      .cr-field { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 9px; font-size: 13px; cursor: pointer; }
      .cr-field:hover { background: var(--rp-soft); }
      .cr-chosen { display: flex; align-items: center; gap: 6px; padding: 7px 8px; border: 1px solid var(--rp-line); border-radius: 10px; background: var(--rp-head); font-size: 12.5px; font-weight: 700; }
      .cr-chosen .n { display: flex; width: 20px; height: 20px; align-items: center; justify-content: center; border-radius: 6px; background: var(--rp-surface); color: var(--rp-muted); font-size: 10.5px; }
      .cr-mini { display: inline-flex; width: 26px; height: 26px; align-items: center; justify-content: center; border-radius: 7px; border: 0; background: none; color: var(--rp-muted); cursor: pointer; }
      .cr-mini:hover:not(:disabled) { background: var(--rp-surface); color: var(--rp-accent); }
      .cr-mini:disabled { opacity: 0.3; cursor: default; }
      .cr-mini .material-icons-outlined { font-size: 17px; }

      .cr-seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 3px; border-radius: 11px; background: var(--rp-head); border: 1px solid var(--rp-line); }
      .cr-seg button { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px; border-radius: 8px; border: 0; background: none; font-size: 12px; font-weight: 700; color: var(--rp-muted); cursor: pointer; }
      .cr-seg button.on { background: var(--rp-surface); color: var(--rp-accent); box-shadow: var(--rp-shadow); }
      .cr-seg .material-icons-outlined { font-size: 16px; }

      .cr-rule { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.2fr) auto; gap: 6px; align-items: center; }
      .cr-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 4px 3px 10px; border-radius: 9999px; background: var(--rp-soft); color: var(--rp-accent); font-size: 12px; font-weight: 700; }
      .cr-chip button { display: flex; border: 0; background: none; color: inherit; cursor: pointer; border-radius: 9999px; }

      .cr-foot { display: flex; align-items: center; gap: 8px; margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--rp-line); }

      .cr-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 56px 16px; text-align: center; color: var(--rp-muted); }
      .cr-empty .material-icons-outlined { font-size: 44px; color: var(--rp-line); }
      .cr-bar { height: 10px; border-radius: 9999px; background: var(--rp-head); overflow: hidden; }
      .cr-bar i { display: block; height: 100%; border-radius: inherit; }
      .cr-donut { width: 132px; height: 132px; border-radius: 9999px; flex-shrink: 0; -webkit-mask: radial-gradient(circle, transparent 54%, #000 55%); mask: radial-gradient(circle, transparent 54%, #000 55%); }
      .cr-saved { display: flex; flex-direction: column; padding: 12px; border: 1px solid var(--rp-line); border-radius: 14px; background: var(--rp-surface); }
      .cr-saved.on { border-color: var(--rp-accent); box-shadow: 0 0 0 3px var(--rp-soft); }
      .cr-saved small { color: var(--rp-muted); font-size: 11.5px; }
      .cr-saved .cr-ic { width: 34px; height: 34px; border-radius: 10px; }
    `,
  ],
  template: `
    <rp-page [title]="'REPORTS.BUILDER_TITLE' | translate" [heading]="true" backLink="/reports">
      <p class="cr-intro">{{ 'REPORTS.BUILDER_INTRO' | translate }}</p>

      <!-- My Reports: saved reports to open, download or delete -->
      @if (saved().length) {
        <section class="rp-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">{{ 'REPORTS.MY_REPORTS' | translate }}</h3>
            <button type="button" class="rp-btn" (click)="startNew()"><span class="material-icons-outlined">add</span>{{ 'REPORTS.NEW_REPORT' | translate }}</button>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            @for (r of saved(); track r.id) {
              <div class="cr-saved" [class.on]="r.id === editingId()">
                <div class="flex items-start gap-2.5">
                  <span class="cr-ic"><span class="material-icons-outlined">{{ src(r.source).icon }}</span></span>
                  <div class="min-w-0 flex-1">
                    <b class="block truncate text-sm">{{ r.name }}</b>
                    <small class="block truncate">{{ src(r.source).label }} · {{ r.cols.length }} {{ 'REPORTS.COLUMNS_LOWER' | translate }}{{ r.schedule ? ' · ' + r.schedule : '' }}</small>
                  </div>
                </div>
                @if (r.description) {<small class="mt-2 line-clamp-2">{{ r.description }}</small>}
                <div class="mt-3 flex items-center gap-1.5">
                  <button type="button" class="rp-btn !h-8 !px-3" (click)="open(r)"><span class="material-icons-outlined">edit</span>{{ 'COMMON.OPEN' | translate }}</button>
                  <button type="button" class="rp-btn !h-8 !px-3" (click)="download(r)"><span class="material-icons-outlined">download</span>{{ 'COMMON.DOWNLOAD' | translate }}</button>
                  <button type="button" class="rp-icon-btn ml-auto" [attr.aria-label]="('COMMON.DELETE' | translate) + ' ' + r.name" [title]="'COMMON.DELETE' | translate" (click)="remove(r)"><span class="material-icons-outlined">delete</span></button>
                </div>
              </div>
            }
          </div>
        </section>
      }

      <div class="cr-layout">
        <!-- Left: the five steps -->
        <section class="rp-card">
          <ol class="cr-stepper" [attr.aria-label]="'REPORTS.BUILDER_STEPS_ARIA' | translate">
            @for (s of steps; track s.title; let i = $index) {
              <li>
                <button type="button" class="cr-step w-full" [class.on]="step() === i + 1" [class.done]="step() > i + 1" [disabled]="i > 0 && !source()" (click)="step.set(i + 1)" [attr.aria-current]="step() === i + 1 ? 'step' : null">
                  <span class="dot">@if (step() > i + 1) {<span class="material-icons-outlined" style="font-size: 16px">check</span>} @else {{{ i + 1 }}}</span>
                  {{ s.title | translate }}<small>{{ s.hint | translate }}</small>
                </button>
              </li>
            }
          </ol>

          @switch (step()) {
            @case (1) {
              <h3 class="cr-q">{{ 'REPORTS.Q_REPORT_ON' | translate }}</h3>
              <p class="cr-sub">{{ 'REPORTS.SUB_PICK_SOURCE' | translate }}</p>
              <div class="flex flex-col gap-2.5">
                @for (s of sources; track s.id) {
                  <button type="button" class="cr-src" [class.on]="source() === s.id" (click)="pick(s.id)" [attr.aria-pressed]="source() === s.id">
                    <span class="cr-ic"><span class="material-icons-outlined">{{ s.icon }}</span></span>
                    <span class="min-w-0"><b>{{ s.label }}</b><span class="t">{{ s.blurb }}</span><span class="t">{{ s.fields.length }} {{ 'REPORTS.FIELDS_AVAILABLE' | translate }}</span></span>
                    @if (source() === s.id) {<span class="material-icons-outlined cr-check">check_circle</span>}
                  </button>
                }
              </div>
            }

            @case (2) {
              <h3 class="cr-q">{{ 'REPORTS.Q_WHICH_COLUMNS' | translate }}</h3>
              <p class="cr-sub">{{ 'REPORTS.SUB_TICK_COLUMNS' | translate }}</p>
              <span class="cr-label">{{ 'REPORTS.SELECTED' | translate }} ({{ cols().length }})</span>
              <div class="flex flex-col gap-1.5">
                @for (c of chosen(); track c.key; let i = $index, first = $first, last = $last) {
                  <div class="cr-chosen">
                    <span class="n">{{ i + 1 }}</span><span class="min-w-0 flex-1 truncate">{{ c.label }}</span>
                    <button type="button" class="cr-mini" [disabled]="first" (click)="move(i, -1)" [attr.aria-label]="('REPORTS.MOVE' | translate) + ' ' + c.label + ' ' + ('REPORTS.UP_LOWER' | translate)"><span class="material-icons-outlined">arrow_upward</span></button>
                    <button type="button" class="cr-mini" [disabled]="last" (click)="move(i, 1)" [attr.aria-label]="('REPORTS.MOVE' | translate) + ' ' + c.label + ' ' + ('REPORTS.DOWN_LOWER' | translate)"><span class="material-icons-outlined">arrow_downward</span></button>
                    <button type="button" class="cr-mini" (click)="toggleCol(c.key)" [attr.aria-label]="('COMMON.REMOVE' | translate) + ' ' + c.label"><span class="material-icons-outlined">close</span></button>
                  </div>
                } @empty {<p class="text-xs" style="color: var(--rp-muted)">{{ 'REPORTS.NO_COLUMNS_YET' | translate }}</p>}
              </div>
              <div class="mt-4 flex items-center justify-between gap-2">
                <span class="cr-label !mb-0">{{ 'REPORTS.ALL_FIELDS' | translate }}</span>
                <span class="flex gap-2 text-xs font-bold"><button type="button" class="hover:underline" style="color: var(--rp-accent)" (click)="selectAll(true)">{{ 'COMMON.SELECT_ALL' | translate }}</button><button type="button" class="hover:underline" style="color: var(--rp-muted)" (click)="selectAll(false)">{{ 'COMMON.CLEAR' | translate }}</button></span>
              </div>
              <div class="mt-1 grid grid-cols-1 sm:grid-cols-2">
                @for (x of fields(); track x.key) {
                  <label class="cr-field"><input type="checkbox" [checked]="cols().includes(x.key)" (change)="toggleCol(x.key)" />{{ x.label }}</label>
                }
              </div>
            }

            @case (3) {
              <h3 class="cr-q">{{ 'REPORTS.Q_WHICH_RECORDS' | translate }}</h3>
              <p class="cr-sub">{{ 'REPORTS.SUB_CHOOSE_PERIOD' | translate }}</p>
              <span class="cr-label">{{ 'REPORTS.TIME_PERIOD' | translate }} · {{ dateLabel() }}</span>
              <div class="cr-seg">
                @for (p of periods; track p.id) {<button type="button" [class.on]="period() === p.id" (click)="period.set(p.id)">{{ p.label | translate }}</button>}
              </div>
              <span class="cr-label mt-5">{{ 'REPORTS.CONDITIONS' | translate }}</span>
              <div class="flex flex-col gap-2">
                @for (r of rules(); track $index; let i = $index) {
                  <div class="cr-rule">
                    <select class="rp-select" [ngModel]="r.field" (ngModelChange)="setRule(i, { field: $event, op: opsFor($event)[0].op, value: '' })" [attr.aria-label]="'REPORTS.FIELD' | translate">
                      @for (x of fields(); track x.key) {<option [value]="x.key">{{ x.label }}</option>}
                    </select>
                    <select class="rp-select" [ngModel]="r.op" (ngModelChange)="setRule(i, { op: $event })" [attr.aria-label]="'REPORTS.CONDITION' | translate">
                      @for (o of opsFor(r.field); track o.op) {<option [value]="o.op">{{ o.label }}</option>}
                    </select>
                    @if (r.op === 'empty') {<span></span>} @else {
                      <input class="rp-input" [type]="kindOf(r.field) === 'date' ? 'date' : kindOf(r.field) === 'number' ? 'number' : 'text'" [ngModel]="r.value" (ngModelChange)="setRule(i, { value: $event })" [attr.list]="kindOf(r.field) === 'text' ? 'cr-values-' + i : null" [placeholder]="'REPORTS.VALUE' | translate" [attr.aria-label]="'REPORTS.VALUE' | translate" />
                      <datalist [id]="'cr-values-' + i">@for (v of valuesOf(r.field); track v) {<option [value]="v"></option>}</datalist>
                    }
                    <button type="button" class="cr-mini" (click)="removeRule(i)" [attr.aria-label]="'REPORTS.REMOVE_CONDITION' | translate"><span class="material-icons-outlined">delete</span></button>
                  </div>
                } @empty {<p class="text-xs" style="color: var(--rp-muted)">{{ 'REPORTS.NO_CONDITIONS_HINT' | translate }}</p>}
              </div>
              <button type="button" class="rp-btn mt-3" (click)="addRule()"><span class="material-icons-outlined">add</span>{{ 'REPORTS.ADD_CONDITION' | translate }}</button>
            }

            @case (4) {
              <h3 class="cr-q">{{ 'REPORTS.Q_SUMMARISED' | translate }}</h3>
              <p class="cr-sub">{{ 'REPORTS.SUB_GROUP_RECORDS' | translate }}</p>
              <label class="cr-label" for="cr-group">{{ 'REPORTS.GROUP_BY' | translate }}</label>
              <select id="cr-group" class="rp-select w-full" [ngModel]="groupBy()" (ngModelChange)="groupBy.set($event)">
                <option value="">{{ 'REPORTS.NO_GROUPING' | translate }}</option>
                @for (x of groupable(); track x.key) {<option [value]="x.key">{{ x.label }}</option>}
              </select>
              @if (groupBy()) {
                <span class="cr-label mt-5">{{ 'REPORTS.CHART' | translate }}</span>
                <div class="cr-seg">
                  @for (c of charts; track c.id) {<button type="button" [class.on]="chart() === c.id" (click)="chart.set(c.id)"><span class="material-icons-outlined">{{ c.icon }}</span>{{ c.label | translate }}</button>}
                </div>
              }
              <span class="cr-label mt-5">{{ 'REPORTS.SORT_RECORDS_BY' | translate }}</span>
              <div class="flex gap-2">
                <select class="rp-select flex-1" [ngModel]="sortBy()" (ngModelChange)="sortBy.set($event)" [attr.aria-label]="'REPORTS.SORT_BY' | translate">
                  <option value="">{{ 'REPORTS.DEFAULT_ORDER' | translate }}</option>
                  @for (x of chosen(); track x.key) {<option [value]="x.key">{{ x.label }}</option>}
                </select>
                <div class="cr-seg">
                  <button type="button" [class.on]="asc()" (click)="asc.set(true)" [title]="'REPORTS.ASCENDING' | translate"><span class="material-icons-outlined">north</span>A–Z</button>
                  <button type="button" [class.on]="!asc()" (click)="asc.set(false)" [title]="'REPORTS.DESCENDING' | translate"><span class="material-icons-outlined">south</span>Z–A</button>
                </div>
              </div>
            }

            @case (5) {
              <h3 class="cr-q">{{ 'REPORTS.Q_SAVE_REPORT' | translate }}</h3>
              <p class="cr-sub">{{ 'REPORTS.SUB_SAVE_NAME' | translate }}</p>
              <label class="cr-label" for="cr-name">{{ 'REPORTS.REPORT_NAME_REQ' | translate }}</label>
              <input id="cr-name" class="rp-input w-full" [ngModel]="name()" (ngModelChange)="name.set($event)" [placeholder]="'REPORTS.REPORT_NAME_PLACEHOLDER' | translate" maxlength="80" autocomplete="off" />
              @if (nameError()) {<p class="mt-1 text-xs font-semibold text-red-600">{{ nameError() }}</p>}
              <label class="cr-label mt-4" for="cr-desc">{{ 'COMMON.DESCRIPTION' | translate }}</label>
              <textarea id="cr-desc" class="rp-input w-full" rows="2" [ngModel]="description()" (ngModelChange)="description.set($event)" [placeholder]="'REPORTS.REPORT_DESC_PLACEHOLDER' | translate" maxlength="200"></textarea>

              <span class="cr-label mt-4">{{ 'REPORTS.FILE_FORMAT' | translate }}</span>
              <div class="cr-seg">
                @for (x of formats; track x.id) {<button type="button" [class.on]="format() === x.id" (click)="format.set(x.id)">{{ x.label }}</button>}
              </div>

              <span class="cr-label mt-4">{{ 'REPORTS.SEND_AUTOMATICALLY' | translate }}</span>
              <div class="cr-seg">
                @for (x of schedules; track x.id) {<button type="button" [class.on]="schedule() === x.id" (click)="schedule.set(x.id)">{{ x.label | translate }}</button>}
              </div>
              @if (schedule()) {
                <div class="mt-3 flex flex-wrap gap-1.5">
                  @for (r of recipients(); track r) {<span class="cr-chip">{{ r }}<button type="button" (click)="dropRecipient(r)" [attr.aria-label]="('COMMON.REMOVE' | translate) + ' ' + r"><span class="material-icons-outlined" style="font-size: 15px">close</span></button></span>}
                </div>
                <div class="mt-2 flex gap-2">
                  <input class="rp-input flex-1" type="email" [ngModel]="newRecipient()" (ngModelChange)="newRecipient.set($event)" (keydown.enter)="addRecipient()" [placeholder]="'REPORTS.ADD_EMAIL_PLACEHOLDER' | translate" [attr.aria-label]="'REPORTS.RECIPIENT_EMAIL_ARIA' | translate" autocomplete="off" />
                  <button type="button" class="rp-btn" (click)="addRecipient()">{{ 'COMMON.ADD' | translate }}</button>
                </div>
                <p class="mt-1 text-[11px]" style="color: var(--rp-muted)">{{ 'REPORTS.SCHEDULE_SAVED_NOTE' | translate }}</p>
              }
            }
          }

          <div class="cr-foot">
            @if (step() > 1) {<button type="button" class="rp-btn" (click)="step.set(step() - 1)"><span class="material-icons-outlined">arrow_back</span>{{ 'COMMON.BACK' | translate }}</button>}
            <span class="flex-1"></span>
            @if (step() < 5) {
              <button type="button" class="rp-btn primary" [disabled]="!canNext()" (click)="step.set(step() + 1)">{{ 'COMMON.NEXT' | translate }}: {{ steps[step()].title | translate }}<span class="material-icons-outlined">arrow_forward</span></button>
            } @else {
              <button type="button" class="rp-btn" [disabled]="!cols().length" (click)="downloadCurrent()"><span class="material-icons-outlined">download</span>{{ 'COMMON.DOWNLOAD' | translate }}</button>
              <button type="button" class="rp-btn accent" [disabled]="!cols().length" (click)="save()"><span class="material-icons-outlined">save</span>{{ (editingId() ? 'REPORTS.UPDATE_REPORT' : 'REPORTS.SAVE_REPORT') | translate }}</button>
            }
          </div>
        </section>

        <!-- Right: live preview -->
        <section class="rp-card cr-preview" aria-live="polite">
          <div class="rp-card-head">
            <div>
              <h3 class="rp-card-title">{{ name() || ('REPORTS.LIVE_PREVIEW' | translate) }}</h3>
              @if (source()) {<p class="text-xs" style="color: var(--rp-muted)">{{ src(source()!).label }} · {{ periodLabel() | translate }}{{ rules().length ? ' · ' + rules().length + ' ' + ((rules().length > 1 ? 'REPORTS.CONDITIONS_LOWER' : 'REPORTS.CONDITION_LOWER') | translate) : '' }}</p>}
            </div>
            @if (source() && !loading()) {
              <div class="flex items-center gap-2">
                <span class="rp-pill blue">{{ result().length.toLocaleString() }} {{ 'REPORTS.RECORDS_LOWER' | translate }}</span>
                <button type="button" class="rp-btn !h-8" [disabled]="!cols().length || !result().length" (click)="downloadCurrent()"><span class="material-icons-outlined">download</span>CSV</button>
              </div>
            }
          </div>

          @if (!source()) {
            <div class="cr-empty"><span class="material-icons-outlined">insert_chart</span><b>{{ 'REPORTS.EMPTY_PREVIEW_TITLE' | translate }}</b><span class="text-xs">{{ 'REPORTS.EMPTY_PREVIEW_SUB' | translate }}</span></div>
          } @else if (loading()) {
            <div class="cr-empty"><span class="material-icons-outlined animate-spin">progress_activity</span><span class="text-xs">{{ 'REPORTS.LOADING_PREFIX' | translate }} {{ src(source()!).label }}…</span></div>
          } @else if (loadError()) {
            <div class="cr-empty"><span class="material-icons-outlined">cloud_off</span><b>{{ 'REPORTS.COULD_NOT_LOAD_DATA' | translate }}</b><button type="button" class="rp-btn" (click)="reload()">{{ 'COMMON.TRY_AGAIN' | translate }}</button></div>
          } @else {
            @if (groups().length) {
              <!-- Summary: chart and counts per group -->
              <div class="mb-4 rounded-xl border p-4" style="border-color: var(--rp-line)">
                <div class="mb-3 flex items-center justify-between"><b class="text-sm">{{ 'REPORTS.BY_PREFIX' | translate }} {{ fieldLabel(groupBy()) }}</b><span class="text-xs" style="color: var(--rp-muted)">{{ groups().length }} {{ 'REPORTS.GROUPS_LOWER' | translate }}</span></div>
                @if (chart() === 'donut') {
                  <div class="flex flex-wrap items-center gap-6">
                    <div class="cr-donut" [style.background]="donut()" role="img" [attr.aria-label]="('REPORTS.DONUT_CHART_BY' | translate) + ' ' + fieldLabel(groupBy())"></div>
                    <ul class="flex min-w-[180px] flex-1 flex-col gap-1.5 text-xs">
                      @for (g of topGroups(); track g.label; let i = $index) {
                        <li class="flex items-center gap-2"><i class="h-2.5 w-2.5 shrink-0 rounded-full" [style.background]="color(i)"></i><span class="flex-1 truncate">{{ g.label }}</span><b>{{ g.count }}</b><span class="w-10 text-right" style="color: var(--rp-muted)">{{ pct(g.count) }}%</span></li>
                      }
                    </ul>
                  </div>
                } @else {
                  <ul class="flex flex-col gap-2 text-xs">
                    @for (g of topGroups(); track g.label; let i = $index) {
                      <li class="grid items-center gap-3" style="grid-template-columns: minmax(90px, 160px) 1fr 70px">
                        <span class="truncate font-semibold">{{ g.label }}</span>
                        @if (chart() === 'bar') {<div class="cr-bar"><i [style.width.%]="g.count / groups()[0].count * 100" [style.background]="color(i)"></i></div>} @else {<span></span>}
                        <span class="text-right"><b>{{ g.count }}</b> <span style="color: var(--rp-muted)">{{ pct(g.count) }}%</span></span>
                      </li>
                    }
                  </ul>
                }
                @if (groups().length > topGroups().length) {<p class="mt-2 text-[11px]" style="color: var(--rp-muted)">{{ 'REPORTS.TOP_GROUPS_PREFIX' | translate }} {{ topGroups().length }} {{ 'COMMON.OF' | translate }} {{ groups().length }} {{ 'REPORTS.GROUPS_SHOWN' | translate }}</p>}
              </div>
            }

            @if (!cols().length) {
              <div class="cr-empty"><span class="material-icons-outlined">view_column</span><span class="text-xs">{{ 'REPORTS.CHOOSE_ONE_COLUMN' | translate }}</span></div>
            } @else {
              <div class="rp-table-wrap max-h-[520px] overflow-auto">
                <table class="rp-table">
                  <thead class="sticky top-0"><tr>@for (c of chosen(); track c.key) {<th>{{ c.label }}</th>}</tr></thead>
                  <tbody>
                    @for (r of result().slice(0, previewRows); track $index) {
                      <tr>@for (c of chosen(); track c.key) {<td [class.num]="c.kind === 'number'">{{ text(r, c) }}</td>}</tr>
                    } @empty {
                      <tr><td [attr.colspan]="chosen().length" class="ctr" style="color: var(--rp-muted); padding: 28px">{{ 'REPORTS.NO_RECORDS_MATCH' | translate }}</td></tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (result().length > previewRows) {<p class="mt-2 text-[11px]" style="color: var(--rp-muted)">{{ 'REPORTS.SHOWING_FIRST' | translate }} {{ previewRows }} {{ 'COMMON.OF' | translate }} {{ result().length.toLocaleString() }} {{ 'REPORTS.RECORDS_DOWNLOAD_ALL' | translate }}</p>}
              <p class="mt-1 text-[11px]" style="color: var(--rp-muted)">{{ 'REPORTS.BASED_ON_LATEST' | translate }} {{ rows().length }} {{ 'REPORTS.RECORDS_OF_LOWER' | translate }} {{ src(source()!).label }}.</p>
            }
          }
        </section>
      </div>

      @if (toast()) {<div class="rp-toast" role="status"><span class="material-icons-outlined">check_circle</span>{{ toast() }}</div>}
    </rp-page>
  `,
})
export class BuilderComponent {
  private readonly data = inject(ReportSources);
  private readonly i18n = inject(LocalizationService);
  readonly steps = STEPS;
  readonly sources = SOURCES;
  readonly periods = PERIODS;
  readonly previewRows = PREVIEW_ROWS;
  readonly charts: { id: Chart; label: string; icon: string }[] = [
    { id: 'bar', label: 'REPORTS.CHART_BAR', icon: 'bar_chart' }, { id: 'donut', label: 'REPORTS.CHART_DONUT', icon: 'donut_large' }, { id: 'none', label: 'REPORTS.CHART_TABLE_ONLY', icon: 'table_rows' },
  ];
  readonly formats = [{ id: 'csv', label: 'CSV' }, { id: 'xlsx', label: 'Excel' }, { id: 'pdf', label: 'PDF' }] as const;
  readonly schedules = [{ id: '', label: 'COMMON.NO' }, { id: 'Daily', label: 'REPORTS.FREQ_DAILY' }, { id: 'Weekly', label: 'REPORTS.FREQ_WEEKLY' }, { id: 'Monthly', label: 'REPORTS.FREQ_MONTHLY' }] as const;

  readonly step = signal(1);
  readonly source = signal<SourceId | null>(null);
  readonly cols = signal<string[]>([]);
  readonly rules = signal<Rule[]>([]);
  readonly period = signal<Period>('30d');
  readonly groupBy = signal('');
  readonly chart = signal<Chart>('bar');
  readonly sortBy = signal('');
  readonly asc = signal(true);
  readonly name = signal('');
  readonly description = signal('');
  readonly format = signal<SavedReport['format']>('csv');
  readonly schedule = signal<SavedReport['schedule']>('');
  readonly recipients = signal<string[]>([]);
  readonly newRecipient = signal('');
  readonly nameError = signal('');
  readonly editingId = signal('');
  readonly saved = signal<SavedReport[]>(savedReports.list());
  readonly toast = signal('');

  readonly rows = signal<Row[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal(false);
  private sub?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  readonly src = sourceOf;
  readonly fields = computed<Field[]>(() => (this.source() ? sourceOf(this.source()!).fields : []));
  readonly chosen = computed(() => this.cols().map((k) => this.fields().find((x) => x.key === k)).filter((x): x is Field => !!x));
  readonly groupable = computed(() => this.fields().filter((x) => x.kind === 'text'));
  readonly result = computed(() => {
    if (!this.source()) return [];
    const s = sourceOf(this.source()!);
    return sortRows(applyFilters(this.rows(), s, this.rules(), this.period()), this.sortBy(), this.asc());
  });
  readonly groups = computed(() => (this.groupBy() ? groupCounts(this.result(), this.groupBy()) : []));
  readonly topGroups = computed(() => this.groups().slice(0, 8));
  readonly donut = computed(() => {
    const total = this.result().length || 1;
    let acc = 0;
    const parts = this.topGroups().map((g, i) => `${this.color(i)} ${(acc / total) * 360}deg ${((acc += g.count) / total) * 360}deg`);
    return `conic-gradient(${[...parts, `var(--rp-line) ${(acc / total) * 360}deg 360deg`].join(', ')})`;
  });
  readonly dateLabel = computed(() => (this.source() ? this.fieldLabel(sourceOf(this.source()!).dateKey) : ''));
  readonly periodLabel = computed(() => PERIODS.find((p) => p.id === this.period())!.label);

  color = (i: number) => COLORS[i % COLORS.length];
  pct = (n: number) => (this.result().length ? Math.round((n / this.result().length) * 100) : 0);
  fieldLabel = (k: string) => this.fields().find((x) => x.key === k)?.label ?? k;
  kindOf = (k: string) => this.fields().find((x) => x.key === k)?.kind ?? 'text';
  opsFor = (k: string) => OPS[this.kindOf(k)];
  text = (r: Row, f: Field) => cellText(r[f.key], f.kind);
  /** Suggestions for a text condition: the values in the data. */
  valuesOf = (k: string) => [...new Set(this.rows().map((r) => r[k]).filter((v) => v != null && v !== '').map(String))].slice(0, 30);
  canNext = () => (this.step() === 1 ? !!this.source() : this.step() === 2 ? this.cols().length > 0 : true);

  pick(id: SourceId): void {
    if (this.source() === id) return;
    const s = sourceOf(id);
    this.source.set(id);
    this.cols.set([...s.defaults]);
    this.rules.set([]);
    this.groupBy.set('');
    this.sortBy.set('');
    this.reload();
  }
  reload(): void {
    const id = this.source();
    if (!id) return;
    this.loading.set(true);
    this.loadError.set(false);
    this.sub?.unsubscribe();
    this.sub = this.data.load(id).subscribe({
      next: (rows) => (this.rows.set(rows), this.loading.set(false)),
      error: () => (this.rows.set([]), this.loading.set(false), this.loadError.set(true)),
    });
  }

  toggleCol(k: string): void {
    this.cols.update((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
    if (!this.cols().includes(this.sortBy())) this.sortBy.set('');
  }
  selectAll(on: boolean): void {
    this.cols.set(on ? this.fields().map((x) => x.key) : []);
    if (!on) this.sortBy.set('');
  }
  move(i: number, by: -1 | 1): void {
    this.cols.update((l) => {
      const n = [...l];
      [n[i], n[i + by]] = [n[i + by], n[i]];
      return n;
    });
  }

  addRule(): void {
    const first = this.fields().find((x) => x.kind === 'text') ?? this.fields()[0];
    this.rules.update((l) => [...l, { field: first.key, op: OPS[first.kind][0].op, value: '' }]);
  }
  setRule(i: number, patch: Partial<Rule>): void {
    this.rules.update((l) => l.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  removeRule(i: number): void {
    this.rules.update((l) => l.filter((_, j) => j !== i));
  }

  addRecipient(): void {
    const v = this.newRecipient().trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) return this.say(this.i18n.translate('REPORTS.VALID_EMAIL_ERROR'));
    this.recipients.update((l) => (l.includes(v) ? l : [...l, v]));
    this.newRecipient.set('');
  }
  dropRecipient(r: string): void {
    this.recipients.update((l) => l.filter((x) => x !== r));
  }

  save(): void {
    const name = this.name().trim();
    if (!name) return void this.nameError.set(this.i18n.translate('REPORTS.GIVE_REPORT_NAME'));
    if (this.saved().some((r) => r.name.toLowerCase() === name.toLowerCase() && r.id !== this.editingId())) return void this.nameError.set(this.i18n.translate('REPORTS.DUPLICATE_REPORT_NAME'));
    this.nameError.set('');
    const report: SavedReport = {
      id: this.editingId() || `r${Date.now()}`, name, description: this.description().trim(), source: this.source()!, cols: this.cols(), rules: this.rules(),
      period: this.period(), groupBy: this.groupBy(), chart: this.chart(), sortBy: this.sortBy(), asc: this.asc(), format: this.format(),
      schedule: this.schedule(), recipients: this.recipients(), savedAt: Date.now(),
    };
    const updating = !!this.editingId();
    this.saved.update((l) => (updating ? l.map((r) => (r.id === report.id ? report : r)) : [report, ...l]));
    savedReports.write(this.saved());
    this.editingId.set(report.id);
    this.say(updating ? `"${name}" ${this.i18n.translate('REPORTS.UPDATED_LOWER')}.` : `"${name}" ${this.i18n.translate('REPORTS.SAVED_TO_MY_REPORTS')}`);
  }
  open(r: SavedReport): void {
    this.editingId.set(r.id);
    if (this.source() !== r.source) {
      this.source.set(r.source);
      this.reload();
    }
    this.cols.set([...r.cols]);
    this.rules.set(r.rules.map((x) => ({ ...x })));
    this.period.set(r.period);
    this.groupBy.set(r.groupBy);
    this.chart.set(r.chart);
    this.sortBy.set(r.sortBy);
    this.asc.set(r.asc);
    this.name.set(r.name);
    this.description.set(r.description);
    this.format.set(r.format);
    this.schedule.set(r.schedule);
    this.recipients.set([...r.recipients]);
    this.nameError.set('');
    this.step.set(2);
  }
  startNew(): void {
    this.editingId.set('');
    this.source.set(null);
    this.rows.set([]);
    this.cols.set([]);
    this.rules.set([]);
    this.groupBy.set('');
    this.sortBy.set('');
    this.name.set('');
    this.description.set('');
    this.schedule.set('');
    this.recipients.set([]);
    this.step.set(1);
  }
  remove(r: SavedReport): void {
    if (!confirm(`${this.i18n.translate('REPORTS.DELETE_REPORT_CONFIRM')} "${r.name}"?`)) return;
    this.saved.update((l) => l.filter((x) => x.id !== r.id));
    savedReports.write(this.saved());
    if (this.editingId() === r.id) this.editingId.set('');
    this.say(`"${r.name}" ${this.i18n.translate('REPORTS.DELETED_LOWER')}.`);
  }

  /** Downloads what the preview shows (every matching record). */
  downloadCurrent(): void {
    this.file(this.name().trim() || `${sourceOf(this.source()!).label} ${this.i18n.translate('REPORTS.REPORT_LOWER')}`, toCsv(this.result(), this.chosen()));
  }
  /** Runs a saved report on fresh data and downloads it. */
  download(r: SavedReport): void {
    const s = sourceOf(r.source);
    this.say(`${this.i18n.translate('REPORTS.PREPARING_PREFIX')} "${r.name}"…`);
    this.data.load(r.source).subscribe({
      next: (rows) => {
        const fields = r.cols.map((k) => s.fields.find((x) => x.key === k)).filter((x): x is Field => !!x);
        this.file(r.name, toCsv(sortRows(applyFilters(rows, s, r.rules, r.period), r.sortBy, r.asc), fields), r.format);
      },
      error: () => this.say(`"${r.name}" ${this.i18n.translate('REPORTS.PREPARE_FAILED_SUFFIX')}`),
    });
  }
  /** ponytail: CSV only in the browser; Excel / PDF need the report service, so those download as CSV too. */
  private file(name: string, csv: string, format = this.format()): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    this.say(this.i18n.translate(format === 'csv' ? 'REPORTS.REPORT_DOWNLOADED' : 'REPORTS.REPORT_DOWNLOADED_CSV_FALLBACK'));
  }
  say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2800);
  }
}
