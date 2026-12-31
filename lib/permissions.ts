import { PermissionSet, User, UserPermissions } from '../types';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete';
export type PermissionModuleKey = keyof UserPermissions;

export interface PermissionModuleDefinition {
  key: PermissionModuleKey;
  label: string;
  description: string;
  group: 'satis' | 'finans' | 'stok' | 'musteri' | 'yonetim';
  sensitive?: boolean;
}

export interface RolePreset {
  id: string;
  label: string;
  description: string;
  build: () => UserPermissions;
}

export const PERMISSION_GROUP_LABELS: Record<PermissionModuleDefinition['group'], string> = {
  satis: 'Satış & Ticaret',
  finans: 'Finans & E-Dönüşüm',
  stok: 'Stok & Üretim',
  musteri: 'Müşteri & Servis',
  yonetim: 'Yönetim & Sistem',
};

export const PERMISSION_MODULES: PermissionModuleDefinition[] = [
  // Satış & Ticaret
  { key: 'hizlisatis', label: 'Hızlı Satış (POS)', description: 'Kasa satışı, barkodlu tahsilat ve fiş/e-arşiv', group: 'satis' },
  { key: 'satislar', label: 'Satışlar & Faturalar', description: 'Satış kayıtları, iade ve fatura işlemleri', group: 'satis' },
  { key: 'siparisler', label: 'Siparişler', description: 'Müşteri siparişleri ve sevkiyat takibi', group: 'satis' },
  { key: 'teklifler', label: 'Teklifler', description: 'Fiyat teklifi hazırlama, onay ve PDF paylaşımı', group: 'satis' },
  { key: 'satinalma', label: 'Satın Alma', description: 'Tedarikçi alım faturaları ve mal kabul', group: 'satis' },

  // Finans & E-Dönüşüm
  { key: 'kasa', label: 'Kasa & Banka', description: 'Nakit/banka hesapları, MT940/Excel ekstre aktarımı', group: 'finans' },
  { key: 'ceksenet', label: 'Çek & Senet', description: 'Çek/senet portföyü, ciro ve vade takibi', group: 'finans' },
  { key: 'paytr', label: 'PayTR Sanal POS & Link', description: 'Kart tahsilatı, ödeme linki ve PayTR mağaza ayarları', group: 'finans', sensitive: true },
  { key: 'efatura', label: 'E-Fatura & E-Arşiv', description: 'GİB e-fatura/e-arşiv gönderimi ve gelen kutusu', group: 'finans' },
  { key: 'eirsaliye', label: 'E-İrsaliye', description: 'Sevk irsaliyesi oluşturma ve GİB iletimi', group: 'finans' },
  { key: 'emustahsil', label: 'E-Müstahsil Makbuzu', description: 'Müstahsil makbuzu düzenleme ve gönderim', group: 'finans' },
  { key: 'mutabakat', label: 'Cari Mutabakat', description: 'BA/BS ve bakiye mutabakat mektupları', group: 'finans' },

  // Stok & Üretim
  { key: 'urunler', label: 'Ürünler & Stok', description: 'Ürün kartları, fiyatlar, barkod ve stok hareketleri', group: 'stok' },
  { key: 'depo', label: 'Depo Yönetimi', description: 'Çoklu depo tanımları ve depolar arası transfer', group: 'stok' },
  { key: 'stoksayim', label: 'Stok Sayım', description: 'Barkodlu sayım fişleri ve stok eşitleme', group: 'stok' },
  { key: 'uretim', label: 'Üretim & Reçete', description: 'Ürün reçeteleri ve üretim iş emirleri', group: 'stok' },
  { key: 'terminal', label: 'El Terminali', description: 'Mobil barkod okuma, sayım ve hızlı stok işlemi', group: 'stok' },

  // Müşteri & Servis
  { key: 'cariler', label: 'Cari Hesaplar', description: 'Müşteri/tedarikçi kartları, ekstre ve tahsilat', group: 'musteri' },
  { key: 'ariza', label: 'Arıza & Teknik Servis', description: 'Servis kabul formları, onarım ve online ödeme', group: 'musteri' },
  { key: 'crm', label: 'CRM & Fırsatlar', description: 'Satış hunisi, görüşme kayıtları ve müşteri takibi', group: 'musteri' },
  { key: 'whatsapp', label: 'WhatsApp Business', description: 'Mesaj şablonları, bildirim ve ekstre gönderimi', group: 'musteri' },
  { key: 'ajanda', label: 'Ajanda & Görevler', description: 'Görev takvimi, hatırlatıcılar ve ekip notları', group: 'musteri' },
  { key: 'dokumanlar', label: 'Dokümanlar & Arşiv', description: 'Sözleşme, evrak ve dijital dosya yönetimi', group: 'musteri' },

  // Yönetim & Sistem
  { key: 'personel', label: 'Personel & Puantaj', description: 'Çalışan kartları, maaş, avans ve puantaj', group: 'yonetim' },
  { key: 'izin_yonetimi', label: 'Personel İzin Onayları', description: 'İzin taleplerini onaylama, reddetme ve hak ediş', group: 'yonetim', sensitive: true },
  { key: 'raporlar', label: 'Raporlar & Analiz', description: 'Kar-zarar, KDV, satış ve stok raporları', group: 'yonetim' },
  { key: 'ayarlar', label: 'Ayarlar & Sistem', description: 'Firma bilgileri, entegrasyonlar, şablonlar ve kullanıcılar', group: 'yonetim', sensitive: true },
];

