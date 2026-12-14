import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { InventoryDialogsComponent } from './dialogs/inventory-dialogs.component';

/** Inventory landing: Containers and Dwell Monitoring. The tabs live in the app top bar; each screen has its own title row. */
@Component({
  selector: 'app-inventory-shell',
  standalone: true,
  imports: [RouterOutlet, InventoryDialogsComponent],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../shared/components/organisms/rp/rp-page.component.scss',
  template: `
    <div class="rp-page rp-shell">
      <router-outlet />
    </div>
    <app-inventory-dialogs />
  `,
})
export class InventoryShellComponent {}
