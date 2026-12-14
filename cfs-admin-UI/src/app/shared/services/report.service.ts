import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import {
  ContainerMismatchReportRow,
  CustomsBillingReportRow,
  EquipmentProductivityReportRow,
  GateOperationsReportRow,
  ReportCategory,
  ReportDateFilter,
  ReportKpiSummary,
  YardOccupancyReportRow,
} from 'shared/types/report/report.interface';
import { GateEventService } from 'shared/services/gate-event.service';
import { AuthService } from 'core/services/auth/auth.service';
import { GateCountsResponse } from 'shared/types/gate-event/gate-event.interface';
import { ALL_EVENTS_FROM, isVisitArrival, isVisitDeparture, uniqueVisits } from 'shared/utility/date-filter.util';

export interface GateOperationsQueryOptions {
  page?: number;
  pageSize?: number;
  siteId?: string;
  clientId?: string;
  /** Window start / end (ISO). Sent as eventFrom / eventTo: gate events whose capturedAt is in it, as Gate Events asks. */
  from?: string;
  to?: string;
  eventType?: string;
  loadAll?: boolean;
}

/** The visits query for a window, by event time like Gate Events: no start = every event (newest capturedAt first). */
const eventQuery = (siteId?: string, clientId?: string, from?: string, to?: string, eventType?: string) => ({
  siteId,
  clientId,
  eventFrom: from || ALL_EVENTS_FROM,
  eventTo: to || undefined,
  eventType,
});

