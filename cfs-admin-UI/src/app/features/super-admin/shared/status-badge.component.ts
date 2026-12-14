import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-status-badge',
  template: `<span class="b b--{{ tone() }}"><i></i>{{ label() }}</span>`,
  styles: `
    .b { display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .b--success { background: #e3f6ee; color: var(--sa-success); }
    .b--warning { background: #fef3d9; color: #b45309; }
    .b--error { background: #fdeaea; color: #b91c1c; }
    .b--neutral { background: #eef2f6; color: #4b5f7a; }
  `,
})
export class StatusBadgeComponent {
  readonly label = input.required<string>();
  readonly tone = input<'success' | 'warning' | 'error' | 'neutral'>('success');
}
