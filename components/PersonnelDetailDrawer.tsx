import React, { useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  X,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  Calendar,
  CreditCard,
  Copy,
  Check,
  Edit2,
  Trash2,
  FileText,
  DollarSign,
  Package,
  Printer,
  MessageCircle,
  ShieldCheck,
  HeartPulse,
  CheckSquare,
  Clock,
} from "lucide-react";
import { Personnel, PersonnelTask } from "../types";
import {
  calculateTenureLabel,
  formatSafeDateTR,
} from "./PersonnelAnalyticsPanel";

interface PersonnelDetailDrawerProps {
  personnel: Personnel | null;
  tasks: PersonnelTask[];
  canEdit: boolean;
  canDelete: boolean;
  onClose: () => void;
  onEdit: (p: Personnel, e: React.MouseEvent) => void;
  onDelete: (id: string, e: React.MouseEvent) => void;
  onOpenRecords: (p: Personnel) => void;
  onOpenLeave: (p: Personnel) => void;
  onOpenPayroll: (p: Personnel) => void;
  onOpenFixtures: (p: Personnel) => void;
  onExportDossier: (p: Personnel) => void;
  onOpenWhatsApp: (p: Personnel) => void;
}

type DrawerSection = "genel" | "ozluk" | "izin" | "gorev" | "zimmet";

