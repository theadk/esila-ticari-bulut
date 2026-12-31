import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Power,
  Mail,
  Building,
  UserCheck,
  XCircle,
  RefreshCcw,
  Database,
  Upload,
  HardDrive,
  Trash2,
  AlertTriangle,
  Landmark,
  CheckCircle2,
  Search,
  Download,
  CalendarPlus,
  Copy,
  Check,
  KeyRound,
  Shield,
  Users,
  Clock,
  Activity,
  X,
  History,
  UserX,
  Timer,
  BarChart3,
  PieChart as PieChartIcon,
  Server,
  Package,
  ShieldCheck,
  LogIn,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import { copyToClipboard } from '../../lib/utils';
import {
  PackageManagerSection,
  LicensePackage,
  formatPackagePeriod,
  formatPackagePrice,
} from '../components/PackageManagerSection';

const CircularGauge: React.FC<{
  label: string;
  percent: number;
  detail: string;
  color: string;
  warn?: boolean;
}> = ({ label, percent, detail, color, warn }) => {
  const clamped = Math.min(100, Math.max(0, Number(percent) || 0));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="6"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke={warn ? '#dc2626' : color}
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-300"
          />
        </svg>
        <span
          className={`absolute text-xs font-mono font-bold tabular-nums ${
            warn ? 'text-red-600' : 'text-slate-800'
          }`}
        >
          %{Math.round(clamped)}
        </span>
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-700 flex items-center gap-1">
          <span>{label}</span>
          {warn && <AlertTriangle size={12} className="text-red-500 shrink-0" />}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
          {detail}
        </div>
      </div>
    </div>
  );
};

interface Tenant {
  vkn: string;
  name: string;
  email: string;
  modules: any;
  status: 'Bekliyor' | 'Aktif' | 'Pasif';
  activationToken: string;
  package: string;
  expirationDate: string;
  password?: string;
  sector?: string;
  phone?: string;
  address?: string;
  isEsilaCustomer?: boolean;
  smsLimit?: number;
  emailLimit?: number;
  smsCount?: number;
  emailCount?: number;
  verificationCode?: string | null;
  verifiedEmail?: string | null;
  emailVerifiedAt?: string | null;
  createdAt?: string;
}

interface VerificationLog {
  id: string;
  vkn?: string;
  tenantName?: string;
  email: string;
  code?: string;
  action: string;
  status: string;
  ipAddress?: string;
  details?: string;
  date: string;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary' | 'amber';
  onConfirm: () => Promise<void> | void;
}

const MODULES = [
  { id: 'dashboard', name: 'Yönetim Paneli' },
  { id: 'hizlisatis', name: 'Hızlı Satış' },
  { id: 'cariler', name: 'Cariler' },
  { id: 'urunler', name: 'Ürünler' },
  { id: 'satislar', name: 'Satışlar' },
  { id: 'depo', name: 'Depo' },
  { id: 'sayim', name: 'Stok Sayım' },
  { id: 'kasa', name: 'Kasa / Banka' },
  { id: 'personel', name: 'Personel' },
  { id: 'siparisler', name: 'Siparişler' },
  { id: 'satinalma', name: 'Satın Alma' },
  { id: 'ceksenet', name: 'Çek & Senet' },
  { id: 'efatura', name: 'E-Fatura' },
  { id: 'eirsaliye', name: 'E-İrsaliye' },
  { id: 'emustahsil', name: 'E-Müstahsil Makbuzu' },
  { id: 'teklif', name: 'Teklifler' },
  { id: 'mutabakat', name: 'Mutabakat' },
  { id: 'raporlar', name: 'Raporlar' },
  { id: 'ariza', name: 'Arıza Formları' },
  { id: 'ajanda', name: 'Ajanda' },
  { id: 'crm', name: 'CRM & Kampanya' },
  { id: 'whatsapp', name: 'WhatsApp Business' },
  { id: 'uretim', name: 'Üretim' },
  { id: 'dokumanlar', name: 'Dökümanlar' },
];

const MODULE_PRESETS = {
  starter: ['dashboard', 'hizlisatis', 'cariler', 'urunler', 'satislar', 'kasa'],
  standard: [
    'dashboard',
    'hizlisatis',
    'cariler',
    'urunler',
    'satislar',
    'siparisler',
    'kasa',
    'efatura',
    'eirsaliye',
    'emustahsil',
    'teklif',
    'ariza',
    'raporlar',
  ],
  all: MODULES.map((m) => m.id),
};

const parseTenantModules = (raw: any): string[] => {
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((item) => String(item || '').trim()).filter(Boolean);
  } else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      list = [];
    }
  }
  if (list.includes('all')) {
    return [...MODULE_PRESETS.all];
  }
  return Array.from(new Set(list));
};

