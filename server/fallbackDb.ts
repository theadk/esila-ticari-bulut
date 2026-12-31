import fs from 'fs';
import path from 'path';

const DB_FILE = path.join(process.cwd(), 'local_db.json');
const XML_DIR = path.join(process.cwd(), 'local_db_xml');
const EXTERNAL_XML_THRESHOLD = 2048;

let dbData: Record<string, any[]> = {
  users: [
    { id: 'u1', vkn: '1111111111', name: 'Sistem Yöneticisi', username: 'admin', email: 'admin@esila.com', passwordHash: 'admin123', role: 'Admin', status: 'Aktif' }
  ],
  tenants: [
    { vkn: '1111111111', name: 'Esila Master', email: 'admin@firma.com', modules: ['all'], status: 'Aktif', package: 'Sınırsız', expirationDate: null }
  ],
  settings: [
    { vkn: '1111111111', id: 1, companyName: 'Esila Master', email: 'admin@firma.com' }
  ],
  categories: [
    { vkn: '1111111111', id: '1', name: 'Elektronik', sub_categories: ['Telefon', 'Bilgisayar', 'Aksesuar'] },
    { vkn: '1111111111', id: '2', name: 'Giyim', sub_categories: ['Erkek', 'Kadın', 'Çocuk'] }
  ],
  warehouses: [
    { vkn: '1111111111', id: 'wh-1', name: 'Merkez Depo', capacity: 1000 }
  ],
  brands: [
     { vkn: '1111111111', id: '1', name: 'Sony' },
     { vkn: '1111111111', id: '2', name: 'Apple' },
     { vkn: '1111111111', id: '3', name: 'Samsung' }
  ]
};

function buildSafeXmlFilename(table: string, row: any): string {
  const safeTable = String(table || 'doc').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'doc';
  const safeVkn = String(row?.vkn || 'global').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20) || 'global';
  const safeId =
    String(row?.id || row?.uuid || Date.now())
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || String(Date.now());
  return `${safeTable}_${safeVkn}_${safeId}.xml`;
}

function resolveSafeXmlPath(fileName: string): string | null {
  if (!fileName || typeof fileName !== 'string') return null;
  const base = path.basename(fileName);
  if (!base || base !== fileName || !/^[a-zA-Z0-9._-]+\.xml$/.test(base)) return null;
  const root = path.resolve(XML_DIR);
  const resolved = path.resolve(root, base);
  if (!resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function externalizeRowXml(table: string, row: any): { row: any; changed: boolean } {
  if (!row || typeof row !== 'object') return { row, changed: false };
  if (typeof row.xmlContent === 'string' && row.xmlContent.length > EXTERNAL_XML_THRESHOLD) {
    try {
      if (!fs.existsSync(XML_DIR)) {
        fs.mkdirSync(XML_DIR, { recursive: true });
      }
      const existingFile = typeof row.__xmlFile === 'string' && resolveSafeXmlPath(row.__xmlFile)
        ? row.__xmlFile
        : buildSafeXmlFilename(table, row);
      const targetPath = resolveSafeXmlPath(existingFile);
      if (targetPath) {
        const tmpPath = `${targetPath}.tmp`;
        fs.writeFileSync(tmpPath, row.xmlContent, 'utf8');
        fs.renameSync(tmpPath, targetPath);
        const stripped = { ...row, __xmlFile: existingFile };
        delete stripped.xmlContent;
        return { row: stripped, changed: true };
      }
    } catch (err) {
      console.error('Error externalizing XML content:', err);
    }
  }
  return { row, changed: false };
}

export function resolveExternalXml<T extends Record<string, any>>(row: T): T {
  if (!row || typeof row !== 'object' || typeof row.__xmlFile !== 'string') {
    return row;
  }
  const clone: Record<string, any> = { ...row };
  const fileName = clone.__xmlFile;
  delete clone.__xmlFile;
  if (!clone.xmlContent) {
    const filePath = resolveSafeXmlPath(fileName);
    if (filePath && fs.existsSync(filePath)) {
      try {
        clone.xmlContent = fs.readFileSync(filePath, 'utf8');
      } catch (err) {
        console.error('Error reading externalized XML file:', err);
      }
    }
  }
  return clone as T;
}

function deleteExternalXmlForRow(row: any) {
  if (!row || typeof row !== 'object' || typeof row.__xmlFile !== 'string') return;
  const filePath = resolveSafeXmlPath(row.__xmlFile);
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup errors
  }
}

function externalizeAllTables(): boolean {
  let anyChanged = false;
  for (const [table, rows] of Object.entries(dbData)) {
    if (!Array.isArray(rows)) continue;
    for (let i = 0; i < rows.length; i++) {
      const { row, changed } = externalizeRowXml(table, rows[i]);
      if (changed) {
        rows[i] = row;
        anyChanged = true;
      }
    }
  }
  return anyChanged;
}

try {
  if (fs.existsSync(DB_FILE)) {
    const data = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      dbData = parsed;
      if (externalizeAllTables()) {
        save();
      }
    } else if (fs.existsSync(path.join(process.cwd(), 'backup.json'))) {
      const backupRaw = fs.readFileSync(path.join(process.cwd(), 'backup.json'), 'utf8');
      dbData = JSON.parse(backupRaw);
      externalizeAllTables();
      save();
    }
  } else if (fs.existsSync(path.join(process.cwd(), 'backup.json'))) {
    const backupRaw = fs.readFileSync(path.join(process.cwd(), 'backup.json'), 'utf8');
    dbData = JSON.parse(backupRaw);
    externalizeAllTables();
    save();
  } else {
    save();
  }
} catch (err) {
  console.error("Error reading database file", err);
}

