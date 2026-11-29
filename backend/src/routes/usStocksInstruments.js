import { query } from '../db/index.js';
import { createInternationalInstrumentRouter } from '../lib/internationalInstrumentRoutes.js';

async function isUsStocksMarketEnabled() {
  const rows = await query("SELECT `value` FROM app_settings WHERE `key` = 'us_stocks_enabled' LIMIT 1").catch(() => []);
  return rows[0]?.value === '1';
}

export default createInternationalInstrumentRouter({
  market: 'stocks',
  table: 'us_stocks_instruments',
  uploadSubdir: 'us-stocks',
  isEnabled: isUsStocksMarketEnabled,
  enabledFlagKey: 'usStocksEnabled',
});
