import mysql from 'mysql2/promise';
import fs from 'fs';
import { notifyAdminDbDisconnect } from './mailer.js';
import { ALLOWED_TABLES, isValidSqlIdentifier } from './security.js';
import { resolveExternalXml } from './fallbackDb.js';

let pool: mysql.Pool | null = null;
let isDummyPool = false;
let mysqlInitialized = false;
let configuredDatabaseUrl: string = (process.env.DATABASE_URL || '').trim();
let lastDbError: { code?: string; message: string; timestamp: string; hint?: string } | null = null;
let reconnectTimer: ReturnType<typeof setInterval> | null = null;

export function parseMysqlConnectionOptions(rawUri?: string): {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
} {
  const empty = {
    host: '',
    port: 3306,
    user: '',
    password: '',
    database: '',
  };
  const target = (rawUri || configuredDatabaseUrl || process.env.DATABASE_URL || '').trim();
  if (!target || !target.startsWith('mysql')) return empty;
  try {
    const withoutProto = target.replace(/^mysql2?:\/\//i, '');
    const atIndex = withoutProto.lastIndexOf('@');
    if (atIndex === -1) return empty;
    const authPart = withoutProto.slice(0, atIndex);
    const hostAndDb = withoutProto.slice(atIndex + 1);

    const colonIndex = authPart.indexOf(':');
    const user = colonIndex !== -1 ? decodeURIComponent(authPart.slice(0, colonIndex)) : decodeURIComponent(authPart);
    const password = colonIndex !== -1 ? decodeURIComponent(authPart.slice(colonIndex + 1)) : '';

    const slashIndex = hostAndDb.indexOf('/');
    const hostPortPart = slashIndex !== -1 ? hostAndDb.slice(0, slashIndex) : hostAndDb;
    const dbAndQuery = slashIndex !== -1 ? hostAndDb.slice(slashIndex + 1) : '';
    const database = dbAndQuery.split('?')[0] || '';

    const hostColonIndex = hostPortPart.indexOf(':');
    const host = (hostColonIndex !== -1 ? hostPortPart.slice(0, hostColonIndex) : hostPortPart) || '';
    const port = hostColonIndex !== -1 ? parseInt(hostPortPart.slice(hostColonIndex + 1), 10) || 3306 : 3306;

    return {
      host,
      port,
      user,
      password,
      database,
    };
  } catch {
    return empty;
  }
}

export function getConfiguredDatabaseUrl(): string {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql')) {
    configuredDatabaseUrl = process.env.DATABASE_URL.trim();
  }
  return configuredDatabaseUrl;
}

export function getLastDbError() {
  return lastDbError;
}

export function isMysqlConnected(): boolean {
  return Boolean(
    mysqlInitialized &&
      !isDummyPool &&
      !lastDbError &&
      process.env.DATABASE_URL &&
      process.env.DATABASE_URL.startsWith('mysql')
  );
}

export function isMysqlFailoverError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'ER_ACCESS_DENIED_ERROR' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'PROTOCOL_CONNECTION_LOST' ||
    code === 'EPIPE' ||
    msg.includes('Access denied') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNREFUSED')
  );
}

function buildErrorHint(err: any): string {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'ER_ACCESS_DENIED_ERROR' || msg.includes('Access denied')) {
    return 'Kullanıcı adı veya şifre hatalı ya da cPanel > Uzak MySQL (Remote MySQL) bölümünde % (tüm IP adresleri) veya sunucu IP adresine izin verilmemiş.';
  }
  if (code === 'ETIMEDOUT' || msg.includes('ETIMEDOUT')) {
    return 'MySQL sunucusu (185.81.155.36:3306) yanıt vermedi (Zaman aşımı). Hosting panelinizde (cPanel/Plesk) "Uzak MySQL (Remote MySQL)" erişiminin açık olduğundan ve 3306 portunun dış bağlantıya izin verdiğinden emin olun.';
  }
  if (code === 'ECONNREFUSED') {
    return 'Hedef sunucu (185.81.155.36:3306) bağlantıyı reddetti. Sunucu adresini (Host) ve port numarasını kontrol edin.';
  }
  if (code === 'ENOTFOUND') {
    return 'Sunucu adresi (Host/Domain) bulunamadı. Lütfen sunucu adresini kontrol edin.';
  }
  if (code === 'ER_BAD_DB_ERROR') {
    return 'Belirtilen veritabanı adı (esilayaz_esilaticari) sunucuda bulunamadı.';
  }
  return 'Veritabanı bağlantı bilgilerini (185.81.155.36:3306) ve uzak MySQL erişim izinlerini kontrol edin.';
}

export async function resetPool(newDatabaseUrl?: string) {
  if (typeof newDatabaseUrl === 'string' && newDatabaseUrl.trim()) {
    configuredDatabaseUrl = newDatabaseUrl.trim();
    process.env.DATABASE_URL = configuredDatabaseUrl;
  } else {
    configuredDatabaseUrl = configuredDatabaseUrl || (process.env.DATABASE_URL || '').trim();
    process.env.DATABASE_URL = configuredDatabaseUrl;
  }

  if (pool) {
    try {
      await pool.end();
    } catch {
      // ignore pool close errors
    }
    pool = null;
    isDummyPool = false;
  }
  mysqlInitialized = false;
  lastDbError = null;
}

export async function testMysqlConnection(targetUrl?: string): Promise<{
  success: boolean;
  latencyMs: number;
  message: string;
  errorCode?: string;
  hint?: string;
}> {
  const start = Date.now();
  let tempConn: mysql.Connection | null = null;
  const resolvedUrl = (targetUrl || configuredDatabaseUrl || process.env.DATABASE_URL || '').trim();
  if (!resolvedUrl || !resolvedUrl.startsWith('mysql')) {
    return {
      success: false,
      latencyMs: 0,
      errorCode: 'NO_DATABASE_URL',
      message: 'MySQL bağlantı adresi (DATABASE_URL) yapılandırılmamış.',
      hint: 'Ortam değişkenlerinde veya Veritabanı Ayarlarında geçerli bir MySQL bağlantı adresi tanımlayın.',
    };
  }
  const opts = parseMysqlConnectionOptions(resolvedUrl);
  try {
    tempConn = await mysql.createConnection({
      host: opts.host,
      port: opts.port,
      user: opts.user,
      password: opts.password,
      database: opts.database,
      connectTimeout: 7000,
    });
    await tempConn.query('SELECT 1');
    const latencyMs = Date.now() - start;
    await tempConn.end();
    return {
      success: true,
      latencyMs,
      message: `MySQL veritabanına (${opts.host}:${opts.port}/${opts.database}) başarıyla bağlanıldı (${latencyMs} ms).`,
    };
  } catch (err: any) {
    if (tempConn) {
      try {
        await tempConn.end();
      } catch {
        // ignore
      }
    }
    const latencyMs = Date.now() - start;
    const hint = buildErrorHint(err);
    return {
      success: false,
      latencyMs,
      errorCode: err?.code || 'DB_ERROR',
      message: err?.message || String(err),
      hint,
    };
  }
}

let isReconnecting = false;

export function ensureAutoReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setInterval(async () => {
    const targetUrl = (configuredDatabaseUrl || process.env.DATABASE_URL || '').trim();
    if (!targetUrl || !targetUrl.startsWith('mysql')) return;
    if (isReconnecting) return;
    if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql') && !isDummyPool && mysqlInitialized && !lastDbError) {
      return;
    }
    isReconnecting = true;
    try {
      const check = await testMysqlConnection(targetUrl);
      if (check.success) {
        await resetPool(targetUrl);
        await initDb();
        console.log('Connected to live MySQL successfully.');
      }
    } finally {
      isReconnecting = false;
    }
  }, 60000);
}

