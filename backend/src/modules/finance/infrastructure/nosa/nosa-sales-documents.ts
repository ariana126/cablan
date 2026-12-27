import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeStanding } from '@finance/domain/value/cheque-standing';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaLine } from '@finance/domain/value/proforma-line';
import {
  ProformaCustomer,
  ProformaSummary,
} from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { ReturnPart } from '@finance/domain/value/return-part';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  config as SqlConfig,
  ConnectionPool,
  Int,
  MAX,
  NVarChar,
  Request,
  VarChar,
} from 'mssql';

import { groupReceipts, ReceiptCheque, ReceiptLine } from '../receipt-grouping';
import { ChequeMoves } from './cheque-moves';
import {
  INVOICES_LINKED_SINCE_SQL,
  INVOICES_OF_PROFORMA_SQL,
  LinkedInvoiceRow,
} from './linked-invoices.sql';
import { NosaConnectionSettings } from './nosa-connection-settings';
import { toProformaLines } from './proforma-lines';
import { PROFORMA_LINES_SQL, ProformaLinesRow } from './proforma-lines.sql';
import {
  PROFORMA_BY_REFERENCE_SQL,
  ProformaRow,
  PROFORMAS_SINCE_SQL,
} from './proformas-since.sql';
import {
  RECEIPT_CHEQUE_MOVES_BY_REFERENCES_SQL,
  RECEIPT_CHEQUE_MOVES_OF_CUSTOMER_SQL,
  RECEIPT_CHEQUE_MOVES_SINCE_SQL,
  RECEIPT_CHEQUES_BY_REFERENCES_SQL,
  RECEIPT_CHEQUES_OF_CUSTOMER_SQL,
  RECEIPT_CHEQUES_SINCE_SQL,
  RECEIPT_LINES_BY_REFERENCES_SQL,
  RECEIPT_LINES_OF_CUSTOMER_SQL,
  RECEIPT_LINES_SINCE_SQL,
  ReceiptChequeMoveRow,
  ReceiptChequeRow,
  ReceiptLineRow,
} from './receipts.sql';
import {
  ReturnPartRow,
  RETURNS_BY_REFERENCES_SQL,
  RETURNS_OF_CUSTOMER_SQL,
  RETURNS_SINCE_SQL,
} from './sales-returns.sql';
import { textOrNull } from './text-or-null';
import {
  INVOICES_BY_REFERENCES_SQL,
  INVOICES_WITHOUT_PROFORMA_OF_CUSTOMER_SQL,
  INVOICES_WITHOUT_PROFORMA_SINCE_SQL,
  UnlinkedInvoiceRow,
} from './unlinked-invoices.sql';

