import React, { useState, useMemo, useEffect } from 'react';
import { useAppStore } from '../lib/store';
import { Plus, Search, TrendingUp, TrendingDown, Wallet, X, Save, Printer, FileText, FileSpreadsheet, Filter, Calendar, Mic, MicOff, Landmark, Eye, Download } from 'lucide-react';
import { BankAccount, CashTransaction } from '../types';
import { Pagination } from '../components/Pagination';
import { useSpeechRecognition } from '../lib/useSpeechRecognition';
import { confirmAction } from '../lib/confirmDialog';
import {
  downloadHtmlAsPdf,
  escapeHtml,
  generateThermalReceiptHtml,
  printHtml,
  printHtmlDocument,
  wrapPrintableHtml,
} from '../lib/printUtils';

import { hasPermission } from '../lib/permissions';
import toast from 'react-hot-toast';
import { getActiveCustomers, findPassiveCustomer, PASSIVE_CUSTOMER_MESSAGE } from '../lib/statusUtils';
import { CekSenet } from './CekSenet';
import Taksitler from '../components/Taksitler';
import { EnparaMT940Panel, VakifKatilimMT940Panel, ZiraatMT940Panel } from '../components/ZiraatMT940Panel';
import { BankExcelReconciliationPanel } from '../components/BankExcelReconciliationPanel';

