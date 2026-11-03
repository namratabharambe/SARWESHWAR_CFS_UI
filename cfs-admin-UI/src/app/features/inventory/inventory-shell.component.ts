import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { TranslatePipe } from 'shared/pipes';
import { InventoryDialogsComponent } from './dialogs/inventory-dialogs.component';

/** Inventory landing: Containers (Master Terminal View), and Dwell Monitoring as tabs. */
@Component({
  selector: 'app-inventory-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, InventoryDialogsComponent, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../shared/components/rp/rp-page.component.scss',
  template: `
    <div class="rp-page rp-shell">
      <h1 class="text-[28px] md:text-3xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">{{ 'INVENTORY.TITLE' | translate }}</h1>
      <div class="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--rp-line)]">
        <nav class="rp-tabs !border-b-0" aria-label="Inventory views">
          <a #rla="routerLinkActive" routerLink="/inventory" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }">Containers</a>
          <a routerLink="/inventory/dwell" routerLinkActive="on">Dwell Monitoring</a>
        </nav>
        @if (rla.isActive) {
          <div class="mb-1.5 flex items-center gap-2.5">
            <a routerLink="/inventory/search"
              class="flex items-center gap-1.5 rounded-xl bg-brand-accent px-3.5 py-2 text-xs font-bold text-brand-navy shadow-xs transition-all hover:bg-brand-accent-dark active:scale-95 cursor-pointer">
              <span class="material-icons-outlined text-base">manage_search</span><span>Advanced Search</span>
            </a>
            <button type="button" (click)="inventory.isAddModalOpen.set(true)"
              class="flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark active:scale-95 cursor-pointer">
              <span class="material-icons text-sm">add</span><span>{{ 'INVENTORY.ADD_CONTAINER' | translate }}</span>
            </button>
          </div>
        }
      </div>
      <router-outlet />
    </div>
    <app-inventory-dialogs />
  `,
})
export class InventoryShellComponent {
  protected readonly inventory = inject(InventoryService);
}
