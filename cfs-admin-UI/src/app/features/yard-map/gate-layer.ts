import * as L from 'leaflet';

/** A Gate In / Gate Out area from api/yard/geofences. */
export interface YardGate {
  name: string;
  type: 'GATE_IN' | 'GATE_OUT';
  points: { lat: number; lng: number }[];
  center: { lat: number; lng: number };
}

/** Surveyed gates (api/yard/geofences, Sarveshwar CFS): used when the API cannot be reached or returns none. */
export const DEFAULT_GATES: YardGate[] = [
  {
    name: 'Gate In',
    type: 'GATE_IN',
    points: [
      { lat: 18.90394154841049, lng: 73.04662665102647 },
      { lat: 18.903951698565802, lng: 73.04668297741578 },
      { lat: 18.90394154841049, lng: 73.04668029520677 },
      { lat: 18.903937742102098, lng: 73.04662396881746 },
    ],
    center: { lat: 18.90394313437222, lng: 73.04665347311662 },
  },
  {
    name: 'Gate Out',
    type: 'GATE_OUT',
    points: [
      { lat: 18.903909829171198, lng: 73.04647242400812 },
      { lat: 18.90391871055881, lng: 73.04653277371095 },
      { lat: 18.90390729163179, lng: 73.04653411481546 },
      { lat: 18.903899679013342, lng: 73.04647242400812 },
    ],
    center: { lat: 18.903908877593786, lng: 73.04650293413566 },
  },
];

/**
 * Draws the gates on any Leaflet map: solid green / red gate box, a small pulsing dot, an animated barrier + arrow sign,
 * and the GATE IN / GATE OUT name inside the box from `labelZoom` up. Styles live in styles.scss (.cfs-gate*).
 * Returns the layer (add / remove it to show or hide the gates).
 */
export function buildGateLayer(map: L.Map, gates: YardGate[], labelZoom = 18.5): L.LayerGroup {
  const layer = L.layerGroup();
  for (const g of gates) {
    const kind = g.type === 'GATE_IN' ? 'in' : 'out';
    const color = kind === 'in' ? '#16a34a' : '#dc2626';
    if (g.points.length >= 3) {
      L.polygon(g.points.map((p) => [p.lat, p.lng] as L.LatLngTuple), {
        color, weight: 2, opacity: 0.95, fillColor: color, fillOpacity: 0.35, interactive: false,
      }).addTo(layer);
    }
    L.marker([g.center.lat, g.center.lng], {
      interactive: false,
      zIndexOffset: 2000,
      icon: L.divIcon({
        className: 'cfs-gate-div-icon',
        iconSize: [0, 0],
        html: `
          <div class="cfs-gate gate-${kind}">
            <span class="cfs-gate-pulse"></span><span class="cfs-gate-pulse delay"></span>
            <div class="cfs-gate-badge">
              <span class="cfs-gate-barrier"><span class="arm"></span></span>
              <span class="material-icons cfs-gate-arrow">${kind === 'in' ? 'south' : 'north'}</span>
            </div>
            <span class="cfs-gate-name">${kind === 'in' ? 'GATE IN' : 'GATE OUT'}</span>
          </div>`,
      }),
    }).addTo(layer);
  }
  // Name only when zoomed in; the whole sign hides when the yard is tiny
  const zoomed = () => {
    const z = map.getZoom();
    map.getContainer().classList.toggle('gates-labels', z >= labelZoom);
    map.getContainer().classList.toggle('gates-hidden', z < 16);
  };
  layer.on('add', () => {
    zoomed();
    map.on('zoomend', zoomed);
  });
  layer.on('remove', () => map.off('zoomend', zoomed));
  return layer;
}
