import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Link2,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAppStore } from '../lib/store';
import type { BankAccount, CashTransaction, CustomerTransaction } from '../types';
import { formatIbanDisplay, normalizeIbanClient } from '../lib/ziraatMt940';
import {
  buildSampleBankExcelFile,
  commitExcelReconciliationToServer,
  exportReconciliationReportToExcel,
  fetchExcelFingerprintsFromServer,
  fetchExcelReconciliationHistoryFromServer,
  parseExcelRowsWithMapping,
  readBankExcelWorkbook,
  reconcileExcelStatement,
  type ExcelColumnMapping,
  type ExcelReconciliationHistoryItem,
  type RawExcelSheetData,
  type ReconciliationStatus,
} from '../lib/bankExcelReconciliation';

interface BankExcelReconciliationPanelProps {
  onNavigateToKasa?: (accountId?: string) => void;
}

interface RowEditState {
  selected: boolean;
  category: CashTransaction['category'];
  customerId: string;
  matchReason?: string;
}

const INCOME_CATEGORIES: CashTransaction['category'][] = [
  'Cari Tahsilat',
  'Satış',
  'Diğer Gelir',
];

const EXPENSE_CATEGORIES: CashTransaction['category'][] = [
  'Cari Ödeme',
  'Alış',
  'Fatura Ödemesi',
  'Kira Ödemesi',
  'Vergi Ödemesi',
  'Personel Maaşı',
  'Personel Avans',
  'Diğer Gider',
];

const CARI_CATEGORIES: CashTransaction['category'][] = [
  'Cari Tahsilat',
  'Cari Ödeme',
  'Satış',
  'Alış',
];

