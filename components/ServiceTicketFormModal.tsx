import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  X,
  Wrench,
  Search,
  User,
  Building2,
  Phone,
  MapPin,
  Cpu,
  Hash,
  AlertTriangle,
  Flame,
  Clock,
  CheckCircle2,
  CalendarClock,
  Mic,
  MicOff,
  Save,
  UserCheck,
  History,
  FileText,
  Sparkles,
  CircleDashed,
} from "lucide-react";
import {
  Customer,
  Personnel,
  ServiceTicket,
  ServiceTicketStatus,
} from "../types";
import { getActiveCustomers } from "../lib/statusUtils";

interface ServiceTicketFormModalProps {
  isOpen: boolean;
  formData: Partial<ServiceTicket>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<ServiceTicket>>>;
  customers: Customer[];
  personnel: Personnel[];
  serviceTickets: ServiceTicket[];
  companyName?: string;
  nextTicketCode: string;
  speechSupported: boolean;
  isListening: boolean;
  activeSpeechField: string | null;
  onStartListening: (field: string, updateFn: (text: string) => void) => void;
  onClose: () => void;
  onSave: () => void;
}

const DEFAULT_DEVICE_SUGGESTIONS = [
  "Kombi",
  "Klima",
  "Su Arıtma Cihazı",
  "CNC / Makine",
  "Yazıcı / Fotokopi",
  "Bilgisayar / POS",
];

const QUICK_FAULT_TEMPLATES = [
  "Cihaz hiç açılmıyor",
  "Ekranda hata kodu veriyor",
  "Anormal ses / titreşim var",
  "Su / sıvı sızıntısı mevcut",
  "Periyodik bakım ve genel kontrol",
  "Parça değişimi gerekiyor",
];

const PRIORITY_OPTIONS = [
  {
    value: "Düşük",
    label: "Düşük",
    desc: "Planlı kontrol",
    icon: Clock,
    activeClass: "bg-slate-100 border-slate-400 text-slate-800",
    badgeClass: "bg-slate-500/20 text-slate-300",
  },
  {
    value: "Normal",
    label: "Normal",
    desc: "Standart SLA",
    icon: CheckCircle2,
    activeClass: "bg-emerald-50 border-emerald-500 text-emerald-800",
    badgeClass: "bg-emerald-500/20 text-emerald-300",
  },
  {
    value: "Yüksek",
    label: "Yüksek",
    desc: "Öncelikli servis",
    icon: AlertTriangle,
    activeClass: "bg-amber-50 border-amber-500 text-amber-800",
    badgeClass: "bg-amber-500/20 text-amber-300",
  },
  {
    value: "Acil",
    label: "Acil",
    desc: "Kritik duruş",
    icon: Flame,
    activeClass: "bg-rose-50 border-rose-500 text-rose-800",
    badgeClass: "bg-rose-500/20 text-rose-300",
  },
];

const MAINTENANCE_PRESETS = [
  { label: "Bakım Yok", months: undefined },
  { label: "3 Ay", months: 3 },
  { label: "6 Ay", months: 6 },
  { label: "12 Ay", months: 12 },
];

