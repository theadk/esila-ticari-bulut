import React, { useMemo, useRef } from 'react';
import {
  X,
  Save,
  User,
  Building2,
  Phone,
  Mail,
  MapPin,
  Landmark,
  FileText,
  CreditCard,
  ShieldAlert,
  Check,
  Briefcase,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
} from 'lucide-react';
import { Customer } from '../types';

interface ProvinceOption {
  id: number;
  name: string;
  districts: { id: number; name: string }[];
}

interface CariFormModalProps {
  isOpen: boolean;
  isEditing: boolean;
  formData: Customer;
  setFormData: React.Dispatch<React.SetStateAction<Customer>>;
  provinces: ProvinceOption[];
  districts: { id: number; name: string }[];
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

const toStr = (val: unknown): string => (val === null || val === undefined ? '' : String(val));

const formatIbanDisplay = (raw: unknown) => {
  const clean = toStr(raw).replace(/\s+/g, '').toUpperCase();
  if (!clean) return 'TR__ ____ ____ ____ ____ ____ __';
  return clean.replace(/(.{4})/g, '$1 ').trim();
};

const getInitials = (name?: unknown, company?: unknown) => {
  const source = (toStr(company) || toStr(name)).trim();
  if (!source) return '';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const formatTry = (val: number) =>
  Number(val || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + ' ₺';

export const CariFormModal: React.FC<CariFormModalProps> = ({
  isOpen,
  isEditing,
  formData,
  setFormData,
  provinces,
  districts,
  onClose,
  onSubmit,
}) => {
  const identityRef = useRef<HTMLDivElement>(null);
  const commercialRef = useRef<HTMLDivElement>(null);
  const addressRef = useRef<HTMLDivElement>(null);
  const efaturaRef = useRef<HTMLDivElement>(null);
  const financeRef = useRef<HTMLDivElement>(null);

  const nameStr = toStr(formData.name).trim();
  const companyStr = toStr(formData.companyName).trim();
  const phoneStr = toStr(formData.phone).trim();
  const emailStr = toStr(formData.email).trim();
  const taxNumberStr = toStr(formData.taxNumber).trim();
  const taxOfficeStr = toStr(formData.taxOffice).trim();
  const addressStr = toStr(formData.address).trim();

  const isIndividual = formData.customerType === 'Şahıs';
  const expectedTaxLen = isIndividual ? 11 : 10;
  const taxDigits = taxNumberStr.replace(/\D/g, '');
  const isTaxValid = taxDigits.length === expectedTaxLen;

  const cleanIban = toStr(formData.iban).replace(/\s+/g, '').toUpperCase();
  const isIbanValid = cleanIban.startsWith('TR') && cleanIban.length === 26;

  const displayTitle = isIndividual
    ? nameStr || companyStr || 'Yeni Şahıs Carisi'
    : companyStr || nameStr || 'Yeni Kurumsal Cari';

  const displaySubtitle = isIndividual
    ? companyStr || 'Bireysel Hesap'
    : nameStr
    ? `Yetkili: ${nameStr}`
    : 'Kurumsal Firma Hesabı';

  const initials = getInitials(nameStr, companyStr);

  const balanceNum = Number(formData.balance) || 0;
  const riskLimitNum = Number(formData.riskLimit) || 0;
  const riskExceeded = riskLimitNum > 0 && balanceNum > riskLimitNum;
  const riskRatio = riskLimitNum > 0 ? Math.min(100, Math.max(0, (balanceNum / riskLimitNum) * 100)) : 0;

  const completeness = useMemo(() => {
    const checks = [
      {
        key: 'identity',
        label: 'Kimlik & Ünvan',
        done: Boolean(isIndividual ? nameStr : companyStr),
        ref: identityRef,
      },
      {
        key: 'contact',
        label: 'İletişim (Tel / E-posta)',
        done: Boolean(phoneStr || emailStr),
        ref: identityRef,
      },
      {
        key: 'commercial',
        label: isIndividual ? 'TCKN & Vergi Dairesi' : 'VKN & Vergi Dairesi',
        done: Boolean(taxNumberStr || taxOfficeStr),
        ref: commercialRef,
      },
      {
        key: 'address',
        label: 'Adres & Konum',
        done: Boolean(formData.city || addressStr),
        ref: addressRef,
      },
      {
        key: 'efatura',
        label: 'E-Fatura Profili',
        done: Boolean(formData.efaturaType),
        ref: efaturaRef,
      },
    ];
    const doneCount = checks.filter((c) => c.done).length;
    return {
      checks,
      doneCount,
      total: checks.length,
      percent: Math.round((doneCount / checks.length) * 100),
    };
  }, [addressStr, companyStr, emailStr, formData.city, formData.efaturaType, isIndividual, nameStr, phoneStr, taxNumberStr, taxOfficeStr]);

  const isRequiredReady = isIndividual
    ? Boolean(nameStr)
    : Boolean(companyStr);

  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cari-modal-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 sm:px-7 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
              {isIndividual ? <User size={20} /> : <Building2 size={20} />}
            </div>
            <div className="min-w-0">
              <h3 id="cari-modal-title" className="text-lg font-bold text-slate-900 truncate">
                {isEditing ? 'Cari Hesap Kartını Düzenle' : 'Yeni Cari Hesap Oluştur'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Müşteri veya tedarikçi kartını oluştururken sağdaki önizlemeden anlık kontrol edin.
              </p>
            </div>
          </div>

          {/* Quick Section Jump Links (Desktop) */}
          <div className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-lg shrink-0">
            {[
              { label: 'Kimlik', ref: identityRef },
              { label: 'Ticari', ref: commercialRef },
              { label: 'Adres', ref: addressRef },
              { label: 'E-Fatura', ref: efaturaRef },
              { label: 'Finans', ref: financeRef },
            ].map((sec) => (
              <button
                key={sec.label}
                type="button"
                onClick={() => scrollToSection(sec.ref)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-white rounded-md transition-colors whitespace-nowrap"
              >
                {sec.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Main 2-Column Body */}
        <form onSubmit={onSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto bg-slate-50/70">
            {/* LEFT COLUMN: Structured Interactive Form */}
            <div className="lg:col-span-7 xl:col-span-8 p-5 sm:p-7 space-y-7 bg-white lg:border-r border-slate-200">
              {/* Risk Warning Banner (clean hairline border, no thick left bar) */}
              {isEditing && riskExceeded && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                  <ShieldAlert className="text-red-600 shrink-0 mt-0.5" size={18} />
                  <div className="text-xs text-red-800 leading-relaxed">
                    <span className="font-semibold block text-red-900">Risk Limiti Aşımı</span>
                    Bu carinin güncel bakiyesi (<span className="font-mono font-semibold tabular-nums">{formatTry(balanceNum)}</span>),
                    tanımlı risk limitini (<span className="font-mono font-semibold tabular-nums">{formatTry(riskLimitNum)}</span>) aşmaktadır.
                  </div>
                </div>
              )}

              {/* SECTION 1: Entity Type & Role Selectors */}
              <div ref={identityRef} className="space-y-5 scroll-mt-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-800 font-mono text-xs font-bold flex items-center justify-center">
                      01
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">Hesap Türü & Kimlik Bilgileri</h4>
                  </div>
                  <span className="text-xs text-slate-400">Zorunlu alanlar *</span>
                </div>

                {/* Visual Selector Cards: Cari Türü + Bağlantı Tipi */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2">Cari Türü</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, customerType: 'Şahıs', taxNumber: '' })}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                          isIndividual
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isIndividual ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <User size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Şahıs</div>
                          <div className="text-[11px] text-slate-500 truncate">TCKN · Bireysel</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, customerType: 'Tüzel', taxNumber: '' })}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                          !isIndividual
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            !isIndividual ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Building2 size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Tüzel</div>
                          <div className="text-[11px] text-slate-500 truncate">VKN · Kurumsal</div>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2">Bağlantı Tipi</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: 'Alıcı' })}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                          formData.type === 'Alıcı'
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            formData.type === 'Alıcı' ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <ArrowDownLeft size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Alıcı</div>
                          <div className="text-[11px] text-slate-500 truncate">Müşteri</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, type: 'Satıcı' })}
                        className={`p-3 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                          formData.type === 'Satıcı'
                            ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-700'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            formData.type === 'Satıcı' ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <ArrowUpRight size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">Satıcı</div>
                          <div className="text-[11px] text-slate-500 truncate">Tedarikçi</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Identity & Contact Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {isIndividual ? 'Ad Soyad *' : 'Yetkili Adı Soyadı'}
                    </label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        required={isIndividual}
                        type="text"
                        value={formData.name || ''}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="Örn: Ahmet Yılmaz"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {isIndividual ? 'Firma Adı (İsteğe Bağlı)' : 'Firma Ünvanı *'}
                    </label>
                    <div className="relative">
                      <Briefcase size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        required={!isIndividual}
                        type="text"
                        value={formData.companyName || ''}
                        onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="Örn: Yılmaz Ticaret Ltd. Şti."
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Telefon</label>
                    <div className="relative">
                      <Phone size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        value={formData.phone || ''}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="05XX XXX XX XX"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">E-Posta</label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="email"
                        value={formData.email || ''}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="ornek@firma.com"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Commercial & Tax */}
              <div ref={commercialRef} className="space-y-4 pt-2 border-t border-slate-100 scroll-mt-4">
                <div className="flex items-center gap-2 pt-3">
                  <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-800 font-mono text-xs font-bold flex items-center justify-center">
                    02
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">Vergi & Banka Bilgileri</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Vergi Dairesi</label>
                    <div className="relative">
                      <Landmark size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        value={formData.taxOffice || ''}
                        onChange={(e) => setFormData({ ...formData, taxOffice: e.target.value })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="Örn: Kadıköy V.D."
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        {isIndividual ? 'TC Kimlik Numarası' : 'Vergi Numarası'}
                      </label>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          isTaxValid ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {taxDigits.length}/{expectedTaxLen}
                      </span>
                    </div>
                    <div className="relative">
                      <FileText size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        maxLength={expectedTaxLen}
                        value={formData.taxNumber || ''}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '');
                          setFormData({ ...formData, taxNumber: val });
                        }}
                        className="w-full pl-10 pr-9 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder={isIndividual ? '11 Haneli TC Kimlik No' : '10 Haneli Vergi No'}
                      />
                      {isTaxValid && (
                        <Check size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600" />
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700">IBAN Numarası</label>
                      {cleanIban.length > 0 && (
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            isIbanValid ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {cleanIban.length}/26 {isIbanValid ? '· Geçerli TR IBAN' : ''}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <CreditCard size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        value={formData.iban || ''}
                        onChange={(e) => setFormData({ ...formData, iban: e.target.value.toUpperCase() })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-wider border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="TR00 0000 0000 0000 0000 0000 00"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: Address */}
              <div ref={addressRef} className="space-y-4 pt-2 border-t border-slate-100 scroll-mt-4">
                <div className="flex items-center gap-2 pt-3">
                  <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-800 font-mono text-xs font-bold flex items-center justify-center">
                    03
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">Adres & Konum</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">İl (Şehir)</label>
                    <select
                      value={formData.city || ''}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value, district: '' })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                    >
                      <option value="">İl Seçin</option>
                      {provinces.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">İlçe</label>
                    <select
                      value={formData.district || ''}
                      onChange={(e) => setFormData({ ...formData, district: e.target.value })}
                      disabled={!formData.city || districts.length === 0}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">İlçe Seçin</option>
                      {districts.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Açık Adres</label>
                    <textarea
                      rows={2}
                      value={formData.address || ''}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all resize-none"
                      placeholder="Mahalle, Cadde/Sokak, Bina No, Daire..."
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 4: E-Fatura Defaults */}
              <div ref={efaturaRef} className="space-y-4 pt-2 border-t border-slate-100 scroll-mt-4">
                <div className="flex items-center justify-between pt-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-800 font-mono text-xs font-bold flex items-center justify-center">
                      04
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">E-Fatura Varsayılanları</h4>
                  </div>
                  <span className="text-xs text-slate-400">Otomatik fatura tercihi</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Fatura Formatı</label>
                    <select
                      value={formData.efaturaType || ''}
                      onChange={(e) => setFormData({ ...formData, efaturaType: e.target.value })}
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                    >
                      <option value="">Otomatik / Seçiniz</option>
                      <option value="E-Fatura">E-Fatura (Mükellef)</option>
                      <option value="E-Arşiv">E-Arşiv (Son Tüketici)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Fatura Türü (GİB)</label>
                    <select
                      value={formData.efaturaInvoiceType || ''}
                      onChange={(e) => setFormData({ ...formData, efaturaInvoiceType: e.target.value })}
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                    >
                      <option value="">Seçiniz</option>
                      <option value="SATIS">Satış</option>
                      <option value="IADE">İade</option>
                      <option value="TEVKIFAT">Tevkifat</option>
                      <option value="ISTISNA">İstisna</option>
                      <option value="OZELMATRAH">Özel Matrah</option>
                      <option value="IHRACKAYITLI">İhraç Kayıtlı</option>
                      <option value="SGK">SGK</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Senaryo Türü</label>
                    <select
                      value={formData.efaturaScenario || ''}
                      onChange={(e) => setFormData({ ...formData, efaturaScenario: e.target.value })}
                      className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                    >
                      <option value="">Seçiniz</option>
                      <option value="TICARIFATURA">Ticari Fatura</option>
                      <option value="TEMELFATURA">Temel Fatura</option>
                      <option value="EARSIVFATURA">E-Arşiv Fatura</option>
                      <option value="KAMUFATURA">Kamu Faturası</option>
                      <option value="YOLCUBERABERFATURA">Yolcu Beraberi Fatura</option>
                      <option value="IHRACAT">İhracat Faturası</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION 5: Financial & Risk */}
              <div ref={financeRef} className="space-y-4 pt-2 border-t border-slate-100 scroll-mt-4">
                <div className="flex items-center gap-2 pt-3">
                  <span className="w-6 h-6 rounded-md bg-emerald-50 text-emerald-800 font-mono text-xs font-bold flex items-center justify-center">
                    05
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">Finansal Durum & Risk Limiti</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Cari Durumu</label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                      {(['Aktif', 'Pasif'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setFormData({ ...formData, status: st })}
                          className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                            formData.status === st
                              ? st === 'Aktif'
                                ? 'bg-emerald-800 text-white shadow-sm'
                                : 'bg-slate-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    {formData.status === 'Pasif' && (
                      <p className="text-[11px] text-amber-700 mt-1.5 leading-snug">
                        Pasif cari hesap ile satış, tahsilat, ödeme veya fatura işlemi yapılamaz.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Açılış Bakiyesi (₺)</label>
                    <div className="relative">
                      <Wallet size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="number"
                        step="0.01"
                        value={formData.balance}
                        onChange={(e) => setFormData({ ...formData, balance: Number(e.target.value) })}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Risk Limiti (₺)</label>
                    <div className="relative">
                      <ShieldAlert size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="number"
                        step="0.01"
                        value={formData.riskLimit || ''}
                        onChange={(e) =>
                          setFormData({ ...formData, riskLimit: Number(e.target.value) || undefined })
                        }
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 transition-all"
                        placeholder="Örn: 50000"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Live Visual Cari Preview & Readiness */}
            <div className="lg:col-span-5 xl:col-span-4 p-5 sm:p-6 bg-slate-50/90 space-y-5 lg:sticky lg:top-0 self-start">
              <div className="text-xs font-semibold text-slate-500 flex items-center justify-between">
                <span>Canlı Cari Kart Önizlemesi</span>
                <span className="font-mono tabular-nums text-emerald-800">{completeness.percent}% hazır</span>
              </div>

              {/* Digital Emerald Cari Identity Card */}
              <div className="rounded-2xl bg-gradient-to-br from-emerald-800 via-emerald-900 to-emerald-950 text-white p-5 border border-emerald-700/60 shadow-lg space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center font-bold text-base tracking-wide shrink-0">
                      {initials || (isIndividual ? <User size={20} /> : <Building2 size={20} />)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-base font-bold text-white truncate" title={displayTitle}>
                        {displayTitle}
                      </div>
                      <div className="text-xs text-emerald-100/85 truncate mt-0.5">{displaySubtitle}</div>
                    </div>
                  </div>
                </div>

                {/* Unboxed Metadata Row */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-emerald-100/90 pt-1 border-t border-white/15">
                  <span className="font-semibold text-white">{formData.customerType}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formData.type === 'Alıcı' ? 'Alıcı (Müşteri)' : 'Satıcı (Tedarikçi)'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formData.status}</span>
                  {formData.efaturaType && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formData.efaturaType}</span>
                    </>
                  )}
                </div>

                {/* Key Identification & Contact Details */}
                <div className="space-y-2 text-xs text-emerald-50/90">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-200/80">{isIndividual ? 'TCKN' : 'VKN'}</span>
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {formData.taxNumber || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-200/80">Vergi Dairesi</span>
                    <span className="truncate font-medium text-white max-w-[170px]">
                      {formData.taxOffice || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-200/80">Telefon</span>
                    <span className="font-mono tabular-nums text-white">{formData.phone || '—'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-200/80">Konum</span>
                    <span className="truncate text-white max-w-[170px]">
                      {formData.city
                        ? `${formData.district ? `${formData.district}, ` : ''}${formData.city}`
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* IBAN Strip */}
                <div className="pt-3 border-t border-white/15">
                  <div className="text-[11px] text-emerald-200/75 mb-1">IBAN Hesabı</div>
                  <div className="font-mono text-xs tracking-wider text-white/95 break-all leading-relaxed">
                    {formatIbanDisplay(formData.iban || '')}
                  </div>
                </div>

                {/* Balance & Risk Bar */}
                <div className="pt-3 border-t border-white/15 grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] text-emerald-200/75">Açılış Bakiyesi</div>
                    <div className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
                      {formatTry(balanceNum)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-emerald-200/75">Risk Limiti</div>
                    <div className="text-sm font-mono font-bold tabular-nums text-white mt-0.5">
                      {riskLimitNum > 0 ? formatTry(riskLimitNum) : 'Limitsiz'}
                    </div>
                  </div>

                  {riskLimitNum > 0 && (
                    <div className="col-span-2 pt-1">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-emerald-200/80">Risk Kullanımı</span>
                        <span className="font-mono tabular-nums font-semibold text-white">
                          %{Math.round(riskRatio)} {riskExceeded ? '· Limit Aşıldı' : ''}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            riskExceeded
                              ? 'bg-red-400'
                              : riskRatio >= 80
                              ? 'bg-amber-300'
                              : 'bg-emerald-300'
                          }`}
                          style={{ width: `${riskRatio}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Profile Completeness Checklist */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Kart Tamamlanma Durumu</span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {completeness.doneCount}/{completeness.total}
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 rounded-full transition-all duration-200"
                    style={{ width: `${completeness.percent}%` }}
                  />
                </div>
                <ul className="space-y-1.5 pt-1">
                  {completeness.checks.map((item) => (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => scrollToSection(item.ref)}
                        className="w-full flex items-center justify-between py-1 text-left text-xs hover:text-emerald-800 transition-colors"
                      >
                        <span className={item.done ? 'text-slate-700 font-medium' : 'text-slate-400'}>
                          {item.label}
                        </span>
                        <span
                          className={`font-mono text-[11px] ${
                            item.done ? 'text-emerald-700 font-semibold' : 'text-slate-300'
                          }`}
                        >
                          {item.done ? 'Tamam' : 'Eksik'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Sticky Modal Footer */}
          <div className="px-5 sm:px-7 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-slate-500">
              {isRequiredReady ? (
                <span className="text-emerald-800 font-medium">
                  Temel bilgiler hazır, cari kartını kaydedebilirsiniz.
                </span>
              ) : (
                <span>
                  Devam etmek için{' '}
                  <strong className="text-slate-700">
                    {isIndividual ? 'Ad Soyad' : 'Firma Ünvanı'}
                  </strong>{' '}
                  alanını doldurun.
                </span>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-xl transition-colors flex items-center gap-2 shadow-sm"
              >
                <Save size={16} />
                {isEditing ? 'Değişiklikleri Kaydet' : 'Cariyi Kaydet'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
