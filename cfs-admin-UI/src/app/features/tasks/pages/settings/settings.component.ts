import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { RehandleMode, SettingsStore, Settings, TEMP_AREAS } from '../../task-store';

const TABS = [
  { name: 'General', icon: 'settings' },
  { name: 'Rehandle Strategy', icon: 'tune' },
  { name: 'Cascading Rules', icon: 'account_tree' },
  { name: 'Optimization Weights', icon: 'balance' },
  { name: 'Equipment Rules', icon: 'precision_manufacturing' },
];
const MODES: RehandleMode[] = ['Minimize Rehandles', 'Balance Distance vs Rehandles', 'Custom Rules'];
const FACTORS = ['Minimize Travel Distance', 'Category Match', 'Stack Height Suitability', 'Departure Readiness', 'Hazard/Reefer Compliance', 'Minimize Reshuffle', 'Operator Proximity'];

@Component({
  selector: 'app-rehandle-settings',
  standalone: true,
  imports: [BackLinkComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .panel { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      .sec { margin: 18px 0 6px; font-size: 20px; font-weight: 800; color: #0f2851; }
      :host-context(.dark) .sec { color: #fff; }
      .ctl { width: 100%; height: 44px; border: 1px solid #94a3b8; border-radius: 8px; background-color: #fff; padding: 0 12px; font-size: 16px; color: #0f172a; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #475569; color: #e2e8f0; }
      .sw { position: relative; display: inline-block; width: 46px; height: 26px; flex-shrink: 0; border-radius: 999px; background: #cbd5e1; transition: background 0.15s; cursor: pointer; }
      .sw::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
      .sw.on { background: #16a34a; }
      .sw.on::after { transform: translateX(20px); }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link /></div>

      <div class="panel overflow-hidden">
        <h1 class="border-b border-slate-200 bg-slate-100 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/50 text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">Rehandle Strategy Settings</h1>
        <div class="grid grid-cols-1 md:grid-cols-[240px_1fr]">
          <nav class="space-y-1 border-slate-200 p-3 md:border-r dark:border-slate-800">
            @for (t of tabs; track t.name) {
              <button class="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-base"
                [class]="tab() === t.name ? 'bg-amber-400 font-semibold text-slate-900' : 'text-slate-800 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'" (click)="tab.set(t.name)">
                <span class="material-icons-outlined">{{ t.icon }}</span>{{ t.name }}
              </button>
            }
          </nav>

          <div class="p-5">
            @switch (tab()) {
              @case ('Rehandle Strategy') {
                <h2 class="text-2xl font-extrabold text-[#0f2851] dark:text-white">Rehandle Strategy</h2>
                <p class="text-slate-700 dark:text-slate-300">Configure how the system handles containers during impingement and selects rehandle locations.</p>

                <h3 class="sec !mt-4 !text-xl !font-semibold">Rehandle Mode</h3>
                <div class="space-y-2">
                  @for (m of modes; track m) {
                    <label class="flex cursor-pointer items-center gap-3 text-lg text-slate-900 dark:text-slate-100">
                      <input type="radio" name="mode" class="h-5 w-5 accent-blue-600" [checked]="d.mode === m" (change)="set({ mode: m })" />
                      {{ m }}{{ m === 'Minimize Rehandles' ? ' (Recommended)' : '' }}
                    </label>
                  }
                </div>

                <h3 class="sec">Temporary Slot Settings</h3>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-slate-800 dark:text-slate-200">Default Temporary Area</label>
                    <select class="ctl" [ngModel]="d.tempArea" (ngModelChange)="set({ tempArea: $event })">
                      @for (a of areas; track a.slot) {<option [value]="a.slot">{{ a.label }}</option>}
                    </select>
                  </div>
                  <div>
                    <label class="mb-1 block text-slate-800 dark:text-slate-200">Max Temporary Duration</label>
                    <div class="relative">
                      <span class="material-icons-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-600">calendar_month</span>
                      <input type="number" min="1" max="240" class="ctl pl-11 pr-16" [ngModel]="d.maxTempHours" (ngModelChange)="set({ maxTempHours: +$event })" />
                      <span class="pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 text-slate-500">hours</span>
                    </div>
                  </div>
                </div>

                <div class="mt-5 space-y-3">
                  @for (o of toggles; track o.key) {
                    <label class="flex cursor-pointer items-center gap-3 text-lg text-slate-900 dark:text-slate-100">
                      <button type="button" role="switch" class="sw" [class.on]="d[o.key]" [attr.aria-checked]="d[o.key]" [attr.aria-label]="o.label" (click)="toggle(o.key)"></button>
                      {{ o.label }}
                    </label>
                  }
                </div>
              }
              @case ('Optimization Weights') {
                <h2 class="text-2xl font-extrabold text-[#0f2851] dark:text-white">Optimization Weights</h2>
                <p class="text-slate-700 dark:text-slate-300">Weights used by the AI Recommendation Engine (Screen 05). They must total 100%.</p>
                <div class="mt-4 space-y-2">
                  @for (f of factors; track f; let i = $index) {
                    <div class="flex items-center gap-3">
                      <span class="w-64 text-slate-800 dark:text-slate-200">{{ f }}</span>
                      <input type="range" min="0" max="50" class="flex-1" [ngModel]="d.weights[i]" (ngModelChange)="setWeight(i, +$event)" [attr.aria-label]="f" />
                      <b class="w-12 text-right">{{ d.weights[i] }}%</b>
                    </div>
                  }
                </div>
                <p class="mt-3 font-semibold" [class]="weightTotal() === 100 ? 'text-emerald-700' : 'text-red-600'">Total: {{ weightTotal() }}% {{ weightTotal() === 100 ? '' : '(must equal 100%)' }}</p>
              }
              @default {
                <h2 class="text-2xl font-extrabold text-[#0f2851] dark:text-white">{{ tab() }}</h2>
                <p class="mt-2 text-slate-600 dark:text-slate-400">No settings are defined for this section in the specification (Rev 5 | PN120).</p>
              }
            }

            @if (error()) {<p class="mt-3 font-semibold text-red-600">{{ error() }}</p>}
            <div class="mt-6 flex justify-end gap-4">
              <button class="h-12 w-40 rounded-lg border border-slate-300 text-lg text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="cancel()">Cancel</button>
              <button class="h-12 w-44 rounded-lg bg-amber-400 text-lg font-semibold text-slate-900 hover:bg-amber-300" (click)="save()">Save Settings</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class RehandleSettingsComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(SettingsStore);
  readonly tabs = TABS;
  readonly modes = MODES;
  readonly areas = TEMP_AREAS;
  readonly factors = FACTORS;
  readonly toggles: { key: 'sameBlock' | 'avoidCritical' | 'vesselSequence'; label: string }[] = [
    { key: 'sameBlock', label: 'Prefer same block for temporary moves' },
    { key: 'avoidCritical', label: 'Avoid critical blocks' },
    { key: 'vesselSequence', label: 'Consider vessel sequence' },
  ];

  readonly tab = signal('Rehandle Strategy');
  readonly draft = signal<Settings>({ ...this.store.settings(), weights: [...this.store.settings().weights] });
  readonly error = signal('');
  readonly weightTotal = computed(() => this.draft().weights.reduce((a, b) => a + b, 0));

  /** Plain-object view of the draft for the template. */
  get d(): Settings {
    return this.draft();
  }

  set(patch: Partial<Settings>): void {
    this.draft.update((s) => ({ ...s, ...patch }));
  }
  toggle(k: 'sameBlock' | 'avoidCritical' | 'vesselSequence'): void {
    this.set({ [k]: !this.d[k] });
  }
  setWeight(i: number, v: number): void {
    this.set({ weights: this.d.weights.map((w, n) => (n === i ? v : w)) });
  }

  save(): void {
    if (this.d.maxTempHours < 1 || this.d.maxTempHours > 240) return void this.error.set('Max temporary duration must be 1-240 hours.');
    if (this.weightTotal() !== 100) return void this.error.set('Optimization weights must total 100%.');
    this.error.set('');
    this.store.save(this.d);
    this.notifier.show('Settings saved - applied to Cascading Planner and AI Recommendations');
  }
  cancel(): void {
    const s = this.store.settings();
    this.draft.set({ ...s, weights: [...s.weights] });
    this.error.set('');
  }
}