export const SuperAdminDashboard: React.FC<{
  authToken: string;
  onLogout: () => void;
  onImpersonateTenant?: (payload: {
    user: any;
    sessionToken?: string;
    tenant: { vkn: string; name: string; package?: string };
  }) => void;
}> = ({
  authToken,
  onLogout,
  onImpersonateTenant,
}) => {
  const adminFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers || {});
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    return fetch(input, { ...init, headers, credentials: 'include' });
  };
  const [impersonatingVkn, setImpersonatingVkn] = useState<string | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [packages, setPackages] = useState<LicensePackage[]>([]);
  const [openCreatePackageSignal, setOpenCreatePackageSignal] = useState(0);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [activationLogs, setActivationLogs] = useState<any[]>([]);
  const [verificationLogs, setVerificationLogs] = useState<VerificationLog[]>([]);
  const [sessionLogs, setSessionLogs] = useState<any[]>([]);
  const [pendingTimeoutTenants, setPendingTimeoutTenants] = useState<Tenant[]>([]);
  const [inactiveTenants, setInactiveTenants] = useState<any[]>([]);
  const [paymentNotifications, setPaymentNotifications] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<
    | 'tenants'
    | 'packages'
    | 'payments'
    | 'logs'
    | 'verificationLogs'
    | 'activationLogs'
    | 'pendingTimeout'
    | 'inactiveTenants'
    | 'sessionLogs'
    | 'backup'
  >('tenants');
  const [systemStats, setSystemStats] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [sessionLogPage, setSessionLogPage] = useState(1);
  const [sessionLogPageSize, setSessionLogPageSize] = useState<number | 'all'>(20);
  const [emailLogPage, setEmailLogPage] = useState(1);
  const [emailLogPageSize, setEmailLogPageSize] = useState<number | 'all'>(20);
  const [activationLogPage, setActivationLogPage] = useState(1);
  const [activationLogPageSize, setActivationLogPageSize] = useState<number | 'all'>(20);
  const [verificationLogPage, setVerificationLogPage] = useState(1);
  const [verificationLogPageSize, setVerificationLogPageSize] = useState<number | 'all'>(20);
  const [verificationLogSearch, setVerificationLogSearch] = useState('');
  const [verificationLogStatus, setVerificationLogStatus] = useState('');
  const [copiedVerificationKey, setCopiedVerificationKey] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [credentialModal, setCredentialModal] = useState<{ title: string; vkn: string; password: string; note: string } | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  const [formData, setFormData] = useState({
    vkn: '',
    name: '',
    email: '',
    package: 'Aylık',
    sector: '',
    modules: [...MODULE_PRESETS.starter],
    expirationDate: '',
    smsLimit: 0,
    emailLimit: 0,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [expiringOnly, setExpiringOnly] = useState(false);

  const fetchTenants = async () => {
    try {
      const res = await adminFetch('/api/tenants');
      if (res.ok) setTenants(await res.json());
    } catch {}
  };

  const fetchVerificationLogs = async () => {
    if (!authToken) return;
    try {
      const res = await adminFetch('/api/verification-logs');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setVerificationLogs(data);
      }
    } catch {}
  };

  const fetchPackages = async () => {
    try {
      const res = await adminFetch('/api/packages?includeInactive=true');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setPackages(data);
      }
    } catch {}
  };

  const fetchPaymentNotifications = async () => {
    try {
      const res = await adminFetch('/api/payment/notifications');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.payments)) setPaymentNotifications(data.payments);
      }
    } catch {}
  };

  const fetchEmailLogs = async () => {
    try {
      const res = await adminFetch('/api/admin/email-logs');
      if (res.ok) setEmailLogs(await res.json());
    } catch {}
  };

  const fetchActivationLogs = async () => {
    try {
      const res = await adminFetch('/api/activation-logs');
      if (res.ok) setActivationLogs(await res.json());
    } catch {}
  };

  const fetchSessionLogs = async () => {
    try {
      const res = await adminFetch('/api/session-logs');
      if (res.ok) setSessionLogs(await res.json());
    } catch {}
  };

  const fetchPendingTimeout = async () => {
    try {
      const res = await adminFetch('/api/tenants/pending-timeout');
      if (res.ok) setPendingTimeoutTenants(await res.json());
    } catch {}
  };

  const fetchInactiveTenants = async () => {
    try {
      const res = await adminFetch('/api/tenants/inactive');
      if (res.ok) setInactiveTenants(await res.json());
    } catch {}
  };

  const fetchSystemStats = async () => {
    try {
      const res = await adminFetch('/api/system-stats');
      if (res.ok) setSystemStats(await res.json());
    } catch {}
  };

  const refreshAll = async () => {
    setIsLoading(true);
    await Promise.all([
      fetchTenants(),
      fetchPackages(),
      fetchPaymentNotifications(),
      fetchEmailLogs(),
      fetchVerificationLogs(),
      fetchActivationLogs(),
      fetchSessionLogs(),
      fetchPendingTimeout(),
      fetchInactiveTenants(),
      fetchSystemStats(),
    ]);
    setIsLoading(false);
  };

  useEffect(() => {
    refreshAll();
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchSystemStats();
        fetchPaymentNotifications();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const kpis = useMemo(() => {
    const now = Date.now();
    const in15Days = now + 15 * 24 * 60 * 60 * 1000;
    const active = tenants.filter((t) => t.status === 'Aktif').length;
    const pending = tenants.filter((t) => t.status === 'Bekliyor').length;
    const expiringSoon = tenants.filter((t) => {
      if (!t.expirationDate || t.status !== 'Aktif') return false;
      const exp = new Date(t.expirationDate).getTime();
      return exp >= now && exp <= in15Days;
    }).length;
    const pendingPayments = paymentNotifications.filter((p) => p.status === 'Kontrol Bekliyor').length;
    const passive = tenants.filter((t) => t.status === 'Pasif').length;
    return { total: tenants.length, active, pending, passive, expiringSoon, pendingPayments };
  }, [tenants, paymentNotifications]);

  const statusChartData = useMemo(
    () => [
      { name: 'Aktif', value: kpis.active, color: '#059669' },
      { name: 'Bekliyor', value: kpis.pending, color: '#d97706' },
      { name: 'Pasif', value: kpis.passive, color: '#94a3b8' },
    ],
    [kpis]
  );

  const packageChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    tenants.forEach((t) => {
      const pkg = (t.package || 'Aylık').trim();
      counts[pkg] = (counts[pkg] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [tenants]);

  const sectoralData = useMemo(() => {
    return tenants.reduce((acc: Record<string, number>, t) => {
      const sec = t.sector || 'Belirtilmemiş';
      acc[sec] = (acc[sec] || 0) + 1;
      return acc;
    }, {});
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const now = Date.now();
    const in15Days = now + 15 * 24 * 60 * 60 * 1000;
    return tenants.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (sectorFilter && (t.sector || 'Belirtilmemiş') !== sectorFilter) return false;
      if (expiringOnly) {
        if (!t.expirationDate || t.status !== 'Aktif') return false;
        const exp = new Date(t.expirationDate).getTime();
        if (exp < now || exp > in15Days) return false;
      }
      if (searchTerm.trim()) {
        const lower = searchTerm.toLowerCase();
        const hit =
          (t.name || '').toLowerCase().includes(lower) ||
          (t.vkn || '').includes(lower) ||
          (t.email || '').toLowerCase().includes(lower) ||
          (t.verifiedEmail || '').toLowerCase().includes(lower) ||
          (t.verificationCode || '').toLowerCase().includes(lower) ||
          (t.phone || '').toLowerCase().includes(lower) ||
          (t.address || '').toLowerCase().includes(lower);
        if (!hit) return false;
      }
      return true;
    });
  }, [tenants, statusFilter, sectorFilter, expiringOnly, searchTerm]);

  const filteredVerificationLogs = useMemo(() => {
    const q = verificationLogSearch.trim().toLowerCase();
    return verificationLogs.filter((log) => {
      if (verificationLogStatus && log.status !== verificationLogStatus) return false;
      if (q) {
        const hay = `${log.vkn || ''} ${log.tenantName || ''} ${log.email || ''} ${log.code || ''} ${log.action || ''} ${log.ipAddress || ''} ${log.details || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [verificationLogs, verificationLogSearch, verificationLogStatus]);

  const handleUpdatePaymentStatus = async (id: string, newStatus: 'Onaylandı' | 'Reddedildi') => {
    try {
      const res = await adminFetch(`/api/payment/notifications/${id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Ödeme bildirimi "${newStatus}" olarak güncellendi.`);
        fetchPaymentNotifications();
        fetchTenants();
      } else {
        toast.error(data.error || 'Durum güncellenemedi.');
      }
    } catch {
      toast.error('Bağlantı hatası oluştu.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isEditing) {
        const res = await adminFetch(`/api/tenants/${formData.vkn}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...formData, modules: formData.modules }),
        });
        if (!res.ok) throw new Error('Güncelleme başarısız');
        setIsModalOpen(false);
        fetchTenants();
        toast.success('Firma bilgileri güncellendi.');
      } else {
        const res = await adminFetch('/api/tenants', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...formData, modules: formData.modules }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Firma tanımlanamadı.');
          return;
        }
        setIsModalOpen(false);
        fetchTenants();
        toast.success('Yeni firma başarıyla tanımlandı.');
        if (data.password) {
          setCredentialModal({
            title: 'Firma Tanımlandı',
            vkn: formData.vkn,
            password: data.password,
            note: 'Firma aktive edildiğinde yönetici e-posta adresine giriş bilgileri ayrıca iletilecektir.',
          });
        }
      }
    } catch {
      toast.error('İşlem sırasında hata oluştu.');
    }
  };

  const handleEdit = (tenant: Tenant) => {
    setFormData({
      vkn: tenant.vkn,
      name: tenant.name,
      email: tenant.email,
      sector: tenant.sector || '',
      package: tenant.package || 'Aylık',
      modules: parseTenantModules(tenant.modules),
      expirationDate: tenant.expirationDate ? tenant.expirationDate.split('T')[0] : '',
      smsLimit: tenant.smsLimit || 0,
      emailLimit: tenant.emailLimit || 0,
    });
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleExtendLicense = async (tenant: Tenant, months: number) => {
    const baseDate =
      tenant.expirationDate && new Date(tenant.expirationDate).getTime() > Date.now()
        ? new Date(tenant.expirationDate)
        : new Date();
    baseDate.setMonth(baseDate.getMonth() + months);
    const nextExp = baseDate.toISOString().split('T')[0];

    try {
      const res = await adminFetch(`/api/tenants/${tenant.vkn}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...tenant,
          modules: parseTenantModules(tenant.modules),
          expirationDate: nextExp,
        }),
      });
      if (!res.ok) throw new Error();
      fetchTenants();
      toast.success(`${tenant.name} lisansı +${months} ay uzatıldı (${new Date(nextExp).toLocaleDateString('tr-TR')}).`);
    } catch {
      toast.error('Lisans süresi uzatılamadı.');
    }
  };

  const handleDelete = (tenant: Tenant) => {
    setConfirmDialog({
      title: 'Firmayı Kalıcı Olarak Sil',
      message: `"${tenant.name}" (VKN: ${tenant.vkn}) firmasını ve tüm kayıtlı verilerini kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`,
      confirmLabel: 'Kalıcı Olarak Sil',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await adminFetch(`/api/tenants/${tenant.vkn}`, { method: 'DELETE' });
          fetchTenants();
          toast.success('Firma silindi.');
        } catch {
          toast.error('Silme işlemi başarısız oldu.');
        }
      },
    });
  };

  const handleReject = (tenant: Tenant) => {
    setConfirmDialog({
      title: 'Başvuruyu Reddet',
      message: `"${tenant.name}" başvurusunu reddetmek ve silmek istediğinize emin misiniz? Başvuru sahibine bilgilendirme e-postası gönderilecektir.`,
      confirmLabel: 'Reddet ve Bildir',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await adminFetch(`/api/tenants/${tenant.vkn}/reject`, { method: 'PUT' });
          fetchTenants();
          fetchActivationLogs();
          toast.success('Başvuru reddedildi ve e-posta iletildi.');
        } catch {
          toast.error('Ret işlemi sırasında hata oluştu.');
        }
      },
    });
  };

  const handleResetPassword = (tenant: Tenant) => {
    setConfirmDialog({
      title: 'Yönetici Şifresini Sıfırla',
      message: `"${tenant.name}" (VKN: ${tenant.vkn}) için yeni bir yönetici şifresi oluşturulup ${tenant.email} adresine gönderilecek.`,
      confirmLabel: 'Şifreyi Sıfırla',
      tone: 'primary',
      onConfirm: async () => {
        try {
          const res = await adminFetch(`/api/tenants/${tenant.vkn}/reset-password`, { method: 'POST' });
          if (res.ok) {
            const data = await res.json();
            fetchTenants();
            toast.success('Yönetici şifresi sıfırlandı.');
            setCredentialModal({
              title: 'Yeni Yönetici Şifresi',
              vkn: tenant.vkn,
              password: data.password || 'Oluşturuldu',
              note: 'Yeni şifre ayrıca firmanın kayıtlı e-posta adresine gönderilmiştir.',
            });
          } else {
            toast.error('Şifre sıfırlanamadı.');
          }
        } catch {
          toast.error('Bağlantı hatası.');
        }
      },
    });
  };

  const handleImpersonateTenant = async (tenant: Tenant) => {
    if (!onImpersonateTenant) return;
    setImpersonatingVkn(tenant.vkn);
    try {
      const res = await adminFetch(`/api/tenants/${encodeURIComponent(tenant.vkn)}/impersonate`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        toast.error(data.error || 'Şirket hesabına giriş yapılamadı.');
        return;
      }
      toast.success(`${tenant.name} hesabına giriş yapıldı.`);
      onImpersonateTenant({
        user: data.user,
        sessionToken: data.sessionToken,
        tenant: {
          vkn: data.tenant?.vkn || tenant.vkn,
          name: data.tenant?.name || tenant.name,
          package: data.tenant?.package || tenant.package,
        },
      });
    } catch {
      toast.error('Bağlantı hatası nedeniyle hesaba giriş yapılamadı.');
    } finally {
      setImpersonatingVkn(null);
    }
  };

  const handleActivate = async (vkn: string) => {
    try {
      await adminFetch(`/api/tenants/${vkn}/activate`, { method: 'PUT' });
      fetchTenants();
      fetchActivationLogs();
      fetchPendingTimeout();
      toast.success('Firma başarıyla aktive edildi.');
    } catch {
      toast.error('Aktivasyon sırasında hata oluştu.');
    }
  };

  const handleToggleStatus = async (vkn: string) => {
    try {
      await adminFetch(`/api/tenants/${vkn}/toggle-status`, { method: 'PUT' });
      fetchTenants();
      toast.success('Firma durumu güncellendi.');
    } catch {
      toast.error('Durum güncellenemedi.');
    }
  };

  const handleRestoreNightlyBackup = () => {
    setConfirmDialog({
      title: 'Gece Yedeğini Geri Yükle',
      message:
        'Sunucudaki mevcut veritabanı (local_db.json) sıfırlanarak en son alınan gece yedeği (backup.json) yüklenecektir. Bu işlem geri alınamaz.',
      confirmLabel: 'Yedeği Geri Yükle',
      tone: 'amber',
      onConfirm: async () => {
        try {
          const res = await adminFetch('/api/restore-nightly-backup', { method: 'POST' });
          const data = await res.json();
          if (res.ok && data.success) {
            toast.success('Sistem yedeği başarıyla geri yüklendi.');
            refreshAll();
          } else {
            toast.error('Geri yükleme başarısız: ' + (data.error || 'Bilinmeyen hata'));
          }
        } catch (e: any) {
          toast.error('Hata: ' + e.message);
        }
      },
    });
  };

  const [isSyncingLocalToMysql, setIsSyncingLocalToMysql] = useState(false);
  const [lastLocalSyncSummary, setLastLocalSyncSummary] = useState<string | null>(null);

  const handleSyncLocalToMysql = (overwriteExisting: boolean) => {
    setConfirmDialog({
      title: overwriteExisting
        ? 'local_db.json Verilerini MySQL Üzerine Yazarak Aktar'
        : 'local_db.json Eksik Kayıtlarını MySQL Veritabanına Aktar',
      message: overwriteExisting
        ? 'Sunucudaki local_db.json dosyasındaki tüm firmalar, kullanıcılar ve tablolar aktif MySQL veritabanına aktarılacak; aynı ID’ye sahip mevcut kayıtlar local_db.json ile güncellenecektir.'
        : 'Sunucudaki local_db.json dosyasındaki yalnızca MySQL’de eksik olan firmalar, kullanıcılar ve tüm tablo kayıtları güvenle MySQL’e aktarılacaktır.',
      confirmLabel: 'MySQL’e Aktar',
      tone: 'indigo',
      onConfirm: async () => {
        setIsSyncingLocalToMysql(true);
        setLastLocalSyncSummary(null);
        try {
          const res = await adminFetch('/api/admin/sync-local-to-mysql', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ overwriteExisting }),
          });
          const data = await res.json();
          if (res.ok && data.success) {
            toast.success(data.message || 'MySQL aktarımı tamamlandı.');
            setLastLocalSyncSummary(data.message || 'Aktarım tamamlandı.');
            refreshAll();
          } else {
            const errMsg = data.error || data.message || 'MySQL aktarımı başarısız oldu.';
            toast.error(errMsg);
            setLastLocalSyncSummary(`Hata: ${errMsg}`);
          }
        } catch (e: any) {
          toast.error('Bağlantı hatası: ' + (e?.message || ''));
        } finally {
          setIsSyncingLocalToMysql(false);
        }
      },
    });
  };

  const handleClearLogs = async () => {
    try {
      const res = await adminFetch('/api/admin/clear-logs', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Loglar temizlendi.');
        fetchSystemStats();
      } else {
        toast.error(data.error || 'Loglar temizlenemedi.');
      }
    } catch {
      toast.error('Bağlantı hatası.');
    }
  };

  const handleClearCache = async () => {
    try {
      const res = await adminFetch('/api/admin/clear-cache', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || 'Önbellek boşaltıldı.');
        fetchSystemStats();
      } else {
        toast.error(data.error || 'Önbellek temizlenemedi.');
      }
    } catch {
      toast.error('Bağlantı hatası.');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'VKN',
      'Firma Adı',
      'E-Posta',
      'Telefon',
      'Sektör',
      'Paket',
      'Durum',
      'Doğrulama Kodu',
      'Doğrulanan E-Posta',
      'Doğrulama Saati',
      'Bitiş Tarihi',
    ];
    const escapeCell = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredTenants.map((t) => [
      t.vkn,
      t.name,
      t.email,
      t.phone || '',
      t.sector || '',
      t.package || '',
      t.status,
      t.verificationCode || '',
      t.verifiedEmail || '',
      t.emailVerifiedAt ? new Date(t.emailVerifiedAt).toLocaleString('tr-TR') : '',
      t.expirationDate ? new Date(t.expirationDate).toLocaleDateString('tr-TR') : '',
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCell).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `esila-firmalar-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredTenants.length} firma CSV olarak indirildi.`);
  };

  const toggleModule = (modId: string) => {
    setFormData((prev) => ({
      ...prev,
      modules: prev.modules.includes(modId)
        ? prev.modules.filter((m) => m !== modId)
        : [...prev.modules, modId],
    }));
  };

  const applyPackageTemplateToForm = (pkgName: string) => {
    const matched = packages.find((p) => p.name === pkgName || p.code === pkgName);
    if (!matched) {
      setFormData((prev) => ({ ...prev, package: pkgName }));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      package: matched.name,
      modules: matched.modules?.length ? [...matched.modules] : prev.modules,
      smsLimit: matched.smsLimit,
      emailLimit: matched.emailLimit,
    }));
    toast.success(`"${matched.name}" paketinin modül ve kotaları uygulandı.`);
  };

  const openNewTenantModal = () => {
    setIsEditing(false);
    const defaultPkg = packages.find((p) => p.isActive) || packages[0];
    setFormData({
      vkn: '',
      name: '',
      email: '',
      package: defaultPkg?.name || 'Aylık',
      sector: '',
      modules: defaultPkg?.modules?.length ? [...defaultPkg.modules] : [...MODULE_PRESETS.starter],
      expirationDate: '',
      smsLimit: defaultPkg?.smsLimit ?? 0,
      emailLimit: defaultPkg?.emailLimit ?? 0,
    });
    setIsModalOpen(true);
  };

  const openCreatePackageFlow = () => {
    setActiveTab('packages');
    setOpenCreatePackageSignal((n) => n + 1);
  };

  const navTabs: Array<{
    id: typeof activeTab;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    count?: number;
  }> = [
    { id: 'tenants', label: 'Şirketler & Lisans', icon: Building, count: tenants.length },
    { id: 'packages', label: 'Paket Yönetimi', icon: Package, count: packages.length },
    { id: 'payments', label: 'Ödeme Bildirimleri', icon: Landmark, count: kpis.pendingPayments },
    { id: 'sessionLogs', label: 'Oturum Kayıtları', icon: Activity },
    { id: 'logs', label: 'E-Posta Günlüğü', icon: Mail, count: emailLogs.length },
    { id: 'verificationLogs', label: 'Doğrulama Logları', icon: ShieldCheck, count: verificationLogs.length },
    { id: 'activationLogs', label: 'Aktivasyon Geçmişi', icon: History },
    { id: 'pendingTimeout', label: '30 Gün Bekleyenler', icon: Timer, count: pendingTimeoutTenants.length },
    { id: 'inactiveTenants', label: 'İnaktif Hesaplar', icon: UserX, count: inactiveTenants.length },
    { id: 'backup', label: 'Sistem & Yedekleme', icon: HardDrive },
  ];

  const activeTabMeta = navTabs.find((t) => t.id === activeTab) || navTabs[0];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Zümrüt Executive Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-gradient-to-b from-emerald-800 via-emerald-900 to-emerald-950 text-white flex-col border-r border-emerald-700/60 sticky top-0 h-screen select-none">
        <div className="px-5 pt-5 pb-4 border-b border-emerald-700/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center font-bold text-lg text-white shrink-0">
              E
            </div>
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-white truncate">Esila Ticari</div>
              <div className="text-xs font-semibold text-white/85 truncate">VKN Süper Admin</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-bold text-white transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-950/65 ring-1 ring-white/45 shadow-sm'
                    : 'hover:bg-emerald-700/55'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon size={17} className="text-white shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="text-xs font-mono font-bold tabular-nums text-white shrink-0">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-emerald-700/60 space-y-2">
          <button
            type="button"
            onClick={openNewTenantModal}
            className="w-full py-2.5 px-3 bg-white text-emerald-950 hover:bg-emerald-50 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <Plus size={15} /> Yeni Şirket Ekle
          </button>
          <button
            type="button"
            onClick={openCreatePackageFlow}
            className="w-full py-2 px-3 bg-emerald-700/60 hover:bg-emerald-700/80 text-white border border-white/25 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Package size={14} /> Yeni Paket Oluştur
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 px-3 text-white hover:bg-emerald-700/50 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Power size={14} /> Güvenli Çıkış
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Crisp Top Executive Header */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex justify-between items-center gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-emerald-800 text-white flex items-center justify-center font-bold text-sm shrink-0">
              E
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="font-medium text-slate-500">VKN Yönetim Merkezi</span>
                <span>/</span>
                <span className="font-semibold text-emerald-800 truncate">{activeTabMeta.label}</span>
              </div>
              <h1 className="text-base font-bold text-slate-900 truncate">
                {activeTabMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={refreshAll}
              className="px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <RefreshCcw size={14} className={isLoading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Tümünü Yenile</span>
            </button>
            {activeTab === 'packages' ? (
              <button
                type="button"
                onClick={openCreatePackageFlow}
                className="px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus size={15} /> Yeni Paket
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewTenantModal}
                className="px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus size={15} /> Yeni Şirket
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="lg:hidden px-3 py-2 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Power size={14} /> Çıkış
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Navigation Tabs */}
        <div className="lg:hidden px-4 pt-4">
          <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-slate-200 overflow-x-auto">
            {navTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      activeTab === tab.id ? 'text-emerald-100' : 'text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Executive KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <button
              type="button"
              onClick={() => {
                setActiveTab('tenants');
                setStatusFilter('');
                setExpiringOnly(false);
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-emerald-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Toplam Şirket</span>
                <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                  <Building size={14} />
                </div>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{kpis.total}</p>
              <p className="text-xs text-slate-400 mt-0.5">Kayıtlı VKN hesabı</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('tenants');
                setStatusFilter('Aktif');
                setExpiringOnly(false);
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-emerald-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Aktif Lisans</span>
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Shield size={14} />
                </div>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-2">{kpis.active}</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {kpis.total > 0 ? `%${Math.round((kpis.active / kpis.total) * 100)} aktif oran` : 'Aktif abonelikler'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('tenants');
                setStatusFilter('Bekliyor');
                setExpiringOnly(false);
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-amber-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Onay Bekleyen</span>
                <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Users size={14} />
                </div>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-2">{kpis.pending}</p>
              <p className="text-xs text-slate-400 mt-0.5">Yeni firma başvurusu</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('tenants');
                setStatusFilter('Aktif');
                setExpiringOnly(true);
              }}
              className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-red-300 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">15 Gün İçinde Biten</span>
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                    kpis.expiringSoon > 0 ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Clock size={14} />
                </div>
              </div>
              <p
                className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
                  kpis.expiringSoon > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {kpis.expiringSoon}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Yenileme takibi</p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-indigo-300 transition-colors col-span-2 lg:col-span-1"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium">Havale Bildirimi</span>
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Landmark size={14} />
                </div>
              </div>
              <p
                className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
                  kpis.pendingPayments > 0 ? 'text-indigo-600' : 'text-slate-900'
                }`}
              >
                {kpis.pendingPayments}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Kontrol bekleyen</p>
            </button>
          </div>

          {/* Visual Analytics & Server Telemetry Row (on Tenants Overview) */}
          {activeTab === 'tenants' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* 1. License Status Donut Chart */}
              <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Lisans Durumu Dağılımı</h3>
                    <p className="text-xs text-slate-400">Duruma göre filtrelemek için tıklayın</p>
                  </div>
                  <PieChartIcon size={16} className="text-slate-400" />
                </div>

                <div className="flex items-center gap-4 my-2">
                  <div className="w-36 h-36 relative shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusChartData.some((d) => d.value > 0) ? statusChartData : [{ name: 'Boş', value: 1, color: '#e2e8f0' }]}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={60}
                          paddingAngle={2}
                          stroke="none"
                        >
                          {(statusChartData.some((d) => d.value > 0)
                            ? statusChartData
                            : [{ name: 'Boş', value: 1, color: '#e2e8f0' }]
                          ).map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: any, name: any) => [`${val} firma`, name]}
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                            fontSize: '12px',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                        {kpis.total}
                      </span>
                      <span className="text-[11px] text-slate-400">Firma</span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2.5 min-w-0">
                    {statusChartData.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => {
                          setStatusFilter(statusFilter === item.name ? '' : item.name);
                          setExpiringOnly(false);
                        }}
                        className="w-full flex items-center justify-between text-xs hover:bg-slate-50 px-2 py-1.5 rounded-lg transition-colors"
                      >
                        <span className="flex items-center gap-2 text-slate-700 font-medium truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          {item.name}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          {item.value}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 2. Subscription Package Bar Chart */}
              <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Paket Dağılımı</h3>
                    <p className="text-xs text-slate-400">Abonelik planına göre şirket sayıları</p>
                  </div>
                  <BarChart3 size={16} className="text-slate-400" />
                </div>
                <div className="flex-1 min-h-[150px]">
                  {packageChartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={155}>
                      <BarChart data={packageChartData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          formatter={(val: any) => [`${val} şirket`, 'Adet']}
                          contentStyle={{
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" fill="#065f46" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-[155px] flex items-center justify-center text-xs text-slate-400">
                      Henüz paket verisi bulunmuyor.
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Visual Server Health Gauges */}
              <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Sunucu & Kaynak Sağlığı</h3>
                    <p className="text-xs text-slate-400">Anlık sistem tüketimi</p>
                  </div>
                  <Server size={16} className="text-slate-400" />
                </div>

                {systemStats ? (
                  <div className="grid grid-cols-2 gap-y-4 gap-x-3 items-center">
                    <CircularGauge
                      label="Bellek"
                      percent={systemStats.memory.usagePercentage}
                      detail={`${systemStats.memory.used}/${systemStats.memory.total} GB`}
                      color="#2563eb"
                      warn={Number(systemStats.memory.usagePercentage) > 85}
                    />
                    <CircularGauge
                      label="İşlemci"
                      percent={systemStats.cpu.usage}
                      detail={`${systemStats.cpu.cores} Çekirdek`}
                      color="#059669"
                      warn={Number(systemStats.cpu.usage) > 85}
                    />
                    <CircularGauge
                      label="Disk"
                      percent={systemStats.disk.usagePercentage}
                      detail={`${systemStats.disk.free} GB boş`}
                      color="#d97706"
                      warn={Number(systemStats.disk.usagePercentage) > 80}
                    />
                    <div className="pl-2 border-l border-slate-100">
                      <div className="text-xs font-medium text-slate-500">Aktif Bağlantı</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-emerald-800 mt-0.5">
                        {systemStats.activeConnections}
                      </div>
                      <div className="text-[11px] text-slate-400">Anlık oturum</div>
                    </div>
                  </div>
                ) : (
                  <div className="h-[140px] flex items-center justify-center text-xs text-slate-400">
                    Sunucu verileri yükleniyor...
                  </div>
                )}
              </div>
            </div>
          )}

        {/* TENANTS TAB */}
        {activeTab === 'tenants' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Toolbar */}
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Firma, VKN, e-posta veya telefon ara..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-700"
                >
                  <option value="">Tüm Sektörler</option>
                  {Object.keys(sectoralData).map((sec) => (
                    <option key={sec} value={sec}>
                      {sec} ({sectoralData[sec]})
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setExpiringOnly(false);
                  }}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-700"
                >
                  <option value="">Tüm Durumlar</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Bekliyor">Bekliyor</option>
                  <option value="Pasif">Pasif</option>
                </select>
                {expiringOnly && (
                  <button
                    type="button"
                    onClick={() => setExpiringOnly(false)}
                    className="px-2.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-center gap-1"
                  >
                    15 gün içinde bitenler <X size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download size={14} /> CSV İndir
                </button>
                <button
                  type="button"
                  onClick={fetchTenants}
                  className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCcw size={14} /> Yenile
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[1320px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">Firma & İletişim</th>
                    <th className="px-4 py-3 font-semibold">E-Posta Doğrulama</th>
                    <th className="px-4 py-3 font-semibold">Paket & Modüller</th>
                    <th className="px-4 py-3 font-semibold">SMS / E-Posta</th>
                    <th className="px-4 py-3 font-semibold">Lisans Bitiş</th>
                    <th className="px-4 py-3 font-semibold">Durum</th>
                    <th className="px-4 py-3 font-semibold">Şifre</th>
                    <th className="px-4 py-3 font-semibold text-right">İşlemler</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTenants.map((t) => {
                    const mods = parseTenantModules(t.modules);
                    const modNames = mods.map((m) => MODULES.find((x) => x.id === m)?.name || m).join(', ');
                    const expDate = t.expirationDate ? new Date(t.expirationDate) : null;
                    const daysLeft = expDate
                      ? Math.ceil((expDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                      : null;
                    const isExpired = daysLeft !== null && daysLeft < 0;
                    const initials = (t.name || t.vkn || 'E')
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase();

                    return (
                      <tr key={t.vkn} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {t.vkn}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900">
                                {t.name}
                                {Boolean(t.isEsilaCustomer) && (
                                  <span className="ml-2 text-[11px] font-medium text-emerald-700">· Esila Müşteri</span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                {t.email}
                                {t.phone ? ` · ${t.phone}` : ''}
                              </div>
                              {t.sector && <div className="text-[11px] text-slate-400 mt-0.5">{t.sector}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {t.verificationCode ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono tabular-nums text-xs font-bold tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                  {t.verificationCode}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    copyToClipboard(t.verificationCode || '');
                                    setCopiedVerificationKey(t.vkn);
                                    toast.success('Doğrulama kodu kopyalandı');
                                    setTimeout(() => setCopiedVerificationKey(null), 1800);
                                  }}
                                  className="text-slate-400 hover:text-emerald-700 p-0.5 cursor-pointer"
                                  title="Doğrulama kodunu kopyala"
                                >
                                  {copiedVerificationKey === t.vkn ? (
                                    <Check size={12} className="text-emerald-600" />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                </button>
                              </div>
                              {t.emailVerifiedAt && (
                                <div className="text-[11px] font-mono tabular-nums text-slate-600">
                                  {new Date(t.emailVerifiedAt).toLocaleString('tr-TR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="truncate max-w-[155px]" title={t.verifiedEmail || t.email}>
                                  {t.verifiedEmail || t.email}
                                </span>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVerificationLogSearch(t.vkn || t.email || '');
                                    setVerificationLogStatus('');
                                    setVerificationLogPage(1);
                                    setActiveTab('verificationLogs');
                                  }}
                                  className="text-emerald-700 hover:underline font-medium cursor-pointer shrink-0"
                                >
                                  Loglar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400">
                              <div>—</div>
                              <div className="text-[11px]">Manuel / Kodsuz</div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 max-w-[240px]">
                          <div className="text-xs font-semibold text-emerald-800">
                            {t.package || 'Aylık'} · {mods.length || 'Tümü'} modül
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5" title={modNames || 'Tümü'}>
                            {modNames || 'Tüm modüller'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          <div className="space-y-1.5 min-w-[110px]">
                            <div>
                              <div className="flex justify-between text-[11px]">
                                <span>SMS</span>
                                <span className="font-semibold text-slate-800">
                                  {t.smsCount || 0}/{Number(t.smsLimit) > 0 ? t.smsLimit : '∞'}
                                </span>
                              </div>
                              {Number(t.smsLimit) > 0 ? (
                                <div className="h-1 bg-slate-100 rounded-full overflow-hidden mt-0.5">
                                  <div
                                    className="h-full bg-emerald-600 rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.round(((t.smsCount || 0) / Number(t.smsLimit)) * 100))}%`,
                                    }}
                                  />
                                </div>
                              ) : null}
                            </div>
                            <div>
                              <div className="flex justify-between text-[11px]">
                                <span>Mail</span>
                                <span className="font-semibold text-slate-800">
                                  {t.emailCount || 0}/{Number(t.emailLimit) > 0 ? t.emailLimit : '∞'}
                                </span>
                              </div>
                              {Number(t.emailLimit) > 0 ? (
                                <div className="h-1 bg-slate-100 rounded-full overflow-hidden mt-0.5">
                                  <div
                                    className="h-full bg-blue-600 rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.round(((t.emailCount || 0) / t.emailLimit) * 100))}%`,
                                    }}
                                  />
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums text-xs font-semibold ${
                              isExpired ? 'text-red-600' : daysLeft !== null && daysLeft <= 15 ? 'text-amber-600' : 'text-slate-800'
                            }`}
                          >
                            {expDate ? expDate.toLocaleDateString('tr-TR') : 'Sınırsız'}
                          </div>
                          {daysLeft !== null && (
                            <div
                              className={`text-[11px] font-mono tabular-nums ${
                                isExpired ? 'text-red-500' : daysLeft <= 15 ? 'text-amber-600' : 'text-slate-400'
                              }`}
                            >
                              {isExpired ? `${Math.abs(daysLeft)} gün geçti` : `${daysLeft} gün kaldı`}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 mt-1">
                            <button
                              type="button"
                              onClick={() => handleExtendLicense(t, 1)}
                              className="text-[11px] text-emerald-700 hover:underline flex items-center gap-0.5"
                              title="Lisansı 1 ay uzat"
                            >
                              <CalendarPlus size={11} /> +1 Ay
                            </button>
                            <span className="text-slate-300">·</span>
                            <button
                              type="button"
                              onClick={() => handleExtendLicense(t, 12)}
                              className="text-[11px] text-blue-700 hover:underline"
                              title="Lisansı 1 yıl uzat"
                            >
                              +1 Yıl
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              t.status === 'Aktif'
                                ? 'text-emerald-700'
                                : t.status === 'Bekliyor'
                                ? 'text-amber-600'
                                : 'text-slate-500'
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="font-mono text-xs text-slate-600">{t.password ? '••••••' : '—'}</div>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(t)}
                            className="mt-1 text-[11px] text-slate-600 hover:text-slate-900 hover:underline flex items-center gap-1"
                          >
                            <KeyRound size={11} /> Şifre Sıfırla
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {onImpersonateTenant && (
                              <button
                                type="button"
                                disabled={impersonatingVkn === t.vkn}
                                onClick={() => handleImpersonateTenant(t)}
                                className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
                                title={`${t.name} hesabına tek tıkla giriş yap`}
                              >
                                <LogIn size={13} />
                                <span>{impersonatingVkn === t.vkn ? 'Giriliyor...' : 'Hesaba Gir'}</span>
                              </button>
                            )}
                            {t.status === 'Bekliyor' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleActivate(t.vkn)}
                                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-medium flex items-center gap-1"
                                >
                                  <UserCheck size={13} /> Onayla
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReject(t)}
                                  className="px-2.5 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-md text-xs font-medium"
                                >
                                  Reddet
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(t.vkn)}
                                className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md text-xs font-medium"
                              >
                                {t.status === 'Aktif' ? 'Pasife Al' : 'Aktif Et'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(t)}
                              className="px-2.5 py-1.5 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md text-xs font-medium"
                            >
                              Düzenle
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(t)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              title="Sil"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTenants.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">
                        Filtre kriterlerine uygun kayıtlı şirket bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PAYMENTS TAB */}
        {activeTab === 'payments' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <div>
                <h2 className="text-base font-bold text-slate-900">Havale / EFT Ödeme Bildirimleri</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Onaylanan ödemelerde ilgili firmanın lisans süresi otomatik +1 ay uzatılır.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchPaymentNotifications}
                className="px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 flex items-center gap-1.5"
              >
                <RefreshCcw size={14} /> Yenile
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Ref / Tarih</th>
                    <th className="px-4 py-3 font-semibold">Firma / VKN</th>
                    <th className="px-4 py-3 font-semibold">Gönderen / Banka</th>
                    <th className="px-4 py-3 font-semibold text-right">Tutar</th>
                    <th className="px-4 py-3 font-semibold">Not</th>
                    <th className="px-4 py-3 font-semibold">Durum</th>
                    <th className="px-4 py-3 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paymentNotifications.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900 text-xs">{item.id}</div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {item.createdAt ? new Date(item.createdAt).toLocaleString('tr-TR') : '-'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs font-mono text-slate-500">VKN: {item.vkn || '-'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{item.senderName || '-'}</div>
                        <div className="text-xs text-slate-500">{item.selectedBank || '-'}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {Number(item.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">{item.receiptNote || '-'}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            item.status === 'Onaylandı'
                              ? 'text-emerald-700'
                              : item.status === 'Reddedildi'
                              ? 'text-red-600'
                              : 'text-amber-600'
                          }
                        >
                          {item.status || 'Kontrol Bekliyor'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {item.status === 'Kontrol Bekliyor' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdatePaymentStatus(item.id, 'Onaylandı')}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 size={13} /> Onayla (+1 Ay)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdatePaymentStatus(item.id, 'Reddedildi')}
                              className="px-2.5 py-1.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-md text-xs font-medium"
                            >
                              Reddet
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Tamamlandı</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {paymentNotifications.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                        Henüz Havale / EFT ödeme bildirimi bulunmuyor.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* EMAIL LOGS TAB */}
        {activeTab === 'logs' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Mail Gönderim Logları</h2>
              <select
                value={emailLogPageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmailLogPageSize(val === 'all' ? 'all' : Number(val));
                  setEmailLogPage(1);
                }}
                className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs bg-white"
              >
                <option value={20}>20 kayıt</option>
                <option value={40}>40 kayıt</option>
                <option value="all">Tümü</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tarih</th>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">Alıcı</th>
                    <th className="px-4 py-3 font-semibold">Konu</th>
                    <th className="px-4 py-3 font-semibold">Durum</th>
                    <th className="px-4 py-3 font-semibold">Hata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const list =
                      emailLogPageSize === 'all'
                        ? emailLogs
                        : emailLogs.slice(
                            (emailLogPage - 1) * (emailLogPageSize as number),
                            emailLogPage * (emailLogPageSize as number)
                          );
                    return list.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {new Date(log.date).toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{log.vkn}</td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">{log.recipient}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{log.subject}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={log.status === 'Başarılı' ? 'text-emerald-700' : 'text-red-600'}>
                            {log.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate" title={log.errorMessage || ''}>
                          {log.errorMessage || '-'}
                        </td>
                      </tr>
                    ));
                  })()}
                  {emailLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                        Log kaydı bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {emailLogPageSize !== 'all' && emailLogs.length > (emailLogPageSize as number) && (
              <div className="px-4 py-3 border-t border-slate-200 flex justify-between items-center bg-slate-50 text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Toplam {emailLogs.length} kayıttan {(emailLogPage - 1) * (emailLogPageSize as number) + 1} -{' '}
                  {Math.min(emailLogPage * (emailLogPageSize as number), emailLogs.length)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={emailLogPage === 1}
                    onClick={() => setEmailLogPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 border border-slate-300 rounded-md bg-white disabled:opacity-50"
                  >
                    Önceki
                  </button>
                  <button
                    type="button"
                    disabled={emailLogPage * (emailLogPageSize as number) >= emailLogs.length}
                    onClick={() => setEmailLogPage((p) => p + 1)}
                    className="px-3 py-1 border border-slate-300 rounded-md bg-white disabled:opacity-50"
                  >
                    Sonraki
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* VERIFICATION LOGS TAB */}
        {activeTab === 'verificationLogs' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={verificationLogSearch}
                    onChange={(e) => {
                      setVerificationLogSearch(e.target.value);
                      setVerificationLogPage(1);
                    }}
                    placeholder="VKN, firma, e-posta veya doğrulama kodu ara..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <select
                  value={verificationLogStatus}
                  onChange={(e) => {
                    setVerificationLogStatus(e.target.value);
                    setVerificationLogPage(1);
                  }}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-700"
                >
                  <option value="">Tüm Durumlar</option>
                  <option value="Doğrulandı">Doğrulandı</option>
                  <option value="Gönderildi">Gönderildi</option>
                  <option value="Hatalı">Hatalı</option>
                  <option value="Kilitlendi">Kilitlendi</option>
                  <option value="Gönderim Hatası">Gönderim Hatası</option>
                </select>
                {(verificationLogSearch || verificationLogStatus) && (
                  <button
                    type="button"
                    onClick={() => {
                      setVerificationLogSearch('');
                      setVerificationLogStatus('');
                      setVerificationLogPage(1);
                    }}
                    className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900 border border-slate-300 bg-white rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <X size={13} /> Temizle
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={verificationLogPageSize}
                  onChange={(e) => {
                    const val = e.target.value;
                    setVerificationLogPageSize(val === 'all' ? 'all' : Number(val));
                    setVerificationLogPage(1);
                  }}
                  className="border border-slate-300 rounded-lg px-2.5 py-2 text-xs bg-white"
                >
                  <option value={20}>20 kayıt</option>
                  <option value={50}>50 kayıt</option>
                  <option value="all">Tümü</option>
                </select>
                <button
                  type="button"
                  onClick={fetchVerificationLogs}
                  className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCcw size={14} /> Yenile
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[1050px] text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tarih & Saat</th>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">Firma</th>
                    <th className="px-4 py-3 font-semibold">Doğrulanan E-Posta</th>
                    <th className="px-4 py-3 font-semibold">Doğrulama Kodu</th>
                    <th className="px-4 py-3 font-semibold">İşlem</th>
                    <th className="px-4 py-3 font-semibold">Durum</th>
                    <th className="px-4 py-3 font-semibold">IP</th>
                    <th className="px-4 py-3 font-semibold">Detay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const list =
                      verificationLogPageSize === 'all'
                        ? filteredVerificationLogs
                        : filteredVerificationLogs.slice(
                            (verificationLogPage - 1) * (verificationLogPageSize as number),
                            verificationLogPage * (verificationLogPageSize as number)
                          );
                    return list.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {new Date(log.date).toLocaleString('tr-TR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {log.vkn || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                          {log.tenantName || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {log.email}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {log.code ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono tabular-nums text-xs font-bold tracking-wider text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                                {log.code}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  copyToClipboard(log.code || '');
                                  setCopiedVerificationKey(log.id);
                                  toast.success('Doğrulama kodu kopyalandı');
                                  setTimeout(() => setCopiedVerificationKey(null), 1800);
                                }}
                                className="text-slate-400 hover:text-emerald-700 p-0.5 cursor-pointer"
                                title="Kodu kopyala"
                              >
                                {copiedVerificationKey === log.id ? (
                                  <Check size={12} className="text-emerald-600" />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              log.status === 'Doğrulandı'
                                ? 'text-emerald-700'
                                : log.status === 'Gönderildi'
                                ? 'text-blue-700'
                                : log.status === 'Hatalı'
                                ? 'text-amber-700'
                                : 'text-red-600'
                            }
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                          {log.ipAddress || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 max-w-md break-words">
                          {log.details || '—'}
                        </td>
                      </tr>
                    ));
                  })()}
                  {filteredVerificationLogs.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                        Henüz e-posta doğrulama kaydı bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ACTIVATION LOGS TAB */}
        {activeTab === 'activationLogs' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Aktivasyon Geçmişi</h2>
              <select
                value={activationLogPageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setActivationLogPageSize(val === 'all' ? 'all' : Number(val));
                  setActivationLogPage(1);
                }}
                className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs bg-white"
              >
                <option value={20}>20 kayıt</option>
                <option value={40}>40 kayıt</option>
                <option value="all">Tümü</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tarih</th>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">Firma</th>
                    <th className="px-4 py-3 font-semibold">İşlem</th>
                    <th className="px-4 py-3 font-semibold">Durum</th>
                    <th className="px-4 py-3 font-semibold">Detay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const list =
                      activationLogPageSize === 'all'
                        ? activationLogs
                        : activationLogs.slice(
                            (activationLogPage - 1) * (activationLogPageSize as number),
                            activationLogPage * (activationLogPageSize as number)
                          );
                    return list.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {new Date(log.date).toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">{log.vkn}</td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">{log.tenantName}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{log.action}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={log.status === 'Başarılı' ? 'text-emerald-700' : 'text-red-600'}>
                            {log.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 max-w-md break-words">{log.details || '-'}</td>
                      </tr>
                    ));
                  })()}
                  {activationLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                        Aktivasyon geçmişi bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PENDING TIMEOUT TAB */}
        {activeTab === 'pendingTimeout' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">30 Günden Fazla Bekleyen Hesaplar</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Firma Adı</th>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">E-Posta</th>
                    <th className="px-4 py-3 font-semibold">Kayıt Tarihi</th>
                    <th className="px-4 py-3 font-semibold text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingTimeoutTenants.map((t) => (
                    <tr key={t.vkn} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.vkn}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{t.email}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600">
                        {t.createdAt ? new Date(t.createdAt).toLocaleDateString('tr-TR') : '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleActivate(t.vkn)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-medium"
                          >
                            Onayla
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReject(t)}
                            className="px-2.5 py-1 border border-red-200 text-red-700 hover:bg-red-50 rounded-md text-xs font-medium"
                          >
                            Reddet
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pendingTimeoutTenants.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                        30 günden fazla bekleyen başvuru bulunmuyor.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* INACTIVE TENANTS TAB */}
        {activeTab === 'inactiveTenants' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">30 Gündür Giriş Yapmayan Aktif Hesaplar</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Firma Adı</th>
                    <th className="px-4 py-3 font-semibold">VKN</th>
                    <th className="px-4 py-3 font-semibold">E-Posta</th>
                    <th className="px-4 py-3 font-semibold">Son Giriş Tarihi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inactiveTenants.map((t) => (
                    <tr key={t.vkn} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{t.name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{t.vkn}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{t.email}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-600">
                        {t.lastLoginDate ? new Date(t.lastLoginDate).toLocaleString('tr-TR') : 'Hiç giriş yapılmadı'}
                      </td>
                    </tr>
                  ))}
                  {inactiveTenants.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-500">
                        30 gündür giriş yapmayan hesap bulunmuyor.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SESSION LOGS TAB */}
        {activeTab === 'sessionLogs' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Oturum Logları</h2>
              <select
                value={sessionLogPageSize}
                onChange={(e) => {
                  const val = e.target.value;
                  setSessionLogPageSize(val === 'all' ? 'all' : Number(val));
                  setSessionLogPage(1);
                }}
                className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs bg-white"
              >
                <option value={20}>20 kayıt</option>
                <option value={40}>40 kayıt</option>
                <option value="all">Tümü</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Tarih / Saat</th>
                    <th className="px-4 py-3 font-semibold">Firma (VKN)</th>
                    <th className="px-4 py-3 font-semibold">Kullanıcı</th>
                    <th className="px-4 py-3 font-semibold">IP Adresi</th>
                    <th className="px-4 py-3 font-semibold">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const list =
                      sessionLogPageSize === 'all'
                        ? sessionLogs
                        : sessionLogs.slice(
                            (sessionLogPage - 1) * (sessionLogPageSize as number),
                            sessionLogPage * (sessionLogPageSize as number)
                          );
                    return list.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {new Date(log.date).toLocaleString('tr-TR')}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">
                          {log.tenantName || log.vkn}{' '}
                          <span className="font-mono text-slate-400">({log.vkn})</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{log.username}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">{log.ipAddress || '-'}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <span className={log.action === 'Giriş' ? 'text-emerald-700' : 'text-red-600'}>
                            {log.action}
                          </span>
                        </td>
                      </tr>
                    ));
                  })()}
                  {sessionLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                        Oturum geçmişi bulunamadı.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {sessionLogPageSize !== 'all' && sessionLogs.length > (sessionLogPageSize as number) && (
              <div className="px-4 py-3 border-t border-slate-200 flex justify-between items-center bg-slate-50 text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  Toplam {sessionLogs.length} kayıttan {(sessionLogPage - 1) * (sessionLogPageSize as number) + 1} -{' '}
                  {Math.min(sessionLogPage * (sessionLogPageSize as number), sessionLogs.length)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={sessionLogPage === 1}
                    onClick={() => setSessionLogPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 border border-slate-300 rounded-md bg-white disabled:opacity-50"
                  >
                    Önceki
                  </button>
                  <button
                    type="button"
                    disabled={sessionLogPage * (sessionLogPageSize as number) >= sessionLogs.length}
                    onClick={() => setSessionLogPage((p) => p + 1)}
                    className="px-3 py-1 border border-slate-300 rounded-md bg-white disabled:opacity-50"
                  >
                    Sonraki
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* BACKUP & MAINTENANCE TAB */}
        {activeTab === 'backup' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Sistem Bakımı ve Kurtarma</h2>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="border border-amber-200 rounded-xl p-5 bg-amber-50/40 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-amber-900 mb-2">
                    <Database size={20} />
                    <h3 className="font-bold text-base">Gece Yedeğini Geri Yükle</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Sunucuda her gece otomatik alınan <code className="bg-white px-1 rounded">backup.json</code> yedeğini
                    aktif veritabanı üzerine geri yükler. Bu işlem geri alınamaz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestoreNightlyBackup}
                  className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Upload size={15} /> Son Gece Yedeğini Geri Yükle
                </button>
              </div>

              <div className="border border-emerald-200 rounded-xl p-5 bg-emerald-50/40 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-emerald-900 mb-2">
                    <Database size={20} />
                    <h3 className="font-bold text-base">local_db.json → MySQL Aktar</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Sunucudaki <code className="bg-white px-1 rounded">local_db.json</code> dosyasında birikmiş tüm firmaları,
                    kullanıcıları ve kayıtları aktif MySQL veritabanına kayıpsız aktarır. Aktarım sonrası yeni kurulumda
                    <code className="bg-white px-1 rounded">local_db.json</code> dosyasına bağımlılık kalmaz.
                  </p>
                  {lastLocalSyncSummary && (
                    <div className="mt-2.5 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-lg px-3 py-2">
                      {lastLocalSyncSummary}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isSyncingLocalToMysql}
                    onClick={() => handleSyncLocalToMysql(false)}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Database size={14} /> {isSyncingLocalToMysql ? 'Aktarılıyor...' : 'Eksikleri Aktar'}
                  </button>
                  <button
                    type="button"
                    disabled={isSyncingLocalToMysql}
                    onClick={() => handleSyncLocalToMysql(true)}
                    className="py-2.5 px-3 border border-emerald-300 bg-white hover:bg-emerald-50 disabled:opacity-50 text-emerald-800 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Upload size={14} /> Tam Eşitle (Güncelle)
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/40 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 text-slate-900 mb-2">
                    <HardDrive size={20} />
                    <h3 className="font-bold text-base">Sunucu Disk ve Önbellek Bakımı</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Biriken sistem loglarını temizleyerek veya geçici önbelleği boşaltarak sunucu disk alanı açabilirsiniz.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleClearLogs}
                    className="py-2.5 px-3 border border-red-200 bg-white hover:bg-red-50 text-red-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={14} /> Logları Temizle
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCache}
                    className="py-2.5 px-3 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Activity size={14} /> Önbelleği Boşalt
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'packages' && (
          <PackageManagerSection
            packages={packages}
            modules={MODULES}
            modulePresets={MODULE_PRESETS}
            authToken={authToken}
            onRefresh={fetchPackages}
            onUnauthorized={onLogout}
            onRequestConfirm={(dialog) => setConfirmDialog(dialog)}
            externalOpenCreateSignal={openCreatePackageSignal}
          />
        )}
        </main>
      </div>

      {/* Create / Edit Tenant Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? 'Firma Bilgilerini Düzenle' : 'Yeni Firma Tanımla'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600">VKN *</label>
                  <input
                    required
                    type="text"
                    value={formData.vkn}
                    disabled={isEditing}
                    onChange={(e) => setFormData({ ...formData, vkn: e.target.value })}
                    className={`w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono ${
                      isEditing ? 'bg-slate-100 text-slate-500' : ''
                    }`}
                    placeholder="1111111111"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Firma Adı *</label>
                  <input
                    required
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    placeholder="Örnek Ticaret A.Ş."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Yönetici E-Postası *</label>
                  <input
                    required
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    placeholder="admin@firma.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Sektör</label>
                  <select
                    value={formData.sector || ''}
                    onChange={(e) => setFormData({ ...formData, sector: e.target.value })}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Seçiniz</option>
                    <option value="Bilişim & Teknoloji">Bilişim & Teknoloji</option>
                    <option value="Perakende & Mağazacılık">Perakende & Mağazacılık</option>
                    <option value="Toptan Ticaret">Toptan Ticaret</option>
                    <option value="Üretim & İmalat">Üretim & İmalat</option>
                    <option value="Gıda & Tarım">Gıda & Tarım</option>
                    <option value="İnşaat & Yapı">İnşaat & Yapı</option>
                    <option value="Eğitim & Danışmanlık">Eğitim & Danışmanlık</option>
                    <option value="Sağlık & Medikal">Sağlık & Medikal</option>
                    <option value="Otomotiv & Lojistik">Otomotiv & Lojistik</option>
                    <option value="Hizmet & Diğer">Hizmet & Diğer</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Lisans Paketi *</label>
                  <select
                    value={formData.package}
                    onChange={(e) => applyPackageTemplateToForm(e.target.value)}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    {packages.length > 0 ? (
                      <>
                        {!packages.some((p) => p.name === formData.package) && formData.package && (
                          <option value={formData.package}>{formData.package} (Mevcut)</option>
                        )}
                        {packages.map((pkg) => (
                          <option key={pkg.id} value={pkg.name}>
                            {pkg.name} — {formatPackagePrice(pkg.price, pkg.currency)} /{' '}
                            {formatPackagePeriod(pkg.billingPeriod, pkg.durationMonths)}
                            {!pkg.isActive ? ' (Pasif)' : ''}
                          </option>
                        ))}
                      </>
                    ) : (
                      <>
                        <option value="Aylık">Aylık Paket (1 Ay)</option>
                        <option value="Yıllık">Yıllık Paket (1 Yıl)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {isEditing && (
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Lisans Bitiş Tarihi</label>
                    <input
                      type="date"
                      value={formData.expirationDate}
                      onChange={(e) => setFormData({ ...formData, expirationDate: e.target.value })}
                      className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="text-xs font-semibold text-slate-600">SMS Limiti (0 = Sınırsız)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.smsLimit || 0}
                    onChange={(e) => setFormData({ ...formData, smsLimit: Number(e.target.value) || 0 })}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">E-Posta Limiti (0 = Sınırsız)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.emailLimit || 0}
                    onChange={(e) => setFormData({ ...formData, emailLimit: Number(e.target.value) || 0 })}
                    className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-semibold text-slate-600">
                    Aktif Modüller ({formData.modules.length}/{MODULES.length})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, modules: [...MODULE_PRESETS.starter] })}
                      className="px-2 py-1 text-[11px] border border-slate-200 rounded hover:bg-slate-50 text-slate-600"
                    >
                      Başlangıç
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, modules: [...MODULE_PRESETS.standard] })}
                      className="px-2 py-1 text-[11px] border border-slate-200 rounded hover:bg-slate-50 text-slate-600"
                    >
                      Standart
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, modules: [...MODULE_PRESETS.all] })}
                      className="px-2 py-1 text-[11px] border border-emerald-200 bg-emerald-50 rounded text-emerald-700 font-medium"
                    >
                      Tümü
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MODULES.map((mod) => (
                    <label
                      key={mod.id}
                      className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 px-2.5 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-100"
                    >
                      <input
                        type="checkbox"
                        checked={formData.modules.includes(mod.id)}
                        onChange={() => toggleModule(mod.id)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="truncate">{mod.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-black text-white rounded-lg flex items-center gap-1.5 text-xs font-semibold"
                >
                  {isEditing ? 'Değişiklikleri Kaydet' : 'Tanımla ve Oluştur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Confirmation Modal (replaces browser confirm) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{confirmDialog.title}</h3>
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 text-sm text-slate-600 leading-relaxed">{confirmDialog.message}</div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-white rounded-lg text-xs font-semibold"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  await action();
                }}
                className={`px-4 py-2 text-white rounded-lg text-xs font-semibold ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-red-600 hover:bg-red-700'
                    : confirmDialog.tone === 'amber'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-slate-900 hover:bg-black'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credentials Result Modal (replaces browser alert) */}
      {credentialModal && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setCredentialModal(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{credentialModal.title}</h3>
              <button
                type="button"
                onClick={() => setCredentialModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">VKN</span>
                  <span className="font-mono font-bold text-slate-900">{credentialModal.vkn}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Yönetici Şifresi</span>
                  <span className="font-mono font-bold text-emerald-700 text-sm">{credentialModal.password}</span>
                </div>
              </div>
              <p className="text-xs text-slate-500">{credentialModal.note}</p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  copyToClipboard(`VKN: ${credentialModal.vkn}\nŞifre: ${credentialModal.password}`);
                  setCopiedCred(true);
                  toast.success('Giriş bilgileri kopyalandı.');
                  setTimeout(() => setCopiedCred(false), 2000);
                }}
                className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                {copiedCred ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                {copiedCred ? 'Kopyalandı' : 'Bilgileri Kopyala'}
              </button>
              <button
                type="button"
                onClick={() => setCredentialModal(null)}
                className="px-4 py-2 bg-slate-900 hover:bg-black text-white rounded-lg text-xs font-semibold"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
