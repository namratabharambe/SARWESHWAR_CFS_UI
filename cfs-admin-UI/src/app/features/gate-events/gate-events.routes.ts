import { Routes } from '@angular/router';
import { GateEventsComponent } from './gate-events.component';
import { GateEventsLayoutComponent } from './gate-events-layout/gate-events-layout.component';
import { ManualEntryComponent } from './manual-entry/manual-entry.component';
import { GatePlaceholderComponent } from './gate-placeholder/gate-placeholder.component';

const toTruckQueue = { label: 'Back to Truck Queue', link: '/gate-events/in' };

/**
 * Gate Events (PN120 board M09). GateEventsLayoutComponent shows the main titles (All | Inbound | Outbound)
 * and each section's sub-options. Placeholder routes are replaced by real pages later (route data `when`).
 */
export const GATE_EVENTS_ROUTES: Routes = [
  // Manual Entry: add a gate-in / gate-out the gate missed (full page, no section tabs).
  { path: 'manual', component: ManualEntryComponent },
  {
    path: '',
    component: GateEventsLayoutComponent,
    children: [
      // All: every event, with the KPI cards.
      { path: '', component: GateEventsComponent, data: { mode: 'all' } },

      // Inbound: board screens 2, 3, 4, 5, 6 (inbound events only).
      // Truck Queue (board screen 2): GateEventsComponent renders the Inbound Truck Queue in mode 'in'.
      { path: 'in', component: GateEventsComponent, data: { mode: 'in' } },
      // Arrival Details (board screen 3): one inbound event; without a visit id, the latest arrival.
      { path: 'in/details', component: GateEventsComponent, data: { mode: 'in', detail: true } },
      { path: 'in/details/:visitId', component: GateEventsComponent, data: { mode: 'in', detail: true } },
      {
        path: 'in/appointments',
        component: GatePlaceholderComponent,
        data: { title: 'Appointments / Expected Arrivals', board: '4. Appointments / Expected Arrivals', when: 'Phase 3', back: toTruckQueue },
      },
      // Exception Arrivals (board screen 5) and Review & Manual Correction (screen 6, inbound events).
      { path: 'in/exceptions', component: GateEventsComponent, data: { mode: 'in', view: 'exceptions' } },
      { path: 'in/review', component: GateEventsComponent, data: { mode: 'in', detail: true, view: 'review' } },
      { path: 'in/review/:visitId', component: GateEventsComponent, data: { mode: 'in', detail: true, view: 'review' } },

      // Outbound: board screens 8, 9, 10, 6 (outbound events only).
      // Departure Requests (board screen 8): GateEventsComponent renders the Departure Request List in mode 'out'.
      { path: 'out', component: GateEventsComponent, data: { mode: 'out' } },
      // Departure Validation (board screen 9): one outbound event; without a visit id, the latest departure.
      { path: 'out/validation', component: GateEventsComponent, data: { mode: 'out', detail: true } },
      { path: 'out/validation/:visitId', component: GateEventsComponent, data: { mode: 'out', detail: true } },
      // Outbound Exceptions (board screen 10) and Review & Manual Correction (screen 6, outbound events).
      { path: 'out/exceptions', component: GateEventsComponent, data: { mode: 'out', view: 'exceptions' } },
      { path: 'out/review', component: GateEventsComponent, data: { mode: 'out', detail: true, view: 'review' } },
      { path: 'out/review/:visitId', component: GateEventsComponent, data: { mode: 'out', detail: true, view: 'review' } },

      // Gate Pass: the gate passes list (GET /gate-passes), 30 per page.
      { path: 'passes', loadComponent: () => import('./gate-passes/gate-passes.component').then((m) => m.GatePassesComponent) },
    ],
  },
];