const PROFORMA_SERIES = 20;
const REFERENCE_MAX_LENGTH = 40;
// Digits only, at most `REFERENCE_MAX_LENGTH` of them.
const REFERENCE_PATTERN = /^\d{1,40}$/;
const DETAIL_CODE_MAX_LENGTH = 100;
// (Area 4) a receipt's reference: a ledger line's, or a received cheque's.
const LINE_PREFIX = 'ln-';
const CHEQUE_PREFIX = 'chq-';
// (Area 7) a return part's reference: the keys of the return, its invoice
// and its pro-forma, 0 for none.
const RETURN_PART_PATTERN = /^rp-(\d{1,40})-\d{1,40}-\d{1,40}$/;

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

  async proformaLines(
    reference: string,
    start: FinanceStartDate,
  ): Promise<ProformaLine[] | null> {
    // As for `proformaByReference`: only a key's digits name a pro-forma.
    if (!REFERENCE_PATTERN.test(reference)) return null;
    const rows = await this.query<ProformaLinesRow>(
      PROFORMA_LINES_SQL,
      start,
      reference,
    );
    try {
      return toProformaLines(rows);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Nosa answered a pro-forma line finance cannot read: pro-forma ${reference}, ${reason}`,
      );
      throw SalesDataUnavailable.because(reason);
    }
  }

  async invoicesLinkedSince(start: FinanceStartDate): Promise<LinkedInvoice[]> {
    return this.readInvoices(
      await this.query<LinkedInvoiceRow>(INVOICES_LINKED_SINCE_SQL, start),
      toInvoice,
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
      toInvoice,
    );
  }

  /** (Area 6) an invoice whose unlinked lines come to 0 or less leaves nothing out. */
  async invoicesWithoutProformaSince(
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const invoices = this.readInvoices(
      await this.query<UnlinkedInvoiceRow>(
        INVOICES_WITHOUT_PROFORMA_SINCE_SQL,
        start,
      ),
      toUnlinkedInvoice,
    );
    return invoices.filter((invoice) => invoice.amount > 0n);
  }

  /** (Area 8) one query, for the one customer. */
  async invoicesWithoutProformaOf(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const invoices = this.readInvoices(
      await this.queryWith<UnlinkedInvoiceRow>(
        INVOICES_WITHOUT_PROFORMA_OF_CUSTOMER_SQL,
        (request) =>
          request
            .input('series', Int, PROFORMA_SERIES)
            .input('start', VarChar(10), start.asString())
            .input('detailCode', NVarChar(DETAIL_CODE_MAX_LENGTH), detailCode),
      ),
      toUnlinkedInvoice,
    );
    // SQL Server ignores trailing spaces in `=`: keep the exact code only.
    return invoices.filter(
      (invoice) =>
        invoice.customer?.detailCode === detailCode && invoice.amount > 0n,
    );
  }

  /** (Area 3b) only a key's digits name an invoice, as for `proformaByReference`; none of them asks nothing. */
  async invoicesByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<UnlinkedInvoice[]> {
    const keys = [
      ...new Set(
        references.filter((reference) => REFERENCE_PATTERN.test(reference)),
      ),
    ];
    if (keys.length === 0) return [];
    return this.readInvoices(
      await this.queryWith<UnlinkedInvoiceRow>(
        INVOICES_BY_REFERENCES_SQL,
        (request) =>
          request
            .input('series', Int, PROFORMA_SERIES)
            .input('start', VarChar(10), start.asString())
            .input('invoiceKeys', VarChar(MAX), keys.join(',')),
      ),
      toUnlinkedInvoice,
    );
  }

  // Area 4 (issue #175): receipts are the receivables account's credit lines
  // grouped per voucher and customer, the cheques received there replacing the
  // lines they add up to (area 5, §5.1).
  /** (Area 4) every customer's receipts from the start on: three queries, never one per customer or cheque. */
  async receiptsSince(start: FinanceStartDate): Promise<Receipt[]> {
    const bind = (request: Request) =>
      request.input('start', VarChar(10), start.asString());
    return this.receipts(
      RECEIPT_LINES_SINCE_SQL,
      RECEIPT_CHEQUES_SINCE_SQL,
      bind,
      () => this.queryWith(RECEIPT_CHEQUE_MOVES_SINCE_SQL, bind),
    );
  }

  async receiptsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<Receipt[]> {
    const bind = (request: Request) =>
      request
        .input('start', VarChar(10), start.asString())
        .input('detailCode', NVarChar(DETAIL_CODE_MAX_LENGTH), detailCode);
    const receipts = await this.receipts(
      RECEIPT_LINES_OF_CUSTOMER_SQL,
      RECEIPT_CHEQUES_OF_CUSTOMER_SQL,
      bind,
      () => this.queryWith(RECEIPT_CHEQUE_MOVES_OF_CUSTOMER_SQL, bind),
    );
    // SQL Server ignores trailing spaces in `=`: keep the exact code only.
    return receipts.filter(
      (receipt) => receipt.customer.detailCode === detailCode,
    );
  }

  /**
   * Whatever their date and customer. A reference this adapter never gave
   * (`ln-<digits>` / `chq-<digits>`, at most 40 digits) finds nothing,
   * without a query when none is one.
   */
  async receiptsByReferences(
    references: readonly string[],
  ): Promise<Receipt[]> {
    const lineKeys = keysOf(references, LINE_PREFIX);
    const chequeKeys = keysOf(references, CHEQUE_PREFIX);
    if (lineKeys.length === 0 && chequeKeys.length === 0) return [];
    const receipts = await this.receipts(
      RECEIPT_LINES_BY_REFERENCES_SQL,
      RECEIPT_CHEQUES_BY_REFERENCES_SQL,
      (request) =>
        request
          .input('lineKeys', VarChar(MAX), lineKeys.join(','))
          .input('chequeKeys', VarChar(MAX), chequeKeys.join(',')),
      // Of every cheque found: an asked line's voucher may hold others.
      (found) =>
        this.queryWith(RECEIPT_CHEQUE_MOVES_BY_REFERENCES_SQL, (request) =>
          request.input('chequeKeys', VarChar(MAX), found.join(',')),
        ),
    );
    const asked = new Set(references);
    return receipts.filter((receipt) => asked.has(receipt.reference));
  }

  /** `readMoves` reads the moves of the cheques found (their keys) — not asked when none was. */
  private async receipts(
    linesSql: string,
    chequesSql: string,
    bind: (request: Request) => Request,
    readMoves: (chequeKeys: string[]) => Promise<ReceiptChequeMoveRow[]>,
  ): Promise<Receipt[]> {
    const lines = await this.queryWith<ReceiptLineRow>(linesSql, bind);
    const cheques = await this.queryWith<ReceiptChequeRow>(chequesSql, bind);
    const moveRows =
      cheques.length === 0
        ? []
        : await readMoves([...new Set(cheques.map((row) => row.chequeKey))]);
    try {
      const moves = ChequeMoves.fromRows(moveRows, (row) =>
        this.logger.warn(
          `Cheque ${row.chequeKey} moved on account ${row.account} (line ${row.moveKey}), no place finance knows: the move is left out`,
        ),
      );
      return groupReceipts(
        lines.map((row) => toReceiptLine(row)),
        cheques.flatMap((row) =>
          toReceiptCheque(row, () =>
            moves.standingOf(row.chequeKey, () =>
              this.logger.warn(
                `No move of cheque ${row.chequeKey} was found: it is read as in hand`,
              ),
            ),
          ),
        ),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Nosa answered a receipt finance cannot read: ${reason}`,
      );
      throw SalesDataUnavailable.because(reason);
    }
  }

  /** (Area 7) every return's parts from the start on: one query, never one per customer. */
  async returnsSince(start: FinanceStartDate): Promise<ReturnPart[]> {
    return this.readReturns(
      await this.query<ReturnPartRow>(RETURNS_SINCE_SQL, start),
    );
  }

  async returnsOfCustomer(
    detailCode: string,
    start: FinanceStartDate,
  ): Promise<ReturnPart[]> {
    const parts = this.readReturns(
      await this.queryWith<ReturnPartRow>(RETURNS_OF_CUSTOMER_SQL, (request) =>
        request
          .input('series', Int, PROFORMA_SERIES)
          .input('start', VarChar(10), start.asString())
          .input('detailCode', NVarChar(DETAIL_CODE_MAX_LENGTH), detailCode),
      ),
    );
    // SQL Server ignores trailing spaces in `=`: keep the exact code only.
    return parts.filter((part) => part.customer?.detailCode === detailCode);
  }

  /**
   * Whatever their date and customer. A reference this adapter never gave
   * finds nothing, without a query when none is one; of a return asked for,
   * only the parts asked for are answered.
   */
  async returnsByReferences(
    references: readonly string[],
    start: FinanceStartDate,
  ): Promise<ReturnPart[]> {
    const keys = new Set(
      references.flatMap((reference) => {
        const match = RETURN_PART_PATTERN.exec(reference);
        return match === null ? [] : [match[1]];
      }),
    );
    if (keys.size === 0) return [];
    const parts = this.readReturns(
      await this.queryWith<ReturnPartRow>(
        RETURNS_BY_REFERENCES_SQL,
        (request) =>
          request
            .input('series', Int, PROFORMA_SERIES)
            .input('start', VarChar(10), start.asString())
            .input('returnKeys', VarChar(MAX), [...keys].join(',')),
      ),
    );
    const asked = new Set(references);
    return parts.filter((part) => asked.has(part.reference));
  }

  /** A part whose lines come to 0 or less takes nothing back: left out. */
  private readReturns(rows: readonly ReturnPartRow[]): ReturnPart[] {
    try {
      return rows
        .map((row) => toReturnPart(row))
        .filter((part) => part.amount > 0n);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Nosa answered a sales return finance cannot read: ${reason}`,
      );
      throw SalesDataUnavailable.because(reason);
    }
  }

  private readInvoices<Row, Invoice>(
    rows: readonly Row[],
    read: (row: Row) => Invoice,
  ): Invoice[] {
    try {
      return rows.map((row) => read(row));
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

  private query<Row>(
    sql: string,
    start: FinanceStartDate,
    reference?: string,
  ): Promise<Row[]> {
    return this.queryWith<Row>(sql, (request) => {
      request
        .input('series', Int, PROFORMA_SERIES)
        .input('start', VarChar(10), start.asString());
      if (reference !== undefined) {
        request.input('reference', VarChar(REFERENCE_MAX_LENGTH), reference);
      }
      return request;
    });
  }

  /** One parameterised query, its parameters bound by `bind`; any failure `SalesDataUnavailable`. */
  private async queryWith<Row>(
    sql: string,
    bind: (request: Request) => Request,
  ): Promise<Row[]> {
    try {
      const pool = await this.connected();
      const result = await bind(pool.request()).query<Row>(sql);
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
    customer: customerOf(row),
    finalAmount: BigInt(row.finalAmount),
    paymentTerms: {
      method: textOrNull(row.paymentMethod),
      description: textOrNull(row.description),
    },
  };
}

/** A document's customer, or `null` when it matches no detail account. */
function customerOf(row: {
  customerKnown: number;
  detailCode: string | null;
  customerName: string | null;
}): ProformaCustomer | null {
  return row.customerKnown === 1
    ? {
        detailCode: (row.detailCode ?? '').trim(),
        name: (row.customerName ?? '').trim(),
      }
    : null;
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

function toUnlinkedInvoice(row: UnlinkedInvoiceRow): UnlinkedInvoice {
  try {
    const number = textOrNull(row.number);
    if (number === null) throw new Error('no number (sart_Series)');
    return {
      reference: row.reference,
      number,
      date: CalendarDate.fromString(row.date),
      customer: customerOf(row),
      amount: BigInt(row.amount),
      totalAmount: BigInt(row.totalAmount),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`invoice ${row.reference}: ${reason}`);
  }
}

function toReturnPart(row: ReturnPartRow): ReturnPart {
  const reference = `rp-${row.returnKey}-${row.invoiceKey ?? 0}-${row.proformaKey ?? 0}`;
  try {
    const number = textOrNull(row.number);
    if (number === null) throw new Error('no number (sart_Series)');
    return {
      reference,
      number,
      date: CalendarDate.fromString(row.date),
      customer: customerOf(row),
      invoice: returnedInvoiceOf(row),
      proforma:
        row.proformaKey === null
          ? null
          : {
              reference: row.proformaKey,
              number: (row.proformaNumber ?? '').trim(),
            },
      amount: BigInt(row.amount),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`return part ${reference}: ${reason}`);
  }
}

function returnedInvoiceOf(row: ReturnPartRow): ReturnPart['invoice'] {
  if (row.invoiceKey === null) return null;
  const number = textOrNull(row.invoiceNumber);
  if (number === null) throw new Error('its invoice has no number');
  if (row.invoiceDate === null) throw new Error('its invoice has no date');
  return {
    reference: row.invoiceKey,
    number,
    date: CalendarDate.fromString(row.invoiceDate),
  };
}

/** The keys of `references` carrying `prefix`, each 1–40 digits; any other is no reference of this adapter's. */
function keysOf(references: readonly string[], prefix: string): string[] {
  return [
    ...new Set(
      references
        .filter((reference) => reference.startsWith(prefix))
        .map((reference) => reference.slice(prefix.length))
        .filter((key) => REFERENCE_PATTERN.test(key)),
    ),
  ];
}

function toReceiptLine(row: ReceiptLineRow): ReceiptLine {
  try {
    const detailCode = textOrNull(row.detailCode);
    if (detailCode === null) throw new Error('no detail code (det_Code)');
    return {
      reference: `${LINE_PREFIX}${row.lineKey}`,
      voucherKey: row.voucherKey,
      voucherNumber: (row.voucherNumber ?? '').trim(),
      date: CalendarDate.fromString(row.date),
      customer: { detailCode, name: (row.customerName ?? '').trim() },
      description: textOrNull(row.description),
      amount: BigInt(row.amount),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`receipt line ${row.lineKey}: ${reason}`);
  }
}

/** A cheque of no detail code is no customer's: left out (its voucher's lines then stay, as a mismatch shows). */
function toReceiptCheque(
  row: ReceiptChequeRow,
  standing: () => ChequeStanding,
): ReceiptCheque[] {
  const detailCode = textOrNull(row.detailCode);
  if (detailCode === null) return [];
  try {
    return [
      {
        reference: `${CHEQUE_PREFIX}${row.chequeKey}`,
        voucherKey: row.voucherKey,
        detailCode,
        number: textOrNull(row.number) ?? row.chequeKey,
        bank: textOrNull(row.bank),
        dueDate: CalendarDate.fromString(row.dueDate),
        amount: BigInt(row.amount),
        standing: standing(),
      },
    ];
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`cheque ${row.chequeKey}: ${reason}`);
  }
}
