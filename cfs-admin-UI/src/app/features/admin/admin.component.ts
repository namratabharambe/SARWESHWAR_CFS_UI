import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from 'shared/components/organisms/page-header/page-header.component';
import { TranslatePipe } from 'shared/pipes';

interface AdminModuleCard {
  id: string;
  title: string;
  description: string;
  route: string;
  icon: string;
  accentColor: 'blue' | 'teal' | 'purple';
  badge?: string;
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent, TranslatePipe],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminComponent {
  public readonly adminCards: AdminModuleCard[] = [
    {
      id: 'equipment',
      title: 'ADMIN.CARD_EQUIPMENT_TITLE',
      description: 'ADMIN.CARD_EQUIPMENT_DESC',
      route: '/admin/equipment',
      icon: 'precision_manufacturing',
      accentColor: 'purple',
    },
    {
      id: 'sites',
      title: 'NAV.SITES',
      description: 'ADMIN.CARD_SITES_DESC',
      route: '/sites',
      icon: 'domain',
      accentColor: 'blue',
    },
    {
      id: 'users',
      title: 'NAV.USERS',
      description: 'ADMIN.CARD_USERS_DESC',
      route: '/users',
      icon: 'people',
      accentColor: 'teal',
    },
    {
      id: 'roles',
      title: 'ROLES.TITLE',
      description: 'ADMIN.CARD_ROLES_DESC',
      route: '/roles',
      icon: 'verified_user',
      accentColor: 'purple',
    },
  ];
}
