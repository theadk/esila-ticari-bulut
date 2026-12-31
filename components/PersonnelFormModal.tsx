import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  X,
  Save,
  User,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  Building2,
  Calendar,
  CreditCard,
  ShieldCheck,
  HeartPulse,
  Wallet,
  CheckCircle2,
  AlertCircle,
  Droplets,
  ChevronRight,
  ChevronLeft,
  LayoutList,
  Layers,
  BadgeCheck,
  Clock,
  UserCheck,
  UserMinus,
  Palmtree,
} from "lucide-react";
import { Personnel } from "../types";
import { formatSafeDateTR } from "./PersonnelAnalyticsPanel";

interface PersonnelFormModalProps {
  isOpen: boolean;
  isEditing: boolean;
  formData: Personnel;
  setFormData: React.Dispatch<React.SetStateAction<Personnel>>;
  existingDepartments: string[];
  existingBranches: string[];
  companyName?: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

type FormSectionId = "kimlik" | "iletisim" | "istihdam" | "finans";

const BLOOD_TYPES = [
  "A Rh+",
  "A Rh-",
  "B Rh+",
  "B Rh-",
  "AB Rh+",
  "AB Rh-",
  "0 Rh+",
  "0 Rh-",
];

const DEFAULT_DEPARTMENTS = [
  "Yönetim",
  "Satış",
  "Teknik Servis",
  "Muhasebe",
  "Depo & Lojistik",
  "İnsan Kaynakları",
];

const SECTIONS: {
  id: FormSectionId;
  step: number;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    id: "kimlik",
    step: 1,
    title: "Kimlik & Kişisel",
    subtitle: "Ad, TC, doğum & kan grubu",
    icon: User,
  },
  {
    id: "iletisim",
    step: 2,
    title: "İletişim & Acil",
    subtitle: "Telefon, e-posta & adres",
    icon: Phone,
  },
  {
    id: "istihdam",
    step: 3,
    title: "İstihdam & Görev",
    subtitle: "Departman, pozisyon & tarih",
    icon: Briefcase,
  },
  {
    id: "finans",
    step: 4,
    title: "Maaş, IBAN & SGK",
    subtitle: "Ücret, avans & resmi kayıtlar",
    icon: Wallet,
  },
];

const formatIbanDisplay = (raw: string): string => {
  const cleaned = raw.replace(/\s+/g, "").toUpperCase().slice(0, 26);
  return cleaned.replace(/(.{4})(?=.)/g, "$1 ").trim();
};

