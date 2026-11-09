import { Component, input } from '@angular/core';
import { statusTone } from '../cha.data';

/** Status pill; colours come from the portal's global .t-* classes. */
@Component({
  selector: 'cha-badge',
  template: `<span class="badge t-{{ tone() }}">{{ label() }}</span>`,
})
export class BadgeComponent {
  readonly label = input.required<string>();
  readonly tone = () => statusTone(this.label());
}
