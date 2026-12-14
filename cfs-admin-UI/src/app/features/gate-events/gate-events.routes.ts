import { Routes } from '@angular/router';

const toTruckQueue = { label: 'GATE_EVENTS.BACK_TO_TRUCK_QUEUE', link: '/gate-events/in' };
const loadGateEvents = () => import('./gate-events.component').then((m) => m.GateEventsComponent);

/**
 * Gate Events (PN120 board M09). GateEventsLayoutComponent shows the main titles (All | Inbound | Outbound)
 * and each section's sub-options. Placeholder routes are replaced by real pages later (route data `when`).
 */
export const GATE_EVENTS_ROUTES: Routes = [
  // Manual Entry: add a gate-in / gate-out the gate missed (full page, no section tabs).
  { path: 'manual', loadComponent: () => import('./manual-entry/manual-entry.component').then((m) => m.ManualEntryComponent) },
  {
    path: '',
    loadComponent: () => import('./gate-events-layout/gate-events-layout.component').then((m) => m.GateEventsLayoutComponent),
    children: [
      // All: every event, with the KPI cards.
      { path: '', loadComponent: loadGateEvents, data: { mode: 'all' } },

      // Inbound: board screens 2, 3, 4, 5, 6 (inbound events only).
      // Truck Queue (board screen 2): GateEventsComponent renders the Inbound Truck Queue in mode 'in'.
      { path: 'in', loadComponent: loadGateEvents, data: { mode: 'in' } },
      // Arrival Details (board screen 3): one inbound event; without a visit id, the latest arrival.
      { path: 'in/details', loadComponent: loadGateEvents, data: { mode: 'in', detail: true } },
      { path: 'in/details/:visitId', loadComponent: loadGateEvents, data: { mode: 'in', detail: true } },
      {
        path: 'in/appointments',
        loadComponent: () => import('./gate-placeholder/gate-placeholder.component').then((m) => m.GatePlaceholderComponent),
        data: { title: 'GATE_EVENTS.APPOINTMENTS_TITLE', board: '4. Appointments / Expected Arrivals', when: 'Phase 3', back: toTruckQueue },
      },
      // Exception Arrivals (board screen 5) and Review & Manual Correction (screen 6, inbound events).
      { path: 'in/exceptions', loadComponent: loadGateEvents, data: { mode: 'in', view: 'exceptions' } },
      { path: 'in/review', loadComponent: loadGateEvents, data: { mode: 'in', detail: true, view: 'review' } },
      { path: 'in/review/:visitId', loadComponent: loadGateEvents, data: { mode: 'in', detail: true, view: 'review' } },

      // Outbound: board screens 8, 9, 10, 6 (outbound events only).
      // Departure Requests (board screen 8): GateEventsComponent renders the Departure Request List in mode 'out'.
      { path: 'out', loadComponent: loadGateEvents, data: { mode: 'out' } },
      // Departure Validation (board screen 9): one outbound event; without a visit id, the latest departure.
      { path: 'out/validation', loadComponent: loadGateEvents, data: { mode: 'out', detail: true } },
      { path: 'out/validation/:visitId', loadComponent: loadGateEvents, data: { mode: 'out', detail: true } },
      // Outbound Exceptions (board screen 10) and Review & Manual Correction (screen 6, outbound events).
      { path: 'out/exceptions', loadComponent: loadGateEvents, data: { mode: 'out', view: 'exceptions' } },
      { path: 'out/review', loadComponent: loadGateEvents, data: { mode: 'out', detail: true, view: 'review' } },
      { path: 'out/review/:visitId', loadComponent: loadGateEvents, data: { mode: 'out', detail: true, view: 'review' } },

      // Gate Pass: the gate passes list (GET /gate-passes), 30 per page.
      { path: 'passes', loadComponent: () => import('./gate-passes/gate-passes.component').then((m) => m.GatePassesComponent) },
    ],
  },
];
