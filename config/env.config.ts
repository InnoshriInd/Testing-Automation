/**
 * Central test configuration. Every value can be overridden with an environment
 * variable so the same suite runs locally and in CI (secrets / repo variables).
 */
import path from 'path';

const env = process.env;

export const envConfig = {
  /** Angular front-end. */
  baseURL: env.BASE_URL ?? 'https://localhost:4200',
  /** .NET API used by the front-end. */
  apiURL: env.API_URL ?? 'https://localhost:44369/api',

  /** Dev environment test account. The third-party OTP accepts a fixed code in dev. */
  user: {
    username: env.TEST_USERNAME ?? 'NileshDatar',
    password: env.TEST_PASSWORD ?? 'Admin@12345',
    otp: env.TEST_OTP ?? '12345',
    displayFirstName: env.TEST_USER_FIRST_NAME ?? 'Nilesh',
  },

  /** Deepdive (executive) dashboard defaults. */
  dashboard: {
    /** How many days back the date filter is set / the API suite sweeps. */
    lookbackDays: Number(env.DASHBOARD_LOOKBACK_DAYS ?? 15),
    /** Root node of the asset hierarchy and the data centres under it. */
    rootDesignation: env.ROOT_DESIGNATION ?? 'PRE:PRE',
    dataCenters: (env.DATA_CENTERS ?? 'PRE:PRE.ARA,PRE:PRE.PNGA').split(','),
  },

  /** Advanced Analytics -> Anomalies (Efficiency + Condition-Based Alerts). FDD Activities uses no dates. */
  anomalies: {
    fromDate: '2026-10-01',  //YYYY-MM-DD
    toDate: '2026-11-30',    //YYYY-MM-DD
  },

  /** Equipments Dashboard (#/new-equipment-dashboard). */
  equipmentDashboard: {
    fromDate: '2026-10-01',  //YYYY-MM-DD
    toDate: '2026-12-07',    //YYYY-MM-DD
  },

  /** Equipment Details / 360° view (#/machine/equipment-health). */
  equipmentDetails: {
    equipmentName: 'Chiller-MDC1001',
    aiAlertsFromDate: '2026-01-01',  //YYYY-MM-DD
    aiAlertsToDate: '2026-12-08',    //YYYY-MM-DD
  },

  /** Real-Time Monitoring -> Historical Data (Monthly); dates are the app's default (last 7 days). */
  realTimeMonitoring: {
    nodeName: 'Chiller-MDC1003',
  },

  /** Advanced Analytics -> Analysis tab (Trend Analysis / Consumption). Change these to test other data. */
  advancedAnalytics: {
    fromDate: '2026-12-01',  //YYYY-MM-DD
    toDate: '2026-12-07',   //YYYY-MM-DD
    nodeName: 'Chiller-MDC1003',
    puePredictNodeName: 'Mumbai DC 1',
    vibrationView: 'ModbusView',
    vibrationNodeName: '868221079947910',
    whatIfNodeName: 'Chiller-MDC1003',
    resultTimeout: 15_000,  //in milliseconds, 
  },

  timeouts: {
    /** Cold load of the un-optimised dev bundle in a fresh browser context. */
    appLoad: Number(env.APP_LOAD_TIMEOUT ?? 30_000),
    /** Max wait for API calls and data to show on screen. */
    api: Number(env.API_TIMEOUT ?? 15_000),
  },

  /** Where the setup project stores the shared, logged-in session. */
  authDir: path.join(__dirname, '..', 'playwright', '.auth'),
};

export const authFiles = {
  /** Cookies + localStorage (Playwright storageState). */
  storageState: path.join(envConfig.authDir, 'storage-state.json'),
  /** sessionStorage (holds access_token etc.) + token/uuid for API tests. */
  session: path.join(envConfig.authDir, 'session.json'),
};
