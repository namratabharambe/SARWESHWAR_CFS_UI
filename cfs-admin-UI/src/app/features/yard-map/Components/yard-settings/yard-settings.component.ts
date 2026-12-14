import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';
import { YARD_KPIS, YardPrefs } from '../../yard-prefs';

/** Sections of Yard Map > Setting (Task Auto-Assignment and Cascading Move settings were removed). */
export type SettingsSection = 'display';

@Component({
  selector: 'app-yard-settings',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './yard-settings.component.html',
  styleUrls: ['./yard-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YardSettingsComponent {
  public readonly initialSection = input<SettingsSection>('display');
  public readonly activeSection = signal<SettingsSection>('display');
  public readonly closed = output<void>();
  /** Display: the Yard Map KPI cards (on / off). */
  public readonly prefs = inject(YardPrefs);
  public readonly kpis = YARD_KPIS;

  constructor() {
    effect(() => {
      const init = this.initialSection();
      if (init) this.activeSection.set(init);
    });
  }

  public setSection(section: SettingsSection): void {
    this.activeSection.set(section);
  }

  public onCancel(): void {
    this.closed.emit();
  }
}
