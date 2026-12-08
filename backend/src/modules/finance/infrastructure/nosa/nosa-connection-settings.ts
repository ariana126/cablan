/**
 * Nosa's self-signed server certificate, pinned: the connection crosses the
 * public internet carrying the SQL password, so the server is verified
 * against exactly this certificate.
 */
export interface NosaPinnedCertificate {
  /** The certificate, PEM. */
  readonly ca: string;
  /** The name the certificate carries, when it is not the host's. */
  readonly serverName: string | null;
}

/** Where Nosa's SQL Server is, and the read-only login finance uses on it. */
export interface NosaConnectionSettings {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly database: string;
  /**
   * `null` only with `NOSA_TLS_INSECURE=true`: the server's certificate is
   * accepted unverified (warned at startup).
   */
  readonly tls: NosaPinnedCertificate | null;
}
