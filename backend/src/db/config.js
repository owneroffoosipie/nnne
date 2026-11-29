/** Single MySQL connection config — reads MYSQL_* from root .env (via --env-file). */

export const MYSQL_DEFAULT_PORT = 3307;

export function getMysqlConfig(overrides = {}) {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT) || MYSQL_DEFAULT_PORT,
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'auratrade1',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ...overrides,
  };
}

export function formatMysqlTarget(cfg = getMysqlConfig()) {
  return `${cfg.host}:${cfg.port}/${cfg.database}`;
}
