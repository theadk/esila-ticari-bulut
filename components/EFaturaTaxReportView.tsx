import React, { useMemo, useState, useEffect } from 'react';
import {
  FileSpreadsheet,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  Calculator,
  Receipt,
  Calendar,
  Info,
  CheckCircle2,
  TrendingUp,
  Layers,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { GIB_INVOICE_TYPES, GibInvoiceTypeCode } from '../lib/gibTaxCodes';
import {
  buildInvoiceTaxReport,
  formatMonthLabel,
  NormalizedTaxInvoice,
  ReportChannel,
} from '../lib/invoiceTaxReport';
import type { Order } from '../types';

interface EFaturaTaxReportViewProps {
  invoices: any[];
  orders?: Order[];
  companyName?: string;
}

const fmtCurrency = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
};

const fmtCompactAxis = (val: number): string => {
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(0)}B`;
  return String(Math.round(val));
};

export const EFaturaTaxReportView: React.FC<EFaturaTaxReportViewProps> = ({
  invoices,
  orders = [],
  companyName,
}) => {
  const currentYear = String(new Date().getFullYear());
  const currentMonthKey = `${currentYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedChannel, setSelectedChannel] = useState<'ALL' | ReportChannel>('ALL');
  const [selectedType, setSelectedType] = useState<'ALL' | GibInvoiceTypeCode>('ALL');
  const [includeDrafts, setIncludeDrafts] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [listDirectionTab, setListDirectionTab] = useState<'ALL' | 'outgoing' | 'incoming'>('ALL');
  const [hasInitializedPeriod, setHasInitializedPeriod] = useState<boolean>(false);

  // Initial lightweight scan to choose a sensible default year/month on first render
  const initialScan = useMemo(
    () =>
      buildInvoiceTaxReport(invoices, orders, {
        year: 'ALL',
        monthKey: 'ALL',
        includeDrafts,
      }),
    [invoices, orders, includeDrafts]
  );

  useEffect(() => {
    if (hasInitializedPeriod) return;
    if (initialScan.availableMonths.length > 0) {
      const hasCurrentMonth = initialScan.availableMonths.some((m) => m.key === currentMonthKey);
      if (hasCurrentMonth) {
        setSelectedYear(currentYear);
        setSelectedMonth(currentMonthKey);
      } else {
        const latest = initialScan.availableMonths[0].key;
        setSelectedYear(latest.slice(0, 4));
        setSelectedMonth(latest);
      }
      setHasInitializedPeriod(true);
    } else if (initialScan.excludedDraftCount > 0) {
      setSelectedYear(currentYear);
      setSelectedMonth('ALL');
      setHasInitializedPeriod(true);
    }
  }, [initialScan, hasInitializedPeriod, currentMonthKey, currentYear]);

  const report = useMemo(
    () =>
      buildInvoiceTaxReport(invoices, orders, {
        year: selectedYear,
        monthKey: selectedMonth,
        channel: selectedChannel,
        invoiceType: selectedType,
        includeDrafts,
        searchQuery,
      }),
    [invoices, orders, selectedYear, selectedMonth, selectedChannel, selectedType, includeDrafts, searchQuery]
  );

  const periodTitle = useMemo(() => {
    if (selectedMonth !== 'ALL') return formatMonthLabel(selectedMonth).full;
    if (selectedYear !== 'ALL') return `${selectedYear} Yılı Tümü`;
    return 'Tüm Dönemler';
  }, [selectedMonth, selectedYear]);

  const filteredListInvoices = useMemo(() => {
    if (listDirectionTab === 'ALL') return report.invoices;
    return report.invoices.filter((i) => i.direction === listDirectionTab);
  }, [report.invoices, listDirectionTab]);

  const chartData = useMemo(
    () =>
      report.monthlySeries.map((m) => ({
        monthKey: m.monthKey,
        name: m.shortLabel,
        'Hesaplanan KDV (Giden)': m.hesaplananKdv,
        'İndirilecek KDV (Gelen)': m.indirilecekKdv,
        'Ödenecek KDV': m.odenecekKdv,
      })),
    [report.monthlySeries]
  );

  const handleYearChange = (newYear: string) => {
    setSelectedYear(newYear);
    if (newYear !== 'ALL' && selectedMonth !== 'ALL' && !selectedMonth.startsWith(`${newYear}-`)) {
      setSelectedMonth('ALL');
    }
  };

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: Aylık KDV ve Vergi Özeti
      const monthlyRows = report.monthlySeries.map((m) => ({
        Dönem: m.monthLabel,
        'Giden Fatura Adedi': m.outgoingCount,
        'Giden Matrah (TL)': m.outgoingMatrah,
        'Giden Toplam (TL)': m.outgoingTotal,
        'Hesaplanan KDV (TL)': m.hesaplananKdv,
        'Gelen Fatura Adedi': m.incomingCount,
        'Gelen Matrah (TL)': m.incomingMatrah,
        'Gelen Toplam (TL)': m.incomingTotal,
        'İndirilecek KDV (TL)': m.indirilecekKdv,
        'Ödenecek KDV-1 (TL)': m.odenecekKdv,
        'Devreden KDV (TL)': m.devredenKdv,
        'KDV-2 Tevkifat (TL)': m.kdv2Tevkifat,
        'Konaklama Vergisi 0059 (TL)': m.konaklamaVergisi,
        'İhraç Kayıtlı Tecil-Terkin KDV (TL)': m.outgoingTecilTerkinKdv,
        'Toplam Ödenecek Vergi (TL)': m.toplamOdenecekVergi,
      }));
      monthlyRows.push({
        Dönem: `SEÇİLİ DÖNEM (${periodTitle})`,
        'Giden Fatura Adedi': report.totals.outgoingCount,
        'Giden Matrah (TL)': report.totals.outgoingMatrah,
        'Giden Toplam (TL)': report.totals.outgoingTotal,
        'Hesaplanan KDV (TL)': report.totals.hesaplananKdv,
        'Gelen Fatura Adedi': report.totals.incomingCount,
        'Gelen Matrah (TL)': report.totals.incomingMatrah,
        'Gelen Toplam (TL)': report.totals.incomingTotal,
        'İndirilecek KDV (TL)': report.totals.indirilecekKdv,
        'Ödenecek KDV-1 (TL)': report.totals.odenecekKdv,
        'Devreden KDV (TL)': report.totals.devredenKdv,
        'KDV-2 Tevkifat (TL)': report.totals.kdv2Tevkifat,
        'Konaklama Vergisi 0059 (TL)': report.totals.konaklamaVergisi,
        'İhraç Kayıtlı Tecil-Terkin KDV (TL)': report.totals.outgoingTecilTerkinKdv,
        'Toplam Ödenecek Vergi (TL)': report.totals.toplamOdenecekVergi,
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(monthlyRows), 'Aylik_KDV_Ozet');

      // Sheet 2: KDV Oran Dağılımı
      const rateRows = report.rateBreakdown.map((r) => ({
        'KDV Oranı': r.rateLabel,
        'e-Fatura Matrah (TL)': r.outgoingEFaturaMatrah,
        'e-Fatura KDV (TL)': r.outgoingEFaturaKdv,
        'e-Arşiv Matrah (TL)': r.outgoingEArsivMatrah,
        'e-Arşiv KDV (TL)': r.outgoingEArsivKdv,
        'Toplam Giden Matrah (TL)': r.outgoingTotalMatrah,
        'Toplam Giden KDV (TL)': r.outgoingTotalKdv,
        'Gelen Matrah (TL)': r.incomingMatrah,
        'Gelen İndirilecek KDV (TL)': r.incomingKdv,
        'Net KDV Farkı (TL)': r.netKdvDiff,
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(rateRows.length > 0 ? rateRows : [{ Bilgi: 'Kayıt bulunamadı' }]),
        'KDV_Oran_Dagilimi'
      );

      // Sheet 3 & 4: Giden & Gelen Faturalar
      const mapInvoiceRow = (inv: NormalizedTaxInvoice) => ({
        'Belge No': inv.id,
        Tarih: inv.date,
        Kanal: inv.channel,
        'GİB Fatura Tipi': `${inv.invoiceTypeLabel} (${inv.invoiceType})`,
        Senaryo: inv.scenario,
        Cari: inv.customerName,
        Durum: inv.status,
        'Para Birimi': inv.originalCurrency,
        Kur: inv.exchangeRate,
        'Matrah (TL)': inv.matrah,
        'Brüt KDV (TL)': inv.grossKdv,
        'Tevkifat KDV (TL)': inv.withholdingAmount,
        'Tecil-Terkin KDV (TL)': inv.tecilTerkinKdv,
        'Net KDV (TL)': inv.direction === 'incoming' ? inv.grossKdv : inv.effectiveKdv,
        'Konaklama Vergisi (TL)': inv.accommodationTax,
        'Genel Toplam (TL)': inv.grandTotal,
      });

      const outgoingRows = report.invoices.filter((i) => i.direction === 'outgoing').map(mapInvoiceRow);
      const incomingRows = report.invoices.filter((i) => i.direction === 'incoming').map(mapInvoiceRow);

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(outgoingRows.length > 0 ? outgoingRows : [{ Bilgi: 'Giden fatura yok' }]),
        'Giden_Faturalar'
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(incomingRows.length > 0 ? incomingRows : [{ Bilgi: 'Gelen fatura yok' }]),
        'Gelen_Faturalar'
      );

      const safePeriod = selectedMonth !== 'ALL' ? selectedMonth : selectedYear;
      XLSX.writeFile(wb, `KDV_EFatura_Vergi_Raporu_${safePeriod}.xlsx`);
      toast.success('Detaylı KDV ve E-Fatura raporu Excel olarak indirildi.');
    } catch (err: any) {
      toast.error(`Excel dışa aktarma hatası: ${err?.message || 'Bilinmeyen hata'}`);
    }
  };

  const { totals } = report;
  const hasActiveFilters =
    selectedChannel !== 'ALL' || selectedType !== 'ALL' || searchQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Header & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-emerald-700" />
              <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                E-Fatura &amp; E-Arşiv KDV ve Vergi Raporu
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {companyName ? `${companyName} · ` : ''}
              Gelen ve giden e-belgelere göre dönem bazlı KDV-1, KDV-2 Tevkifat, Konaklama Vergisi (0059) ve toplam tutar analizi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-100 transition-colors">
              <input
                type="checkbox"
                checked={includeDrafts}
                onChange={(e) => setIncludeDrafts(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Taslakları Dahil Et
              {!includeDrafts && report.excludedDraftCount > 0 && (
                <span className="text-slate-500 font-semibold">({report.excludedDraftCount})</span>
              )}
            </label>

            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Detaylı Excel İndir
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4">
          {/* Year */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Yıl
            </label>
            <select
              value={selectedYear}
              onChange={(e) => handleYearChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            >
              <option value="ALL">Tüm Yıllar</option>
              {report.availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Month */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Dönem (Ay)
            </label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            >
              <option value="ALL">Tüm Aylar ({selectedYear === 'ALL' ? 'Genel' : selectedYear})</option>
              {report.availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Channel */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Belge Kanalı
            </label>
            <select
              value={selectedChannel}
              onChange={(e) => setSelectedChannel(e.target.value as 'ALL' | ReportChannel)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            >
              <option value="ALL">Tümü (e-Fatura + e-Arşiv + Gelen)</option>
              <option value="E-Fatura">Sadece e-Fatura (Giden)</option>
              <option value="E-Arşiv Fatura">Sadece e-Arşiv Fatura (Giden)</option>
              <option value="Gelen Fatura">Sadece Gelen Fatura</option>
            </select>
          </div>

          {/* GİB Invoice Type */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              GİB Fatura Tipi
            </label>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as 'ALL' | GibInvoiceTypeCode)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            >
              <option value="ALL">Tüm Fatura Tipleri (14 Tip)</option>
              {GIB_INVOICE_TYPES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Fatura No / Cari Ara
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Belge no veya ünvan..."
                className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Aramayı temizle"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Active period / draft info banner */}
        {(report.excludedDraftCount > 0 || report.excludedRejectedCount > 0 || hasActiveFilters) && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                Aktif Dönem: <strong className="text-slate-900">{periodTitle}</strong>
              </span>
              {!includeDrafts && report.excludedDraftCount > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded">
                  <Info className="w-3.5 h-3.5" />
                  {report.excludedDraftCount} taslak fatura hariç tutuldu
                </span>
              )}
              {report.excludedRejectedCount > 0 && (
                <span className="text-slate-500">
                  ({report.excludedRejectedCount} iptal/red/hatalı belge vergi hesabına dahil edilmez)
                </span>
              )}
            </div>
            {hasActiveFilters && (
              <button
                onClick={() => {
                  setSelectedChannel('ALL');
                  setSelectedType('ALL');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-semibold"
              >
                <Filter className="w-3.5 h-3.5" />
                Filtreleri Temizle
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Giden Faturalar Toplamı */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Kesilen Toplam (Giden)
            </span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {fmtCurrency(totals.outgoingTotal)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {totals.outgoingEFaturaCount} e-Fatura · {totals.outgoingEArsivCount} e-Arşiv
            </span>
            <span className="font-medium tabular-nums">Matrah: {fmtCurrency(totals.outgoingMatrah)}</span>
          </div>
        </div>

        {/* KPI 2: Hesaplanan KDV (Giden) */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Hesaplanan KDV (Giden)
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {fmtCurrency(totals.hesaplananKdv)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Brüt KDV: {fmtCurrency(totals.outgoingGrossKdv)}</span>
            {totals.outgoingWithholdingKdv > 0 ? (
              <span className="text-amber-700 font-medium tabular-nums">
                Tevkifat: -{fmtCurrency(totals.outgoingWithholdingKdv)}
              </span>
            ) : (
              <span className="text-slate-500">{totals.outgoingCount} belge</span>
            )}
          </div>
        </div>

        {/* KPI 3: İndirilecek KDV (Gelen) */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              İndirilecek KDV (Gelen)
            </span>
            <ArrowDownLeft className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-700 tabular-nums">
            {fmtCurrency(totals.indirilecekKdv)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>{totals.incomingCount} gelen fatura</span>
            <span className="font-medium tabular-nums">Toplam: {fmtCurrency(totals.incomingTotal)}</span>
          </div>
        </div>

        {/* KPI 4: Ödenecek Vergi / Devreden KDV */}
        <div
          className={`border rounded-xl p-4 shadow-xs ${
            totals.toplamOdenecekVergi > 0
              ? 'bg-rose-50/40 border-rose-200'
              : 'bg-teal-50/40 border-teal-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-semibold uppercase tracking-wider ${
                totals.toplamOdenecekVergi > 0 ? 'text-rose-700' : 'text-teal-700'
              }`}
            >
              {totals.toplamOdenecekVergi > 0
                ? 'Toplam Ödenecek Vergi'
                : 'Sonraki Döneme Devreden KDV'}
            </span>
            <Receipt
              className={`w-4 h-4 ${
                totals.toplamOdenecekVergi > 0 ? 'text-rose-600' : 'text-teal-600'
              }`}
            />
          </div>
          <div
            className={`mt-2 text-2xl font-bold tabular-nums ${
              totals.toplamOdenecekVergi > 0 ? 'text-rose-700' : 'text-teal-700'
            }`}
          >
            {totals.toplamOdenecekVergi > 0
              ? fmtCurrency(totals.toplamOdenecekVergi)
              : fmtCurrency(totals.devredenKdv)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs text-slate-700">
            {totals.odenecekKdv > 0 ? (
              <span>KDV-1: {fmtCurrency(totals.odenecekKdv)}</span>
            ) : (
              <span>Devreden: {fmtCurrency(totals.devredenKdv)}</span>
            )}
            <span className="tabular-nums font-medium">
              Diğer: {fmtCurrency(totals.kdv2Tevkifat + totals.konaklamaVergisi)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Two-Column Section: Monthly Tax Declaration Reconciliation + Recharts Visual */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Aya Ait Ödenecek KDV & Vergiler Beyan Özeti */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Ödenecek KDV ve Vergiler Özeti
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {periodTitle} · Gelen / Giden Fatura Mahsuplaşması
              </p>
            </div>
            <span className="text-[11px] font-semibold px-2 py-1 rounded bg-white border border-slate-200 text-slate-700">
              TL Bazlı
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-sm">
            <div className="space-y-2">
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-600">Giden Faturalar Brüt KDV</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {fmtCurrency(totals.outgoingGrossKdv)}
                </span>
              </div>

              {totals.outgoingWithholdingKdv > 0 && (
                <div className="flex items-center justify-between py-1 text-xs text-amber-800 bg-amber-50/70 px-2.5 rounded">
                  <span>(−) Giden Tevkifat Kesintisi (Alıcı KDV-2 ile öder)</span>
                  <span className="font-semibold tabular-nums">
                    -{fmtCurrency(totals.outgoingWithholdingKdv)}
                  </span>
                </div>
              )}

              {totals.outgoingTecilTerkinKdv > 0 && (
                <div className="flex items-center justify-between py-1 text-xs text-indigo-800 bg-indigo-50/70 px-2.5 rounded">
                  <span>(−) İhraç Kayıtlı Tecil-Terkin KDV (Tahsil Edilmez)</span>
                  <span className="font-semibold tabular-nums">
                    -{fmtCurrency(totals.outgoingTecilTerkinKdv)}
                  </span>
                </div>
              )}

              {totals.outgoingReturnKdv > 0 && (
                <div className="flex items-center justify-between py-1 text-xs text-slate-700 bg-slate-50 px-2.5 rounded">
                  <span>(−) Satıştan İade Faturaları KDV</span>
                  <span className="font-semibold tabular-nums">
                    -{fmtCurrency(totals.outgoingReturnKdv)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="font-semibold text-slate-800">Net Hesaplanan KDV (Giden)</span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  {fmtCurrency(totals.hesaplananKdv)}
                </span>
              </div>

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-700">
                  (−) İndirilecek KDV (Gelen Faturalar)
                  {totals.incomingReturnKdv > 0 && (
                    <span className="block text-[11px] text-slate-500">
                      Alıştan İade KDV (-{fmtCurrency(totals.incomingReturnKdv)}) düşülmüştür
                    </span>
                  )}
                </span>
                <span className="font-bold text-blue-700 tabular-nums">
                  -{fmtCurrency(totals.indirilecekKdv)}
                </span>
              </div>

              {/* Net KDV-1 Result */}
              <div className="pt-2.5 mt-1 border-t border-dashed border-slate-300 space-y-2">
                {totals.odenecekKdv > 0 ? (
                  <div className="flex items-center justify-between bg-rose-50 border border-rose-200/80 rounded-lg px-3 py-2">
                    <div>
                      <span className="font-bold text-rose-900 block">Ödenecek KDV (KDV-1)</span>
                      <span className="text-[11px] text-rose-700">Giden KDV &gt; Gelen KDV farkı</span>
                    </div>
                    <span className="text-base font-bold text-rose-700 tabular-nums">
                      {fmtCurrency(totals.odenecekKdv)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between bg-teal-50 border border-teal-200/80 rounded-lg px-3 py-2">
                    <div>
                      <span className="font-bold text-teal-900 block">Sonraki Döneme Devreden KDV</span>
                      <span className="text-[11px] text-teal-700">
                        Bu dönem KDV-1 ödemesi çıkmaz (İndirilecek KDV fazlası)
                      </span>
                    </div>
                    <span className="text-base font-bold text-teal-700 tabular-nums">
                      {fmtCurrency(totals.devredenKdv)}
                    </span>
                  </div>
                )}

                {/* Other Payable Taxes */}
                <div className="flex items-center justify-between py-1 text-xs">
                  <span className="text-slate-600">
                    (+) Sorumlu Sıfatıyla KDV-2 (Gelen Tevkifatlı Faturalar)
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {fmtCurrency(totals.kdv2Tevkifat)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 text-xs">
                  <span className="text-slate-600">(+) Konaklama Vergisi (0059)</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {fmtCurrency(totals.konaklamaVergisi)}
                  </span>
                </div>
              </div>
            </div>

            {/* Grand Total Payable Tax */}
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between bg-slate-900 text-white rounded-lg px-3.5 py-2.5">
                <div>
                  <span className="text-xs uppercase tracking-wider text-slate-300 block font-semibold">
                    Toplam Ödenecek Vergi
                  </span>
                  <span className="text-[11px] text-slate-400">
                    KDV-1 + KDV-2 Tevkifat + Konaklama (0059)
                  </span>
                </div>
                <span className="text-lg font-bold tabular-nums">
                  {fmtCurrency(totals.toplamOdenecekVergi)}
                </span>
              </div>

              {totals.istisnaMatrah > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg px-3 py-1.5">
                  <span>KDV’siz / İstisna (%0) Giden Matrah</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {fmtCurrency(totals.istisnaMatrah)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Monthly KDV Comparison Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-xs p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Aylık Hesaplanan vs İndirilecek KDV Trendi
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedYear === 'ALL' ? 'Tüm yıllar' : `${selectedYear} yılı`} dönem bazlı KDV karşılaştırması (TL)
              </p>
            </div>
            {selectedMonth !== 'ALL' && (
              <button
                onClick={() => setSelectedMonth('ALL')}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200"
              >
                Tüm Ayları Göster
              </button>
            )}
          </div>

          {chartData.length === 0 ? (
            <div className="flex-1 min-h-[280px] flex flex-col items-center justify-center text-slate-400 text-sm bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
              <Calculator className="w-8 h-8 mb-2 text-slate-300" />
              <span>Seçili kriterlere uygun fatura verisi bulunamadı.</span>
              {!includeDrafts && report.excludedDraftCount > 0 && (
                <button
                  onClick={() => setIncludeDrafts(true)}
                  className="mt-2 text-xs font-semibold text-emerald-700 hover:underline"
                >
                  {report.excludedDraftCount} taslak faturayı dahil et
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-[290px] w-full">
              <ResponsiveContainer width="100%" height={290}>
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={fmtCompactAxis}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(value: any) => fmtCurrency(Number(value) || 0)}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#cbd5e1',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="Hesaplanan KDV (Giden)"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="İndirilecek KDV (Gelen)"
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="Ödenecek KDV"
                    fill="#e11d48"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Two-Column Breakdown: Channel Summary + KDV Rate Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Channel Summary (e-Fatura / e-Arşiv / Gelen) */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Kanal Bazlı Özet (e-Fatura / e-Arşiv / Gelen)
            </h3>
            <span className="text-xs text-slate-500">{periodTitle}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider bg-slate-50/40">
                  <th className="py-2.5 px-3 font-semibold">Kanal</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Adet</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Matrah</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Net KDV</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Genel Toplam</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.channels.map((ch) => (
                  <tr key={ch.channel} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-800">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            ch.channel === 'E-Fatura'
                              ? 'bg-emerald-600'
                              : ch.channel === 'E-Arşiv Fatura'
                              ? 'bg-teal-500'
                              : 'bg-blue-600'
                          }`}
                        />
                        {ch.channel}
                      </span>
                      {ch.returnCount > 0 && (
                        <span className="block text-[10px] font-normal text-slate-500 pl-3.5">
                          {ch.returnCount} adet iade faturası düşüldü
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700 font-medium">
                      {ch.count}
                    </td>
                    <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                      {fmtCurrency(ch.matrah)}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                        ch.direction === 'outgoing' ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {fmtCurrency(ch.effectiveKdv)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                      {fmtCurrency(ch.grandTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* KDV Rate Breakdown (%20, %10, %1, %0) */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              KDV Oranına Göre Matrah &amp; KDV Dökümü
            </h3>
            <span className="text-xs text-slate-500">Giden vs Gelen</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider bg-slate-50/40">
                  <th className="py-2.5 px-3 font-semibold">Oran</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Giden Matrah</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Giden KDV</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Gelen KDV</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Net Fark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rateBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Seçili dönem için KDV oranı verisi yok.
                    </td>
                  </tr>
                ) : (
                  report.rateBreakdown.map((r) => (
                    <tr key={r.rate} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">
                        {r.rateLabel}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {fmtCurrency(r.outgoingTotalMatrah)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums font-semibold text-emerald-700">
                        {fmtCurrency(r.outgoingTotalKdv)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums font-semibold text-blue-700">
                        {fmtCurrency(r.incomingKdv)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                          r.netKdvDiff > 0
                            ? 'text-rose-700'
                            : r.netKdvDiff < 0
                            ? 'text-teal-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {fmtCurrency(r.netKdvDiff)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Monthly Reconciliation Table (Aylık Gelen / Giden ve Ödenecek Vergiler Tablosu) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Aylık Gelen / Giden Faturalar ve Ödenecek Vergiler Tablosu
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Detayını görmek istediğiniz aya tıklayarak o döneme odaklanabilirsiniz.
            </p>
          </div>
          {selectedMonth !== 'ALL' && (
            <button
              onClick={() => setSelectedMonth('ALL')}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200 bg-white px-2.5 py-1 rounded-md self-start sm:self-auto"
            >
              Seçili Ayı Kaldır ({formatMonthLabel(selectedMonth).full})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider bg-slate-50/50">
                <th className="py-3 px-3 font-semibold">Dönem (Ay)</th>
                <th className="py-3 px-2.5 font-semibold text-right">Giden Toplam</th>
                <th className="py-3 px-2.5 font-semibold text-right">Hesaplanan KDV</th>
                <th className="py-3 px-2.5 font-semibold text-right">Gelen Toplam</th>
                <th className="py-3 px-2.5 font-semibold text-right">İndirilecek KDV</th>
                <th className="py-3 px-2.5 font-semibold text-right">Ödenecek KDV</th>
                <th className="py-3 px-2.5 font-semibold text-right">Devreden KDV</th>
                <th className="py-3 px-2.5 font-semibold text-right">KDV-2 / 0059</th>
                <th className="py-3 px-3 font-semibold text-right">Toplam Vergi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.monthlySeries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Gösterilecek aylık fatura kaydı bulunamadı.
                  </td>
                </tr>
              ) : (
                report.monthlySeries.map((m) => {
                  const isSelected = selectedMonth === m.monthKey;
                  const otherTaxes = m.kdv2Tevkifat + m.konaklamaVergisi;
                  return (
                    <tr
                      key={m.monthKey}
                      onClick={() => setSelectedMonth(isSelected ? 'ALL' : m.monthKey)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-50/70 hover:bg-emerald-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                          {m.monthLabel}
                        </span>
                        <span className="block text-[10px] font-normal text-slate-500">
                          {m.outgoingCount} giden · {m.incomingCount} gelen
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                        {fmtCurrency(m.outgoingTotal)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-emerald-700">
                        {fmtCurrency(m.hesaplananKdv)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                        {fmtCurrency(m.incomingTotal)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-blue-700">
                        {fmtCurrency(m.indirilecekKdv)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-rose-700">
                        {m.odenecekKdv > 0 ? fmtCurrency(m.odenecekKdv) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums font-medium text-teal-700">
                        {m.devredenKdv > 0 ? fmtCurrency(m.devredenKdv) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                        {otherTaxes > 0 ? fmtCurrency(otherTaxes) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                        {fmtCurrency(m.toplamOdenecekVergi)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {report.monthlySeries.length > 0 && (
              <tfoot>
                <tr className="bg-slate-900 text-white font-bold">
                  <td className="py-3 px-3">
                    {selectedMonth !== 'ALL' ? `Seçili Ay (${formatMonthLabel(selectedMonth).full})` : 'Dönem Toplamı'}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums">{fmtCurrency(totals.outgoingTotal)}</td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-emerald-300">
                    {fmtCurrency(totals.hesaplananKdv)}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums">{fmtCurrency(totals.incomingTotal)}</td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-sky-300">
                    {fmtCurrency(totals.indirilecekKdv)}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-rose-300">
                    {fmtCurrency(totals.odenecekKdv)}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums text-teal-300">
                    {fmtCurrency(totals.devredenKdv)}
                  </td>
                  <td className="py-3 px-2.5 text-right tabular-nums">
                    {fmtCurrency(totals.kdv2Tevkifat + totals.konaklamaVergisi)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {fmtCurrency(totals.toplamOdenecekVergi)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* GİB Fatura Tipi Dağılımı (when multiple types or special types exist) */}
      {report.typeBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center gap-2">
            <Layers className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-bold text-slate-900">
              GİB Fatura Tipine Göre Dağılım ({periodTitle})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider bg-slate-50/40">
                  <th className="py-2.5 px-3 font-semibold">Fatura Tipi</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Giden Adet</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Giden Matrah</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Giden KDV</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Gelen Adet</th>
                  <th className="py-2.5 px-2.5 font-semibold text-right">Gelen KDV</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Toplam Hacim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.typeBreakdown.map((row) => (
                  <tr key={row.code} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3 font-semibold text-slate-800">
                      {row.label}{' '}
                      <span className="text-[10px] font-mono text-slate-400">({row.code})</span>
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                      {row.outgoingCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                      {fmtCurrency(row.outgoingMatrah)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-emerald-700">
                      {fmtCurrency(row.outgoingKdv)}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                      {row.incomingCount}
                    </td>
                    <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-blue-700">
                      {fmtCurrency(row.incomingKdv)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-bold text-slate-900">
                      {fmtCurrency(row.outgoingTotal + row.incomingTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Invoice Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Dönem Fatura Detay Listesi ({filteredListInvoices.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {periodTitle} dönemindeki e-Fatura, e-Arşiv ve Gelen Fatura kalemleri (TL karşılıkları)
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 self-start sm:self-auto">
            {(
              [
                { id: 'ALL', label: `Tümü (${report.invoices.length})` },
                { id: 'outgoing', label: `Giden (${totals.outgoingCount})` },
                { id: 'incoming', label: `Gelen (${totals.incomingCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setListDirectionTab(tab.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                  listDirectionTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
              <tr className="text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-3 font-semibold">Belge No</th>
                <th className="py-2.5 px-2.5 font-semibold">Tarih</th>
                <th className="py-2.5 px-2.5 font-semibold">Kanal / Tip</th>
                <th className="py-2.5 px-2.5 font-semibold">Cari Ünvan</th>
                <th className="py-2.5 px-2.5 font-semibold">Durum</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Matrah</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">KDV</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Tevkifat / Diğer</th>
                <th className="py-2.5 px-3 font-semibold text-right">Genel Toplam</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredListInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Bu filtreye uyan fatura bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredListInvoices.map((inv) => {
                  const displayKdv = inv.direction === 'incoming' ? inv.grossKdv : inv.effectiveKdv;
                  return (
                    <tr key={`${inv.channel}-${inv.id}`} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {inv.id}
                        {inv.originalCurrency !== 'TRY' && (
                          <span className="block text-[10px] font-sans font-normal text-slate-500">
                            {inv.originalTotal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}{' '}
                            {inv.originalCurrency} (Kur: {inv.exchangeRate})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                        {inv.date}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block font-semibold ${
                            inv.channel === 'E-Fatura'
                              ? 'text-emerald-700'
                              : inv.channel === 'E-Arşiv Fatura'
                              ? 'text-teal-700'
                              : 'text-blue-700'
                          }`}
                        >
                          {inv.channel}
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {inv.invoiceTypeLabel}
                          {inv.isReturn ? ' (İade Düşüm)' : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-800 font-medium max-w-[220px] truncate">
                        {inv.customerName}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium border ${
                            inv.isDraft
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                        {inv.isReturn ? '-' : ''}
                        {fmtCurrency(inv.matrah)}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right tabular-nums font-semibold ${
                          inv.direction === 'outgoing' ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {inv.isReturn ? '-' : ''}
                        {fmtCurrency(displayKdv)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-600">
                        {inv.withholdingAmount > 0 ? (
                          <span className="text-amber-700 font-medium" title={`Tevkifat Kodu: ${inv.withholdingCode || '-'}`}>
                            Tevkifat: {fmtCurrency(inv.withholdingAmount)}
                          </span>
                        ) : inv.accommodationTax > 0 ? (
                          <span className="text-indigo-700 font-medium">
                            0059: {fmtCurrency(inv.accommodationTax)}
                          </span>
                        ) : inv.tecilTerkinKdv > 0 ? (
                          <span className="text-indigo-700 font-medium">
                            Tecil: {fmtCurrency(inv.tecilTerkinKdv)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                        {inv.isReturn ? '-' : ''}
                        {fmtCurrency(inv.grandTotal)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