const NO_ACCESS: PermissionSet = { view: false, create: false, edit: false, delete: false };
const VIEW_ONLY: PermissionSet = { view: true, create: false, edit: false, delete: false };
const WORK_ACCESS: PermissionSet = { view: true, create: true, edit: true, delete: false };
const FULL_ACCESS: PermissionSet = { view: true, create: true, edit: true, delete: true };

const cloneSet = (set: PermissionSet): PermissionSet => ({ ...set });

export const DEFAULT_USER_PERMISSIONS: UserPermissions = {
  uretim: cloneSet(VIEW_ONLY),
  satinalma: cloneSet(VIEW_ONLY),
  ceksenet: cloneSet(VIEW_ONLY),
  ariza: cloneSet(VIEW_ONLY),
  personel: cloneSet(VIEW_ONLY),
  satislar: cloneSet(VIEW_ONLY),
  hizlisatis: cloneSet(VIEW_ONLY),
  urunler: cloneSet(VIEW_ONLY),
  siparisler: cloneSet(VIEW_ONLY),
  cariler: cloneSet(VIEW_ONLY),
  kasa: cloneSet(VIEW_ONLY),
  teklifler: cloneSet(VIEW_ONLY),
  ajanda: cloneSet(VIEW_ONLY),
  depo: cloneSet(VIEW_ONLY),
  efatura: cloneSet(VIEW_ONLY),
  eirsaliye: cloneSet(VIEW_ONLY),
  emustahsil: cloneSet(VIEW_ONLY),
  mutabakat: cloneSet(VIEW_ONLY),
  stoksayim: cloneSet(VIEW_ONLY),
  raporlar: cloneSet(VIEW_ONLY),
  izin_yonetimi: cloneSet(NO_ACCESS),
  crm: cloneSet(VIEW_ONLY),
  whatsapp: cloneSet(VIEW_ONLY),
  terminal: cloneSet(VIEW_ONLY),
  dokumanlar: cloneSet(VIEW_ONLY),
  paytr: cloneSet(NO_ACCESS),
  ayarlar: cloneSet(NO_ACCESS),
};

export function createEmptyPermissions(): UserPermissions {
  const result = {} as UserPermissions;
  for (const mod of PERMISSION_MODULES) {
    result[mod.key] = cloneSet(NO_ACCESS);
  }
  return result;
}

export function createAllPermissions(set: PermissionSet): UserPermissions {
  const result = {} as UserPermissions;
  for (const mod of PERMISSION_MODULES) {
    result[mod.key] = cloneSet(set);
  }
  return result;
}

const buildPreset = (overrides: Partial<Record<PermissionModuleKey, PermissionSet>>): UserPermissions => {
  const base = createEmptyPermissions();
  for (const [k, v] of Object.entries(overrides)) {
    if (v) {
      base[k as PermissionModuleKey] = cloneSet(v);
    }
  }
  return base;
};

export const ROLE_PRESETS: RolePreset[] = [
  {
    id: 'kasiyer',
    label: 'Kasiyer / POS',
    description: 'Hızlı satış, tahsilat, ürün görüntüleme ve müşteri kartı',
    build: () =>
      buildPreset({
        hizlisatis: WORK_ACCESS,
        satislar: WORK_ACCESS,
        urunler: VIEW_ONLY,
        cariler: { view: true, create: true, edit: false, delete: false },
        kasa: { view: true, create: true, edit: false, delete: false },
        paytr: { view: true, create: true, edit: false, delete: false },
        ajanda: VIEW_ONLY,
      }),
  },
  {
    id: 'muhasebe',
    label: 'Muhasebe / Finans',
    description: 'Kasa/banka, e-dönüşüm, cari, çek-senet, PayTR ve raporlar',
    build: () =>
      buildPreset({
        satislar: WORK_ACCESS,
        satinalma: WORK_ACCESS,
        cariler: FULL_ACCESS,
        kasa: FULL_ACCESS,
        ceksenet: FULL_ACCESS,
        paytr: WORK_ACCESS,
        efatura: FULL_ACCESS,
        eirsaliye: WORK_ACCESS,
        emustahsil: WORK_ACCESS,
        mutabakat: FULL_ACCESS,
        raporlar: VIEW_ONLY,
        dokumanlar: WORK_ACCESS,
        urunler: VIEW_ONLY,
        personel: WORK_ACCESS,
        ajanda: WORK_ACCESS,
      }),
  },
  {
    id: 'depo',
    label: 'Depo & Sevkiyat',
    description: 'Stok, depo transferi, sayım, el terminali, üretim ve irsaliye',
    build: () =>
      buildPreset({
        urunler: WORK_ACCESS,
        depo: FULL_ACCESS,
        stoksayim: FULL_ACCESS,
        terminal: FULL_ACCESS,
        uretim: WORK_ACCESS,
        siparisler: WORK_ACCESS,
        satinalma: WORK_ACCESS,
        eirsaliye: WORK_ACCESS,
        ajanda: VIEW_ONLY,
      }),
  },
  {
    id: 'teknik_servis',
    label: 'Teknik Servis',
    description: 'Arıza formları, parça/ürün görüntüleme, PayTR ödeme linki ve WhatsApp',
    build: () =>
      buildPreset({
        ariza: FULL_ACCESS,
        cariler: WORK_ACCESS,
        urunler: VIEW_ONLY,
        teklifler: WORK_ACCESS,
        paytr: { view: true, create: true, edit: false, delete: false },
        whatsapp: WORK_ACCESS,
        ajanda: WORK_ACCESS,
        dokumanlar: WORK_ACCESS,
      }),
  },
  {
    id: 'satis_temsilcisi',
    label: 'Satış Temsilcisi',
    description: 'CRM, teklifler, siparişler, cariler, satış ve WhatsApp takibi',
    build: () =>
      buildPreset({
        crm: FULL_ACCESS,
        teklifler: FULL_ACCESS,
        siparisler: WORK_ACCESS,
        satislar: WORK_ACCESS,
        cariler: WORK_ACCESS,
        urunler: VIEW_ONLY,
        whatsapp: WORK_ACCESS,
        paytr: { view: true, create: true, edit: false, delete: false },
        ajanda: FULL_ACCESS,
        raporlar: VIEW_ONLY,
      }),
  },
];

