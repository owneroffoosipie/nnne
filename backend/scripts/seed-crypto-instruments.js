import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const COINS = [
  { name: 'Bitcoin', symbol: 'BTCUSDT', sortOrder: 0 },
  { name: 'Ethereum', symbol: 'ETHUSDT', sortOrder: 1 },
  { name: 'Solana', symbol: 'SOLUSDT', sortOrder: 2 },
  { name: 'XRP', symbol: 'XRPUSDT', sortOrder: 3 },
  { name: 'BNB', symbol: 'BNBUSDT', sortOrder: 4 },
  { name: 'Dogecoin', symbol: 'DOGEUSDT', sortOrder: 5 },
  { name: 'Cardano', symbol: 'ADAUSDT', sortOrder: 6 },
  { name: 'Sui', symbol: 'SUIUSDT', sortOrder: 7 },
  { name: 'Chainlink', symbol: 'LINKUSDT', sortOrder: 8 },
  { name: 'Avalanche', symbol: 'AVAXUSDT', sortOrder: 9 },
];

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT) || 3306,
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'noption',
});

try {
  await pool.query(
    "INSERT INTO app_settings (`key`, `value`) VALUES ('binance_enabled', '1') ON DUPLICATE KEY UPDATE `value` = '1'"
  );

  for (const coin of COINS) {
    const tv = `BINANCE:${coin.symbol}`;
    await pool.query(
      `INSERT INTO crypto_instruments
        (name, symbol, tradingview_symbol, sort_order, is_active, price_precision, qty_precision)
       VALUES (?, ?, ?, ?, 1, 8, 8)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         tradingview_symbol = VALUES(tradingview_symbol),
         sort_order = VALUES(sort_order),
         is_active = 1`,
      [coin.name, coin.symbol, tv, coin.sortOrder]
    );
    console.log(`✓ ${coin.symbol} — ${coin.name}`);
  }

  const [rows] = await pool.query(
    'SELECT symbol, name, sort_order, is_active FROM crypto_instruments ORDER BY sort_order ASC'
  );
  console.log('\nAll crypto instruments:', rows.length);
  rows.forEach((r) => console.log(`  ${r.sort_order}. ${r.symbol} (${r.name})`));
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exit(1);
} finally {
  await pool.end();
}
