import { expect, type Locator, type Page } from '@playwright/test';
import { envConfig } from '../../config/env.config';

/**
 * Equipment list (`#/machine`) and Equipment details / 360° view (`#/machine/equipment-health`).
 *
 * IDs (YntraMUI):
 *  - #equipment-list-table                            machine/table/table.component.html
 *  - #equipment-name, #equipment-serial-no,
 *    #equipment-health-score, #maintenance-period-month,
 *    #maintenance-table, #equipment-tab-*             machine/equipment-health/equipment-health.component.html
 *  - #chartDiv, #availability, #Maintenance           (same file, existing chart containers)
 *  - #equipment-3d-viewer, #equipment-3d-metrics      machine/machine-3d-view/machine-3d-view.component.html
 *  - #equipment-documents-table                       machine/equipment-files/equipment-files.component.html
 *  - #equipment-monitoring-rules-table                machine/equipment-live-monitoring-rule/...component.html
 *  AI Alerts tab reuses AnomaliesPage (same app-advanced-alerts component, #anomalies-recent-alerts-list).
 *
 * The list search box and table rows live in the shared table component (no IDs there), so they are
 * found by tag inside the ID'd container: `input[type="text"]`, `tr[mat-row]`.
 */
/** Sub-tab label IDs (equipment-health.component.html), in display order. */
export const EQUIPMENT_TABS = [
  { label: 'Equipment Maintenance', id: 'equipment-tab-maintenance' },
  { label: '3D View', id: 'equipment-tab-3d-view' },
  { label: 'Documents', id: 'equipment-tab-documents' },
  { label: 'PM Impact', id: 'equipment-tab-pm-impact' },
  { label: 'AI Alerts', id: 'equipment-tab-ai-alerts' },
  { label: 'Monitoring Rules', id: 'equipment-tab-monitoring-rules' },
  { label: 'Violations', id: 'equipment-tab-violations' },
  { label: 'Movement', id: 'equipment-tab-movement' },
] as const;

export const MAINTENANCE_CHART_IDS = ['chartDiv', 'availability', 'Maintenance'] as const;
export type MaintenanceChartId = (typeof MAINTENANCE_CHART_IDS)[number];

export class EquipmentDetailsPage {
  readonly page: Page;

  // Equipment list
  readonly listTable: Locator;
  readonly listSearch: Locator;

  // Header card
  readonly name: Locator;
  readonly serialNo: Locator;
  readonly healthScore: Locator;

  // Equipment Maintenance tab
  readonly monthButton: Locator;
  readonly maintenanceTable: Locator;
  readonly maintenanceRows: Locator;

  // 3D View tab
  readonly viewer3d: Locator;
  readonly viewer3dCanvas: Locator;
  readonly metric3dCards: Locator;

  // Documents tab ("No data available" row has class mat-row but not the mat-row attribute)
  readonly documentsTable: Locator;
  readonly documentsRows: Locator;

  // Monitoring Rules tab
  readonly monitoringRulesTable: Locator;
  readonly monitoringRulesRows: Locator;

  constructor(page: Page) {
    this.page = page;

    this.listTable = page.locator('#equipment-list-table');
    this.listSearch = this.listTable.locator('input[type="text"]').first();

    this.name = page.locator('#equipment-name');
    this.serialNo = page.locator('#equipment-serial-no');
    this.healthScore = page.locator('#equipment-health-score');

    this.monthButton = page.locator('#maintenance-period-month');
    this.maintenanceTable = page.locator('#maintenance-table');
    this.maintenanceRows = this.maintenanceTable.locator('tr[mat-row]');

    this.viewer3d = page.locator('#equipment-3d-viewer');
    this.viewer3dCanvas = this.viewer3d.locator('canvas').first();
    this.metric3dCards = page.locator('#equipment-3d-metrics app-dc-metric-card');

    this.documentsTable = page.locator('#equipment-documents-table');
    this.documentsRows = this.documentsTable.locator('tr[mat-row]');

    this.monitoringRulesTable = page.locator('#equipment-monitoring-rules-table');
    this.monitoringRulesRows = this.monitoringRulesTable.locator('tr[mat-row]');
  }

  /** Equipment list -> search by name -> open the equipment (any non-action cell opens the 360° view). */
  async openFromList(equipmentName: string) {
    await this.page.goto('/#/machine');
    await expect(this.listSearch).toBeVisible({ timeout: envConfig.timeouts.appLoad });
    await this.listSearch.fill(equipmentName);
    await this.listSearch.press('Enter');

    const row = this.listTable.locator('tr[mat-row]').filter({ hasText: equipmentName }).first();
    await expect(row).toBeVisible({ timeout: envConfig.timeouts.api });
    await row.getByText(equipmentName, { exact: true }).click();
    await expect(this.page).toHaveURL(/#\/machine\/equipment-health/, { timeout: envConfig.timeouts.appLoad });
  }

  /**
   * Share (0..1) of the 3D canvas that is drawn, i.e. differs from the background colour.
   * The viewer's canvas exists even when no model is drawn, so its size alone proves nothing.
   * Marker labels and the Reset View button (HTML on top of the canvas) are hidden for the screenshot.
   */
  async viewer3dDrawnRatio(): Promise<number> {
    const png = await this.viewer3dCanvas.screenshot({
      style: `
        #equipment-3d-viewer * { visibility: hidden !important; }
        #equipment-3d-viewer canvas { visibility: visible !important; }
        #equipment-3d-viewer ~ * { visibility: hidden !important; }`,
    });
    return this.page.evaluate(async (base64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);

      // Background = most common colour (quantised to ignore tiny shading differences).
      const counts = new Map<number, number>();
      for (let i = 0; i < data.length; i += 4) {
        const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const background = Math.max(...counts.values());
      return 1 - background / (data.length / 4);
    }, png.toString('base64'));
  }

  tab(id: (typeof EQUIPMENT_TABS)[number]['id']): Locator {
    return this.page.locator(`#${id}`);
  }

  chart(id: MaintenanceChartId): Locator {
    return this.page.locator(`#${id}`);
  }

  chartCanvas(id: MaintenanceChartId): Locator {
    return this.chart(id).locator('canvas').first();
  }
}