export function getPool() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql')) {
    configuredDatabaseUrl = process.env.DATABASE_URL;
  }
  const hasMysqlEnv = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql'));
  if (pool && isDummyPool && hasMysqlEnv) {
    pool = null;
    isDummyPool = false;
  }
  if (!pool) {
    if (!hasMysqlEnv) {
      isDummyPool = true;
      pool = mysql.createPool({ uri: 'mysql://dummy' });
    } else {
      isDummyPool = false;
      const opts = parseMysqlConnectionOptions(process.env.DATABASE_URL);
      pool = mysql.createPool({
        host: opts.host,
        port: opts.port,
        user: opts.user,
        password: opts.password,
        database: opts.database,
        waitForConnections: true,
        connectionLimit: 20,
        maxIdle: 15, 
        idleTimeout: 60000, 
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 0,
        connectTimeout: 6000,
        multipleStatements: false
      });

      (pool as any).on?.('error', (err: any) => {
        if (isMysqlFailoverError(err)) {
          mysqlInitialized = false;
        }
        lastDbError = {
          code: err?.code,
          message: err?.message || String(err),
          timestamp: new Date().toISOString(),
          hint: buildErrorHint(err),
        };
        notifyAdminDbDisconnect(err, 'MySQL Bağlantı Havuzu (Pool Event)').catch(() => {});
      });
    }

      // --- ETIMEDOUT & Reconnect Interceptor ---
      const originalQuery = pool.query.bind(pool);
      (pool as any).query = async function(...args: any[]) {
        let retries = 3;
        while (retries > 0) {
          const startTime = Date.now();
          try {
            const res = await originalQuery(...args);
            if (!isDummyPool) {
              mysqlInitialized = true;
              lastDbError = null;
            }
            return res;
          } catch (error: any) {
            const isConnectionError = error.code === 'ETIMEDOUT' || 
                                       error.code === 'ECONNRESET' || 
                                       error.code === 'PROTOCOL_CONNECTION_LOST' || 
                                       error.code === 'EPIPE' ||
                                       error.code === 'ER_ACCESS_DENIED_ERROR' ||
                                       error.code === 'ECONNREFUSED' ||
                                       error.code === 'ENOTFOUND' ||
                                      (error.message && error.message.includes('ETIMEDOUT'));

            if (error.code === 'ER_ACCESS_DENIED_ERROR') {
              mysqlInitialized = false;
              lastDbError = {
                code: error.code,
                message: error.message || String(error),
                timestamp: new Date().toISOString(),
                hint: buildErrorHint(error),
              };
              process.env.DATABASE_URL = '';
              ensureAutoReconnect();
              notifyAdminDbDisconnect(error, 'MySQL Erişim Reddedildi (ER_ACCESS_DENIED_ERROR)').catch(() => {});
              throw error;
            }
            
            if (isConnectionError) {
              const duration = Date.now() - startTime;
              retries--;
              if (retries === 0) {
                 mysqlInitialized = false;
                 lastDbError = {
                   code: error.code,
                   message: error.message || String(error),
                   timestamp: new Date().toISOString(),
                   hint: buildErrorHint(error),
                 };
                 if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
                   process.env.DATABASE_URL = '';
                   ensureAutoReconnect();
                 }
                 notifyAdminDbDisconnect(error, `Sorgu Esnasında Bağlantı Koptu (${duration}ms)`).catch(() => {});
                 throw error;
              }
              await new Promise(res => setTimeout(res, 400));
            } else {
              throw error;
            }
          }
        }
      };

      const originalGetConnection = pool.getConnection.bind(pool);
      (pool as any).getConnection = async function() {
        let retries = 2;
        while (retries > 0) {
          const startTime = Date.now();
          try {
            const conn = await originalGetConnection();
            
            try {
              await conn.ping();
            } catch (pingErr: any) {
              conn.destroy(); // Kill dead connection
              throw pingErr;  // Throw to trigger retry
            }
            
            lastDbError = null;
            return conn;
          } catch (error: any) {
            const isConnectionError = error.code === 'ETIMEDOUT' || 
                                      error.code === 'ECONNRESET' || 
                                      error.code === 'PROTOCOL_CONNECTION_LOST' || 
                                      error.code === 'EPIPE' ||
                                      error.code === 'ER_ACCESS_DENIED_ERROR' ||
                                      error.code === 'ECONNREFUSED' ||
                                      error.code === 'ENOTFOUND' ||
                                      (error.message && error.message.includes('ETIMEDOUT'));
                                      
            if (error.code === 'ER_ACCESS_DENIED_ERROR') {
              mysqlInitialized = false;
              lastDbError = {
                code: error.code,
                message: error.message || String(error),
                timestamp: new Date().toISOString(),
                hint: buildErrorHint(error),
              };
              process.env.DATABASE_URL = '';
              ensureAutoReconnect();
              notifyAdminDbDisconnect(error, 'MySQL Erişim Reddedildi (ER_ACCESS_DENIED_ERROR)').catch(() => {});
              throw error;
            }

            if (isConnectionError) {
              const duration = Date.now() - startTime;
              console.warn(`[DB GetConnection] Bağlantı hatası (${duration}ms). Hata: ${error.code}. Kalan deneme: ${retries - 1}`);
              retries--;
              if (retries === 0) {
                 mysqlInitialized = false;
                 lastDbError = {
                   code: error.code,
                   message: error.message || String(error),
                   timestamp: new Date().toISOString(),
                   hint: buildErrorHint(error),
                 };
                 notifyAdminDbDisconnect(error, `Bağlantı Havuzundan Bağlantı Alınamadı (${duration}ms)`).catch(() => {});
                 throw new Error(`Veritabanına bağlanılamadı (${error.code} - ${duration}ms). Lütfen hosting panelinizden 'Uzak MySQL' erişimine izin verin.`);
              }
              await new Promise(res => setTimeout(res, 400));
            } else {
              throw error;
            }
          }
        }
      };
      // -----------------------------
  }
  return pool;
}