export const PersonnelDetailDrawer: React.FC<PersonnelDetailDrawerProps> = ({
  personnel,
  tasks,
  canEdit,
  canDelete,
  onClose,
  onEdit,
  onDelete,
  onOpenRecords,
  onOpenLeave,
  onOpenPayroll,
  onOpenFixtures,
  onExportDossier,
  onOpenWhatsApp,
}) => {
  const [section, setSection] = useState<DrawerSection>("genel");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const staffTasks = useMemo(() => {
    if (!personnel) return [];
    return tasks
      .filter((t) => t.personnelId === personnel.id)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }, [personnel, tasks]);

  const leaveSummary = useMemo(() => {
    if (!personnel) return { entitlement: 14, used: 0, remaining: 14, pending: 0 };
    const entitlement = Number(personnel.annualLeaveEntitlement) || 14;
    const records = personnel.leaveRecords || [];
    const used = records
      .filter((l) => l.status === "Onaylandı" && l.type === "Yıllık İzin")
      .reduce((acc, l) => acc + (Number(l.days) || 0), 0);
    const pending = records.filter((l) => l.status === "Bekliyor").length;
    return {
      entitlement,
      used,
      remaining: Math.max(0, entitlement - used),
      pending,
    };
  }, [personnel]);

  if (!personnel) return null;

  const copyValue = async (key: string, value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${label} kopyalandı`);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      toast.error("Kopyalama başarısız");
    }
  };

  const fullName = `${personnel.firstName || ""} ${personnel.lastName || ""}`.trim();
  const initials = `${personnel.firstName?.[0] || ""}${personnel.lastName?.[0] || ""}`.toUpperCase();
  const tenure = calculateTenureLabel(personnel.startDate, personnel.endDate);
  const statusStyle =
    personnel.employmentStatus === "Aktif" || !personnel.employmentStatus
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : personnel.employmentStatus === "İzinde"
        ? "bg-blue-50 text-blue-700 border-blue-200"
        : "bg-rose-50 text-rose-700 border-rose-200";

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Profile Header */}
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-xl bg-emerald-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
                {initials || "P"}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-lg font-bold text-slate-900 truncate">
                    {fullName}
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${statusStyle}`}
                  >
                    {personnel.employmentStatus || "Aktif"}
                  </span>
                </div>
                <p className="text-sm text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span className="font-medium text-slate-800">
                    {personnel.position || "Pozisyon belirtilmemiş"}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span>{personnel.department || "Departman yok"}</span>
                  {personnel.branch && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span>{personnel.branch}</span>
                    </>
                  )}
                </p>
                <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500 tabular-nums">
                  <span>ID: {personnel.id}</span>
                  <span>Kıdem: {tenure}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              title="Kapat"
            >
              <X size={20} />
            </button>
          </div>

          {/* Quick Action Strip */}
          <div className="flex flex-wrap gap-2 mt-4">
            {canEdit && (
              <button
                type="button"
                onClick={(e) => {
                  onClose();
                  onEdit(personnel, e);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
              >
                <Edit2 size={13} />
                Düzenle
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenRecords(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <FileText size={13} className="text-blue-600" />
              Özlük ({personnel.records?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => onOpenLeave(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <Calendar size={13} className="text-purple-600" />
              İzinler
            </button>
            <button
              type="button"
              onClick={() => onOpenPayroll(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <DollarSign size={13} className="text-emerald-600" />
              Bordro ({personnel.payrolls?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => onOpenFixtures(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <Package size={13} className="text-orange-600" />
              Zimmet ({personnel.fixtures?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => onExportDossier(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors"
            >
              <Printer size={13} className="text-rose-600" />
              PDF Özlük
            </button>
            <button
              type="button"
              onClick={() => onOpenWhatsApp(personnel)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 flex items-center gap-1.5 transition-colors"
            >
              <MessageCircle size={13} />
              WhatsApp
            </button>
          </div>
        </div>

        {/* Drawer Sub-Tabs */}
        <div className="px-6 border-b border-slate-200 bg-white flex gap-1 overflow-x-auto">
          {(
            [
              { id: "genel", label: "Genel & Maaş" },
              {
                id: "ozluk",
                label: `Özlük (${personnel.records?.length || 0})`,
              },
              {
                id: "izin",
                label: `İzinler (${personnel.leaveRecords?.length || 0})`,
              },
              { id: "gorev", label: `Görevler (${staffTasks.length})` },
              {
                id: "zimmet",
                label: `Zimmet & Bordro (${(personnel.fixtures?.length || 0) + (personnel.payrolls?.length || 0)})`,
              },
            ] as { id: DrawerSection; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`px-3 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                section === t.id
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {section === "genel" && (
            <>
              {/* Key Metrics Mini Row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50">
                  <p className="text-[11px] font-medium text-slate-500">
                    Aylık Maaş
                  </p>
                  <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                    {(Number(personnel.salary) || 0).toLocaleString("tr-TR")}{" "}
                    {personnel.currency || "₺"}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50">
                  <p className="text-[11px] font-medium text-slate-500">
                    Kalan Yıllık İzin
                  </p>
                  <p className="text-base font-bold text-emerald-700 mt-0.5 tabular-nums">
                    {leaveSummary.remaining} / {leaveSummary.entitlement} gün
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50">
                  <p className="text-[11px] font-medium text-slate-500">
                    İşe Giriş
                  </p>
                  <p className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">
                    {formatSafeDateTR(personnel.startDate)}
                  </p>
                </div>
              </div>

              {/* Contact & Copyable Bank Info */}
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Phone size={15} className="text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">Telefon</p>
                      <p className="text-sm font-medium text-slate-800 tabular-nums truncate">
                        {personnel.phone || "-"}
                      </p>
                    </div>
                  </div>
                  {personnel.phone && (
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("phone", personnel.phone, "Telefon")
                      }
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === "phone" ? (
                        <Check size={14} className="text-emerald-600" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Mail size={15} className="text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">E-posta</p>
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {personnel.email || "-"}
                      </p>
                    </div>
                  </div>
                  {personnel.email && (
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("email", personnel.email, "E-posta")
                      }
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === "email" ? (
                        <Check size={14} className="text-emerald-600" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CreditCard size={15} className="text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">IBAN</p>
                      <p className="text-sm font-mono font-medium text-slate-800 truncate">
                        {personnel.iban || "Kayıtlı değil"}
                      </p>
                    </div>
                  </div>
                  {personnel.iban && (
                    <button
                      type="button"
                      onClick={() => copyValue("iban", personnel.iban, "IBAN")}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                      {copiedKey === "iban" ? (
                        <Check size={14} className="text-emerald-600" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 flex items-start gap-2.5">
                  <MapPin size={15} className="text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] text-slate-500">Adres</p>
                    <p className="text-sm text-slate-700">
                      {personnel.address || "Adres girilmemiş"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Personal & Statutory Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-emerald-600" />
                    Kimlik & SGK
                  </h4>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">TC Kimlik No</dt>
                      <dd className="font-medium text-slate-800 tabular-nums">
                        {personnel.tcNo || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">SGK Sicil No</dt>
                      <dd className="font-medium text-slate-800 tabular-nums">
                        {personnel.socialSecurityNo || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Doğum Tarihi</dt>
                      <dd className="font-medium text-slate-800 tabular-nums">
                        {formatSafeDateTR(personnel.birthDate)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Kan Grubu</dt>
                      <dd className="font-medium text-slate-800">
                        {personnel.bloodType || "-"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <HeartPulse size={14} className="text-rose-500" />
                    Acil Durum & Çalışma
                  </h4>
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Acil Kişi</dt>
                      <dd className="font-medium text-slate-800 text-right truncate">
                        {personnel.emergencyContactName || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Acil Telefon</dt>
                      <dd className="font-medium text-slate-800 tabular-nums">
                        {personnel.emergencyContactPhone || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Departman</dt>
                      <dd className="font-medium text-slate-800">
                        {personnel.department || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Avans Limiti</dt>
                      <dd className="font-medium text-slate-800 tabular-nums">
                        {personnel.advanceLimit
                          ? `${Number(personnel.advanceLimit).toLocaleString("tr-TR")} ₺`
                          : "-"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </>
          )}

          {section === "ozluk" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-800">
                  Özlük Kayıtları ve Belgeler
                </h4>
                <button
                  type="button"
                  onClick={() => onOpenRecords(personnel)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  Özlük Penceresini Aç →
                </button>
              </div>
              {(personnel.records || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
                  Henüz özlük kaydı eklenmemiş.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(personnel.records || []).map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200 p-3.5 bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {rec.type}
                        </span>
                        <span className="text-xs text-slate-500 tabular-nums">
                          {formatSafeDateTR(rec.date)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-800 mt-1.5">
                        {rec.title}
                      </p>
                      {rec.description && (
                        <p className="text-xs text-slate-600 mt-1">
                          {rec.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === "izin" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-slate-600 tabular-nums">
                  Kullanılan: <strong>{leaveSummary.used}</strong> gün · Kalan:{" "}
                  <strong className="text-emerald-700">
                    {leaveSummary.remaining}
                  </strong>{" "}
                  gün
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLeave(personnel)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  İzin Ekle / Yönet →
                </button>
              </div>
              {(personnel.leaveRecords || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
                  Kayıtlı izin geçmişi bulunmuyor.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(personnel.leaveRecords || []).map((l) => (
                    <div
                      key={l.id}
                      className="rounded-xl border border-slate-200 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-800">
                          {l.type} ({l.days} gün)
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {formatSafeDateTR(l.startDate)} –{" "}
                          {formatSafeDateTR(l.endDate)}
                        </p>
                        {l.description && (
                          <p className="text-xs text-slate-600 mt-1">
                            {l.description}
                          </p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                          l.status === "Onaylandı"
                            ? "bg-emerald-50 text-emerald-700"
                            : l.status === "Reddedildi"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {l.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === "gorev" && (
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                <CheckSquare size={15} className="text-indigo-600" />
                Atanan Görevler
              </h4>
              {staffTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
                  Bu personele atanmış görev bulunmuyor.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {staffTasks.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl border border-slate-200 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-800">
                          {t.title}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${
                            t.status === "Tamamlandı"
                              ? "bg-emerald-50 text-emerald-700"
                              : t.status === "Devam Ediyor"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      {t.description && (
                        <p className="text-xs text-slate-600 mt-1">
                          {t.description}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-2 text-[11px] text-slate-500 tabular-nums">
                        <span className="flex items-center gap-1">
                          <Clock size={11} />
                          Bitiş: {formatSafeDateTR(t.dueDate)}
                        </span>
                        <span>Öncelik: {t.priority}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {section === "zimmet" && (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-sm font-semibold text-slate-800">
                    Zimmetli Ürünler ({personnel.fixtures?.length || 0})
                  </h4>
                  <button
                    type="button"
                    onClick={() => onOpenFixtures(personnel)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Zimmet Yönetimi →
                  </button>
                </div>
                {(personnel.fixtures || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Teslim edilmiş zimmet bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(personnel.fixtures || []).map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">
                            {f.productName || f.fixtureName}
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            Veriliş: {formatSafeDateTR(f.dateGiven || f.issueDate)}
                          </p>
                        </div>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {f.quantity} adet
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-sm font-semibold text-slate-800">
                    Son Bordrolar ({personnel.payrolls?.length || 0})
                  </h4>
                  <button
                    type="button"
                    onClick={() => onOpenPayroll(personnel)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Tüm Bordrolar →
                  </button>
                </div>
                {(personnel.payrolls || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Henüz bordro kaydı oluşturulmamış.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(personnel.payrolls || []).slice(0, 5).map((pr) => (
                      <div
                        key={pr.id}
                        className="rounded-lg border border-slate-200 px-3.5 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-800 tabular-nums">
                            Dönem: {pr.date}
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            {pr.workedDays} gün çalışma
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-emerald-700 tabular-nums">
                            {(Number(pr.netSalary) || 0).toLocaleString("tr-TR")}{" "}
                            ₺
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {pr.status}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Briefcase size={14} />
            <span>
              {personnel.department || "Departman yok"}
              {personnel.branch ? ` · ${personnel.branch}` : ""}
            </span>
          </div>
          {canDelete && (
            <button
              type="button"
              onClick={(e) => {
                onClose();
                onDelete(personnel.id, e);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-1.5 transition-colors"
            >
              <Trash2 size={14} />
              Personeli Sil
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
