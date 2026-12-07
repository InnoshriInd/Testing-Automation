import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, expect } from '../fixtures/fixtures';
import { envConfig } from '../../config/env.config';
import { ApiClient, expectOkJson } from '../utils/apiClient';
import { unquote } from '../utils/authUtils';
import { HOME_REQUESTED_KPIS } from '../utils/homePayloads';
import { apiRange, daysAgo } from '../utils/dateUtils';

interface StoredConsumptionResponse {
  totalDataPoints: number | null;
  overallPUE: number;
  amchartDataPoints: Record<string, unknown>[];
}

interface StoredConsumptionMetrics {
  dataPointsCount: number;
  energyTotal: number;
  overallPUE: number;
  co2Tons: number;
}

interface ConsumptionBaseline {
  fromDate: string;
  toDate: string;
  objectProperties?: Record<string, unknown>[];
  viewName?: string;
  recorded: boolean;
  expectedResponse: StoredConsumptionResponse | null;
  expectedMetrics: StoredConsumptionMetrics | null;
}

const BASELINE_PATH = path.resolve(__dirname, '../data/home-consumption-baseline.json');

function loadBaseline(): ConsumptionBaseline {
  const raw = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')) as ConsumptionBaseline;
  return {
    ...raw,
    fromDate: process.env.HOME_API_FROM_DATE ?? raw.fromDate,
    toDate: process.env.HOME_API_TO_DATE ?? raw.toDate,
  };
}

function saveBaseline(baseline: ConsumptionBaseline) {
  fs.mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
}

