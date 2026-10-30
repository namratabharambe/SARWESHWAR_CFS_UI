import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { InventoryDialogsComponent } from './dialogs/inventory-dialogs.component';

/** Inventory landing: Containers (Master Terminal View), and Dwell Monitoring as tabs. */
@Component({
  selector: 'app-inventory-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, InventoryDialogsComponent],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../shared/components/rp/rp-page.component.scss',
  template: `
    <div class="rp-page rp-shell">
      <nav class="rp-tabs" aria-label="Inventory views">
        <a routerLink="/inventory" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }">Containers</a>
        <a routerLink="/inventory/dwell" routerLinkActive="on">Dwell Monitoring</a>
      </nav>
      <router-outlet />
    </div>
    <app-inventory-dialogs />
  `,
})
export class InventoryShellComponent {}
