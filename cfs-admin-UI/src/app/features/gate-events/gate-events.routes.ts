import { Routes } from '@angular/router';
import { GateEventsComponent } from './gate-events.component';
import { GateEventsLayoutComponent } from './gate-events-layout/gate-events-layout.component';
import { GatePlaceholderComponent } from './gate-placeholder/gate-placeholder.component';

const toTruckQueue = { label: 'Back to Truck Queue', link: '/gate-events/in' };
const toDepartures = { label: 'Back to Departure Requests', link: '/gate-events/out' };

/**
 * Gate Events (PN120 board M09). GateEventsLayoutComponent shows the main titles (All | Inbound | Outbound)
 * and each section's sub-options. Placeholder routes are replaced by real pages later (route data `when`).
 */
export const GATE_EVENTS_ROUTES: Routes = [
  {
    path: '',
    component: GateEventsLayoutComponent,
    children: [
      // All: every event, with the KPI cards.
      { path: '', component: GateEventsComponent, data: { mode: 'all' } },

      // Inbound: board screens 2, 3, 4, 5, 6 (inbound events only).
      // Truck Queue: current inbound list until step 3 replaces it with the board's Inbound Truck Queue.
      { path: 'in', component: GateEventsComponent, data: { mode: 'in' } },
      {
        path: 'in/details',
        component: GatePlaceholderComponent,
        data: { title: 'Arrival Event Details', board: '3. Arrival Event Details', when: 'step 4', back: toTruckQueue },
      },
      {
        path: 'in/details/:visitId',
        component: GatePlaceholderComponent,
        data: { title: 'Arrival Event Details', board: '3. Arrival Event Details', when: 'step 4', back: toTruckQueue },
      },
      {
        path: 'in/appointments',
        component: GatePlaceholderComponent,
        data: { title: 'Appointments / Expected Arrivals', board: '4. Appointments / Expected Arrivals', when: 'Phase 3', back: toTruckQueue },
      },
      {
        path: 'in/exceptions',
        component: GatePlaceholderComponent,
        data: { title: 'Exception Arrivals', board: '5. Exception Arrivals', when: 'Phase 2', back: toTruckQueue },
      },
      {
        path: 'in/review',
        component: GatePlaceholderComponent,
        data: { title: 'Review & Manual Correction (Inbound)', board: '6. Gate Camera Review & Manual Correction', when: 'Phase 2', back: toTruckQueue },
      },

      // Outbound: board screens 8, 9, 10, 6 (outbound events only).
      // Departure Requests: current outbound list until step 5 replaces it with the board's Departure Request List.
      { path: 'out', component: GateEventsComponent, data: { mode: 'out' } },
      {
        path: 'out/validation',
        component: GatePlaceholderComponent,
        data: { title: 'Departure Gate Validation', board: '9. Departure Gate Validation', when: 'step 6', back: toDepartures },
      },
      {
        path: 'out/validation/:visitId',
        component: GatePlaceholderComponent,
        data: { title: 'Departure Gate Validation', board: '9. Departure Gate Validation', when: 'step 6', back: toDepartures },
      },
      {
        path: 'out/exceptions',
        component: GatePlaceholderComponent,
        data: { title: 'Outbound Exceptions', board: '10. Outbound Exceptions', when: 'Phase 2', back: toDepartures },
      },
      {
        path: 'out/review',
        component: GatePlaceholderComponent,
        data: { title: 'Review & Manual Correction (Outbound)', board: '6. Gate Camera Review & Manual Correction', when: 'Phase 2', back: toDepartures },
      },
    ],
  },
];