function formatMoney(value: number, currency = 'TRY'): string {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'TRY';
  try {
    return value.toLocaleString('tr-TR', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch {
    return `${value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  }
}

export const BankExcelReconciliationPanel: React.FC<BankExcelReconciliationPanelProps> = ({
  onNavigateToKasa,
}) => {
  const {
    bankAccounts,
    setBankAccounts,
    cashTransactions,
    setCashTransactions,
    customers,
    setCustomers,
    setTransactions,
    orders,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [subTab, setSubTab] = useState<'reconcile' | 'history'>('reconcile');
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const [lastFile, setLastFile] = useState<File | null>(null);
  const [sheetData, setSheetData] = useState<RawExcelSheetData | null>(null);
  const [mapping, setMapping] = useState<ExcelColumnMapping | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<string>('KASA');
  const [syncClosingBalance, setSyncClosingBalance] = useState(true);
  const [syncCustomerLedger, setSyncCustomerLedger] = useState(true);

  const [importedFingerprints, setImportedFingerprints] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<ExcelReconciliationHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const refreshServerReconciliationData = async () => {
    setLoadingHistory(true);
    try {
      const [serverHistory, serverFps] = await Promise.all([
        fetchExcelReconciliationHistoryFromServer(),
        fetchExcelFingerprintsFromServer(),
      ]);
      setHistory(serverHistory);
      setImportedFingerprints(serverFps);
    } catch {
      // keep current state on transient network errors
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void refreshServerReconciliationData();
  }, []);

  useEffect(() => {
    if (subTab === 'history') {
      void refreshServerReconciliationData();
    }
  }, [subTab]);

  const [rowEdits, setRowEdits] = useState<Record<string, RowEditState>>({});
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'actionable' | 'matched_kasa' | 'new_matched_cari' | 'new_unmatched' | 'possible_duplicate'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const ensureBankAccountForExcel = (
    rawIban: string,
    bankName: string,
    currency: string,
    initialBalance: number | null
  ): { account: BankAccount | null; action: 'existing' | 'created' | 'updated' | 'none' } => {
    const cleanIban = normalizeIbanClient(rawIban);
    const list = bankAccounts || [];

    if (cleanIban) {
      const byIban = list.find((b) => normalizeIbanClient(b.iban) === cleanIban);
      if (byIban) return { account: byIban, action: 'existing' };

      const normalizedBank = bankName.toLocaleLowerCase('tr-TR');
      const byEmptyIban = list.find(
        (b) =>
          !normalizeIbanClient(b.iban) &&
          b.bankName &&
          b.bankName.toLocaleLowerCase('tr-TR').includes(normalizedBank.split(' ')[0])
      );
      if (byEmptyIban) {
        const updated: BankAccount = { ...byEmptyIban, iban: formatIbanDisplay(cleanIban) };
        setBankAccounts((prev) => (prev || []).map((b) => (b.id === byEmptyIban.id ? updated : b)));
        return { account: updated, action: 'updated' };
      }

      const newAcc: BankAccount = {
        id: `BNK-XLS-${Date.now()}`,
        bankName: bankName || 'Banka Hesabı',
        accountName: `Ana Hesap (${currency || 'TRY'})`,
        iban: formatIbanDisplay(cleanIban),
        balance: initialBalance !== null && Number.isFinite(initialBalance) ? initialBalance : 0,
      };
      setBankAccounts((prev) => {
        const cur = prev || [];
        if (cur.some((b) => normalizeIbanClient(b.iban) === cleanIban)) return cur;
        return [...cur, newAcc];
      });
      return { account: newAcc, action: 'created' };
    }

    if (bankName && bankName !== 'Banka Hesabı') {
      const firstWord = bankName.toLocaleLowerCase('tr-TR').split(' ')[0];
      const existingByName = list.find((b) =>
        (b.bankName || '').toLocaleLowerCase('tr-TR').includes(firstWord)
      );
      if (existingByName) return { account: existingByName, action: 'existing' };
    }

    return { account: null, action: 'none' };
  };

  const parsedAndReconciled = useMemo(() => {
    if (!sheetData || !mapping) return null;
    const { parsedRows, openingBalance, closingBalance } = parseExcelRowsWithMapping(
      sheetData,
      mapping
    );
    return reconcileExcelStatement({
      parsedRows,
      openingBalance,
      closingBalance,
      currency: sheetData.detectedCurrency,
      iban: sheetData.detectedIban,
      bankName: sheetData.detectedBankName,
      targetAccountId,
      cashTransactions: cashTransactions || [],
      customers: customers || [],
      orders: orders || [],
      importedFingerprints,
    });
  }, [sheetData, mapping, targetAccountId, cashTransactions, customers, orders, importedFingerprints]);

  const hydrateEditsFromReconciled = (
    reconciled: ReturnType<typeof reconcileExcelStatement>
  ) => {
    const next: Record<string, RowEditState> = {};
    for (const row of reconciled.rows) {
      next[row.fingerprint] = {
        selected: row.status === 'new_matched_cari' || row.status === 'new_unmatched',
        category: row.suggestedCategory,
        customerId: row.matchedCustomerId || '',
        matchReason: row.matchedCustomerReason,
      };
    }
    setRowEdits(next);
  };

  const processExcelFile = async (file: File, preferredSheet?: string) => {
    if (file.size > 10 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Dosya boyutu en fazla 10 MB olabilir.' });
      return;
    }
    setLoading(true);
    setFeedback(null);
    try {
      const loaded = await readBankExcelWorkbook(file, preferredSheet);
      const { parsedRows, openingBalance, closingBalance } = parseExcelRowsWithMapping(
        loaded,
        loaded.mapping
      );

      const ensured = ensureBankAccountForExcel(
        loaded.detectedIban,
        loaded.detectedBankName,
        loaded.detectedCurrency,
        openingBalance
      );

      const resolvedTargetId =
        ensured.account?.id ||
        (bankAccounts && bankAccounts.length > 0 ? bankAccounts[0].id : 'KASA');

      setLastFile(file);
      setSheetData(loaded);
      setMapping(loaded.mapping);
      setTargetAccountId(resolvedTargetId);

      const reconciled = reconcileExcelStatement({
        parsedRows,
        openingBalance,
        closingBalance,
        currency: loaded.detectedCurrency,
        iban: loaded.detectedIban,
        bankName: loaded.detectedBankName,
        targetAccountId: resolvedTargetId,
        cashTransactions: cashTransactions || [],
        customers: customers || [],
        orders: orders || [],
        importedFingerprints,
      });

      hydrateEditsFromReconciled(reconciled);

      const bankAddedNote =
        ensured.account && (ensured.action === 'created' || ensured.action === 'updated')
          ? ` ${ensured.account.bankName} (${ensured.account.iban}) Banka Hesaplarına otomatik eklendi.`
          : '';

      if (reconciled.rows.length === 0) {
        setShowColumnMapper(true);
        setFeedback({
          type: 'info',
          message:
            'Excel dosyası açıldı ancak otomatik sütun eşleştirmesi ile hareket satırı bulunamadı. Aşağıdaki Sütun Eşleştirme panelinden Tarih ve Tutar sütunlarını seçebilirsiniz.',
        });
      } else {
        setShowColumnMapper(false);
        setFeedback({
          type: 'success',
          message: `${reconciled.summary.totalRows} hareket analiz edildi: ${reconciled.summary.matchedKasaCount} sistemde mutabık, ${reconciled.summary.newMatchedCariCount} yeni cari eşleşti, ${reconciled.summary.newUnmatchedCount} eşleşmedi.${bankAddedNote}`,
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: String(err?.message || 'Excel ekstresi okunamadı. Lütfen geçerli bir .xlsx, .xls veya .csv dosyası seçin.'),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSampleExcel = async () => {
    const sampleFile = buildSampleBankExcelFile(customers || [], bankAccounts || []);
    await processExcelFile(sampleFile);
  };

  const handleDownloadTemplateExcel = () => {
    const sampleFile = buildSampleBankExcelFile(customers || [], bankAccounts || []);
    sampleFile.arrayBuffer().then((buf) => {
      const wb = XLSX.read(buf, { type: 'array' });
      XLSX.writeFile(wb, 'esila-banka-ekstre-sablonu.xlsx');
    });
  };

  const handleSheetChange = async (sheetName: string) => {
    if (!lastFile) return;
    await processExcelFile(lastFile, sheetName);
  };

  const handleMappingChange = (patch: Partial<ExcelColumnMapping>) => {
    if (!sheetData || !mapping) return;
    const nextMapping = { ...mapping, ...patch };
    setMapping(nextMapping);
    const { parsedRows, openingBalance, closingBalance } = parseExcelRowsWithMapping(
      sheetData,
      nextMapping
    );
    const reconciled = reconcileExcelStatement({
      parsedRows,
      openingBalance,
      closingBalance,
      currency: sheetData.detectedCurrency,
      iban: sheetData.detectedIban,
      bankName: sheetData.detectedBankName,
      targetAccountId,
      cashTransactions: cashTransactions || [],
      customers: customers || [],
      orders: orders || [],
      importedFingerprints,
    });
    hydrateEditsFromReconciled(reconciled);
  };

  const visibleRows = useMemo(() => {
    if (!parsedAndReconciled) return [];
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return parsedAndReconciled.rows.filter((row) => {
      if (statusFilter === 'actionable' && row.status === 'matched_kasa') return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'actionable' &&
        row.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        row.description.toLocaleLowerCase('tr-TR').includes(q) ||
        row.counterpartyName.toLocaleLowerCase('tr-TR').includes(q) ||
        row.reference.toLocaleLowerCase('tr-TR').includes(q) ||
        row.channel.toLocaleLowerCase('tr-TR').includes(q) ||
        (row.matchedCustomerName || '').toLocaleLowerCase('tr-TR').includes(q) ||
        String(row.amount).includes(q)
      );
    });
  }, [parsedAndReconciled, statusFilter, searchQuery]);

  const selectedRows = useMemo(() => {
    if (!parsedAndReconciled) return [];
    return parsedAndReconciled.rows.filter((r) => rowEdits[r.fingerprint]?.selected);
  }, [parsedAndReconciled, rowEdits]);

  const selectedTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const r of selectedRows) {
      if (r.direction === 'Gelir') inflow += r.amount;
      else outflow += r.amount;
    }
    return {
      count: selectedRows.length,
      inflow: Math.round(inflow * 100) / 100,
      outflow: Math.round(outflow * 100) / 100,
      net: Math.round((inflow - outflow) * 100) / 100,
    };
  }, [selectedRows]);

  const activeBankAccount = useMemo(
    () => (bankAccounts || []).find((b) => b.id === targetAccountId) || null,
    [bankAccounts, targetAccountId]
  );

  const systemBalance = activeBankAccount ? Number(activeBankAccount.balance) || 0 : null;
  const projectedBalance =
    systemBalance !== null
      ? Math.round((systemBalance + selectedTotals.net) * 100) / 100
      : null;
  const statementClosing = parsedAndReconciled?.summary.closingBalance ?? null;
  const balanceVariance =
    statementClosing !== null && projectedBalance !== null
      ? Math.round((statementClosing - projectedBalance) * 100) / 100
      : null;

  const toggleSelectNew = (checked: boolean) => {
    if (!parsedAndReconciled) return;
    setRowEdits((prev) => {
      const next = { ...prev };
      for (const row of parsedAndReconciled.rows) {
        if (row.status === 'matched_kasa') continue;
        next[row.fingerprint] = {
          ...(next[row.fingerprint] || {
            selected: checked,
            category: row.suggestedCategory,
            customerId: row.matchedCustomerId || '',
          }),
          selected: checked,
        };
      }
      return next;
    });
  };

  const handleCommitReconciliation = async () => {
    if (!parsedAndReconciled || !sheetData || selectedRows.length === 0) return;
    setCommitting(true);
    setFeedback(null);

    try {
      const baseTs = Date.now();
      const newCashRows: CashTransaction[] = [];
      const newCariTxs: CustomerTransaction[] = [];
      const customerBalanceDeltas = new Map<string, number>();
      const committedFps: string[] = [];

      let linkedCustomerCount = 0;

      for (let i = 0; i < selectedRows.length; i++) {
        const row = selectedRows[i];
        const edit = rowEdits[row.fingerprint] || {
          selected: true,
          category: row.suggestedCategory,
          customerId: row.matchedCustomerId || '',
        };
        const cashId = `CSH-XLS-${baseTs}-${i}`;
        const refTag = row.reference && !row.reference.startsWith('XLS-') ? ` (Ref: ${row.reference})` : '';
        const desc = `[${sheetData.detectedBankName} Excel · ${row.channel}] ${row.description}${refTag}`.slice(0, 480);

        newCashRows.push({
          id: cashId,
          date: row.date,
          type: row.direction,
          accountId: targetAccountId || 'KASA',
          category: edit.category,
          amount: row.amount,
          description: desc,
          customerId: edit.customerId || undefined,
        });
        committedFps.push(row.fingerprint);

        if (syncCustomerLedger && edit.customerId && CARI_CATEGORIES.includes(edit.category)) {
          const cariType: CustomerTransaction['type'] =
            row.direction === 'Gelir' ? 'Tahsilat' : 'Ödeme';
          const cariDelta = row.direction === 'Gelir' ? -row.amount : row.amount;

          newCariTxs.push({
            id: `TR-XLS-${baseTs}-${i}`,
            customerId: edit.customerId,
            date: row.date,
            type: cariType,
            amount: cariDelta,
            description: desc,
          });
          customerBalanceDeltas.set(
            edit.customerId,
            (customerBalanceDeltas.get(edit.customerId) || 0) + cariDelta
          );
          linkedCustomerCount++;
        }
      }

      // 1. Add CashTransactions
      setCashTransactions((prev) => [...newCashRows, ...(prev || [])]);

      // 2. Update linked BankAccount balance
      if (targetAccountId && targetAccountId !== 'KASA') {
        const useClosing = syncClosingBalance && statementClosing !== null;
        setBankAccounts((prev) =>
          (prev || []).map((b) => {
            if (b.id !== targetAccountId) return b;
            const nextBal = useClosing
              ? (statementClosing as number)
              : Math.round(((Number(b.balance) || 0) + selectedTotals.net) * 100) / 100;
            return { ...b, balance: nextBal };
          })
        );
      }

      // 3. Update matched Customers & CustomerTransactions
      if (newCariTxs.length > 0) {
        setTransactions((prev) => [...newCariTxs, ...(prev || [])]);
        setCustomers((prev) =>
          (prev || []).map((c) => {
            const delta = customerBalanceDeltas.get(c.id);
            if (delta === undefined) return c;
            return { ...c, balance: Math.round(((Number(c.balance) || 0) + delta) * 100) / 100 };
          })
        );
      }

      // 4. Persist imported fingerprints & reconciliation history to tenant-scoped server database
      const commitRes = await commitExcelReconciliationToServer({
        fileName: sheetData.fileName,
        bankName: sheetData.detectedBankName,
        iban: sheetData.detectedIban,
        bankAccountId: targetAccountId || 'KASA',
        currency: sheetData.detectedCurrency || 'TRY',
        totalRows: parsedAndReconciled.summary.totalRows,
        matchedCount: parsedAndReconciled.summary.matchedKasaCount,
        matchedCariCount: linkedCustomerCount,
        openingBalance: parsedAndReconciled.summary.openingBalance,
        closingBalance: statementClosing,
        balanceVariance,
        transactions: selectedRows.map((row, idx) => {
          const edit = rowEdits[row.fingerprint] || {
            selected: true,
            category: row.suggestedCategory,
            customerId: row.matchedCustomerId || '',
          };
          return {
            fingerprint: row.fingerprint,
            cashTransactionId: newCashRows[idx]?.id || '',
            customerId: edit.customerId || '',
            date: row.date,
            direction: row.direction,
            amount: row.amount,
            category: edit.category,
            reference: row.reference,
            description: newCashRows[idx]?.description || row.description,
          };
        }),
      });

      setImportedFingerprints((prev) => {
        const next = new Set(prev);
        for (const fp of committedFps) next.add(fp);
        return next;
      });
      setHistory((prev) => [commitRes.importRecord, ...prev.filter((h) => h.id !== commitRes.importRecord.id)]);

      // Deselect committed rows
      setRowEdits((prev) => {
        const next = { ...prev };
        for (const fp of committedFps) {
          if (next[fp]) next[fp] = { ...next[fp], selected: false };
        }
        return next;
      });

      const targetLabel =
        activeBankAccount
          ? `${activeBankAccount.bankName} — ${activeBankAccount.accountName}`
          : 'Nakit Kasa';

      setFeedback({
        type: 'success',
        message: `${newCashRows.length} hareket ${targetLabel} hesabına aktarıldı${
          linkedCustomerCount > 0 ? ` ve ${linkedCustomerCount} cari hesap mutabakatı işlendi` : ''
        }.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: String(err?.message || 'Mutabakat aktarımı sırasında hata oluştu.'),
      });
    } finally {
      setCommitting(false);
    }
  };

  const handleExportReport = () => {
    if (!parsedAndReconciled || !sheetData) return;
    exportReconciliationReportToExcel({
      fileName: sheetData.fileName,
      bankName: sheetData.detectedBankName,
      iban: sheetData.detectedIban,
      summary: parsedAndReconciled.summary,
      systemBalance,
      projectedBalance,
      rows: parsedAndReconciled.rows,
      rowEdits,
      customers: customers || [],
    });
  };

  const renderStatusLabel = (status: ReconciliationStatus) => {
    switch (status) {
      case 'matched_kasa':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 size={13} />
            Mutabık (Kayıtlı)
          </span>
        );
      case 'possible_duplicate':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
            <AlertCircle size={13} />
            Olası Mükerrer
          </span>
        );
      case 'new_matched_cari':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
            <Link2 size={13} />
            Cari Eşleşti
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
            Yeni Hareket
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg font-semibold text-slate-900">
                Banka Excel Ekstre & Mutabakat Modülü
              </h3>
              <span className="text-xs font-medium text-slate-500">
                .xlsx · .xls · .csv · Tüm Türk Bankaları (26+ Banka Kodu)
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              Herhangi bir bankadan indirdiğiniz Excel ekstresini otomatik kolon algılama ile içe aktarın, mevcut Kasa/Banka ve Cari kayıtlarıyla mutabakat eşleştirmesi yapın.
            </p>
          </div>
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-lg self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('reconcile')}
            className={`px-3.5 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'reconcile'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Scale size={15} />
            Ekstre & Mutabakat
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History size={15} />
            Geçmiş ({history.length})
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle
                size={18}
                className={`${feedback.type === 'error' ? 'text-red-600' : 'text-slate-500'} shrink-0 mt-0.5`}
              />
            )}
            <span>{feedback.message}</span>
          </div>
          {feedback.type === 'success' && onNavigateToKasa && (
            <button
              type="button"
              onClick={() => onNavigateToKasa(targetAccountId)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline shrink-0"
            >
              Kasa Hareketlerinde Gör
            </button>
          )}
        </div>
      )}

      {subTab === 'reconcile' && (
        <div className="space-y-5">
          {/* Upload Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Banka Excel / CSV Ekstresi Yükle
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ziraat, Garanti BBVA, İş Bankası, Akbank, Yapı Kredi, VakıfBank, Vakıf Katılım, Enpara, QNB, Kuveyt Türk ve diğer tüm bankaların Excel/CSV ekstreleri otomatik tanınır.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadTemplateExcel}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1.5"
                >
                  <Download size={14} />
                  Şablon İndir (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleExcel}
                  disabled={loading}
                  className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet size={14} />
                  Örnek Excel ile Test Et
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) processExcelFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg px-5 py-7 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-emerald-600 bg-emerald-50/50'
                  : 'border-slate-300 hover:border-slate-400 bg-slate-50/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) processExcelFile(file);
                  e.target.value = '';
                }}
              />
              {loading ? (
                <div className="flex flex-col items-center gap-2 text-slate-600">
                  <Loader2 size={24} className="animate-spin text-emerald-700" />
                  <span className="text-sm font-medium">Excel ekstresi okunuyor ve mutabakat eşleştiriliyor...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <Upload size={24} className="text-slate-400" />
                  <p className="text-sm font-medium text-slate-700">
                    Banka Excel (.xlsx, .xls) veya CSV ekstresini buraya sürükleyin veya seçin
                  </p>
                  <p className="text-xs text-slate-400">
                    Tarih, Açıklama, Borç/Alacak, Tutar, Bakiye, IBAN ve Referans sütunları otomatik eşleştirilir (Maks. 10 MB)
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Optional Column Mapping Editor */}
          {sheetData && mapping && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="font-semibold text-slate-900 text-sm">{sheetData.fileName}</span>
                  <span className="font-semibold text-emerald-700">{sheetData.detectedBankName}</span>
                  {sheetData.detectedIban && (
                    <span className="font-mono text-slate-700">
                      IBAN: {formatIbanDisplay(sheetData.detectedIban)}
                    </span>
                  )}
                  {sheetData.sheetNames.length > 1 && (
                    <span className="inline-flex items-center gap-1.5">
                      <span>Sayfa:</span>
                      <select
                        value={sheetData.activeSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="px-2 py-0.5 text-xs border border-slate-300 rounded bg-white text-slate-800"
                      >
                        {sheetData.sheetNames.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-xs font-medium text-slate-600">Hedef Hesap:</label>
                  <select
                    value={targetAccountId}
                    onChange={(e) => setTargetAccountId(e.target.value)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
                  >
                    <option value="KASA">Nakit Kasa (KASA)</option>
                    {(bankAccounts || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — {b.accountName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowColumnMapper((v) => !v)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
                      showColumnMapper
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <SlidersHorizontal size={13} />
                    Sütun Eşleştirme
                  </button>
                </div>
              </div>

              {showColumnMapper && (
                <div className="p-5 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  {(
                    [
                      ['dateCol', 'Tarih / Valör *'],
                      ['descCol', 'Açıklama *'],
                      ['amountCol', 'Tutar (Tek Sütun)'],
                      ['creditCol', 'Alacak / Giriş'],
                      ['debitCol', 'Borç / Çıkış'],
                      ['directionCol', 'Borç/Alacak Yönü'],
                      ['balanceCol', 'Bakiye'],
                      ['typeCol', 'İşlem Türü'],
                      ['refCol', 'Referans No'],
                      ['counterpartyCol', 'Karşı Taraf'],
                      ['ibanCol', 'Karşı IBAN'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {label}
                      </label>
                      <select
                        value={mapping[field]}
                        onChange={(e) =>
                          handleMappingChange({ [field]: Number(e.target.value) })
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                      >
                        <option value={-1}>— Yok —</option>
                        {sheetData.headers.map((h, idx) => (
                          <option key={idx} value={idx}>
                            {idx + 1}. {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Başlık Satırı No
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, Math.min(30, sheetData.rows.length))}
                      value={mapping.headerRowIndex + 1}
                      onChange={(e) => {
                        const idx = Math.max(0, Number(e.target.value) - 1);
                        const newHeaders = (sheetData.rows[idx] || []).map(
                          (c, i) => String(c || '').trim() || `Sütun ${i + 1}`
                        );
                        setSheetData({ ...sheetData, headers: newHeaders });
                        handleMappingChange({ headerRowIndex: idx });
                      }}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                    />
                  </div>
                </div>
              )}

              {/* Balance & Reconciliation KPI Strip */}
              {parsedAndReconciled && (
                <>
                  <div className="p-5 border-b border-slate-200 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[11px] font-medium text-slate-500">Ekstre Açılış</div>
                        <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {parsedAndReconciled.summary.openingBalance !== null
                            ? formatMoney(
                                parsedAndReconciled.summary.openingBalance,
                                parsedAndReconciled.summary.currency
                              )
                            : '—'}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[11px] font-medium text-slate-500">Toplam Giriş (+)</div>
                        <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                          +{formatMoney(
                            parsedAndReconciled.summary.totalInflow,
                            parsedAndReconciled.summary.currency
                          )}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[11px] font-medium text-slate-500">Toplam Çıkış (-)</div>
                        <div className="text-base font-bold text-red-700 tabular-nums mt-0.5">
                          -{formatMoney(
                            parsedAndReconciled.summary.totalOutflow,
                            parsedAndReconciled.summary.currency
                          )}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[11px] font-medium text-slate-500">Ekstre Kapanış</div>
                        <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {statementClosing !== null
                            ? formatMoney(statementClosing, parsedAndReconciled.summary.currency)
                            : '—'}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[11px] font-medium text-slate-500">Sistem Banka Bakiyesi</div>
                        <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {systemBalance !== null
                            ? formatMoney(systemBalance, parsedAndReconciled.summary.currency)
                            : '—'}
                        </div>
                      </div>
                      <div
                        className={`border rounded-lg p-3 ${
                          balanceVariance === null
                            ? 'bg-slate-50 border-slate-200/80'
                            : Math.abs(balanceVariance) <= 0.01
                            ? 'bg-emerald-50 border-emerald-200'
                            : 'bg-amber-50 border-amber-200'
                        }`}
                      >
                        <div className="text-[11px] font-medium text-slate-600">
                          Mutabakat Farkı
                        </div>
                        <div
                          className={`text-base font-bold tabular-nums mt-0.5 ${
                            balanceVariance === null
                              ? 'text-slate-700'
                              : Math.abs(balanceVariance) <= 0.01
                              ? 'text-emerald-700'
                              : 'text-amber-800'
                          }`}
                        >
                          {balanceVariance === null
                            ? '—'
                            : Math.abs(balanceVariance) <= 0.01
                            ? '₺0,00 (Tam Mutabık)'
                            : `${balanceVariance > 0 ? '+' : ''}${formatMoney(
                                balanceVariance,
                                parsedAndReconciled.summary.currency
                              )}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-700">
                      {targetAccountId !== 'KASA' && statementClosing !== null && (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncClosingBalance}
                            onChange={(e) => setSyncClosingBalance(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>
                            Aktarım sonrası banka bakiyesini <strong>ekstre kapanış bakiyesine</strong> eşitle
                          </span>
                        </label>
                      )}
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncCustomerLedger}
                          onChange={(e) => setSyncCustomerLedger(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Eşleşen carilerin bakiye ve ekstrelerini otomatik güncelle</span>
                      </label>
                    </div>
                  </div>

                  {/* Filter Bar */}
                  <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(
                        [
                          ['all', `Tümü (${parsedAndReconciled.summary.totalRows})`],
                          [
                            'actionable',
                            `Yeni (${
                              parsedAndReconciled.summary.newMatchedCariCount +
                              parsedAndReconciled.summary.newUnmatchedCount +
                              parsedAndReconciled.summary.possibleDuplicateCount
                            })`,
                          ],
                          ['matched_kasa', `Mutabık (${parsedAndReconciled.summary.matchedKasaCount})`],
                          [
                            'new_matched_cari',
                            `Cari Eşleşti (${parsedAndReconciled.summary.newMatchedCariCount})`,
                          ],
                          [
                            'new_unmatched',
                            `Eşleşmedi (${parsedAndReconciled.summary.newUnmatchedCount})`,
                          ],
                          ...(parsedAndReconciled.summary.possibleDuplicateCount > 0
                            ? [
                                [
                                  'possible_duplicate',
                                  `Olası Mükerrer (${parsedAndReconciled.summary.possibleDuplicateCount})`,
                                ] as const,
                              ]
                            : []),
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setStatusFilter(key)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                            statusFilter === key
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                      <span className="mx-1 text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => toggleSelectNew(true)}
                        className="text-xs font-medium text-emerald-700 hover:underline px-1"
                      >
                        Tüm Yenileri Seç
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSelectNew(false)}
                        className="text-xs font-medium text-slate-500 hover:underline px-1"
                      >
                        Temizle
                      </button>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Açıklama, cari, referans ara..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* Reconciliation Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <th className="py-3 pl-5 pr-2 w-10">Seç</th>
                          <th className="py-3 px-3 whitespace-nowrap">Tarih</th>
                          <th className="py-3 px-3 whitespace-nowrap">Mutabakat Durumu</th>
                          <th className="py-3 px-3">Açıklama / Kanal</th>
                          <th className="py-3 px-3">Kasa Kategorisi</th>
                          <th className="py-3 px-3">Cari Eşleştirme</th>
                          <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Tutar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {visibleRows.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-slate-500">
                              Seçili filtreye uygun hareket bulunamadı.
                            </td>
                          </tr>
                        ) : (
                          visibleRows.map((row) => {
                            const edit = rowEdits[row.fingerprint] || {
                              selected: false,
                              category: row.suggestedCategory,
                              customerId: row.matchedCustomerId || '',
                            };
                            const isLocked = row.status === 'matched_kasa';
                            const categories =
                              row.direction === 'Gelir' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                            const isCariEligible = CARI_CATEGORIES.includes(edit.category);

                            return (
                              <tr
                                key={row.fingerprint}
                                className={`transition-colors ${
                                  isLocked
                                    ? 'bg-emerald-50/20 opacity-75'
                                    : row.status === 'possible_duplicate'
                                    ? 'bg-amber-50/40'
                                    : edit.selected
                                    ? 'bg-blue-50/20 hover:bg-blue-50/35'
                                    : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="py-3 pl-5 pr-2 align-top">
                                  {isLocked ? (
                                    <span
                                      title="Bu hareket sistemde zaten mevcut (mutabık)"
                                      className="inline-flex items-center justify-center w-5 h-5 rounded bg-emerald-100 text-emerald-700"
                                    >
                                      <Check size={12} />
                                    </span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      checked={edit.selected}
                                      onChange={(e) =>
                                        setRowEdits((prev) => ({
                                          ...prev,
                                          [row.fingerprint]: { ...edit, selected: e.target.checked },
                                        }))
                                      }
                                      className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                  )}
                                </td>
                                <td className="py-3 px-3 align-top whitespace-nowrap font-mono text-slate-700">
                                  <div>{new Date(row.date).toLocaleDateString('tr-TR')}</div>
                                  <div className="text-[10px] text-slate-400">{row.channel}</div>
                                </td>
                                <td className="py-3 px-3 align-top whitespace-nowrap">
                                  <div>{renderStatusLabel(row.status)}</div>
                                  {row.matchedCashReason && (
                                    <div className="text-[10px] text-slate-500 mt-0.5 max-w-[180px] truncate" title={row.matchedCashReason}>
                                      {row.matchedCashReason}
                                    </div>
                                  )}
                                  {row.matchedDocHint && (
                                    <div className="text-[10px] text-blue-700 font-medium mt-0.5">
                                      {row.matchedDocHint}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3 align-top max-w-md">
                                  <div className="text-slate-900 font-medium leading-snug break-words">
                                    {row.description}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                    {row.reference && (
                                      <span className="font-mono">Ref: {row.reference}</span>
                                    )}
                                    {row.counterpartyTaxId && (
                                      <span className="font-mono">VKN: {row.counterpartyTaxId}</span>
                                    )}
                                    {row.runningBalance !== null && (
                                      <span className="tabular-nums">
                                        Bakiye: {formatMoney(row.runningBalance, row.currency)}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 align-top">
                                  <select
                                    disabled={isLocked}
                                    value={edit.category}
                                    onChange={(e) =>
                                      setRowEdits((prev) => ({
                                        ...prev,
                                        [row.fingerprint]: {
                                          ...edit,
                                          category: e.target.value as CashTransaction['category'],
                                        },
                                      }))
                                    }
                                    className="px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 disabled:bg-slate-100"
                                  >
                                    {categories.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {cat}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3 align-top">
                                  {isCariEligible ? (
                                    <div>
                                      <select
                                        disabled={isLocked}
                                        value={edit.customerId}
                                        onChange={(e) =>
                                          setRowEdits((prev) => ({
                                            ...prev,
                                            [row.fingerprint]: {
                                              ...edit,
                                              customerId: e.target.value,
                                              matchReason: e.target.value ? 'Manuel' : undefined,
                                            },
                                          }))
                                        }
                                        className="w-44 px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 disabled:bg-slate-100"
                                      >
                                        <option value="">Cari Seçilmedi</option>
                                        {(customers || []).map((c) => (
                                          <option key={c.id} value={c.id}>
                                            {c.companyName || c.name}
                                          </option>
                                        ))}
                                      </select>
                                      {edit.customerId && (edit.matchReason || row.matchedCustomerReason) && (
                                        <div className="text-[10px] text-emerald-700 mt-0.5">
                                          Eşleşti ({edit.matchReason || row.matchedCustomerReason})
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="py-3 pl-3 pr-5 align-top text-right whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold tabular-nums text-sm ${
                                      row.direction === 'Gelir'
                                        ? 'text-emerald-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    {row.direction === 'Gelir' ? (
                                      <ArrowDownLeft size={14} />
                                    ) : (
                                      <ArrowUpRight size={14} />
                                    )}
                                    {row.direction === 'Gelir' ? '+' : '-'}
                                    {formatMoney(row.amount, row.currency)}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Sticky Action Bar */}
                  <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
                      <span>
                        Seçili: <strong className="text-slate-900">{selectedTotals.count} hareket</strong>
                      </span>
                      <span>
                        Giriş:{' '}
                        <strong className="text-emerald-700">
                          +{formatMoney(selectedTotals.inflow, parsedAndReconciled.summary.currency)}
                        </strong>
                      </span>
                      <span>
                        Çıkış:{' '}
                        <strong className="text-red-700">
                          -{formatMoney(selectedTotals.outflow, parsedAndReconciled.summary.currency)}
                        </strong>
                      </span>
                      <span>
                        Net:{' '}
                        <strong className="text-slate-900">
                          {selectedTotals.net >= 0 ? '+' : ''}
                          {formatMoney(selectedTotals.net, parsedAndReconciled.summary.currency)}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleExportReport}
                        className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                      >
                        <Download size={15} />
                        Mutabakat Raporu (Excel)
                      </button>
                      <button
                        type="button"
                        disabled={committing || selectedTotals.count === 0}
                        onClick={handleCommitReconciliation}
                        className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
                      >
                        {committing ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={16} />
                        )}
                        Seçili {selectedTotals.count} Hareketi Aktar & Mutabakatı Tamamla
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* History Tab */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Excel Ekstre & Mutabakat Geçmişi
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                İçe aktarılan her Excel satırının parmak izi firma veritabanında saklanır; farklı cihazlardan da görünür ve mükerrer kayıt oluşmaz.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingHistory}
              onClick={() => void refreshServerReconciliationData()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loadingHistory ? 'animate-spin' : ''} />
              Yenile
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-3 pl-5 pr-3">Tarih</th>
                  <th className="py-3 px-3">Dosya / Banka</th>
                  <th className="py-3 px-3">IBAN</th>
                  <th className="py-3 px-3 text-right">Aktarılan / Mutabık</th>
                  <th className="py-3 px-3 text-right">Giriş (+)</th>
                  <th className="py-3 px-3 text-right">Çıkış (-)</th>
                  <th className="py-3 pl-3 pr-5 text-right">Kapanış / Fark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Henüz tamamlanmış Excel ekstre aktarımı bulunmuyor.
                    </td>
                  </tr>
                ) : (
                  history.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 pl-5 pr-3 whitespace-nowrap text-slate-600 tabular-nums">
                        {new Date(item.createdAt).toLocaleString('tr-TR')}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{item.fileName}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.bankName}
                          {item.matchedCariCount > 0 ? ` · ${item.matchedCariCount} cari eşleşti` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {item.iban ? formatIbanDisplay(item.iban) : '—'}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="font-semibold text-emerald-700">{item.importedCount}</span>
                        <span className="text-slate-400"> yeni · </span>
                        <span className="text-slate-600">{item.matchedKasaCount} mutabık</span>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                        +{formatMoney(item.totalInflow)}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-red-700 tabular-nums">
                        -{formatMoney(item.totalOutflow)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {item.closingBalance !== null ? formatMoney(item.closingBalance) : '—'}
                        </div>
                        {item.balanceVariance !== null && (
                          <div
                            className={`text-[10px] ${
                              Math.abs(item.balanceVariance) <= 0.01
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {Math.abs(item.balanceVariance) <= 0.01
                              ? 'Tam Mutabık'
                              : `Fark: ${formatMoney(item.balanceVariance)}`}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