export async function initDb() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('mysql')) {
    configuredDatabaseUrl = process.env.DATABASE_URL;
  }
  if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.startsWith('mysql')) {
    console.log('Local fallback database mode configured, skipping remote MySQL init.');
    return;
  }

  const client = getPool();
  try {
    // 0. Verify live MySQL connectivity immediately so MySQL is marked active before DDL/migrations run
    await client.query('SELECT 1');
    mysqlInitialized = true;
    lastDbError = null;

    // 1. Create migrations tracking table
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Fetch already executed migrations
    const [executedRows] = await client.query('SELECT name FROM _migrations');
    const executedMigrations = new Set((executedRows as any[]).map(r => r.name));

    // 3. Define migrations
    const migrations = [

      {
        name: '021_add_product_and_customer_status',
        up: async () => {
          const statements = [
            "ALTER TABLE products ADD COLUMN status VARCHAR(20) DEFAULT 'Aktif';",
            "UPDATE products SET status = 'Aktif' WHERE status IS NULL OR status = '';",
            "ALTER TABLE customers ADD COLUMN status VARCHAR(20) DEFAULT 'Aktif';",
            "UPDATE customers SET status = 'Aktif' WHERE status IS NULL OR status = '';"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('021_add_product_and_customer_status skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '022_add_manual_efatura_recipient_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE e_invoices ADD COLUMN customerId VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN customerTaxNumber VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN customerTaxOffice VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN customerAddress TEXT;",
            "ALTER TABLE e_invoices ADD COLUMN customerCity VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN customerDistrict VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN customerEmail VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN customerPhone VARCHAR(50);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('022_add_manual_efatura_recipient_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '023_add_efatura_return_and_withholding_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE e_invoices ADD COLUMN returnInvoiceNumber VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN returnInvoiceDate VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN withholdingCode VARCHAR(20);",
            "ALTER TABLE e_invoices ADD COLUMN withholdingReason VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN withholdingRate VARCHAR(20);",
            "ALTER TABLE e_invoices ADD COLUMN withholdingAmount DECIMAL(15,2);",
            "ALTER TABLE e_invoices ADD COLUMN payableTaxTotal DECIMAL(15,2);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('023_add_efatura_return_and_withholding_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '024_add_efatura_all_invoice_type_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE e_invoices ADD COLUMN exceptionReason VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN specialBaseCode VARCHAR(20);",
            "ALTER TABLE e_invoices ADD COLUMN specialBaseReason VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN specialBaseAmount DECIMAL(15,2);",
            "ALTER TABLE e_invoices ADD COLUMN specialBaseTaxRate DECIMAL(6,2);",
            "ALTER TABLE e_invoices ADD COLUMN exportRegisteredCode VARCHAR(20);",
            "ALTER TABLE e_invoices ADD COLUMN exportRegisteredReason VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN exportRegisteredDiibNo VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN accommodationTaxRate DECIMAL(6,2);",
            "ALTER TABLE e_invoices ADD COLUMN accommodationTaxAmount DECIMAL(15,2);",
            "ALTER TABLE e_invoices ADD COLUMN sgkInvoiceType VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN sgkPartyCode VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN sgkPartyName VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN sgkDocumentNo VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN invoicePeriodStart VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN invoicePeriodEnd VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN halKunyeNo VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN chargingStationId VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN vehiclePlate VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN pharmaTrackingType VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN pharmaTrackingCode VARCHAR(120);",
            "ALTER TABLE e_invoices ADD COLUMN investmentIncentiveNo VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN investmentIncentiveDate VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN investmentIncentiveCode VARCHAR(20);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('024_add_efatura_all_invoice_type_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '025_add_efatura_supplier_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE e_invoices ADD COLUMN supplierName VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN supplierTaxNumber VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN supplierTaxOffice VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN supplierAddress TEXT;",
            "ALTER TABLE e_invoices ADD COLUMN supplierCity VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN supplierDistrict VARCHAR(100);",
            "ALTER TABLE e_invoices ADD COLUMN supplierPostalZone VARCHAR(20);",
            "ALTER TABLE e_invoices ADD COLUMN supplierPhone VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN supplierEmail VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN supplierFax VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN supplierWebsite VARCHAR(255);",
            "ALTER TABLE e_invoices ADD COLUMN supplierMersisNo VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN supplierTicaretSicilNo VARCHAR(50);",
            "ALTER TABLE e_invoices ADD COLUMN sourceUrn VARCHAR(255);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('025_add_efatura_supplier_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '027_add_ariza_order_link_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE service_tickets ADD COLUMN isConvertedToOrder BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE service_tickets ADD COLUMN convertedOrderId VARCHAR(255);",
            "ALTER TABLE orders ADD COLUMN serviceTicketId VARCHAR(255);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('027_add_ariza_order_link_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '028_add_efatura_currency_conversion_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE e_invoices ADD COLUMN originalCurrency VARCHAR(10);",
            "ALTER TABLE e_invoices ADD COLUMN originalTotal DECIMAL(15,2);",
            "ALTER TABLE e_invoices ADD COLUMN exchangeRateDate VARCHAR(50);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('028_add_efatura_currency_conversion_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '029_add_proposal_currency_and_terms_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE proposals ADD COLUMN currency VARCHAR(10) DEFAULT 'TRY';",
            "ALTER TABLE proposals ADD COLUMN exchangeRate DECIMAL(15,4) DEFAULT 1;",
            "ALTER TABLE proposals ADD COLUMN paymentTerms VARCHAR(500);",
            "ALTER TABLE proposals ADD COLUMN deliveryTerms VARCHAR(500);",
            "ALTER TABLE proposals ADD COLUMN internalNotes JSON;",
            "ALTER TABLE proposals ADD COLUMN convertedOrderId VARCHAR(255);",
            "ALTER TABLE proposals ADD COLUMN updatedAt VARCHAR(64);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('029_add_proposal_currency_and_terms_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '030_add_tenant_contact_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE tenants ADD COLUMN phone VARCHAR(50);",
            "ALTER TABLE tenants ADD COLUMN city VARCHAR(100);",
            "ALTER TABLE tenants ADD COLUMN district VARCHAR(100);",
            "ALTER TABLE tenants ADD COLUMN address TEXT;",
            "ALTER TABLE tenants ADD COLUMN taxOffice VARCHAR(150);"
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('030_add_tenant_contact_columns skipped:', e?.message);
              }
            }
          }
        }
      },
      {
        name: '032_relax_enums_and_user_username_index',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE tenants MODIFY COLUMN package VARCHAR(100) DEFAULT 'Yıllık';",
            "ALTER TABLE tenants MODIFY COLUMN status VARCHAR(50) DEFAULT 'Bekliyor';",
            "ALTER TABLE users MODIFY COLUMN role VARCHAR(50) DEFAULT 'Kullanıcı';",
            "ALTER TABLE users MODIFY COLUMN status VARCHAR(50) DEFAULT 'Aktif';",
            "ALTER TABLE cash_transactions MODIFY COLUMN type VARCHAR(50);",
            "ALTER TABLE personnel MODIFY COLUMN employmentStatus VARCHAR(50);",
            "ALTER TABLE personnel_records MODIFY COLUMN type VARCHAR(50);",
            "ALTER TABLE email_logs MODIFY COLUMN status VARCHAR(50);"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146 && e?.code !== 'ER_BAD_FIELD_ERROR' && e?.errno !== 1054) {
                console.warn('032_relax_enums_and_user_username_index alter skipped:', e?.message);
              }
            }
          }
          // Drop single-column global UNIQUE index on users(username) so multiple tenants can share usernames like 'admin'
          try {
            const [idxRows]: any = await client.query('SHOW INDEX FROM users');
            if (Array.isArray(idxRows)) {
              const colsByKey = new Map<string, { nonUnique: number; cols: string[] }>();
              for (const r of idxRows) {
                const keyName = String(r.Key_name || '');
                if (!keyName || keyName === 'PRIMARY') continue;
                const entry = colsByKey.get(keyName) || { nonUnique: Number(r.Non_unique), cols: [] };
                entry.cols.push(String(r.Column_name || '').toLowerCase());
                colsByKey.set(keyName, entry);
              }
              for (const [keyName, info] of colsByKey.entries()) {
                if (info.nonUnique === 0 && info.cols.length === 1 && info.cols[0] === 'username' && isValidSqlIdentifier(keyName)) {
                  try {
                    await client.query(`ALTER TABLE users DROP INDEX \`${keyName}\``);
                  } catch (dropErr: any) {
                    console.warn(`Could not drop global users username index ${keyName}:`, dropErr?.message);
                  }
                }
              }
            }
            try {
              await client.query('CREATE INDEX idx_users_vkn_username ON users (vkn, username)');
            } catch (idxErr: any) {
              if (idxErr?.errno !== 1061 && idxErr?.code !== 'ER_DUP_KEYNAME') {
                console.warn('idx_users_vkn_username creation skipped:', idxErr?.message);
              }
            }
          } catch (e: any) {
            if (e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
              console.warn('032_relax_enums_and_user_username_index index check skipped:', e?.message);
            }
          }
        }
      },
      {
        name: '033_add_settings_bank_iban_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE settings ADD COLUMN bankName VARCHAR(255);",
            "ALTER TABLE settings ADD COLUMN iban VARCHAR(100);",
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('033_add_settings_bank_iban_columns skipped:', e?.message);
              }
            }
          }
        }
      },

      {
        name: '020_add_verification_logs_and_tenant_columns',
        up: async () => {
          const statements = [
            "ALTER TABLE tenants ADD COLUMN verificationCode VARCHAR(20);",
            "ALTER TABLE tenants ADD COLUMN verifiedEmail VARCHAR(255);",
            "ALTER TABLE tenants ADD COLUMN emailVerifiedAt DATETIME;",
            `CREATE TABLE IF NOT EXISTS verification_logs (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50),
              tenantName VARCHAR(255),
              email VARCHAR(255) NOT NULL,
              code VARCHAR(20),
              action VARCHAR(100) NOT NULL,
              status VARCHAR(50) NOT NULL,
              ipAddress VARCHAR(100),
              details TEXT,
              date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('020_add_verification_logs_and_tenant_columns skipped:', e?.message);
              }
            }
          }
        }
      },

      {
        name: '019_add_invoice_template_config',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE settings ADD COLUMN invoiceTemplate_config LONGTEXT;",
            "ALTER TABLE settings ADD COLUMN invoiceTemplate_stamp LONGTEXT;",
            "ALTER TABLE settings ADD COLUMN invoiceTemplate_logoUrl LONGTEXT;",
            "ALTER TABLE settings ADD COLUMN invoiceTemplate_banks LONGTEXT;",
            "ALTER TABLE settings ADD COLUMN invoiceTemplate_layoutOrder VARCHAR(255);"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('019_add_invoice_template_config skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '018_add_iletimerkezi_sms_columns',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE settings ADD COLUMN sms_api_key VARCHAR(255);",
            "ALTER TABLE settings ADD COLUMN sms_api_hash VARCHAR(255);",
            "ALTER TABLE settings ADD COLUMN sms_sender_id VARCHAR(50);",
            "ALTER TABLE settings ADD COLUMN sms_iys VARCHAR(10) DEFAULT '0';",
            "ALTER TABLE settings ADD COLUMN sms_iys_list VARCHAR(20) DEFAULT 'BIREYSEL';"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('018_add_iletimerkezi_sms_columns skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '017_ensure_customers_columns',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE customers ADD COLUMN customerType VARCHAR(50);",
            "ALTER TABLE customers ADD COLUMN type VARCHAR(50) DEFAULT 'Alıcı';",
            "ALTER TABLE customers ADD COLUMN city VARCHAR(255);",
            "ALTER TABLE customers ADD COLUMN district VARCHAR(255);",
            "ALTER TABLE customers ADD COLUMN iban VARCHAR(255);",
            "ALTER TABLE customers ADD COLUMN balance DECIMAL(15,2) DEFAULT 0;",
            "ALTER TABLE customers ADD COLUMN status VARCHAR(50) DEFAULT 'Aktif';",
            "ALTER TABLE customers ADD COLUMN assignedUser VARCHAR(255);",
            "ALTER TABLE customers ADD COLUMN installments LONGTEXT;",
            "ALTER TABLE customers ADD COLUMN efaturaType VARCHAR(100);",
            "ALTER TABLE customers ADD COLUMN efaturaScenario VARCHAR(100);",
            "ALTER TABLE customers ADD COLUMN efaturaInvoiceType VARCHAR(100);",
            "ALTER TABLE customers ADD COLUMN isLead BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE customers ADD COLUMN leadStatus VARCHAR(100);",
            "ALTER TABLE customers ADD COLUMN notes TEXT;",
            "ALTER TABLE customers ADD COLUMN customerGroup VARCHAR(100);",
            "ALTER TABLE customers ADD COLUMN riskLimit DECIMAL(15,2);",
            "ALTER TABLE customers ADD COLUMN tcNo VARCHAR(50);",
            "UPDATE customers SET type = 'Alıcı' WHERE type IS NULL OR type = '';"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('017_ensure_customers_columns skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '016_add_thermal_printer_integration_columns',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE settings ADD COLUMN earsiv80_title VARCHAR(120) DEFAULT 'E-ARŞİV FATURA';",
            "ALTER TABLE settings ADD COLUMN earsiv80_subtitle VARCHAR(200) DEFAULT 'GİB ELEKTRONİK ARŞİV FATURA BİLGİ FİŞİ';",
            "ALTER TABLE settings ADD COLUMN earsiv80_show_qr BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN earsiv80_show_ettn BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN earsiv80_show_kdv_breakdown BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN earsiv80_show_words_total BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN earsiv80_show_waybill_note BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN earsiv80_legal_note TEXT;",
            "ALTER TABLE settings ADD COLUMN earsiv80_footer_text TEXT;",
            "ALTER TABLE settings ADD COLUMN printer_connection_type VARCHAR(30) DEFAULT 'browser';",
            "ALTER TABLE settings ADD COLUMN printer_usb_device_name VARCHAR(200);",
            "ALTER TABLE settings ADD COLUMN printer_usb_vendor_id VARCHAR(20);",
            "ALTER TABLE settings ADD COLUMN printer_usb_product_id VARCHAR(20);",
            "ALTER TABLE settings ADD COLUMN printer_network_ip VARCHAR(120);",
            "ALTER TABLE settings ADD COLUMN printer_network_port INT DEFAULT 9100;",
            "ALTER TABLE settings ADD COLUMN printer_char_width INT DEFAULT 48;",
            "ALTER TABLE settings ADD COLUMN printer_codepage VARCHAR(20) DEFAULT 'CP857';",
            "ALTER TABLE settings ADD COLUMN printer_auto_cut BOOLEAN DEFAULT TRUE;",
            "ALTER TABLE settings ADD COLUMN printer_open_drawer BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE settings ADD COLUMN printer_copies INT DEFAULT 1;",
            "ALTER TABLE settings ADD COLUMN printer_auto_print_pos BOOLEAN DEFAULT TRUE;"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('016_add_thermal_printer_integration_columns skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '015_add_sales_document_mode_columns',
        up: async () => {
          const alterStatements = [
            "ALTER TABLE settings ADD COLUMN sales_document_mode VARCHAR(30) DEFAULT 'bilgi_fisi';",
            "ALTER TABLE settings ADD COLUMN sales_earsiv_confirmed_at VARCHAR(60);"
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('015_add_sales_document_mode_columns skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '026_fix_reconciliations_schema',
        up: async () => {
          try {
            const [fkRows]: any = await client.query(
              `SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
               WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reconciliations'
                 AND REFERENCED_TABLE_NAME IS NOT NULL`
            );
            for (const fk of fkRows || []) {
              const fkName = String(fk.CONSTRAINT_NAME || '').replace(/[^a-zA-Z0-9_]/g, '');
              if (fkName) {
                try {
                  await client.query(`ALTER TABLE reconciliations DROP FOREIGN KEY \`${fkName}\``);
                } catch {}
              }
            }
          } catch {}

          const alterStatements = [
            'ALTER TABLE reconciliations MODIFY COLUMN date VARCHAR(255);',
            'ALTER TABLE reconciliations MODIFY COLUMN balanceType VARCHAR(50);',
            'ALTER TABLE reconciliations MODIFY COLUMN status VARCHAR(50);',
            'ALTER TABLE reconciliations MODIFY COLUMN emailSentAt VARCHAR(255);',
            'ALTER TABLE reconciliations MODIFY COLUMN respondedAt VARCHAR(255);',
            'ALTER TABLE reconciliations ADD COLUMN customerEmail VARCHAR(255);',
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (
                e?.code !== 'ER_DUP_FIELDNAME' &&
                e?.errno !== 1060 &&
                e?.code !== 'ER_NO_SUCH_TABLE' &&
                e?.errno !== 1146
              ) {
                console.warn('026_fix_reconciliations_schema skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '025_create_bank_excel_reconciliation_tables',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS bank_excel_imports (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              fileName VARCHAR(255) NOT NULL,
              bankName VARCHAR(120),
              iban VARCHAR(40),
              bankAccountId VARCHAR(100),
              currency VARCHAR(12) DEFAULT 'TRY',
              totalRows INT DEFAULT 0,
              importedCount INT DEFAULT 0,
              matchedCount INT DEFAULT 0,
              matchedCariCount INT DEFAULT 0,
              totalInflow DECIMAL(15,2) DEFAULT 0,
              totalOutflow DECIMAL(15,2) DEFAULT 0,
              openingBalance DECIMAL(15,2) NULL,
              closingBalance DECIMAL(15,2) NULL,
              balanceVariance DECIMAL(15,2) NULL,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX idx_bx_imp_vkn_created (vkn, createdAt)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS bank_excel_transactions (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              importId VARCHAR(100) NOT NULL,
              fingerprint VARCHAR(64) NOT NULL,
              bankAccountId VARCHAR(100),
              cashTransactionId VARCHAR(100),
              customerId VARCHAR(100),
              txDate VARCHAR(20),
              direction VARCHAR(20),
              amount DECIMAL(15,2) DEFAULT 0,
              category VARCHAR(80),
              reference VARCHAR(120),
              description TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uniq_bx_tx_vkn_fp (vkn, fingerprint),
              INDEX idx_bx_tx_vkn_date (vkn, txDate)
            )
          `);
        }
      },

      {
        name: '024_create_registration_otps_table',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS registration_otps (
              email VARCHAR(255) PRIMARY KEY,
              vkn VARCHAR(50),
              codeSalt VARCHAR(64) NOT NULL,
              codeHash VARCHAR(128) NOT NULL,
              expiresAt BIGINT NOT NULL,
              createdAt BIGINT NOT NULL,
              lastSentAt BIGINT NOT NULL,
              attempts INT DEFAULT 0,
              maxAttempts INT DEFAULT 5,
              consumedAt BIGINT NULL,
              INDEX idx_reg_otp_expires (expiresAt)
            )
          `);
        }
      },

      {
        name: '023_create_enpara_mt940_tables',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS enpara_mt940_config (
              vkn VARCHAR(50) PRIMARY KEY,
              enabled BOOLEAN DEFAULT FALSE,
              customerNo VARCHAR(100),
              institutionCode VARCHAR(100),
              username VARCHAR(150),
              password TEXT,
              defaultIban VARCHAR(40),
              defaultBankAccountId VARCHAR(100),
              endpointUrl VARCHAR(500),
              autoSyncBalance BOOLEAN DEFAULT TRUE,
              autoMatchCustomers BOOLEAN DEFAULT TRUE,
              lastSyncAt VARCHAR(50),
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS enpara_mt940_imports (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              source VARCHAR(30) NOT NULL DEFAULT 'file',
              fileName VARCHAR(255),
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              statementNo VARCHAR(80),
              openingBalance DECIMAL(15,2) NULL,
              closingBalance DECIMAL(15,2) NULL,
              totalRows INT DEFAULT 0,
              importedCount INT DEFAULT 0,
              skippedCount INT DEFAULT 0,
              totalInflow DECIMAL(15,2) DEFAULT 0,
              totalOutflow DECIMAL(15,2) DEFAULT 0,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX idx_enp_imp_vkn_created (vkn, createdAt)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS enpara_mt940_transactions (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              importId VARCHAR(100) NOT NULL,
              fingerprint VARCHAR(64) NOT NULL,
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              cashTransactionId VARCHAR(100),
              customerId VARCHAR(100),
              valueDate VARCHAR(20),
              direction VARCHAR(20),
              amount DECIMAL(15,2) DEFAULT 0,
              category VARCHAR(80),
              channel VARCHAR(40),
              bankRef VARCHAR(120),
              narrative TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uniq_enp_tx_vkn_fp (vkn, fingerprint),
              INDEX idx_enp_tx_vkn_date (vkn, valueDate)
            )
          `);
        }
      },

      {
        name: '014_create_vakif_katilim_mt940_tables',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_config (
              vkn VARCHAR(50) PRIMARY KEY,
              enabled BOOLEAN DEFAULT FALSE,
              customerNo VARCHAR(100),
              institutionCode VARCHAR(100),
              username VARCHAR(150),
              password TEXT,
              defaultIban VARCHAR(40),
              defaultBankAccountId VARCHAR(100),
              endpointUrl VARCHAR(500),
              autoSyncBalance BOOLEAN DEFAULT TRUE,
              autoMatchCustomers BOOLEAN DEFAULT TRUE,
              lastSyncAt VARCHAR(50),
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_imports (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              source VARCHAR(30) NOT NULL DEFAULT 'file',
              fileName VARCHAR(255),
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              statementNo VARCHAR(80),
              openingBalance DECIMAL(15,2) NULL,
              closingBalance DECIMAL(15,2) NULL,
              totalRows INT DEFAULT 0,
              importedCount INT DEFAULT 0,
              skippedCount INT DEFAULT 0,
              totalInflow DECIMAL(15,2) DEFAULT 0,
              totalOutflow DECIMAL(15,2) DEFAULT 0,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX idx_vk_imp_vkn_created (vkn, createdAt)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_transactions (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              importId VARCHAR(100) NOT NULL,
              fingerprint VARCHAR(64) NOT NULL,
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              cashTransactionId VARCHAR(100),
              customerId VARCHAR(100),
              valueDate VARCHAR(20),
              direction VARCHAR(20),
              amount DECIMAL(15,2) DEFAULT 0,
              category VARCHAR(80),
              channel VARCHAR(40),
              bankRef VARCHAR(120),
              narrative TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uniq_vk_tx_vkn_fp (vkn, fingerprint),
              INDEX idx_vk_tx_vkn_date (vkn, valueDate)
            )
          `);
        }
      },

      {
        name: '013_create_ziraat_mt940_tables',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS ziraat_mt940_config (
              vkn VARCHAR(50) PRIMARY KEY,
              enabled BOOLEAN DEFAULT FALSE,
              customerNo VARCHAR(100),
              institutionCode VARCHAR(100),
              username VARCHAR(150),
              password TEXT,
              defaultIban VARCHAR(40),
              defaultBankAccountId VARCHAR(100),
              endpointUrl VARCHAR(500),
              autoSyncBalance BOOLEAN DEFAULT TRUE,
              autoMatchCustomers BOOLEAN DEFAULT TRUE,
              lastSyncAt VARCHAR(50),
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS ziraat_mt940_imports (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              source VARCHAR(30) NOT NULL DEFAULT 'file',
              fileName VARCHAR(255),
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              statementNo VARCHAR(80),
              openingBalance DECIMAL(15,2) NULL,
              closingBalance DECIMAL(15,2) NULL,
              totalRows INT DEFAULT 0,
              importedCount INT DEFAULT 0,
              skippedCount INT DEFAULT 0,
              totalInflow DECIMAL(15,2) DEFAULT 0,
              totalOutflow DECIMAL(15,2) DEFAULT 0,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX idx_ziraat_imp_vkn_created (vkn, createdAt)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS ziraat_mt940_transactions (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              importId VARCHAR(100) NOT NULL,
              fingerprint VARCHAR(64) NOT NULL,
              accountIban VARCHAR(40),
              bankAccountId VARCHAR(100),
              cashTransactionId VARCHAR(100),
              customerId VARCHAR(100),
              valueDate VARCHAR(20),
              direction VARCHAR(20),
              amount DECIMAL(15,2) DEFAULT 0,
              category VARCHAR(80),
              channel VARCHAR(40),
              bankRef VARCHAR(120),
              narrative TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uniq_ziraat_tx_vkn_fp (vkn, fingerprint),
              INDEX idx_ziraat_tx_vkn_date (vkn, valueDate)
            )
          `);
        }
      },

      {
        name: '012_create_whatsapp_business_tables',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS whatsapp_config (
              vkn VARCHAR(50) PRIMARY KEY,
              enabled BOOLEAN DEFAULT FALSE,
              phoneNumberId VARCHAR(100),
              businessAccountId VARCHAR(100),
              displayPhone VARCHAR(50),
              businessName VARCHAR(255),
              accessToken TEXT,
              verifyToken VARCHAR(255),
              appSecret VARCHAR(255),
              apiVersion VARCHAR(20) DEFAULT 'v21.0',
              defaultCountryCode VARCHAR(10) DEFAULT '90',
              autoSendMutabakat BOOLEAN DEFAULT FALSE,
              autoSendTeklif BOOLEAN DEFAULT FALSE,
              autoSendAriza BOOLEAN DEFAULT FALSE,
              autoSendCari BOOLEAN DEFAULT FALSE,
              autoSendPersonel BOOLEAN DEFAULT FALSE,
              templatesJson LONGTEXT,
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS whatsapp_messages (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              direction VARCHAR(20) NOT NULL DEFAULT 'outbound',
              module VARCHAR(40) NOT NULL DEFAULT 'genel',
              entityId VARCHAR(120),
              recipientName VARCHAR(255),
              phone VARCHAR(40) NOT NULL,
              messageType VARCHAR(30) NOT NULL DEFAULT 'text',
              templateName VARCHAR(120),
              body TEXT,
              status VARCHAR(30) NOT NULL DEFAULT 'queued',
              waMessageId VARCHAR(180),
              errorMessage TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX idx_wa_msg_vkn_created (vkn, createdAt),
              INDEX idx_wa_msg_wamid (waMessageId),
              INDEX idx_wa_msg_module (vkn, module)
            )
          `);
        }
      },

      {
        name: '011_create_e_invoice_queue_table',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS e_invoice_queue (
              id VARCHAR(100) PRIMARY KEY,
              vkn VARCHAR(50) NOT NULL,
              invoiceId VARCHAR(120) NOT NULL,
              orderId VARCHAR(120),
              customerName VARCHAR(255),
              channel VARCHAR(30) DEFAULT 'AUTO',
              amount DECIMAL(15,2) DEFAULT 0,
              currency VARCHAR(15) DEFAULT 'TRY',
              status VARCHAR(30) NOT NULL DEFAULT 'pending',
              attempts INT NOT NULL DEFAULT 0,
              maxAttempts INT NOT NULL DEFAULT 3,
              lastError TEXT,
              officialDocumentId VARCHAR(120),
              officialUuid VARCHAR(120),
              payloadJson LONGTEXT,
              nextRetryAt DATETIME NULL,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
              updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX idx_eiq_vkn_status (vkn, status),
              INDEX idx_eiq_status_retry (status, nextRetryAt)
            )
          `);
          try {
            await client.query('ALTER TABLE settings ADD COLUMN efatura_auto_queue BOOLEAN DEFAULT FALSE;');
          } catch (e: any) {
            if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
              console.warn('011_create_e_invoice_queue_table alter skipped:', e?.message);
            }
          }
        }
      },

      {
        name: '010_add_kolayentegrasyon_columns',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE settings ADD COLUMN efatura_gb_alias VARCHAR(255);',
            'ALTER TABLE settings ADD COLUMN efatura_pk_alias VARCHAR(255);',
            'ALTER TABLE settings ADD COLUMN efatura_auto_number BOOLEAN DEFAULT TRUE;',
            'ALTER TABLE settings ADD COLUMN prefix_efatura VARCHAR(20);',
            'ALTER TABLE settings ADD COLUMN next_efatura_id INT DEFAULT 1;',
            'ALTER TABLE settings ADD COLUMN prefix_earsiv VARCHAR(20);',
            'ALTER TABLE settings ADD COLUMN next_earsiv_id INT DEFAULT 1;',
            'ALTER TABLE e_invoices ADD COLUMN gibStatusCode VARCHAR(50);',
            'ALTER TABLE e_invoices ADD COLUMN gibStatusExplanation TEXT;',
            'ALTER TABLE e_invoices ADD COLUMN envelopeUUID VARCHAR(255);',
            'ALTER TABLE e_invoices ADD COLUMN destinationUrn VARCHAR(255);',
            'ALTER TABLE e_invoices ADD COLUMN responseCode VARCHAR(50);'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('010_add_kolayentegrasyon_columns skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '009_fix_efatura_and_transactions_schema',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE customer_transactions MODIFY COLUMN type VARCHAR(50);',
            'ALTER TABLE customer_transactions ADD COLUMN documentNo VARCHAR(255);',
            'ALTER TABLE e_invoices MODIFY COLUMN status VARCHAR(50) DEFAULT \'Taslak\';',
            'ALTER TABLE e_invoices MODIFY COLUMN date VARCHAR(100);',
            'ALTER TABLE e_invoices ADD COLUMN invoiceType VARCHAR(50);',
            'ALTER TABLE e_invoices ADD COLUMN currency VARCHAR(20);',
            'ALTER TABLE e_invoices ADD COLUMN exchangeRate DECIMAL(15,4);',
            'ALTER TABLE e_invoices ADD COLUMN exceptionCode VARCHAR(50);',
            'ALTER TABLE e_invoices ADD COLUMN items LONGTEXT;',
            'ALTER TABLE e_invoices ADD COLUMN xmlContent LONGTEXT;',
            'ALTER TABLE e_invoices ADD COLUMN isProcessed BOOLEAN DEFAULT FALSE;',
            'ALTER TABLE e_invoices ADD COLUMN supplierTaxNumber VARCHAR(50);',
            'ALTER TABLE e_invoices ADD COLUMN supplierTaxOffice VARCHAR(255);',
            'ALTER TABLE e_invoices ADD COLUMN subTotal DECIMAL(15,2);',
            'ALTER TABLE e_invoices ADD COLUMN taxTotal DECIMAL(15,2);',
            'ALTER TABLE e_invoices ADD COLUMN total DECIMAL(15,2);',
            'ALTER TABLE e_invoices ADD COLUMN dueDate VARCHAR(50);',
            'ALTER TABLE e_invoices ADD COLUMN uuid VARCHAR(255);',
            'ALTER TABLE e_invoices ADD COLUMN note TEXT;',
            'ALTER TABLE e_invoices ADD COLUMN notes TEXT;',
            'ALTER TABLE e_invoices ADD COLUMN warehouseName VARCHAR(255);',
            'ALTER TABLE reminder_notes ADD COLUMN notificationTime VARCHAR(50);',
            'ALTER TABLE reminder_notes ADD COLUMN amount DECIMAL(15,2);'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('009_fix_efatura_and_transactions_schema skipped:', e?.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '008_add_vkn_indexes',
        up: async () => {
          const indexedTables = [
            'users', 'customers', 'products', 'categories', 'brands', 'warehouses',
            'stock_transfers', 'customer_transactions', 'cash_transactions', 'orders',
            'proposals', 'personnel', 'e_invoices', 'service_tickets', 'reconciliations',
            'reminder_notes', 'documents', 'bank_accounts', 'notifications', 'cheque_notes',
            'boms', 'work_orders', 'waybills', 'email_logs'
          ];
          for (const tbl of indexedTables) {
            try {
              await client.query(`CREATE INDEX idx_${tbl}_vkn ON \`${tbl}\` (vkn)`);
            } catch (e: any) {
              // Ignore duplicate key name (1061) or missing table (1146)
              if (e?.errno !== 1061 && e?.errno !== 1146 && e?.code !== 'ER_DUP_KEYNAME' && e?.code !== 'ER_NO_SUCH_TABLE') {
                console.warn(`Index creation skipped for ${tbl}:`, e?.message || e);
              }
            }
          }
        }
      },

      {
        name: '007_add_new_fields_for_expenses_and_prices',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE products ADD COLUMN unit VARCHAR(50) DEFAULT \'Adet\';',
            'ALTER TABLE products ADD COLUMN supplierPrice DECIMAL(15,2);',
            'ALTER TABLE cash_transactions ADD COLUMN personnelId VARCHAR(255);',
            'ALTER TABLE cash_transactions ADD COLUMN accountId VARCHAR(255);'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e) {
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 007_add_new_fields:', e.message, '->', stmt);
              }
            }
          }
        }
      },

      {
        name: '001_initial_schema',
        up: async () => {
          const schemaSql = fs.readFileSync('esila_ticari_schema.sql', 'utf8');
          const statements = schemaSql.split(';').filter((s: string) => s.trim().length > 0);
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              console.error('Error executing statement in 001_initial_schema:', stmt.substring(0, 100), '...', e.message);
            }
          }
        }
      },
      {
        name: '002_add_missing_columns',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE settings ADD COLUMN plumbingChecklistTemplate JSON;',
            'ALTER TABLE tenants ADD COLUMN isEsilaCustomer BOOLEAN DEFAULT FALSE;',
            'ALTER TABLE customers ADD COLUMN customerType VARCHAR(50);',
            'ALTER TABLE customers MODIFY COLUMN type VARCHAR(50);',
            'ALTER TABLE customers ADD COLUMN city VARCHAR(255);',
            'ALTER TABLE customers ADD COLUMN district VARCHAR(255);',
            'ALTER TABLE customers ADD COLUMN iban VARCHAR(255);',
            'ALTER TABLE customers ADD COLUMN balance DECIMAL(15,2) DEFAULT 0;',
            'ALTER TABLE customers ADD COLUMN status VARCHAR(50) DEFAULT "Aktif";',
            'ALTER TABLE personnel ADD COLUMN fixtures JSON;',
            'ALTER TABLE orders ADD COLUMN subTotal DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN taxTotal DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN total DECIMAL(15,2);',
            'ALTER TABLE proposals ADD COLUMN discountTotal DECIMAL(15,2);',
            'ALTER TABLE proposals ADD COLUMN notes TEXT;',
            'ALTER TABLE proposals ADD COLUMN isConvertedToOrder BOOLEAN DEFAULT FALSE;',
            'ALTER TABLE proposals MODIFY COLUMN status VARCHAR(50);',
            'ALTER TABLE cash_transactions ADD COLUMN customerId VARCHAR(255);',
            'ALTER TABLE service_tickets ADD COLUMN plumbingChecklist JSON;',
            'ALTER TABLE service_tickets ADD COLUMN nextMaintenanceDate DATETIME;',
            'ALTER TABLE service_tickets ADD COLUMN maintenancePeriodMonths INT;',
            'ALTER TABLE service_tickets ADD COLUMN maintenanceReminderSent BOOLEAN DEFAULT FALSE;'
          ];

          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              // Ignore duplicate column errors, throw otherwise
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 002_add_missing_columns:', e.message, '->', stmt);
              }
            }
          }
        }
      },
      {
        name: '003_add_order_cargo_columns',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE orders ADD COLUMN cargoProvider VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN cargoTrackingNumber VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN cargoBarcodeUrl VARCHAR(1000);',
            'ALTER TABLE orders ADD COLUMN currency VARCHAR(50);',
            'ALTER TABLE orders ADD COLUMN exchangeRate DECIMAL(15,4);',
            'ALTER TABLE orders ADD COLUMN proposalId VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN notes TEXT;',
            'ALTER TABLE orders MODIFY COLUMN status VARCHAR(50) DEFAULT "Bekliyor";'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 003_add_order_cargo_columns:', e.message, '->', stmt);
              }
            }
          }
        }
      },
      {
        name: '004_ensure_json_items',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE orders ADD COLUMN items JSON;',
            'ALTER TABLE proposals ADD COLUMN items JSON;',
            'ALTER TABLE purchase_requests ADD COLUMN items JSON;',
            'ALTER TABLE suspended_carts ADD COLUMN items JSON;'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 004_ensure_json_items:', e.message, '->', stmt);
              }
            }
          }
        }
      },
      {
        name: '005_recreate_orders_table',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS orders (
                vkn VARCHAR(50),
                id VARCHAR(255) PRIMARY KEY,
                customerId VARCHAR(255),
                customerName VARCHAR(255),
                date DATETIME,
                status VARCHAR(50) DEFAULT 'Bekliyor',
                totalVolume DECIMAL(15,2),
                totalWeight DECIMAL(15,2),
                totalAmount DECIMAL(15,2),
                subTotal DECIMAL(15,2),
                taxTotal DECIMAL(15,2),
                total DECIMAL(15,2),
                currency VARCHAR(50),
                exchangeRate DECIMAL(15,4),
                proposalId VARCHAR(255),
                notes TEXT,
                cargoProvider VARCHAR(255),
                cargoTrackingNumber VARCHAR(255),
                cargoBarcodeUrl VARCHAR(1000),
                items JSON
            )
          `);
          const safeOrderColumns = [
            'ALTER TABLE orders ADD COLUMN totalVolume DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN totalWeight DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN totalAmount DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN subTotal DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN taxTotal DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN total DECIMAL(15,2);',
            'ALTER TABLE orders ADD COLUMN currency VARCHAR(50);',
            'ALTER TABLE orders ADD COLUMN exchangeRate DECIMAL(15,4);',
            'ALTER TABLE orders ADD COLUMN proposalId VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN notes TEXT;',
            'ALTER TABLE orders ADD COLUMN cargoProvider VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN cargoTrackingNumber VARCHAR(255);',
            'ALTER TABLE orders ADD COLUMN cargoBarcodeUrl VARCHAR(1000);',
            'ALTER TABLE orders ADD COLUMN items JSON;'
          ];
          for (const stmt of safeOrderColumns) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 005_recreate_orders_table:', e.message);
              }
            }
          }
        }
      },
      {
        name: '006_add_reminder_settings',
        up: async () => {
          const alterStatements = [
            'ALTER TABLE settings ADD COLUMN reminder_3_days_before BOOLEAN DEFAULT TRUE;',
            'ALTER TABLE settings ADD COLUMN reminder_1_day_before BOOLEAN DEFAULT TRUE;',
            'ALTER TABLE settings ADD COLUMN reminder_overdue BOOLEAN DEFAULT TRUE;'
          ];
          for (const stmt of alterStatements) {
            try {
              await client.query(stmt);
            } catch (e) {
              if (e.code !== 'ER_DUP_FIELDNAME') {
                console.error('Error in 006_add_reminder_settings:', e.message, '->', stmt);
              }
            }
          }
        }
      },
      {
        name: '007_add_product_image_column',
        up: async () => {
          const stmt = 'ALTER TABLE products ADD COLUMN image LONGTEXT;';
          try {
            await client.query(stmt);
          } catch (e: any) {
            if (e.code !== 'ER_DUP_FIELDNAME') {
              console.error('Error in 007_add_product_image_column:', e.message, '->', stmt);
            }
          }
        }
      },
      {
        name: '031_add_missing_tables_and_product_columns',
        up: async () => {
          await client.query(`
            CREATE TABLE IF NOT EXISTS payroll_approvals (
              vkn VARCHAR(50),
              id VARCHAR(255) PRIMARY KEY,
              month VARCHAR(20),
              status VARCHAR(50) DEFAULT 'Taslak',
              approvedAt VARCHAR(50),
              approvedBy VARCHAR(255),
              INDEX idx_payroll_approvals_vkn (vkn)
            )
          `);
          await client.query(`
            CREATE TABLE IF NOT EXISTS e_producer_receipts (
              vkn VARCHAR(50),
              id VARCHAR(255) PRIMARY KEY,
              uuid VARCHAR(100),
              customerId VARCHAR(255),
              producerName VARCHAR(255),
              producerTaxNumber VARCHAR(50),
              producerTaxOffice VARCHAR(150),
              producerAddress TEXT,
              producerCity VARCHAR(100),
              producerDistrict VARCHAR(100),
              producerPostalZone VARCHAR(20),
              producerPhone VARCHAR(50),
              producerEmail VARCHAR(150),
              date VARCHAR(50),
              issueTime VARCHAR(20),
              deliveryDate VARCHAR(50),
              sendingType VARCHAR(20) DEFAULT 'ELEKTRONIK',
              currency VARCHAR(10) DEFAULT 'TRY',
              exchangeRate DECIMAL(15,6) DEFAULT 1,
              items JSON,
              grossTotal DECIMAL(15,2) DEFAULT 0,
              gvStopajTotal DECIMAL(15,2) DEFAULT 0,
              sgkTotal DECIMAL(15,2) DEFAULT 0,
              borsaTotal DECIMAL(15,2) DEFAULT 0,
              meraTotal DECIMAL(15,2) DEFAULT 0,
              deductionTotal DECIMAL(15,2) DEFAULT 0,
              netPayable DECIMAL(15,2) DEFAULT 0,
              status VARCHAR(50) DEFAULT 'Taslak',
              gibStatusCode VARCHAR(50),
              gibStatusDescription TEXT,
              cancelReason TEXT,
              warehouseName VARCHAR(150),
              isStockProcessed BOOLEAN DEFAULT FALSE,
              purchaseRefNo VARCHAR(100),
              paymentMethod VARCHAR(50),
              paymentAccountId VARCHAR(100),
              isPurchaseRecorded BOOLEAN DEFAULT FALSE,
              isCariProcessed BOOLEAN DEFAULT FALSE,
              isPaymentProcessed BOOLEAN DEFAULT FALSE,
              importBatchId VARCHAR(100),
              notes TEXT,
              xmlContent LONGTEXT,
              createdAt VARCHAR(50),
              updatedAt VARCHAR(50),
              INDEX idx_e_producer_receipts_vkn (vkn)
            )
          `);

          const statements = [
            "ALTER TABLE products ADD COLUMN subCategory VARCHAR(255);",
            "ALTER TABLE products ADD COLUMN aisle VARCHAR(100);",
            "ALTER TABLE products ADD COLUMN shelf VARCHAR(100);",
            "ALTER TABLE products ADD COLUMN variants JSON;",
            "ALTER TABLE products ADD COLUMN serials JSON;",
            "ALTER TABLE products ADD COLUMN minStock DECIMAL(15,2) DEFAULT 0;",
            "ALTER TABLE products ADD COLUMN currency VARCHAR(15) DEFAULT 'TRY';",
            "ALTER TABLE products ADD COLUMN hasSerialTracking BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE products ADD COLUMN hasLotTracking BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE products ADD COLUMN hasExpirationTracking BOOLEAN DEFAULT FALSE;",
            "ALTER TABLE e_despatches ADD COLUMN warehouseReceiptLines JSON;",
            "ALTER TABLE e_despatches ADD COLUMN isStockProcessed BOOLEAN DEFAULT FALSE;",
          ];
          for (const stmt of statements) {
            try {
              await client.query(stmt);
            } catch (e: any) {
              if (e?.code !== 'ER_DUP_FIELDNAME' && e?.errno !== 1060 && e?.code !== 'ER_NO_SUCH_TABLE' && e?.errno !== 1146) {
                console.warn('031_add_missing_tables_and_product_columns skipped:', e?.message);
              }
            }
          }
        }
      }
    ];

    // Sort migrations chronologically (001_initial_schema MUST run before all 002+ ALTER TABLE migrations)
    const orderedMigrations = [...migrations].sort((a, b) => {
      const numA = parseInt(a.name.split('_')[0], 10);
      const numB = parseInt(b.name.split('_')[0], 10);
      const safeA = Number.isFinite(numA) ? numA : 9999;
      const safeB = Number.isFinite(numB) ? numB : 9999;
      if (safeA !== safeB) return safeA - safeB;
      return a.name.localeCompare(b.name);
    });

    // 4. Execute pending migrations in chronological order
    for (const migration of orderedMigrations) {
      if (!executedMigrations.has(migration.name)) {
        console.log(`Running migration: ${migration.name}`);
        try {
          await migration.up();
          await client.query('INSERT IGNORE INTO _migrations (name) VALUES (?)', [migration.name]);
          console.log(`Migration completed: ${migration.name}`);
        } catch (error: any) {
          console.error(`Migration failed: ${migration.name}`, error?.message || error);
          // Only abort & fail over on actual MySQL connection errors; NEVER disable MySQL for non-fatal schema warnings
          if (isMysqlFailoverError(error)) {
            throw error;
          }
        }
      }
    }

    /*
    await client.query(`
      CREATE TABLE IF NOT EXISTS warehouses (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255),
        address TEXT,
        capacity INTEGER
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS categories (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255),
        sub_categories JSON
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        code VARCHAR(255),
        name VARCHAR(255),
        price REAL,
        purchasePrice REAL,
        stock INTEGER,
        category VARCHAR(255),
        warehouse VARCHAR(255),
        barcode VARCHAR(255),
        description TEXT,
        brand VARCHAR(255),
        taxRate REAL,
        warehouseStocks JSON,
        showInQuickSale BOOLEAN DEFAULT false,
        unit VARCHAR(50) DEFAULT 'Adet'
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS brands (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255)
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS e_invoices (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        type VARCHAR(100),
        invoiceType VARCHAR(50),
        scenario VARCHAR(50),
        date VARCHAR(50),
        customerName VARCHAR(255),
        amount DECIMAL(15,2),
        currency VARCHAR(10),
        exchangeRate DECIMAL(10,4),
        originalCurrency VARCHAR(10),
        originalTotal DECIMAL(15,2),
        exchangeRateDate VARCHAR(50),
        status VARCHAR(50),
        items JSON,
        notes TEXT,
        isProcessed BOOLEAN DEFAULT false,
        supplierTaxNumber VARCHAR(50)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS reconciliations (
        vkn VARCHAR(50),
        id VARCHAR(255) PRIMARY KEY,
        customerId VARCHAR(255),
        customerName VARCHAR(255),
        customerEmail VARCHAR(255),
        date VARCHAR(255),
        balanceType VARCHAR(50),
        balance REAL,
        status VARCHAR(50),
        notes TEXT,
        emailSentAt VARCHAR(255),
        respondedAt VARCHAR(255),
        responseNotes TEXT
      );
    `);

    // seeding warehouses
    const [whRes]: any = await client.query('SELECT count(*) as count FROM warehouses');
    if (parseInt(whRes[0].count) === 0) {
      await client.query(`
        INSERT INTO warehouses (id, name, address, capacity) VALUES 
        ('1', 'Ana Depo', 'Merkez', 1000),
        ('2', 'Şube Depo', 'Kadıköy', 500),
        ('3', 'Soğuk Hava Deposu', 'Bodrum', 200),
        ('4', 'İade Deposu', 'Merkez', 300)
      `);
    }

    // seeding products
    const [prodRes]: any = await client.query('SELECT count(*) as count FROM products');
    if (parseInt(prodRes[0].count) === 0) {
      await client.query(`
        INSERT INTO products (id, code, name, price, stock, category, warehouse, barcode, description, brand, taxRate) VALUES 
        ('1', 'PRD-001', 'Kablosuz Kulaklık', 1250.00, 45, 'Elektronik', 'Ana Depo', '8691234567890', 'Gürültü önleyici kulaklık', 'Sony', 20),
        ('2', 'PRD-002', 'Akıllı Saat', 3400.00, 12, 'Elektronik', 'Şube Depo', '8691234567891', 'Nabız ölçerli akıllı saat', 'Apple', 20),
        ('3', 'PRD-003', 'Laptop Çantası', 450.00, 120, 'Aksesuar', 'Ana Depo', '8691234567892', 'Su geçirmez çanta', 'Targus', 20),
        ('4', 'PRD-004', 'USB-C Kablo', 150.00, 0, 'Aksesuar', 'Ana Depo', '8691234567893', 'Hızlı şarj destekli', 'Anker', 20)
      `);
    }

    const [brandRes]: any = await client.query('SELECT count(*) as count FROM brands');
    if (parseInt(brandRes[0].count) === 0) {
      await client.query(`
        INSERT INTO brands (id, name) VALUES 
        ('1', 'Sony'),
        ('2', 'Apple'),
        ('3', 'Samsung')
      `);
    }
    
    */
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS job_applications (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          firstName VARCHAR(255),
          lastName VARCHAR(255),
          email VARCHAR(255),
          phone VARCHAR(50),
          positionApplied VARCHAR(255),
          applicationDate DATETIME,
          status VARCHAR(50) DEFAULT 'Yeni',
          resumeUrl VARCHAR(1000),
          notes TEXT
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS personnel_kpis (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          personnelId VARCHAR(255),
          month VARCHAR(50),
          targetSalesAmount DECIMAL(15,2),
          actualSalesAmount DECIMAL(15,2),
          targetNewLeads INT,
          actualNewLeads INT
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS suspended_carts (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          name VARCHAR(255),
          date VARCHAR(255),
          items JSON,
          customerId VARCHAR(255)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS bank_accounts (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          bankName VARCHAR(255),
          accountName VARCHAR(255),
          iban VARCHAR(255),
          balance REAL
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS boms (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          targetProductId VARCHAR(255),
          name VARCHAR(255),
          items JSON,
          estimatedTimeMinutes INTEGER,
          isActive BOOLEAN DEFAULT true
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS work_orders (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          bomId VARCHAR(255),
          plannedQuantity INTEGER,
          producedQuantity INTEGER DEFAULT 0,
          status VARCHAR(50) DEFAULT 'Planlandı',
          targetProductId VARCHAR(255),
          priority VARCHAR(50) DEFAULT 'Normal'
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS personnel (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          firstName VARCHAR(255),
          lastName VARCHAR(255),
          tcNo VARCHAR(50),
          birthDate VARCHAR(50),
          gender VARCHAR(50),
          bloodType VARCHAR(50),
          phone VARCHAR(50),
          email VARCHAR(255),
          address TEXT,
          emergencyContactName VARCHAR(255),
          emergencyContactPhone VARCHAR(50),
          department VARCHAR(255),
          position VARCHAR(255),
          startDate VARCHAR(50),
          endDate VARCHAR(50),
          employmentStatus VARCHAR(50),
          salary REAL,
          iban VARCHAR(255),
          socialSecurityNo VARCHAR(255),
          currency VARCHAR(50),
          records JSON,
          payrollRecords JSON,
          fixtures JSON,
          payrolls JSON,
          annualLeaveEntitlement REAL,
          leaveRecords JSON
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS personnel_records (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          personnelId VARCHAR(255),
          date VARCHAR(50),
          type VARCHAR(50),
          description TEXT,
          amount REAL
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS attendance (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          personnelId VARCHAR(255),
          date VARCHAR(50),
          status VARCHAR(50),
          entryTime VARCHAR(50),
          exitTime VARCHAR(50),
          overtimeHours REAL
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS salary_adjustments (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          personnelId VARCHAR(255),
          date VARCHAR(50),
          type VARCHAR(50),
          amount REAL,
          description TEXT
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS personnel_tasks (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          personnelId VARCHAR(255),
          title VARCHAR(255),
          description TEXT,
          status VARCHAR(50),
          dueDate VARCHAR(50),
          createdAt VARCHAR(50),
          priority VARCHAR(50)
        );
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS meeting_notes (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          customerId VARCHAR(255),
          date VARCHAR(50),
          notes TEXT,
          nextContactDate VARCHAR(50),
          personnelId VARCHAR(255)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS documents (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          name VARCHAR(255),
          category VARCHAR(100),
          tags JSON,
          uploadDate VARCHAR(50),
          size INTEGER,
          type VARCHAR(100),
          url TEXT,
          uploadedBy VARCHAR(255),
          relatedEntityId VARCHAR(255)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS waybills (
          vkn VARCHAR(50),
          id VARCHAR(255) PRIMARY KEY,
          supplierId VARCHAR(255),
          documentNo VARCHAR(255),
          date DATETIME,
          items JSON,
          totalAmount DECIMAL(15,2)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS payment_notifications (
          id VARCHAR(255) PRIMARY KEY,
          vkn VARCHAR(50),
          tenantName VARCHAR(255),
          senderName VARCHAR(255),
          senderBank VARCHAR(255),
          email VARCHAR(255),
          phone VARCHAR(50),
          package VARCHAR(100),
          amount DECIMAL(15,2),
          transferDate VARCHAR(100),
          notes TEXT,
          status VARCHAR(50) DEFAULT 'Bekliyor',
          date DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS paytr_configs (
          vkn VARCHAR(50) PRIMARY KEY,
          enabled TINYINT(1) DEFAULT 0,
          merchantId VARCHAR(100),
          merchantKey VARCHAR(255),
          merchantSalt VARCHAR(255),
          testMode TINYINT(1) DEFAULT 1,
          noInstallment TINYINT(1) DEFAULT 0,
          maxInstallment INT DEFAULT 0,
          currency VARCHAR(10) DEFAULT 'TL',
          defaultCashAccountId VARCHAR(100),
          usePaytrLinkApi TINYINT(1) DEFAULT 1,
          callbackUrlOverride VARCHAR(500),
          updatedAt VARCHAR(50)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS paytr_payments (
          id VARCHAR(120) PRIMARY KEY,
          vkn VARCHAR(50),
          linkId VARCHAR(64),
          merchantOid VARCHAR(100),
          module VARCHAR(32),
          entityId VARCHAR(120),
          customerId VARCHAR(120),
          customerName VARCHAR(255),
          customerEmail VARCHAR(255),
          customerPhone VARCHAR(50),
          customerAddress TEXT,
          title VARCHAR(255),
          description TEXT,
          amount DECIMAL(15,2) DEFAULT 0,
          paidAmount DECIMAL(15,2) DEFAULT 0,
          currency VARCHAR(10) DEFAULT 'TL',
          status VARCHAR(32) DEFAULT 'pending',
          paymentType VARCHAR(50),
          installmentCount INT DEFAULT 0,
          paytrToken VARCHAR(255),
          paytrLinkId VARCHAR(120),
          paytrLinkUrl VARCHAR(500),
          hostedLinkUrl VARCHAR(500),
          basketJson LONGTEXT,
          failedReason TEXT,
          testMode TINYINT(1) DEFAULT 1,
          createdAt VARCHAR(50),
          paidAt VARCHAR(50),
          updatedAt VARCHAR(50),
          INDEX idx_paytr_vkn (vkn),
          INDEX idx_paytr_oid (merchantOid),
          INDEX idx_paytr_link (linkId)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS license_packages (
          id VARCHAR(120) PRIMARY KEY,
          code VARCHAR(64),
          name VARCHAR(120) NOT NULL,
          description TEXT,
          price DECIMAL(15,2) DEFAULT 0,
          currency VARCHAR(10) DEFAULT 'TRY',
          billingPeriod VARCHAR(32) DEFAULT 'monthly',
          durationMonths INT DEFAULT 1,
          modules LONGTEXT,
          smsLimit INT DEFAULT 0,
          emailLimit INT DEFAULT 0,
          maxUsers INT DEFAULT 0,
          badgeText VARCHAR(64) DEFAULT '',
          isFeatured TINYINT(1) DEFAULT 0,
          isActive TINYINT(1) DEFAULT 1,
          sortOrder INT DEFAULT 0,
          createdAt VARCHAR(50),
          updatedAt VARCHAR(50)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS superadmin_auth (
          id VARCHAR(64) PRIMARY KEY,
          username VARCHAR(120) NOT NULL,
          passwordHash VARCHAR(255) NOT NULL,
          updatedAt VARCHAR(50)
        )
      `);
    } catch (e: any) {
      console.error('CREATE job_applications or new tables:', e.message);
    }

    const activeOpts = parseMysqlConnectionOptions();
    mysqlInitialized = true;
    lastDbError = null;
    console.log(`Database initialized successfully (${activeOpts.host}:${activeOpts.port} / ${activeOpts.database}).`);

    // Ensure all tenants and their records from local_db.json / backup.json exist in MySQL
    const syncSummary = await syncMissingDataToMysql(client, { overwriteExisting: false });
    if (syncSummary.totalSynced > 0 || syncSummary.totalFailed > 0) {
      console.log(
        `[MySQL Sync] ${syncSummary.sourceFile || 'local_db.json'} -> MySQL tamamlandı: ${syncSummary.totalSynced} kayıt aktarıldı, ${syncSummary.totalFailed} hata.`
      );
    }
  } catch (err: any) {
    if (isMysqlFailoverError(err)) {
      mysqlInitialized = false;
      lastDbError = {
        code: err?.code,
        message: err?.message || String(err),
        timestamp: new Date().toISOString(),
        hint: buildErrorHint(err),
      };
      process.env.DATABASE_URL = '';
      console.log('MySQL connection unavailable; switched to local_db.json mirror while auto-reconnect retries:', err?.message || err);
      notifyAdminDbDisconnect(err, 'Veritabanı Başlangıç Kurulumu (initDb)').catch(() => {});
      ensureAutoReconnect();
    } else {
      console.error('initDb non-connection warning (keeping active MySQL connection):', err?.message || err);
    }
  }
}

