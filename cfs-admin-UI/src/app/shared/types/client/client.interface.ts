export interface Client {
  id: string;
  name: string;
  clientName?: string;
  code?: string;
  email?: string;
  address?: string;
  status: 'Active' | 'Inactive';
  active?: boolean;
  isActive?: boolean;
}

export interface CreateClientRequest {
  name?: string;
  Name?: string;
}

export interface UpdateClientRequest {
  name?: string;
  Name?: string;
}

/** Body for POST/PUT /clients. */
export interface ClientFields {
  name: string;
  code?: string;
  domain?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  planId?: string;
  subscriptionStart?: string | null;
  subscriptionEnd?: string | null;
  status?: string;
}

/** One item of the paged GET /clients response. */
export interface ClientDetail extends ClientFields {
  id: string;
  code: string;
  status: string;
  isActive: boolean;
  siteCount: number;
  userCount: number;
}
