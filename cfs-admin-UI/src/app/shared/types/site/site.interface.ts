export interface Site {
  id: string;
  clientId: string;
  name: string;
  siteName?: string;
  code: string;
  siteCode?: string;
  city?: string;
  status: 'Active' | 'Inactive';
  active?: boolean;
  isActive?: boolean;
}

/** Body for POST/PUT /sites. */
export interface SiteFields {
  clientId: string;
  name: string;
  code: string;
  type?: string;
  address?: string;
  city?: string;
  state?: string;
  region?: string;
  country?: string;
  contactEmail?: string;
  contactPhone?: string;
  status?: string;
  timeZone?: string;
  operatingHours?: string;
  dateFormat?: string;
  defaultContainerCapacity?: number;
  gateOperationEnabled?: boolean;
  notificationsEnabled?: boolean;
}

export interface SiteLocationItem {
  id: string;
  name: string;
  code: string;
  type: string;
  status: string;
}

/** One item of the paged GET /sites response. */
export interface SiteDetail extends SiteFields {
  id: string;
  clientName: string;
  status: string;
  isActive: boolean;
  locationsCount: number;
  assignedUsersCount: number;
  drawerCounts: { areas: number; yardBlocks: number; gates: number; equipment: number };
  locations: SiteLocationItem[];
}

export interface CreateSiteRequest {
  clientId?: string;
  ClientId?: string;
  name?: string;
  Name?: string;
  code?: string;
  Code?: string;
}

export interface UpdateSiteRequest {
  clientId?: string;
  ClientId?: string;
  name?: string;
  Name?: string;
  code?: string;
  Code?: string;
}
