import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { config as SqlConfig, ConnectionPool, Int, VarChar } from 'mssql';

import {
  INVOICES_LINKED_SINCE_SQL,
  INVOICES_OF_PROFORMA_SQL,
  LinkedInvoiceRow,
} from './linked-invoices.sql';
import { NosaConnectionSettings } from './nosa-connection-settings';
import {
  PROFORMA_BY_REFERENCE_SQL,
  ProformaRow,
  PROFORMAS_SINCE_SQL,
} from './proformas-since.sql';

const PROFORMA_SERIES = 20;
const REFERENCE_MAX_LENGTH = 40;
// Digits only, at most `REFERENCE_MAX_LENGTH` of them.
const REFERENCE_PATTERN = /^\d{1,40}$/;

/**
 * The sales documents read live from Nosa (SQL Server 2017, ADR 0012) — the
 * only code that knows Nosa's tables or its driver. Read only. It connects
 * lazily, on the first read, never at boot (warning once at startup when
 * the server's certificate is not pinned); any failure to connect or to
 * query is `SalesDataUnavailable`. Verified by hand on staging, never by an
 * automated test.
 */
export class NosaSalesDocuments
  implements SalesDocuments, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NosaSalesDocuments.name);
  private pool: Promise<ConnectionPool> | null = null;

  constructor(private readonly connection: NosaConnectionSettings) {}

  onModuleInit(): void {
    if (this.connection.tls === null) {
      this.logger.warn(
        "Nosa's certificate is not verified (NOSA_TLS_INSECURE=true): the " +
          'connection is encrypted but could be intercepted, with the SQL ' +
          'password on it. Pin it with NOSA_TLS_CA.',
      );
    }
  }

  async proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]> {
    return this.read(await this.rowsSince(start));
  }

  async proformaByReference(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaSummary | null> {
    // A key is a whole number, read back as at most 40 digits (`reference`
    // in the SQL). Anything else names no pro-forma: SQL Server would ignore
    // trailing spaces (`'123 '` finding 123) and the parameter would truncate
    // a longer one, each an alias of another key.
    if (!REFERENCE_PATTERN.test(reference)) return null;
    const rows = await this.query<ProformaRow>(
      PROFORMA_BY_REFERENCE_SQL,
      start,
      reference,
    );
    return this.read(rows)[0] ?? null;
  }

  async invoicesLinkedSince(start: FinanceStartDate): Promise<LinkedInvoice[]> {
    return this.readInvoices(
      await this.query<LinkedInvoiceRow>(INVOICES_LINKED_SINCE_SQL, start),
    );
  }

  async invoicesOfProforma(
    reference: string,
    start: FinanceStartDate,
  ): Promise<LinkedInvoice[]> {
    // As for `proformaByReference`: only a key's digits name a pro-forma.
    if (!REFERENCE_PATTERN.test(reference)) return [];
    return this.readInvoices(
      await this.query<LinkedInvoiceRow>(
        INVOICES_OF_PROFORMA_SQL,
        start,
        reference,
      ),
    );
  }

  private readInvoices(rows: LinkedInvoiceRow[]): LinkedInvoice[] {
    try {
      return rows.map((row) => toInvoice(row));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Nosa answered an invoice finance cannot read: ${reason}`,
      );
      throw SalesDataUnavailable.because(reason);
    }
  }

  private read(rows: ProformaRow[]): ProformaSummary[] {
    try {
      return rows.map((row) => toProforma(row));
    } catch (error) {
      // Nosa answered, but with a row the mapping cannot read: a changed
      // column, an unexpected value — the mapping needs a look, not the link.
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Nosa answered a pro-forma finance cannot read: ${reason}`,
      );
      throw SalesDataUnavailable.because(reason);
    }
  }

  private rowsSince(start: FinanceStartDate): Promise<ProformaRow[]> {
    return this.query<ProformaRow>(PROFORMAS_SINCE_SQL, start);
  }

  private async query<Row>(
    sql: string,
    start: FinanceStartDate,
    reference?: string,
  ): Promise<Row[]> {
    try {
      const pool = await this.connected();
      const request = pool
        .request()
        .input('series', Int, PROFORMA_SERIES)
        .input('start', VarChar(10), start.asString());
      if (reference !== undefined) {
        request.input('reference', VarChar(REFERENCE_MAX_LENGTH), reference);
      }
      const result = await request.query<Row>(sql);
      return result.recordset;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Connecting to Nosa or querying it failed: ${reason}`);
      throw SalesDataUnavailable.because(reason);
    }
  }

  async onModuleDestroy(): Promise<void> {
    const pool = this.pool;
    this.pool = null;
    if (pool) {
      await pool.then((connected) => connected.close()).catch(() => {});
    }
  }

  private connected(): Promise<ConnectionPool> {
    this.pool ??= new ConnectionPool(this.sqlConfig())
      .connect()
      .catch((error: unknown) => {
        this.pool = null;
        throw error;
      });
    return this.pool;
  }

  private sqlConfig(): SqlConfig {
    const tls = this.connection.tls;
    return {
      server: this.connection.host,
      port: this.connection.port,
      user: this.connection.user,
      password: this.connection.password,
      database: this.connection.database,
      connectionTimeout: 15_000,
      requestTimeout: 30_000,
      options: {
        encrypt: true,
        readOnlyIntent: true,
        // With NOSA_TLS_CA the server is verified against that one pinned
        // (self-signed) certificate; without it, it is accepted unverified.
        trustServerCertificate: tls === null,
        ...(tls?.serverName ? { serverName: tls.serverName } : {}),
        cryptoCredentialsDetails: {
          // Nosa's SQL Server 2017 speaks TLS 1.2 at most.
          maxVersion: 'TLSv1.2',
          // Do NOT raise this. Nosa's server signs the TLS handshake with
          // SHA-1 only, which OpenSSL rejects at SECLEVEL 1 and above — the
          // handshake then fails outright (verified against the server with
          // the read-only explorer, 2026-12-08). SECLEVEL=0 allows SHA-1.
          ciphers: 'DEFAULT:@SECLEVEL=0',
          ...(tls ? { ca: tls.ca } : {}),
        },
      },
    };
  }
}

function toProforma(row: ProformaRow): ProformaSummary {
  try {
    return readProforma(row);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`row ${row.reference}: ${reason}`);
  }
}

function readProforma(row: ProformaRow): ProformaSummary {
  return {
    reference: row.reference,
    number: row.number.trim(),
    date: CalendarDate.fromString(row.date),
    validUntil:
      row.validUntil === null ? null : CalendarDate.fromString(row.validUntil),
    customer:
      row.customerKnown === 1
        ? {
            detailCode: (row.detailCode ?? '').trim(),
            name: (row.customerName ?? '').trim(),
          }
        : null,
    finalAmount: BigInt(row.finalAmount),
    paymentTerms: {
      method: textOrNull(row.paymentMethod),
      description: textOrNull(row.description),
    },
  };
}

/** Trimmed; blank, `NULL` or not read (the list's row) is `null`. */
function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function toInvoice(row: LinkedInvoiceRow): LinkedInvoice {
  try {
    const number = textOrNull(row.number);
    if (number === null) throw new Error('no number (sart_Series)');
    return {
      reference: row.reference,
      number,
      date: CalendarDate.fromString(row.date),
      proformaReference: row.proformaReference,
      amountForProforma: BigInt(row.amountForProforma),
      totalAmount: BigInt(row.totalAmount),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`invoice ${row.reference}: ${reason}`);
  }
}
