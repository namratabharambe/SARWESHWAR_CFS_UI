import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { RehandleMode, SettingsStore, Settings, TaskRef, apiError } from '../../task-store';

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
  imports: [BackLinkComponent],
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
        <div class="flex flex-col items-center gap-2 px-6 py-16 text-center">
          <span class="material-icons-outlined text-5xl text-slate-400">settings_suggest</span>
          <p class="text-base font-semibold text-slate-800 dark:text-slate-200">Task settings are not available right now.</p>
          <p class="text-sm text-slate-500 dark:text-slate-400">Rehandle strategy and optimization settings will be added here later.</p>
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
  readonly areas = inject(TaskRef).tempAreas;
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
    this.store.save(this.d).subscribe({
      next: () => this.notifier.show('Settings saved - applied to Cascading Planner and AI Recommendations'),
      error: (err) => this.error.set(apiError(err, 'The settings could not be saved.')),
    });
  }
  cancel(): void {
    const s = this.store.settings();
    this.draft.set({ ...s, weights: [...s.weights] });
    this.error.set('');
  }
}