function save() {
  try {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(dbData, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(dbData, null, 2), 'utf8');
    } catch (innerErr) {
      console.error("Error saving database file", innerErr);
    }
  }
}

export function reloadFallbackDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      dbData = JSON.parse(data);
      if (externalizeAllTables()) {
        save();
      }
    }
  } catch (err) {
    console.error("Error reloading database file", err);
  }
}

const GLOBAL_TABLES = new Set(['tenants', 'license_packages', 'superadmin_auth', 'verification_logs', 'registration_otps']);

export function getFallbackTable(table: string, vkn?: string) {
  if (!dbData[table]) dbData[table] = [];
  const rawRows = vkn && !GLOBAL_TABLES.has(table)
    ? dbData[table].filter(r => String(r.vkn) === String(vkn))
    : dbData[table];
  const needsHydration = rawRows.some(r => r && typeof r === 'object' && typeof r.__xmlFile === 'string');
  if (!needsHydration) return rawRows;
  return rawRows.map(r => resolveExternalXml(r));
}

export function insertFallbackRow(table: string, row: any) {
  if (!dbData[table]) dbData[table] = [];
  const prepared = externalizeRowXml(table, row).row;

  // Prevent duplicates
  if (prepared.id) {
    const existingIndex = GLOBAL_TABLES.has(table)
      ? dbData[table].findIndex(r => String(r.id) === String(prepared.id))
      : dbData[table].findIndex(r => String(r.id) === String(prepared.id) && String(r.vkn) === String(prepared.vkn));
    if (existingIndex !== -1) {
      const merged = externalizeRowXml(table, { ...dbData[table][existingIndex], ...prepared }).row;
      dbData[table][existingIndex] = merged;
      save();
      return resolveExternalXml(merged);
    }
  }

  dbData[table].push(prepared);
  save();
  return resolveExternalXml(prepared);
}

export function updateFallbackRow(table: string, id: string, vkn: string, updates: any) {
  if (!dbData[table]) dbData[table] = [];

  if (table === 'tenants') {
     const index = dbData[table].findIndex(r => String(r.vkn) === String(id));
     if (index !== -1) {
       dbData[table][index] = externalizeRowXml(table, { ...dbData[table][index], ...updates }).row;
       save();
       return resolveExternalXml(dbData[table][index]);
     }
     return null;
  }

  if (GLOBAL_TABLES.has(table)) {
     const index = dbData[table].findIndex(r => String(r.id) === String(id));
     if (index !== -1) {
       dbData[table][index] = externalizeRowXml(table, { ...dbData[table][index], ...updates, id }).row;
       save();
       return resolveExternalXml(dbData[table][index]);
     }
     const newRow = externalizeRowXml(table, { ...updates, id }).row;
     dbData[table].push(newRow);
     save();
     return resolveExternalXml(newRow);
  }

  const index = dbData[table].findIndex(r => String(r.id) === String(id) && String(r.vkn) === String(vkn));
  if (index !== -1) {
    dbData[table][index] = externalizeRowXml(table, { ...dbData[table][index], ...updates, id, vkn }).row;
    save();
    return resolveExternalXml(dbData[table][index]);
  } else {
    // Upsert if PUT arrives before POST or for records synced from client state
    const newRow = externalizeRowXml(table, { ...updates, id, vkn }).row;
    dbData[table].push(newRow);
    save();
    return resolveExternalXml(newRow);
  }
}

export function deleteFallbackRow(table: string, id: string, vkn: string) {
  if (!dbData[table]) dbData[table] = [];

  if (table === 'tenants') {
     const index = dbData[table].findIndex(r => String(r.vkn) === String(id));
     if (index !== -1) {
       const [removed] = dbData[table].splice(index, 1);
       deleteExternalXmlForRow(removed);
       save();
       return true;
     }
     return false;
  }

  if (GLOBAL_TABLES.has(table)) {
     const index = dbData[table].findIndex(r => String(r.id) === String(id));
     if (index !== -1) {
       const [removed] = dbData[table].splice(index, 1);
       deleteExternalXmlForRow(removed);
       save();
       return true;
     }
     return false;
  }

  const index = dbData[table].findIndex(r => String(r.id) === String(id) && String(r.vkn) === String(vkn));
  if (index !== -1) {
    const [removed] = dbData[table].splice(index, 1);
    deleteExternalXmlForRow(removed);
    save();
    return true;
  }
  return false;
}
