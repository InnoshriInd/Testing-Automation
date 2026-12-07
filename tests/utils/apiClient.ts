import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import { newApiContext } from './authUtils';
import * as payloads from './dashboardPayloads';
import * as homePayloads from './homePayloads';

/**
 * Thin typed wrapper around the app's REST API. Holds an authenticated
 * APIRequestContext and exposes one method per endpoint under test.
 */
export class ApiClient {
  private constructor(readonly request: APIRequestContext) {}

  static async create(token?: string) {
    return new ApiClient(await newApiContext(token));
  }

  async dispose() {
    await this.request.dispose();
  }

  // --- user / session ----------------------------------------------------
  me = () => this.request.get('users/me');
  licenseStatus = () => this.request.get('License/Status');

  // --- Deepdive dashboard ------------------------------------------------
  consumptionData = (day: Date) => this.request.post('consumption/consumptiondata', { data: payloads.consumptionData(day) });
  centralData = (day: Date) => this.request.post('consumption/getCentralData', { data: payloads.centralData(day) });
  pueLastWeek = (day: Date) => this.request.post('dashboard/pue-dashboard-daily-lastweek', { data: payloads.pueLastWeek(day) });
  consumptionEquipmentTypeWise = (day: Date) =>
    this.request.post('consumption/getConsumptionEquipmentTypeWise', { data: payloads.consumptionEquipmentTypeWise(day) });
  openAlertsCount = (day: Date) =>
    this.request.post('AdvancedAlert/get-open-alerts-count-DCWise', { data: payloads.openAlertsCount(day) });
  amcAndProblemDetails = (day: Date) =>
    this.request.post('TaskModels/getDetailsforAMCandProblem', { data: payloads.amcAndProblemDetails(day) });
  inventoryAlarms = () => this.request.post('InventoryStock/filterAlarms', { data: payloads.inventoryAlarms() });
  violationCount = (designation: string) =>
    this.request.get('Violation/get-violation-count-DCWise', { params: { designation } });
  assetBenchmarks = (designation: string) =>
    this.request.get(`LeaseTable/GetAssetWithBenchmarks/${encodeURIComponent(designation)}`);
  dataCenterDesignations = () => this.request.get('machines/distinct-datacenter-designations');

  // --- Home page (`/dashboard`) ------------------------------------------
  homeConsumptionData = (
    fromDate: string,
    toDate: string,
    options?: homePayloads.HomeConsumptionOptions,
  ) =>
    this.request.post('consumption/consumptiondata', {
      data: homePayloads.homeConsumptionData(fromDate, toDate, options),
    });
  combinedKpis = (
    fromDate: string,
    toDate: string,
    requestedKpis: readonly string[] = homePayloads.HOME_REQUESTED_KPIS,
    isFiltered = true,
  ) =>
    this.request.post('Dashboard/combinedKpis', {
      data: homePayloads.homeCombinedKpis(fromDate, toDate, requestedKpis, isFiltered),
    });
  menuItemsMe = () => this.request.get('MenuItem/me');
}

/** Asserts a 2xx response and returns its parsed JSON body. */
export async function expectOkJson<T = any>(response: APIResponse): Promise<T> {
  expect(response.status(), `${response.url()} -> ${response.status()}`).toBeLessThan(300);
  expect(response.status()).toBeGreaterThanOrEqual(200);
  return (await response.json()) as T;
}

/**
 * Sums every numeric value in consumptiondata's amchartDataPoints
 * ([{ key: 'PRE:PRE.ARA_Forecast', '1V': 3920.89 }, ...]).
 * This is the figure the dashboard shows on the Energy Consumption card.
 */
export function totalConsumption(body: { amchartDataPoints?: Record<string, unknown>[] }): number {
  return (body.amchartDataPoints ?? []).reduce((sum, point) => {
    for (const [k, v] of Object.entries(point)) if (k !== 'key' && typeof v === 'number') sum += v;
    return sum;
  }, 0);
}
