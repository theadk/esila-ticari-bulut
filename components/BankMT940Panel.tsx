import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardPaste,
  CloudDownload,
  FileCode2,
  History,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import type { BankAccount, CashTransaction, CustomerTransaction } from '../types';
import {
  enparaMt940Api,
  findBestMatchingCustomer,
  formatIbanDisplay,
  normalizeIbanClient,
  readBankStatementFile,
  vakifKatilimMt940Api,
  ziraatMt940Api,
  type Mt940BankKey,
  type ParseMt940Result,
  type ZiraatMt940ClientConfig,
  type ZiraatMt940ImportRecord,
} from '../lib/ziraatMt940';

interface BankMT940PanelProps {
  bank: Mt940BankKey;
  onNavigateToKasa?: (accountId?: string) => void;
}

interface BankProfile {
  key: Mt940BankKey;
  title: string;
  shortName: string;
  officialBankName: string;
  swiftMeta: string;
  detectedLabel: string;
  description: string;
  accentBg: string;
  accentHoverBg: string;
  accentText: string;
  accentSoftBg: string;
  accentSoftHoverBg: string;
  accentDragBorder: string;
  accentDragBg: string;
  ibanBankCodes: string[];
  bankNameRegex: RegExp;
  defaultEndpoint: string;
  ibanPlaceholder: string;
  samplePlaceholder: string;
  sampleFileName: string;
  wsFilePrefix: string;
  cashIdPrefix: string;
  cariIdPrefix: string;
  bankAccountIdPrefix: string;
  descPrefix: string;
  fetchButtonLabel: string;
  createAccountButtonLabel: string;
  customerNoLabel: string;
  endpointLabel: string;
  allowedDomainsNote: string;
  setupNoteTitle: string;
  setupNoteManual: string;
  setupNoteWebService: string;
  supportsExcelCsv?: boolean;
  fileAccept?: string;
  fileFormatsHint?: string;
  api: typeof ziraatMt940Api;
}

const BANK_PROFILES: Record<Mt940BankKey, BankProfile> = {
  ziraat: {
    key: 'ziraat',
    title: 'Ziraat Bankası MT940 Entegrasyonu',
    shortName: 'Ziraat',
    officialBankName: 'T.C. Ziraat Bankası',
    swiftMeta: 'SWIFT MT940 · Banka Kodu 0010 · TCZBTR2A',
    detectedLabel: 'Ziraat Bankası (0010)',
    description:
      'Ziraat Kurumsal MT940 ekstre dosyalarını (.sta, .mt940, .txt) veya web servis hareketlerini mükerrer koruma ile Kasa, Banka ve Cari hesaplara aktarın.',
    accentBg: 'bg-[#C8102E]',
    accentHoverBg: 'hover:bg-[#a60d26]',
    accentText: 'text-[#C8102E]',
    accentSoftBg: 'bg-red-50',
    accentSoftHoverBg: 'hover:bg-red-100',
    accentDragBorder: 'border-[#C8102E]',
    accentDragBg: 'bg-red-50/50',
    ibanBankCodes: ['00010', '00209'],
    bankNameRegex: /ziraat/i,
    defaultEndpoint: 'https://kurumsal.ziraatbank.com.tr/HesapHareketleriServis/MT940Service.asmx',
    ibanPlaceholder: 'TR00 0001 0000 0000 0000 0050 01',
    samplePlaceholder: ':20:TCZB...\n:25:TR4200010...\n:28C:00001/001\n:60F:C260501TRY...\n:61:...\n:86:...',
    sampleFileName: 'ornek-ziraat-ekstre.mt940',
    wsFilePrefix: 'ziraat-ws',
    cashIdPrefix: 'CSH-ZRT',
    cariIdPrefix: 'TR-ZRT',
    bankAccountIdPrefix: 'BNK-ZRT',
    descPrefix: 'Ziraat MT940',
    fetchButtonLabel: "Ziraat'ten Çek",
    createAccountButtonLabel: 'Bu IBAN ile Ziraat Hesabı Oluştur',
    customerNoLabel: 'Ziraat Müşteri Numarası',
    endpointLabel: 'Ziraat Bankası MT940 Servis Adresi (HTTPS)',
    allowedDomainsNote:
      'Yalnızca resmi Ziraat Bankası HTTPS servis adreslerine (*.ziraatbank.com.tr, *.ziraatkatilim.com.tr) izin verilir.',
    setupNoteTitle: 'Ziraat Bankası Kurumsal Entegrasyon Notu',
    setupNoteManual:
      'Ziraat Bankası Kurumsal İnternet Şubesi üzerinden Hesap Hareketleri → Dosya İndir → MT940 (.sta/.txt) adımıyla indirdiğiniz dosyaları web servis yetkisi gerekmeden doğrudan Ekstre Aktarımı sekmesinden yükleyebilirsiniz.',
    setupNoteWebService:
      'Otomatik web servis çekimi için Ziraat şubenizden Kurumsal Hesap Hareketleri Web Servisi sözleşmesi ile sunucu IP tanımlaması yaptırmanız gerekir.',
    api: ziraatMt940Api,
  },
  vakifkatilim: {
    key: 'vakifkatilim',
    title: 'Vakıf Katılım MT940 Entegrasyonu',
    shortName: 'Vakıf Katılım',
    officialBankName: 'Vakıf Katılım Bankası',
    swiftMeta: 'SWIFT MT940 · Banka Kodu 0210 · VAKFTRIS',
    detectedLabel: 'Vakıf Katılım (0210)',
    description:
      'Vakıf Katılım Kurumsal MT940 ekstrelerini (.sta, .mt940, .txt) veya web servis hareketlerini (FAST, EFT, POS, Kâr Payı, Finansman) Kasa, Banka ve Cari hesaplara aktarın.',
    accentBg: 'bg-[#007D8A]',
    accentHoverBg: 'hover:bg-[#00636e]',
    accentText: 'text-[#007D8A]',
    accentSoftBg: 'bg-teal-50',
    accentSoftHoverBg: 'hover:bg-teal-100',
    accentDragBorder: 'border-[#007D8A]',
    accentDragBg: 'bg-teal-50/50',
    ibanBankCodes: ['00210'],
    bankNameRegex: /vak[ıi]f\s*kat[ıi]l[ıi]m/i,
    defaultEndpoint: 'https://kurumsal.vakifkatilim.com.tr/HesapHareketleriServis/MT940Service.asmx',
    ibanPlaceholder: 'TR00 0021 0000 0000 0000 0000 01',
    samplePlaceholder: ':20:VAKFTRIS...\n:25:TR5600210...\n:28C:00001/001\n:60F:C260501TRY...\n:61:...\n:86:...',
    sampleFileName: 'ornek-vakifkatilim-ekstre.mt940',
    wsFilePrefix: 'vakifkatilim-ws',
    cashIdPrefix: 'CSH-VK',
    cariIdPrefix: 'TR-VK',
    bankAccountIdPrefix: 'BNK-VK',
    descPrefix: 'Vakıf Katılım MT940',
    fetchButtonLabel: "Vakıf Katılım'dan Çek",
    createAccountButtonLabel: 'Bu IBAN ile Vakıf Katılım Hesabı Oluştur',
    customerNoLabel: 'Vakıf Katılım Müşteri Numarası',
    endpointLabel: 'Vakıf Katılım MT940 Servis Adresi (HTTPS)',
    allowedDomainsNote:
      'Yalnızca resmi Vakıf Katılım HTTPS servis adreslerine (*.vakifkatilim.com.tr) izin verilir.',
    setupNoteTitle: 'Vakıf Katılım Kurumsal / BOA Entegrasyon Notu',
    setupNoteManual:
      'Vakıf Katılım Kurumsal İnternet Şubesi üzerinden Hesaplarım → Hesap Hareketleri → Dışa Aktar → MT940 (.sta/.txt) adımıyla indirdiğiniz dosyaları web servis yetkisi gerekmeden doğrudan Ekstre Aktarımı sekmesinden yükleyebilirsiniz.',
    setupNoteWebService:
      'Otomatik web servis çekimi için Vakıf Katılım şubenizden Kurumsal Hesap Hareketleri / MT940 servis protokolü ve sunucu IP yetkilendirmesi talep etmeniz gerekir.',
    api: vakifKatilimMt940Api,
  },
  enpara: {
    key: 'enpara',
    title: 'Enpara.com Banka Entegrasyonu',
    shortName: 'Enpara',
    officialBankName: 'Enpara Bank A.Ş.',
    swiftMeta: 'MT940 · Excel / CSV · Banka Kodu 0157 / 0111 · ENPRTRIS',
    detectedLabel: 'Enpara Bank A.Ş. (0157)',
    description:
      'Enpara.com ve Enpara.com Şirketim MT940, Excel (.xlsx/.xls), CSV ekstrelerini veya kurumsal API hareketlerini (FAST, EFT, POS, Encard, Birikim) Kasa, Banka ve Cari hesaplara aktarın.',
    accentBg: 'bg-[#8E24AA]',
    accentHoverBg: 'hover:bg-[#7B1FA2]',
    accentText: 'text-[#8E24AA]',
    accentSoftBg: 'bg-purple-50',
    accentSoftHoverBg: 'hover:bg-purple-100',
    accentDragBorder: 'border-[#8E24AA]',
    accentDragBg: 'bg-purple-50/50',
    ibanBankCodes: ['00157', '00111'],
    bankNameRegex: /enpara/i,
    defaultEndpoint: 'https://sirketim.enpara.com/api/v1/hesap-hareketleri/mt940',
    ibanPlaceholder: 'TR64 0015 7000 0000 0000 0000 01',
    samplePlaceholder:
      'Tarih;İşlem Türü;Açıklama;Referans No;İşlem Tutarı;Bakiye\nveya SWIFT MT940 (:20:ENPRTRIS...)',
    sampleFileName: 'ornek-enpara-ekstre.mt940',
    wsFilePrefix: 'enpara-ws',
    cashIdPrefix: 'CSH-ENP',
    cariIdPrefix: 'TR-ENP',
    bankAccountIdPrefix: 'BNK-ENP',
    descPrefix: 'Enpara',
    fetchButtonLabel: "Enpara'dan Çek",
    createAccountButtonLabel: 'Bu IBAN ile Enpara Hesabı Oluştur',
    customerNoLabel: 'Enpara Müşteri No / VKN',
    endpointLabel: 'Enpara.com Şirketim / Açık Bankacılık Servis Adresi (HTTPS)',
    allowedDomainsNote:
      'Yalnızca resmi Enpara / QNB HTTPS servis adreslerine (*.enpara.com, *.enparabank.com, *.qnb.com.tr, *.qnbfinansbank.com) izin verilir.',
    setupNoteTitle: 'Enpara.com & Enpara.com Şirketim Entegrasyon Notu',
    setupNoteManual:
      'Enpara.com veya Enpara.com Şirketim İnternet Şubesi üzerinden Hesaplarım → Hesap Hareketleri → Excel / CSV / MT940 indir adımıyla aldığınız dosyaları web servis yetkisi gerekmeden doğrudan Ekstre Aktarımı sekmesinden yükleyebilirsiniz.',
    setupNoteWebService:
      'Otomatik web servis çekimi için Enpara.com Şirketim Kurumsal API / Açık Bankacılık (REST JSON veya SOAP MT940) erişim bilgilerinizi yukarıdaki alanlara girmeniz yeterlidir.',
    supportsExcelCsv: true,
    fileAccept: '.xlsx,.xls,.csv,.sta,.mt940,.940,.txt,.swift',
    fileFormatsHint: '.xlsx, .xls, .csv, .sta, .mt940, .txt (Maks. 5 MB)',
    api: enparaMt940Api,
  },
};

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

