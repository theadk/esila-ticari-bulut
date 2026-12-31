import React, { useMemo, useState } from "react";
import {
  Users,
  Calendar,
  Clock,
  Wallet,
  Eye,
  EyeOff,
  CheckSquare,
  Package,
  Building2,
  Cake,
  Award,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Personnel, PersonnelTask } from "../types";

interface PersonnelAnalyticsPanelProps {
  personnel: Personnel[];
  tasks: PersonnelTask[];
  serviceTicketOpenCount: number;
  selectedDepartment: string;
  onSelectDepartment: (dept: string) => void;
  onNavigateTab: (
    tab:
      | "Personeller"
      | "İşe Alım"
      | "İzin Yönetimi"
      | "Görev Takibi"
      | "Puantaj & Maaş"
      | "Maaş Bordrosu"
      | "KPI & Performans",
  ) => void;
  onOpenPersonnel: (p: Personnel) => void;
  canViewLeave: boolean;
}

export const formatSafeDateTR = (dateStr?: string | null): string => {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("tr-TR");
};

export const calculateTenureLabel = (
  startDate?: string | null,
  endDate?: string | null,
): string => {
  if (!startDate) return "-";
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) return "-";
  const end = endDate && !Number.isNaN(new Date(endDate).getTime())
    ? new Date(endDate)
    : new Date();

  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) months -= 1;
  if (months < 0) return "Yeni";
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (years === 0 && remMonths === 0) return "1 aydan az";
  if (years === 0) return `${remMonths} ay`;
  if (remMonths === 0) return `${years} yıl`;
  return `${years} yıl ${remMonths} ay`;
};

const getDaysUntilNextOccurrence = (dateStr?: string | null): number | null => {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;

  const today = new Date();
  const todayMidnight = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  let target = new Date(
    today.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
  );
  if (target < todayMidnight) {
    target = new Date(
      today.getFullYear() + 1,
      parsed.getMonth(),
      parsed.getDate(),
    );
  }
  const diffMs = target.getTime() - todayMidnight.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
};

export const PersonnelAnalyticsPanel: React.FC<
  PersonnelAnalyticsPanelProps
