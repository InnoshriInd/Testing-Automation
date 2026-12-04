/**
 * Request-body builders for the Deepdive (executive) dashboard APIs, mirroring
 * what the front-end sends (captured from the browser's network traffic).
 */
import { envConfig } from '../../config/env.config';
import { apiRange, addDays } from './dateUtils';

const { rootDesignation, dataCenters } = envConfig.dashboard;

const dataCenterNodes = (level: number) =>
  dataCenters.map((designationId) => ({
    expandable: true,
    name: rootDesignation,
    descriptor: rootDesignation,
    level,
    objectId: rootDesignation,
    designationId,
    isMS: false,
  }));

const rootNode = {
  expandable: true,
  name: rootDesignation,
  descriptor: rootDesignation,
  level: 1,
  objectId: rootDesignation,
  designationId: rootDesignation,
  isMS: false,
};

/** Common "trend" body shared by the consumption / PUE / alert widgets. */
function trendBody(from: Date, to: Date, overrides: Record<string, unknown>) {
  return {
    ...apiRange(from, to),
    aggrFunction: 'sum',
    reportDurationType: 'Daily',
    selectedModel: '',
    consumptionType: false,
    isConsolidated: false,
    seriesNames: ['IAQ', 'HVAC'],
    isConversionRequiredValueToK: false,
    addseries: false,
    isEquipmentWise: false,
    EUIDashboard: false,
    isMachineTypeFilter: false,
    isLevelWiseGroup: false,
    isBuildingDashboard: false,
    objectProperties: [rootNode],
    levelDetails: {},
    GroupId: [],
    isAlarm: false,
    isWhatifAnalysisFilter: false,
    whatIfAnalysis: {},
    seriesUnit: ['kwh'],
    isTotal: false,
    seriesDesignations: dataCenters,
    isForecast: true,
    isDCViewDashboard: true,
    totalConsumptionPerDay: false,
    isEnergyDashboard: false,
    isFloorWise: false,
    SelectedTrend: '',
    overwrite: false,
    ...overrides,
  };
}

/** POST consumption/consumptiondata - consolidated consumption of one day (Energy Consumption card). */
export const consumptionData = (day: Date) =>
  trendBody(day, day, {
    isConsolidated: true,
    seriesNames: [],
    isLevelWiseGroup: true,
    objectProperties: dataCenterNodes(1),
    levelDetails: { levelId: 0 },
    seriesUnit: ['kwh', 'wh'],
    isDCViewDashboard: false,
  });

/** POST consumption/getCentralData - per-facility summary for the selected day (D..D+1). */
export const centralData = (day: Date) => ({
  selectedModel: 'Consumption',
  isHvac: false,
  selectedTrend: '',
  ...apiRange(day, addDays(day, 1)),
  TrendSeriesPropertyIds: [],
  TrendSeriesList: [],
  filterDateTypes: 'Planned End Date',
  objectProperties: dataCenterNodes(0),
  levelDetails: { levelId: 4 },
  descriptor: '',
  designation: '',
  location: '',
  name: '',
  objectId: '',
  systemId: 0,
  viewId: 0,
  intervals: 0,
  aggregateUnit: '',
  isROIDashboard: false,
  isRaw: false,
  overwrite: false,
  isConsolidated: false,
  isForecast: false,
  isEnergyDashboard: false,
  isLevelWiseGroup: false,
  IsYesterdayComparision: false,
  IsPreviousWeekComparision: false,
  IsPreviousMonthComparision: false,
  isAreaChart: false,
  IsHVACSetpoint: false,
  isESGReport: false,
});

/** The weekly widgets query the 7 days ending on the selected date. */
const weekEnding = (day: Date) => [addDays(day, -6), day] as const;

/** POST dashboard/pue-dashboard-daily-lastweek - PUE chart. */
export const pueLastWeek = (day: Date) =>
  trendBody(...weekEnding(day), { reportDurationType: 'FreeFloating', seriesNames: [], seriesUnit: undefined, isTotal: undefined });

/** POST consumption/getConsumptionEquipmentTypeWise - consumption by equipment type. */
export const consumptionEquipmentTypeWise = (day: Date) =>
  trendBody(...weekEnding(day), { objectProperties: dataCenterNodes(1) });

/** POST AdvancedAlert/get-open-alerts-count-DCWise - "AI Critical Alerts" card. */
export const openAlertsCount = (day: Date) => trendBody(...weekEnding(day), {});

/** POST TaskModels/getDetailsforAMCandProblem - "Problems Reported" card. */
export const amcAndProblemDetails = (day: Date) => trendBody(...weekEnding(day), {});

/** POST InventoryStock/filterAlarms - "Inventory Alarms" card (not date-bound). */
export const inventoryAlarms = () => ({
  objectProperties: dataCenterNodes(0),
  levelDetails: { levelId: 4 },
  alarmState: 'Open',
});
