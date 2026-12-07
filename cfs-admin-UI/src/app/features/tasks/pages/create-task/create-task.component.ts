import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, switchMap, tap, throwError } from 'rxjs';
import { EquipmentStore } from '../../../yard-map/Components/equipment-master/equipment.store';
import { ContainerSearch, Found, isGatedOut } from '../../container-search';
import { BASE, slotDetail } from '../optimize/optimize.component';
import { PageHeaderComponent } from '../../dialogs/task-header';
import {
  NEW_ENTRY, PRIORITIES, SettingsStore, TaskRef, TaskStore, TPriority, TStatus, TType, TYPES, apiError, typeName,
} from '../../task-store';
import { TaskApi } from '../../task-api';
import { ComboComponent } from '../../dialogs/task-combo';
import { dropSlots, footOf, tierName, TOP_TIER, YardMapService } from 'app/features/yard-map/yard-map.service';
import { slotLabel, usable } from 'app/operator/yard-routing';
import { StackViewComponent } from '../../dialogs/task-stack';
import { NewEquipmentComponent } from '../../dialogs/task-new-equipment';
import { NewOperatorComponent } from '../../dialogs/task-new-operator';
import { Alt } from '../../task-models';
import { TaskPrefs } from '../../task-prefs';

const DOT: Record<string, string> = { High: 'bg-red-500', Medium: 'bg-orange-400', Low: 'bg-sky-400' };

/** One step of the auto-built work plan for the selected container. */
interface PlanStep {
  id: string; // 'New': the server assigns the id
  title: string;
  note: string;
  priority: TPriority;
  main: boolean;
}

/** The slot name exactly as the Yard Map shows it on the square (e.g. E-21-E). */
const slotName = (s: { name?: string; code?: string }): string => (s.name || s.code || '').trim().toUpperCase();

/** The yard's two gates, offered first in Source / Destination (the route map draws to the real Gate In / Gate Out). */
const GATES = ['GATE IN', 'GATE OUT'] as const;

