/**
 * Request-body builders for the Home page (`/dashboard`) REST APIs, mirroring
 * what `YntraMUI`'s `DashboardComponent` sends so API tests run without UI.
 */

/**
 * KPI keys requested by Home page metric cards via `POST Dashboard/combinedKpis`.
 * The backend resolves RequestedKpis case-insensitively and returns current live counts
 * regardless of `fromDate`/`toDate`.
 */
export const HOME_REQUESTED_KPIS = [
  'workingEquipmentsCount',
  'totalMachineCount',
  'inprogressCount',
  'changePercentage',
  'openEscalationsCount',
  'totalOpenTickets',
  'totalTickets',
  'openIncidentsCount',
  'openChangeRequestsCount',
  'activeTenants',
] as const;

export interface HomeConsumptionOptions {
  objectProperties?: Record<string, unknown>[];
  viewName?: string;
  restrictToView?: boolean;
}

/**
 * Payload sent by `DashboardComponent.fetchEnergyConsumed()` to `POST consumption/consumptiondata`.
 * This endpoint strictly aggregates historical readings within `fromDate`..`toDate`.
 */
export function homeConsumptionData(
  fromDate: string,
  toDate: string,
  options: HomeConsumptionOptions = {},
) {
  return {
    fromDate,
    toDate,
    reportDurationType: 'daily',
    isEnergyDashboard: true,
    isHvac: false,
    filterDateTypes: 'Planned End Date',
    objectProperties: options.objectProperties ?? [],
    levelDetails: { levelId: 0 },
    isConsolidated: false,
    isForecast: false,
    seriesUnit: ['kwh', 'wh'],
    isAreaChart: false,
    IsHVACSetpoint: false,
    isESGReport: false,
    ...(options.viewName
      ? { ViewName: options.viewName, restrictToView: options.restrictToView ?? true }
      : { restrictToView: false }),
  };
}

/**
 * Payload sent by `DashboardComponent.fetchCombinedKpis()` to `POST Dashboard/combinedKpis`.
 */
export function homeCombinedKpis(
  fromDate: string,
  toDate: string,
  requestedKpis: readonly string[] = HOME_REQUESTED_KPIS,
  isFiltered = true,
) {
  return {
    fromDate,
    toDate,
    RequestedKpis: [...requestedKpis],
    isFiltered,
  };
}
