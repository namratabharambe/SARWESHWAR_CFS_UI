import { Routes } from '@angular/router';
import { TaskWorkbenchComponent } from './pages/workbench/workbench.component';
import { CreateTaskComponent } from './pages/create-task/create-task.component';
import { TaskDetailComponent } from './pages/task-detail/task-detail.component';
import { OptimizeComponent } from './pages/optimize/optimize.component';
import { CascadingPlannerComponent } from './pages/cascading/cascading.component';
import { ManualMoveComponent } from './pages/manual-move/manual-move.component';
import { RehandleSettingsComponent } from './pages/settings/settings.component';
import { DependencyTreeComponent } from './pages/dependency-tree/dependency-tree.component';
import { DialogsGalleryComponent } from './pages/dialogs-gallery/dialogs-gallery.component';
import { DropLocationsComponent } from './pages/drop-locations/drop-locations.component';
import { TaskListComponent } from './pages/task-list/task-list.component';
import { RulesComponent } from './pages/rules/rules.component';

export const TASKS_ROUTES: Routes = [
  {
    path: '',
    // Tasks | Rules | Yard Events tabs live in the app top bar (shell.component)
    children: [
      { path: '', component: TaskWorkbenchComponent }, // Screen 01
      { path: 'list', component: TaskListComponent }, // Screen 02
      { path: 'board', component: TaskListComponent, data: { view: 'board' } }, // Screen 08
      { path: 'rules', component: RulesComponent },
      { path: 'yard-events', loadComponent: () => import('./pages/yard-events/yard-events.component').then((m) => m.YardEventsComponent) },
    ],
  },
  { path: 'create', component: CreateTaskComponent }, // Screen 03
  { path: 'cascading', component: CascadingPlannerComponent }, // Screen 06
  { path: 'manual', component: ManualMoveComponent }, // Screen 07
  { path: 'settings', component: RehandleSettingsComponent }, // Screen 09
  { path: 'tree', component: DependencyTreeComponent }, // Screen 10
  { path: 'drop-locations', component: DropLocationsComponent },
  { path: 'dialogs', component: DialogsGalleryComponent }, // Screen 11
  { path: ':id/optimize', component: OptimizeComponent }, // Screen 05
  { path: ':id', component: TaskDetailComponent }, // Screen 04 (keep last among single-segment routes)
];
