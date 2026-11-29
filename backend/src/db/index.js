import mysql from 'mysql2/promise';
import { formatMysqlTarget, getMysqlConfig } from './config.js';

let _pool = null;

function getPool() {
  if (!_pool) {
    const cfg = getMysqlConfig();
    _pool = mysql.createPool(cfg);
    console.log('[db] connected →', formatMysqlTarget(cfg));
  }
  return _pool;
}

export async function query(sql, params) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

export async function getConnection() {
  return getPool().getConnection();
}

export { getPool as pool, getMysqlConfig, formatMysqlTarget };