> = ({
  personnel,
  tasks,
  serviceTicketOpenCount,
  selectedDepartment,
  onSelectDepartment,
  onNavigateTab,
  onOpenPersonnel,
  canViewLeave,
}) => {
  const [showPayrollAmounts, setShowPayrollAmounts] = useState(false);
  const [showInsights, setShowInsights] = useState(true);

  const stats = useMemo(() => {
    const today = new Date();
    const activeList = personnel.filter(
      (p) => !p.employmentStatus || p.employmentStatus === "Aktif",
    );
    const passiveCount = personnel.filter(
      (p) => p.employmentStatus === "Ayrıldı",
    ).length;

    const currentlyOnLeave = personnel.filter((p) => {
      if (p.employmentStatus === "İzinde") return true;
      return (p.leaveRecords || []).some((l) => {
        if (l.status !== "Onaylandı") return false;
        const s = new Date(l.startDate);
        const e = new Date(l.endDate);
        return !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= today && e >= today;
      });
    }).length;

    const pendingLeaves = personnel.reduce(
      (acc, p) =>
        acc +
        (p.leaveRecords?.filter((l) => l.status === "Bekliyor").length || 0),
      0,
    );

    const monthlySalaryTotal = activeList.reduce(
      (acc, p) => acc + (Number(p.salary) || 0),
      0,
    );

    const openManualTasks = tasks.filter(
      (t) => t.status !== "Tamamlandı" && t.status !== "İptal",
    ).length;

    const activeFixtures = personnel.reduce(
      (acc, p) => acc + (p.fixtures?.length || 0),
      0,
    );

    // Department breakdown
    const deptMap = new Map<
      string,
      { name: string; count: number; salaryTotal: number }
    >();
    activeList.forEach((p) => {
      const dept = (p.department || "Belirtilmemiş").trim() || "Belirtilmemiş";
      const prev = deptMap.get(dept) || { name: dept, count: 0, salaryTotal: 0 };
      prev.count += 1;
      prev.salaryTotal += Number(p.salary) || 0;
      deptMap.set(dept, prev);
    });
    const departments = Array.from(deptMap.values()).sort(
      (a, b) => b.count - a.count,
    );

    // Upcoming milestones within 30 days (birthdays & work anniversaries)
    const milestones: {
      id: string;
      person: Personnel;
      kind: "birthday" | "anniversary";
      daysLeft: number;
      years?: number;
      dateLabel: string;
    }[] = [];

    activeList.forEach((p) => {
      const bDays = getDaysUntilNextOccurrence(p.birthDate);
      if (bDays !== null && bDays <= 30) {
        const d = new Date(p.birthDate);
        milestones.push({
          id: `b-${p.id}`,
          person: p,
          kind: "birthday",
          daysLeft: bDays,
          dateLabel: `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`,
        });
      }
      const aDays = getDaysUntilNextOccurrence(p.startDate);
      if (aDays !== null && aDays <= 30) {
        const start = new Date(p.startDate);
        const upcomingYear =
          today.getFullYear() + (aDays === 0 ? 0 : start.getMonth() < today.getMonth() ? 1 : 0);
        const years = upcomingYear - start.getFullYear();
        if (years >= 1) {
          milestones.push({
            id: `a-${p.id}`,
            person: p,
            kind: "anniversary",
            daysLeft: aDays,
            years,
            dateLabel: `${String(start.getDate()).padStart(2, "0")}.${String(start.getMonth() + 1).padStart(2, "0")}`,
          });
        }
      }
    });
    milestones.sort((a, b) => a.daysLeft - b.daysLeft);

    // Data completeness alerts for active staff
    const missingIban = activeList.filter((p) => !p.iban?.trim());
    const missingPhone = activeList.filter((p) => !p.phone?.trim());
    const missingSgk = activeList.filter((p) => !p.socialSecurityNo?.trim());

    return {
      activeCount: activeList.length,
      totalCount: personnel.length,
      passiveCount,
      currentlyOnLeave,
      pendingLeaves,
      monthlySalaryTotal,
      openTasksTotal: openManualTasks + serviceTicketOpenCount,
      activeFixtures,
      departments,
      milestones: milestones.slice(0, 6),
      missingIban,
      missingPhone,
      missingSgk,
    };
  }, [personnel, tasks, serviceTicketOpenCount]);

  return (
    <div className="space-y-4">
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Aktif Personel</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.activeCount}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              Toplam {stats.totalCount} · {stats.departments.length} departman
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-medium text-slate-500">
                Aylık Maaş Yükü
              </p>
              <button
                type="button"
                onClick={() => setShowPayrollAmounts((v) => !v)}
                className="text-slate-400 hover:text-slate-600 transition-colors"
                title={showPayrollAmounts ? "Tutarı gizle" : "Tutarı göster"}
              >
                {showPayrollAmounts ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums truncate">
              {showPayrollAmounts
                ? `${stats.monthlySalaryTotal.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`
                : "•••••• ₺"}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {stats.activeCount > 0 && showPayrollAmounts
                ? `Ort. ${Math.round(stats.monthlySalaryTotal / stats.activeCount).toLocaleString("tr-TR")} ₺`
                : "Aktif kadro toplamı"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Wallet size={20} />
          </div>
        </div>

        <button
          type="button"
          onClick={() => canViewLeave && onNavigateTab("İzin Yönetimi")}
          className={`bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between text-left transition-colors ${
            canViewLeave ? "hover:border-amber-300 hover:bg-amber-50/30 cursor-pointer" : "cursor-default"
          }`}
        >
          <div>
            <p className="text-xs font-medium text-slate-500">
              İzin & Bekleyen Talep
            </p>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {stats.currentlyOnLeave}
              </span>
              <span className="text-xs text-slate-500">izinde</span>
            </div>
            <p
              className={`text-xs mt-1 font-medium tabular-nums ${
                stats.pendingLeaves > 0 ? "text-amber-600" : "text-slate-500"
              }`}
            >
              {stats.pendingLeaves > 0
                ? `${stats.pendingLeaves} onay bekleyen talep`
                : "Bekleyen talep yok"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            {stats.pendingLeaves > 0 ? <Clock size={20} /> : <Calendar size={20} />}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("Görev Takibi")}
          className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between text-left hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors cursor-pointer"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Açık Görevler</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.openTasksTotal}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Görev & servis atamaları
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <CheckSquare size={20} />
          </div>
        </button>

        <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Aktif Zimmetler</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.activeFixtures}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {stats.passiveCount > 0
                ? `${stats.passiveCount} ayrılan personel`
                : "Teslim edilen demirbaş"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Package size={20} />
          </div>
        </div>
      </div>

      {/* Collapsible HR Insights Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowInsights((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50/80 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Building2 size={16} className="text-emerald-600" />
            <span className="text-sm font-semibold text-slate-800">
              Departman Dağılımı & İK Özeti
            </span>
            {selectedDepartment !== "ALL" && (
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                Filtre: {selectedDepartment}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-500 flex items-center gap-1">
            {showInsights ? "Gizle" : "Göster"}
            {showInsights ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        </button>

        {showInsights && (
          <div className="grid grid-cols-1 lg:grid-cols-12 border-t border-slate-100 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            {/* Department Distribution */}
            <div className="lg:col-span-7 p-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Departman Kadro Dağılımı
                </h4>
                {selectedDepartment !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => onSelectDepartment("ALL")}
                    className="text-xs font-medium text-emerald-600 hover:text-emerald-700"
                  >
                    Filtreyi temizle
                  </button>
                )}
              </div>
              {stats.departments.length === 0 ? (
                <p className="text-sm text-slate-400 py-4">
                  Henüz departman kaydı bulunmuyor.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
                  {stats.departments.slice(0, 8).map((dept) => {
                    const ratio =
                      stats.activeCount > 0
                        ? Math.round((dept.count / stats.activeCount) * 100)
                        : 0;
                    const isSelected = selectedDepartment === dept.name;
                    return (
                      <button
                        key={dept.name}
                        type="button"
                        onClick={() =>
                          onSelectDepartment(isSelected ? "ALL" : dept.name)
                        }
                        className={`text-left p-2 -mx-2 rounded-lg transition-colors ${
                          isSelected
                            ? "bg-emerald-50 ring-1 ring-emerald-200"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-medium text-slate-700 truncate pr-2">
                            {dept.name}
                          </span>
                          <span className="text-slate-600 tabular-nums shrink-0">
                            <strong className="text-slate-900">
                              {dept.count}
                            </strong>{" "}
                            kişi ({ratio}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isSelected ? "bg-emerald-600" : "bg-emerald-500/80"
                            }`}
                            style={{ width: `${Math.max(ratio, 4)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Upcoming Events & Data Hygiene */}
            <div className="lg:col-span-5 p-4 space-y-4">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  Yaklaşan Özel Günler (30 Gün)
                </h4>
                {stats.milestones.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Önümüzdeki 30 gün içinde kayıtlı doğum günü veya iş yıl
                    dönümü bulunmuyor.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {stats.milestones.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onOpenPersonnel(m.person)}
                        className="w-full flex items-center justify-between text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-50 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {m.kind === "birthday" ? (
                            <Cake size={14} className="text-rose-500 shrink-0" />
                          ) : (
                            <Award
                              size={14}
                              className="text-amber-500 shrink-0"
                            />
                          )}
                          <span className="text-xs font-medium text-slate-800 truncate">
                            {m.person.firstName} {m.person.lastName}
                          </span>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {m.kind === "birthday"
                              ? "Doğum Günü"
                              : `${m.years}. Yıl Dönümü`}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-slate-600 tabular-nums shrink-0 ml-2">
                          {m.daysLeft === 0
                            ? "Bugün"
                            : `${m.daysLeft} gün (${m.dateLabel})`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {(stats.missingIban.length > 0 ||
                stats.missingPhone.length > 0 ||
                stats.missingSgk.length > 0) && (
                <div className="pt-3 border-t border-slate-100">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                    <AlertCircle size={13} className="text-amber-500" />
                    Özlük Bilgi Eksikleri
                  </h4>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {stats.missingIban.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenPersonnel(stats.missingIban[0])}
                        className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors tabular-nums"
                      >
                        {stats.missingIban.length} IBAN eksik
                      </button>
                    )}
                    {stats.missingPhone.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenPersonnel(stats.missingPhone[0])}
                        className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors tabular-nums"
                      >
                        {stats.missingPhone.length} telefon eksik
                      </button>
                    )}
                    {stats.missingSgk.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenPersonnel(stats.missingSgk[0])}
                        className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors tabular-nums"
                      >
                        {stats.missingSgk.length} SGK no eksik
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
