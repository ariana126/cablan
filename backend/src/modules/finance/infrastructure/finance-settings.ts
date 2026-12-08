import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import {
  NosaConnectionSettings,
  NosaPinnedCertificate,
} from './nosa/nosa-connection-settings';

type Environment = Readonly<Record<string, string | undefined>>;

/** Where finance reads its sales documents from. */
export type SalesDataSettings =
  | { readonly source: 'in-memory' }
  | { readonly source: 'nosa'; readonly connection: NosaConnectionSettings };

const NOSA_KEYS = [
  'NOSA_HOST',
  'NOSA_PORT',
  'NOSA_USER',
  'NOSA_PASSWORD',
  'NOSA_DATABASE',
] as const;

/**
 * Finance's startup settings (ADR 0012), read only while `FINANCE_ENABLED`
 * is on. Anything missing or unreadable stops the boot with a message naming
 * the setting — never a silent default that would read all of Nosa.
 */
export class FinanceSettings {
  private constructor(
    readonly startDate: FinanceStartDate,
    readonly salesData: SalesDataSettings,
    /** The test stack (`NODE_ENV=test`): in memory, its data set by a test runner. */
    readonly testStack: boolean,
  ) {}

  static fromEnvironment(env: Environment): FinanceSettings {
    const testStack = env.NODE_ENV === 'test';
    return new FinanceSettings(
      startDate(env),
      testStack ? { source: 'in-memory' } : salesData(env),
      testStack,
    );
  }
}

function startDate(env: Environment): FinanceStartDate {
  const value = env.FINANCE_START_DATE;
  if (value === undefined || value === '') {
    throw new Error(
      'FINANCE_START_DATE is required while FINANCE_ENABLED is true',
    );
  }
  try {
    CalendarDate.fromString(value);
  } catch {
    throw new Error(
      `FINANCE_START_DATE must be an existing date as YYYY-MM-DD, not "${value}"`,
    );
  }
  return FinanceStartDate.fromString(value);
}

function salesData(env: Environment): SalesDataSettings {
  const source = env.SALES_DATA_SOURCE;
  if (source === 'in-memory') return { source };
  if (source === 'nosa') return { source, connection: nosaConnection(env) };
  throw new Error(
    `SALES_DATA_SOURCE must be "in-memory" or "nosa" while FINANCE_ENABLED is true, not "${source ?? ''}"`,
  );
}

function nosaConnection(env: Environment): NosaConnectionSettings {
  const missing = NOSA_KEYS.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(
      `${missing.join(', ')} are required while SALES_DATA_SOURCE is nosa`,
    );
  }
  const port = Number(env.NOSA_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(
      `NOSA_PORT must be a port number (1–65535), not "${env.NOSA_PORT}"`,
    );
  }
  return {
    host: env.NOSA_HOST!,
    port,
    user: env.NOSA_USER!,
    password: env.NOSA_PASSWORD!,
    database: env.NOSA_DATABASE!,
    tls: pinnedCertificate(env),
  };
}

const PEM_CERTIFICATE =
  /-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/;

// The connection crosses the public internet carrying the SQL password, so an
// unverified certificate is a deliberate opt-in, never the default.
function acceptsUnverifiedCertificate(env: Environment): boolean {
  const value = env.NOSA_TLS_INSECURE ?? '';
  if (value === '' || value === 'false') return false;
  if (value === 'true') return true;
  throw new Error(
    `NOSA_TLS_INSECURE must be "true" or "false", not "${value}"`,
  );
}

// An env file holds one line per setting, so a PEM may come with its line
// breaks written as `\n`.
function pinnedCertificate(env: Environment): NosaPinnedCertificate | null {
  const ca = env.NOSA_TLS_CA?.replaceAll(String.raw`\n`, '\n').trim() ?? '';
  const serverName = env.NOSA_TLS_SERVER_NAME?.trim() ?? '';
  const insecure = acceptsUnverifiedCertificate(env);
  if (ca === '') {
    if (serverName !== '') {
      throw new Error(
        'NOSA_TLS_SERVER_NAME needs NOSA_TLS_CA, the certificate it names',
      );
    }
    if (!insecure) {
      throw new Error(
        'NOSA_TLS_CA is required while SALES_DATA_SOURCE is nosa, unless NOSA_TLS_INSECURE=true accepts an unverified certificate',
      );
    }
    return null;
  }
  if (insecure) {
    throw new Error('NOSA_TLS_INSECURE=true contradicts NOSA_TLS_CA; set one');
  }
  if (!PEM_CERTIFICATE.test(ca)) {
    throw new Error(
      'NOSA_TLS_CA must be a PEM certificate (-----BEGIN CERTIFICATE----- … -----END CERTIFICATE-----)',
    );
  }
  return { ca, serverName: serverName === '' ? null : serverName };
}