function getKpi(body: Record<string, unknown>, key: string): unknown {
  const target = key.toLowerCase();
  for (const [k, v] of Object.entries(body)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function sumHomeEnergy(body: { amchartDataPoints?: Record<string, unknown>[] }): number {
  let total = 0;
  for (const point of body.amchartDataPoints ?? []) {
    for (const [k, v] of Object.entries(point)) {
      if (k.endsWith('V')) total += Number(v) || 0;
    }
  }
  return Number(total.toFixed(4));
}

function normalizeDataPoints(points: Record<string, unknown>[] = []): Record<string, unknown>[] {
  return [...points]
    .map((point) => {
      const normalized: Record<string, unknown> = {};
      for (const k of Object.keys(point).sort()) {
        const val = point[k];
        normalized[k] = typeof val === 'number' ? Number(val.toFixed(4)) : val;
      }
      return normalized;
    })
    .sort((a, b) => String(a.key ?? '').localeCompare(String(b.key ?? '')));
}

function extractSnapshot(body: any): {
  response: StoredConsumptionResponse;
  metrics: StoredConsumptionMetrics;
} {
  const points = Array.isArray(body?.amchartDataPoints) ? body.amchartDataPoints : [];
  const energyTotal = sumHomeEnergy(body);
  const overallPUE = Number((Number(body?.overallPUE ?? body?.OverallPUE ?? 0)).toFixed(4));
  const co2Tons = Number(((energyTotal * 0.82) / 1000).toFixed(4));
  const totalDataPoints =
    typeof body?.totalDataPoints === 'number' ? body.totalDataPoints : points.length;

  return {
    response: {
      totalDataPoints,
      overallPUE,
      amchartDataPoints: normalizeDataPoints(points),
    },
    metrics: {
      dataPointsCount: points.length,
      energyTotal,
      overallPUE,
      co2Tons,
    },
  };
}

function validatePoints(body: any) {
  expect(Array.isArray(body.amchartDataPoints)).toBe(true);
  for (const point of body.amchartDataPoints) {
    expect(typeof point.key).toBe('string');
    for (const [k, v] of Object.entries(point)) {
      if (k.endsWith('V')) {
        expect(Number.isFinite(Number(v))).toBe(true);
        expect(Number(v)).toBeGreaterThanOrEqual(0);
      }
    }
  }
}

/**
 * Used once on the first unrecorded run: matches the logged-in user's Home view
 * (`topNodeDesignation` / `SelectedAccessView`) and finds a date with energy data (> 0).
 */
async function resolveInitialBaseline(
  api: ApiClient,
  baseline: ConsumptionBaseline,
  sessionStorage: Record<string, string>,
) {
  const topNode = unquote(sessionStorage.topNodeDesignation);
  const selectedView = unquote(sessionStorage.SelectedAccessView);
  const rootDesignation = envConfig.dashboard.rootDesignation;

  const variants: { objectProperties: Record<string, unknown>[]; viewName?: string }[] = [];
  if (topNode && selectedView) {
    variants.push({
      objectProperties: [
        {
          name: topNode,
          descriptor: selectedView,
          level: 0,
          objectId: topNode,
          designationId: topNode,
        },
      ],
      viewName: selectedView,
    });
  }
  if (rootDesignation) {
    variants.push({
      objectProperties: [
        {
          name: rootDesignation,
          descriptor: rootDesignation.split(':')[0],
          level: 0,
          objectId: rootDesignation,
          designationId: rootDesignation,
        },
      ],
    });
  }
  variants.push({ objectProperties: [] });

  const manualDateOverride = Boolean(process.env.HOME_API_FROM_DATE || process.env.HOME_API_TO_DATE);
  const candidateWindows = manualDateOverride
    ? [{ fromDate: baseline.fromDate, toDate: baseline.toDate }]
    : [
        { fromDate: baseline.fromDate, toDate: baseline.toDate },
        apiRange(new Date()),
        ...Array.from({ length: 45 }, (_, i) => apiRange(daysAgo(i + 1))),
      ];

  let fallback: {
    fromDate: string;
    toDate: string;
    objectProperties: Record<string, unknown>[];
    viewName: string;
    snapshot: ReturnType<typeof extractSnapshot>;
  } | null = null;

  for (const variant of variants) {
    for (const window of candidateWindows) {
      const body = await expectOkJson(
        await api.homeConsumptionData(window.fromDate, window.toDate, {
          objectProperties: variant.objectProperties,
          viewName: variant.viewName,
        }),
      );
      validatePoints(body);
      const snapshot = extractSnapshot(body);
      if (!fallback) {
        fallback = {
          ...window,
          objectProperties: variant.objectProperties,
          viewName: variant.viewName ?? '',
          snapshot,
        };
      }
      if (snapshot.metrics.energyTotal > 0) {
        return {
          ...window,
          objectProperties: variant.objectProperties,
          viewName: variant.viewName ?? '',
          snapshot,
        };
      }
    }
  }

  return fallback!;
}

test.describe('Home Page APIs @smoke', () => {
  test('Home Consumption API - matches stored baseline response', async ({ api, session }) => {
    const baseline = loadBaseline();
    const forceUpdate = process.env.UPDATE_BASELINE === 'true';

    if (!baseline.recorded || !baseline.expectedResponse || !baseline.expectedMetrics || forceUpdate) {
      const picked = await resolveInitialBaseline(api, baseline, session.sessionStorage);
      expect(picked.snapshot.metrics.energyTotal).toBeGreaterThanOrEqual(0);
      expect(picked.snapshot.metrics.overallPUE).toBeGreaterThanOrEqual(0);
      expect(picked.snapshot.metrics.co2Tons).toBeGreaterThanOrEqual(0);

      saveBaseline({
        fromDate: picked.fromDate,
        toDate: picked.toDate,
        objectProperties: picked.objectProperties,
        viewName: picked.viewName,
        recorded: true,
        expectedResponse: picked.snapshot.response,
        expectedMetrics: picked.snapshot.metrics,
      });

      console.log(
        `[Consumption API] Stored baseline (${picked.fromDate.slice(0, 10)}): ` +
          `energyTotal=${picked.snapshot.metrics.energyTotal}, ` +
          `overallPUE=${picked.snapshot.metrics.overallPUE}, ` +
          `co2Tons=${picked.snapshot.metrics.co2Tons}`,
      );
      return;
    }

    const body = await expectOkJson(
      await api.homeConsumptionData(baseline.fromDate, baseline.toDate, {
        objectProperties: baseline.objectProperties ?? [],
        viewName: baseline.viewName || undefined,
      }),
    );
    validatePoints(body);

    const actual = extractSnapshot(body);
    expect(actual.response.totalDataPoints, 'totalDataPoints did not match baseline').toBe(
      baseline.expectedResponse.totalDataPoints,
    );
    expect(actual.response.overallPUE, 'overallPUE did not match baseline').toBeCloseTo(
      baseline.expectedResponse.overallPUE,
      4,
    );
    expect(actual.response.amchartDataPoints, 'Consumption response did not match baseline').toEqual(
      baseline.expectedResponse.amchartDataPoints,
    );
    expect(actual.metrics.energyTotal, 'energyTotal did not match baseline').toBeCloseTo(
      baseline.expectedMetrics.energyTotal,
      4,
    );
    expect(actual.metrics.co2Tons, 'co2Tons did not match baseline').toBeCloseTo(
      baseline.expectedMetrics.co2Tons,
      4,
    );

    console.log(
      `[Consumption API] Matched baseline (${baseline.fromDate.slice(0, 10)}): ` +
        `energyTotal=${actual.metrics.energyTotal}, overallPUE=${actual.metrics.overallPUE}, co2Tons=${actual.metrics.co2Tons}`,
    );
  });

  test('Home Combined KPIs API - returns valid KPI counts', async ({ api }) => {
    const { fromDate, toDate } = apiRange(new Date());
    const res = await expectOkJson<Record<string, unknown>>(await api.combinedKpis(fromDate, toDate));

    for (const key of HOME_REQUESTED_KPIS) {
      const val = getKpi(res, key);
      expect(val, `Missing KPI '${key}'`).not.toBeUndefined();
      expect(typeof val, `KPI '${key}' must be a number`).toBe('number');
      expect(Number.isFinite(val as number), `KPI '${key}' must be a valid number`).toBe(true);
      if (key !== 'changePercentage') {
        expect(val as number, `KPI '${key}' must be >= 0`).toBeGreaterThanOrEqual(0);
      }
    }

    const working = getKpi(res, 'workingEquipmentsCount') as number;
    const totalMachines = getKpi(res, 'totalMachineCount') as number;
    expect(working, 'Working equipments cannot exceed total equipments').toBeLessThanOrEqual(totalMachines);

    const openTickets = getKpi(res, 'totalOpenTickets') as number;
    const totalTickets = getKpi(res, 'totalTickets') as number;
    expect(openTickets, 'Open tickets cannot exceed total tickets').toBeLessThanOrEqual(totalTickets);

    console.log(
      `[Combined KPIs API] Working=${working}/${totalMachines}, Workorders=${getKpi(res, 'inprogressCount')}, ` +
        `Escalations=${getKpi(res, 'openEscalationsCount')}, OpenTickets=${openTickets}/${totalTickets}, ` +
        `Incidents=${getKpi(res, 'openIncidentsCount')}, Changes=${getKpi(res, 'openChangeRequestsCount')}, ` +
        `ActiveTenants=${getKpi(res, 'activeTenants')}`,
    );
  });
});
