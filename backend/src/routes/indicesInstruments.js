import { query } from '../db/index.js';
import { createInternationalInstrumentRouter } from '../lib/internationalInstrumentRoutes.js';

async function isIndicesMarketEnabled() {
  const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'indices_enabled' LIMIT 1").catch(() => []);
  return rows[0]?.value === '1';
}

export default createInternationalInstrumentRouter({
  market: 'indices',
  table: 'indices_instruments',
  uploadSubdir: 'indices',
  isEnabled: isIndicesMarketEnabled,
  enabledFlagKey: 'indicesEnabled',
});
