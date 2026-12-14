export type SiteStatus = 'Active' | 'Inactive' | 'Maintenance';
export type Region = 'West' | 'South' | 'North' | 'East';

export interface SiteLocation {
  id: string;
  name: string;
  code: string;
  type: string;
  status: 'Active' | 'Inactive';
}

export interface SiteUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'Active' | 'Inactive' | 'Invited';
}

export interface Site {
  id: string;
  /** Name of the tenant that owns this site */
  tenant: string;
  name: string;
  code: string;
  type: string;
  address: string;
  city: string;
  state: string;
  /** Display string, e.g. "Nhava Sheva (Mumbai)" */
  location: string;
  region: Region;
  country: string;
  status: SiteStatus;
  contactEmail: string;
  contactPhone: string;
  timeZone: string;
  operatingHours: string;
  metrics: { areas: number; yardBlocks: number; gates: number; equipment: number };
  config: { dateFormat: string; defaultCapacity: number; gateOperation: boolean; notifications: boolean };
  locations: SiteLocation[];
  users: SiteUser[];
  icon: string;
  hue: 'blue' | 'teal' | 'amber' | 'purple' | 'red' | 'green';
}

/** Fields collected by the add/edit form. */
export type SiteDraft = Pick<
  Site,
  'tenant' | 'name' | 'code' | 'type' | 'address' | 'city' | 'state' | 'region' | 'country' | 'contactEmail' | 'contactPhone' | 'timeZone' | 'operatingHours' | 'status'
>;

export type DrawerTab = 'overview' | 'configuration' | 'locations' | 'users';