export const ServiceTicketFormModal: React.FC<ServiceTicketFormModalProps> = ({
  isOpen,
  formData,
  setFormData,
  customers,
  personnel,
  serviceTickets,
  companyName,
  nextTicketCode,
  speechSupported,
  isListening,
  activeSpeechField,
  onStartListening,
  onClose,
  onSave,
}) => {
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerListOpen, setCustomerListOpen] = useState(false);

  const activeCustomers = useMemo(
    () => getActiveCustomers(customers),
    [customers],
  );

  const selectedCustomer = useMemo(
    () =>
      customers.find((c) => String(c.id) === String(formData.customerId)) ||
      null,
    [customers, formData.customerId],
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return activeCustomers.slice(0, 12);
    return activeCustomers
      .filter(
        (c) =>
          String(c.name || "").toLowerCase().includes(q) ||
          String(c.companyName || "").toLowerCase().includes(q) ||
          String(c.phone || "").toLowerCase().includes(q) ||
          String(c.city || "").toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [activeCustomers, customerSearch]);

  const activePersonnel = useMemo(
    () =>
      personnel.filter(
        (p) => !p.employmentStatus || p.employmentStatus === "Aktif",
      ),
    [personnel],
  );

  const personnelWorkload = useMemo(() => {
    const counts = new Map<string, number>();
    serviceTickets.forEach((t) => {
      if (
        t.personnelId &&
        t.status !== ServiceTicketStatus.COMPLETED &&
        t.status !== ServiceTicketStatus.CANCELLED
      ) {
        counts.set(t.personnelId, (counts.get(t.personnelId) || 0) + 1);
      }
    });
    return counts;
  }, [serviceTickets]);

  const selectedPersonnel = useMemo(
    () =>
      personnel.find((p) => String(p.id) === String(formData.personnelId)) ||
      null,
    [personnel, formData.personnelId],
  );

  const customerHistory = useMemo(() => {
    if (!selectedCustomer) return [];
    return serviceTickets.filter(
      (t) => String(t.customerId) === String(selectedCustomer.id),
    );
  }, [selectedCustomer, serviceTickets]);

  const customerKnownDevices = useMemo(() => {
    const map = new Map<string, { deviceType: string; serialNumber?: string }>();
    customerHistory.forEach((t) => {
      const key = `${t.deviceType || ""}__${t.serialNumber || ""}`;
      if (t.deviceType && !map.has(key)) {
        map.set(key, {
          deviceType: t.deviceType,
          serialNumber: t.serialNumber,
        });
      }
    });
    return Array.from(map.values()).slice(0, 4);
  }, [customerHistory]);

  const deviceSuggestions = useMemo(() => {
    const existing = serviceTickets
      .map((t) => String(t.deviceType || "").trim())
      .filter(Boolean);
    const merged = new Set<string>([...existing, ...DEFAULT_DEVICE_SUGGESTIONS]);
    return Array.from(merged).slice(0, 8);
  }, [serviceTickets]);

  const allSerialSuggestions = useMemo(() => {
    return Array.from(
      new Set([
        ...serviceTickets.map((t) => t.serialNumber).filter(Boolean),
        ...personnel
          .flatMap((p) => p.fixtures?.map((f) => f.serialNumber) || [])
          .filter(Boolean),
      ]),
    ) as string[];
  }, [serviceTickets, personnel]);

  const matchingSerialHistoryCount = useMemo(() => {
    const sn = String(formData.serialNumber || "").trim().toLowerCase();
    if (!sn) return 0;
    return serviceTickets.filter(
      (t) =>
        t.id !== formData.id &&
        String(t.serialNumber || "").trim().toLowerCase() === sn,
    ).length;
  }, [formData.serialNumber, formData.id, serviceTickets]);

  const nextMaintenancePreview = useMemo(() => {
    const months = Number(formData.maintenancePeriodMonths);
    if (!months || months <= 0) return null;
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return d.toLocaleDateString("tr-TR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  }, [formData.maintenancePeriodMonths]);

  if (!isOpen) return null;

  const currentPriority = formData.priority || "Normal";
  const priorityMeta =
    PRIORITY_OPTIONS.find((p) => p.value === currentPriority) ||
    PRIORITY_OPTIONS[1];

  const isCustomerReady = Boolean(formData.customerId);
  const isDeviceReady = Boolean(formData.deviceType?.trim());
  const isIssueReady = Boolean(formData.issueDescription?.trim());
  const canSubmit = isCustomerReady && isDeviceReady && isIssueReady;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCustomerReady) {
      toast.error("Lütfen bir müşteri seçin.");
      return;
    }
    if (!isDeviceReady) {
      toast.error("Lütfen cihaz veya makine türünü girin.");
      return;
    }
    if (!isIssueReady) {
      toast.error("Lütfen arıza / şikayet açıklamasını girin.");
      return;
    }
    onSave();
  };

  const appendFaultTemplate = (text: string) => {
    setFormData((prev) => {
      const current = String(prev.issueDescription || "").trim();
      if (!current) return { ...prev, issueDescription: text };
      if (current.toLowerCase().includes(text.toLowerCase())) return prev;
      return { ...prev, issueDescription: `${current}. ${text}` };
    });
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 z-50"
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
              <Wrench size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {formData.id ? "Arıza Kaydını Düzenle" : "Yeni Arıza Kaydı Oluştur"}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Müşteri, cihaz, öncelik ve teknisyen atamasını canlı servis fişi
                önizlemesiyle tamamlayın.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            title="Kapat"
          >
            <X size={20} />
          </button>
        </div>

        {/* Split Body */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 flex flex-col overflow-hidden"
        >
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT LIVE WORK ORDER PREVIEW */}
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/80 p-4 sm:p-5 overflow-y-auto space-y-4">
              {/* Live Digital Service Ticket Card */}
              <div className="rounded-2xl bg-slate-900 text-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold truncate">
                      {companyName || "Teknik Servis"}
                    </p>
                    <p className="text-xs font-mono text-emerald-400 mt-0.5">
                      {formData.id || nextTicketCode}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ${priorityMeta.badgeClass}`}
                  >
                    {priorityMeta.label} Öncelik
                  </span>
                </div>

                {/* Customer Preview */}
                <div className="rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Müşteri
                  </p>
                  <p className="text-sm font-bold text-white truncate">
                    {selectedCustomer?.name || "Müşteri seçilmedi"}
                  </p>
                  {selectedCustomer?.companyName && (
                    <p className="text-xs text-slate-300 truncate">
                      {selectedCustomer.companyName}
                    </p>
                  )}
                  {selectedCustomer?.phone && (
                    <p className="text-xs text-slate-400 tabular-nums flex items-center gap-1.5 pt-0.5">
                      <Phone size={11} className="text-emerald-400" />
                      {selectedCustomer.phone}
                    </p>
                  )}
                </div>

                {/* Device Preview */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Cihaz / Makine
                    </p>
                    <p className="font-semibold text-white mt-1 truncate">
                      {formData.deviceType?.trim() || "Belirtilmedi"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">
                      Seri No
                    </p>
                    <p className="font-mono font-semibold text-slate-200 mt-1 truncate">
                      {formData.serialNumber?.trim() || "—"}
                    </p>
                  </div>
                </div>

                {/* Issue Snippet */}
                <div className="pt-2 border-t border-white/10">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                    Şikayet Özeti
                  </p>
                  <p className="text-xs text-slate-200 line-clamp-3 leading-relaxed">
                    {formData.issueDescription?.trim() ||
                      "Arıza açıklaması girildiğinde burada önizlenir."}
                  </p>
                </div>

                {/* Technician & Maintenance Footer */}
                <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                      {selectedPersonnel
                        ? `${selectedPersonnel.firstName?.[0] || ""}${selectedPersonnel.lastName?.[0] || ""}`
                        : "?"}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-slate-400">Teknisyen</p>
                      <p className="font-semibold text-slate-100 truncate">
                        {selectedPersonnel
                          ? `${selectedPersonnel.firstName} ${selectedPersonnel.lastName}`
                          : "Atanmadı"}
                      </p>
                    </div>
                  </div>

                  {nextMaintenancePreview && (
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-slate-400">Sonraki Bakım</p>
                      <p className="font-semibold text-emerald-300 tabular-nums">
                        {formData.maintenancePeriodMonths} ay sonra
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Ticket Readiness Checklist */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Kayıt Hazırlık Kontrolü
                </h4>
                <div className="space-y-2 text-xs">
                  {[
                    {
                      label: "Müşteri seçimi (Zorunlu)",
                      done: isCustomerReady,
                      required: true,
                    },
                    {
                      label: "Cihaz / makine bilgisi (Zorunlu)",
                      done: isDeviceReady,
                      required: true,
                    },
                    {
                      label: "Arıza açıklaması (Zorunlu)",
                      done: isIssueReady,
                      required: true,
                    },
                    {
                      label: "Teknisyen ataması (Opsiyonel)",
                      done: Boolean(formData.personnelId),
                      required: false,
                    },
                    {
                      label: "Periyodik bakım planı (Opsiyonel)",
                      done: Boolean(formData.maintenancePeriodMonths),
                      required: false,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2"
                    >
                      <span
                        className={
                          item.done
                            ? "text-slate-800 font-medium"
                            : "text-slate-500"
                        }
                      >
                        {item.label}
                      </span>
                      {item.done ? (
                        <CheckCircle2
                          size={15}
                          className="text-emerald-600 shrink-0"
                        />
                      ) : (
                        <CircleDashed
                          size={15}
                          className={
                            item.required
                              ? "text-amber-500 shrink-0"
                              : "text-slate-300 shrink-0"
                          }
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Serial Match Alert */}
              {matchingSerialHistoryCount > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <History size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Geçmiş Servis Kaydı Bulundu</p>
                    <p className="text-amber-800 mt-0.5 tabular-nums">
                      Bu seri numarası sistemde daha önce{" "}
                      <strong>{matchingSerialHistoryCount}</strong> kez servise
                      gelmiş.
                    </p>
                  </div>
                </div>
              )}
            </aside>

            {/* RIGHT INTERACTIVE FORM */}
            <div className="lg:col-span-8 p-5 sm:p-6 overflow-y-auto space-y-6 bg-white">
              {/* 1. CUSTOMER SECTION */}
              <section className="space-y-3">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <User size={15} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      1. Müşteri Bilgisi <span className="text-rose-500">*</span>
                    </h4>
                    <p className="text-xs text-slate-500">
                      Ad, firma ünvanı veya telefon ile hızlıca arayıp seçin.
                    </p>
                  </div>
                </div>

                {selectedCustomer && !customerListOpen ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                        {(selectedCustomer.name || "M")[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-sm text-slate-900 truncate">
                            {selectedCustomer.name}
                          </p>
                          {customerHistory.length > 0 && (
                            <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] font-semibold text-emerald-700 tabular-nums">
                              {customerHistory.length} önceki servis
                            </span>
                          )}
                        </div>
                        {selectedCustomer.companyName && (
                          <p className="text-xs text-slate-600 flex items-center gap-1 mt-0.5 truncate">
                            <Building2 size={12} className="text-slate-400" />
                            {selectedCustomer.companyName}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-500 tabular-nums">
                          {selectedCustomer.phone && (
                            <span className="flex items-center gap-1">
                              <Phone size={11} /> {selectedCustomer.phone}
                            </span>
                          )}
                          {(selectedCustomer.city || selectedCustomer.district) && (
                            <span className="flex items-center gap-1">
                              <MapPin size={11} />{" "}
                              {[selectedCustomer.district, selectedCustomer.city]
                                .filter(Boolean)
                                .join(" / ")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerSearch("");
                        setCustomerListOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0 self-start sm:self-center"
                    >
                      Değiştir
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search
                        size={16}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        placeholder="Müşteri adı, firma ünvanı veya telefon ara..."
                        value={customerSearch}
                        onFocus={() => setCustomerListOpen(true)}
                        onChange={(e) => {
                          setCustomerSearch(e.target.value);
                          setCustomerListOpen(true);
                        }}
                        className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>

                    <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                      {filteredCustomers.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          Aramanızla eşleşen aktif müşteri bulunamadı.
                        </div>
                      ) : (
                        filteredCustomers.map((c) => {
                          const isSelected =
                            String(c.id) === String(formData.customerId);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({
                                  ...prev,
                                  customerId: c.id,
                                }));
                                setCustomerListOpen(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-emerald-50/60 transition-colors ${
                                isSelected ? "bg-emerald-50" : ""
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">
                                  {c.name}
                                  {c.companyName && (
                                    <span className="font-normal text-slate-500">
                                      {" "}
                                      · {c.companyName}
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-500 tabular-nums truncate">
                                  {c.phone || "Telefon yok"}
                                  {c.city ? ` · ${c.city}` : ""}
                                </p>
                              </div>
                              {isSelected && (
                                <CheckCircle2
                                  size={16}
                                  className="text-emerald-600 shrink-0"
                                />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Customer's Previously Serviced Devices (1-Click Autofill!) */}
                {customerKnownDevices.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                      <Sparkles size={12} className="text-emerald-600" />
                      Bu müşterinin önceki cihazlarından hızlı seç:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {customerKnownDevices.map((item, idx) => (
                        <button
                          key={`${item.deviceType}-${item.serialNumber || idx}`}
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({
                              ...prev,
                              deviceType: item.deviceType,
                              serialNumber: item.serialNumber || prev.serialNumber,
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 text-xs font-medium text-slate-700 transition-colors"
                        >
                          {item.deviceType}
                          {item.serialNumber ? ` (${item.serialNumber})` : ""}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* 2. DEVICE & EQUIPMENT SECTION */}
              <section className="space-y-3.5">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                    <Cpu size={15} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      2. Cihaz ve Ekipman Bilgileri
                    </h4>
                    <p className="text-xs text-slate-500">
                      Cihaz türünü, seri numarasını ve teslim alınan aksesuar
                      notlarını girin.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Cihaz / Makine Türü{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.deviceType || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, deviceType: e.target.value })
                      }
                      placeholder="Örn: CNC Torna, Kombi, Lazer Yazıcı"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {deviceSuggestions.map((dev) => (
                        <button
                          key={dev}
                          type="button"
                          onClick={() =>
                            setFormData({ ...formData, deviceType: dev })
                          }
                          className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                            formData.deviceType === dev
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {dev}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Seri / Model Numarası
                      </label>
                      <div className="relative">
                        <Hash
                          size={14}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          list="visual-serial-number-list"
                          value={formData.serialNumber || ""}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              serialNumber: e.target.value,
                            })
                          }
                          placeholder="Seri veya model no yazın / seçin"
                          className="w-full pl-9 pr-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                        />
                        <datalist id="visual-serial-number-list">
                          {allSerialSuggestions.map((sn) => (
                            <option key={sn} value={sn}>
                              {sn}
                            </option>
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Aksesuar / Teslim Notu (Opsiyonel)
                      </label>
                      <input
                        type="text"
                        value={formData.deviceInfo || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            deviceInfo: e.target.value,
                          })
                        }
                        placeholder="Örn: Güç kablosu ve kumanda ile teslim alındı"
                        className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. PRIORITY & ISSUE DESCRIPTION */}
              <section className="space-y-3.5">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                  <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <FileText size={15} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      3. Öncelik ve Arıza Açıklaması
                    </h4>
                    <p className="text-xs text-slate-500">
                      Aciliyet seviyesini belirleyin, arıza detayını yazın veya
                      sesle dikte edin.
                    </p>
                  </div>
                </div>

                {/* Priority Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const selected = currentPriority === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, priority: opt.value })
                        }
                        className={`p-2.5 rounded-xl border text-left transition-all flex items-start gap-2 ${
                          selected
                            ? opt.activeClass
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Icon size={15} className="shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold">{opt.label}</p>
                          <p className="text-[11px] opacity-75 truncate">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Issue Description + Voice Dictation + Quick Chips */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Arıza / Şikayet Açıklaması{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          onStartListening("issueDescription", (text) =>
                            setFormData((prev) => ({
                              ...prev,
                              issueDescription: prev.issueDescription
                                ? `${prev.issueDescription} ${text}`
                                : text,
                            })),
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          isListening &&
                          activeSpeechField === "issueDescription"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {isListening &&
                        activeSpeechField === "issueDescription" ? (
                          <>
                            <MicOff size={13} /> Dinlemeyi Durdur
                          </>
                        ) : (
                          <>
                            <Mic size={13} /> Sesle Yazdır
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={3}
                    value={formData.issueDescription || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        issueDescription: e.target.value,
                      })
                    }
                    placeholder="Müşterinin bildirdiği arıza belirtilerini, hata kodlarını veya özel talepleri yazın..."
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {QUICK_FAULT_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        onClick={() => appendFaultTemplate(tpl)}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-[11px] font-medium text-slate-600 transition-colors"
                      >
                        + {tpl}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* 4. TECHNICIAN ASSIGNMENT & PERIODIC MAINTENANCE */}
              <section className="space-y-4">
                <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
                  <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                    <UserCheck size={15} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      4. Teknisyen Ataması ve Periyodik Bakım
                    </h4>
                    <p className="text-xs text-slate-500">
                      Mevcut iş yükünü görerek personel atayın ve bakım
                      hatırlatıcısı tanımlayın.
                    </p>
                  </div>
                </div>

                {/* Technician Workload Cards */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Atanacak Teknisyen / Personel
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, personnelId: "" })
                      }
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                        !formData.personnelId
                          ? "bg-slate-100 border-slate-400 text-slate-900"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-slate-200/80 text-slate-500 flex items-center justify-center shrink-0 text-xs font-bold">
                        —
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">Atanmasın</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Daha sonra seç
                        </p>
                      </div>
                    </button>

                    {activePersonnel.map((p) => {
                      const selected =
                        String(formData.personnelId) === String(p.id);
                      const openCount = personnelWorkload.get(p.id) || 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setFormData({ ...formData, personnelId: p.id })
                          }
                          className={`p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                            selected
                              ? "bg-emerald-50 border-emerald-500 text-emerald-900"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 ${
                                selected
                                  ? "bg-emerald-600 text-white"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {p.firstName?.[0] || ""}
                              {p.lastName?.[0] || ""}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">
                                {p.firstName} {p.lastName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {p.position || p.department || "Personel"}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums shrink-0 ${
                              openCount === 0
                                ? "bg-emerald-100 text-emerald-700"
                                : openCount >= 4
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {openCount} iş
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Periodic Maintenance Selector */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <CalendarClock size={15} className="text-emerald-600" />
                      Periyodik Bakım Hatırlatıcısı
                    </label>
                    {nextMaintenancePreview && (
                      <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                        Sonraki bakım: {nextMaintenancePreview}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {MAINTENANCE_PRESETS.map((preset) => {
                      const active =
                        (formData.maintenancePeriodMonths || undefined) ===
                        preset.months;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              maintenancePeriodMonths: preset.months,
                            })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            active
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <input
                        type="number"
                        min={1}
                        max={60}
                        placeholder="Özel ay"
                        value={formData.maintenancePeriodMonths || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            maintenancePeriodMonths:
                              Number(e.target.value) || undefined,
                          })
                        }
                        className="w-24 px-2.5 py-1.5 text-xs tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                      />
                      <span className="text-xs text-slate-500">ay</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs">
              {canSubmit ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 size={15} />
                  Arıza kaydı oluşturulmaya hazır
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                  <AlertTriangle size={14} />
                  Müşteri, cihaz türü ve arıza açıklaması zorunludur
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg transition-colors"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save size={15} />
                {formData.id ? "Değişiklikleri Kaydet" : "Arıza Kaydını Oluştur"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
