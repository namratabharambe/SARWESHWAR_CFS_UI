import { Injectable } from '@angular/core';
import { environment } from 'environment/environment';

@Injectable({ providedIn: 'root' })
export class ApiUrlService {
  public readonly apiUrl: string = (environment.apiBaseUrl ?? 'https://api.smartyard.prosperinfotech.com/admin/api').replace(/\/+$/, '');
  public readonly gateApiUrl: string = (environment.gateApiBaseUrl ?? 'https://api.smartyard.prosperinfotech.com/gate/api/v1').replace(/\/+$/, '');
  public readonly yardOpsApiUrl: string = (environment.yardOpsApiBaseUrl ?? 'https://api.smartyard.prosperinfotech.com/yardops/api').replace(/\/+$/, '');
  /** Parking AI (slot planning): POST /planning/container-move. */
  public readonly parkingAiApiUrl = 'https://api.smartyard.prosperinfotech.com/parking-ai/api/v2';
}
