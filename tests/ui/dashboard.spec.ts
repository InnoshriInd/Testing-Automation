import type { Page, Response } from '@playwright/test';
import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { KPI_CARDS, type DeepdivePage } from '../pages/DeepdivePage';
import { addDays, apiRange, daysAgo, ddmmyyyy } from '../utils/dateUtils';
import { totalConsumption } from '../utils/apiClient';

const { lookbackDays, dataCenters } = envConfig.dashboard;

/** Background APIs the Deepdive dashboard calls when a date filter is applied. */
const DATE_BOUND_APIS = [
  'consumption/consumptiondata',
  'consumption/getCentralData',
  'dashboard/pue-dashboard-daily-lastweek',
  'consumption/getConsumptionEquipmentTypeWise',
  'AdvancedAlert/get-open-alerts-count-DCWise',
  'TaskModels/getDetailsforAMCandProblem',
];

const isApi = (r: Response, path: string) => r.url().startsWith(envConfig.apiURL) && r.url().includes(path);
const body = (r: Response) => r.request().postDataJSON() ?? {};

/**
 * Selects `selected` in the Filter panel, applies it and returns the API traffic
 * it triggered, plus the key responses (waiting for the slow ones).
 */
async function applyDateFilter(page: Page, deepdivePage: DeepdivePage, selected: Date) {
  const selectedDay = apiRange(selected);
  const dayBefore = apiRange(addDays(selected, -1));

  await deepdivePage.selectDate(selected);
  await expect(deepdivePage.dateInput).toHaveValue(ddmmyyyy(selected));

  const responses: Response[] = [];
  const record = (r: Response) => {
    if (r.url().startsWith(envConfig.apiURL)) responses.push(r);
  };
  page.on('response', record);

  const timeout = envConfig.timeouts.api;
  const waits = {
    dayBeforeConsumption: page.waitForResponse(
      (r) => isApi(r, 'consumption/consumptiondata') && body(r).fromDate === dayBefore.fromDate && body(r).isConsolidated === true,
      { timeout },
    ),
    weeklyPue: page.waitForResponse(
      (r) => isApi(r, 'dashboard/pue-dashboard-daily-lastweek') && body(r).toDate === selectedDay.toDate,
      { timeout },
    ),
    facilities: page.waitForResponse(
      (r) => isApi(r, 'consumption/getCentralData') && body(r).fromDate === selectedDay.fromDate,
      { timeout },
    ),
  };

  await deepdivePage.applyFilter();
  const [dayBeforeConsumption, weeklyPue, facilities] = await Promise.all([
    waits.dayBeforeConsumption,
    waits.weeklyPue,
    waits.facilities,
  ]);
  page.off('response', record);
  return { responses, dayBeforeConsumption, weeklyPue, facilities };
}

test.describe('Executive dashboard (Deepdive)', () => {
  test.beforeEach(async ({ deepdivePage }) => {
    await deepdivePage.open();
  });

  test('loads its KPI cards and widgets @smoke', async ({ deepdivePage }) => {
    for (const card of KPI_CARDS) {
      await expect(deepdivePage.kpiCard(card), `${card} card`).toBeVisible();
      await expect(deepdivePage.kpiValue(card), `${card} value`).toHaveText(/^\d+$/);
    }
    await expect(deepdivePage.energyConsumptionHeading).toBeVisible();
    await expect(deepdivePage.pueHeading).toBeVisible();
    await expect(deepdivePage.totalEquipment).toHaveAttribute('title', /TOTAL EQUIPMENT: \d+ Devices/);
  });

  test(`loads data for the date ${lookbackDays} days back selected in the Filter panel @smoke`, async ({
    page,
    deepdivePage,
  }) => {
    const selected = daysAgo(lookbackDays);
    const { responses, weeklyPue, facilities } = await applyDateFilter(page, deepdivePage, selected);

    // Every date-bound widget API was called and succeeded.
    for (const api of DATE_BOUND_APIS) {
      const calls = responses.filter((r) => isApi(r, api));
      expect(calls.length, `${api} should be called after applying the filter`).toBeGreaterThan(0);
      for (const call of calls) expect(call.status(), `${api} status`).toBe(200);
    }
    const failed = responses.filter((r) => r.status() >= 400).map((r) => `${r.status()} ${r.url()}`);
    expect(failed, 'no dashboard API call should fail').toEqual([]);

    // The widgets asked for the right windows: weekly widgets = the 7 days ending on the selected date.
    expect(body(weeklyPue)).toMatchObject({
      fromDate: apiRange(addDays(selected, -6)).fromDate,
      toDate: apiRange(selected).toDate,
    });

    // The facility summary has every data centre, with sane numbers.
    const facilityList: { designationId: string; consumption: number; equipmentCount: number }[] = await facilities.json();
    expect(facilityList.map((f) => f.designationId)).toEqual(expect.arrayContaining(dataCenters));
    for (const f of facilityList) {
      expect(f.consumption).toBeGreaterThanOrEqual(0);
      expect(f.equipmentCount).toBeGreaterThanOrEqual(0);
    }

    // The page rendered values and kept the selected date.
    for (const card of KPI_CARDS) {
      await expect(deepdivePage.kpiValue(card), `${card} value`).toHaveText(/^\d+$/);
    }
    await expect(deepdivePage.totalEquipment).toHaveAttribute('title', /TOTAL EQUIPMENT: \d+ Devices/);
    await deepdivePage.openFilterPanel();
    await expect(deepdivePage.dateInput).toHaveValue(ddmmyyyy(selected));
  });

  // KNOWN ISSUE (found while automating, 24 Nov 2026): after applying a past date, the
  // Energy Consumption card's YESTERDAY tile briefly shows the day-before-selected total
  // from /consumption/consumptiondata (e.g. 23420.50 kWh for 08/11) and then reverts to
  // the real yesterday's value (0.00 kWh), while the Date filter still shows the selected
  // date. Re-enable (remove .fixme) once the dashboard keeps the filtered values.
  test.fixme('YESTERDAY tile matches the consumption API for the selected date', async ({ page, deepdivePage }) => {
    const selected = daysAgo(lookbackDays);
    const { dayBeforeConsumption } = await applyDateFilter(page, deepdivePage, selected);

    const expectedKwh = totalConsumption(await dayBeforeConsumption.json());
    // Must match and STAY matched (not revert after the remaining widgets load).
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(5_000);
    expect(await deepdivePage.yesterdayKwh()).toBeCloseTo(expectedKwh, 1);
  });
});
