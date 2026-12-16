import fs from 'fs';
import path from 'path';

const DB_FILE = path.join(process.cwd(), 'local_db.json');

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

try {
  if (fs.existsSync(DB_FILE)) {
    const data = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      dbData = parsed;
    } else if (fs.existsSync(path.join(process.cwd(), 'backup.json'))) {
      const backupRaw = fs.readFileSync(path.join(process.cwd(), 'backup.json'), 'utf8');
      dbData = JSON.parse(backupRaw);
      save();
    }
  } else if (fs.existsSync(path.join(process.cwd(), 'backup.json'))) {
    const backupRaw = fs.readFileSync(path.join(process.cwd(), 'backup.json'), 'utf8');
    dbData = JSON.parse(backupRaw);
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
    }
  } catch (err) {
    console.error("Error reloading database file", err);
  }
}

const GLOBAL_TABLES = new Set(['tenants', 'license_packages', 'superadmin_auth', 'verification_logs', 'registration_otps']);

export function getFallbackTable(table: string, vkn?: string) {
  if (!dbData[table]) dbData[table] = [];
  if (vkn) {
     if (GLOBAL_TABLES.has(table)) return dbData[table];
     return dbData[table].filter(r => String(r.vkn) === String(vkn));
  }
  return dbData[table];
}

export function insertFallbackRow(table: string, row: any) {
  if (!dbData[table]) dbData[table] = [];
  
  // Prevent duplicates
  if (row.id) {
    const existingIndex = GLOBAL_TABLES.has(table)
      ? dbData[table].findIndex(r => String(r.id) === String(row.id))
      : dbData[table].findIndex(r => String(r.id) === String(row.id) && String(r.vkn) === String(row.vkn));
    if (existingIndex !== -1) {
      dbData[table][existingIndex] = { ...dbData[table][existingIndex], ...row };
      save();
      return dbData[table][existingIndex];
    }
  }

  dbData[table].push(row);
  save();
  return row;
}

export function updateFallbackRow(table: string, id: string, vkn: string, updates: any) {
  if (!dbData[table]) dbData[table] = [];
  
  if (table === 'tenants') {
     const index = dbData[table].findIndex(r => String(r.vkn) === String(id));
     if (index !== -1) {
       dbData[table][index] = { ...dbData[table][index], ...updates };
       save();
       return dbData[table][index];
     }
     return null;
  }

  if (GLOBAL_TABLES.has(table)) {
     const index = dbData[table].findIndex(r => String(r.id) === String(id));
     if (index !== -1) {
       dbData[table][index] = { ...dbData[table][index], ...updates, id };
       save();
       return dbData[table][index];
     }
     const newRow = { ...updates, id };
     dbData[table].push(newRow);
     save();
     return newRow;
  }

  const index = dbData[table].findIndex(r => String(r.id) === String(id) && String(r.vkn) === String(vkn));
  if (index !== -1) {
    dbData[table][index] = { ...dbData[table][index], ...updates, id, vkn };
    save();
    return dbData[table][index];
  } else {
    // Upsert if PUT arrives before POST or for records synced from client state
    const newRow = { ...updates, id, vkn };
    dbData[table].push(newRow);
    save();
    return newRow;
  }
}

export function deleteFallbackRow(table: string, id: string, vkn: string) {
  if (!dbData[table]) dbData[table] = [];
  
  if (table === 'tenants') {
     const index = dbData[table].findIndex(r => String(r.vkn) === String(id));
     if (index !== -1) {
       dbData[table].splice(index, 1);
       save();
       return true;
     }
     return false;
  }

  if (GLOBAL_TABLES.has(table)) {
     const index = dbData[table].findIndex(r => String(r.id) === String(id));
     if (index !== -1) {
       dbData[table].splice(index, 1);
       save();
       return true;
     }
     return false;
  }

  const index = dbData[table].findIndex(r => String(r.id) === String(id) && String(r.vkn) === String(vkn));
  if (index !== -1) {
    dbData[table].splice(index, 1);
    save();
    return true;
  }
  return false;
}
