import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TenantStore } from './tenant-store.service';

/** A tenant's uploaded logo, or its coloured icon when it has none. Looks the tenant up by name. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-tenant-logo',
  template: `
    @if (tenant()?.logo; as logo) {
      <img class="lg" [src]="logo" [alt]="name() + ' logo'" [style.width.px]="size()" [style.height.px]="size()" />
    } @else {
      <span class="av av--{{ tenant()?.hue ?? 'blue' }}" [style.width.px]="size()" [style.height.px]="size()" aria-hidden="true">
        <span class="material-icons-outlined" [style.font-size.px]="size() * 0.52">{{ tenant()?.icon ?? 'business' }}</span>
      </span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex-shrink: 0; }
    .lg { border-radius: 50%; object-fit: contain; background: #fff; border: 1px solid var(--sa-border); padding: 2px; box-sizing: border-box; }
    .av { border-radius: 50%; display: grid; place-items: center;
      &--blue { background: #e6f0fa; color: #0d477e; } &--teal { background: #dcf4f4; color: #0e8a8a; } &--amber { background: #fff0d1; color: #c27a00; }
      &--purple { background: #ece8fa; color: #5b44b5; } &--red { background: #fdeaea; color: #c43030; } &--green { background: #e3f6ee; color: #059669; } }
  `,
})
export class TenantLogoComponent {
  readonly name = input.required<string>();
  readonly size = input(36);
  private readonly store = inject(TenantStore);
  readonly tenant = computed(() => this.store.tenants().find((t) => t.name === this.name()));
}
