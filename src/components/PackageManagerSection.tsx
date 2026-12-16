import React, { useMemo, useState } from 'react';
import {
  Package,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  Search,
  Star,
  Users,
  MessageSquare,
  Mail,
  Layers,
  X,
  Power,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';

export type BillingPeriod =
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly'
  | 'unlimited'
  | 'custom';

export interface LicensePackage {
  id: string;
  code: string;
  name: string;
  description: string;
  price: number;
  currency: 'TRY' | 'USD' | 'EUR';
  billingPeriod: BillingPeriod;
  durationMonths: number;
  modules: string[];
  smsLimit: number;
  emailLimit: number;
  maxUsers: number;
  badgeText: string;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
  tenantCount?: number;
}

export interface ModuleOption {
  id: string;
  name: string;
}

interface PackageManagerSectionProps {
  packages: LicensePackage[];
  modules: ModuleOption[];
  modulePresets: {
    starter: string[];
    standard: string[];
    all: string[];
  };
  authToken: string;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
  onRequestConfirm: (dialog: {
    title: string;
    message: string;
    confirmLabel: string;
    tone?: 'danger' | 'primary' | 'amber';
    onConfirm: () => Promise<void> | void;
  }) => void;
  externalOpenCreateSignal?: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
};

export const formatPackagePeriod = (period: BillingPeriod, durationMonths: number): string => {
  switch (period) {
    case 'monthly':
      return 'Aylık (1 Ay)';
    case 'quarterly':
      return '3 Aylık';
    case 'semiannual':
      return '6 Aylık';
    case 'yearly':
      return 'Yıllık (12 Ay)';
    case 'unlimited':
      return 'Sınırsız';
    case 'custom':
      return `${durationMonths} Aylık`;
    default:
      return `${durationMonths} Ay`;
  }
};

export const formatPackagePrice = (price: number, currency: string = 'TRY'): string => {
  const sym = CURRENCY_SYMBOLS[currency] || '₺';
  const formatted = Number(price || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: Number(price || 0) % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return currency === 'TRY' ? `${formatted} ${sym}` : `${sym}${formatted}`;
};

const PERIOD_MONTHS: Record<BillingPeriod, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
  yearly: 12,
  unlimited: 1200,
  custom: 1,
};

interface PackageFormState {
  id?: string;
  name: string;
  code: string;
  description: string;
  price: number;
  currency: 'TRY' | 'USD' | 'EUR';
  billingPeriod: BillingPeriod;
  durationMonths: number;
  modules: string[];
  smsLimit: number;
  emailLimit: number;
  maxUsers: number;
  badgeText: string;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
}

export const PackageManagerSection: React.FC<PackageManagerSectionProps> = ({
  packages,
  modules,
  modulePresets,
  authToken,
  onRefresh,
  onUnauthorized,
  onRequestConfirm,
  externalOpenCreateSignal = 0,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [form, setForm] = useState<PackageFormState>({
    name: '',
    code: '',
    description: '',
    price: 1500,
    currency: 'TRY',
    billingPeriod: 'monthly',
    durationMonths: 1,
    modules: [...modulePresets.standard],
    smsLimit: 500,
    emailLimit: 2500,
    maxUsers: 5,
    badgeText: '',
    isFeatured: false,
    isActive: true,
    sortOrder: packages.length + 1,
  });

  const moduleNameById = useMemo(() => {
    const map = new Map<string, string>();
    modules.forEach((m) => map.set(m.id, m.name));
    return map;
  }, [modules]);

  const openCreateModal = () => {
    setIsEditing(false);
    setForm({
      name: '',
      code: '',
      description: '',
      price: 1500,
      currency: 'TRY',
      billingPeriod: 'monthly',
      durationMonths: 1,
      modules: [...modulePresets.standard],
      smsLimit: 500,
      emailLimit: 2500,
      maxUsers: 5,
      badgeText: '',
      isFeatured: false,
      isActive: true,
      sortOrder: packages.length + 1,
    });
    setIsModalOpen(true);
  };

  React.useEffect(() => {
    if (externalOpenCreateSignal > 0) {
      openCreateModal();
    }
  }, [externalOpenCreateSignal]);

  const openEditModal = (pkg: LicensePackage) => {
    setIsEditing(true);
    setForm({
      id: pkg.id,
      name: pkg.name,
      code: pkg.code,
      description: pkg.description,
      price: pkg.price,
      currency: pkg.currency || 'TRY',
      billingPeriod: pkg.billingPeriod,
      durationMonths: pkg.durationMonths,
      modules: Array.isArray(pkg.modules) ? [...pkg.modules] : [],
      smsLimit: pkg.smsLimit || 0,
      emailLimit: pkg.emailLimit || 0,
      maxUsers: pkg.maxUsers || 0,
      badgeText: pkg.badgeText || '',
      isFeatured: Boolean(pkg.isFeatured),
      isActive: Boolean(pkg.isActive),
      sortOrder: pkg.sortOrder || 0,
    });
    setIsModalOpen(true);
  };

  const openDuplicateModal = (pkg: LicensePackage) => {
    setIsEditing(false);
    setForm({
      name: `${pkg.name} (Kopya)`,
      code: `${pkg.code}_2`,
      description: pkg.description,
      price: pkg.price,
      currency: pkg.currency || 'TRY',
      billingPeriod: pkg.billingPeriod,
      durationMonths: pkg.durationMonths,
      modules: Array.isArray(pkg.modules) ? [...pkg.modules] : [],
      smsLimit: pkg.smsLimit || 0,
      emailLimit: pkg.emailLimit || 0,
      maxUsers: pkg.maxUsers || 0,
      badgeText: pkg.badgeText || '',
      isFeatured: false,
      isActive: true,
      sortOrder: packages.length + 1,
    });
    setIsModalOpen(true);
  };

  const stats = useMemo(() => {
    const activeCount = packages.filter((p) => p.isActive).length;
    const totalSubscribers = packages.reduce((sum, p) => sum + Number(p.tenantCount || 0), 0);
    const tryPrices = packages.filter((p) => p.currency === 'TRY' && p.price > 0).map((p) => p.price);
    const avgPrice =
      tryPrices.length > 0 ? Math.round(tryPrices.reduce((a, b) => a + b, 0) / tryPrices.length) : 0;
    return {
      total: packages.length,
      active: activeCount,
      subscribers: totalSubscribers,
      avgPrice,
    };
  }, [packages]);

  const filteredPackages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return packages.filter((pkg) => {
      if (statusFilter === 'active' && !pkg.isActive) return false;
      if (statusFilter === 'inactive' && pkg.isActive) return false;
      if (!q) return true;
      return (
        pkg.name.toLowerCase().includes(q) ||
        pkg.code.toLowerCase().includes(q) ||
        (pkg.description || '').toLowerCase().includes(q) ||
        (pkg.badgeText || '').toLowerCase().includes(q)
      );
    });
  }, [packages, searchTerm, statusFilter]);

  const handlePeriodChange = (period: BillingPeriod) => {
    setForm((prev) => ({
      ...prev,
      billingPeriod: period,
      durationMonths: period === 'custom' ? Math.max(1, prev.durationMonths || 1) : PERIOD_MONTHS[period],
    }));
  };

  const toggleModule = (modId: string) => {
    setForm((prev) => ({
      ...prev,
      modules: prev.modules.includes(modId)
        ? prev.modules.filter((m) => m !== modId)
        : [...prev.modules, modId],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || form.name.trim().length < 2) {
      toast.error('Paket adı en az 2 karakter olmalıdır.');
      return;
    }
    if (form.modules.length === 0) {
      toast.error('Paket için en az 1 modül seçmelisiniz.');
      return;
    }

    setIsSaving(true);
    try {
      const url = isEditing && form.id ? `/api/packages/${encodeURIComponent(form.id)}` : '/api/packages';
      const method = isEditing && form.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: form.name.trim(),
          code: form.code.trim(),
          description: form.description.trim(),
          price: Number(form.price) || 0,
          currency: form.currency,
          billingPeriod: form.billingPeriod,
          durationMonths: Number(form.durationMonths) || 1,
          modules: form.modules,
          smsLimit: Number(form.smsLimit) || 0,
          emailLimit: Number(form.emailLimit) || 0,
          maxUsers: Number(form.maxUsers) || 0,
          badgeText: form.badgeText.trim(),
          isFeatured: form.isFeatured,
          isActive: form.isActive,
          sortOrder: Number(form.sortOrder) || 0,
        }),
      });

      if (res.status === 401) {
        toast.error('Süper Admin oturumunuz sona erdi. Lütfen yeniden giriş yapın.');
        onUnauthorized();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error || 'Paket kaydedilemedi.');
        return;
      }

      toast.success(isEditing ? 'Lisans paketi güncellendi.' : 'Yeni lisans paketi oluşturuldu.');
      setIsModalOpen(false);
      await onRefresh();
    } catch {
      toast.error('Sunucu bağlantısında hata oluştu.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (pkg: LicensePackage) => {
    setTogglingId(pkg.id);
    try {
      const res = await fetch(`/api/packages/${encodeURIComponent(pkg.id)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ...pkg,
          isActive: !pkg.isActive,
        }),
      });

      if (res.status === 401) {
        toast.error('Oturum süresi doldu.');
        onUnauthorized();
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast.error(data?.error || 'Paket durumu güncellenemedi.');
        return;
      }

      toast.success(
        !pkg.isActive ? `"${pkg.name}" paketi yayına alındı.` : `"${pkg.name}" paketi pasife alındı.`
      );
      await onRefresh();
    } catch {
      toast.error('Durum güncellenemedi.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = (pkg: LicensePackage) => {
    const subWarning =
      pkg.tenantCount && pkg.tenantCount > 0
        ? ` Bu paketi şu anda ${pkg.tenantCount} firma kullanıyor. Paket silinse bile mevcut firmaların lisansları korunur ancak yeni kayıtlarda bu paket seçilemez.`
        : '';

    onRequestConfirm({
      title: 'Lisans Paketini Sil',
      message: `"${pkg.name}" paketini kalıcı olarak silmek istediğinize emin misiniz?${subWarning}`,
      confirmLabel: 'Paketi Sil',
      tone: 'danger',
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/packages/${encodeURIComponent(pkg.id)}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${authToken}`,
            },
          });
          if (res.status === 401) {
            toast.error('Oturum süresi doldu.');
            onUnauthorized();
            return;
          }
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            toast.error(data?.error || 'Paket silinemedi.');
            return;
          }
          toast.success(`"${pkg.name}" paketi silindi.`);
          await onRefresh();
        } catch {
          toast.error('Silme işlemi sırasında hata oluştu.');
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Package KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Tanımlı Paket</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Package size={14} />
            </div>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{stats.total}</p>
          <p className="text-xs text-slate-400 mt-0.5">Katalogdaki toplam paket</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Yayında (Aktif)</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Sparkles size={14} />
            </div>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-2">{stats.active}</p>
          <p className="text-xs text-slate-400 mt-0.5">Kayıt ekranında seçilebilir</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Eşleşen Abone</span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
              <Users size={14} />
            </div>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{stats.subscribers}</p>
          <p className="text-xs text-slate-400 mt-0.5">Bu paketleri kullanan firma</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium">Ortalama Fiyat</span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
              <Layers size={14} />
            </div>
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatPackagePrice(stats.avgPrice, 'TRY')}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">TL paket ortalaması</p>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Paket adı, kod veya açıklama ara..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
            />
          </div>
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs shrink-0">
            {(
              [
                { id: 'all', label: 'Tümü' },
                { id: 'active', label: 'Aktif' },
                { id: 'inactive', label: 'Pasif' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white text-emerald-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus size={15} /> Yeni Paket Oluştur
        </button>
      </div>

      {/* Packages Grid */}
      {filteredPackages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <Package size={24} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">Eşleşen paket bulunamadı</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Yeni bir lisans paketi oluşturarak modül setlerini, kotaları ve fiyatlandırmayı tanımlayabilirsiniz.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-bold"
          >
            <Plus size={14} /> İlk Paketi Oluştur
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredPackages.map((pkg) => {
            const modCount = Array.isArray(pkg.modules) ? pkg.modules.length : 0;
            const modPct = modules.length > 0 ? Math.round((modCount / modules.length) * 100) : 0;
            const previewMods = (pkg.modules || []).slice(0, 6);
            const extraModCount = Math.max(0, modCount - previewMods.length);

            return (
              <div
                key={pkg.id}
                className={`bg-white rounded-xl border flex flex-col justify-between transition-all ${
                  pkg.isFeatured && pkg.isActive
                    ? 'border-emerald-600 ring-1 ring-emerald-600/20'
                    : 'border-slate-200 hover:border-slate-300'
                } ${!pkg.isActive ? 'opacity-75 bg-slate-50/70' : ''}`}
              >
                <div className="p-5 space-y-4">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-slate-900 truncate">{pkg.name}</h3>
                        {Boolean(pkg.isFeatured) && (
                          <Star size={14} className="text-emerald-700 fill-emerald-700 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-600">{pkg.code}</span>
                        <span>•</span>
                        <span>{formatPackagePeriod(pkg.billingPeriod, pkg.durationMonths)}</span>
                        {pkg.badgeText && (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-emerald-700">{pkg.badgeText}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={togglingId === pkg.id}
                      onClick={() => handleToggleActive(pkg)}
                      title={pkg.isActive ? 'Pasife Al' : 'Yayına Al'}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 border transition-colors shrink-0 ${
                        pkg.isActive
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Power size={11} />
                      {pkg.isActive ? 'Aktif' : 'Pasif'}
                    </button>
                  </div>

                  {/* Price */}
                  <div className="pt-1 border-t border-slate-100">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {formatPackagePrice(pkg.price, pkg.currency)}
                      </span>
                      <span className="text-xs text-slate-500">
                        / {formatPackagePeriod(pkg.billingPeriod, pkg.durationMonths)}
                      </span>
                    </div>
                    {pkg.description && (
                      <p className="text-xs text-slate-500 mt-1.5 leading-relaxed line-clamp-2">
                        {pkg.description}
                      </p>
                    )}
                  </div>

                  {/* Quotas Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                        <MessageSquare size={11} className="text-slate-400" />
                        SMS
                      </div>
                      <div className="text-xs font-mono font-bold tabular-nums text-slate-800 mt-1">
                        {pkg.smsLimit > 0 ? pkg.smsLimit.toLocaleString('tr-TR') : 'Sınırsız'}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                        <Mail size={11} className="text-slate-400" />
                        E-Posta
                      </div>
                      <div className="text-xs font-mono font-bold tabular-nums text-slate-800 mt-1">
                        {pkg.emailLimit > 0 ? pkg.emailLimit.toLocaleString('tr-TR') : 'Sınırsız'}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 font-medium">
                        <Users size={11} className="text-slate-400" />
                        Kullanıcı
                      </div>
                      <div className="text-xs font-mono font-bold tabular-nums text-slate-800 mt-1">
                        {pkg.maxUsers > 0 ? `${pkg.maxUsers} Kişi` : 'Sınırsız'}
                      </div>
                    </div>
                  </div>

                  {/* Module Coverage */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700">Dahil Modüller</span>
                      <span className="font-mono font-bold tabular-nums text-emerald-800">
                        {modCount} / {modules.length}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full transition-all"
                        style={{ width: `${modPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {previewMods.map((modId) => (
                        <span
                          key={modId}
                          className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5"
                        >
                          {moduleNameById.get(modId) || modId}
                        </span>
                      ))}
                      {extraModCount > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                          +{extraModCount} diğer
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="px-5 py-3 bg-slate-50/80 border-t border-slate-200 rounded-b-xl flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 font-medium">
                    <strong className="font-mono tabular-nums text-slate-800">
                      {pkg.tenantCount || 0}
                    </strong>{' '}
                    firma kullanıyor
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(pkg)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-emerald-900 hover:bg-white border border-transparent hover:border-slate-200 rounded-lg flex items-center gap-1 transition-colors"
                    >
                      <Pencil size={13} /> Düzenle
                    </button>
                    <button
                      type="button"
                      onClick={() => openDuplicateModal(pkg)}
                      title="Paketi Çoğalt"
                      className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-white border border-transparent hover:border-slate-200 rounded-lg transition-colors"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(pkg)}
                      title="Paketi Sil"
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Package Modal with Live Preview */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-800 text-white flex items-center justify-center">
                  <Package size={16} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {isEditing ? 'Lisans Paketini Düzenle' : 'Yeni Lisans Paketi Oluştur'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Fiyat, lisans süresi, kota limitleri ve dahil edilecek modülleri belirleyin.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                {/* Main Form Column */}
                <div className="lg:col-span-8 p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-slate-700">Paket Adı *</label>
                      <input
                        required
                        type="text"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="Örn: Profesyonel Yıllık"
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Paket Kodu</label>
                      <input
                        type="text"
                        value={form.code}
                        onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                        placeholder="Otomatik"
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-emerald-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Kısa Açıklama</label>
                    <textarea
                      rows={2}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="Bu paketin hedef işletme profilini ve avantajlarını kısaca yazın..."
                      className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  {/* Pricing & Period */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Fiyat *</label>
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.price}
                        onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-emerald-700"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Para Birimi</label>
                      <select
                        value={form.currency}
                        onChange={(e) =>
                          setForm({ ...form, currency: e.target.value as 'TRY' | 'USD' | 'EUR' })
                        }
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
                      >
                        <option value="TRY">TRY (₺)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                      </select>
                    </div>
                    <div className={form.billingPeriod === 'custom' ? '' : 'sm:col-span-2'}>
                      <label className="text-xs font-semibold text-slate-700">Lisans Periyodu</label>
                      <select
                        value={form.billingPeriod}
                        onChange={(e) => handlePeriodChange(e.target.value as BillingPeriod)}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
                      >
                        <option value="monthly">Aylık (1 Ay)</option>
                        <option value="quarterly">3 Aylık</option>
                        <option value="semiannual">6 Aylık</option>
                        <option value="yearly">Yıllık (12 Ay)</option>
                        <option value="unlimited">Sınırsız</option>
                        <option value="custom">Özel Süre (Ay)</option>
                      </select>
                    </div>
                    {form.billingPeriod === 'custom' && (
                      <div>
                        <label className="text-xs font-semibold text-slate-700">Süre (Ay)</label>
                        <input
                          type="number"
                          min="1"
                          max="1200"
                          value={form.durationMonths}
                          onChange={(e) =>
                            setForm({ ...form, durationMonths: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:border-emerald-700"
                        />
                      </div>
                    )}
                  </div>

                  {/* Quotas */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="text-xs font-semibold text-slate-700">SMS Limiti (0 = Sınırsız)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.smsLimit}
                        onChange={(e) => setForm({ ...form, smsLimit: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700">E-Posta Limiti (0 = Sınırsız)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.emailLimit}
                        onChange={(e) => setForm({ ...form, emailLimit: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Kullanıcı Limiti (0 = Sınırsız)</label>
                      <input
                        type="number"
                        min="0"
                        value={form.maxUsers}
                        onChange={(e) => setForm({ ...form, maxUsers: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </div>

                  {/* Display Settings */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                    <div className="sm:col-span-2">
                      <label className="text-xs font-semibold text-slate-700">Vurgu Notu (Opsiyonel)</label>
                      <input
                        type="text"
                        value={form.badgeText}
                        onChange={(e) => setForm({ ...form, badgeText: e.target.value })}
                        placeholder="Örn: En Popüler, %20 İndirimli, Yeni"
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-700">Sıralama No</label>
                      <input
                        type="number"
                        min="0"
                        value={form.sortOrder}
                        onChange={(e) => setForm({ ...form, sortOrder: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full mt-1 border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-1">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={form.isFeatured}
                        onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>Öne Çıkan Paket (Tavsiye Edilen)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span>Kayıt ve Ödeme Ekranlarında Aktif</span>
                    </label>
                  </div>

                  {/* Modules Selection */}
                  <div className="pt-2 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <label className="text-xs font-bold text-slate-800">
                        Paket Modülleri ({form.modules.length}/{modules.length})
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, modules: [...modulePresets.starter] })}
                          className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50 text-slate-600"
                        >
                          Başlangıç
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, modules: [...modulePresets.standard] })}
                          className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50 text-slate-600"
                        >
                          Standart
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, modules: [...modulePresets.all] })}
                          className="px-2 py-1 text-[11px] font-semibold border border-emerald-200 bg-emerald-50 rounded text-emerald-800"
                        >
                          Tümü
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, modules: ['dashboard'] })}
                          className="px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded hover:bg-slate-50 text-slate-500"
                        >
                          Temizle
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {modules.map((mod) => {
                        const checked = form.modules.includes(mod.id);
                        return (
                          <label
                            key={mod.id}
                            className={`flex items-center gap-2 text-xs px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 font-semibold'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleModule(mod.id)}
                              className="rounded text-emerald-700 focus:ring-emerald-600"
                            />
                            <span className="truncate">{mod.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Live Preview Column */}
                <div className="lg:col-span-4 bg-slate-50/80 p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Canlı Paket Önizleme
                    </div>

                    <div
                      className={`bg-white rounded-xl border p-5 space-y-4 shadow-xs ${
                        form.isFeatured
                          ? 'border-emerald-600 ring-1 ring-emerald-600/20'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-base font-bold text-slate-900">
                              {form.name.trim() || 'Yeni Lisans Paketi'}
                            </h4>
                            {Boolean(form.isFeatured) && (
                              <Star size={14} className="text-emerald-700 fill-emerald-700 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {formatPackagePeriod(form.billingPeriod, form.durationMonths)}
                            {form.badgeText.trim() && (
                              <span className="text-emerald-700 font-semibold">
                                {' '}
                                • {form.badgeText.trim()}
                              </span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                            form.isActive
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {form.isActive ? 'Yayında' : 'Taslak'}
                        </span>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        <div className="text-2xl font-bold font-mono tabular-nums text-emerald-900">
                          {formatPackagePrice(form.price, form.currency)}
                        </div>
                        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                          {form.description.trim() ||
                            'Paket açıklaması kayıt ve teklif ekranlarında burada görünecektir.'}
                        </p>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-1.5">
                            <Check size={13} className="text-emerald-700" />
                            Aktif Modül
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {form.modules.length} / {modules.length}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-1.5">
                            <Check size={13} className="text-emerald-700" />
                            SMS Kotası
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {form.smsLimit > 0 ? form.smsLimit.toLocaleString('tr-TR') : 'Sınırsız'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-1.5">
                            <Check size={13} className="text-emerald-700" />
                            E-Posta Kotası
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {form.emailLimit > 0 ? form.emailLimit.toLocaleString('tr-TR') : 'Sınırsız'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="flex items-center gap-1.5">
                            <Check size={13} className="text-emerald-700" />
                            Kullanıcı Limiti
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {form.maxUsers > 0 ? `${form.maxUsers} Kullanıcı` : 'Sınırsız'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 text-[11px] text-emerald-900 leading-relaxed">
                      Bu paket kaydedildiğinde <strong>Yeni Firma Tanımla</strong> ekranında anında seçilebilir hale gelir ve firmanın modül ile kota limitlerini otomatik doldurur.
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 sticky bottom-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 rounded-lg text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                >
                  <Check size={14} />
                  {isSaving ? 'Kaydediliyor...' : isEditing ? 'Paketi Güncelle' : 'Paketi Oluştur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
