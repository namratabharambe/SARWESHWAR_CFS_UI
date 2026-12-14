import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SuperAdminAuthService } from '../auth/super-admin-auth.service';
import { ToastHostComponent } from '../shared/toast-host.component';
import { TranslatePipe } from 'app/shared/pipes';
import { SidebarComponent } from './sidebar.component';
import { TopbarComponent } from './topbar.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-super-admin-layout',
  imports: [RouterOutlet, SidebarComponent, TopbarComponent, ToastHostComponent, TranslatePipe],
  templateUrl: './super-admin-layout.component.html',
  styleUrl: './super-admin-layout.component.scss',
})
export class SuperAdminLayoutComponent {
  readonly sidebarOpen = signal(false);
  readonly demo = inject(SuperAdminAuthService).isLoggedIn();

  constructor() {
    // The app-wide dark theme recolours headings, tables and labels to near-white, which disappears on this
    // area's light surfaces. Keep the area light, and put the user's theme back when they leave.
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.remove('dark');
    root.setAttribute('data-mode', 'light');
    inject(DestroyRef).onDestroy(() => {
      if (!wasDark) return;
      root.classList.add('dark');
      root.setAttribute('data-mode', 'dark');
    });
  }
}
