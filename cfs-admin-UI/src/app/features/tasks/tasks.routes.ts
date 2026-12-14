import { Routes } from '@angular/router';

export const TASKS_ROUTES: Routes = [
  {
    path: '',
    // Tasks | Rules | Yard Events tabs live in the app top bar (shell.component)
    children: [
      { path: '', loadComponent: () => import('./pages/workbench/workbench.component').then((m) => m.TaskWorkbenchComponent) }, // Screen 01
      { path: 'list', loadComponent: () => import('./pages/task-list/task-list.component').then((m) => m.TaskListComponent) }, // Screen 02
      { path: 'board', loadComponent: () => import('./pages/task-list/task-list.component').then((m) => m.TaskListComponent), data: { view: 'board' } }, // Screen 08
      { path: 'rules', loadComponent: () => import('./pages/rules/rules.component').then((m) => m.RulesComponent) },
      { path: 'yard-events', loadComponent: () => import('./pages/yard-events/yard-events.component').then((m) => m.YardEventsComponent) },
    ],
  },
  { path: 'create', loadComponent: () => import('./pages/create-task/create-task.component').then((m) => m.CreateTaskComponent) }, // Screen 03
  { path: 'cascading', loadComponent: () => import('./pages/cascading/cascading.component').then((m) => m.CascadingPlannerComponent) }, // Screen 06
  { path: 'manual', loadComponent: () => import('./pages/manual-move/manual-move.component').then((m) => m.ManualMoveComponent) }, // Screen 07
  { path: 'settings', loadComponent: () => import('./pages/settings/settings.component').then((m) => m.RehandleSettingsComponent) }, // Screen 09
  { path: 'tree', loadComponent: () => import('./pages/dependency-tree/dependency-tree.component').then((m) => m.DependencyTreeComponent) }, // Screen 10
  { path: 'drop-locations', loadComponent: () => import('./pages/drop-locations/drop-locations.component').then((m) => m.DropLocationsComponent) },
  { path: 'dialogs', loadComponent: () => import('./pages/dialogs-gallery/dialogs-gallery.component').then((m) => m.DialogsGalleryComponent) }, // Screen 11
  { path: ':id/optimize', loadComponent: () => import('./pages/optimize/optimize.component').then((m) => m.OptimizeComponent) }, // Screen 05
  { path: ':id', loadComponent: () => import('./pages/task-detail/task-detail.component').then((m) => m.TaskDetailComponent) }, // Screen 04 (keep last among single-segment routes)
];
