import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import { FinanceSettings } from './finance-settings';

const NOSA = {
  NOSA_HOST: '192.0.2.10',
  NOSA_PORT: '1433',
  NOSA_USER: 'reader',
  NOSA_PASSWORD: 'secret',
  NOSA_DATABASE: '_AccXP_14055',
};

const PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIC1zCCAb+gAwIBAgIQb2pinned',
  '-----END CERTIFICATE-----',
].join('\n');

describe('FinanceSettings', () => {
  it('reads the start date and an in-memory source', () => {
    const settings = FinanceSettings.fromEnvironment({
      NODE_ENV: 'development',
      FINANCE_START_DATE: '2026-10-01',
      SALES_DATA_SOURCE: 'in-memory',
    });

    expect(settings.startDate).toEqual(
      FinanceStartDate.fromString('2026-10-01'),
    );
    expect(settings.salesData).toEqual({ source: 'in-memory' });
    expect(settings.testStack).toBe(false);
  });

  it('reads the Nosa connection, unverified only when that is asked for', () => {
    const settings = FinanceSettings.fromEnvironment({
      NODE_ENV: 'production',
      FINANCE_START_DATE: '2026-10-01',
      SALES_DATA_SOURCE: 'nosa',
      ...NOSA,
      NOSA_TLS_INSECURE: 'true',
    });

    expect(settings.salesData).toEqual({
      source: 'nosa',
      connection: {
        host: '192.0.2.10',
        port: 1433,
        user: 'reader',
        password: 'secret',
        database: '_AccXP_14055',
        tls: null,
      },
    });
  });

  it('pins the Nosa certificate when one is given, with the name it carries', () => {
    const settings = FinanceSettings.fromEnvironment({
      FINANCE_START_DATE: '2026-10-01',
      SALES_DATA_SOURCE: 'nosa',
      ...NOSA,
      NOSA_TLS_CA: PEM,
      NOSA_TLS_SERVER_NAME: 'nosa-sql',
    });

    expect(settings.salesData).toMatchObject({
      connection: { tls: { ca: PEM, serverName: 'nosa-sql' } },
    });
  });

  it('reads a pinned certificate written on one line, its line breaks escaped', () => {
    const settings = FinanceSettings.fromEnvironment({
      FINANCE_START_DATE: '2026-10-01',
      SALES_DATA_SOURCE: 'nosa',
      ...NOSA,
      NOSA_TLS_CA: PEM.replaceAll('\n', String.raw`\n`),
    });

    expect(settings.salesData).toMatchObject({
      connection: { tls: { ca: PEM, serverName: null } },
    });
  });

  it('refuses to reach Nosa with neither a pinned certificate nor the opt-in to an unverified one', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
      }),
    ).toThrow(
      'NOSA_TLS_CA is required while SALES_DATA_SOURCE is nosa, unless NOSA_TLS_INSECURE=true accepts an unverified certificate',
    );
  });

  it('refuses both a pinned certificate and the opt-in to an unverified one', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_TLS_CA: PEM,
        NOSA_TLS_INSECURE: 'true',
      }),
    ).toThrow('NOSA_TLS_INSECURE=true contradicts NOSA_TLS_CA; set one');
  });

  it('refuses a NOSA_TLS_INSECURE that is neither true nor false', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_TLS_INSECURE: 'yes',
      }),
    ).toThrow('NOSA_TLS_INSECURE must be "true" or "false", not "yes"');
  });

  it('refuses a pinned certificate that is not PEM', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_TLS_CA: 'MIIC1zCCAb+gAwIBAgIQ',
      }),
    ).toThrow('NOSA_TLS_CA must be a PEM certificate');
  });

  it('refuses a certificate name without the certificate', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_TLS_SERVER_NAME: 'nosa-sql',
      }),
    ).toThrow('NOSA_TLS_SERVER_NAME needs NOSA_TLS_CA');
  });

  it('reads in memory on the test stack, whatever the source says', () => {
    const settings = FinanceSettings.fromEnvironment({
      NODE_ENV: 'test',
      FINANCE_START_DATE: '2026-10-23',
      SALES_DATA_SOURCE: 'nosa',
    });

    expect(settings.salesData).toEqual({ source: 'in-memory' });
    expect(settings.testStack).toBe(true);
  });

  it('refuses to start without a start date', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({ SALES_DATA_SOURCE: 'in-memory' }),
    ).toThrow('FINANCE_START_DATE is required while FINANCE_ENABLED is true');
  });

  it('refuses a start date that is not an ISO calendar date', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '1405/08/01',
        SALES_DATA_SOURCE: 'in-memory',
      }),
    ).toThrow(
      'FINANCE_START_DATE must be an existing date as YYYY-MM-DD, not "1405/08/01"',
    );
  });

  it.each([undefined, 'sql-server'])(
    'refuses a sales data source of %p',
    (source) => {
      expect(() =>
        FinanceSettings.fromEnvironment({
          FINANCE_START_DATE: '2026-10-01',
          SALES_DATA_SOURCE: source,
        }),
      ).toThrow('SALES_DATA_SOURCE must be "in-memory" or "nosa"');
    },
  );

  it('refuses a nosa source missing its connection settings, naming them', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_HOST: '',
        NOSA_PASSWORD: undefined,
      }),
    ).toThrow(
      'NOSA_HOST, NOSA_PASSWORD are required while SALES_DATA_SOURCE is nosa',
    );
  });

  it('refuses a Nosa port that is not a port number', () => {
    expect(() =>
      FinanceSettings.fromEnvironment({
        FINANCE_START_DATE: '2026-10-01',
        SALES_DATA_SOURCE: 'nosa',
        ...NOSA,
        NOSA_PORT: '14x3',
      }),
    ).toThrow('NOSA_PORT must be a port number (1–65535), not "14x3"');
  });
});