export const Kasa: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => u.id === localStorage.getItem('esila_user_id')) || store.users[0];
  const canView = hasPermission(currentUser, 'kasa', 'view');
  const canCreate = hasPermission(currentUser, 'kasa', 'create');
  const canEdit = hasPermission(currentUser, 'kasa', 'edit');
  const canDelete = hasPermission(currentUser, 'kasa', 'delete');

  const { settings, cashTransactions, setCashTransactions, customers, setCustomers, transactions, setTransactions, personnel, setPersonnel, bankAccounts, setBankAccounts } = store;
  const [activeTab, setActiveTab] = useState<'kasa' | 'banka' | 'cek_senet' | 'masraf' | 'taksitler' | 'banka_entegrasyonlari'>('kasa');
  const [activeBankIntegration, setActiveBankIntegration] = useState<'excel_reconciliation' | 'ziraat' | 'vakifkatilim' | 'enpara'>('excel_reconciliation');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'this_week' | 'this_month'>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  
  const { isListening, supported, listen, stop } = useSpeechRecognition();
  const [activeSpeechField, setActiveSpeechField] = useState<string | null>(null);

  const startListening = (field: string, updateFn: (text: string) => void) => {
    if (isListening && activeSpeechField === field) {
      stop();
      setActiveSpeechField(null);
    } else {
      if (isListening) stop();
      setActiveSpeechField(field);
      listen((text) => {
        updateFn(text);
      });
    }
  };
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [bankFormData, setBankFormData] = useState<Partial<BankAccount>>({
    bankName: '',
    accountName: '',
    iban: '',
    balance: 0
  });
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [reportPrintModalOpen, setReportPrintModalOpen] = useState(false);
  const [selectedTxForPrint, setSelectedTxForPrint] = useState<CashTransaction | null>(null);
  const [selectedTxForDetail, setSelectedTxForDetail] = useState<CashTransaction | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [formData, setFormData] = useState<{
    date: string;
    type: 'Gelir' | 'Gider';
    category: CashTransaction['category'];
    amount: number | '';
    description: string;
    customerId?: string;
    personnelId?: string;
    accountId?: string;
  }>({
    date: new Date().toISOString().split('T')[0],
    type: 'Gelir',
    category: 'Diğer Gelir',
    amount: '',
    description: '',
    customerId: '',
    personnelId: '',
    accountId: 'KASA'
  });

  const totalIncome = cashTransactions.filter(t => t.type === 'Gelir' && (!t.accountId || t.accountId === 'KASA')).reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = cashTransactions.filter(t => t.type === 'Gider' && (!t.accountId || t.accountId === 'KASA')).reduce((sum, t) => sum + t.amount, 0);
  const totalBalance = totalIncome - totalExpense;

  const filteredData = useMemo(() => {
    const today = new Date();
    today.setHours(0,0,0,0);
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay() + 1);
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    return cashTransactions.filter(t => {
      const searchMatch = t.description.toLowerCase().includes(searchTerm.toLowerCase()) || 
             t.category.toLowerCase().includes(searchTerm.toLowerCase());

      const txAccount = t.accountId || 'KASA';
      const accountMatch = accountFilter === 'all' ? true : txAccount === accountFilter;

      const tDate = new Date(t.date);
      tDate.setHours(0,0,0,0);
      let dateMatch = true;
      if (dateFilter === 'today') {
          dateMatch = tDate.getTime() === today.getTime();
      } else if (dateFilter === 'this_week') {
          dateMatch = tDate >= startOfWeek;
      } else if (dateFilter === 'this_month') {
          dateMatch = tDate >= startOfMonth;
      }
      return searchMatch && accountMatch && dateMatch;
    }).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [cashTransactions, searchTerm, dateFilter, accountFilter]);

  const getAccountLabel = (accountId?: string) => {
    if (!accountId || accountId === 'KASA') return 'Nakit Kasa';
    const bank = bankAccounts.find(b => b.id === accountId);
    return bank ? `${bank.bankName} · ${bank.accountName}` : 'Banka Hesabı';
  };

  // Breakdown metrics for the filtered report
  const reportIncomeTotal = filteredData.filter(t => t.type === 'Gelir').reduce((a,b)=>a+b.amount,0);
  const reportExpenseTotal = filteredData.filter(t => t.type === 'Gider').reduce((a,b)=>a+b.amount,0);
  const reportBalance = reportIncomeTotal - reportExpenseTotal;

  const salesIncome = filteredData.filter(t => t.category === 'Satış').reduce((a,b)=>a+b.amount,0);
  const customerIncome = filteredData.filter(t => t.category === 'Cari Tahsilat').reduce((a,b)=>a+b.amount,0);
  const otherIncome = reportIncomeTotal - salesIncome - customerIncome;

  const purchaseExpense = filteredData.filter(t => t.category === 'Alış').reduce((a,b)=>a+b.amount,0);
  const customerExpense = filteredData.filter(t => t.category === 'Cari Ödeme').reduce((a,b)=>a+b.amount,0);
  const personnelExpense = filteredData.filter(t => ['Personel Maaşı', 'Personel Avans'].includes(t.category)).reduce((a,b)=>a+b.amount,0);
  const otherExpense = reportExpenseTotal - purchaseExpense - customerExpense - personnelExpense;

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filteredData.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedData = itemsPerPage === -1 ? filteredData : filteredData.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, dateFilter]);

  const handleSaveBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (bankFormData.id) {
       setBankAccounts((prev: any) => (prev || []).map(b => b.id === bankFormData.id ? { ...b, ...bankFormData } as BankAccount : b));
    } else {
       const newBank: BankAccount = {
           id: 'BANK-' + Math.random().toString(36).substr(2, 9),
           bankName: bankFormData.bankName || '',
           accountName: bankFormData.accountName || '',
           iban: bankFormData.iban || '',
           balance: Number(bankFormData.balance || 0)
       };
       setBankAccounts([...(bankAccounts || []), newBank]);
    }
    setIsBankModalOpen(false);
    setBankFormData({ bankName: '', accountName: '', iban: '', balance: 0 });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.customerId) {
      const passiveCust = findPassiveCustomer(formData.customerId, customers);
      if (passiveCust) {
        toast.error(PASSIVE_CUSTOMER_MESSAGE);
        return;
      }
    }
    const newTx: CashTransaction = {
      id: Math.random().toString(36).substr(2, 9),
      ...formData,
      amount: Number(formData.amount)
    };
    
    // Update Kasa
    setCashTransactions((prev: any) => [...(prev || []), newTx]);
    
    // Update Cari if selected
    if (formData.customerId && ['Cari Tahsilat', 'Cari Ödeme', 'Satış', 'Alış'].includes(formData.category)) {
        const cariTxType = formData.type === 'Gelir' ? 'Tahsilat' : 'Ödeme';
        const cariAmount = formData.type === 'Gelir' ? -Number(formData.amount) : Number(formData.amount);
        
        const newCariTx = {
            id: Math.random().toString(36).substr(2, 9),
            customerId: formData.customerId,
            date: formData.date,
            type: cariTxType,
            amount: cariAmount,
            description: formData.description + ' (Kasa İşlemi)'
        };
        setTransactions((prev: any) => [...(prev || []), newCariTx as any]);
        
        setCustomers((prev: any) => (prev || []).map(c => 
            c.id === formData.customerId ? { ...c, balance: c.balance + cariAmount } : c
        ));
    }

    // Update Personnel if selected
    if (formData.personnelId && ['Personel Maaşı', 'Personel Avans'].includes(formData.category)) {
       const pToUpdate = personnel.find(p => p.id === formData.personnelId);
       if (pToUpdate) {
           const newRecord = {
               id: Math.random().toString(36).substr(2, 9),
               targetId: pToUpdate.id,
               date: formData.date,
               type: 'Not' as any,
               title: formData.category,
               description: formData.description + ' Tutarı: ' + Number(formData.amount).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })
           };
           setPersonnel(personnel.map(p => p.id === pToUpdate.id ? { ...p, records: [newRecord, ...p.records] } : p));
       }
    }

    // Update Bank Account Balance if applicable
    if (formData.accountId && formData.accountId !== 'KASA') {
       const bankToUpdate = bankAccounts.find(b => b.id === formData.accountId);
       if (bankToUpdate) {
          const amountChange = formData.type === 'Gelir' ? Number(formData.amount) : -Number(formData.amount);
          setBankAccounts((prev: any) => (prev || []).map(b => b.id === bankToUpdate.id ? { ...b, balance: b.balance + amountChange } : b));
       }
    }
    
    setIsModalOpen(false);
  };

  const getRelatedCustomer = (customerId?: string) => {
    if (!customerId) return null;
    return customers.find(c => c.id === customerId) || null;
  };

  const getRelatedPersonnel = (personnelId?: string) => {
    if (!personnelId) return null;
    return personnel.find(p => p.id === personnelId) || null;
  };

  const handleOpenDetail = (tx: CashTransaction) => {
    setSelectedTxForDetail(tx);
  };

  const handlePrintClick = (tx: CashTransaction) => {
    setSelectedTxForPrint(tx);
    setPrintModalOpen(true);
  };

  const handlePrintThermal = (tx: CashTransaction) => {
    const relatedCustomer = getRelatedCustomer(tx.customerId);
    const html = generateThermalReceiptHtml({
      storeName: settings?.companyName || 'ESİLA TİCARİ',
      storeAddress: settings?.address || '',
      storePhone: settings?.phone || '',
      taxOffice: settings?.taxOffice || '',
      taxNumber: settings?.taxNumber || '',
      companyLogo: settings?.companyLogo,
      date: new Date(tx.date).toLocaleDateString('tr-TR'),
      receiptNumber: tx.id,
      customerName: relatedCustomer ? (relatedCustomer.companyName || relatedCustomer.name) : undefined,
      items: [{
        name: `${tx.category} (${getAccountLabel(tx.accountId)}) - ${tx.description}`,
        quantity: 1,
        price: tx.amount,
        total: tx.amount
      }],
      total: tx.amount,
      paymentMethod: tx.type === 'Gelir' ? 'Tahsilat' : 'Ödeme',
      footerText: settings?.printer_footer_text,
      headerText: settings?.printer_header_text,
      settings: settings
    });
    printHtml(html);
  };

  const buildSingleReceiptA4BodyHtml = (tx: CashTransaction) => {
    const accent = settings?.invoiceTemplate_color || '#065f46';
    const relatedCustomer = getRelatedCustomer(tx.customerId);
    const relatedPersonnel = getRelatedPersonnel(tx.personnelId);
    const accountLabel = getAccountLabel(tx.accountId);
    const bankAcc = tx.accountId && tx.accountId !== 'KASA' ? bankAccounts.find(b => b.id === tx.accountId) : null;
    const isIncome = tx.type === 'Gelir';
    const amountColor = isIncome ? '#047857' : '#b91c1c';
    const titleLabel = isIncome ? 'TAHSİLAT MAKBUZU' : 'ÖDEME MAKBUZU';

    return `
      <div style="padding:28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827;background:#ffffff;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${escapeHtml(accent)};padding-bottom:16px;margin-bottom:20px;">
          <div>
            <h1 style="margin:0 0 6px 0;font-size:22px;color:${escapeHtml(accent)};">${titleLabel}</h1>
            <div style="font-size:12px;color:#4b5563;">İşlem No: <strong>${escapeHtml(tx.id)}</strong></div>
            <div style="font-size:12px;color:#4b5563;margin-top:2px;">Tarih: <strong>${escapeHtml(new Date(tx.date).toLocaleDateString('tr-TR'))}</strong></div>
          </div>
          <div style="text-align:right;max-width:280px;">
            <div style="font-size:16px;font-weight:700;color:#111827;">${escapeHtml(settings?.companyName || 'ESİLA TİCARİ')}</div>
            ${settings?.address ? `<div style="font-size:11px;color:#6b7280;margin-top:3px;">${escapeHtml(settings.address)}</div>` : ''}
            ${settings?.taxOffice || settings?.taxNumber ? `<div style="font-size:11px;color:#6b7280;margin-top:2px;">${escapeHtml(settings?.taxOffice || '')}${settings?.taxOffice && settings?.taxNumber ? ' · ' : ''}${settings?.taxNumber ? `VKN: ${escapeHtml(settings.taxNumber)}` : ''}</div>` : ''}
          </div>
        </div>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13px;">
          <tbody>
            <tr>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;width:30%;">İşlem Türü</td>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;">${escapeHtml(tx.type)} (${isIncome ? 'Tahsilat' : 'Ödeme'})</td>
            </tr>
            <tr>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;">Hesap</td>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;">${escapeHtml(accountLabel)}${bankAcc?.iban ? ` (${escapeHtml(bankAcc.iban)})` : ''}</td>
            </tr>
            <tr>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;">Kategori</td>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;">${escapeHtml(tx.category)}</td>
            </tr>
            ${relatedCustomer ? `
              <tr>
                <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;">İlgili Cari</td>
                <td style="padding:10px 12px;border:1px solid #e5e7eb;">${escapeHtml(relatedCustomer.companyName || relatedCustomer.name)}${relatedCustomer.taxNumber ? ` (VKN/TC: ${escapeHtml(relatedCustomer.taxNumber)})` : ''}</td>
              </tr>
            ` : ''}
            ${relatedPersonnel ? `
              <tr>
                <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;">İlgili Personel</td>
                <td style="padding:10px 12px;border:1px solid #e5e7eb;">${escapeHtml(`${relatedPersonnel.firstName} ${relatedPersonnel.lastName}`)}${relatedPersonnel.department ? ` - ${escapeHtml(relatedPersonnel.department)}` : ''}</td>
              </tr>
            ` : ''}
            <tr>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;background:#f9fafb;font-weight:600;">Açıklama</td>
              <td style="padding:10px 12px;border:1px solid #e5e7eb;line-height:1.5;">${escapeHtml(tx.description)}</td>
            </tr>
          </tbody>
        </table>

        <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:32px;">
          <span style="font-size:14px;font-weight:600;color:#374151;">Toplam ${escapeHtml(tx.type)} Tutarı</span>
          <span style="font-size:22px;font-weight:700;color:${amountColor};">${isIncome ? '+' : '-'}${escapeHtml(tx.amount.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' }))}</span>
        </div>

        <div style="display:flex;justify-content:space-between;gap:40px;margin-top:48px;font-size:12px;color:#4b5563;">
          <div style="flex:1;text-align:center;border-top:1px solid #9ca3af;padding-top:8px;">Teslim Eden (Ad Soyad / İmza)</div>
          <div style="flex:1;text-align:center;border-top:1px solid #9ca3af;padding-top:8px;">Teslim Alan (Ad Soyad / İmza)</div>
        </div>
        ${settings?.printer_footer_text ? `<div style="text-align:center;font-size:11px;color:#6b7280;margin-top:28px;">${escapeHtml(settings.printer_footer_text)}</div>` : ''}
      </div>
    `;
  };

  const handlePrintReceiptA4 = (tx: CashTransaction) => {
    const bodyHtml = buildSingleReceiptA4BodyHtml(tx);
    printHtmlDocument(wrapPrintableHtml(`Kasa Makbuzu - ${tx.id}`, bodyHtml, 'portrait'));
  };

  const handleDownloadReceiptPdf = async (tx: CashTransaction) => {
    setIsExportingPdf(true);
    try {
      const bodyHtml = buildSingleReceiptA4BodyHtml(tx);
      await downloadHtmlAsPdf(bodyHtml, `kasa_makbuzu_${tx.id}.pdf`, 'portrait');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const buildKasaReportBodyHtml = () => {
    const accent = settings?.invoiceTemplate_color || '#1f2937';
    const rangeLabel =
      dateFilter === 'all' ? 'Tüm Zamanlar' :
      dateFilter === 'today' ? 'Bugün' :
      dateFilter === 'this_week' ? 'Bu Hafta' : 'Bu Ay';
    const accountTitle = accountFilter === 'all' ? 'Tüm Hesaplar' : getAccountLabel(accountFilter);

    const rowsHtml = filteredData.length === 0
      ? `<tr><td colspan="6" style="padding:16px;text-align:center;color:#6b7280;border:1px solid #e5e7eb;">Seçilen kriterlere uygun işlem bulunamadı.</td></tr>`
      : filteredData.map(tx => `
          <tr>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;white-space:nowrap;">${escapeHtml(new Date(tx.date).toLocaleDateString('tr-TR'))}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;">${escapeHtml(getAccountLabel(tx.accountId))}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;color:${tx.type === 'Gelir' ? '#047857' : '#b91c1c'};font-weight:600;">${escapeHtml(tx.type)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;">${escapeHtml(tx.category)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:11px;">${escapeHtml(tx.description)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;text-align:right;font-weight:700;white-space:nowrap;color:${tx.type === 'Gelir' ? '#047857' : '#b91c1c'};">${tx.type === 'Gelir' ? '+' : '-'}${escapeHtml(tx.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺</td>
          </tr>
        `).join('');

    return `
      <div style="padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827;background:#ffffff;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${escapeHtml(accent)};padding-bottom:14px;margin-bottom:18px;">
          <div>
            <h1 style="margin:0 0 6px 0;font-size:22px;color:${escapeHtml(accent)};">KASA RAPORU</h1>
            <div style="font-size:12px;color:#4b5563;">Hesap: <strong>${escapeHtml(accountTitle)}</strong> · Tarih Aralığı: <strong>${escapeHtml(rangeLabel)}</strong></div>
            <div style="font-size:11px;color:#6b7280;margin-top:2px;">Çıktı Tarihi: ${escapeHtml(new Date().toLocaleString('tr-TR'))}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:16px;font-weight:700;color:${escapeHtml(accent)};">${escapeHtml(settings?.companyName || 'ESİLA TİCARİ')}</div>
            ${settings?.taxOffice || settings?.taxNumber ? `<div style="font-size:11px;color:#6b7280;margin-top:2px;">${escapeHtml(settings?.taxOffice || '')} ${settings?.taxNumber ? `VKN: ${escapeHtml(settings.taxNumber)}` : ''}</div>` : ''}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px;">
          <div style="padding:12px;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb;">
            <div style="font-size:11px;color:#6b7280;margin-bottom:4px;">Toplam Gelir</div>
            <div style="font-size:18px;font-weight:700;color:#047857;">${escapeHtml(reportIncomeTotal.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' }))}</div>
          </div>
          <div style="padding:12px;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb;">
            <div style="font-size:11px;color:#6b7280;margin-bottom:4px;">Toplam Gider</div>
            <div style="font-size:18px;font-weight:700;color:#b91c1c;">${escapeHtml(reportExpenseTotal.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' }))}</div>
          </div>
          <div style="padding:12px;border:1px solid #d1d5db;border-radius:8px;background:#f3f4f6;">
            <div style="font-size:11px;color:#4b5563;margin-bottom:4px;font-weight:600;">Net Bakiye</div>
            <div style="font-size:18px;font-weight:700;color:${reportBalance >= 0 ? '#047857' : '#b91c1c'};">${escapeHtml(reportBalance.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' }))}</div>
          </div>
        </div>

        <h3 style="margin:0 0 10px 0;font-size:14px;color:#111827;">İşlem Detayları (${filteredData.length} İşlem)</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:#f3f4f6;color:#111827;">
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:left;">Tarih</th>
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:left;">Hesap</th>
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:left;">Tür</th>
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:left;">Kategori</th>
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:left;">Açıklama</th>
              <th style="padding:8px 10px;border:1px solid #d1d5db;text-align:right;">Tutar</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  };

  const handlePrintA4Report = () => {
    const bodyHtml = buildKasaReportBodyHtml();
    printHtmlDocument(wrapPrintableHtml('Kasa Raporu', bodyHtml, 'portrait'));
  };

  const handleDownloadA4ReportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const bodyHtml = buildKasaReportBodyHtml();
      await downloadHtmlAsPdf(bodyHtml, `kasa_raporu_${new Date().toISOString().slice(0, 10)}.pdf`, 'portrait');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (selectedTxForPrint) {
      handlePrintThermal(selectedTxForPrint);
    }
  };

  const exportToExcel = () => {
    import('../lib/utils').then(({ exportToCSV }) => {
      const data = filteredData.map(tx => ({
        'Tarih': new Date(tx.date).toLocaleDateString('tr-TR'),
        'Hesap': getAccountLabel(tx.accountId),
        'İşlem Tipi': tx.type,
        'Kategori': tx.category,
        'Açıklama': tx.description,
        'Tutar': tx.amount
      }));
      exportToCSV(data, 'kasa_hareketleri');
    });
  };

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500">
        <Wallet size={48} className="mb-4 opacity-50" />
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>Kasa modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Finans ve Muhasebe</h2>
          <p className="text-gray-500 text-sm mt-1">Kasa, banka, çek, senet ve masraflarınızı yönetin.</p>
        </div>
        <div className="flex items-center gap-2">
          {activeTab === 'kasa' && (
            <button
              onClick={exportToExcel}
              className="px-4 py-2 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg flex items-center gap-2 transition-colors border border-gray-200"
            >
              Dışa Aktar
            </button>
          )}
          {canCreate && activeTab === 'kasa' && (
            <button 
              onClick={() => {
                setFormData({
                  date: new Date().toISOString().split('T')[0],
                  type: 'Gelir',
                  category: 'Diğer Gelir',
                  amount: 0,
                  description: ''
                });
                setIsModalOpen(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <Plus size={18} />
              <span className="hidden sm:inline">Yeni İşlem</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex space-x-1 border-b border-gray-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab('kasa')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${activeTab === 'kasa' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          Kasa Hareketleri
        </button>
        <button
          onClick={() => setActiveTab('banka')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${activeTab === 'banka' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          Banka Hesapları
        </button>
        <button
          onClick={() => setActiveTab('cek_senet')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${activeTab === 'cek_senet' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          Çek ve Senet
        </button>
        <button
          onClick={() => setActiveTab('masraf')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${activeTab === 'masraf' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          Gider Yönetimi
        </button>
        <button
          onClick={() => setActiveTab('taksitler')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${activeTab === 'taksitler' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          Taksit Takibi
        </button>
        <button
          onClick={() => setActiveTab('banka_entegrasyonlari')}
          className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 inline-flex items-center gap-1.5 ${activeTab === 'banka_entegrasyonlari' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
        >
          <Landmark size={15} />
          Banka Entegrasyonları
        </button>
      </div>

      {activeTab === 'kasa' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:p-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 flex flex-col items-center justify-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
            <Wallet size={120} />
          </div>
          <p className="text-gray-500 font-medium mb-2 relative z-10">Güncel Kasa Bakiyesi</p>
          <h3 className={`text-4xl font-bold relative z-10 ${totalBalance >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
            {totalBalance.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
          </h3>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm border border-emerald-100 p-4 flex flex-col justify-center">
          <div className="flex items-center gap-4 mb-2">
            <div className="h-10 w-10 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center shrink-0">
               <TrendingUp size={20} />
            </div>
            <div>
              <p className="text-gray-500 font-medium text-xs">Genel Toplam Gelir</p>
              <h4 className="text-lg font-bold text-gray-800">{totalIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</h4>
            </div>
          </div>
          <div className="text-xs text-gray-500 space-y-1 pl-14">
            <div className="flex justify-between"><span>Satışlar:</span> <span className="font-medium text-gray-800">{salesIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
            <div className="flex justify-between"><span>Cari Tahsilat:</span> <span className="font-medium text-gray-800">{customerIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
            <div className="flex justify-between"><span>Diğer Gelirler:</span> <span className="font-medium text-gray-800">{otherIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-red-100 p-4 flex flex-col justify-center">
          <div className="flex items-center gap-4 mb-2">
            <div className="h-10 w-10 bg-red-100 text-red-600 rounded-full flex items-center justify-center shrink-0">
               <TrendingDown size={20} />
            </div>
            <div>
              <p className="text-gray-500 font-medium text-xs">Genel Toplam Gider</p>
              <h4 className="text-lg font-bold text-gray-800">{totalExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</h4>
            </div>
          </div>
          <div className="text-xs text-gray-500 space-y-1 pl-14">
            <div className="flex justify-between"><span>Ürün Alış:</span> <span className="font-medium text-gray-800">{purchaseExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
            <div className="flex justify-between"><span>Cari Ödeme:</span> <span className="font-medium text-gray-800">{customerExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
            <div className="flex justify-between"><span>Personel:</span> <span className="font-medium text-gray-800">{personnelExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
            <div className="flex justify-between"><span>Diğer Giderler:</span> <span className="font-medium text-gray-800">{otherExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</span></div>
          </div>
        </div>
      </div>

      
           {(() => {
              const giderler = cashTransactions.filter(tx => tx.type === 'Gider');
              const currentMonth = new Date().getMonth();
              const currentYear = new Date().getFullYear();
              const thisMonthGiderler = giderler.filter(tx => {
                 const d = new Date(tx.date);
                 return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
              });
              
              const totalKira = thisMonthGiderler.filter(t => t.category === 'Kira Ödemesi').reduce((sum, t) => sum + t.amount, 0);
              const totalFatura = thisMonthGiderler.filter(t => t.category === 'Fatura Ödemesi').reduce((sum, t) => sum + t.amount, 0);
              const totalPersonel = thisMonthGiderler.filter(t => ['Personel Maaşı', 'Personel Avans'].includes(t.category)).reduce((sum, t) => sum + t.amount, 0);
              const totalGenel = thisMonthGiderler.reduce((sum, t) => sum + t.amount, 0);

              return (
                 <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                       <h4 className="text-gray-500 text-sm font-medium mb-1">Bu Ay Toplam Gider</h4>
                       <div className="text-2xl font-bold text-red-600">{totalGenel.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                    </div>
                    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                       <h4 className="text-gray-500 text-sm font-medium mb-1">Kira Giderleri (Bu Ay)</h4>
                       <div className="text-xl font-bold text-gray-800">{totalKira.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                    </div>
                    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                       <h4 className="text-gray-500 text-sm font-medium mb-1">Fatura Ödemeleri (Bu Ay)</h4>
                       <div className="text-xl font-bold text-gray-800">{totalFatura.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                    </div>
                    <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100">
                       <h4 className="text-gray-500 text-sm font-medium mb-1">Personel Giderleri (Bu Ay)</h4>
                       <div className="text-xl font-bold text-gray-800">{totalPersonel.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                    </div>
                 </div>
              )
           })()}

           <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row gap-4 justify-between items-center bg-gray-50/50">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
            <input 
              type="text" 
              placeholder="İşlem ara..." 
              className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all bg-white"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
             <div className="relative flex-1 sm:w-52">
               <Landmark className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
               <select
                 value={accountFilter}
                 onChange={e => { setAccountFilter(e.target.value); setCurrentPage(1); }}
                 className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm appearance-none bg-white font-medium text-gray-700"
               >
                 <option value="all">Tüm Hesaplar</option>
                 <option value="KASA">Nakit Kasa</option>
                 {bankAccounts.map(b => (
                   <option key={b.id} value={b.id}>{b.bankName} - {b.accountName}</option>
                 ))}
               </select>
             </div>
             <div className="relative flex-1 sm:w-44">
               <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={16} />
               <select
                 value={dateFilter}
                 onChange={e => setDateFilter(e.target.value as any)}
                 className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-sm appearance-none bg-white font-medium text-gray-700"
               >
                 <option value="all">Tüm Zamanlar</option>
                 <option value="today">Bugün</option>
                 <option value="this_week">Bu Hafta</option>
                 <option value="this_month">Bu Ay</option>
               </select>
             </div>
             <button
               onClick={() => setReportPrintModalOpen(true)}
               className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-lg transition-colors shadow-sm font-medium shrink-0"
             >
               <FileText size={18} className="text-emerald-600" />
               <span className="hidden sm:inline">A4 Rapor</span>
             </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 text-gray-600 font-medium text-sm">
              <tr>
                <th className="px-6 py-4">Tarih</th>
                <th className="px-6 py-4">Kategori / Hesap</th>
                <th className="px-6 py-4">Açıklama</th>
                <th className="px-6 py-4">İşlem Türü</th>
                <th className="px-6 py-4 text-right">Tutar</th>
                <th className="px-6 py-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {paginatedData.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                    İşlem bulunamadı.
                  </td>
                </tr>
              ) : (
                paginatedData.map(tx => (
                  <tr key={tx.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-sm text-gray-600 whitespace-nowrap">{new Date(tx.date).toLocaleDateString('tr-TR')}</td>
                    <td className="px-6 py-4 text-sm text-gray-800">
                      <div className="font-medium text-gray-800">{tx.category}</div>
                      <div className="text-xs text-gray-500">{getAccountLabel(tx.accountId)}</div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-800">{tx.description}</td>
                    <td className="px-6 py-4 text-sm">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${tx.type === 'Gelir' ? 'text-emerald-700 bg-emerald-100' : 'text-red-700 bg-red-100'}`}>
                        {tx.type}
                      </span>
                    </td>
                    <td className={`px-6 py-4 text-right font-semibold whitespace-nowrap ${tx.type === 'Gelir' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {tx.type === 'Gelir' ? '+' : '-'}{tx.amount.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(tx)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                          title="İşlem Detayını Gör"
                        >
                          <Eye size={14} />
                          Detay
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintClick(tx)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                          title="Makbuz Yazdır / PDF"
                        >
                          <Printer size={14} />
                          Yazdır
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination 
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          itemsPerPage={itemsPerPage}
          onItemsPerPageChange={setItemsPerPage}
          totalItems={filteredData.length}
        />
      </div>
      </>
      )}

      {isBankModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden flex flex-col">
            <div className="p-4 border-b bg-gray-50 flex justify-between items-center shrink-0">
               <h3 className="font-bold text-lg text-gray-800">{bankFormData.id ? 'Banka Hesabı Düzenle' : 'Yeni Banka Hesabı'}</h3>
               <button onClick={() => setIsBankModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                 <X size={24} />
               </button>
            </div>
            <form onSubmit={handleSaveBank} className="p-4 sm:p-6 space-y-4">
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Banka Adı</label>
                 <input 
                   required type="text"
                   value={bankFormData.bankName}
                   onChange={e => setBankFormData({...bankFormData, bankName: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                   placeholder="Örn: Garanti BBVA"
                 />
              </div>
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Hesap Adı</label>
                 <input 
                   required type="text"
                   value={bankFormData.accountName}
                   onChange={e => setBankFormData({...bankFormData, accountName: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                   placeholder="Örn: Ana Hesap (TL)"
                 />
              </div>
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">IBAN</label>
                 <input 
                   type="text"
                   value={bankFormData.iban}
                   onChange={e => setBankFormData({...bankFormData, iban: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                   placeholder="TR00 0000..."
                 />
              </div>
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Başlangıç Bakiyesi (₺)</label>
                 <input 
                   required type="number" step="0.01"
                   value={bankFormData.balance}
                   onChange={e => setBankFormData({...bankFormData, balance: Number(e.target.value)})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                 />
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button"
                  onClick={() => setIsBankModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit"
                  className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-2"
                >
                  <Save size={18} /> Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden flex flex-col">
            <div className="p-4 border-b bg-gray-50 flex justify-between items-center shrink-0">
               <h3 className="font-bold text-lg text-gray-800">Yeni İşlem</h3>
               <button onClick={() => setIsModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                 <X size={24} />
               </button>
            </div>
            <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4">
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">İşlem Türü</label>
                 <select 
                   value={formData.type}
                   onChange={e => setFormData({...formData, type: e.target.value as 'Gelir'|'Gider', category: e.target.value === 'Gelir' ? 'Diğer Gelir' : 'Diğer Gider'})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                 >
                   <option value="Gelir">Gelir</option>
                   <option value="Gider">Gider</option>
                 </select>
              </div>
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Hesap Seçimi</label>
                 <select 
                   value={formData.accountId}
                   onChange={e => setFormData({...formData, accountId: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                 >
                   <option value="KASA">Nakit Kasa</option>
                   {bankAccounts.map(b => (
                     <option key={b.id} value={b.id}>{b.bankName} - {b.accountName}</option>
                   ))}
                 </select>
              </div>
               <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
                 <select 
                   value={formData.category}
                   onChange={e => setFormData({...formData, category: e.target.value as CashTransaction['category']})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                 >
                   {formData.type === 'Gelir' ? (
                     <>
                       <option value="Cari Tahsilat">Cari Tahsilat</option>
                       <option value="Diğer Gelir">Diğer Gelir</option>
                       <option value="Satış">Satış</option>
                     </>
                   ) : (
                     <>
                       <option value="Cari Ödeme">Cari Ödeme</option>
                       <option value="Diğer Gider">Diğer Gider</option>
                       <option value="Alış">Alış (Gider)</option>
                       <option value="Fatura Ödemesi">Fatura Ödemesi</option>
                       <option value="Personel Maaşı">Personel Maaşı</option>
                       <option value="Personel Avans">Personel Avans</option>
                       <option value="Kira Ödemesi">Kira Ödemesi</option>
                       <option value="Vergi Ödemesi">Vergi Ödemesi</option>
                     </>
                   )}
                 </select>
              </div>
              
              {['Cari Tahsilat', 'Cari Ödeme', 'Satış', 'Alış'].includes(formData.category) && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Cari Seç</label>
                    <select
                      value={formData.customerId}
                      onChange={e => setFormData({...formData, customerId: e.target.value})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                    >
                      <option value="">Cari Seçiniz...</option>
                      {getActiveCustomers(customers).map(c => (
                          <option key={c.id} value={c.id}>{c.companyName || c.name}</option>
                      ))}
                    </select>
                  </div>
              )}

              {['Personel Maaşı', 'Personel Avans'].includes(formData.category) && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Personel Seç</label>
                    <select
                      value={formData.personnelId}
                      onChange={e => setFormData({...formData, personnelId: e.target.value})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                    >
                      <option value="">Personel Seçiniz...</option>
                      {personnel.filter(p => p.employmentStatus === 'Aktif').map(p => (
                          <option key={p.id} value={p.id}>{p.firstName} {p.lastName} - {p.department}</option>
                      ))}
                    </select>
                  </div>
              )}

              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Tarih</label>
                 <input 
                   required type="date"
                   value={formData.date}
                   onChange={e => setFormData({...formData, date: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                 />
              </div>
              <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Tutar (₺)</label>
                 <input 
                   required type="number" step="0.01" min="0.01"
                   value={formData.amount}
                   onChange={e => setFormData({...formData, amount: e.target.value as any})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                   placeholder="0.00"
                 />
              </div>
              <div>
                 <div className="flex justify-between items-center mb-1">
                   <label className="block text-sm font-medium text-gray-700">Açıklama</label>
                   {supported && (
                     <button
                       type="button"
                       onClick={() => startListening('kasaDescription', (text) => setFormData(prev => ({ ...prev, description: prev.description ? `${prev.description} ${text}` : text })))}
                       className={`p-1.5 rounded-full flex items-center justify-center transition-colors ${
                         isListening && activeSpeechField === 'kasaDescription' ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                       }`}
                       title={isListening && activeSpeechField === 'kasaDescription' ? 'Dinlemeyi Durdur' : 'Sesle Yazdır'}
                     >
                       {isListening && activeSpeechField === 'kasaDescription' ? <MicOff size={16} /> : <Mic size={16} />}
                     </button>
                   )}
                 </div>
                 <input 
                   required type="text"
                   value={formData.description}
                   onChange={e => setFormData({...formData, description: e.target.value})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                   placeholder="İşlem detayı..."
                 />
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors flex items-center gap-2 shadow-sm"
                >
                  <Save size={18} />
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {printModalOpen && selectedTxForPrint && (
        <div className="fixed inset-0 bg-gray-500/75 z-50 flex items-start justify-center p-4 sm:p-6 shadow-2xl backdrop-blur-sm overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-lg mb-8">
            <div className="p-4 border-b flex justify-between items-center bg-gray-50 rounded-t-xl">
              <div className="flex items-center gap-3">
                <Printer className="text-emerald-600" size={20} />
                <h3 className="text-lg font-bold text-gray-800">Tahsilat / Ödeme Makbuzu Yazdır</h3>
              </div>
              <button type="button" onClick={() => setPrintModalOpen(false)} className="text-gray-500 hover:text-gray-700 transition-colors">
                 <X size={22} />
              </button>
            </div>

            <div className="p-4 md:p-6">
               <div className="bg-gray-50 p-4 sm:p-6 rounded-lg border border-gray-200">
                  <div className="max-w-[320px] mx-auto bg-white p-4 sm:p-6 shadow-sm border border-gray-100">
                    <div className="text-center mb-5">
                      {settings.companyLogo ? (
                        <img src={settings.companyLogo} alt="Logo" className="max-h-14 object-contain mx-auto mb-2" />
                      ) : (
                        <h1 className="font-logo text-3xl mb-1 text-emerald-900">{settings.printer_header_text || 'esila'}</h1>
                      )}
                      <p className="text-xs text-gray-600 font-semibold">{settings.companyName}</p>
                      {settings.address && <p className="text-xs text-gray-500 whitespace-pre-line">{settings.address}</p>}
                      {settings.taxOffice && settings.taxNumber && (
                        <p className="text-[11px] text-gray-500 mt-1">{settings.taxOffice} · VKN: {settings.taxNumber}</p>
                      )}
                    </div>
                    
                    <div className="border-b-2 border-dashed border-gray-300 my-3"></div>
                    
                    <div className="mb-3 text-xs space-y-1 text-gray-700">
                      <p><strong>İşlem No:</strong> <span className="font-mono">{selectedTxForPrint.id}</span></p>
                      <p><strong>Tarih:</strong> {new Date(selectedTxForPrint.date).toLocaleDateString('tr-TR')}</p>
                      <p><strong>Hesap:</strong> {getAccountLabel(selectedTxForPrint.accountId)}</p>
                      <p><strong>Kategori:</strong> {selectedTxForPrint.category}</p>
                      {getRelatedCustomer(selectedTxForPrint.customerId) && (
                        <p><strong>Cari:</strong> {getRelatedCustomer(selectedTxForPrint.customerId)?.companyName || getRelatedCustomer(selectedTxForPrint.customerId)?.name}</p>
                      )}
                    </div>
                    
                    <div className="border-b-2 border-dashed border-gray-300 my-3"></div>
                    
                    <div className="mb-3 text-xs text-gray-700">
                      <p className="font-bold border-b border-dashed border-gray-200 pb-1.5 mb-1.5">Açıklama</p>
                      <p className="break-words">{selectedTxForPrint.description}</p>
                    </div>
                    
                    <div className="border-b border-gray-300 my-3"></div>
                    
                    <div className="flex justify-between items-center font-bold text-base mt-2">
                       <span>{selectedTxForPrint.type} Tutarı:</span>
                       <span className={selectedTxForPrint.type === 'Gelir' ? 'text-emerald-600' : 'text-red-600'}>
                         {selectedTxForPrint.amount.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                       </span>
                    </div>
                  </div>
               </div>
            </div>

            {/* Modal Footer - Hidden on Print */}
            <div className="p-4 border-t bg-gray-50 flex flex-wrap justify-end gap-2 rounded-b-xl no-print">
               <button 
                 type="button"
                 onClick={() => setPrintModalOpen(false)}
                 className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium text-sm"
               >
                 Kapat
               </button>
               <button 
                 type="button"
                 disabled={isExportingPdf}
                 onClick={() => handleDownloadReceiptPdf(selectedTxForPrint)}
                 className="px-4 py-2 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg transition-colors font-medium text-sm flex items-center gap-1.5"
               >
                 <Download size={16} />
                 {isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
               </button>
               <button 
                 type="button"
                 onClick={() => handlePrintReceiptA4(selectedTxForPrint)}
                 className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors font-medium text-sm flex items-center gap-1.5"
               >
                 <FileText size={16} />
                 A4 Yazdır
               </button>
               <button 
                 type="button"
                 onClick={handlePrint}
                 className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors font-medium text-sm flex items-center gap-1.5"
               >
                 <Printer size={16} />
                 Yazdır (80mm)
               </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      {selectedTxForDetail && (() => {
        const detailCustomer = getRelatedCustomer(selectedTxForDetail.customerId);
        const detailPersonnel = getRelatedPersonnel(selectedTxForDetail.personnelId);
        const detailBank = selectedTxForDetail.accountId && selectedTxForDetail.accountId !== 'KASA'
          ? bankAccounts.find(b => b.id === selectedTxForDetail.accountId)
          : null;
        return (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
              <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <Eye size={20} className="text-emerald-600" />
                  <div>
                    <h3 className="font-bold text-base text-gray-900">Kasa İşlem Detayı</h3>
                    <p className="text-xs font-mono text-gray-500">{selectedTxForDetail.id}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTxForDetail(null)}
                  className="text-gray-500 hover:text-gray-800 p-1 rounded-lg hover:bg-gray-200/70 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      selectedTxForDetail.type === 'Gelir'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {selectedTxForDetail.type} ({selectedTxForDetail.type === 'Gelir' ? 'Tahsilat' : 'Ödeme'})
                    </span>
                    <div className="text-sm font-semibold text-gray-900 mt-1.5">{selectedTxForDetail.category}</div>
                  </div>
                  <div className={`text-2xl font-bold tabular-nums ${
                    selectedTxForDetail.type === 'Gelir' ? 'text-emerald-600' : 'text-red-600'
                  }`}>
                    {selectedTxForDetail.type === 'Gelir' ? '+' : '-'}
                    {selectedTxForDetail.amount.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-lg border border-gray-100 bg-white">
                    <div className="text-xs text-gray-500">İşlem Tarihi</div>
                    <div className="font-semibold text-gray-900 mt-0.5">
                      {new Date(selectedTxForDetail.date).toLocaleDateString('tr-TR')}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-gray-100 bg-white">
                    <div className="text-xs text-gray-500">Hesap</div>
                    <div className="font-semibold text-gray-900 mt-0.5">
                      {getAccountLabel(selectedTxForDetail.accountId)}
                    </div>
                    {detailBank?.iban && (
                      <div className="text-xs font-mono text-gray-500 mt-0.5">{detailBank.iban}</div>
                    )}
                  </div>
                  {detailCustomer && (
                    <div className="p-3 rounded-lg border border-gray-100 bg-white sm:col-span-2">
                      <div className="text-xs text-gray-500">İlgili Cari Hesap</div>
                      <div className="font-semibold text-gray-900 mt-0.5">
                        {detailCustomer.companyName || detailCustomer.name}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {[detailCustomer.taxNumber ? `VKN/TC: ${detailCustomer.taxNumber}` : '', detailCustomer.phone || ''].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  )}
                  {detailPersonnel && (
                    <div className="p-3 rounded-lg border border-gray-100 bg-white sm:col-span-2">
                      <div className="text-xs text-gray-500">İlgili Personel</div>
                      <div className="font-semibold text-gray-900 mt-0.5">
                        {detailPersonnel.firstName} {detailPersonnel.lastName}
                        {detailPersonnel.department ? ` — ${detailPersonnel.department}` : ''}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-lg border border-gray-200 bg-gray-50/70">
                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Açıklama</div>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap break-words leading-relaxed">
                    {selectedTxForDetail.description || '—'}
                  </p>
                </div>
              </div>

              <div className="p-4 border-t bg-gray-50 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTxForDetail(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Kapat
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={() => handleDownloadReceiptPdf(selectedTxForDetail)}
                  className="px-3.5 py-2 text-sm font-medium text-gray-800 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download size={15} />
                  {isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintReceiptA4(selectedTxForDetail)}
                  className="px-3.5 py-2 text-sm font-medium text-white bg-slate-800 hover:bg-slate-900 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <FileText size={15} />
                  A4 Makbuz
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintThermal(selectedTxForDetail)}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <Printer size={15} />
                  80mm Yazdır
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* A4 Report Print Modal */}
      {reportPrintModalOpen && (
        <div className="fixed inset-0 bg-gray-500/75 z-50 flex items-start justify-center p-4 sm:p-6 shadow-2xl backdrop-blur-sm overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-4xl mb-8">
            {/* Modal Header */}
            <div className="p-4 border-b flex flex-wrap justify-between items-center gap-3 bg-gray-50 rounded-t-xl no-print">
              <div className="flex items-center gap-3">
                <FileText className="text-gray-400" />
                <h3 className="text-lg font-bold text-gray-800">Kasa Raporu Yazdır (A4)</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={handleDownloadA4ReportPdf}
                  className="px-3.5 py-2 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg transition-colors font-medium text-sm flex items-center gap-1.5"
                >
                  <Download size={16} />
                  {isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
                </button>
                <button 
                  type="button"
                  onClick={handlePrintA4Report}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors font-medium text-sm flex items-center gap-1.5"
                >
                  <Printer size={16} />
                  Yazdır
                </button>
                <button type="button" onClick={() => setReportPrintModalOpen(false)} className="text-gray-500 hover:text-gray-700 transition-colors p-2">
                  <X size={22} />
                </button>
              </div>
            </div>

            {/* Print Content - A4 Document Format */}
            <div className="p-8 md:p-12 print:p-4 print:text-black font-sans bg-white">
              <div className="flex justify-between items-start mb-8 border-b-2 pb-6" style={{ borderColor: settings?.invoiceTemplate_color || '#1f2937' }}>
                <div>
                  <h1 className="text-3xl font-bold mb-2" style={{ color: settings?.invoiceTemplate_color || '#111827' }}>KASA RAPORU</h1>
                  <p className="text-gray-600 print:text-black">
                    Tarih Aralığı: {
                      dateFilter === 'all' ? 'Tüm Zamanlar' : 
                      dateFilter === 'today' ? 'Bugün' : 
                      dateFilter === 'this_week' ? 'Bu Hafta' : 'Bu Ay'
                    }
                  </p>
                  <p className="text-gray-500 text-sm print:text-black mt-1">
                    Çıktı Tarihi: {new Date().toLocaleString('tr-TR')}
                  </p>
                </div>
                <div className="text-right">
                  {settings.companyLogo ? (
                    <img src={settings.companyLogo} alt="Logo" className="max-h-20 object-contain ml-auto mb-2" />
                  ) : (
                    <h2 className="font-logo text-3xl font-bold mb-2" style={{ color: settings?.invoiceTemplate_color || '#065f46' }}>{settings.printer_header_text || 'esila'}</h2>
                  )}
                  <p className="text-sm font-medium" style={{ color: settings?.invoiceTemplate_color || '#4b5563' }}>{settings.companyName}</p>
                </div>
              </div>

              {/* Summary Metrics */}
              <div className="grid grid-cols-3 gap-6 mb-8">
                <div className="p-4 rounded-lg border print:bg-transparent" style={{ borderColor: settings?.invoiceTemplate_color || '#e5e7eb', backgroundColor: '#f9fafb' }}>
                  <p className="text-sm border-b pb-1 font-medium mb-1" style={{ borderColor: settings?.invoiceTemplate_color || '#e5e7eb', color: settings?.invoiceTemplate_color || '#6b7280' }}>Toplam Gelir</p>
                  <p className="text-2xl font-bold text-emerald-600 print:text-black">
                    {reportIncomeTotal.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </p>
                </div>
                <div className="p-4 rounded-lg border print:bg-transparent" style={{ borderColor: settings?.invoiceTemplate_color || '#e5e7eb', backgroundColor: '#f9fafb' }}>
                  <p className="text-sm border-b pb-1 font-medium mb-1" style={{ borderColor: settings?.invoiceTemplate_color || '#e5e7eb', color: settings?.invoiceTemplate_color || '#6b7280' }}>Toplam Gider</p>
                  <p className="text-2xl font-bold text-red-600 print:text-black">
                    {reportExpenseTotal.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </p>
                </div>
                <div className="p-4 rounded-lg border print:bg-transparent" style={{ borderColor: settings?.invoiceTemplate_color || '#d1d5db', backgroundColor: '#f3f4f6' }}>
                  <p className="text-sm border-b pb-1 font-bold mb-1" style={{ borderColor: settings?.invoiceTemplate_color || '#d1d5db', color: settings?.invoiceTemplate_color || '#4b5563' }}>Net Bakiye</p>
                  <p className={`text-2xl font-bold ${reportBalance >= 0 ? 'text-emerald-700' : 'text-red-700'} print:text-black`}>
                    {reportBalance.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </p>
                </div>
              </div>

              {/* Detail Breakdown */}
              <div className="grid grid-cols-2 gap-8 mb-8">
                <div>
                  <h3 className="font-bold print:text-black mb-3 border-b pb-2" style={{ borderBottomColor: settings?.invoiceTemplate_color || '#e5e7eb', color: settings?.invoiceTemplate_color || '#1f2937' }}>Gelir Kırılımı</h3>
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-gray-100 print:divide-gray-300">
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Satış Gelirleri</td>
                        <td className="py-2 text-right font-medium">{salesIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Cari Tahsilatlar</td>
                        <td className="py-2 text-right font-medium">{customerIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Diğer Gelirler</td>
                        <td className="py-2 text-right font-medium">{otherIncome.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div>
                  <h3 className="font-bold text-gray-800 print:text-black mb-3 border-b pb-2">Gider Kırılımı</h3>
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-gray-100 print:divide-gray-300">
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Ürün Alışları</td>
                        <td className="py-2 text-right font-medium">{purchaseExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Cari Ödemeler</td>
                        <td className="py-2 text-right font-medium">{customerExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Personel Giderleri</td>
                        <td className="py-2 text-right font-medium">{personnelExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                      <tr>
                        <td className="py-2 text-gray-600 print:text-black">Diğer Giderler</td>
                        <td className="py-2 text-right font-medium">{otherExpense.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Transactions List */}
              <div className="mb-4">
                <h3 className="font-bold text-gray-800 print:text-black mb-4">İşlem Detayları ({filteredData.length} İşlem)</h3>
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-100 print:bg-gray-200 text-gray-800 print:text-black font-semibold">
                      <th className="p-3 border border-gray-200 print:border-gray-400">Tarih</th>
                      <th className="p-3 border border-gray-200 print:border-gray-400">Tür</th>
                      <th className="p-3 border border-gray-200 print:border-gray-400">Kategori</th>
                      <th className="p-3 border border-gray-200 print:border-gray-400 w-1/3">Açıklama</th>
                      <th className="p-3 border border-gray-200 print:border-gray-400 text-right">Tutar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.map(tx => (
                      <tr key={tx.id} className="border-b border-gray-200 print:border-gray-300">
                        <td className="p-3 border-x border-gray-200 print:border-gray-300 text-gray-600 print:text-black whitespace-nowrap">
                          {new Date(tx.date).toLocaleDateString('tr-TR')}
                        </td>
                        <td className="p-3 border-x border-gray-200 print:border-gray-300">
                          <span className={`font-medium ${tx.type === 'Gelir' ? 'text-emerald-700 print:text-black' : 'text-red-700 print:text-black'}`}>
                            {tx.type}
                          </span>
                        </td>
                        <td className="p-3 border-x border-gray-200 print:border-gray-300 text-gray-800 print:text-black">
                          {tx.category}
                        </td>
                        <td className="p-3 border-x border-gray-200 print:border-gray-300 text-gray-800 print:text-black text-xs">
                          {tx.description}
                        </td>
                        <td className={`p-3 border-x border-gray-200 print:border-gray-300 text-right font-bold whitespace-nowrap ${tx.type === 'Gelir' ? 'text-emerald-700 print:text-black' : 'text-red-700 print:text-black'}`}>
                          {tx.type === 'Gelir' ? '+' : '-'}{tx.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                        </td>
                      </tr>
                    ))}
                    {filteredData.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-gray-500 border border-gray-200">
                          Seçilen kriterlere uygun işlem bulunamadı.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-12 text-center text-xs text-gray-400 print:text-gray-500 border-t pt-4">
                Bu rapor otomatik olarak oluşturulmuştur.
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'banka' && (
        <div className="space-y-6 animate-in fade-in">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <h3 className="text-xl font-bold text-gray-800">Banka Hesapları</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setActiveBankIntegration('excel_reconciliation');
                  setActiveTab('banka_entegrasyonlari');
                }}
                className="bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg font-medium transition-colors inline-flex items-center gap-1.5 text-sm"
              >
                <FileSpreadsheet size={16} /> Excel Ekstre & Mutabakat
              </button>
              <button
                onClick={() => setActiveTab('banka_entegrasyonlari')}
                className="bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-2 rounded-lg font-medium transition-colors inline-flex items-center gap-1.5 text-sm"
              >
                <Landmark size={16} /> Banka Entegrasyonları
              </button>
              <button onClick={() => { setBankFormData({ bankName: '', accountName: '', iban: '', balance: 0 }); setIsBankModalOpen(true); }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-colors inline-flex items-center gap-2 text-sm">
                <Plus size={18} /> Yeni Banka Hesabı
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
             {bankAccounts && bankAccounts.map(account => (
                <div key={account.id} className="bg-white border rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                   <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                     <Wallet size={80} />
                   </div>
                   <div className="absolute top-2 right-2 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                     <button className="text-gray-400 hover:text-blue-600 bg-white shadow-sm rounded p-1" onClick={() => { setBankFormData(account); setIsBankModalOpen(true); }}>
                        Düzenle
                     </button>
                     <button className="text-gray-400 hover:text-red-600 bg-white shadow-sm rounded p-1" onClick={async () => {
                        if (await confirmAction('Banka hesabını silmek istediğinize emin misiniz?')) {
                            setBankAccounts((prev: any) => (prev || []).filter(b => b.id !== account.id));
                        }
                     }}>
                        Sil
                     </button>
                   </div>
                   <h4 className="font-bold text-lg text-gray-800 pr-16">{account.bankName}</h4>
                   <p className="text-gray-500 text-sm mb-4">{account.accountName}</p>
                   <p className="font-mono text-sm text-gray-600 mb-4">{account.iban}</p>
                   <div className="flex justify-between items-end border-t pt-4">
                      <div>
                         <p className="text-xs text-gray-500 uppercase tracking-wider mb-1">Güncel Bakiye</p>
                         <p className={`text-2xl font-bold ${account.balance >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {account.balance.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                         </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setAccountFilter(account.id); setActiveTab('kasa'); }}
                        className="text-xs font-medium text-emerald-700 hover:text-emerald-900 underline"
                      >
                        Hareketler
                      </button>
                   </div>
                </div>
             ))}
          </div>
        </div>
      )}

      {activeTab === 'banka_entegrasyonlari' && (
        <div className="space-y-5 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveBankIntegration('excel_reconciliation')}
              className={`flex-1 min-w-[180px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
                activeBankIntegration === 'excel_reconciliation'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet size={16} />
              Excel Ekstre & Mutabakat
            </button>
            <button
              type="button"
              onClick={() => setActiveBankIntegration('ziraat')}
              className={`flex-1 min-w-[160px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
                activeBankIntegration === 'ziraat'
                  ? 'bg-[#C8102E] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Landmark size={16} />
              Ziraat Bankası
            </button>
            <button
              type="button"
              onClick={() => setActiveBankIntegration('vakifkatilim')}
              className={`flex-1 min-w-[160px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
                activeBankIntegration === 'vakifkatilim'
                  ? 'bg-[#007D8A] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Landmark size={16} />
              Vakıf Katılım
            </button>
            <button
              type="button"
              onClick={() => setActiveBankIntegration('enpara')}
              className={`flex-1 min-w-[160px] px-4 py-2.5 rounded-lg text-sm font-semibold transition-all inline-flex items-center justify-center gap-2 ${
                activeBankIntegration === 'enpara'
                  ? 'bg-[#8E24AA] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Landmark size={16} />
              Enpara.com
            </button>
          </div>

          {activeBankIntegration === 'excel_reconciliation' && (
            <BankExcelReconciliationPanel
              onNavigateToKasa={(accId) => {
                setAccountFilter(accId || 'all');
                setActiveTab('kasa');
              }}
            />
          )}

          {activeBankIntegration === 'ziraat' && (
            <ZiraatMT940Panel
              onNavigateToKasa={(accId) => {
                setAccountFilter(accId || 'all');
                setActiveTab('kasa');
              }}
            />
          )}

          {activeBankIntegration === 'vakifkatilim' && (
            <VakifKatilimMT940Panel
              onNavigateToKasa={(accId) => {
                setAccountFilter(accId || 'all');
                setActiveTab('kasa');
              }}
            />
          )}

          {activeBankIntegration === 'enpara' && (
            <EnparaMT940Panel
              onNavigateToKasa={(accId) => {
                setAccountFilter(accId || 'all');
                setActiveTab('kasa');
              }}
            />
          )}
        </div>
      )}

      {activeTab === 'cek_senet' && (
        <CekSenet />
      )}

      {activeTab === 'taksitler' && (
        <Taksitler />
      )}

      {activeTab === 'masraf' && (
        <div className="space-y-6 animate-in fade-in">
           <div className="flex justify-between items-center">
             <h3 className="text-xl font-bold text-gray-800">Gider Yönetimi (Kira, Fatura, Personel vs.)</h3>
             <button 
               onClick={() => {
                 setFormData({
                   date: new Date().toISOString().split('T')[0],
                   type: 'Gider',
                   category: 'Diğer Gider',
                   amount: '',
                   description: '',
                   customerId: '',
                   personnelId: ''
                 });
                 setIsModalOpen(true);
               }}
               className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition-colors inline-flex items-center gap-2"
             >
               <Plus size={18} /> Yeni Masraf Fişi
             </button>
           </div>
           
           <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto">
             <table className="w-full text-sm text-left">
               <thead>
                 <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-medium">
                   <th className="p-4">Tarih</th>
                   <th className="p-4">Kategori / Hesap</th>
                   <th className="p-4 w-1/2">Açıklama</th>
                   <th className="p-4 text-right">Tutar</th>
                   <th className="p-4 text-right">İşlemler</th>
                 </tr>
               </thead>
               <tbody className="divide-y divide-gray-50">
                 {cashTransactions.filter(tx => tx.type === 'Gider').sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(tx => (
                   <tr key={tx.id} className="hover:bg-gray-50/50 transition-colors">
                     <td className="p-4 text-gray-600 whitespace-nowrap">{new Date(tx.date).toLocaleDateString('tr-TR')}</td>
                     <td className="p-4">
                       <span className="px-2 py-1 rounded-full text-xs font-medium bg-red-50 text-red-700">
                         {tx.category}
                       </span>
                       <div className="text-xs text-gray-500 mt-1">{getAccountLabel(tx.accountId)}</div>
                     </td>
                     <td className="p-4 text-gray-800">{tx.description}</td>
                     <td className="p-4 text-right font-bold text-red-600 whitespace-nowrap">
                       -{tx.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                     </td>
                     <td className="p-4 text-right whitespace-nowrap">
                       <div className="inline-flex items-center justify-end gap-1.5">
                         <button
                           type="button"
                           onClick={() => handleOpenDetail(tx)}
                           className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                         >
                           <Eye size={14} />
                           Detay
                         </button>
                         <button
                           type="button"
                           onClick={() => handlePrintClick(tx)}
                           className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                         >
                           <Printer size={14} />
                           Yazdır
                         </button>
                       </div>
                     </td>
                   </tr>
                 ))}
                 {cashTransactions.filter(tx => tx.type === 'Gider').length === 0 && (
                   <tr>
                     <td colSpan={5} className="p-8 text-center text-gray-500">
                       Kayıtlı masraf/gider bulunamadı.
                     </td>
                   </tr>
                 )}
               </tbody>
             </table>
           </div>
        </div>
      )}

    </div>
  );
};
