export const environment = {
  production: false,
  apiBaseUrl: 'https://api.smartyard.prosperinfotech.com/admin/api',
  gateApiBaseUrl: 'https://api.smartyard.prosperinfotech.com/gate/api/v1',
  // The inventory endpoints are served by the gate service: <gate>/inventory/...
  inventoryApiBaseUrl: 'https://api.smartyard.prosperinfotech.com/gate/api/v1',
  yardOpsApiBaseUrl: 'https://api.smartyard.prosperinfotech.com/yardops/api',
  yardOpsApiUrl: 'https://api.smartyard.prosperinfotech.com/yardops/api',
  /** Live task notifications (SignalR hub at <yardOpsApiBaseUrl>/tasks/hub). Off until acceptance tests pass. */
  yardOpsRealtimeEnabled: false,
};