function normalizeValueForMysqlColumn(rawVal: any, colTypeRaw: string): any {
  const colType = String(colTypeRaw || '').toLowerCase();
  if (rawVal === undefined || rawVal === null) return null;

  if (typeof rawVal === 'object') {
    if (rawVal instanceof Date) {
      if (Number.isNaN(rawVal.getTime())) return null;
      const iso = rawVal.toISOString();
      return colType === 'date' ? iso.slice(0, 10) : iso.slice(0, 19).replace('T', ' ');
    }
    return JSON.stringify(rawVal);
  }

  if (colType.includes('datetime') || colType.includes('timestamp')) {
    const str = String(rawVal).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(str)) return str.slice(0, 19);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return `${str} 00:00:00`;
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 19).replace('T', ' ');
    }
    return null;
  }

  if (colType === 'date') {
    const str = String(rawVal).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return null;
  }

  if (colType.startsWith('tinyint(1)') || colType === 'bit(1)' || colType === 'boolean') {
    if (typeof rawVal === 'boolean') return rawVal ? 1 : 0;
    if (typeof rawVal === 'number') return rawVal ? 1 : 0;
    const s = String(rawVal).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes' || s === 'evet') return 1;
    if (s === 'false' || s === '0' || s === 'no' || s === 'hayır' || s === '') return 0;
    return Number(rawVal) ? 1 : 0;
  }

  if (
    colType.startsWith('int') ||
    colType.startsWith('bigint') ||
    colType.startsWith('smallint') ||
    colType.startsWith('mediumint') ||
    colType.startsWith('tinyint') ||
    colType.startsWith('decimal') ||
    colType.startsWith('float') ||
    colType.startsWith('double') ||
    colType.startsWith('numeric')
  ) {
    if (typeof rawVal === 'boolean') return rawVal ? 1 : 0;
    if (rawVal === '') return null;
    const n = Number(rawVal);
    return Number.isFinite(n) ? n : 0;
  }

  if (typeof rawVal === 'boolean') {
    return rawVal ? 1 : 0;
  }

  return rawVal;
}