export const BankMT940Panel: React.FC<BankMT940PanelProps> = ({ bank, onNavigateToKasa }) => {
  const profile = BANK_PROFILES[bank];
  const api = profile.api;

  const {
    bankAccounts,
    setBankAccounts,
    setCashTransactions,
    customers,
    setCustomers,
    setTransactions,
  } = useAppStore();

  const [subTab, setSubTab] = useState<'import' | 'settings' | 'history'>('import');

  // Config & History state
  const [config, setConfig] = useState<ZiraatMt940ClientConfig | null>(null);
  const [configForm, setConfigForm] = useState({
    enabled: false,
    customerNo: '',
    institutionCode: '',
    username: '',
    password: '',
    defaultIban: '',
    defaultBankAccountId: '',
    endpointUrl: profile.defaultEndpoint,
    autoSyncBalance: true,
    autoMatchCustomers: true,
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [history, setHistory] = useState<ZiraatMt940ImportRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Import workspace state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [sourceType, setSourceType] = useState<'file' | 'paste' | 'webservice' | 'sample'>('file');
  const [sourceFileName, setSourceFileName] = useState('');

  // Web service date range
  const todayStr = new Date().toISOString().slice(0, 10);
  const weekAgoStr = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const [wsStartDate, setWsStartDate] = useState(weekAgoStr);
  const [wsEndDate, setWsEndDate] = useState(todayStr);
  const [wsIban, setWsIban] = useState('');
  const [syncingWs, setSyncingWs] = useState(false);

  // Parsed result & interactive edits
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [parsedResult, setParsedResult] = useState<ParseMt940Result | null>(null);
  const [rowEdits, setRowEdits] = useState<Record<string, RowEditState>>({});
  const [targetAccountId, setTargetAccountId] = useState<string>('KASA');
  const [syncClosingBalance, setSyncClosingBalance] = useState(true);
  const [syncCustomerLedger, setSyncCustomerLedger] = useState(true);

  // Table filters
  const [rowFilter, setRowFilter] = useState<'all' | 'new' | 'inflow' | 'outflow'>('all');
  const [rowSearch, setRowSearch] = useState('');

  // Status banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const loadConfig = async () => {
    try {
      const res = await api.getConfig();
      if (res.success && res.config) {
        setConfig(res.config);
        setConfigForm({
          enabled: res.config.enabled,
          customerNo: res.config.customerNo || '',
          institutionCode: res.config.institutionCode || '',
          username: res.config.username || '',
          password: '',
          defaultIban: res.config.defaultIban || '',
          defaultBankAccountId: res.config.defaultBankAccountId || '',
          endpointUrl: res.config.endpointUrl || profile.defaultEndpoint,
          autoSyncBalance: res.config.autoSyncBalance,
          autoMatchCustomers: res.config.autoMatchCustomers,
        });
        setSyncClosingBalance(res.config.autoSyncBalance);
        if (res.config.defaultIban) setWsIban(res.config.defaultIban);
        if (res.config.defaultBankAccountId) {
          setTargetAccountId(res.config.defaultBankAccountId);
        }
      }
    } catch {
      // silent
    }
  };

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getHistory(40);
      if (res.success) {
        setHistory(res.imports || []);
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    setParsedResult(null);
    setRowEdits({});
    setFeedback(null);
    setPasteText('');
    setSourceFileName('');
    setTargetAccountId('KASA');
    setWsIban('');
    loadConfig();
    loadHistory();
  }, [bank]);

  // Auto-pick existing matching bank account if available
  useEffect(() => {
    if (targetAccountId === 'KASA' && bankAccounts.length > 0) {
      const matchingAcc = bankAccounts.find(
        (b) =>
          profile.bankNameRegex.test(b.bankName) ||
          profile.ibanBankCodes.includes(normalizeIbanClient(b.iban).slice(4, 9))
      );
      if (matchingAcc) {
        setTargetAccountId(matchingAcc.id);
      }
    }
  }, [bankAccounts, bank]);

  const ensureBankAccountInStore = (opts: {
    rawIban?: string;
    branchCode?: string;
    currency?: string;
    initialBalance?: number;
    allowWithoutIban?: boolean;
  }): { account: BankAccount | null; action: 'existing' | 'created' | 'updated' | 'none' } => {
    const cleanIban = normalizeIbanClient(opts.rawIban || '');
    const list = bankAccounts || [];

    if (cleanIban) {
      const existingByIban = list.find((b) => normalizeIbanClient(b.iban) === cleanIban);
      if (existingByIban) {
        return { account: existingByIban, action: 'existing' };
      }

      const existingEmptyIban = list.find(
        (b) => profile.bankNameRegex.test(b.bankName || '') && !normalizeIbanClient(b.iban)
      );
      if (existingEmptyIban) {
        const updatedAcc: BankAccount = {
          ...existingEmptyIban,
          iban: formatIbanDisplay(cleanIban),
        };
        setBankAccounts((prev) =>
          (prev || []).map((b) => (b.id === existingEmptyIban.id ? updatedAcc : b))
        );
        return { account: updatedAcc, action: 'updated' };
      }

      const branchLabel = opts.branchCode ? `Şube ${opts.branchCode}` : 'Ana Hesap';
      const newAcc: BankAccount = {
        id: `${profile.bankAccountIdPrefix}-${Date.now()}`,
        bankName: profile.officialBankName,
        accountName: `${branchLabel} (${opts.currency || 'TRY'})`,
        iban: formatIbanDisplay(cleanIban),
        balance: Number.isFinite(opts.initialBalance) ? Number(opts.initialBalance) : 0,
      };
      setBankAccounts((prev) => {
        const current = prev || [];
        if (current.some((b) => normalizeIbanClient(b.iban) === cleanIban)) {
          return current;
        }
        return [...current, newAcc];
      });
      return { account: newAcc, action: 'created' };
    }

    if (opts.allowWithoutIban) {
      const existingForBank = list.find(
        (b) =>
          profile.bankNameRegex.test(b.bankName || '') ||
          profile.ibanBankCodes.includes(normalizeIbanClient(b.iban).slice(4, 9))
      );
      if (existingForBank) {
        return { account: existingForBank, action: 'existing' };
      }

      const newAcc: BankAccount = {
        id: `${profile.bankAccountIdPrefix}-${Date.now()}`,
        bankName: profile.officialBankName,
        accountName: `Kurumsal Hesap (${opts.currency || 'TRY'})`,
        iban: '',
        balance: Number.isFinite(opts.initialBalance) ? Number(opts.initialBalance) : 0,
      };
      setBankAccounts((prev) => [...(prev || []), newAcc]);
      return { account: newAcc, action: 'created' };
    }

    return { account: null, action: 'none' };
  };

  const hydrateParsedState = (
    parsed: ParseMt940Result,
    src: 'file' | 'paste' | 'webservice' | 'sample',
    fileName: string
  ): { account: BankAccount | null; action: 'existing' | 'created' | 'updated' | 'none' } => {
    setParsedResult(parsed);
    setSourceType(src);
    setSourceFileName(fileName);

    let ensuredResult: { account: BankAccount | null; action: 'existing' | 'created' | 'updated' | 'none' } = {
      account: null,
      action: 'none',
    };

    const stmtIban = normalizeIbanClient(parsed.summary.primaryIban || config?.defaultIban || wsIban);
    if (stmtIban) {
      ensuredResult = ensureBankAccountInStore({
        rawIban: stmtIban,
        branchCode: parsed.statements[0]?.branchCode,
        currency: parsed.summary.currency || 'TRY',
        initialBalance: parsed.summary.openingBalance ?? 0,
      });
      if (ensuredResult.account) {
        setTargetAccountId(ensuredResult.account.id);
      }
    } else if (config?.defaultBankAccountId && bankAccounts.some((b) => b.id === config.defaultBankAccountId)) {
      setTargetAccountId(config.defaultBankAccountId);
    }

    const autoMatchEnabled = config ? config.autoMatchCustomers : true;
    const nextEdits: Record<string, RowEditState> = {};
    for (const tx of parsed.transactions) {
      const matched = autoMatchEnabled ? findBestMatchingCustomer(tx, customers) : null;
      nextEdits[tx.fingerprint] = {
        selected: !tx.alreadyImported,
        category: tx.suggestedCategory,
        customerId: matched?.customerId || '',
        matchReason: matched?.matchReason,
      };
    }
    setRowEdits(nextEdits);
    return ensuredResult;
  };

  const runParseContent = async (
    content: string,
    src: 'file' | 'paste' | 'sample',
    fileName: string
  ) => {
    setFeedback(null);
    setParsing(true);
    try {
      const res = await api.parse(content);
      if (!res.success || !res.parsed) {
        setFeedback({ type: 'error', message: res.error || 'MT940 dosyası ayrıştırılamadı.' });
        return;
      }
      const ensured = hydrateParsedState(res.parsed, src, fileName);
      const bankNote =
        ensured.account && (ensured.action === 'created' || ensured.action === 'updated')
          ? ` ${profile.officialBankName} (${ensured.account.iban}) Banka Hesaplarına otomatik eklendi.`
          : '';
      if (res.parsed.transactions.length === 0) {
        setFeedback({
          type: 'info',
          message: `MT940 dosyası okundu ancak içinde aktarılacak :61: hareket satırı bulunamadı.${bankNote}`,
        });
      } else {
        setFeedback({
          type: 'success',
          message: `${res.parsed.summary.transactionCount} hareket ayrıştırıldı (${res.parsed.summary.newCount} yeni, ${res.parsed.summary.duplicateCount} daha önce aktarılmış).${bankNote}`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: String(err?.message || 'Ayrıştırma sırasında hata oluştu.') });
    } finally {
      setParsing(false);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'error', message: 'Dosya boyutu 5 MB sınırını aşıyor.' });
      return;
    }
    try {
      const text = await readBankStatementFile(file);
      await runParseContent(text, 'file', file.name);
    } catch {
      setFeedback({
        type: 'error',
        message: profile.supportsExcelCsv
          ? 'Dosya okunamadı. Lütfen geçerli bir Enpara Excel (.xlsx, .xls), CSV (.csv) veya MT940 (.sta, .mt940, .txt) dosyası seçin.'
          : 'Dosya okunamadı. Lütfen geçerli bir MT940 (.sta, .mt940, .txt) dosyası seçin.',
      });
    }
  };

  const handleLoadSample = async (format: 'mt940' | 'csv' = 'mt940') => {
    setFeedback(null);
    setParsing(true);
    try {
      const existingAcc = bankAccounts.find(
        (b) =>
          profile.bankNameRegex.test(b.bankName) ||
          profile.ibanBankCodes.includes(normalizeIbanClient(b.iban).slice(4, 9))
      );
      const sampleRes = await api.getSample(existingAcc?.iban, format);
      if (!sampleRes.success || !sampleRes.content) {
        setFeedback({ type: 'error', message: sampleRes.error || 'Örnek ekstre yüklenemedi.' });
        return;
      }
      setPasteText(sampleRes.content);
      const sampleName =
        format === 'csv'
          ? profile.sampleFileName.replace(/\.mt940$/i, '.csv')
          : profile.sampleFileName;
      await runParseContent(sampleRes.content, 'sample', sampleName);
    } finally {
      setParsing(false);
    }
  };

  const handleWebServiceSync = async () => {
    setFeedback(null);
    setSyncingWs(true);
    try {
      const res = await api.syncWebService({
        startDate: wsStartDate,
        endDate: wsEndDate,
        iban: wsIban || undefined,
      });
      if (!res.success || !res.parsed) {
        setFeedback({
          type: 'error',
          message: res.error || `${profile.shortName} web servisinden veri alınamadı.`,
        });
        if (res.needsConfig) {
          setSubTab('settings');
        }
        return;
      }
      const ensured = hydrateParsedState(
        res.parsed,
        'webservice',
        `${profile.wsFilePrefix}-${wsStartDate}_${wsEndDate}.mt940`
      );
      const bankNote =
        ensured.account && (ensured.action === 'created' || ensured.action === 'updated')
          ? ` ${profile.officialBankName} (${ensured.account.iban}) Banka Hesaplarına otomatik eklendi.`
          : '';
      setFeedback({
        type: 'success',
        message: `${profile.shortName} Web Servisinden ${res.parsed.summary.transactionCount} hareket çekildi (${res.parsed.summary.newCount} yeni).${bankNote}`,
      });
      loadConfig();
    } catch (err: any) {
      setFeedback({ type: 'error', message: String(err?.message || 'Web servis bağlantısında hata oluştu.') });
    } finally {
      setSyncingWs(false);
    }
  };

  const handleCreateBankAccount = () => {
    if (!parsedResult?.summary.primaryIban) return;
    const ensured = ensureBankAccountInStore({
      rawIban: parsedResult.summary.primaryIban,
      branchCode: parsedResult.statements[0]?.branchCode,
      currency: parsedResult.summary.currency || 'TRY',
      initialBalance: parsedResult.summary.openingBalance ?? 0,
    });
    if (!ensured.account) return;
    setTargetAccountId(ensured.account.id);
    setFeedback({
      type: 'success',
      message: `${profile.officialBankName} hesabı (${ensured.account.iban}) Banka Hesaplarına eklendi ve hedef hesap olarak seçildi.`,
    });
  };

  const visibleTransactions = useMemo(() => {
    if (!parsedResult) return [];
    const q = rowSearch.trim().toLocaleLowerCase('tr-TR');
    return parsedResult.transactions.filter((tx) => {
      if (rowFilter === 'new' && tx.alreadyImported) return false;
      if (rowFilter === 'inflow' && tx.direction !== 'Gelir') return false;
      if (rowFilter === 'outflow' && tx.direction !== 'Gider') return false;
      if (!q) return true;
      return (
        tx.narrative.toLocaleLowerCase('tr-TR').includes(q) ||
        tx.counterpartyName.toLocaleLowerCase('tr-TR').includes(q) ||
        tx.bankRef.toLocaleLowerCase('tr-TR').includes(q) ||
        tx.channel.toLocaleLowerCase('tr-TR').includes(q) ||
        String(tx.amount).includes(q)
      );
    });
  }, [parsedResult, rowFilter, rowSearch]);

  const selectedTransactions = useMemo(() => {
    if (!parsedResult) return [];
    return parsedResult.transactions.filter(
      (tx) => !tx.alreadyImported && rowEdits[tx.fingerprint]?.selected
    );
  }, [parsedResult, rowEdits]);

  const selectedTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of selectedTransactions) {
      if (tx.direction === 'Gelir') inflow += tx.amount;
      else outflow += tx.amount;
    }
    return {
      count: selectedTransactions.length,
      inflow: Math.round(inflow * 100) / 100,
      outflow: Math.round(outflow * 100) / 100,
      net: Math.round((inflow - outflow) * 100) / 100,
    };
  }, [selectedTransactions]);

  const matchedBankAccountForIban = useMemo(() => {
    if (!parsedResult?.summary.primaryIban) return null;
    const norm = normalizeIbanClient(parsedResult.summary.primaryIban);
    return bankAccounts.find((b) => normalizeIbanClient(b.iban) === norm) || null;
  }, [parsedResult, bankAccounts]);

  const isTargetBankDetected = Boolean(
    bank === 'ziraat'
      ? parsedResult?.summary.isZiraatDetected
      : bank === 'vakifkatilim'
      ? parsedResult?.summary.isVakifKatilimDetected
      : parsedResult?.summary.isEnparaDetected
  );

  const toggleSelectAllNew = (checked: boolean) => {
    if (!parsedResult) return;
    setRowEdits((prev) => {
      const next = { ...prev };
      for (const tx of parsedResult.transactions) {
        if (tx.alreadyImported) continue;
        next[tx.fingerprint] = {
          ...(next[tx.fingerprint] || {
            selected: checked,
            category: tx.suggestedCategory,
            customerId: '',
          }),
          selected: checked,
        };
      }
      return next;
    });
  };

  const handleCommitToKasa = async () => {
    if (!parsedResult || selectedTransactions.length === 0) return;

    setCommitting(true);
    setFeedback(null);

    try {
      const baseTs = Date.now();
      const plannedItems = selectedTransactions.map((tx, idx) => {
        const edit = rowEdits[tx.fingerprint] || {
          selected: true,
          category: tx.suggestedCategory,
          customerId: '',
        };
        const cashTxId = `${profile.cashIdPrefix}-${baseTs}-${idx}`;
        const refTag = tx.bankRef || tx.customerRef;
        const prefix = `[${profile.descPrefix} · ${tx.channel}]`;
        const desc = `${prefix} ${tx.narrative}${refTag && refTag !== 'NONREF' ? ` (Ref: ${refTag})` : ''}`.slice(0, 480);

        return {
          tx,
          edit,
          cashTxId,
          desc,
        };
      });

      const commitRes = await api.commit({
        source: sourceType,
        fileName: sourceFileName || profile.sampleFileName,
        accountIban: parsedResult.summary.primaryIban,
        bankAccountId: targetAccountId || 'KASA',
        statementNo: parsedResult.statements[0]?.statementNo || '',
        openingBalance: parsedResult.summary.openingBalance,
        closingBalance: parsedResult.summary.closingBalance,
        totalRows: parsedResult.summary.transactionCount,
        skippedCount: parsedResult.summary.transactionCount - plannedItems.length,
        transactions: plannedItems.map((item) => ({
          fingerprint: item.tx.fingerprint,
          accountIban: item.tx.accountIban || parsedResult.summary.primaryIban,
          bankAccountId: targetAccountId || 'KASA',
          cashTransactionId: item.cashTxId,
          customerId: item.edit.customerId || undefined,
          valueDate: item.tx.valueDate,
          direction: item.tx.direction,
          amount: item.tx.amount,
          category: item.edit.category,
          channel: item.tx.channel,
          bankRef: item.tx.bankRef || item.tx.customerRef,
          narrative: item.tx.narrative,
        })),
      });

      if (!commitRes.success) {
        setFeedback({ type: 'error', message: commitRes.error || 'Aktarım kaydedilemedi.' });
        return;
      }

      const committedSet = new Set(commitRes.committedFingerprints || []);
      const committedItems = plannedItems.filter((item) => committedSet.has(item.tx.fingerprint));

      if (committedItems.length === 0) {
        setFeedback({
          type: 'info',
          message: 'Seçilen tüm hareketler daha önce aktarılmış olduğu için mükerrer kayıt oluşturulmadı.',
        });
        return;
      }

      // 1. Add CashTransaction rows to Kasa
      const newCashRows: CashTransaction[] = committedItems.map((item) => ({
        id: item.cashTxId,
        date: item.tx.valueDate,
        type: item.tx.direction,
        accountId: targetAccountId || 'KASA',
        category: item.edit.category,
        amount: item.tx.amount,
        description: item.desc,
        customerId: item.edit.customerId || undefined,
      }));
      setCashTransactions((prev) => [...newCashRows, ...(prev || [])]);

      // 2. Update linked BankAccount balance
      if (targetAccountId && targetAccountId !== 'KASA') {
        const netDelta = committedItems.reduce(
          (acc, item) => acc + (item.tx.direction === 'Gelir' ? item.tx.amount : -item.tx.amount),
          0
        );
        const shouldUseClosing =
          syncClosingBalance && parsedResult.summary.closingBalance !== null;

        setBankAccounts((prev) =>
          (prev || []).map((b) => {
            if (b.id !== targetAccountId) return b;
            const nextBalance = shouldUseClosing
              ? (parsedResult.summary.closingBalance as number)
              : Math.round((b.balance + netDelta) * 100) / 100;
            return { ...b, balance: nextBalance };
          })
        );
      }

      // 3. Update matched Customers & CustomerTransactions
      let linkedCustomerTxCount = 0;
      if (syncCustomerLedger) {
        const newCariTxs: CustomerTransaction[] = [];
        const customerBalanceDeltas = new Map<string, number>();

        for (let i = 0; i < committedItems.length; i++) {
          const item = committedItems[i];
          if (!item.edit.customerId || !CARI_CATEGORIES.includes(item.edit.category)) {
            continue;
          }
          const cariTxType: CustomerTransaction['type'] =
            item.tx.direction === 'Gelir' ? 'Tahsilat' : 'Ödeme';
          const cariAmount =
            item.tx.direction === 'Gelir' ? -item.tx.amount : item.tx.amount;

          newCariTxs.push({
            id: `${profile.cariIdPrefix}-${baseTs}-${i}`,
            customerId: item.edit.customerId,
            date: item.tx.valueDate,
            type: cariTxType,
            amount: cariAmount,
            description: item.desc,
            paymentMethod: 'Banka',
          });

          customerBalanceDeltas.set(
            item.edit.customerId,
            (customerBalanceDeltas.get(item.edit.customerId) || 0) + cariAmount
          );
          linkedCustomerTxCount++;
        }

        if (newCariTxs.length > 0) {
          setTransactions((prev) => [...newCariTxs, ...(prev || [])]);
          setCustomers((prev) =>
            (prev || []).map((c) => {
              const delta = customerBalanceDeltas.get(c.id);
              if (delta === undefined) return c;
              return { ...c, balance: Math.round((c.balance + delta) * 100) / 100 };
            })
          );
        }
      }

      // Mark committed rows as alreadyImported
      setParsedResult((prev) => {
        if (!prev) return prev;
        const updatedTxs = prev.transactions.map((tx) =>
          committedSet.has(tx.fingerprint) ? { ...tx, alreadyImported: true } : tx
        );
        const dupCount = updatedTxs.filter((t) => t.alreadyImported).length;
        return {
          ...prev,
          transactions: updatedTxs,
          summary: {
            ...prev.summary,
            duplicateCount: dupCount,
            newCount: updatedTxs.length - dupCount,
          },
        };
      });
      setRowEdits((prev) => {
        const next = { ...prev };
        for (const fp of committedSet) {
          const key = String(fp);
          if (next[key]) next[key] = { ...next[key], selected: false };
        }
        return next;
      });

      loadHistory();

      const targetName =
        targetAccountId === 'KASA'
          ? 'Nakit Kasa'
          : bankAccounts.find((b) => b.id === targetAccountId)?.accountName || profile.officialBankName;

      setFeedback({
        type: 'success',
        message: `${committedItems.length} hareket ${targetName} hesabına aktarıldı${
          linkedCustomerTxCount > 0 ? ` ve ${linkedCustomerTxCount} cari hesap hareketi işlendi` : ''
        }.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: String(err?.message || 'Kasa aktarımı sırasında hata oluştu.') });
    } finally {
      setCommitting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    try {
      const res = await api.saveConfig({
        enabled: configForm.enabled,
        customerNo: configForm.customerNo,
        institutionCode: configForm.institutionCode,
        username: configForm.username,
        password: configForm.password || undefined,
        defaultIban: configForm.defaultIban,
        defaultBankAccountId: configForm.defaultBankAccountId,
        endpointUrl: configForm.endpointUrl,
        autoSyncBalance: configForm.autoSyncBalance,
        autoMatchCustomers: configForm.autoMatchCustomers,
      });
      if (!res.success || !res.config) {
        setFeedback({ type: 'error', message: res.error || 'Ayarlar kaydedilemedi.' });
        return;
      }

      let finalConfig = res.config;
      const ensured = ensureBankAccountInStore({
        rawIban: res.config.defaultIban,
        currency: 'TRY',
        initialBalance: 0,
        allowWithoutIban: Boolean(res.config.enabled && !res.config.defaultBankAccountId),
      });

      if (ensured.account) {
        setTargetAccountId(ensured.account.id);
        if (!res.config.defaultBankAccountId) {
          const linkRes = await api.saveConfig({ defaultBankAccountId: ensured.account.id });
          if (linkRes.success && linkRes.config) {
            finalConfig = linkRes.config;
          }
          setConfigForm((prev) => ({
            ...prev,
            defaultBankAccountId: ensured.account!.id,
            password: '',
          }));
        } else {
          setConfigForm((prev) => ({ ...prev, password: '' }));
        }
      } else {
        setConfigForm((prev) => ({ ...prev, password: '' }));
      }

      setConfig(finalConfig);
      setSyncClosingBalance(finalConfig.autoSyncBalance);
      if (finalConfig.defaultIban) setWsIban(finalConfig.defaultIban);
      if (finalConfig.defaultBankAccountId) setTargetAccountId(finalConfig.defaultBankAccountId);

      const bankAccountAddedNote =
        ensured.account && ensured.action === 'created'
          ? ` ${profile.officialBankName}${ensured.account.iban ? ` (${ensured.account.iban})` : ''} Banka Hesaplarına otomatik eklendi.`
          : ensured.account && ensured.action === 'updated'
          ? ` ${profile.officialBankName} hesabının IBAN bilgisi (${ensured.account.iban}) Banka Hesaplarında güncellendi.`
          : '';

      setFeedback({
        type: 'success',
        message: `${profile.officialBankName} entegrasyon ayarları kaydedildi.${bankAccountAddedNote}`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', message: String(err?.message || 'Ayarlar kaydedilirken hata oluştu.') });
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Bank Header Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className={`w-11 h-11 rounded-lg ${profile.accentBg} text-white flex items-center justify-center shrink-0`}>
            <Landmark size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-lg font-semibold text-slate-900">
                {profile.title}
              </h3>
              <span className="text-xs font-medium text-slate-500">
                {profile.swiftMeta}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {profile.description}
            </p>
          </div>
        </div>

        {/* Segmented Sub-Navigation */}
        <div className="inline-flex bg-slate-100 p-1 rounded-lg self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`px-3.5 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'import'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload size={15} />
            Ekstre Aktarımı
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            className={`px-3.5 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              subTab === 'settings'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings size={15} />
            Web Servis Ayarları
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('history');
              loadHistory();
            }}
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

      {/* ================================================================= */}
      {/* SUB-TAB 1: EKSTRE AKTARIMI                                        */}
      {/* ================================================================= */}
      {subTab === 'import' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* File Dropzone & Paste */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {profile.supportsExcelCsv
                      ? '1. Enpara Excel / CSV veya MT940 Ekstresi Yükle'
                      : '1. MT940 Dosyası Yükle veya Yapıştır'}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {profile.supportsExcelCsv
                      ? 'Enpara.com / Şirketim İnternet Şubesinden indirilen .xlsx, .xls, .csv veya .sta, .mt940, .txt dosyaları'
                      : `${profile.shortName} Kurumsal İnternet Şubesinden indirilen .sta, .mt940, .940 veya .txt dosyaları (UTF-8 / Türkçe ANSI destekli)`}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox((v) => !v)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1.5"
                  >
                    <ClipboardPaste size={14} />
                    {showPasteBox ? 'Dosya Seç' : 'Metin Yapıştır'}
                  </button>
                  {profile.supportsExcelCsv && (
                    <button
                      type="button"
                      onClick={() => handleLoadSample('csv')}
                      disabled={parsing}
                      className={`px-2.5 py-1.5 text-xs font-medium ${profile.accentText} ${profile.accentSoftBg} ${profile.accentSoftHoverBg} rounded-md transition-colors inline-flex items-center gap-1.5`}
                      title="Enpara.com Şirketim Excel/CSV formatında örnek ekstre ile test et"
                    >
                      <FileCode2 size={14} />
                      Örnek CSV
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleLoadSample('mt940')}
                    disabled={parsing}
                    className={`px-2.5 py-1.5 text-xs font-medium ${profile.accentText} ${profile.accentSoftBg} ${profile.accentSoftHoverBg} rounded-md transition-colors inline-flex items-center gap-1.5`}
                    title={`Gerçek SWIFT MT940 formatında örnek ${profile.shortName} ekstresi ile test et`}
                  >
                    <FileCode2 size={14} />
                    Örnek MT940
                  </button>
                </div>
              </div>

              {!showPasteBox ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0] || null;
                    handleFileSelected(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-lg px-5 py-7 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? `${profile.accentDragBorder} ${profile.accentDragBg}`
                      : 'border-slate-300 hover:border-slate-400 bg-slate-50/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={profile.fileAccept || '.sta,.mt940,.940,.txt,.swift'}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      handleFileSelected(file);
                      e.target.value = '';
                    }}
                  />
                  {parsing ? (
                    <div className="flex flex-col items-center gap-2 text-slate-600">
                      <Loader2 size={24} className={`animate-spin ${profile.accentText}`} />
                      <span className="text-sm font-medium">Banka ekstresi ayrıştırılıyor...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1.5">
                      <Upload size={24} className="text-slate-400" />
                      <p className="text-sm font-medium text-slate-700">
                        {profile.supportsExcelCsv
                          ? 'Enpara Excel / CSV veya MT940 dosyasını buraya sürükleyin veya seçin'
                          : `${profile.shortName} MT940 dosyasını buraya sürükleyin veya seçin`}
                      </p>
                      <p className="text-xs text-slate-400">
                        Desteklenen uzantılar: {profile.fileFormatsHint || '.sta, .mt940, .940, .txt (Maks. 5 MB)'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <textarea
                    rows={5}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={profile.samplePlaceholder}
                    className="w-full font-mono text-xs p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={parsing || !pasteText.trim()}
                      onClick={() => runParseContent(pasteText, 'paste', 'yapistirilan-ekstre.mt940')}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors"
                    >
                      {parsing ? <Loader2 size={14} className="animate-spin" /> : <FileCode2 size={14} />}
                      MT940 Metnini Ayrıştır
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Direct Bank Web Service Pull */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h4 className="text-sm font-semibold text-slate-900">
                    2. {profile.shortName} Kurumsal Web Servisi
                  </h4>
                  <span
                    className={`text-xs font-medium ${
                      config?.customerNo && config?.username && config?.hasPassword
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {config?.customerNo && config?.username && config?.hasPassword
                      ? 'Yapılandırıldı'
                      : 'Ayar Gerekli'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Başlangıç</label>
                    <input
                      type="date"
                      value={wsStartDate}
                      onChange={(e) => setWsStartDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Bitiş</label>
                    <input
                      type="date"
                      value={wsEndDate}
                      onChange={(e) => setWsEndDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {profile.shortName} IBAN (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    value={wsIban}
                    onChange={(e) => setWsIban(e.target.value)}
                    placeholder={profile.ibanPlaceholder}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSubTab('settings')}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Servis Ayarları
                </button>
                <button
                  type="button"
                  onClick={handleWebServiceSync}
                  disabled={syncingWs}
                  className={`px-4 py-2 ${profile.accentBg} ${profile.accentHoverBg} disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors`}
                >
                  {syncingWs ? <Loader2 size={14} className="animate-spin" /> : <CloudDownload size={14} />}
                  {profile.fetchButtonLabel}
                </button>
              </div>
            </div>
          </div>

          {/* Warnings */}
          {parsedResult && parsedResult.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900 space-y-1">
              {parsedResult.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Parsed Statement Reconciliation & Target Mapping */}
          {parsedResult && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                    <span className="font-semibold text-slate-900 text-sm">
                      {sourceFileName || 'MT940 Ekstresi'}
                    </span>
                    {parsedResult.summary.primaryIban && (
                      <span className="font-mono text-slate-700">
                        IBAN: {formatIbanDisplay(parsedResult.summary.primaryIban)}
                      </span>
                    )}
                    {parsedResult.statements[0]?.statementNo && (
                      <span>Ekstre No: <strong>{parsedResult.statements[0].statementNo}</strong></span>
                    )}
                    {isTargetBankDetected && (
                      <span className={`${profile.accentText} font-semibold`}>{profile.detectedLabel}</span>
                    )}
                  </div>

                  {/* Target Account Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-medium text-slate-600">Hedef Hesap:</label>
                    <select
                      value={targetAccountId}
                      onChange={(e) => setTargetAccountId(e.target.value)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
                    >
                      <option value="KASA">Nakit Kasa (KASA)</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bankName} — {b.accountName}
                        </option>
                      ))}
                    </select>
                    {parsedResult.summary.primaryIban && !matchedBankAccountForIban && (
                      <button
                        type="button"
                        onClick={handleCreateBankAccount}
                        className="px-2.5 py-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center gap-1 transition-colors"
                      >
                        <Plus size={13} />
                        {profile.createAccountButtonLabel}
                      </button>
                    )}
                  </div>
                </div>

                {/* 5-column Reconciliation KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                    <div className="text-[11px] font-medium text-slate-500">Açılış Bakiyesi (:60F:)</div>
                    <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {parsedResult.summary.openingBalance !== null
                        ? formatMoney(parsedResult.summary.openingBalance, parsedResult.summary.currency)
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                    <div className="text-[11px] font-medium text-slate-500">Toplam Giriş (+)</div>
                    <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                      +{formatMoney(parsedResult.summary.totalInflow, parsedResult.summary.currency)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                    <div className="text-[11px] font-medium text-slate-500">Toplam Çıkış (-)</div>
                    <div className="text-base font-bold text-red-700 tabular-nums mt-0.5">
                      -{formatMoney(parsedResult.summary.totalOutflow, parsedResult.summary.currency)}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                    <div className="text-[11px] font-medium text-slate-500">Kapanış Bakiyesi (:62F:)</div>
                    <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {parsedResult.summary.closingBalance !== null
                        ? formatMoney(parsedResult.summary.closingBalance, parsedResult.summary.currency)
                        : '—'}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                    <div className="text-[11px] font-medium text-slate-500">Hareket Durumu</div>
                    <div className="text-sm font-semibold text-slate-900 tabular-nums mt-1">
                      <span className="text-emerald-700">{parsedResult.summary.newCount} yeni</span>
                      <span className="text-slate-400 mx-1.5">/</span>
                      <span className="text-slate-500">{parsedResult.summary.duplicateCount} aktarıldı</span>
                    </div>
                  </div>
                </div>

                {/* Sync Checkboxes */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-xs text-slate-700">
                  {targetAccountId !== 'KASA' && parsedResult.summary.closingBalance !== null && (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncClosingBalance}
                        onChange={(e) => setSyncClosingBalance(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        Aktarım sonrası banka bakiyesini <strong>:62F: kapanış bakiyesine</strong> eşitle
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

              {/* Table Filter Toolbar */}
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ['all', `Tümü (${parsedResult.transactions.length})`],
                      ['new', `Yeni (${parsedResult.summary.newCount})`],
                      ['inflow', 'Girişler (+)'],
                      ['outflow', 'Çıkışlar (-)'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRowFilter(key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        rowFilter === key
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
                    onClick={() => toggleSelectAllNew(true)}
                    className="text-xs font-medium text-emerald-700 hover:underline px-1"
                  >
                    Tüm Yenileri Seç
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSelectAllNew(false)}
                    className="text-xs font-medium text-slate-500 hover:underline px-1"
                  >
                    Temizle
                  </button>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={rowSearch}
                    onChange={(e) => setRowSearch(e.target.value)}
                    placeholder="Açıklama, firma, referans ara..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              {/* Transactions Preview Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 pl-5 pr-2 w-10">Seç</th>
                      <th className="py-3 px-3 whitespace-nowrap">Valör</th>
                      <th className="py-3 px-3 whitespace-nowrap">Kanal / Ref</th>
                      <th className="py-3 px-3">Açıklama (:86:)</th>
                      <th className="py-3 px-3">Kasa Kategorisi</th>
                      <th className="py-3 px-3">Cari Eşleştirme</th>
                      <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Tutar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          Filtreye uygun MT940 hareketi bulunamadı.
                        </td>
                      </tr>
                    ) : (
                      visibleTransactions.map((tx) => {
                        const edit = rowEdits[tx.fingerprint] || {
                          selected: !tx.alreadyImported,
                          category: tx.suggestedCategory,
                          customerId: '',
                        };
                        const categories = tx.direction === 'Gelir' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
                        const isCariEligible = CARI_CATEGORIES.includes(edit.category);

                        return (
                          <tr
                            key={tx.fingerprint}
                            className={`transition-colors ${
                              tx.alreadyImported
                                ? 'bg-slate-50/70 opacity-65'
                                : edit.selected
                                ? 'bg-emerald-50/25 hover:bg-emerald-50/40'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 pl-5 pr-2 align-top">
                              {tx.alreadyImported ? (
                                <span
                                  title="Bu hareket daha önce Kasa'ya aktarılmıştır"
                                  className="inline-flex items-center justify-center w-5 h-5 rounded bg-slate-200 text-slate-600"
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
                                      [tx.fingerprint]: { ...edit, selected: e.target.checked },
                                    }))
                                  }
                                  className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                />
                              )}
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap font-mono text-slate-700">
                              {new Date(tx.valueDate).toLocaleDateString('tr-TR')}
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="font-semibold text-slate-800">{tx.channel}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {tx.bankRef || tx.customerRef || tx.swiftCode}
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top max-w-md">
                              <div className="text-slate-900 font-medium leading-snug break-words">
                                {tx.narrative}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                {tx.counterpartyName && <span>Karşı Taraf: {tx.counterpartyName}</span>}
                                {tx.counterpartyTaxId && <span className="font-mono">VKN: {tx.counterpartyTaxId}</span>}
                                {tx.alreadyImported && (
                                  <span className="font-semibold text-slate-600">· Daha önce aktarıldı</span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top">
                              <select
                                disabled={tx.alreadyImported}
                                value={edit.category}
                                onChange={(e) =>
                                  setRowEdits((prev) => ({
                                    ...prev,
                                    [tx.fingerprint]: {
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
                                    disabled={tx.alreadyImported}
                                    value={edit.customerId}
                                    onChange={(e) =>
                                      setRowEdits((prev) => ({
                                        ...prev,
                                        [tx.fingerprint]: {
                                          ...edit,
                                          customerId: e.target.value,
                                          matchReason: e.target.value ? 'Manuel' : undefined,
                                        },
                                      }))
                                    }
                                    className="w-44 px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 disabled:bg-slate-100"
                                  >
                                    <option value="">Cari Seçilmedi</option>
                                    {customers.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.companyName || c.name}
                                      </option>
                                    ))}
                                  </select>
                                  {edit.customerId && edit.matchReason && (
                                    <div className="text-[10px] text-emerald-700 mt-0.5">
                                      Eşleşti ({edit.matchReason})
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
                                  tx.direction === 'Gelir' ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {tx.direction === 'Gelir' ? (
                                  <ArrowDownLeft size={14} />
                                ) : (
                                  <ArrowUpRight size={14} />
                                )}
                                {tx.direction === 'Gelir' ? '+' : '-'}
                                {formatMoney(tx.amount, tx.currency)}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Sticky Commit Bar */}
              <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span>
                    Seçili: <strong className="text-slate-900">{selectedTotals.count} hareket</strong>
                  </span>
                  <span>
                    Giriş: <strong className="text-emerald-700">+{formatMoney(selectedTotals.inflow, parsedResult.summary.currency)}</strong>
                  </span>
                  <span>
                    Çıkış: <strong className="text-red-700">-{formatMoney(selectedTotals.outflow, parsedResult.summary.currency)}</strong>
                  </span>
                  <span>
                    Net: <strong className="text-slate-900">{selectedTotals.net >= 0 ? '+' : ''}{formatMoney(selectedTotals.net, parsedResult.summary.currency)}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={committing || selectedTotals.count === 0}
                  onClick={handleCommitToKasa}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
                >
                  {committing ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  Seçili {selectedTotals.count} Hareketi Kasa ve Bankaya Aktar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: WEB SERVİS AYARLARI                                    */}
      {/* ================================================================= */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h4 className="text-base font-semibold text-slate-900">
                {profile.officialBankName} Kurumsal MT940 Web Servisi Yapılandırması
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {profile.shortName} şubenizden tanımlanan Kurumsal Hesap Hareketleri / MT940 Web Servisi erişim bilgilerini girin.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.enabled}
                onChange={(e) => setConfigForm({ ...configForm, enabled: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Entegrasyon Aktif
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {profile.customerNoLabel}
              </label>
              <input
                type="text"
                value={configForm.customerNo}
                onChange={(e) => setConfigForm({ ...configForm, customerNo: e.target.value })}
                placeholder="Örn: 12345678"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kurum Kodu (Varsa)
              </label>
              <input
                type="text"
                value={configForm.institutionCode}
                onChange={(e) => setConfigForm({ ...configForm, institutionCode: e.target.value })}
                placeholder="Şube tarafından verilen kurum kodu"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Web Servis Kullanıcı Adı
              </label>
              <input
                type="text"
                value={configForm.username}
                onChange={(e) => setConfigForm({ ...configForm, username: e.target.value })}
                placeholder="Kurumsal API kullanıcı adı"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Web Servis Parolası
                {config?.hasPassword && (
                  <span className="ml-2 text-emerald-700 font-normal">
                    (Kayıtlı: {config.passwordMasked})
                  </span>
                )}
              </label>
              <input
                type="password"
                value={configForm.password}
                onChange={(e) => setConfigForm({ ...configForm, password: e.target.value })}
                placeholder={config?.hasPassword ? 'Değiştirmek için yeni parola girin' : 'Web servis parolası'}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Varsayılan {profile.shortName} IBAN
              </label>
              <input
                type="text"
                value={configForm.defaultIban}
                onChange={(e) => setConfigForm({ ...configForm, defaultIban: e.target.value })}
                placeholder={profile.ibanPlaceholder}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bağlı Kasa / Banka Hesabı
              </label>
              <select
                value={configForm.defaultBankAccountId}
                onChange={(e) => setConfigForm({ ...configForm, defaultBankAccountId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Otomatik (IBAN ile Eşleştir)</option>
                <option value="KASA">Nakit Kasa (KASA)</option>
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bankName} — {b.accountName} ({b.iban || 'IBAN yok'})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {profile.endpointLabel}
              </label>
              <input
                type="url"
                value={configForm.endpointUrl}
                onChange={(e) => setConfigForm({ ...configForm, endpointUrl: e.target.value })}
                placeholder={profile.defaultEndpoint}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                <ShieldCheck size={13} className="text-emerald-600" />
                {profile.allowedDomainsNote}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-slate-100 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.autoSyncBalance}
                onChange={(e) => setConfigForm({ ...configForm, autoSyncBalance: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600"
              />
              Banka bakiyesini :62F: kapanış bakiyesine otomatik eşitle
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={configForm.autoMatchCustomers}
                onChange={(e) => setConfigForm({ ...configForm, autoMatchCustomers: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600"
              />
              :86: açıklamasındaki VKN ve firma unvanından carileri otomatik eşleştir
            </label>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Building2 size={14} className={profile.accentText} />
              {profile.setupNoteTitle}
            </div>
            <p>{profile.setupNoteManual}</p>
            <p>{profile.setupNoteWebService}</p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              {config?.lastSyncAt
                ? `Son web servis eşitlemesi: ${new Date(config.lastSyncAt).toLocaleString('tr-TR')}`
                : 'Henüz web servis eşitlemesi yapılmadı.'}
            </span>
            <button
              type="submit"
              disabled={savingConfig}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              {savingConfig ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Ayarları Kaydet
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: AKTARIM GEÇMİŞİ                                        */}
      {/* ================================================================= */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                {profile.shortName} MT940 Aktarım Geçmişi
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Aktarılan her hareketin dijital parmak izi saklanır; aynı ekstre tekrar yüklense bile mükerrer kayıt oluşmaz.
              </p>
            </div>
            <button
              type="button"
              onClick={loadHistory}
              disabled={loadingHistory}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5"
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
                  <th className="py-3 px-3">Kaynak / Dosya</th>
                  <th className="py-3 px-3">IBAN / Ekstre</th>
                  <th className="py-3 px-3 text-right">Aktarılan</th>
                  <th className="py-3 px-3 text-right">Giriş (+)</th>
                  <th className="py-3 px-3 text-right">Çıkış (-)</th>
                  <th className="py-3 pl-3 pr-5 text-right">Kapanış (:62F:)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingHistory ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      <Loader2 size={18} className="animate-spin inline mr-2" />
                      Geçmiş yükleniyor...
                    </td>
                  </tr>
                ) : history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Henüz tamamlanmış {profile.officialBankName} MT940 aktarımı bulunmuyor.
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
                          {item.source === 'webservice'
                            ? `${profile.shortName} Web Servisi`
                            : item.source === 'paste'
                            ? 'Metin Yapıştırma'
                            : item.source === 'sample'
                            ? 'Örnek Ekstre'
                            : 'MT940 Dosya'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-slate-700">{formatIbanDisplay(item.accountIban)}</div>
                        {item.statementNo && (
                          <div className="text-[11px] text-slate-500">Ekstre: {item.statementNo}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className="font-semibold text-emerald-700">{item.importedCount}</span>
                        <span className="text-slate-400"> / {item.totalRows}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                        +{formatMoney(item.totalInflow)}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-red-700 tabular-nums">
                        -{formatMoney(item.totalOutflow)}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right font-semibold text-slate-900 tabular-nums">
                        {item.closingBalance !== null ? formatMoney(item.closingBalance) : '—'}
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
