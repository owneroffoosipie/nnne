import { query } from '../db/index.js';
import { createInternationalInstrumentRouter } from '../lib/internationalInstrumentRoutes.js';

async function isForexMarketEnabled() {
  const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'forex_enabled' LIMIT 1").catch(() => []);
  return rows[0]?.value === '1';
}

export default createInternationalInstrumentRouter({
  market: 'forex',
  table: 'forex_instruments',
  uploadSubdir: 'forex',
  isEnabled: isForexMarketEnabled,
  enabledFlagKey: 'forexEnabled',
});