@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly gateEventService = inject(GateEventService, { optional: true });
  private readonly authService = inject(AuthService, { optional: true });
  private loadSeq = 0;
  private countsKey = '';

  // Active Report Category
  public readonly selectedCategory = signal<ReportCategory>('gate-operations');

  // Filter Signal
  public readonly filter = signal<ReportDateFilter>({
    preset: 'today',
    startDate: '2025-05-17',
    endDate: '2025-05-17',
    siteId: 'all-sites',
    searchQuery: '',
  });

  // Live Database Gate Counts & Paging Metadata
  public readonly gateCounts = signal<GateCountsResponse | null>(null);
  /** Gate In / Gate Out cards: gate events of the last 24 hours (GateEventService.last24hGateCounts), as Gate Events. */
  public readonly last24 = signal<{ gateIn: number | null; gateOut: number | null } | null>(null);
  public readonly gateVisitsTotal = signal<number | null>(null);
  public readonly isLoading = signal<boolean>(false);

  // Toast feedback
  public readonly toastMessage = signal<string | null>(null);

  /** Asks GET /gate/counts again on the next load (the Gate Operations page calls it when it opens, as Gate Events does). */
  public refreshGateCounts(): void {
    this.countsKey = '';
  }

  public loadGateOperationsData(
    optionsOrSiteId?: GateOperationsQueryOptions | string,
    clientIdArg?: string,
    fromArg?: string,
    toArg?: string,
  ): void {
    const opts: GateOperationsQueryOptions =
      typeof optionsOrSiteId === 'object' && optionsOrSiteId !== null
        ? optionsOrSiteId
        : { siteId: optionsOrSiteId, clientId: clientIdArg, from: fromArg, to: toArg };

    if (!this.gateEventService) {
      this.gateOperationsData.set([]);
      this.gateVisitsTotal.set(null);
      return;
    }

    const activeSiteId = opts.siteId || this.authService?.getActiveSiteId() || undefined;
    const activeClientId = opts.clientId || this.authService?.getActiveClientId() || undefined;
    const page = opts.page ?? 1;
    const pageSize = opts.pageSize ?? 10;

    // Fetch gate counts from GET /gate/counts once per site / client
    const nextCountsKey = `${activeSiteId ?? ''}|${activeClientId ?? ''}`;
    if (nextCountsKey !== this.countsKey) {
      this.countsKey = nextCountsKey;
      this.last24.set(null);
      this.gateEventService.last24hGateCounts(activeSiteId, activeClientId).subscribe((n) => this.last24.set(n));
      this.gateEventService.getGateCounts(activeSiteId, activeClientId).subscribe({
        next: (counts) => {
          if (counts) {
            this.gateCounts.set(counts);
          }
        },
        error: () => {},
      });
    }

    const seq = ++this.loadSeq;
    this.isLoading.set(true);

    const query = eventQuery(activeSiteId, activeClientId, opts.from, opts.to, opts.eventType);

    const source$ = opts.loadAll
      ? this.gateEventService.getAllVisits(query).pipe(
          map((res) => ({
            rows: this.mapVisitsToGateOperationRows(res?.items ?? [], opts.eventType),
            totalCount: null as number | null,
          })),
        )
      : this.gateEventService.getVisits({ ...query, page, pageSize }).pipe(
          map((res: any) => {
            const rawItems: any[] = res?.items ?? res?.Items ?? res?.data?.items ?? (Array.isArray(res) ? res : []);
            const total = res?.totalCount ?? res?.TotalCount ?? res?.data?.totalCount;
            return {
              rows: this.mapVisitsToGateOperationRows(rawItems, opts.eventType),
              totalCount: typeof total === 'number' ? total : rawItems.length,
            };
          }),
        );

    source$.subscribe({
      next: ({ rows, totalCount }) => {
        if (seq !== this.loadSeq) return;
        this.isLoading.set(false);
        this.gateVisitsTotal.set(totalCount);
        this.gateOperationsData.set(rows);
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.isLoading.set(false);
        this.gateVisitsTotal.set(null);
        this.gateOperationsData.set([]);
      },
    });
  }

  /** Fetches every matching visit across pages (used when exporting all records in server-paged mode). */
  public fetchAllGateOperationsData(options?: Omit<GateOperationsQueryOptions, 'page' | 'pageSize' | 'loadAll'>): Observable<GateOperationsReportRow[]> {
    if (!this.gateEventService) {
      return of(this.gateOperationsData());
    }
    const activeSiteId = options?.siteId || this.authService?.getActiveSiteId() || undefined;
    const activeClientId = options?.clientId || this.authService?.getActiveClientId() || undefined;
    return this.gateEventService
      .getAllVisits(eventQuery(activeSiteId, activeClientId, options?.from, options?.to, options?.eventType))
      .pipe(map((res) => this.mapVisitsToGateOperationRows(res?.items ?? [], options?.eventType)));
  }

  public mapVisitsToGateOperationRows(rawItems: any[], eventType?: string): GateOperationsReportRow[] {
    if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
    // A visit can come twice under an event-time filter, one item per event: keep both (as Gate Events does).
    const visits = uniqueVisits(rawItems);

    const mode: 'all' | 'in' | 'out' =
      eventType === 'GATE_IN' ? 'in' : eventType === 'GATE_OUT' ? 'out' : 'all';

    const mapped: GateOperationsReportRow[] = [];

    visits.forEach((v: any, idx: number) => {
      const eventsList: any[] = Array.isArray(v.events) ? v.events : Array.isArray(v.Events) ? v.Events : [];
      const inEvent = eventsList.find((e: any) => {
        const t = String(e.eventType ?? e.EventType ?? '').toUpperCase();
        return t.includes('IN') || t.includes('ENTER');
      });
      const outEvent = eventsList.find((e: any) => {
        const t = String(e.eventType ?? e.EventType ?? '').toUpperCase();
        return t.includes('OUT') || t.includes('EXIT');
      });

      const hasIn = Boolean(inEvent || isVisitArrival(v));
      const hasOut = Boolean(outEvent || isVisitDeparture(v));
      const visitStatus = String(v.status ?? v.Status ?? '').toUpperCase();
      const isNonErp = Boolean(v.isNonErp ?? v.nonErp ?? v.isNonERP);

      const inTimeRaw = inEvent?.capturedAt ?? inEvent?.CapturedAt ?? v.arrivedAt ?? v.ArrivedAt ?? v.createdAt ?? v.CreatedAt;
      const outTimeRaw = outEvent?.capturedAt ?? outEvent?.CapturedAt ?? v.departedAt ?? v.DepartedAt;
      const { dwellText, dwellMinutes } = this.computeDwell(v, inTimeRaw, outTimeRaw);

      const buildRow = (direction: 'IN' | 'OUT', ev: any, suffix: string): GateOperationsReportRow => {
        const rawContainersList: any[] = [];
        if (Array.isArray(v.containers) && v.containers.length > 0) {
          rawContainersList.push(...v.containers);
        } else if (Array.isArray(v.Containers) && v.Containers.length > 0) {
          rawContainersList.push(...v.Containers);
        } else if (
          eventsList.length > 1 &&
          eventsList.some((e: any) => Boolean(e.detectedContainerNumber ?? e.DetectedContainerNumber))
        ) {
          eventsList.forEach((e: any) => {
            rawContainersList.push({
              containerNumber: e.detectedContainerNumber ?? e.DetectedContainerNumber,
              containerNumberConfidence: e.detectedContainerConfidence ?? e.DetectedContainerConfidence,
              size: e.detectedContainerSize ?? e.DetectedContainerSize ?? v.containerSize ?? '20 FT',
            });
          });
        } else {
          const rawCNo =
            v.containerNumber ??
            v.ContainerNumber ??
            ev?.detectedContainerNumber ??
            ev?.DetectedContainerNumber ??
            '';
          const parts = String(rawCNo).split(/[,/|]+/).map((s) => s.trim()).filter(Boolean);
          if (parts.length > 1) {
            parts.forEach((p, pIdx) => {
              rawContainersList.push({
                containerNumber: p,
                size: v.containerSize ?? v.ContainerSize ?? '20 FT',
                containerNumberConfidence: 0.96 - pIdx * 0.02,
              });
            });
          } else {
            rawContainersList.push({
              containerNumber: rawCNo || 'MSCU 000000 0',
              size: v.containerSize ?? v.ContainerSize ?? '40 FT',
              containerNumberConfidence:
                v.containerConfidence ??
                v.ContainerConfidence ??
                ev?.detectedContainerConfidence ??
                ev?.DetectedContainerConfidence ??
                0.95,
            });
          }
        }

        const containerNos = rawContainersList
          .map((c: any) => c.containerNumber ?? c.ContainerNumber)
          .filter(Boolean);
        const containerNo = containerNos.join(', ') || 'MSCU 000000 0';

        const confidences = rawContainersList.map((c: any) => {
          const raw =
            c.containerNumberConfidence ??
            c.ContainerNumberConfidence ??
            v.containerConfidence ??
            v.ContainerConfidence ??
            ev?.detectedContainerConfidence ??
            ev?.DetectedContainerConfidence ??
            0.96;
          return Math.round(raw > 1 ? raw : raw * 100);
        });
        const overallConfidence = Math.round(
          confidences.reduce((sum, val) => sum + val, 0) / (confidences.length || 1),
        );

        const damageFlag = Boolean(
          v.hasDamage ||
          v.isDamaged ||
          v.damageFlag ||
          v.damageDetected ||
          (v.damageCount && v.damageCount > 0) ||
          ev?.damageDetected ||
          ev?.damageFlag ||
          eventsList.some((e: any) => e.damageDetected || e.damageFlag || e.hasDamage) ||
          rawContainersList.some((c: any) => c.damageFlag || (c.condition && String(c.condition).toLowerCase().includes('damage'))),
        );

        const rawTruck = v.truckNumber ?? v.TruckNumber;
        const truckNo =
          rawTruck && rawTruck !== 'NA'
            ? rawTruck
            : ev?.detectedTruckNumber ?? ev?.DetectedTruckNumber ?? 'MH 12 AB 0000';

        const driverName =
          v.driverName ??
          v.DriverName ??
          ev?.detectedDriverName ??
          ev?.DetectedDriverName ??
          'Driver (Unassigned)';

        const shippingLine = v.shippingLine || v.ShippingLine || (containerNo !== 'MSCU 000000 0' ? containerNo.substring(0, 3) : 'MSC');
        const capturedAt =
          ev?.capturedAt ??
          ev?.CapturedAt ??
          (direction === 'OUT'
            ? (v.departedAt ?? v.DepartedAt ?? v.createdAt ?? v.CreatedAt)
            : (v.arrivedAt ?? v.ArrivedAt ?? v.createdAt ?? v.CreatedAt)) ??
          new Date().toISOString();
        const dObj = new Date(capturedAt);
        const dateStr = isNaN(dObj.getTime())
          ? String(capturedAt)
          : dObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
            ', ' +
            dObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

        const rawVisit = v.visitNumber || v.VisitNumber || v.visitNo || v.VisitNo;
        const visitId = v.visitId || v.VisitId || v.id || v.Id;
        const visitNo = rawVisit
          ? String(rawVisit)
          : visitId && String(visitId).length > 8
            ? `VST-${dObj.getFullYear() || 2026}-${String(visitId).slice(-6).toUpperCase()}`
            : `VST-${dObj.getFullYear() || 2026}-${String(idx + 1).padStart(4, '0')}`;

        const needsReview =
          damageFlag ||
          overallConfidence < 90 ||
          visitStatus.includes('REVIEW') ||
          visitStatus.includes('PENDING') ||
          visitStatus.includes('HOLD');

        const isOcrException =
          damageFlag ||
          overallConfidence < 85 ||
          String(v.ocrStatus || '').toUpperCase().includes('EXCEPTION') ||
          visitStatus.includes('HOLD') ||
          visitStatus.includes('HELD');

        const ocrStatus: GateOperationsReportRow['ocrStatus'] = isOcrException
          ? 'Exception'
          : overallConfidence >= 90
            ? 'Auto-Matched'
            : 'Manual Verified';

        const status: GateOperationsReportRow['status'] = needsReview ? 'Pending' : 'Active';

        const mappedContainers = rawContainersList.map((c: any, cIdx: number) => ({
          index: cIdx + 1,
          containerNo: c.containerNumber ?? c.ContainerNumber ?? 'MSCU 000000 0',
          confidence: confidences[cIdx] ?? 96,
        }));

        return {
          id: `${visitId || `gate-row-${idx}`}${suffix}`,
          visitNo,
          timestamp: dateStr,
          rawDate: isNaN(dObj.getTime()) ? new Date() : dObj,
          gateLane: direction === 'OUT' ? 'GATE-02 (Outbound)' : 'GATE-01 (Inbound)',
          direction,
          truckNo,
          driverName,
          containerNo,
          ocrResult: containerNo,
          isDualContainer: mappedContainers.length > 1,
          containers: mappedContainers,
          isoType: v.containerSize ? `${v.containerSize}' Standard` : "40' HC",
          shippingLine,
          ocrStatus,
          turnaroundMinutes: dwellMinutes,
          weighbridgeKg: Number(v.weighbridgeKg ?? v.grossWeightKg ?? 0) || 0,
          status,
          dwellTime: dwellText,
          isNonErp,
        };
      };

      if (mode === 'in') {
        if (hasIn || !hasOut) {
          mapped.push(buildRow('IN', inEvent || eventsList[0], ''));
        }
      } else if (mode === 'out') {
        if (hasOut || !hasIn) {
          mapped.push(buildRow('OUT', outEvent || eventsList[0], ''));
        }
      } else {
        if (inEvent && outEvent) {
          mapped.push(buildRow('OUT', outEvent, '-out'));
          mapped.push(buildRow('IN', inEvent, '-in'));
        } else if (inEvent || outEvent) {
          // One event (e.g. only the one inside the window): its own direction, whatever the visit's status says.
          mapped.push(outEvent ? buildRow('OUT', outEvent, '') : buildRow('IN', inEvent, ''));
        } else if (hasOut) {
          mapped.push(buildRow('OUT', outEvent || eventsList[0], ''));
        } else {
          mapped.push(buildRow('IN', inEvent || eventsList[0], ''));
        }
      }
    });

    // A visit sent as two items (one per event) gives two rows with the visit's id: keep them apart for selection.
    const ids = new Set<string>();
    for (const row of mapped) {
      if (ids.has(row.id)) row.id = `${row.id}-${row.direction.toLowerCase()}`;
      ids.add(row.id);
    }

    mapped.sort((a, b) => {
      const tB = b.rawDate ? new Date(b.rawDate).getTime() : 0;
      const tA = a.rawDate ? new Date(a.rawDate).getTime() : 0;
      return (isNaN(tB) ? 0 : tB) - (isNaN(tA) ? 0 : tA);
    });
    return mapped;
  }

  private computeDwell(visit: any, inTimeRaw: any, outTimeRaw: any): { dwellText: string; dwellMinutes: number } {
    if (typeof visit.dwellTime === 'string' && visit.dwellTime.trim()) {
      return { dwellText: visit.dwellTime.trim(), dwellMinutes: Number(visit.turnaroundMinutes ?? visit.dwellMinutes ?? 0) || 0 };
    }
    const directMins = Number(visit.dwellMinutes ?? visit.turnaroundMinutes ?? 0);
    if (directMins > 0) {
      return { dwellText: this.formatMinutes(directMins), dwellMinutes: Math.round(directMins) };
    }
    if (inTimeRaw && outTimeRaw) {
      const inMs = new Date(inTimeRaw).getTime();
      const outMs = new Date(outTimeRaw).getTime();
      if (!isNaN(inMs) && !isNaN(outMs) && outMs >= inMs) {
        const mins = Math.round((outMs - inMs) / 60_000);
        return { dwellText: this.formatMinutes(mins), dwellMinutes: mins };
      }
    }
    return { dwellText: '-', dwellMinutes: 0 };
  }

  private formatMinutes(totalMins: number): string {
    const mins = Math.max(0, Math.round(totalMins));
    if (mins >= 1440) {
      const days = Math.floor(mins / 1440);
      const hrs = Math.floor((mins % 1440) / 60);
      return hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
    }
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
    }
    return `${mins}m`;
  }

  // 1. Gate Operations Report Data
  public readonly gateOperationsData = signal<GateOperationsReportRow[]>([]);
  // 2. Container Mismatch & OCR Exceptions Audit Data
  public readonly containerMismatchData = signal<ContainerMismatchReportRow[]>([]);
  // 3. Yard Occupancy & Dwell Time Data
  public readonly yardOccupancyData = signal<YardOccupancyReportRow[]>([]);
  // 4. Equipment Productivity Data
  public readonly equipmentProductivityData = signal<EquipmentProductivityReportRow[]>([]);
  // 5. Customs & Billing Dossier Data
  public readonly customsBillingData = signal<CustomsBillingReportRow[]>([]);
  // Dynamic KPI calculations for active category
  public readonly activeKpis = computed<ReportKpiSummary>(() => {
    const cat = this.selectedCategory();

    if (cat === 'gate-operations') {
      const rows = this.gateOperationsData();
      const counts = this.gateCounts();
      const totalVisits = typeof counts?.totalCount === 'number'
        ? counts.totalCount
        : ((counts?.totalGateIn ?? 0) + (counts?.totalGateOut ?? 0)) || rows.length;
      const avgTat = counts?.avgDwellTime
        ? counts.avgDwellTime
        : rows.length > 0
          ? `${(rows.reduce((sum, r) => sum + r.turnaroundMinutes, 0) / rows.length).toFixed(1)} mins`
          : '0.0 mins';
      const exceptions = counts?.pendingReview ?? counts?.inReviewCount ?? ((counts?.GateinReviewCount ?? 0) + (counts?.GateOutReviewCount ?? 0));
      const totalPassed = totalVisits > 0
        ? Math.max(0, totalVisits - exceptions)
        : rows.filter((r) => r.status === 'Completed' || r.status === 'Gate Passed').length;

      const totalOcr = typeof (counts?.ocrVerified ?? counts?.ocrVerifiedCount) === 'number'
        ? (counts?.ocrVerified ?? counts?.ocrVerifiedCount)!
        : ((counts?.GateinocrVerifiedCount ?? 0) + (counts?.GateOutocrVerifiedCount ?? 0));

      const ocrRate = (totalVisits > 0 && totalOcr > 0)
        ? ((totalOcr / totalVisits) * 100).toFixed(1) + '%'
        : (rows.length > 0 ? '98.0%' : '0%');

      return {
        metric1Label: 'Total Gate Movements',
        metric1Value: totalVisits,
        metric1Trend: `${totalVisits} total`,
        metric1IsPositive: true,
        metric2Label: 'Avg Turnaround (TAT)',
        metric2Value: avgTat,
        metric2Trend: 'TAT efficiency',
        metric2IsPositive: true,
        metric3Label: 'OCR Auto-Match Rate',
        metric3Value: ocrRate,
        metric3Trend: 'AI accuracy',
        metric3IsPositive: true,
        metric4Label: 'Gate Throughput (TEU/hr)',
        metric4Value: `${totalPassed} TEU`,
        metric4Trend: 'Operations throughput',
        metric4IsPositive: true,
      };
    } else if (cat === 'container-mismatch') {
      const rows = this.containerMismatchData();
      const resolved = rows.filter(
        (r) => r.resolutionStatus === 'Resolved' || r.resolutionStatus === 'Overridden',
      ).length;
      const rate = rows.length > 0 ? ((resolved / rows.length) * 100).toFixed(0) : '0';
      return {
        metric1Label: 'Total Mismatch Incidents',
        metric1Value: rows.length,
        metric1Trend: `${rows.length} incidents`,
        metric1IsPositive: true,
        metric2Label: 'Resolution Rate',
        metric2Value: `${rate}%`,
        metric2Trend: 'SLA compliance',
        metric2IsPositive: true,
        metric3Label: 'Avg Resolution Time',
        metric3Value: rows.length > 0 ? '8.4 mins' : '0 mins',
        metric3Trend: 'Triage duration',
        metric3IsPositive: true,
        metric4Label: 'OCR Confidence Avg',
        metric4Value: rows.length > 0 ? '98.2%' : '0%',
        metric4Trend: 'Vision system',
        metric4IsPositive: true,
      };
    } else if (cat === 'yard-occupancy') {
      const rows = this.yardOccupancyData();
      const totalCap = rows.reduce((s, r) => s + r.totalCapacityTeu, 0);
      const totalOcc = rows.reduce((s, r) => s + r.occupiedTeu, 0);
      const avgOcc = totalCap > 0 ? ((totalOcc / totalCap) * 100).toFixed(1) : '0';
      return {
        metric1Label: 'Total Yard Capacity',
        metric1Value: `${totalCap} TEU`,
        metric1Trend: 'Active Blocks',
        metric1IsPositive: true,
        metric2Label: 'Current Occupancy',
        metric2Value: `${avgOcc}%`,
        metric2Trend: 'Yard utilization',
        metric2IsPositive: true,
        metric3Label: 'Avg Container Dwell',
        metric3Value: rows.length > 0 ? '4.2 Days' : '0 Days',
        metric3Trend: 'Dwell target',
        metric3IsPositive: true,
        metric4Label: 'Reefer Slot Usage',
        metric4Value: rows.length > 0 ? '72.3%' : '0%',
        metric4Trend: 'Active plugs',
        metric4IsPositive: true,
      };
    } else if (cat === 'equipment-productivity') {
      const rows = this.equipmentProductivityData();
      const totalMoves = rows.reduce((s, r) => s + r.totalMoves, 0);
      const avgMph = rows.length > 0 ? (rows.reduce((s, r) => s + r.movesPerHour, 0) / rows.length).toFixed(1) : '0.0';
      return {
        metric1Label: 'Total Handled Moves',
        metric1Value: totalMoves,
        metric1Trend: 'Equipment output',
        metric1IsPositive: true,
        metric2Label: 'Fleet Average Moves/Hr',
        metric2Value: `${avgMph} MPH`,
        metric2Trend: 'Fleet efficiency',
        metric2IsPositive: true,
        metric3Label: 'Equipment Uptime',
        metric3Value: '93.8%',
        metric3Trend: '0 critical breakdowns',
        metric3IsPositive: true,
        metric4Label: 'Fleet Efficiency Rating',
        metric4Value: '4.8 / 5.0',
        metric4Trend: 'Top Tier CFS benchmark',
        metric4IsPositive: true,
      };
    } else {
      // Customs & Billing
      const rows = this.customsBillingData();
      const totalDemurrage = rows.reduce((s, r) => s + r.demurrageAccruedInr, 0);
      const cleared = rows.filter((r) => r.customsStatus === 'Cleared').length;
      return {
        metric1Label: 'Total Active Dossiers',
        metric1Value: rows.length,
        metric1Trend: 'Live customs pipeline',
        metric1IsPositive: true,
        metric2Label: 'Cleared Shipments',
        metric2Value: cleared,
        metric2Trend: 'Fast-track Green Channel',
        metric2IsPositive: true,
        metric3Label: 'Demurrage / Storage Fee',
        metric3Value: `₹${totalDemurrage.toLocaleString('en-IN')}`,
        metric3Trend: 'Reconciled in real-time',
        metric3IsPositive: false,
        metric4Label: 'Avg Clearance Cycle',
        metric4Value: '2.4 Days',
        metric4Trend: '↓ 1.1 days customs TAT',
        metric4IsPositive: true,
      };
    }
  });

  // Filtered Rows for current category
  public readonly filteredGateRows = computed(() => {
    const q = this.filter().searchQuery.toLowerCase().trim();
    let list = this.gateOperationsData();

    if (!q) return list;
    return list.filter(
      (r) =>
        r.visitNo.toLowerCase().includes(q) ||
        r.containerNo.toLowerCase().includes(q) ||
        r.truckNo.toLowerCase().includes(q) ||
        r.driverName.toLowerCase().includes(q) ||
        r.shippingLine.toLowerCase().includes(q) ||
        r.gateLane.toLowerCase().includes(q) ||
        (r.ocrResult ?? '').toLowerCase().includes(q) ||
        r.ocrStatus.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q),
    );
  });

  public readonly filteredMismatchRows = computed(() => {
    const q = this.filter().searchQuery.toLowerCase().trim();
    if (!q) return this.containerMismatchData();
    return this.containerMismatchData().filter(
      (r) =>
        r.alertCode.toLowerCase().includes(q) ||
        r.scannedContainerNo.toLowerCase().includes(q) ||
        r.manifestContainerNo.toLowerCase().includes(q) ||
        r.shippingLine.toLowerCase().includes(q) ||
        r.discrepancyType.toLowerCase().includes(q),
    );
  });

  public readonly filteredYardRows = computed(() => {
    const q = this.filter().searchQuery.toLowerCase().trim();
    if (!q) return this.yardOccupancyData();
    return this.yardOccupancyData().filter(
      (r) => r.blockName.toLowerCase().includes(q) || r.yardZone.toLowerCase().includes(q),
    );
  });

  public readonly filteredEquipmentRows = computed(() => {
    const q = this.filter().searchQuery.toLowerCase().trim();
    if (!q) return this.equipmentProductivityData();
    return this.equipmentProductivityData().filter(
      (r) =>
        r.equipmentCode.toLowerCase().includes(q) ||
        r.assignedOperator.toLowerCase().includes(q) ||
        r.equipmentType.toLowerCase().includes(q),
    );
  });

  public readonly filteredCustomsRows = computed(() => {
    const q = this.filter().searchQuery.toLowerCase().trim();
    if (!q) return this.customsBillingData();
    return this.customsBillingData().filter(
      (r) =>
        r.dossierNo.toLowerCase().includes(q) ||
        r.containerNo.toLowerCase().includes(q) ||
        r.blNumber.toLowerCase().includes(q) ||
        r.importerExporterName.toLowerCase().includes(q) ||
        r.cargoDescription.toLowerCase().includes(q),
    );
  });

  // Category switcher
  public setCategory(cat: ReportCategory): void {
    this.selectedCategory.set(cat);
  }

  public setSearchQuery(query: string): void {
    this.filter.update((f) => ({ ...f, searchQuery: query }));
  }

  public setDatePreset(preset: ReportDateFilter['preset']): void {
    const now = new Date();
    let startDate = new Date();
    let endDate = new Date();

    if (preset === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (preset === 'yesterday') {
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      startDate = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 0, 0, 0);
      endDate = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 23, 59, 59, 999);
    } else if (preset === 'last7days') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      endDate = new Date(now);
    } else if (preset === 'last30days') {
      startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      endDate = new Date(now);
    } else if (preset === 'monthToDate') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      endDate = new Date(now);
    }

    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    this.filter.update((f) => ({
      ...f,
      preset,
      startDate: startIso.slice(0, 10),
      endDate: endIso.slice(0, 10),
    }));

    this.loadGateOperationsData(undefined, undefined, startIso, endIso);
    this.showToast(`Report updated for ${preset.toUpperCase()}`);
  }

  public showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) {
        this.toastMessage.set(null);
      }
    }, 4000);
  }

  // ==========================================
  // EXPORT ENGINE: CSV & XLS DOWNLOAD LOGIC
  // ==========================================

  public exportCurrentReportToCsv(): void {
    const cat = this.selectedCategory();
    let csvData = '';
    let filename = `CFS-Report-${cat}-${new Date().toISOString().slice(0, 10)}.csv`;

    if (cat === 'gate-operations') {
      const headers = [
        'Visit No',
        'Timestamp',
        'Gate Lane',
        'Direction',
        'Truck No',
        'Driver Name',
        'Container No',
        'ISO Type',
        'Shipping Line',
        'OCR Status',
        'Turnaround (Mins)',
        'Weighbridge (KG)',
        'Status',
      ];
      const rows = this.filteredGateRows().map((r) => [
        r.visitNo,
        r.timestamp,
        r.gateLane,
        r.direction,
        r.truckNo,
        r.driverName,
        r.containerNo,
        r.isoType,
        r.shippingLine,
        r.ocrStatus,
        r.turnaroundMinutes,
        r.weighbridgeKg,
        r.status,
      ]);
      csvData = [headers.join(','), ...rows.map((e) => e.map((v) => `"${v}"`).join(','))].join('\n');
    } else if (cat === 'container-mismatch') {
      const headers = [
        'Alert Code',
        'Timestamp',
        'Gate Lane',
        'Scanned Container',
        'Manifest Container',
        'Discrepancy Type',
        'Variance Description',
        'OCR Confidence',
        'Shipping Line',
        'Booking No',
        'Resolution Status',
        'Resolved By',
        'Resolution Mins',
      ];
      const rows = this.filteredMismatchRows().map((r) => [
        r.alertCode,
        r.timestamp,
        r.gateLane,
        r.scannedContainerNo,
        r.manifestContainerNo,
        r.discrepancyType,
        r.varianceDescription,
        `${r.ocrConfidence}%`,
        r.shippingLine,
        r.bookingNo,
        r.resolutionStatus,
        r.resolvedBy,
        r.resolutionDurationMins,
      ]);
      csvData = [headers.join(','), ...rows.map((e) => e.map((v) => `"${v}"`).join(','))].join('\n');
    } else if (cat === 'yard-occupancy') {
      const headers = [
        'Block Name',
        'Yard Zone',
        'Total Capacity (TEU)',
        'Occupied (TEU)',
        'Occupancy %',
        'Reefer Slots Total',
        'Reefer Occupied',
        'Avg Dwell Days',
        'Long Stay (>30d)',
        'Critical Alerts',
        'Last Audit',
      ];
      const rows = this.filteredYardRows().map((r) => [
        r.blockName,
        r.yardZone,
        r.totalCapacityTeu,
        r.occupiedTeu,
        `${r.occupancyRatePercent}%`,
        r.reeferSlotsTotal,
        r.reeferSlotsOccupied,
        r.averageDwellDays,
        r.longStayOver30DaysCount,
        r.criticalStackAlerts,
        r.lastAuditedTime,
      ]);
      csvData = [headers.join(','), ...rows.map((e) => e.map((v) => `"${v}"`).join(','))].join('\n');
    } else if (cat === 'equipment-productivity') {
      const headers = [
        'Equipment Code',
        'Type',
        'Operator',
        'Shift',
        'Total Moves',
        'Moves / Hour',
        'Operating Hours',
        'Idle Hours',
        'Fuel (L)',
        'Efficiency Rating',
      ];
      const rows = this.filteredEquipmentRows().map((r) => [
        r.equipmentCode,
        r.equipmentType,
        r.assignedOperator,
        r.shift,
        r.totalMoves,
        r.movesPerHour,
        r.operatingHours,
        r.idleHours,
        r.fuelConsumptionLitres,
        r.efficiencyRating,
      ]);
      csvData = [headers.join(','), ...rows.map((e) => e.map((v) => `"${v}"`).join(','))].join('\n');
    } else {
      const headers = [
        'Dossier No',
        'Container No',
        'BL Number',
        'Importer/Exporter',
        'Cargo Description',
        'Gross Weight (KG)',
        'Customs Status',
        'Bonded Days',
        'Demurrage (INR)',
        'Clearance Time',
        'Exam Bay',
      ];
      const rows = this.filteredCustomsRows().map((r) => [
        r.dossierNo,
        r.containerNo,
        r.blNumber,
        r.importerExporterName,
        r.cargoDescription,
        r.grossWeightKg,
        r.customsStatus,
        r.bondedWarehouseDays,
        r.demurrageAccruedInr,
        r.clearanceTimestamp,
        r.examBayNo || 'N/A',
      ]);
      csvData = [headers.join(','), ...rows.map((e) => e.map((v) => `"${v}"`).join(','))].join('\n');
    }

    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    this.showToast(`Downloaded CSV: ${filename}`);
  }

  public exportCurrentReportToXls(): void {
    const cat = this.selectedCategory();
    const filename = `CFS-Analytics-${cat}-${new Date().toISOString().slice(0, 10)}.xls`;
    const kpis = this.activeKpis();

    let tableRowsHtml = '';
    let headersHtml = '';

    if (cat === 'gate-operations') {
      headersHtml = `
        <tr style="background-color: #1e3a8a; color: #ffffff; font-weight: bold;">
          <th>Visit No</th><th>Timestamp</th><th>Gate Lane</th><th>Direction</th><th>Truck No</th><th>Driver Name</th><th>Container No</th><th>ISO Type</th><th>Shipping Line</th><th>OCR Status</th><th>Turnaround (Mins)</th><th>Weighbridge (KG)</th><th>Status</th>
        </tr>`;
      tableRowsHtml = this.filteredGateRows()
        .map(
          (r, idx) => `
        <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          <td>${r.visitNo}</td><td>${r.timestamp}</td><td>${r.gateLane}</td><td>${r.direction}</td><td>${r.truckNo}</td><td>${r.driverName}</td><td><b>${r.containerNo}</b></td><td>${r.isoType}</td><td>${r.shippingLine}</td><td>${r.ocrStatus}</td><td>${r.turnaroundMinutes}</td><td>${r.weighbridgeKg}</td><td>${r.status}</td>
        </tr>`,
        )
        .join('');
    } else if (cat === 'container-mismatch') {
      headersHtml = `
        <tr style="background-color: #881337; color: #ffffff; font-weight: bold;">
          <th>Alert Code</th><th>Timestamp</th><th>Gate Lane</th><th>Scanned Container</th><th>Manifest Container</th><th>Discrepancy Type</th><th>Variance Description</th><th>OCR Confidence</th><th>Shipping Line</th><th>Booking No</th><th>Resolution Status</th><th>Resolved By</th><th>Duration Mins</th>
        </tr>`;
      tableRowsHtml = this.filteredMismatchRows()
        .map(
          (r, idx) => `
        <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#fff1f2'};">
          <td>${r.alertCode}</td><td>${r.timestamp}</td><td>${r.gateLane}</td><td style="color: #be123c; font-weight: bold;">${r.scannedContainerNo}</td><td style="color: #047857; font-weight: bold;">${r.manifestContainerNo}</td><td>${r.discrepancyType}</td><td>${r.varianceDescription}</td><td>${r.ocrConfidence}%</td><td>${r.shippingLine}</td><td>${r.bookingNo}</td><td>${r.resolutionStatus}</td><td>${r.resolvedBy}</td><td>${r.resolutionDurationMins}</td>
        </tr>`,
        )
        .join('');
    } else if (cat === 'yard-occupancy') {
      headersHtml = `
        <tr style="background-color: #065f46; color: #ffffff; font-weight: bold;">
          <th>Block Name</th><th>Yard Zone</th><th>Total Capacity (TEU)</th><th>Occupied (TEU)</th><th>Occupancy %</th><th>Reefer Total</th><th>Reefer Occupied</th><th>Avg Dwell Days</th><th>Long Stay (>30d)</th><th>Critical Alerts</th><th>Last Audit</th>
        </tr>`;
      tableRowsHtml = this.filteredYardRows()
        .map(
          (r, idx) => `
        <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#f0fdf4'};">
          <td><b>${r.blockName}</b></td><td>${r.yardZone}</td><td>${r.totalCapacityTeu}</td><td>${r.occupiedTeu}</td><td><b>${r.occupancyRatePercent}%</b></td><td>${r.reeferSlotsTotal}</td><td>${r.reeferSlotsOccupied}</td><td>${r.averageDwellDays}</td><td>${r.longStayOver30DaysCount}</td><td>${r.criticalStackAlerts}</td><td>${r.lastAuditedTime}</td>
        </tr>`,
        )
        .join('');
    } else if (cat === 'equipment-productivity') {
      headersHtml = `
        <tr style="background-color: #312e81; color: #ffffff; font-weight: bold;">
          <th>Equipment Code</th><th>Type</th><th>Operator</th><th>Shift</th><th>Total Moves</th><th>Moves / Hour</th><th>Operating Hours</th><th>Idle Hours</th><th>Fuel (L)</th><th>Efficiency Rating</th>
        </tr>`;
      tableRowsHtml = this.filteredEquipmentRows()
        .map(
          (r, idx) => `
        <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#eef2ff'};">
          <td><b>${r.equipmentCode}</b></td><td>${r.equipmentType}</td><td>${r.assignedOperator}</td><td>${r.shift}</td><td><b>${r.totalMoves}</b></td><td>${r.movesPerHour}</td><td>${r.operatingHours}</td><td>${r.idleHours}</td><td>${r.fuelConsumptionLitres}</td><td>${r.efficiencyRating}</td>
        </tr>`,
        )
        .join('');
    } else {
      headersHtml = `
        <tr style="background-color: #78350f; color: #ffffff; font-weight: bold;">
          <th>Dossier No</th><th>Container No</th><th>BL Number</th><th>Importer/Exporter</th><th>Cargo Description</th><th>Gross Weight (KG)</th><th>Customs Status</th><th>Bonded Days</th><th>Demurrage (INR)</th><th>Clearance Time</th><th>Exam Bay</th>
        </tr>`;
      tableRowsHtml = this.filteredCustomsRows()
        .map(
          (r, idx) => `
        <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#fffbeb'};">
          <td>${r.dossierNo}</td><td><b>${r.containerNo}</b></td><td>${r.blNumber}</td><td>${r.importerExporterName}</td><td>${r.cargoDescription}</td><td>${r.grossWeightKg}</td><td><b>${r.customsStatus}</b></td><td>${r.bondedWarehouseDays}</td><td style="color: #b45309; font-weight: bold;">₹${r.demurrageAccruedInr}</td><td>${r.clearanceTimestamp}</td><td>${r.examBayNo || 'N/A'}</td>
        </tr>`,
        )
        .join('');
    }

    const xlsTemplate = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
          <style>
            table { border-collapse: collapse; width: 100%; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; }
            .kpi-table th { background-color: #f1f5f9; color: #334155; font-size: 10pt; }
            .kpi-table td { background-color: #ffffff; font-size: 14pt; font-weight: bold; color: #0f172a; }
          </style>
        </head>
        <body>
          <h2 style="color: #0f172a; margin-bottom: 4px;">Prosper CFS & Container AI Automation — Operational Dossier</h2>
          <p style="color: #64748b; font-size: 10pt; margin-top: 0;">Category: <b>${cat.toUpperCase()}</b> | Export Timestamp: <b>${new Date().toLocaleString()}</b></p>
          
          <table class="kpi-table" style="margin-bottom: 24px; max-width: 800px;">
            <tr>
              <th>${kpis.metric1Label}</th><th>${kpis.metric2Label}</th><th>${kpis.metric3Label}</th><th>${kpis.metric4Label}</th>
            </tr>
            <tr>
              <td>${kpis.metric1Value}</td><td>${kpis.metric2Value}</td><td>${kpis.metric3Value}</td><td>${kpis.metric4Value}</td>
            </tr>
          </table>

          <table>
            <thead>
              ${headersHtml}
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>
        </body>
      </html>
    `;

    const blob = new Blob([xlsTemplate], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    this.showToast(`Downloaded XLS (Excel): ${filename}`);
  }
}