export interface SyncToMysqlReport {
  success: boolean;
  sourceFile: string | null;
  totalSynced: number;
  totalFailed: number;
  tables: Record<string, { total: number; synced: number; failed: number; sampleError?: string }>;
  error?: string;
}

export async function syncMissingDataToMysql(
  client: mysql.Pool,
  options?: { overwriteExisting?: boolean }
): Promise<SyncToMysqlReport> {
  const report: SyncToMysqlReport = {
    success: false,
    sourceFile: null,
    totalSynced: 0,
    totalFailed: 0,
    tables: {},
  };

  try {
    const backupFile = fs.existsSync('local_db.json')
      ? 'local_db.json'
      : fs.existsSync('backup.json')
        ? 'backup.json'
        : null;
    if (!backupFile) {
      report.success = true;
      return report;
    }
    report.sourceFile = backupFile;

    const raw = fs.readFileSync(backupFile, 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') {
      report.success = true;
      return report;
    }

    const overwriteExisting = Boolean(options?.overwriteExisting);

    // Priority order: tenants and users first, then all remaining allowed tables in local_db.json
    const allKeys = Object.keys(data);
    const priorityTables = [
      'tenants',
      'users',
      'settings',
      'license_packages',
      'superadmin_auth',
      'categories',
      'brands',
      'warehouses',
      'customers',
      'products',
    ];
    const orderedTables = [
      ...priorityTables,
      ...allKeys.filter((k) => !priorityTables.includes(k)),
    ];

    const SYNC_EXTRA_TABLES = new Set([
      'license_packages',
      'superadmin_auth',
      'verification_logs',
      'paytr_configs',
      'paytr_payments',
    ]);

    const conn = await client.getConnection();
    try {
      try {
        await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      } catch {
        // ignore if restricted
      }

      for (const table of orderedTables) {
        if ((!ALLOWED_TABLES.has(table) && !SYNC_EXTRA_TABLES.has(table)) || !isValidSqlIdentifier(table)) continue;
        const rows = Array.isArray(data[table]) ? data[table] : [];
        if (rows.length === 0) continue;

        const colTypeMap = new Map<string, string>();
        const colCaseMap = new Map<string, string>();
        try {
          const [colRows]: any = await conn.query(`SHOW COLUMNS FROM \`${table}\``);
          for (const c of colRows || []) {
            const fieldName = String(c.Field);
            colTypeMap.set(fieldName, String(c.Type || ''));
            colCaseMap.set(fieldName.toLowerCase(), fieldName);
          }
        } catch {
          // Table does not exist in MySQL yet; skip safely
          continue;
        }
        if (colTypeMap.size === 0) continue;

        const tableStat: { total: number; synced: number; failed: number; sampleError?: string } = {
          total: rows.length,
          synced: 0,
          failed: 0,
        };

        for (const rawRow of rows) {
          if (!rawRow || typeof rawRow !== 'object') continue;
          const row = resolveExternalXml(rawRow);
          if (table === 'tenants' && !row.vkn) continue;
          if (table === 'paytr_configs' && !row.vkn) continue;
          if (table !== 'tenants' && table !== 'paytr_configs' && !row.id && table !== 'settings') continue;

          const colMap = new Map<string, any>();
          for (const [k, rawVal] of Object.entries(row)) {
            if (rawVal === undefined) continue;
            const exactCol = colTypeMap.has(k) ? k : colCaseMap.get(k.toLowerCase());
            if (!exactCol || !isValidSqlIdentifier(exactCol)) continue;
            const colType = colTypeMap.get(exactCol) || '';
            colMap.set(exactCol, normalizeValueForMysqlColumn(rawVal, colType));
          }

          if (colMap.size === 0) continue;

          const colNames = Array.from(colMap.keys());
          const vals = colNames.map((c) => colMap.get(c));
          const colsSql = colNames.map((c) => `\`${c}\``).join(', ');
          const placeholders = colNames.map(() => '?').join(', ');

          const sql = overwriteExisting
            ? `INSERT INTO \`${table}\` (${colsSql}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${
                colNames
                  .filter((c) => c !== 'id' && !((table === 'tenants' || table === 'paytr_configs') && c === 'vkn'))
                  .map((c) => `\`${c}\` = VALUES(\`${c}\`)`)
                  .join(', ') || `\`${colNames[0]}\` = VALUES(\`${colNames[0]}\`)`
              }`
            : `INSERT IGNORE INTO \`${table}\` (${colsSql}) VALUES (${placeholders})`;

          try {
            const [result]: any = await conn.query(sql, vals);
            if ((result?.affectedRows ?? 0) > 0) {
              tableStat.synced += 1;
              report.totalSynced += 1;
            }
          } catch (rowErr: any) {
            tableStat.failed += 1;
            report.totalFailed += 1;
            if (!tableStat.sampleError) {
              tableStat.sampleError = rowErr?.message || String(rowErr);
            }
          }
        }

        report.tables[table] = tableStat;
        if (tableStat.failed > 0) {
          console.warn(
            `[MySQL Sync] Tablo ${table}: ${tableStat.synced}/${tableStat.total} aktarıldı, ${tableStat.failed} hata. İlk hata: ${tableStat.sampleError}`
          );
        }
      }
    } finally {
      try {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch {
        // ignore
      }
      conn.release();
    }

    report.success = true;
    return report;
  } catch (err: any) {
    console.warn('syncMissingDataToMysql warning:', err?.message || err);
    report.error = err?.message || String(err);
    return report;
  }
}
