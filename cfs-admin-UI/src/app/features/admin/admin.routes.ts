import { Routes } from '@angular/router';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./admin.component').then((m) => m.AdminComponent),
  },
  {
    path: 'equipment',
    loadComponent: () => import('./admin-equipment.component').then((m) => m.AdminEquipmentComponent),
  },
  {
    path: 'sites',
    loadChildren: () => import('../sites/sites.routes').then((m) => m.SITES_ROUTES),
  },
  {
    path: 'users',
    loadChildren: () => import('../users/users.routes').then((m) => m.USERS_ROUTES),
  },
  {
    path: 'roles',
    loadChildren: () => import('../roles/roles.routes').then((m) => m.ROLES_ROUTES),
  },
];
