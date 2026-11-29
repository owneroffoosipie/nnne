import { query } from '../db/index.js';
import { createInternationalInstrumentRouter } from '../lib/internationalInstrumentRoutes.js';

async function isComexMarketEnabled() {
  const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'comex_enabled' LIMIT 1").catch(() => []);
  return rows[0]?.value === '1';
}

export default createInternationalInstrumentRouter({
  market: 'comex',
  table: 'comex_instruments',
  uploadSubdir: 'comex',
  isEnabled: isComexMarketEnabled,
  enabledFlagKey: 'comexEnabled',
});