@Component({
  selector: 'app-create-task',
  standalone: true,
  imports: [PageHeaderComponent, FormsModule, RouterLink, ComboComponent, StackViewComponent, NewEquipmentComponent, NewOperatorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .lbl { display: block; margin-bottom: 4px; font-size: 13px; font-weight: 600; color: #1e293b; }
      .ctl { width: 100%; height: 40px; border: 1px solid #cbd5e1; border-radius: 8px; background-color: #fff; padding: 0 12px; font-size: 14px; color: #0f172a; }
      .ctl:disabled, .ctl[readonly] { background-color: #f1f5f9; cursor: default; }
      textarea.ctl { height: 80px; padding-top: 8px; resize: none; }
      .panel { border: 1px solid #e2e8f0; border-radius: 16px; background: #fff; padding: 18px; }
      .sec { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; font-size: 16px; font-weight: 800; color: #0f2851; }
      .num { display: inline-flex; height: 24px; width: 24px; align-items: center; justify-content: center; border-radius: 999px; background: #0069bc; font-size: 12px; font-weight: 800; color: #fff; }
      .tag { border-radius: 6px; background: #e2e8f0; padding: 3px 10px; font-size: 12px; font-weight: 600; color: #334155; }
      .kv { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; font-size: 13px; border-bottom: 1px dashed #e2e8f0; }
      .kv span:first-child { color: #64748b; }
      .kv b { text-align: right; }
      :host-context(.dark) .lbl, :host-context(.dark) .ctl, :host-context(.dark) .sec { color: #e2e8f0; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #334155; }
      :host-context(.dark) .ctl:disabled, :host-context(.dark) .ctl[readonly] { background-color: #1e293b; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      :host-context(.dark) .tag { background: #1e293b; color: #cbd5e1; }
      :host-context(.dark) .kv { border-color: #1e293b; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <app-page-header title="Create Task Screen" />

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <!-- Left -->
        <section class="panel !p-0">
          <div class="flex border-b border-slate-200 text-center text-sm font-bold dark:border-slate-800">
            @for (t of tabs; track t) {
              <button class="flex-1 py-3" [class]="tab() === t ? 'border-b-2 border-blue-700 text-slate-900 dark:text-white' : 'text-slate-500'" (click)="tab.set(t)">{{ t }}</button>
            }
          </div>

          @if (tab() === 'Create Task') {
            <div class="space-y-3 p-4">
              <div class="grid grid-cols-2 gap-3">
                <div><label class="lbl">Task ID <span class="font-normal text-slate-500">(auto)</span></label>
                  <input class="ctl font-semibold" [value]="nextId()" readonly aria-label="Task ID" /></div>
                <div><label class="lbl">Created <span class="font-normal text-slate-500">(auto)</span></label>
                  <input class="ctl" value="Captured when the task is created" readonly aria-label="Created" /></div>
              </div>

              <!-- Task Type and Priority first: the task type decides the AI suggestion, so it is picked before the container -->
              <div class="grid grid-cols-2 gap-3">
                <div><label class="lbl" for="ct-type">Task Type *</label>
                  <select id="ct-type" class="ctl" [ngModel]="type" [class.!border-red-400]="typeMissing()" (ngModelChange)="onTaskTypeChange($event)">
                    <option value="" disabled>Select task type</option>
                    @for (o of types; track o) {<option [value]="o">{{ typeName(o) }}</option>}
                  </select>
                  @if (typeMissing()) {<p class="mt-1 text-xs font-semibold text-red-600">Select a task type first.</p>}</div>
                @if (prefs.shows('fields', 'priority')) {
                <div><label class="lbl" for="ct-priority">Priority</label>
                  <div class="relative">
                    <span class="absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full" [class]="dot[priority]"></span>
                    <select id="ct-priority" class="ctl !pl-8" [(ngModel)]="priority">@for (o of priorities; track o) {<option>{{ o }}</option>}</select>
                  </div></div>
                }
              </div>

              <!-- Source Container: enabled once a task type is picked; AI Suggestion runs Parking AI for it -->
              <div>
                <label class="lbl" for="ct-container">Source Container</label>
                <div class="flex">
                  <div class="relative flex-1">
                    <span class="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-lg text-slate-400">search</span>
                    <input id="ct-container" class="ctl !rounded-r-none !pl-10 !pr-9 uppercase disabled:cursor-not-allowed disabled:opacity-60" [ngModel]="query" (ngModelChange)="onType($event)" (focus)="open.set(true)" (blur)="closeSuggestions()"
                      [disabled]="!type" (keyup.enter)="aiSuggest()" (keydown.escape)="open.set(false)" [placeholder]="type ? 'Type container no. e.g. GESU1234567' : 'Select a task type first'" autocomplete="off" role="combobox" [attr.aria-expanded]="open()" />
                    <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>

                    @if (open() && query.trim()) {
                      <ul class="absolute left-0 right-0 top-11 z-30 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-[#111a2e]" role="listbox">
                        @if (searching()) {<li class="px-3 py-2 text-xs text-slate-500">Searching inventory…</li>}
                        @for (h of hits(); track h.no) {
                          <li role="option" tabindex="0" class="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800" (mousedown)="select(h)" (keydown.enter)="select(h)">
                            <span><b>{{ h.no }}</b><span class="ml-2 text-xs text-slate-500">{{ h.sizeType }}{{ h.hint ? ' · ' + h.hint : '' }}</span></span>
                            <span class="rounded-full px-2 py-0.5 text-[10px] font-bold" [class]="h.gate ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'">{{ h.gate?.status || 'Yard' }}</span>
                          </li>
                        } @empty {
                          @if (!searching()) {<li class="px-3 py-2 text-xs text-slate-500">No container matching "{{ query.trim() }}" was found at the gate or in the yard.</li>}
                        }
                      </ul>
                    }
                  </div>
                  <button type="button" class="flex h-10 shrink-0 items-center gap-1.5 rounded-r-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                    [disabled]="busy()" (click)="aiSuggest()" title="Ask Parking AI for the best slot for this container and task type" data-ai-suggest>
                    <span class="material-icons text-lg" [class.animate-spin]="busy()">{{ busy() ? 'autorenew' : 'auto_awesome' }}</span>{{ busy() ? 'Working…' : 'AI Suggestion' }}
                  </button>
                </div>
                @if (error()) {<p class="mt-1 text-xs font-semibold text-red-600">{{ error() }}</p>}
              </div>

              <div class="grid grid-cols-2 gap-3">
                <!-- Status is always shown (defaults to Assigned) so the creator can see and change it. -->
                <div><label class="lbl">Status</label>
                  @if (blockers().length) {
                    <input class="ctl" value="Waiting (after dig-out moves)" readonly aria-label="Status" />
                  } @else {
                    <select class="ctl" [(ngModel)]="status">@for (o of statuses(); track o) {<option>{{ o }}</option>}</select>
                    @if (!prefs.shows('fields', 'operator')) {<p class="mt-1 text-xs text-slate-500">Assigned and In Progress need an operator. Switch on the Operator field in Task Settings to use them.</p>}
                  }</div>
                @if (prefs.shows('fields', 'due')) {
                <div><label class="lbl">Due Date &amp; Time</label>
                  <input class="ctl" type="datetime-local" [(ngModel)]="due" [min]="nowLocal()" aria-label="Due date and time" /></div>
                }
                @if (prefs.shows('fields', 'equipment')) {
                <div><label class="lbl">Equipment</label>
                  <app-combo [value]="equipment" (valueChange)="onEquipment($event)" [options]="equipmentOptions()" placeholder="Type or select equipment" createLabel="Create new equipment…" (create)="newEquipment()" inputClass="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200" /></div>
                }
                @if (prefs.shows('fields', 'operator')) {
                <div><label class="lbl">Operator</label>
                  <app-combo [value]="operator" (valueChange)="onOperator($event)" [options]="operatorOptions()" placeholder="Type or select operator" createLabel="Create new operator…" (create)="newOperator()" inputClass="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200" />
                  </div>
                }
              </div>

              @if (c(); as cn) {
                <div class="flex items-center justify-between rounded-xl bg-slate-100 p-4 dark:bg-slate-800/60">
                  <div>
                    <div class="text-xl font-black text-slate-900 dark:text-white">{{ cn.no }}</div>
                    <div class="text-base text-slate-700 dark:text-slate-300">{{ cn.sizeType }}{{ cn.containerType ? ' · ' + cn.containerType : '' }}{{ cn.isoCode ? ' (' + cn.isoCode + ')' : '' }}</div>
                    <div class="text-base text-slate-700 dark:text-slate-300">{{ cn.location }}</div>
                    @if (cn.gate; as g) {
                      <div class="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {{ g.status || 'Gate event' }}{{ g.truck ? ' · Truck ' + g.truck : '' }}{{ g.driver ? ' · ' + g.driver : '' }}{{ g.at ? ' · Gate in ' + g.at : '' }}
                      </div>
                    }
                    <!-- From the inventory record; — when it has none (sent with the task either way) -->
                    <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                      <dt class="text-slate-500">Container Type</dt><dd class="font-semibold text-slate-800 dark:text-slate-200">{{ cn.category?.containerType || '—' }}</dd>
                      <dt class="text-slate-500">Movement Category</dt><dd class="font-semibold text-slate-800 dark:text-slate-200">{{ cn.category?.movementCategory || '—' }}</dd>
                      <dt class="text-slate-500">Special Handling</dt><dd class="font-semibold text-slate-800 dark:text-slate-200">{{ cn.category?.specialHandling || '—' }}</dd>
                    </dl>
                  </div>
                </div>

                @if (cn.hold) {
                  <div class="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">
                    <b>Hold Detected</b> — Container is on HOLD ({{ cn.hold }}). Cannot be moved without approval.
                    <a routerLink="/tasks/manual" [queryParams]="{ container: cn.no }" class="ml-1 font-bold underline">Request Approval</a>
                  </div>
                }

                <div>
                  <div class="lbl">Source (current location from Yard Map)</div>
                  <div class="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                    <span class="flex items-center gap-2 text-sm"><span class="material-icons text-lg text-blue-600">place</span><b>{{ cn.location }}</b> ({{ cn.detail }})</span>
                  </div>
                </div>

                <div>
                  <div class="lbl">Suggested Destination (AI)</div>
                  <div class="flex items-center justify-between rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-2.5 dark:bg-emerald-950/30">
                    <span class="flex items-center gap-2 text-sm font-bold"><span class="material-icons text-lg text-emerald-600">auto_fix_high</span>{{ dest() }}</span>
                    <span class="flex items-center gap-3">
                      <span class="rounded-full bg-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-900">AI Score: {{ score() }}%</span>
                      <button class="text-sm font-medium text-blue-700 hover:underline" (click)="scoring.set(true)">View Scoring</button>
                      <button class="text-sm font-medium text-blue-700 hover:underline" (click)="showAlts.set(!showAlts())">View Alternatives</button>
                    </span>
                  </div>
                  @if (showAlts()) {
                    <ul class="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm dark:divide-slate-700 dark:border-slate-700">
                      @for (a of alts(); track a.slot) {
                        <li class="flex items-center justify-between px-3 py-2">
                          <span><b>{{ a.slot }}</b> <span class="ml-2 text-slate-500">Score {{ a.score }}%</span></span>
                          <button class="rounded-md border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800" (click)="pick(a.slot, a.score, a.tags)">Use</button>
                        </li>
                      }
                    </ul>
                  }
                </div>

                <div>
                  <div class="lbl">Rule-Based Recommendation</div>
                  <div class="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                    <span class="material-icons text-xl text-blue-600">check_circle</span>
                    <b class="text-sm">{{ dest() }}</b>
                    @for (t of tags(); track t) {<span class="tag">{{ t }}</span>}
                    <span class="material-icons-outlined ml-auto cursor-help text-lg text-blue-600" title="Tags show which yard rules this slot satisfies (Rehandle Strategy Settings).">info</span>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                  <div><label class="lbl">Source <span class="font-normal text-slate-500">({{ srcText.trim() ? 'typed' : 'yard location' }})</span></label>
                    <app-combo [value]="srcText" (valueChange)="srcText = $event" [options]="yardOptions()" [placeholder]="cn.location + ' (container location)'" inputClass="ctl font-semibold uppercase" /></div>
                  <div><label class="lbl">Destination <span class="font-normal text-slate-500">({{ overriding ? 'override' : destText.trim() ? 'typed' : 'AI / rules' }})</span></label>
                    <app-combo [value]="destText" (valueChange)="destText = $event" [options]="yardOptions()" [placeholder]="(overriding && overrideSlot ? overrideSlot : dest() || 'Pick a yard slot') + (destText.trim() || overriding ? '' : ' (AI pick)')" inputClass="ctl font-semibold uppercase" /></div>
                </div>
              }
            </div>
          } @else {
            <div class="space-y-2 p-4">
              @if (c(); as cn) {
                <p class="text-sm text-slate-600 dark:text-slate-300">Candidate slots for <b>{{ cn.no }}</b>, ranked by rule score.</p>
                @for (a of ranked(); track a.slot) {
                  <div class="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
                    <b class="w-20 text-sm">{{ a.slot }}</b>
                    @for (t of a.tags; track t) {<span class="tag">{{ t }}</span>}
                    <span class="ml-auto text-sm font-bold">{{ a.score }}%</span>
                    <button class="rounded-md border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-600" (click)="pick(a.slot, a.score, a.tags); tab.set('Create Task')">Use</button>
                  </div>
                }
              } @else {
                <p class="py-8 text-center text-sm text-slate-500">Look up a source container on the Create Task tab to see rule-based suggestions.</p>
              }
            </div>
          }
        </section>

        <!-- Right: override (hide / show), task summary, work plan, actions -->
        <div class="flex h-fit flex-col gap-4">
        <!-- Card 1: Override Destination -->
        <section class="panel">
          <div class="flex items-center justify-between gap-3">
            <label class="flex items-center gap-2 text-base font-medium text-slate-800 dark:text-slate-100">
              <input type="checkbox" class="h-5 w-5" [(ngModel)]="overriding" (ngModelChange)="onOverride()" /> Override Destination
            </label>
            <button type="button" class="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-slate-100 dark:text-sky-400 dark:hover:bg-slate-800" (click)="overrideOpen = !overrideOpen">
              <span class="material-icons text-base">{{ overrideOpen ? 'visibility_off' : 'visibility' }}</span>{{ overrideOpen ? 'Hide' : 'Show' }}
            </button>
          </div>
          @if (overrideOpen) {
            <div class="relative mt-3">
              <input class="ctl !pr-9" [disabled]="!overriding" [(ngModel)]="overrideSlot" placeholder="Search location..." list="slots" />
              <datalist id="slots">@for (s of slots(); track s) {<option [value]="s"></option>}</datalist>
              <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>
            </div>
            <label class="lbl mt-4">Reason for Override [Required]</label>
            <textarea class="ctl" [disabled]="!overriding" [(ngModel)]="reason" maxlength="200" placeholder="Max 200 characters"></textarea>
            @if (overriding) {<div class="text-right text-xs text-slate-500">{{ reason.length }}/200</div>}
          }
        </section>

        <!-- Card 3: Dependency Tree -->
        <section class="panel">
          <div class="mb-2 flex items-center justify-between">
            <h3 class="text-base font-extrabold text-[#0f2851] dark:text-white">Dependency Tree <span class="text-xs font-normal text-slate-500">(built automatically)</span></h3>
            <button type="button" class="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-slate-100 dark:text-sky-400 dark:hover:bg-slate-800" (click)="showTree.set(!showTree())">
              <span class="material-icons text-base">{{ showTree() ? 'visibility_off' : 'visibility' }}</span>{{ showTree() ? 'Hide' : 'Show' }}
            </button>
          </div>
          @if (!showTree()) {
          } @else if (!c()) {
            <p class="text-sm text-slate-500">Select a container to see what has to happen before it can move.</p>
          } @else if (c()!.hold) {
            <p class="text-sm font-semibold text-red-600">Blocked: container is on HOLD ({{ c()!.hold }}). Approval is required first.</p>
          } @else {
            <ol>
              @for (s of plan(); track s.id; let last = $last; let i = $index) {
                <li class="flex gap-2.5">
                  <div class="flex flex-col items-center">
                    <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" [class]="s.main ? 'bg-emerald-600' : 'bg-blue-600'">{{ i + 1 }}</span>
                    @if (!last) {<span class="my-0.5 w-0.5 flex-1 bg-slate-300"></span>}
                  </div>
                  <div class="mb-2.5 flex-1 text-sm"><b>{{ s.id }}</b> · {{ s.title }}<span class="block text-xs text-slate-500">{{ s.note }}</span></div>
                </li>
              }
            </ol>
            @if (!blockers().length) {<p class="text-xs text-slate-500">Nothing blocks this container: a single direct move.</p>}
            @if (pending().length) {
              <div class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <div class="flex items-center gap-2 font-bold"><span class="material-icons text-lg">warning</span> Create the cascading tasks first</div>
                <p class="mt-1">{{ pending().length }} container{{ pending().length > 1 ? 's' : '' }} above {{ c()!.no }} must be moved first ({{ pendingNames() }}). This task cannot be created until their cascading tasks exist.</p>
                <button type="button" class="mt-2 flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700" (click)="openPlanner()"><span class="material-icons text-base">account_tree</span>Go to Cascading Planner</button>
              </div>
            } @else if (blockers().length) {
              <p class="mt-2 text-xs font-semibold text-emerald-700">Cascading tasks are ready for all containers above.</p>
            }
          }
        </section>

        <!-- Card 2: Task Summary -->
        <section class="panel">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-extrabold text-[#0f2851] dark:text-white">Task Summary</h3>
            <button type="button" class="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-slate-100 dark:text-sky-400 dark:hover:bg-slate-800" (click)="showSummary.set(!showSummary())">
              <span class="material-icons text-base">{{ showSummary() ? 'visibility_off' : 'visibility' }}</span>{{ showSummary() ? 'Hide' : 'Show' }}
            </button>
          </div>
          @if (showSummary()) {<div class="mt-2">
          <div class="kv"><span>Task ID</span><b>{{ nextId() }}</b></div>
          @if (prefs.shows('fields', 'type')) {<div class="kv"><span>Type</span><b>{{ type }}</b></div>}
          @if (prefs.shows('fields', 'priority')) {<div class="kv"><span>Priority</span><b>{{ priority }}</b></div>}
          <div class="kv"><span>Status</span><b>{{ blockers().length ? 'Waiting' : status }}</b></div>
          <div class="kv"><span>Container No.</span><b>{{ c()?.no ?? '—' }}</b></div>
          <div class="kv"><span>Source</span><b>{{ finalSource() || '—' }}</b></div>
          <div class="kv"><span>Destination</span><b>{{ finalDest() || '—' }}{{ overriding && overrideSlot ? ' (override)' : '' }}</b></div>
          @if (prefs.shows('fields', 'equipment')) {<div class="kv"><span>Equipment</span><b>{{ equipment || '—' }}</b></div>}
          @if (prefs.shows('fields', 'operator')) {<div class="kv"><span>Operator</span><b>{{ operator || 'Unassigned' }}</b></div>}
          @if (prefs.shows('fields', 'due')) {<div class="kv"><span>Due Time</span><b>{{ dueLabel() }}</b></div>}
          <div class="kv"><span>Created</span><b class="font-normal text-slate-500">auto on create</b></div>

          </div>}
        </section>

        <!-- Actions -->
        @if (formError()) {<p class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{{ formError() }}</p>}
        <div class="grid grid-cols-2 gap-4">
            <button class="h-11 rounded-lg border border-slate-300 text-base font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="cancel()">Cancel</button>
            <button class="h-11 rounded-lg bg-amber-400 text-base font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50" [disabled]="!c() || creating() || pending().length > 0" [title]="pending().length ? 'Create the cascading tasks first' : ''" (click)="create()">{{ creating() ? 'Creating…' : 'Validate + Create' }}</button>
        </div>
        </div>
      </div>
    </div>

      @if (newEq()) {<app-new-equipment (closed)="newEq.set(false)" (created)="onEquipment($event)" />}
      @if (addingOperator()) {<app-new-operator (closed)="addingOperator.set(false)" (created)="addOperator($event)" />}

      @if (scoring()) {
        <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" (click)="scoring.set(false)">
          <div class="max-h-[92vh] w-full max-w-4xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-[#0b1324]" (click)="$event.stopPropagation()" role="dialog" aria-label="Optimization Recommendation Panel">
            <div class="mb-3 flex items-center justify-between">
              <h2 class="text-lg font-extrabold text-[#0f2851] dark:text-white">{{ popTab() === 'optimize' ? 'Optimization Recommendation Panel' : 'Stack Details – ' + (c()?.detail || c()?.location) }}</h2>
              <button class="material-icons rounded-full p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" (click)="scoring.set(false)" aria-label="Close">close</button>
            </div>
            <div class="mb-4 flex gap-1 border-b border-slate-200 dark:border-slate-700" role="tablist">
              @for (t of popTabs; track t[0]) {
                <button type="button" role="tab" [attr.aria-selected]="popTab() === t[0]" (click)="popTab.set(t[0])"
                  class="-mb-px cursor-pointer border-b-2 px-4 pb-2 text-sm font-semibold transition"
                  [class]="popTab() === t[0] ? 'border-blue-600 text-blue-700 dark:text-sky-400' : 'border-transparent text-slate-600 hover:text-blue-700 dark:text-slate-300'">{{ t[1] }}</button>
              }
            </div>
            @if (popTab() === 'stack') {
              <app-stack-view [found]="c()" [dest]="finalDest()" [optimize]="true" (showOptimization)="popTab.set('optimize')" />
            }
            @if (popTab() === 'optimize' && cascadeSteps().length) {
              <!-- Parking AI cascading pick: the container is under others; each one first goes to an AI buffer slot -->
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-3 text-xl font-bold text-[#0f2851] dark:text-white">Cascading Pick <span class="rounded-lg bg-amber-300 px-3 py-0.5 text-sm text-slate-900">AI Recommended</span></div>
                <button type="button" class="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700" (click)="openPlanner()"><span class="material-icons text-lg">account_tree</span>Open Cascading Planner</button>
              </div>
              @if (c()?.cascade?.rationale; as why) {<p class="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{{ why }}</p>}
              @for (s of cascadeSteps(); track s.step) {
                <section class="mb-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">{{ s.step }}</span>
                    <b class="text-slate-900 dark:text-white">{{ s.containerNo }}</b>
                    <span class="text-sm text-slate-600 dark:text-slate-400">{{ s.size ? s.size + ' ft · ' : '' }}at {{ s.from }}</span>
                    <span class="material-icons text-base text-slate-400">arrow_forward</span>
                    <b class="text-blue-700 dark:text-sky-400">{{ s.buffer }}</b>
                    <span class="text-xs text-slate-500">AI buffer slot</span>
                  </div>
                  @if (s.instruction) {<p class="mt-1.5 text-sm text-slate-700 dark:text-slate-300">{{ s.instruction }}</p>}
                  <h3 class="mt-3 border-b border-slate-200 pb-1.5 text-sm font-extrabold text-[#0f2851] dark:border-slate-700 dark:text-white">Suggested Buffer Slots</h3>
                  @for (o of s.options; track o.slot) {
                    <div class="flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
                      <b class="w-24 text-sm text-slate-900 dark:text-white">{{ o.slot }}</b>
                      <span class="text-sm font-bold" [class]="o.score >= 75 ? 'text-emerald-700' : 'text-amber-600'">{{ o.score }}%</span>
                      @for (t of o.tags; track t) {<span class="tag">{{ t }}</span>}
                      @if (o.slot === s.buffer) {<span class="ml-auto rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Recommended</span>}
                    </div>
                  }
                </section>
              }
              <p class="text-sm text-slate-700 dark:text-slate-300">Then <b>{{ c()?.no }}</b> at {{ c()?.cascade?.target || c()?.location }} is free to pick. Create the cascading tasks in the Cascading Planner first.</p>
            } @else if (popTab() === 'optimize') {
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-3 text-xl font-bold text-[#0f2851] dark:text-white">Best Destination Slot <span class="rounded-lg bg-amber-300 px-3 py-0.5 text-sm text-slate-900">AI Recommended</span></div>
            </div>
            <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
              <section class="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div class="text-sm text-slate-600 dark:text-slate-400">Location</div>
                <div class="text-3xl font-black text-slate-900 dark:text-white">{{ dest() }}</div>
                <div class="mt-3 flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <span class="material-icons flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 text-2xl text-amber-500">emoji_events</span>
                  <div><div class="text-sm text-slate-700 dark:text-slate-300">Suitability Score</div>
                    <div class="text-3xl font-black" [class]="score() >= 75 ? 'text-emerald-700' : 'text-amber-600'">{{ score() }}% <span class="text-xl">{{ score() >= 90 ? 'Excellent' : score() >= 75 ? 'Good' : 'Fair' }}</span></div></div>
                </div>
                <div class="mt-3 text-sm text-slate-800 dark:text-slate-200">{{ slotInfo() }}</div>
                <div class="mt-2 flex flex-wrap gap-2">@for (t of tags(); track t) {<span class="tag">{{ t }}</span>}</div>
              </section>
              <section class="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <h3 class="mb-1 border-b border-slate-200 pb-2 text-base font-extrabold text-[#0f2851] dark:border-slate-700 dark:text-white">Other Recommendations</h3>
                @for (a of others(); track a.slot) {
                  <div class="flex flex-wrap items-center gap-2 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800">
                    <b class="w-24 text-sm text-slate-900 dark:text-white">{{ a.slot }}</b>
                    <span class="text-sm font-bold" [class]="a.score >= 75 ? 'text-emerald-700' : 'text-amber-600'">{{ a.score }}%</span>
                    @for (t of a.tags; track t) {<span class="tag">{{ t }}</span>}
                    <button class="ml-auto rounded-md border border-slate-300 px-2 py-0.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800" (click)="pick(a.slot, a.score, a.tags)">Use</button>
                  </div>
                } @empty {
                  <p class="py-2 text-sm text-slate-500">No other recommendations.</p>
                }
                <h3 class="mb-1 mt-4 border-b border-slate-200 pb-2 text-base font-extrabold text-[#0f2851] dark:border-slate-700 dark:text-white">Scoring Breakdown</h3>
                @for (f of factors(); track f.label) {
                  <div class="flex items-center gap-3 border-b border-slate-100 py-2.5 last:border-0 dark:border-slate-800">
                    <span class="material-icons-outlined flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-lg text-emerald-700">{{ f.icon }}</span>
                    <span class="w-44 shrink-0 text-sm font-medium text-slate-800 dark:text-slate-200">{{ f.label }}</span>
                    <span class="w-9 text-xs text-slate-600 dark:text-slate-400">{{ f.weight }}%</span>
                    <span class="h-2 flex-1 rounded-full bg-slate-200 dark:bg-slate-700"><span class="block h-full rounded-full" [style.width.%]="f.score" [class]="f.score >= 80 ? 'bg-emerald-600' : 'bg-amber-400'"></span></span>
                    <b class="w-8 text-right text-sm text-slate-900 dark:text-white">{{ f.score }}</b>
                    <span class="hidden w-44 shrink-0 rounded-md bg-slate-200 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300 md:inline-block">{{ f.note }}</span>
                  </div>
                }
              </section>
            </div>
            }
          </div>
        </div>
      }
  `,
})
export class CreateTaskComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly search = inject(ContainerSearch);

  /** Task types offered here: Cascading tasks are made in the Cascading Planner, not on Create Task. */
  readonly types = TYPES.filter((t) => t !== 'Cascading');
  readonly typeName = typeName;
  readonly priorities = PRIORITIES;
  private readonly ref = inject(TaskRef);
  private readonly api = inject(TaskApi);
  readonly slots = this.ref.slots;
  readonly dot = DOT;
  /**
   * The API refuses ASSIGNED / IN_PROGRESS without an operator (OPERATOR_REQUIRED). With the Operator field switched
   * off in Task Settings there is no way to pick one, so those two statuses are not offered.
   */
  readonly statuses = computed<TStatus[]>(() =>
    this.prefs.shows('fields', 'operator') ? ['Unassigned', 'Assigned', 'In Progress', 'Waiting', 'On Hold'] : ['Unassigned', 'Waiting', 'On Hold'],
  );
  private readonly registered = inject(EquipmentStore);
  readonly equipmentList = this.registered.registered; // everything registered in Admin > Equipment
  readonly operatorList = this.ref.operators;

  // form fields (all the task-list columns)
  /** Empty until picked: the container box and AI Suggestion wait for it. */
  type: TType | '' = '';
  priority: TPriority = 'Medium';
  /** Unassigned until an operator is picked (picking one moves it to Assigned). */
  status: TStatus = 'Unassigned';
  equipment = '';
  operator = '';
  /** datetime-local value; defaults to 2 hours from now. */
  due = this.local(Date.now() + 2 * 3_600_000);
  query = '';
  overriding = false;
  /** The override fields are hidden until Show is clicked (ticking the checkbox also shows them). */
  overrideOpen = false;
  overrideSlot = '';
  /** Source / destination typed by hand; empty = the yard location / the AI pick. */
  srcText = '';
  destText = '';
  /** Slots of the Yard Map (the squares drawn on it): Block-Bay-Row labels, e.g. C-27-A. A typed location must be one of them so the route can be drawn. */
  private readonly yard = inject(YardMapService);
  readonly yardLabels = computed(() => {
    const all = this.yard.slots();
    const list = usable(all).length ? usable(all) : all; // slots with coordinates first (they can be routed)
    return [...new Set(list.map(slotName).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); // A-1-A, A-2-A ... E-21-E
  });
  /** Source / Destination choices: the two gates first (as on the Yard Map), then the yard slots block by block. */
  readonly yardOptions = computed(() => [...GATES, ...this.yardLabels()].map((value) => ({ value })));
  /**
   * The yard slot label a typed location means (exact label or slot code), or '' when it is not a Yard Map slot.
   * A tier may follow the slot: A-1-A-G (ground), A-1-A-1, A-1-A-2 ... is kept as typed, tier included.
   */
  private yardSlot(text: string): string {
    const t = text.trim().toUpperCase().replace(/\s+/g, ' ');
    if ((GATES as readonly string[]).includes(t)) return t; // GATE IN / GATE OUT
    const find = (v: string) => this.yard.slots().find((x) => slotName(x).toUpperCase() === v || x.code?.toUpperCase() === v || slotLabel(x) === v);
    const s = find(t);
    if (s) return slotName(s);
    const m = /^(.+)-(G|[1-9])$/.exec(t);
    const base = m && find(m[1]);
    return base ? `${slotName(base)}-${m![2]}` : '';
  }
  /**
   * Why the destination cannot take the container, '' when it can. A stack has tiers G, 1, 2 and 3 only (nothing above):
   * a tier above 3 is refused; a named tier (F-1-A-2) must be free; with or without a tier, a stack whose G, 1, 2 and 3
   * all hold (or are promised by an open task to) other containers is full.
   */
  private tierProblem(dest: string, cn: { no: string; sizeType: string }): string {
    const at = dropSlots(dest, footOf(cn.sizeType));
    if (!at) return '';
    const fromApi = this.apiTierProblem(at, cn.no);
    if (fromApi != null) return fromApi;
    if (at.tier != null && at.tier > TOP_TIER) return `${dest}: the stack has tiers G, 1, 2 and ${TOP_TIER} only, nothing above.`;
    const key = (n: string) => n.trim().toUpperCase().replace(/^([A-Z0-9]+-\d+-[A-Z])-\d+$/, '$1');
    const names = new Set(at.names.map(key));
    const taken = this.yard
      .slots()
      .filter((s) => names.has(key(s.name)))
      .flatMap((s) => s.tiers ?? [])
      .filter((t) => t.containerNo !== cn.no && t.tier >= 0 && t.tier <= TOP_TIER);
    const used = new Set(taken.map((t) => t.tier));
    if (used.size > TOP_TIER) return `${at.block} is full: tiers G, 1, 2 and ${TOP_TIER} are all occupied. No container can be dropped there; pick another slot.`;
    // without a tier the container goes on top of the highest one, so a taken tier 3 leaves no room
    if (at.tier == null) return used.has(TOP_TIER) ? `${at.block}: tier ${TOP_TIER} (the top) is occupied, nothing can go above it. Type a free lower tier (e.g. ${at.block}-G) or pick another slot.` : '';
    const other = taken.find((t) => t.tier === at.tier);
    return other ? `Tier ${tierName(at.tier)} of ${at.block} already holds ${other.containerNo}. Pick a free tier or leave the tier off to use the next free one.` : '';
  }
  /**
   * The same check on the tiers GET /yard/slots lists for the slot (one row per tier: tier, isAvailable, occupied,
   * containerNo). Only the tiers it lists exist (today 1, 2, 3; G once the backend adds it). A 40 ft drop needs the tier
   * free on both 20 ft slots. null when the API has no rows for the slot (the Yard Map check above is used then).
   */
  private apiTierProblem(at: { names: string[]; tier?: number; block: string }, containerNo: string): string | null {
    const key = (n: string) => n.trim().toUpperCase().replace(/^([A-Z0-9]+-\d+-[A-Z])-(G|\d+)$/, '$1');
    const per = at.names.map((n) => this.ref.yardTierItems().filter((r) => key(r.name) === key(n)));
    if (per.some((l) => !l.length)) return null;
    const tierOf = (r: { extra?: any }) => (/^g$/i.test(String(r.extra?.tier)) ? 0 : Number(r.extra?.tier));
    const tiers = [...new Set(per.flat().map(tierOf))].filter(Number.isFinite).sort((a, b) => a - b);
    const free = (t: number) =>
      per.every((l) => l.some((r) => tierOf(r) === t && r.extra?.isAvailable !== false && (!r.extra?.occupied || r.extra?.containerNo === containerNo)));
    const list = tiers.map(tierName).join(', ');
    if (at.tier == null) return tiers.some(free) ? '' : `${at.block} is full: tiers ${list} are all occupied. No container can be dropped there; pick another slot.`;
    if (!tiers.includes(at.tier)) return `${at.block} has tiers ${list} only.`;
    if (free(at.tier)) return '';
    const left = tiers.filter(free).map(tierName).join(', ');
    return `Tier ${tierName(at.tier)} of ${at.block} is occupied. ${left ? `Free tiers: ${left}.` : 'No free tier; pick another slot.'}`;
  }
  reason = '';

  readonly tabs = ['Create Task', 'Rule-Based Suggestion'];
  readonly tab = signal('Create Task');
  readonly showAlts = signal(false);
  /** The server assigns the task id when the task is created. */
  readonly nextId = computed(() => 'Assigned on create');
  readonly creating = signal(false);
  readonly loadingContainer = signal(false);
  readonly open = signal(false);
  readonly searching = signal(false);
  readonly hits = signal<Found[]>([]);
  private readonly typed = new Subject<string>();
  readonly c = signal<Found | undefined>(undefined);
  /** Optimization Recommendation Panel popup (Screen 05) for the AI destination. */
  readonly scoring = signal(false);
  /** The popup shows the stack first (as on the operator tablet); Optimization and the Cascading Planner link are its other tabs. */
  readonly popTab = signal<'stack' | 'optimize'>('optimize');
  // The Cascading Planner is reached from the AI Recommendation tab (its Open Cascading Planner button), not a tab of its own.
  readonly popTabs: ['stack' | 'optimize', string][] = [['optimize', 'AI Recommendation'], ['stack', 'Stack Details']];
  openPlanner(): void {
    const no = this.c()?.no;
    this.scoring.set(false);
    // The task type and destination picked here go along: the planner's container-move call sends the type, and its
    // POST /tasks/linked main task goes to this destination.
    const dest = this.finalDest().trim();
    this.router.navigate(['/tasks/cascading'], { queryParams: { ...(no ? { container: no } : {}), ...(this.type ? { type: this.type } : {}), ...(dest ? { dest } : {}) } });
  }
  readonly rerunning = signal(false);
  private readonly rerunTick = signal(0);
  readonly slotInfo = computed(() => slotDetail(this.dest()));
  /** The 7-factor score breakdown of the destination being shown (from the recommendation / scoring API). */
  readonly factors = computed(() => {
    this.rerunTick();
    const list = this.chosen()?.factors ?? this.c()?.suggested.factors ?? [];
    return list.map((f, i) => ({ icon: BASE[i]?.icon ?? 'tune', label: f.name, weight: f.weight, score: f.score, note: f.note }));
  });
  /** Re-run Optimization: ask Parking AI again (POST /parking-ai/api/v2/planning/container-move) and show its new picks. */
  rerunScoring(): void {
    const cn = this.c();
    if (!cn?.moveRequest) return;
    cn.moveRequest.task_type = this.type;
    this.rerunning.set(true);
    // Re-run with the task type selected now (it may have changed since the first suggestion).
    this.api.containerMove({ ...cn.moveRequest, ...(this.type ? { task_type: this.type } : {}) }).subscribe({
      next: (rec) => {
        this.rerunning.set(false);
        if (!rec.suggested) return void this.notifier.show(`No suitable yard slot was found for ${cn.no}. Choose a destination manually.`, 'warning');
        this.chosen.set(undefined);
        this.c.set({ ...cn, suggested: rec.suggested, alternatives: rec.alternatives });
        this.notifier.show(`Best yard slot for ${cn.no}: ${rec.suggested.slot} (score ${rec.suggested.score}%).`, 'success');
      },
      error: (err) => {
        this.rerunning.set(false);
        this.notifier.show(apiError(err, `Yard slot suggestions for ${cn.no} could not be refreshed.`), 'error');
      },
    });
  }
  onTaskTypeChange(newType: TType): void {
    this.type = newType;
    this.typeMissing.set(false);
    const cn = this.c();
    if (cn?.moveRequest) {
      cn.moveRequest.task_type = newType;
      this.rerunScoring();
    }
  }
  readonly error = signal('');
  readonly formError = signal('');
  /** Chosen AI/rule slot (starts as the AI suggestion). */
  private readonly chosen = signal<{ slot: string; score: number; tags: string[]; factors?: Alt['factors']; label?: string } | undefined>(undefined);

  readonly dest = computed(() => this.chosen()?.slot ?? this.c()?.suggested.slot ?? '');
  readonly score = computed(() => this.chosen()?.score ?? this.c()?.suggested.score ?? 0);
  readonly tags = computed(() => this.chosen()?.tags ?? this.c()?.suggested.tags ?? []);
  readonly alts = computed(() => this.c()?.alternatives ?? []);
  readonly ranked = computed(() => (this.c() ? [this.c()!.suggested, ...this.c()!.alternatives] : []));
  /** Every API recommendation except the slot shown as the destination (Optimization panel, right side). */
  readonly others = computed(() => this.ranked().filter((a) => a.slot && a.slot !== this.dest()));
  /** Destination that will be saved: the override when ticked, else the AI / rule pick. */
  finalDest(): string {
    return this.overriding && this.overrideSlot ? this.overrideSlot : this.destText.trim() || this.dest();
  }
  /** Source that will be saved: what was typed, else the container's yard location. */
  finalSource(): string {
    return this.srcText.trim() || this.c()?.location || '';
  }

  /** Containers stacked above the selected one: they must be moved out of the way first. */
  /** Parking AI's cascading steps (container-move mode CASCADING_PICK): shown in the AI Recommendation tab. */
  readonly cascadeSteps = computed(() => this.c()?.cascade?.steps ?? []);
  /** Containers above this one: Parking AI's cascading plan when it gave one, else the YardOps record's. */
  readonly blockers = computed(() => {
    const steps = this.c()?.cascade?.steps ?? [];
    if (steps.length) return steps.map((s) => ({ no: s.containerNo, location: s.from }));
    return this.c()?.aboveDetail ?? (this.c()?.above ?? []).map((no) => ({ no, location: '' }));
  });

  /** Blockers that still have no active Cascading task: the main task cannot be created until they do. */
  readonly showSummary = signal(true);
  readonly showTree = signal(true);
  // Dig-out moves made by Create Linked Tasks (POST /tasks/linked) are REHANDLE tasks; older ones were Cascading.
  readonly pending = computed(() => this.blockers().filter((b) => !this.store.tasks().some((t) => (t.type === 'Cascading' || t.type === 'Rehandle') && t.container === b.no && t.status !== 'Cancelled' && t.status !== 'Failed')));
  readonly pendingNames = computed(() => this.pending().map((b) => b.no).join(', '));

  /** The dependency chain this task needs, built as soon as a container is selected. */
  plan(): PlanStep[] {
    const cn = this.c();
    if (!cn) return [];
    const bl = this.blockers();
    const temp = this.settings.settings().tempArea;
    const steps: PlanStep[] = bl.map((b, i) => ({
      id: 'New', title: `Move ${b.no} → ${temp}`, note: `Dig-out ${i + 1} of ${bl.length} · from ${b.location}`, priority: i === 0 ? 'High' : 'Medium', main: false,
    }));
    steps.push({ id: 'New', title: `Move ${cn.no} → ${this.finalDest() || '…'}`, note: `From ${this.finalSource()}${bl.length ? ' · unlocks after the dig-out moves complete' : ''}`, priority: this.priority, main: true });
    return steps;
  }

  constructor() {
    this.yard.loadDrops(); // which slots hold containers (the slot pickers)
    // "Create Task" from Inventory / Gate Events: /tasks/create?container=XXXX fills the container number.
    const preset = inject(ActivatedRoute).snapshot.queryParamMap.get('container');
    if (preset) this.query = preset.trim().toUpperCase();
    // Status starts Unassigned; a status the current fields do not offer falls back to Unassigned.
    effect(() => {
      if (!this.statuses().includes(this.status)) this.status = 'Unassigned';
    });
    // Typeahead: GET /inventory/containers matched by container number; debounced while typing.
    this.typed
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        tap(() => this.searching.set(true)),
        switchMap((q) => this.search.searchInYard(q)),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((hits) => {
        this.hits.set(hits);
        this.searching.set(false);
      });
  }

  nowLocal(): string {
    return this.local(Date.now());
  }
  dueLabel(): string {
    const ms = this.due ? new Date(this.due).getTime() : NaN;
    return Number.isNaN(ms) ? '—' : new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  }
  private local(ms: number): string {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  onType(v: string): void {
    this.query = v.toUpperCase();
    this.open.set(true);
    this.typed.next(this.query.trim());
    // Nothing is loaded while typing: the AI Suggestion button (or Enter) asks Parking AI.
  }
  closeSuggestions(): void {
    setTimeout(() => this.open.set(false), 120);
  }

  readonly equipmentOptions = computed(() => this.equipmentList().map((o) => ({ value: o.id, hint: o.type })));
  readonly operatorOptions = computed(() => this.operatorList().map((o) => ({ value: o })));
  onEquipment(v: string): void {
    this.equipment = v.trim();
  }
  /** "Create new equipment" / "Create new operator" open a small form here and select what was just created. */
  readonly prefs = inject(TaskPrefs);
  readonly newEq = signal(false);
  newEquipment(): void {
    this.newEq.set(true);
  }
  /** "Create new operator": a popup that creates the operator as a user (Operator role), no page change. */
  readonly addingOperator = signal(false);
  newOperator(): void {
    this.addingOperator.set(true);
  }
  addOperator(op: { id: string; name: string }): void {
    this.ref.addOperator(op.name, op.id);
    this.onOperator(op.name);
  }
  /** Picking an operator moves Unassigned -> Assigned. Clearing it leaves the chosen status as it is. */
  onOperator(v: string): void {
    this.operator = v.trim();
    if (this.operator && this.status === 'Unassigned') this.status = 'Assigned';
  }

  /** A container that has gated out is not in the yard any more: no task can be created for it. */
  private gatedOut(h: Found): boolean {
    return isGatedOut(h);
  }

  /** A suggestion picked from the list: fills the container box only. AI Suggestion then loads it. */
  select(h: Found): void {
    this.query = h.no;
    this.open.set(false);
    this.error.set('');
  }

  /**
   * AI Suggestion button (or Enter): finds the typed container and asks Parking AI for it with the selected task type,
   * then opens the AI Recommendation popup. Every click asks again, so a changed container, task type or detail is used.
   */
  aiSuggest(): void {
    // Every click either asks the APIs or says why it cannot (the button is only disabled while it is working).
    if (this.busy()) return;
    if (!this.type) {
      this.typeMissing.set(true);
      return void this.error.set('Select a task type first, then click AI Suggestion.');
    }
    if (!this.query.trim()) return void this.error.set('Type a container number (e.g. GESU1234567), then click AI Suggestion.');
    this.typeMissing.set(false);
    this.error.set('');
    this.open.set(false);
    this.lookup();
  }
  /** Finding the container or asking Parking AI. */
  readonly busy = computed(() => this.searching() || this.loadingContainer());
  /** Shown under Task Type when AI Suggestion is used before a type is picked. */
  readonly typeMissing = signal(false);

  /** Loads the container (location, holds, stack) and the Parking AI suggestion for the current task type. */
  private run(h: Found): void {
    if (this.gatedOut(h)) {
      this.query = h.no;
      this.c.set(undefined);
      this.error.set(`Container ${h.no} has gated out and is not in the yard. A task can be created only for a container in the yard or with a gate entry.`);
      return;
    }
    this.query = h.no;
    this.chosen.set(undefined);
    this.srcText = '';
    this.destText = '';
    this.showAlts.set(false);
    this.error.set('');
    this.formError.set('');
    this.loadingContainer.set(true);
    this.loadingNo = h.no;
    // A different container picked meanwhile: drop the earlier load, so only the latest one fills the panel.
    this.loadSub?.unsubscribe();
    // Container 360, holds, the containers above it and the AI recommendation, then the Optimization Recommendation Panel.
    this.loadSub = this.search.load(h, { taskType: this.type }).subscribe({
      next: (full) => {
        this.loadingNo = '';
        this.loadingContainer.set(false);
        // Reefer from the size text or the gate's ISO code (type letter R, e.g. 45R1).
        if (full.sizeType.includes('Reefer') || /^\w{2}R/i.test(full.isoCode ?? '')) this.equipment = this.registered.registered().find((m) => m.type === 'Reach Stacker')?.id ?? this.equipment; // reefers need a reach stacker
        this.c.set(full);
        // Parking AI did not answer (its error is caught so the container still loads): say so instead of nothing.
        if (!full.suggested?.slot) this.error.set(`Parking AI gave no slot suggestion for ${h.no} (the AI service may be unavailable). Pick a destination yourself, or try again.`);
        this.popTab.set('optimize');
        this.scoring.set(true);
      },
      error: (err) => {
        this.loadingNo = '';
        this.loadingContainer.set(false);
        this.c.set(undefined);
        this.error.set(apiError(err, `Container ${h.no} could not be loaded.`));
      },
    });
  }
  /** Container number being loaded now ('' when none), and that load. */
  private loadingNo = '';
  private loadSub?: Subscription;

  /** The typed number: exact match from the suggestions, else ask the inventory API for that exact number; then run. */
  private lookup(): void {
    const q = this.query.trim().toUpperCase();
    const exact = this.hits().find((x) => x.no === q);
    if (exact) return this.run(exact);
    this.searching.set(true);
    this.search.search(q).subscribe((list) => {
      this.searching.set(false);
      const found = list.find((x) => x.no === q);
      if (found) return this.run(found);
      this.c.set(undefined);
      this.error.set(`Container ${q || ''} is not in the yard and has no gate entry. A task can be created only for a container in the yard or with a gate entry.`);
    });
  }
  pick(slot: string, score: number, tags: string[]): void {
    const alt = this.ranked().find((x) => x.slot === slot);
    this.chosen.set({ slot, score, tags, factors: alt?.factors, label: alt?.label });
    this.showAlts.set(false);
  }
  toggleOverride(): void {
    this.overriding = !this.overriding;
    this.onOverride();
  }
  onOverride(): void {
    if (this.overriding) this.overrideOpen = true;
    if (!this.overriding) {
      this.overrideSlot = '';
      this.reason = '';
    }
    this.formError.set('');
  }
  cancel(): void {
    this.router.navigate(['/tasks/list']);
  }

  /** Show a validation problem inline and as a notification. */
  private fail(msg: string): void {
    this.formError.set(msg);
    this.notifier.show(msg, 'error');
  }

  create(): void {
    const cn = this.c();
    if (!cn) return;
    const type = this.type;
    if (!type) { this.typeMissing.set(true); return void this.fail('Select a task type first.'); }
    if (cn.hold) return void this.fail(`Container ${cn.no} is on hold (${cn.hold}). Use Request Approval to move it.`);
    let destination = this.destText.trim().toUpperCase() || this.dest();
    let source = this.finalSource().toUpperCase();
    // A typed source / destination has to be a Yard Map slot (checked once the Yard Map slots are loaded).
    if (this.yardLabels().length) {
      if (this.srcText.trim()) { source = this.yardSlot(this.srcText); if (!source) return void this.fail('Source must be a Yard Map slot, e.g. C-27-A, with an optional tier: C-27-A-G, C-27-A-1, C-27-A-2 ...'); }
      // A typed destination that matches a Yard Map slot (or its code) uses that slot's name; anything else is sent as typed.
      if (this.destText.trim()) destination = this.yardSlot(this.destText) || destination;
    }
    if (this.overriding) {
      const slot = this.overrideSlot.trim().toUpperCase();
      if (!this.slots().includes(slot)) return void this.fail('Select a valid override location.');
      if (!this.reason.trim()) return void this.fail('A reason for the override is required.');
      destination = slot;
    }
    // checked on the final destination, override included
    const busy = this.tierProblem(destination, cn);
    if (busy) return void this.fail(busy);
    // A 40 ft position is two physical 20 ft slots (B-2-B-G = B-1-B-G + B-3-B-G); tierProblem above has checked both.
    // The even slot the AI suggested is sent as is; if the backend refuses it, the task is saved on the first odd slot
    // (B-1-B-G), which every screen still shows as B-2-B-G (slotLabel).
    const forty = dropSlots(destination, footOf(cn.sizeType));
    const oddSlot = forty?.size === 40 ? forty.names[0] + (forty.tier == null ? '' : `-${tierName(forty.tier)}`) : '';
    const fallback = oddSlot && oddSlot !== destination ? oddSlot : '';
    // Due is optional: hidden or left empty = no due time is sent.
    const dueMs = this.prefs.shows('fields', 'due') && this.due ? new Date(this.due).getTime() : NaN;
    if (!Number.isNaN(dueMs) && dueMs < Date.now() - 60_000) return void this.fail('Due date and time must be in the future.');
    const bl = this.blockers();
    const status: TStatus = this.status;
    if (this.pending().length) return void this.fail(`Create the cascading tasks first for: ${this.pendingNames()}.`);
    if (!bl.length && (status === 'Assigned' || status === 'In Progress') && !this.operator) {
      return void this.fail(`Select an operator for a task that is ${status}.`);
    }
    this.formError.set('');


    // One call: the server also creates the dig-out tasks (each waiting for the previous one) when the container is buried.
    this.creating.set(true);
    const body = (dest: string) => ({
      type, priority: this.priority, status: bl.length ? 'Waiting' as TStatus : status, container: cn.no, containerSize: cn.sizeType, containerIso: cn.isoCode, category: cn.category, source, dest,
      equipment: this.prefs.shows('fields', 'equipment') ? this.equipment : '', equipmentId: this.prefs.shows('fields', 'equipment') ? this.ref.equipmentId(this.equipment) : undefined,
      operator: this.operator || 'Unassigned', operatorId: this.ref.operatorId(this.operator), due: Number.isNaN(dueMs) ? undefined : dueMs,
      ...(this.overriding ? { overrideReason: this.reason.trim() } : {}),
    });
    this.store
      .add(body(destination))
      .pipe(
        // 4xx = refused, nothing created: retry once on the odd slot. Other errors (network, 5xx) are reported as they are.
        catchError((err) => fallback && err?.status >= 400 && err?.status < 500
          ? this.store.add(body(fallback)).pipe(tap(() => (destination = fallback)))
          : throwError(() => err)),
      )
      .subscribe({
        next: (created) => {
          const main = created.find((x) => x.container === cn.no && x.type !== 'Cascading') ?? created[0];
          const same = (x?: string, y?: string) => (x ?? '').trim().toUpperCase() === (y ?? '').trim().toUpperCase();
          const finish = () => {
            this.creating.set(false);
            const when = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
            const extra = Math.max(0, created.length - 1);
            this.notifier.show(`Task created: ${main?.id ?? ''} · ${when}${extra ? ` (+${extra} dig-out task${extra > 1 ? 's' : ''})` : ''}`);
            // replaceUrl: the empty create form leaves the history, so Back from the details lands on the task list.
            setTimeout(() => this.router.navigate(main ? ['/tasks', main.id] : ['/tasks'], { replaceUrl: true, state: { fromCreate: true } }), 900);
          };
          // The server may answer with its own source / AI destination; the locations entered here are what the task must keep.
          if (main && (!same(main.source, source) || !same(main.dest, destination))) {
            this.store.update([main.id], { source, dest: destination }).subscribe({
              next: finish,
              error: (err) => { this.notifier.show(apiError(err, 'The task was created, but the entered source or destination could not be saved. Please update it on the task.'), 'error'); finish(); },
            });
          } else finish();
        },
        error: (err) => {
          this.creating.set(false);
          this.fail(apiError(err, 'The task could not be created.'));
        },
      });
  }
}
