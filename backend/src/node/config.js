import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const backendRoot = fileURLToPath(new URL('../../', import.meta.url));
function integer(value, fallback, min = 1, max = 65535) {
  const number = value == null || value === '' ? fallback : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error('Invalid numeric server configuration');
  return number;
}
export function loadConfig(source = process.env, overrides = {}) {
  const env = source.NODE_ENV || 'development';
  const databaseUrl = source.CLINIC_DATABASE_URL || source.DATABASE_URL || '';
  const dialect = source.CLINIC_DB_CLIENT || (databaseUrl ? 'mysql' : 'sqlite');
  if (!['mysql', 'sqlite'].includes(dialect)) throw new Error('CLINIC_DB_CLIENT must be mysql or sqlite');
  if (env === 'production' && dialect !== 'mysql') throw new Error('Production requires MySQL');
  const origins = (source.CLINIC_CORS_ORIGINS || (env === 'production' ? '' : 'http://localhost:8081')).split(',').map(value => value.trim()).filter(Boolean);
  if (!origins.length || origins.some(value => { try { const url = new URL(value); return !['http:', 'https:'].includes(url.protocol) || value.includes('*') || url.origin !== value; } catch { return true; } })) throw new Error('Configure explicit CLINIC_CORS_ORIGINS');
  const secret = source.CLINIC_JWT_SECRET || '';
  if ((secret && Buffer.byteLength(secret) < 32) || (env === 'production' && !secret)) throw new Error('CLINIC_JWT_SECRET requires at least 32 bytes');
  if (dialect === 'mysql' && !databaseUrl) throw new Error('CLINIC_DATABASE_URL is required for MySQL');
  if (databaseUrl && !databaseUrl.startsWith('mysql://')) throw new Error('CLINIC_DATABASE_URL must use mysql://');
  const config = { env, dialect, databaseUrl, databaseSsl: source.CLINIC_DB_SSL === 'true',
    sqlitePath: source.CLINIC_SQLITE_PATH === ':memory:' ? ':memory:' : path.resolve(backendRoot, source.CLINIC_SQLITE_PATH || 'data/clinic-node.sqlite'),
    catalogPath: path.join(backendRoot, 'resources/catalog'), migrationsPath: path.join(backendRoot, 'resources/db/migrations'),
    uploadsPath: path.resolve(backendRoot, source.CLINIC_UPLOADS_PATH || 'uploads'),
    jwtSecret: secret || randomBytes(32).toString('hex'), tokenHours: integer(source.CLINIC_TOKEN_HOURS, 8, 1, 168),
    port: integer(source.PORT, 8080, 0), host: source.HOST || '127.0.0.1', corsOrigins: origins,
    authRateLimit: integer(source.CLINIC_AUTH_RATE_LIMIT, 20, 1, 10000), jobsDelayMs: integer(source.CLINIC_JOBS_DELAY_MS, 60000, 100, 3600000),
    demoData: source.CLINIC_DEMO_DATA === 'true', demoPassword: source.CLINIC_DEMO_PASSWORD || '',
    adminEmail: source.CLINIC_ADMIN_EMAIL || '', adminPassword: source.CLINIC_ADMIN_PASSWORD || '',
    smtp: { host: source.CLINIC_SMTP_HOST || '', port: integer(source.CLINIC_SMTP_PORT, 587), user: source.CLINIC_SMTP_USERNAME || '', password: source.CLINIC_SMTP_PASSWORD || '', from: source.CLINIC_MAIL_FROM || '', secure: source.CLINIC_SMTP_SECURE === 'true' },
  };
  if (env === 'production' && config.demoData) throw new Error('Demo seeding is disabled in production');
  return { ...config, ...overrides };
}
