/**
 * Run order for the shared-session UI suites (the `ui` project in playwright.config.ts).
 *
 * The suites run top to bottom in this order. A failure in one does NOT skip the next.
 * The `ui` project's testMatch points ONLY at this file, so the specs below are not also
 * picked up on their own (that would run every test twice).
 *
 * Adding a new UI spec? Import it here, or it will not run.
 * (login.spec.ts is intentionally NOT here: it runs in the `login` project.)
 */
import './home.spec';
import './real-time-monitoring.spec';
import './anomalies.spec';
import './analysis.spec';
import './what-if.spec';
import './equipment-dashboard.spec';
import './hvac-commands.spec';
import './equipment-details.spec';
//import './dashboard.spec';