export const PersonnelFormModal: React.FC<PersonnelFormModalProps> = ({
  isOpen,
  isEditing,
  formData,
  setFormData,
  existingDepartments,
  existingBranches,
  companyName,
  onClose,
  onSubmit,
}) => {
  const [activeSection, setActiveSection] = useState<FormSectionId>("kimlik");
  const [showAllSections, setShowAllSections] = useState(false);

  const departmentSuggestions = useMemo(() => {
    const merged = new Set<string>([
      ...existingDepartments,
      ...DEFAULT_DEPARTMENTS,
    ]);
    return Array.from(merged).slice(0, 8);
  }, [existingDepartments]);

  const branchSuggestions = useMemo(() => {
    const merged = new Set<string>(
      existingBranches.length > 0 ? existingBranches : ["Merkez Şube"],
    );
    return Array.from(merged).slice(0, 6);
  }, [existingBranches]);

  const validation = useMemo(() => {
    const missing: { field: string; section: FormSectionId }[] = [];
    if (!formData.firstName?.trim())
      missing.push({ field: "Ad", section: "kimlik" });
    if (!formData.lastName?.trim())
      missing.push({ field: "Soyad", section: "kimlik" });
    if (!formData.tcNo?.trim())
      missing.push({ field: "TC Kimlik No", section: "kimlik" });
    if (!formData.phone?.trim())
      missing.push({ field: "Telefon", section: "iletisim" });
    if (!formData.department?.trim())
      missing.push({ field: "Departman", section: "istihdam" });
    if (!formData.position?.trim())
      missing.push({ field: "Görev / Pozisyon", section: "istihdam" });
    if (!formData.startDate?.trim())
      missing.push({ field: "İşe Başlama Tarihi", section: "istihdam" });

    // Overall richness score across 14 key fields
    const checks = [
      Boolean(formData.firstName?.trim()),
      Boolean(formData.lastName?.trim()),
      (formData.tcNo?.replace(/\D/g, "").length || 0) === 11,
      Boolean(formData.birthDate),
      Boolean(formData.bloodType?.trim()),
      Boolean(formData.phone?.trim()),
      Boolean(formData.email?.trim()),
      Boolean(formData.address?.trim()),
      Boolean(formData.emergencyContactName?.trim()),
      Boolean(formData.department?.trim()),
      Boolean(formData.position?.trim()),
      Boolean(formData.startDate),
      Number(formData.salary) > 0,
      Boolean(formData.iban?.trim()) && Boolean(formData.socialSecurityNo?.trim()),
    ];
    const completedCount = checks.filter(Boolean).length;
    const progress = Math.round((completedCount / checks.length) * 100);

    const sectionReady: Record<FormSectionId, boolean> = {
      kimlik:
        Boolean(formData.firstName?.trim()) &&
        Boolean(formData.lastName?.trim()) &&
        Boolean(formData.tcNo?.trim()),
      iletisim: Boolean(formData.phone?.trim()),
      istihdam:
        Boolean(formData.department?.trim()) &&
        Boolean(formData.position?.trim()) &&
        Boolean(formData.startDate),
      finans: Number(formData.salary) > 0 || Boolean(formData.iban?.trim()),
    };

    return { missing, progress, sectionReady };
  }, [formData]);

  if (!isOpen) return null;

  const fullName =
    `${formData.firstName || ""} ${formData.lastName || ""}`.trim() ||
    "Yeni Personel";
  const initials =
    `${formData.firstName?.[0] || ""}${formData.lastName?.[0] || ""}`.toUpperCase() ||
    "NP";
  const status = formData.employmentStatus || "Aktif";
  const cleanTcLen = (formData.tcNo || "").replace(/\D/g, "").length;
  const cleanIbanLen = (formData.iban || "").replace(/\s+/g, "").length;
  const salaryNum = Number(formData.salary) || 0;
  const currentStepIndex = SECTIONS.findIndex((s) => s.id === activeSection);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validation.missing.length > 0) {
      const first = validation.missing[0];
      if (!showAllSections) {
        setActiveSection(first.section);
      }
      toast.error(`Lütfen zorunlu alanı doldurun: ${first.field}`);
      return;
    }
    onSubmit(e);
  };

  const shouldShow = (id: FormSectionId) =>
    showAllSections || activeSection === id;

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <UserCheck size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {isEditing ? "Personel Kartını Düzenle" : "Yeni Personel Kaydı"}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Canlı kimlik kartı önizlemesiyle özlük, iletişim ve maaş
                bilgilerini tamamlayın.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAllSections((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                showAllSections
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
              title="Adım adım veya tek sayfada tüm alanları görüntüle"
            >
              {showAllSections ? (
                <>
                  <Layers size={14} />
                  <span className="hidden sm:inline">Adım Görünümü</span>
                </>
              ) : (
                <>
                  <LayoutList size={14} />
                  <span className="hidden sm:inline">Tüm Alanları Gör</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Kapat"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Main Split Body */}
        <form
          onSubmit={handleFormSubmit}
          noValidate
          className="flex-1 flex flex-col overflow-hidden"
        >
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT VISUAL PREVIEW SIDEBAR */}
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/80 p-4 sm:p-5 overflow-y-auto space-y-4">
              {/* Live Digital Employee ID Card */}
              <div className="rounded-2xl bg-slate-900 text-white p-5 relative overflow-hidden">
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-4">
                  <span className="font-semibold uppercase tracking-wider truncate pr-2">
                    {companyName || "Esila Ticari"}
                  </span>
                  <span className="font-mono text-emerald-400 shrink-0">
                    {formData.id || "PER-YENI"}
                  </span>
                </div>

                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-xl flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h4 className="font-bold text-base text-white truncate">
                        {fullName}
                      </h4>
                      {validation.missing.length === 0 && (
                        <BadgeCheck
                          size={15}
                          className="text-emerald-400 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-300 truncate mt-0.5">
                      {formData.position || "Görev / Pozisyon"}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {formData.department || "Departman"}
                      {formData.branch ? ` · ${formData.branch}` : ""}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Durum
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                        status === "Aktif"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : status === "İzinde"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {status}
                    </span>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      İşe Giriş
                    </p>
                    <p className="text-xs font-semibold text-slate-100 mt-1 tabular-nums">
                      {formatSafeDateTR(formData.startDate)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Aylık Net Maaş
                    </p>
                    <p className="text-sm font-bold text-white tabular-nums mt-0.5">
                      {salaryNum > 0
                        ? `${salaryNum.toLocaleString("tr-TR")} ₺`
                        : "Belirtilmedi"}
                    </p>
                  </div>
                  {formData.bloodType && (
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Kan Grubu
                      </p>
                      <p className="text-xs font-semibold text-rose-300 mt-0.5">
                        {formData.bloodType}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Profile Completeness Meter */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Profil Doluluk Oranı
                  </span>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">
                    %{validation.progress}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(validation.progress, 6)}%` }}
                  />
                </div>

                {/* Section Navigation Steps */}
                <div className="space-y-1 pt-1">
                  {SECTIONS.map((sec) => {
                    const Icon = sec.icon;
                    const isActive = !showAllSections && activeSection === sec.id;
                    const isReady = validation.sectionReady[sec.id];
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          setShowAllSections(false);
                          setActiveSection(sec.id);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left transition-colors ${
                          isActive
                            ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                            : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive
                                ? "bg-emerald-600 text-white"
                                : isReady
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <Icon size={14} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {sec.step}. {sec.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {sec.subtitle}
                            </p>
                          </div>
                        </div>
                        {isReady ? (
                          <CheckCircle2
                            size={15}
                            className="text-emerald-600 shrink-0"
                          />
                        ) : (
                          <ChevronRight
                            size={15}
                            className="text-slate-300 shrink-0"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Cost & Leave Quick Preview */}
              {salaryNum > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <h5 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Ücret Özeti
                  </h5>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">Günlük Net</p>
                      <p className="font-bold text-slate-800 tabular-nums mt-0.5">
                        {Math.round(salaryNum / 30).toLocaleString("tr-TR")} ₺
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-[11px] text-slate-500">Yıllık Net</p>
                      <p className="font-bold text-emerald-700 tabular-nums mt-0.5">
                        {(salaryNum * 12).toLocaleString("tr-TR")} ₺
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </aside>

            {/* RIGHT INTERACTIVE FORM CONTENT */}
            <div className="lg:col-span-8 p-5 sm:p-6 overflow-y-auto space-y-6 bg-white">
              {/* SECTION 1: KİMLİK & KİŞİSEL BİLGİLER */}
              {shouldShow("kimlik") && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <User size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Kimlik ve Kişisel Bilgiler
                      </h4>
                      <p className="text-xs text-slate-500">
                        Personelin temel kimlik, doğum ve sağlık bilgilerini
                        girin.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Ad <span className="text-rose-500">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Örn: Ahmet"
                        value={formData.firstName || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            firstName: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Soyad <span className="text-rose-500">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Örn: Yılmaz"
                        value={formData.lastName || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            lastName: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-semibold text-slate-700">
                          TC Kimlik No <span className="text-rose-500">*</span>
                        </label>
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            cleanTcLen === 11
                              ? "text-emerald-600"
                              : "text-slate-400"
                          }`}
                        >
                          {cleanTcLen} / 11
                        </span>
                      </div>
                      <input
                        required
                        type="text"
                        inputMode="numeric"
                        maxLength={11}
                        placeholder="11 haneli TC numarası"
                        value={formData.tcNo || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            tcNo: e.target.value.replace(/\D/g, "").slice(0, 11),
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Doğum Tarihi
                      </label>
                      <div className="relative">
                        <Calendar
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="date"
                          value={formData.birthDate || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              birthDate: e.target.value,
                            })
                          }
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Gender Segmented Picker */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Cinsiyet
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(["Erkek", "Kadın", "Diğer"] as const).map((g) => {
                        const selected = formData.gender === g;
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() =>
                              setFormData({ ...formData, gender: g })
                            }
                            className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all ${
                              selected
                                ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {g}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Blood Type Visual Selector Grid */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Droplets size={13} className="text-rose-500" />
                        Kan Grubu
                      </label>
                      {formData.bloodType && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({ ...formData, bloodType: "" })
                          }
                          className="text-[11px] text-slate-400 hover:text-slate-600"
                        >
                          Temizle
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                      {BLOOD_TYPES.map((bt) => {
                        const selected = formData.bloodType === bt;
                        return (
                          <button
                            key={bt}
                            type="button"
                            onClick={() =>
                              setFormData({ ...formData, bloodType: bt })
                            }
                            className={`py-2 px-1 rounded-lg border text-xs font-semibold transition-all ${
                              selected
                                ? "bg-rose-50 border-rose-400 text-rose-700"
                                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {bt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {/* SECTION 2: İLETİŞİM & ACİL DURUM */}
              {shouldShow("iletisim") && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                      <Phone size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        İletişim ve Acil Durum Bilgileri
                      </h4>
                      <p className="text-xs text-slate-500">
                        WhatsApp, e-bordro ve acil durum bildirimleri için
                        iletişim bilgileri.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Telefon <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Phone
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          required
                          type="tel"
                          placeholder="05XX XXX XX XX"
                          value={formData.phone || ""}
                          onChange={(e) =>
                            setFormData({ ...formData, phone: e.target.value })
                          }
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        E-Posta
                      </label>
                      <div className="relative">
                        <Mail
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="email"
                          placeholder="ad.soyad@firma.com"
                          value={formData.email || ""}
                          onChange={(e) =>
                            setFormData({ ...formData, email: e.target.value })
                          }
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      İkamet Adresi
                    </label>
                    <div className="relative">
                      <MapPin
                        size={15}
                        className="absolute left-3.5 top-3 text-slate-400 pointer-events-none"
                      />
                      <textarea
                        rows={3}
                        placeholder="Mahalle, cadde, sokak, bina no ve ilçe/il..."
                        value={formData.address || ""}
                        onChange={(e) =>
                          setFormData({ ...formData, address: e.target.value })
                        }
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none transition-all"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
                      <HeartPulse size={15} className="text-rose-600" />
                      Acil Durumda Ulaşılacak Kişi
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Ad Soyad / Yakınlık
                        </label>
                        <input
                          type="text"
                          placeholder="Örn: Ayşe Yılmaz (Eşi)"
                          value={formData.emergencyContactName || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              emergencyContactName: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Acil Durum Telefonu
                        </label>
                        <input
                          type="tel"
                          placeholder="05XX XXX XX XX"
                          value={formData.emergencyContactPhone || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              emergencyContactPhone: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 text-sm bg-white tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
                        />
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* SECTION 3: İSTİHDAM & POZİSYON */}
              {shouldShow("istihdam") && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                      <Briefcase size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        İstihdam, Departman ve Çalışma Durumu
                      </h4>
                      <p className="text-xs text-slate-500">
                        Personelin organizasyon içindeki rolü, şubesi ve başlama
                        tarihini belirleyin.
                      </p>
                    </div>
                  </div>

                  {/* Visual Employment Status Cards */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Çalışma Durumu
                    </label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        {
                          value: "Aktif" as const,
                          label: "Aktif Çalışan",
                          desc: "Görev başında",
                          icon: UserCheck,
                          activeClass:
                            "bg-emerald-50 border-emerald-500 text-emerald-800",
                          iconClass: "text-emerald-600",
                        },
                        {
                          value: "İzinde" as const,
                          label: "İzinde",
                          desc: "Geçici izinli",
                          icon: Palmtree,
                          activeClass: "bg-sky-50 border-sky-500 text-sky-800",
                          iconClass: "text-sky-600",
                        },
                        {
                          value: "Ayrıldı" as const,
                          label: "Ayrıldı",
                          desc: "Pasif kayıt",
                          icon: UserMinus,
                          activeClass:
                            "bg-rose-50 border-rose-500 text-rose-800",
                          iconClass: "text-rose-600",
                        },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const selected = status === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                employmentStatus: opt.value,
                              })
                            }
                            className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                              selected
                                ? opt.activeClass
                                : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Icon
                              size={16}
                              className={`shrink-0 mt-0.5 ${selected ? opt.iconClass : "text-slate-400"}`}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">
                                {opt.label}
                              </p>
                              <p className="text-[11px] opacity-75 truncate">
                                {opt.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Departman <span className="text-rose-500">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Örn: Teknik Servis"
                        value={formData.department || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            department: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {departmentSuggestions.map((dept) => (
                          <button
                            key={dept}
                            type="button"
                            onClick={() =>
                              setFormData({ ...formData, department: dept })
                            }
                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                              formData.department === dept
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {dept}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Görev / Pozisyon <span className="text-rose-500">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Örn: Kıdemli Teknisyen"
                        value={formData.position || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            position: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Şube
                      </label>
                      <div className="relative">
                        <Building2
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          placeholder="Örn: Merkez Şube"
                          value={formData.branch || ""}
                          onChange={(e) =>
                            setFormData({ ...formData, branch: e.target.value })
                          }
                          className="w-full pl-10 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </div>
                      {branchSuggestions.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {branchSuggestions.map((b) => (
                            <button
                              key={b}
                              type="button"
                              onClick={() =>
                                setFormData({ ...formData, branch: b })
                              }
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600"
                            >
                              {b}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        İşe Başlama <span className="text-rose-500">*</span>
                      </label>
                      <input
                        required
                        type="date"
                        value={formData.startDate || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            startDate: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        İşten Çıkış Tarihi
                      </label>
                      <input
                        type="date"
                        value={formData.endDate || ""}
                        onChange={(e) =>
                          setFormData({ ...formData, endDate: e.target.value })
                        }
                        className="w-full px-3 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* SECTION 4: MAAŞ, IBAN & RESMİ BİLGİLER */}
              {shouldShow("finans") && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-100">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                      <Wallet size={16} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Maaş, Banka ve SGK Bilgileri
                      </h4>
                      <p className="text-xs text-slate-500">
                        Bordro hesaplaması, avans limiti, IBAN ve yıllık izin
                        hak edişini tanımlayın.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Aylık Net Maaş (₺)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                          ₺
                        </span>
                        <input
                          type="number"
                          min={0}
                          placeholder="0"
                          value={formData.salary || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              salary: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full pl-8 pr-3.5 py-2.5 text-sm font-semibold tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Aylık Avans Limiti (₺)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                          ₺
                        </span>
                        <input
                          type="number"
                          min={0}
                          placeholder="Limit Yok"
                          value={formData.advanceLimit || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              advanceLimit: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full pl-8 pr-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
                        <Clock size={12} className="text-slate-400" />
                        Yıllık İzin Hakkı (Gün)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="14"
                        value={formData.annualLeaveEntitlement ?? 14}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            annualLeaveEntitlement:
                              Number(e.target.value) || 0,
                          })
                        }
                        className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                      <div className="flex gap-1 mt-1.5">
                        {[14, 20, 26].map((days) => (
                          <button
                            key={days}
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                annualLeaveEntitlement: days,
                              })
                            }
                            className={`px-2 py-0.5 rounded text-[11px] font-medium tabular-nums ${
                              (formData.annualLeaveEntitlement ?? 14) === days
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {days} gün
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <CreditCard size={13} className="text-slate-400" />
                        Banka IBAN
                      </label>
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          cleanIbanLen === 26
                            ? "text-emerald-600"
                            : "text-slate-400"
                        }`}
                      >
                        {cleanIbanLen} / 26
                      </span>
                    </div>
                    <input
                      type="text"
                      placeholder="TR00 0000 0000 0000 0000 0000 00"
                      value={formData.iban || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          iban: formatIbanDisplay(e.target.value),
                        })
                      }
                      className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                      <ShieldCheck size={13} className="text-emerald-600" />
                      SGK Sicil No
                    </label>
                    <input
                      type="text"
                      placeholder="SGK sigorta sicil numarası"
                      value={formData.socialSecurityNo || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          socialSecurityNo: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                  </div>
                </section>
              )}
            </div>
          </div>

          {/* Sticky Modal Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs">
              {validation.missing.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 size={15} />
                  Tüm zorunlu alanlar tamamlandı
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!showAllSections) {
                      setActiveSection(validation.missing[0].section);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 font-medium text-amber-700 hover:text-amber-800"
                >
                  <AlertCircle size={15} />
                  <span>
                    Eksik zorunlu alan ({validation.missing.length}):{" "}
                    <strong>{validation.missing[0].field}</strong>
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                İptal
              </button>

              {!showAllSections && currentStepIndex > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveSection(SECTIONS[currentStepIndex - 1].id)
                  }
                  className="px-3.5 py-2 text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1 transition-colors"
                >
                  <ChevronLeft size={14} />
                  Önceki
                </button>
              )}

              {!showAllSections && currentStepIndex < SECTIONS.length - 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveSection(SECTIONS[currentStepIndex + 1].id)
                  }
                  className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg flex items-center gap-1 transition-colors"
                >
                  Sonraki
                  <ChevronRight size={14} />
                </button>
              )}

              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Save size={15} />
                {isEditing ? "Değişiklikleri Kaydet" : "Personeli Kaydet"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
