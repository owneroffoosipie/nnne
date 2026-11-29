#!/usr/bin/env node
/**
 * Standalone FD Payout Cron — runs independently of the main backend.
 * Does NOT depend on Express, Kite, or Socket.IO. If the backend drops
 * (e.g. Kite token expiry), this service keeps running.
 *
 * Run: node scripts/fd-payout-cron.js
 * Or:  npm run fd-payout-cron
 * PM2: pm2 start backend/scripts/fd-payout-cron.js --name fd-payout-cron
 */
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DAYS_PER_PERIOD = { daily: 1, weekly: 7, monthly: 30, yearly: 365 };

let pool = null;
function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.MYSQL_HOST || 'localhost',
      port: Number(process.env.MYSQL_PORT) || 3306,
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'options_trading',
      waitForConnections: true,
      connectionLimit: 5,
    });
  }
  return pool;
}

async function runFdPayoutCron() {
  try {
    const [rows] = await getPool().execute(
      `SELECT i.id, i.user_id, i.amount, i.next_payout_at,
              p.name AS planName, p.return_percentage AS returnPercentage, p.return_frequency AS returnFrequency
       FROM user_fd_investments i
       JOIN fd_plans p ON p.id = i.fd_plan_id
       WHERE i.status = 'active'
         AND i.next_payout_at IS NOT NULL
         AND i.next_payout_at <= NOW()
       ORDER BY i.next_payout_at ASC`
    );

    if (!rows || rows.length === 0) return;

    for (const r of rows) {
      const invId = r.id;
      const userId = r.user_id;
      const amount = Number(r.amount);
      const returnPct = Number(r.returnPercentage) || 0;
      const freq = (r.returnFrequency || 'monthly').toLowerCase();
      const daysPerPeriod = DAYS_PER_PERIOD[freq] || 30;
      const profitAmount = Math.round(amount * (returnPct / 100) * 100) / 100;

      if (profitAmount <= 0) continue;

      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        await conn.execute(
          'UPDATE users SET main_wallet_balance = main_wallet_balance + ? WHERE id = ?',
          [profitAmount, userId]
        );
        await conn.execute(
          `UPDATE user_fd_investments
           SET next_payout_at = DATE_ADD(next_payout_at, INTERVAL ? DAY)
           WHERE id = ? AND user_id = ?`,
          [daysPerPeriod, invId, userId]
        );
        await conn.execute(
          `INSERT INTO transaction_log (user_id, type, title, description, amount, ref_type, ref_id)
           VALUES (?, 'fd_profit', 'Algo Yield', ?, ?, 'user_fd_investment', ?)`,
          [userId, `Algo ${r.planName} - yield ₹${profitAmount.toFixed(2)} credited`, profitAmount, invId]
        );
        await conn.commit();
        console.log(`[fd-payout-cron] Credited ₹${profitAmount.toFixed(2)} FD profit to user ${userId}, inv ${invId}`);
      } catch (err) {
        await conn.rollback();
        console.error(`[fd-payout-cron] Failed for inv ${invId}:`, err.message);
      } finally {
        conn.release();
      }
    }
  } catch (err) {
    console.error('[fd-payout-cron]', err);
  }
}

console.log('[fd-payout-cron] Starting standalone FD payout cron (runs every minute, independent of backend)');
runFdPayoutCron();
setInterval(runFdPayoutCron, 60 * 1000);
