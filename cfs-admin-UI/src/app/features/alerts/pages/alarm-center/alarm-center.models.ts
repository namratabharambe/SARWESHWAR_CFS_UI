export interface AlarmDevice {
  id: string;
  name: string;
  type: 'siren' | 'strobe' | 'speaker' | 'gate';
  status: 'Active' | 'Online' | 'Offline';
  lastTest: string;
}

export interface GatekeeperAction {
  id: string;
  title: string;
  icon: 'lock' | 'gate' | 'broadcast' | 'stop';
  requiresConfirm?: boolean;
}

export interface EmergencyContact {
  id: string;
  role: string;
  phone: string;
  icon: 'security' | 'manager' | 'maintenance' | 'admin';
}