const RESTRICTED_BY_DEFAULT = new Set<PermissionModuleKey>([
  'izin_yonetimi',
  'ayarlar',
  'paytr',
]);

function getCachedCurrentUser(): User | undefined {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return undefined;
    const raw = localStorage.getItem('esila_current_user');
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as User) : undefined;
  } catch {
    return undefined;
  }
}

export function isAdminUser(user?: User): boolean {
  const effectiveUser = user || getCachedCurrentUser();
  if (!effectiveUser) return false;
  const normalizedRole = String(effectiveUser.role || '').trim().toLowerCase();
  return (
    normalizedRole === 'admin' ||
    normalizedRole === 'superadmin' ||
    normalizedRole === 'yönetici' ||
    normalizedRole === 'yonetici'
  );
}

export function parsePermissionsMap(raw?: Partial<UserPermissions> | string | null): Partial<UserPermissions> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Partial<UserPermissions>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

export function mergeUserPermissions(existing?: Partial<UserPermissions> | string | null): UserPermissions {
  const parsed = parsePermissionsMap(existing);
  const result = {} as UserPermissions;
  for (const mod of PERMISSION_MODULES) {
    const key = mod.key;
    const fallback = DEFAULT_USER_PERMISSIONS[key] || NO_ACCESS;
    let source = parsed[key];
    if (!source && (key === 'eirsaliye' || key === 'emustahsil')) {
      source = parsed.efatura;
    }
    if (source && typeof source === 'object') {
      result[key] = {
        view: Boolean(source.view),
        create: Boolean(source.create),
        edit: Boolean(source.edit),
        delete: Boolean(source.delete),
      };
    } else {
      result[key] = cloneSet(fallback);
    }
  }
  return result;
}

export function countActivePermissionModules(
  raw?: Partial<UserPermissions> | string | null
): { active: number; total: number } {
  const merged = mergeUserPermissions(raw);
  let active = 0;
  for (const mod of PERMISSION_MODULES) {
    const set = merged[mod.key];
    if (set && (set.view || set.create || set.edit || set.delete)) {
      active += 1;
    }
  }
  return { active, total: PERMISSION_MODULES.length };
}

export const hasPermission = (
  user: User | undefined,
  module: keyof UserPermissions,
  action: PermissionAction
): boolean => {
  const effectiveUser = user || getCachedCurrentUser();

  if (!effectiveUser) {
    // While an authenticated session is still loading users from /api/bootstrap,
    // never flash a false "Yetkisiz Erişim" screen on view checks.
    try {
      if (typeof window !== 'undefined' && localStorage.getItem('esila_user_id')) {
        return action === 'view' && !RESTRICTED_BY_DEFAULT.has(module);
      }
    } catch {
      // ignore storage errors
    }
    return false;
  }

  if (isAdminUser(effectiveUser)) {
    return true;
  }

  const perms = parsePermissionsMap(effectiveUser.permissions);

  // If a user record has no explicit permissions map configured yet,
  // allow standard viewing (except sensitive modules) instead of locking them out.
  if (Object.keys(perms).length === 0) {
    if (RESTRICTED_BY_DEFAULT.has(module)) return false;
    return action === 'view';
  }

  let modulePerms = perms[module];
  if ((!modulePerms || typeof modulePerms !== 'object') && (module === 'eirsaliye' || module === 'emustahsil')) {
    modulePerms = perms.efatura;
  }
  if (!modulePerms || typeof modulePerms !== 'object') {
    if (RESTRICTED_BY_DEFAULT.has(module)) return false;
    return action === 'view';
  }

  return Boolean(modulePerms[action]);
};
