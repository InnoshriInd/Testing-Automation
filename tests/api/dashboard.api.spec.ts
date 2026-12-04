import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { expectOkJson, totalConsumption } from '../utils/apiClient';
import { daysAgo, isoDay, lastNDays } from '../utils/dateUtils';

const { lookbackDays, rootDesignation, dataCenters } = envConfig.dashboard;
/** "PRE:PRE.ARA" -> "ARA" (short code used by some endpoints). */
const shortCode = (designation: string) => designation.split('.').pop()!;

test.describe('Executive dashboard APIs', () => {
  test.describe(`date filter set ${lookbackDays} days back @smoke`, () => {
    const day = daysAgo(lookbackDays);

    test('consumptiondata returns the consolidated consumption for the day', async ({ api }) => {
      const data = await expectOkJson(await api.consumptionData(day));
      expect(data).toEqual(expect.objectContaining({ totalDataPoints: expect.any(Number) }));
      expect(Array.isArray(data.amchartDataPoints)).toBe(true);
      for (const point of data.amchartDataPoints) {
        expect(point.key).toEqual(expect.any(String));
        for (const [k, v] of Object.entries(point)) if (k !== 'key') expect(v as number).toBeGreaterThanOrEqual(0);
      }
      expect(totalConsumption(data)).toBeGreaterThanOrEqual(0);
    });

    test('getCentralData returns a summary for every data centre', async ({ api }) => {
      const facilities = await expectOkJson<any[]>(await api.centralData(day));
      expect(facilities.map((f) => f.designationId)).toEqual(expect.arrayContaining(dataCenters));
      for (const f of facilities) {
        expect(f).toEqual(
          expect.objectContaining({
            name: expect.any(String),
            consumption: expect.any(Number),
            equipmentCount: expect.any(Number),
            breakdownCount: expect.any(Number),
          }),
        );
        expect(f.consumption).toBeGreaterThanOrEqual(0);
        expect(f.equipmentCount).toBeGreaterThanOrEqual(0);
      }
    });

    test('weekly widgets (PUE, equipment-type consumption) return arrays', async ({ api }) => {
      expect(Array.isArray(await expectOkJson(await api.pueLastWeek(day)))).toBe(true);
      expect(Array.isArray(await expectOkJson(await api.consumptionEquipmentTypeWise(day)))).toBe(true);
    });

    test('alert and problem counters are non-negative', async ({ api }) => {
      const alerts = await expectOkJson(await api.openAlertsCount(day));
      expect(alerts).toEqual({ isSuccess: true, count: expect.any(Number) });
      expect(alerts.count).toBeGreaterThanOrEqual(0);

      const problems = await expectOkJson(await api.amcAndProblemDetails(day));
      expect(problems.isSuccess).toBe(true);
      expect(problems.data.map((d: { datacenter: string }) => d.datacenter)).toEqual(
        expect.arrayContaining(dataCenters.map(shortCode)),
      );
      for (const d of problems.data) {
        expect(d.problemCount).toBeGreaterThanOrEqual(0);
        expect(d.expiredMachines).toBeGreaterThanOrEqual(0);
      }
    });
  });

  test.describe(`daily data for each of the last ${lookbackDays} days`, () => {
    for (const day of lastNDays(lookbackDays)) {
      test(`${isoDay(day)}: consumption and facility summary load`, async ({ api }) => {
        const [consumption, central] = await Promise.all([api.consumptionData(day), api.centralData(day)]);

        const data = await expectOkJson(consumption);
        expect(Array.isArray(data.amchartDataPoints)).toBe(true);
        expect(totalConsumption(data)).toBeGreaterThanOrEqual(0);

        const facilities = await expectOkJson<any[]>(central);
        expect(facilities.map((f) => f.designationId)).toEqual(expect.arrayContaining(dataCenters));
      });
    }
  });

  test.describe('reference data @smoke', () => {
    test('configured data centres match the API', async ({ api }) => {
      const dcs = await expectOkJson<{ seriesDesignation: string }[]>(await api.dataCenterDesignations());
      expect(dcs.map((d) => d.seriesDesignation).sort()).toEqual([...dataCenters].sort());
    });

    test('open inventory alarms response is well-formed', async ({ api }) => {
      const alarms = await expectOkJson(await api.inventoryAlarms());
      expect(alarms).toEqual(
        expect.objectContaining({ total: expect.any(Number), page: 1, pageSize: expect.any(Number), result: expect.any(Array) }),
      );
      expect(alarms.result.length).toBeLessThanOrEqual(alarms.pageSize);
      expect(alarms.total).toBeGreaterThanOrEqual(alarms.result.length);
    });

    test('violation counts load for each data centre', async ({ api }) => {
      for (const dc of dataCenters) {
        const res = await expectOkJson(await api.violationCount(dc));
        expect(res).toEqual(expect.objectContaining({ isSuccess: true, data: expect.any(Array) }));
      }
    });

    test('energy benchmarks are configured for the site', async ({ api }) => {
      const site = await expectOkJson(await api.assetBenchmarks(rootDesignation));
      expect(site.designationId).toBe(rootDesignation);
      const durations = site.meters.assetBenchmarkDetails.map((b: { duration: string }) => b.duration);
      expect(durations).toEqual(expect.arrayContaining(['Daily', 'Weekly', 'Monthly']));
    });
  });
});
