import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Circular initials avatar. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-avatar',
  template: `<span class="a" [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.38" aria-hidden="true">{{ initials() }}</span>`,
  styles: `.a { display: inline-grid; place-items: center; border-radius: 50%; background: #e6f0fa; color: var(--sa-blue); font-weight: 700; flex-shrink: 0; }`,
})
export class AvatarComponent {
  readonly name = input.required<string>();
  readonly size = input(34);
  readonly initials = computed(() =>
    this.name().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join(''),
  );
}
