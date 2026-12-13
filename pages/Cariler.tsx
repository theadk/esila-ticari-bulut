import React, { useState, useEffect, useRef } from 'react';
import { Plus, ChevronDown, MoreHorizontal, Search, Edit2, Trash2, Mail, Phone, MapPin, X, Save, Building, User, FileText, History, Download, CreditCard, Send, Upload, Printer, MessageCircle, MessageSquare, CheckCircle, Landmark, Mic, MicOff, Calendar, Link2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Customer, CustomerTransaction, CashTransaction } from '../types';
import { useAppStore } from '../lib/store';
import { hasPermission } from '../lib/permissions';
import { parseEmailTemplate, defaultTemplates } from '../lib/emailUtils';
import toast from 'react-hot-toast';
import { Pagination } from '../components/Pagination';
import { sendSMS } from '../src/utils/smsRequest';
import { useSpeechRecognition } from '../lib/useSpeechRecognition';
import { CRM } from './CRM';
import { CariRaporModal } from '../components/CariRaporModal';
import { escapeHtml, printHtmlDocument, downloadHtmlAsPdf, wrapPrintableHtml } from '../lib/printUtils';
import { WhatsAppSendModal } from '../components/WhatsAppSendModal';
import { PaytrPaymentModal } from '../components/PaytrPaymentModal';
import { buildCariWhatsAppMessage, buildCariStatementSummary, normalizePhoneClient } from '../lib/whatsapp';

const INITIAL_FORM: Customer = {
  id: '',
  customerType: 'Şahıs',
  name: '',
  companyName: '',
  email: '',
  phone: '',
  city: '',
  district: '',
  address: '',
  taxOffice: '',
  taxNumber: '',
  iban: '',
  type: 'Alıcı',
  balance: 0,
  status: 'Aktif'
};

interface Province {
  id: number;
  name: string;
  districts: { id: number; name: string }[];
}

let cachedProvincesList: Province[] | null = null;

export const Cariler: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => String(u.id) === String(localStorage.getItem('esila_user_id'))) || store.users[0];
  const canView = hasPermission(currentUser, 'cariler', 'view');
  const canCreate = hasPermission(currentUser, 'cariler', 'create');
  const canEdit = hasPermission(currentUser, 'cariler', 'edit');
  const canDelete = hasPermission(currentUser, 'cariler', 'delete');

  const customers = store.customers;
  const setCustomers = store.setCustomers;
  const transactions = store.transactions;
  const setTransactions = store.setTransactions;
  const cashTransactions = store.cashTransactions;
  const setCashTransactions = store.setCashTransactions;

  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'Tümü' | 'Alıcı' | 'Satıcı' | 'CRM'>('Tümü');
  const [paytrCustomerModal, setPaytrCustomerModal] = useState<Customer | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState<Customer>(INITIAL_FORM);
  const [isEditing, setIsEditing] = useState(false);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [districts, setDistricts] = useState<{ id: number; name: string }[]>([]);
  const [exchangeRates, setExchangeRates] = useState<import('../lib/currency').ExchangeRates | null>(null);

  useEffect(() => {
    import('../lib/currency').then(module => {
      module.fetchExchangeRates().then(rates => setExchangeRates(rates));
    });
  }, []);

  // Transaction History States
  const [selectedCustomerForHistory, setSelectedCustomerForHistory] = useState<Customer | null>(null);
  const [selectedInstallmentIds, setSelectedInstallmentIds] = useState<string[]>([]);
  const [selectedCustomerForReport, setSelectedCustomerForReport] = useState<Customer | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  
  // Bulk Actions
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [isBulkWhatsAppOpen, setIsBulkWhatsAppOpen] = useState(false);
  const [bulkWhatsAppMode, setBulkWhatsAppMode] = useState<'ekstre' | 'hatirlatma' | 'bakiye'>('ekstre');
  const [isBulkSMSOpen, setIsBulkSMSOpen] = useState(false);
  const [activeView, setActiveView] = useState<'liste' | 'hatirlatmalar'>('liste');
  const [selectedReminderIds, setSelectedReminderIds] = useState<string[]>([]);
  const [isReminderSMSOpen, setIsReminderSMSOpen] = useState(false);
  const [reminderSMSText, setReminderSMSText] = useState('');
  const [isReminderWhatsAppOpen, setIsReminderWhatsAppOpen] = useState(false);
  const [waCariModal, setWaCariModal] = useState<{
    customer: Customer;
    initialMessage: string;
  } | null>(null);

  const reminderCustomers = React.useMemo(() => {
    if (!customers) return [];
    const today = new Date();
    today.setHours(0,0,0,0);
    const in7Days = new Date(today);
    in7Days.setDate(in7Days.getDate() + 7);
    return customers.filter((c: any) => {
      if (!c.installments || c.installments.length === 0) return false;
      return c.installments.some((inst: any) => {
        if (inst.isPaid) return false;
        const dueDate = new Date(inst.dueDate);
        dueDate.setHours(0,0,0,0);
        return dueDate <= in7Days; // Overdue or upcoming in 7 days
      });
    }).map((c: any) => {
      const relevantInsts = c.installments.filter((inst: any) => {
        if (inst.isPaid) return false;
        const dueDate = new Date(inst.dueDate);
        dueDate.setHours(0,0,0,0);
        return dueDate <= in7Days;
      });
      const totalAmount = relevantInsts.reduce((sum: number, inst: any) => sum + inst.amount, 0);
      const isOverdue = relevantInsts.some((inst: any) => new Date(inst.dueDate).getTime() < today.getTime());
      
      return {
        ...c,
        totalRelevantAmount: totalAmount,
        isOverdue,
        relevantInsts
      };
    }).sort((a: any, b: any) => b.totalRelevantAmount - a.totalRelevantAmount);
  }, [customers]);
  const [bulkSMSText, setBulkSMSText] = useState('');
  
  // Payment Modal States
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isInstallmentModalOpen, setIsInstallmentModalOpen] = useState(false);
  const [installmentForm, setInstallmentForm] = useState({ totalAmount: 0, count: 1, firstDueDate: new Date().toISOString().split('T')[0], period: 'monthly', description: 'Taksit', addToBalance: true });
  const [paymentForm, setPaymentForm] = useState<{ amount: number, description: string, type: 'Tahsilat' | 'Ödeme' | 'Borçlandırma', date: string, installmentId?: string, installmentIds?: string[], notifyCustomer?: boolean }>({ amount: 0, description: '', type: 'Tahsilat', date: new Date().toISOString().split('T')[0], notifyCustomer: true });
  const [isPostponeModalOpen, setIsPostponeModalOpen] = useState(false);
  const [postponeForm, setPostponeForm] = useState<{ installmentId: string, oldDate: string, newDate: string, notifyCustomer: boolean }>({ installmentId: '', oldDate: '', newDate: '', notifyCustomer: true });
  const [isInterestModalOpen, setIsInterestModalOpen] = useState(false);
  const [interestForm, setInterestForm] = useState({ installmentId: '', baseAmount: 0, daysOverdue: 0, ratePerMonth: 5, interestAmount: 0, newTotalAmount: 0, newDueDate: new Date().toISOString().split('T')[0] });
  
  // Edit Transaction States
  const [editingTransaction, setEditingTransaction] = useState<CustomerTransaction | null>(null);
  const [editingTransactionForm, setEditingTransactionForm] = useState<Partial<CustomerTransaction>>({});
  
  const [historyDateStart, setHistoryDateStart] = useState<string>('');
  const [historyDateEnd, setHistoryDateEnd] = useState<string>('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<string>('all');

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


  const sendBulkMutabakatSMS = async () => {
    const selectedCustomers = customers.filter(c => selectedCustomerIds.includes(c.id) && c.phone);
    if (selectedCustomers.length === 0) {
      toast.error("Seçili carilerin geçerli telefon numarası bulunmuyor.");
      return;
    }
    if (!window.confirm(`${selectedCustomers.length} cariye mutabakat formu (SMS) gönderilecek. Onaylıyor musunuz?`)) return;
    
    toast.loading("Mutabakat SMS'leri gönderiliyor...", { id: 'bulkMutabakat' });
    let successCount = 0;
    let failCount = 0;
    
    for (const c of selectedCustomers) {
      const text = `Sayın ${c.companyName || c.name} yetkilisi, ${new Date().toLocaleDateString('tr-TR')} tarihi itibariyle bakiyemiz ${(c.balance || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL tutarında mutabıktır. ${store.settings?.companyName || 'Şirket'}`;
      try {
        await sendSMS(store.settings, [c.phone], text);
        successCount++;
      } catch(e) {
        failCount++;
      }
    }
    toast.success(`Gönderim tamamlandı. Başarılı: ${successCount}, Başarısız: ${failCount}`, { id: 'bulkMutabakat' });
  };

  const sendBulkPaymentReminderSMS = async () => {
    const selectedCustomers = customers.filter(c => selectedCustomerIds.includes(c.id) && c.phone);
    if (selectedCustomers.length === 0) {
      toast.error("Seçili carilerin geçerli telefon numarası bulunmuyor.");
      return;
    }
    if (!window.confirm(`${selectedCustomers.length} cariye ödeme hatırlatması (SMS) gönderilecek. Onaylıyor musunuz?`)) return;
    
    toast.loading("Ödeme Hatırlatma SMS'leri gönderiliyor...", { id: 'bulkReminder' });
    let successCount = 0;
    let failCount = 0;
    
    for (const c of selectedCustomers) {
      const text = `Sayın ${c.companyName || c.name}, güncel bakiye durumunuz: ${(c.balance || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL (${c.balance > 0 ? 'Borçlu' : 'Alacaklı'}). Detaylı bilgi için bizimle iletişime geçebilirsiniz. İyi çalışmalar dileriz. - ${store.settings?.companyName || 'Şirket'}`;
      try {
        await sendSMS(store.settings, [c.phone], text);
        successCount++;
      } catch(e) {
        failCount++;
      }
    }
    toast.success(`Gönderim tamamlandı. Başarılı: ${successCount}, Başarısız: ${failCount}`, { id: 'bulkReminder' });
  };

  const handleOpenHistory = (customer: Customer) => {
    setSelectedCustomerForHistory(customer);
    setIsHistoryModalOpen(true);
  };

  const handleOpenPayment = (customer: Customer, type: 'Tahsilat' | 'Ödeme' | 'Borçlandırma') => {
    setSelectedCustomerForHistory(customer);
    setPaymentForm({ amount: 0, description: '', type, date: new Date().toISOString().split('T')[0] });
    setIsPaymentModalOpen(true);
  };

  const printPaymentReceipt = (tx: CustomerTransaction, customer: any) => {
    const isTahsilat = tx.type === 'Tahsilat';
    const title = isTahsilat ? 'TAHSİLAT MAKBUZU' : 'ÖDEME MAKBUZU';
    const amountAbs = Math.abs(Number(tx.amount) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 });

    const html = `<!DOCTYPE html>
      <html lang="tr">
        <head>
          <meta charset="UTF-8" />
          <title>${escapeHtml(title)}</title>
          <style>
            @page { margin: 0; size: 80mm auto; }
            body {
              font-family: 'Courier New', Courier, monospace;
              color: #000;
              width: 80mm;
              margin: 0 auto;
              padding: 5mm;
              font-size: 13px;
              box-sizing: border-box;
              background: #fff;
            }
            .header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 10px; }
            .header h1 { margin: 0; font-size: 16px; font-weight: bold; }
            .header p { margin: 2px 0 0; font-size: 11px; }
            .content { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
            .row { display: flex; justify-content: space-between; border-bottom: 1px dotted #000; padding: 2px 0; font-size: 12px; gap: 8px; }
            .label { font-weight: bold; }
            .value { text-align: right; max-width: 65%; word-wrap: break-word; }
            .amount-box { text-align: center; margin-top: 10px; padding: 10px 0; border-top: 1px dashed #000; border-bottom: 1px dashed #000; }
            .amount-box .label { font-size: 13px; margin-bottom: 4px; }
            .amount-box .total { font-size: 20px; font-weight: bold; }
            .footer { margin-top: 18px; text-align: center; font-size: 11px; }
            .signature { margin-top: 28px; border-top: 1px dashed #000; padding-top: 5px; width: 80%; margin-left: auto; margin-right: auto; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${escapeHtml(title)}</h1>
            <p>${escapeHtml(store.settings?.companyName || '')}</p>
            <p>Tarih: ${escapeHtml(new Date(tx.date).toLocaleDateString('tr-TR'))}</p>
            <p>No: ${escapeHtml(String(tx.id || '').toUpperCase())}</p>
          </div>
          <div class="content">
            <div class="row">
              <span class="label">Cari:</span>
              <span class="value">${escapeHtml(customer?.companyName || customer?.name || '-')}</span>
            </div>
            <div class="row">
              <span class="label">Açıklama:</span>
              <span class="value">${escapeHtml(tx.description || '-')}</span>
            </div>
            <div class="row">
              <span class="label">İşlem:</span>
              <span class="value">${escapeHtml(tx.type)}</span>
            </div>
          </div>
          <div class="amount-box">
            <div class="label">İşlem Tutarı</div>
            <div class="total">${escapeHtml(amountAbs)} ₺</div>
          </div>
          <div class="footer">
            <p>Bizi tercih ettiğiniz için teşekkür ederiz.</p>
            <div class="signature">Yetkili İmza</div>
          </div>
        </body>
      </html>`;

    printHtmlDocument(html);
  };

    const handleSaveInstallmentPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerForHistory || installmentForm.totalAmount <= 0 || installmentForm.count < 1) return;

    let updatedSelectedCustomer = { ...selectedCustomerForHistory };
    let newInstallments: any[] = [];
    
    const amountPerInstallment = installmentForm.totalAmount / installmentForm.count;
    let currentDate = new Date(installmentForm.firstDueDate);
    
    for (let i = 0; i < installmentForm.count; i++) {
        newInstallments.push({
            id: Math.random().toString(36).substr(2, 9),
            amount: amountPerInstallment,
            dueDate: currentDate.toISOString(),
            isPaid: false,
            description: `${installmentForm.description} (${i+1}/${installmentForm.count})`
        });
        
        // increment date
        if (installmentForm.period === 'monthly') {
            currentDate.setMonth(currentDate.getMonth() + 1);
        } else if (installmentForm.period === 'weekly') {
            currentDate.setDate(currentDate.getDate() + 7);
        } else {
            // daily
            currentDate.setDate(currentDate.getDate() + 1);
        }
    }

    // Optional: Add as debt
    if (installmentForm.addToBalance) {
        const newTransaction = {
            id: Math.random().toString(36).substr(2, 9),
            customerId: selectedCustomerForHistory.id,
            date: new Date().toISOString().split('T')[0],
            type: 'Borçlandırma',
            amount: installmentForm.totalAmount,
            description: installmentForm.description + ' (Taksitli)'
        };
        setTransactions((prev: any) => [...(prev || []), newTransaction]);
        updatedSelectedCustomer.balance += installmentForm.totalAmount;
    }

    updatedSelectedCustomer.installments = [...(updatedSelectedCustomer.installments || []), ...newInstallments];
    
    setCustomers((prev: any) => {
      return (prev || []).map((c: any) => {
        if (c.id === selectedCustomerForHistory.id) {
          return updatedSelectedCustomer;
        }
        return c;
      });
    });

    if (isHistoryModalOpen) {
        setSelectedCustomerForHistory(updatedSelectedCustomer);
    }

    setIsInstallmentModalOpen(false);
    toast.success("Taksit planı oluşturuldu");
  };

  
  
  const handleApplyInterest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerForHistory) return;

    let updatedSelectedCustomer = { ...selectedCustomerForHistory };
    let changedInstallment = null;

    setCustomers((prev: any) => {
      return (prev || []).map((c: any) => {
        if (c.id === selectedCustomerForHistory.id) {
          if (!c.installments) return c;
          
          const updatedInstallments = c.installments.map((inst: any) => {
            if (inst.id === interestForm.installmentId) {
              changedInstallment = { 
                ...inst, 
                amount: interestForm.newTotalAmount,
                dueDate: interestForm.newDueDate,
                description: `${inst.description} (+ %${interestForm.ratePerMonth} Gecikme Faizi)`
              };
              return changedInstallment;
            }
            return inst;
          });
          
          updatedInstallments.sort((a: any, b: any) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
          const finalC = { ...c, installments: updatedInstallments };
          updatedSelectedCustomer = finalC;
          return finalC;
        }
        return c;
      });
    });
    
    // Add transaction for interest
    if (interestForm.interestAmount > 0 && changedInstallment) {
        const newTransaction = {
            id: Math.random().toString(36).substr(2, 9),
            customerId: selectedCustomerForHistory.id,
            date: new Date().toISOString().split('T')[0],
            type: 'Borçlandırma',
            amount: interestForm.interestAmount,
            description: `Gecikme Faizi - ${(changedInstallment as any).description}`
        };
        setTransactions((prev: any) => [...(prev || []), newTransaction]);
    }

    if (isHistoryModalOpen) {
      setSelectedCustomerForHistory(updatedSelectedCustomer);
    }
    setIsInterestModalOpen(false);
  };

  const handlePostponeInstallment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerForHistory) return;

    let updatedSelectedCustomer = { ...selectedCustomerForHistory };
    let changedInstallment = null;

    setCustomers((prev: any) => {
      return (prev || []).map((c: any) => {
        if (c.id === selectedCustomerForHistory.id) {
          if (!c.installments) return c;
          
          const updatedInstallments = c.installments.map((inst: any) => {
            if (inst.id === postponeForm.installmentId) {
              changedInstallment = { ...inst, dueDate: postponeForm.newDate };
              return changedInstallment;
            }
            return inst;
          });
          
          updatedInstallments.sort((a: any, b: any) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
          const finalC = { ...c, installments: updatedInstallments };
          updatedSelectedCustomer = finalC;
          return finalC;
        }
        return c;
      });
    });

    if (isHistoryModalOpen) {
      setSelectedCustomerForHistory(updatedSelectedCustomer);
    }
    setIsPostponeModalOpen(false);

    if (postponeForm.notifyCustomer && updatedSelectedCustomer.email && changedInstallment) {
      let html = `
        <h2 style="color: #ea580c; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 24px;">Taksit Erteleme Bilgilendirmesi</h2>
        <p style="margin-bottom: 24px;">Sayın <b>${updatedSelectedCustomer.name || updatedSelectedCustomer.companyName}</b>,<br>Aşağıdaki taksitinizin vade tarihi talebiniz/onayınız doğrultusunda ötelenmiştir.</p>
        <div style="background-color: #fff7ed; border: 1px solid #ffedd5; border-radius: 8px; overflow: hidden; margin-bottom: 24px;">
        <table style="width: 100%; border-collapse: collapse;">
            <thead>
                <tr style="background-color: #ffedd5; color: #9a3412; text-align: left; font-size: 14px;">
                    <th style="padding: 12px 16px; border-bottom: 1px solid #fed7aa; font-weight: 600;">Açıklama</th>
                    <th style="padding: 12px 16px; border-bottom: 1px solid #fed7aa; font-weight: 600;">Eski Vade</th>
                    <th style="padding: 12px 16px; border-bottom: 1px solid #fed7aa; font-weight: 600;">Yeni Vade</th>
                    <th style="padding: 12px 16px; border-bottom: 1px solid #fed7aa; font-weight: 600; text-align: right;">Tutar</th>
                </tr>
            </thead>
            <tbody style="background-color: #ffffff;">
                <tr style="font-size: 14px;">
                    <td style="padding: 12px 16px; color: #111827; font-weight: 500;">${changedInstallment.description || '-'}</td>
                    <td style="padding: 12px 16px; color: #6b7280; text-decoration: line-through;">${new Date(postponeForm.oldDate).toLocaleDateString('tr-TR')}</td>
                    <td style="padding: 12px 16px; color: #ea580c; font-weight: 700;">${new Date(changedInstallment.dueDate).toLocaleDateString('tr-TR')}</td>
                    <td style="padding: 12px 16px; color: #111827; font-weight: 700; text-align: right;">${parseFloat(changedInstallment.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</td>
                </tr>
            </tbody>
        </table>
        </div>
        <p style="margin-bottom: 0;">İyi çalışmalar dileriz.</p>
      `;

      const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
      fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
        body: JSON.stringify({
          to: updatedSelectedCustomer.email,
          subject: 'Taksit Erteleme Bilgilendirmesi',
          html: html
        })
      }).catch(console.error);
    }
  };

  const handleSavePayment = (e: React.FormEvent) => {
    let newlyGeneratedInstallments: any[] = [];
    e.preventDefault();
    if (!selectedCustomerForHistory) return;
    
    const newTransaction: CustomerTransaction = {
      id: Math.random().toString(36).substr(2, 9),
      customerId: selectedCustomerForHistory.id,
      date: paymentForm.date || new Date().toISOString().split('T')[0],
      type: paymentForm.type,
      amount: paymentForm.type === 'Tahsilat' ? -Math.abs(paymentForm.amount) : Math.abs(paymentForm.amount),
      description: paymentForm.description
    };

    setTransactions((prev: any) => [...(prev || []), newTransaction]);

    if (paymentForm.type !== 'Borçlandırma') {
      const newCashTx = {
        id: Math.random().toString(36).substr(2, 9),
        date: newTransaction.date,
        type: paymentForm.type === 'Tahsilat' ? 'Gelir' : 'Gider',
        category: paymentForm.type === 'Tahsilat' ? 'Cari Tahsilat' : 'Cari Ödeme',
        amount: Math.abs(paymentForm.amount),
        description: paymentForm.description + ' (' + (selectedCustomerForHistory.companyName || selectedCustomerForHistory.name) + ')',
        customerId: selectedCustomerForHistory.id
      };
      setCashTransactions((prev: any) => [...(prev || []), newCashTx]);
    }

    let updatedSelectedCustomer = { ...selectedCustomerForHistory };

    setCustomers((prev: any) => {
      return (prev || []).map((c: any) => {
        if (c.id === selectedCustomerForHistory.id) {
          let updatedInstallments = c.installments;
          if (paymentForm.installmentIds && updatedInstallments) {
            const totalTargetAmount = updatedInstallments
              .filter((inst: any) => paymentForm.installmentIds.includes(inst.id))
              .reduce((sum: number, inst: any) => sum + inst.amount, 0);

            if (paymentForm.amount < totalTargetAmount) {
              let remainingPayment = paymentForm.amount;
              const newInstallmentsToAdd: any[] = [];

              updatedInstallments = updatedInstallments.map((inst: any) => {
                if (paymentForm.installmentIds.includes(inst.id)) {
                   if (remainingPayment >= inst.amount) {
                      remainingPayment -= inst.amount;
                      return { ...inst, isPaid: true, paidDate: new Date().toISOString() };
                   } else if (remainingPayment > 0) {
                      const paidAmount = remainingPayment;
                      const leftover = inst.amount - paidAmount;
                      remainingPayment = 0;
                      
                      newInstallmentsToAdd.push({
                        ...inst,
                        id: Math.random().toString(36).substr(2, 9),
                        amount: leftover,
                        description: inst.description + ' (Kalan)',
                        isPaid: false,
                        paidDate: undefined
                      });

                      return { ...inst, amount: paidAmount, isPaid: true, paidDate: new Date().toISOString() };
                   } else {
                      return inst;
                   }
                }
                return inst;
              });

              if (newInstallmentsToAdd.length > 0) {
                 newlyGeneratedInstallments.push(...newInstallmentsToAdd);
                 updatedInstallments.push(...newInstallmentsToAdd);
                 updatedInstallments.sort((a: any, b: any) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
              }
            } else {
              updatedInstallments = updatedInstallments.map((inst: any) => 
                paymentForm.installmentIds.includes(inst.id) ? { ...inst, isPaid: true, paidDate: new Date().toISOString() } : inst
              );
            }
          } else if (paymentForm.installmentId && updatedInstallments) {
            const targetInst = updatedInstallments.find((i: any) => i.id === paymentForm.installmentId);
            if (targetInst && paymentForm.amount < targetInst.amount) {
              const paidAmount = paymentForm.amount;
              const remainingAmount = targetInst.amount - paidAmount;
              
              updatedInstallments = updatedInstallments.map((inst: any) => 
                inst.id === paymentForm.installmentId ? { ...inst, amount: paidAmount, isPaid: true, paidDate: new Date().toISOString() } : inst
              );
              
              const newSplit = {
                ...targetInst,
                id: Math.random().toString(36).substr(2, 9),
                amount: remainingAmount,
                description: targetInst.description + ' (Kalan)',
                isPaid: false,
                paidDate: undefined
              };
              updatedInstallments.push(newSplit);
              newlyGeneratedInstallments.push(newSplit);
              
              updatedInstallments.sort((a: any, b: any) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
            } else {
              updatedInstallments = updatedInstallments.map((inst: any) => 
                inst.id === paymentForm.installmentId ? { ...inst, isPaid: true, paidDate: new Date().toISOString() } : inst
              );
            }
          }
          const finalC = { ...c, balance: c.balance + newTransaction.amount, installments: updatedInstallments };
          updatedSelectedCustomer = finalC;
          return finalC;
        }
        return c;
      });
    });
    
    // Update the selected customer reference inside the modal if it's open
    if (isHistoryModalOpen) {
      setSelectedCustomerForHistory(updatedSelectedCustomer);
    }
    
    
    // Send email notification for partial payments
    if (newlyGeneratedInstallments.length > 0 && paymentForm.notifyCustomer && updatedSelectedCustomer.email) {
      let html = `
        <h2 style="color: #4f46e5; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 24px;">Kısmi Ödeme & Yeni Taksit Bilgilendirmesi</h2>
        <p style="margin-bottom: 24px;">Sayın <b>${updatedSelectedCustomer.name || updatedSelectedCustomer.companyName}</b>,<br>Yapmış olduğunuz kısmi ödeme (<b>${Math.abs(paymentForm.amount).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</b>) başarıyla alınmıştır. Eksik kalan ödeme tutarı için aşağıdaki şekilde yeni bir ara taksit planı oluşturulmuştur.</p>
        <div style="background-color: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden; margin-bottom: 24px;">
        <table style="width: 100%; border-collapse: collapse;">
            <thead>
                <tr style="background-color: #e5e7eb; color: #374151; text-align: left; font-size: 14px;">
                    <th style="padding: 12px 16px; border-bottom: 1px solid #d1d5db; font-weight: 600;">Açıklama</th>
                    <th style="padding: 12px 16px; border-bottom: 1px solid #d1d5db; font-weight: 600;">Vade Tarihi</th>
                    <th style="padding: 12px 16px; border-bottom: 1px solid #d1d5db; font-weight: 600; text-align: right;">Kalan Tutar</th>
                </tr>
            </thead>
            <tbody style="background-color: #ffffff;">
      `;
      
      newlyGeneratedInstallments.forEach((p, index) => {
          const borderBottom = index !== newlyGeneratedInstallments.length - 1 ? 'border-bottom: 1px solid #f3f4f6;' : '';
          const formattedDate = new Date(p.dueDate).toLocaleDateString('tr-TR');
          const formattedAmount = parseFloat(p.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 });
          html += `
              <tr style="font-size: 14px;">
                  <td style="padding: 12px 16px; ${borderBottom} color: #111827; font-weight: 500;">${p.description || '-'}</td>
                  <td style="padding: 12px 16px; ${borderBottom} color: #4b5563; font-family: monospace;">${formattedDate}</td>
                  <td style="padding: 12px 16px; ${borderBottom} color: #4f46e5; font-weight: 700; text-align: right;">${formattedAmount} ₺</td>
              </tr>
          `;
      });
      html += `
              </tbody>
          </table>
          </div>
          <p style="margin-bottom: 0;">Bizi tercih ettiğiniz için teşekkür ederiz.</p>
      `;

      const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
      fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
        body: JSON.stringify({
          to: updatedSelectedCustomer.email,
          subject: 'Kısmi Ödeme Bilgilendirmesi',
          html: html
        })
      }).catch(console.error);
    }
    
    setIsPaymentModalOpen(false);

    setSelectedInstallmentIds([]);
    
    // Auto print receipt if Tahsilat/Ödeme
    if (paymentForm.type === 'Tahsilat' || paymentForm.type === 'Ödeme') {
        printPaymentReceipt(newTransaction, updatedSelectedCustomer);
    }
  };

  const handleDeleteTransaction = (tx: CustomerTransaction) => {
    if (!window.confirm("Bu işlemi silmek istediğinize emin misiniz? Bakiye otomatik güncellenecektir.")) return;

    if (customers && setCustomers) {
      const customer = customers.find(c => c.id === tx.customerId);
      if (customer) {
        setCustomers((prev: any) => (prev || []).map(c => c.id === customer.id ? {...c, balance: c.balance - tx.amount} : c));
        
        if (isHistoryModalOpen && selectedCustomerForHistory?.id === customer.id) {
          setSelectedCustomerForHistory({...customer, balance: customer.balance - tx.amount});
        }
      }
    }

    if ((tx.type === 'Tahsilat' || tx.type === 'Ödeme') && cashTransactions && setCashTransactions) {
      const relatedCTx = cashTransactions.find(c => 
           c.customerId === tx.customerId && 
           c.date === tx.date && 
           c.amount === Math.abs(tx.amount) &&
           c.description.startsWith(tx.description || '')
      );
      if (relatedCTx) {
          setCashTransactions((prev: any) => (prev || []).filter(c => c.id !== relatedCTx.id));
      }
    }

    if (setTransactions) {
      setTransactions((prev: any) => (prev || []).filter(t => t.id !== tx.id));
    }
    toast.success('İşlem başarıyla silindi ve bakiye güncellendi.');
  };

  const handleEditTransactionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTransaction) return;

    const oldTx = transactions.find(t => t.id === editingTransaction.id);
    if (!oldTx) return;

    let newAmount = Math.abs(Number(editingTransactionForm.amount) || 0);
    const newType = editingTransactionForm.type || oldTx.type;
    if (newType === 'Tahsilat' || newType === 'Alış') newAmount = -Math.abs(newAmount);

    if (customers && setCustomers) {
      const customer = customers.find(c => c.id === oldTx.customerId);
      if (customer) {
        const newBalance = customer.balance - oldTx.amount + newAmount;
        setCustomers((prev: any) => (prev || []).map(c => c.id === customer.id ? {...c, balance: newBalance} : c));
        
        if (isHistoryModalOpen && selectedCustomerForHistory?.id === customer.id) {
          setSelectedCustomerForHistory({...customer, balance: newBalance});
        }
      }
    }

    if ((oldTx.type === 'Tahsilat' || oldTx.type === 'Ödeme') && cashTransactions && setCashTransactions) {
      const relatedCTx = cashTransactions.find(c => 
           c.customerId === oldTx.customerId && 
           c.date === oldTx.date && 
           c.amount === Math.abs(oldTx.amount) &&
           c.description.startsWith(oldTx.description || '')
      );
      if (relatedCTx) {
         setCashTransactions((prev: any) => (prev || []).map(c => c.id === relatedCTx.id ? { 
           ...c, 
           type: newType === 'Tahsilat' ? 'Gelir' : 'Gider',
           category: newType === 'Tahsilat' ? 'Cari Tahsilat' : 'Cari Ödeme',
           amount: Math.abs(newAmount), 
           description: (editingTransactionForm.description || '') + ' (' + ((customers.find(cx => cx.id === oldTx.customerId))?.companyName || '') + ')' ,
           date: editingTransactionForm.date || oldTx.date
         } : c));
      } else if (newType === 'Tahsilat' || newType === 'Ödeme') {
         // Create it if missed
         setCashTransactions((prev: any) => [...(prev || []), {
            id: Math.random().toString(36).substr(2, 9),
            date: editingTransactionForm.date || oldTx.date,
            type: newType === 'Tahsilat' ? 'Gelir' : 'Gider',
            category: newType === 'Tahsilat' ? 'Cari Tahsilat' : 'Cari Ödeme',
            amount: Math.abs(newAmount),
            description: (editingTransactionForm.description || '') + ' (' + ((customers.find(cx => cx.id === oldTx.customerId))?.companyName || '') + ')',
            customerId: oldTx.customerId
         }]);
      }
    }

    if (setTransactions) {
      setTransactions((prev: any) => (prev || []).map(t => t.id === oldTx.id ? { 
        ...t, 
        ...editingTransactionForm, 
        amount: newAmount 
      } : t));
    }
    
    setEditingTransaction(null);
    toast.success('İşlem başarıyla güncellendi.');
  };

  const [printEkstreModalOpen, setPrintEkstreModalOpen] = useState(false);
  const [printListModalOpen, setPrintListModalOpen] = useState(false);
  const [printListOnlySelected, setPrintListOnlySelected] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const printCustomerHistory = (_customer: Customer) => {
    setPrintEkstreModalOpen(true);
  };

  const buildCariListBodyHtml = (list: Customer[]) => {
    const accent = store.settings?.invoiceTemplate_color || '#065f46';
    const companyName = store.settings?.companyName || store.settings?.printer_header_text || 'Esila Ticari';
    const tabTitle =
      activeTab === 'Satıcı'
        ? 'Tedarikçiler (Satıcı)'
        : activeTab === 'Alıcı'
          ? 'Müşteriler (Alıcı)'
          : 'Tüm Cariler';
    const totalReceivable = list.reduce((sum, c) => sum + (Number(c.balance) > 0 ? Number(c.balance) : 0), 0);
    const totalPayable = list.reduce((sum, c) => sum + (Number(c.balance) < 0 ? Math.abs(Number(c.balance)) : 0), 0);
    const netBalance = list.reduce((sum, c) => sum + (Number(c.balance) || 0), 0);

    const rowsHtml =
      list.length === 0
        ? `<tr><td colspan="7" style="padding: 18px; text-align: center; color: #6b7280; border: 1px solid #e5e7eb;">Listelenecek cari hesap kaydı bulunamadı.</td></tr>`
        : list
            .map((c, idx) => {
              const bal = Number(c.balance) || 0;
              const balColor = bal > 0 ? '#047857' : bal < 0 ? '#b91c1c' : '#374151';
              const location = c.city ? `${c.city}${c.district ? ` / ${c.district}` : ''}` : c.address || '-';
              const contact = [c.phone, c.email].filter(Boolean).map(escapeHtml).join('<br/>') || '-';
              return `
                <tr style="background: ${idx % 2 === 1 ? '#f9fafb' : '#ffffff'};">
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb; text-align: center; color: #6b7280;">${idx + 1}</td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb;">${escapeHtml(c.customerType || '-')}</td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb;">
                    <div style="font-weight: 600; color: #111827;">${escapeHtml(c.companyName || c.name || '-')}</div>
                    ${c.companyName && c.name ? `<div style="font-size: 10px; color: #6b7280;">${escapeHtml(c.name)}</div>` : ''}
                  </td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb; font-family: monospace; font-size: 11px;">${escapeHtml(c.taxNumber || '-')}</td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb; font-size: 11px;">${contact}</td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb; font-size: 11px;">${escapeHtml(location)}</td>
                  <td style="padding: 7px 8px; border: 1px solid #e5e7eb; text-align: right; font-weight: 700; color: ${balColor}; white-space: nowrap;">
                    ${escapeHtml(bal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺
                  </td>
                </tr>
              `;
            })
            .join('');

    return `
      <div style="padding: 24px; background: #ffffff; color: #111827; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 14px; margin-bottom: 16px;">
          <div>
            <h1 style="margin: 0; font-size: 22px; font-weight: 800; color: ${escapeHtml(accent)};">CARİ HESAPLAR LİSTESİ</h1>
            <div style="margin-top: 4px; font-size: 12px; color: #4b5563;">Kategori: <strong>${escapeHtml(tabTitle)}</strong>${searchTerm ? ` • Arama: "${escapeHtml(searchTerm)}"` : ''}</div>
            <div style="margin-top: 2px; font-size: 11px; color: #6b7280;">Çıktı Tarihi: ${escapeHtml(new Date().toLocaleString('tr-TR'))}</div>
          </div>
          <div style="text-align: right;">
            ${store.settings?.companyLogo ? `<img src="${escapeHtml(store.settings.companyLogo)}" alt="Logo" style="max-height: 48px; max-width: 160px; object-fit: contain; margin-bottom: 4px;" />` : ''}
            <div style="font-size: 14px; font-weight: 700; color: #111827;">${escapeHtml(companyName)}</div>
            ${store.settings?.taxNumber ? `<div style="font-size: 11px; color: #6b7280;">VKN: ${escapeHtml(store.settings.taxNumber)}</div>` : ''}
          </div>
        </div>

        <div style="display: flex; gap: 10px; margin-bottom: 16px;">
          <div style="flex: 1; padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f9fafb;">
            <div style="font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600;">Toplam Cari</div>
            <div style="font-size: 17px; font-weight: 700; color: #111827; margin-top: 2px;">${list.length}</div>
          </div>
          <div style="flex: 1; padding: 10px 12px; border: 1px solid #a7f3d0; border-radius: 8px; background: #ecfdf5;">
            <div style="font-size: 10px; text-transform: uppercase; color: #065f46; font-weight: 600;">Toplam Alacak (Borçlu Cariler)</div>
            <div style="font-size: 17px; font-weight: 700; color: #047857; margin-top: 2px;">${escapeHtml(totalReceivable.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺</div>
          </div>
          <div style="flex: 1; padding: 10px 12px; border: 1px solid #fecaca; border-radius: 8px; background: #fef2f2;">
            <div style="font-size: 10px; text-transform: uppercase; color: #991b1b; font-weight: 600;">Toplam Borç (Alacaklı Cariler)</div>
            <div style="font-size: 17px; font-weight: 700; color: #b91c1c; margin-top: 2px;">${escapeHtml(totalPayable.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺</div>
          </div>
          <div style="flex: 1; padding: 10px 12px; border: 1px solid #bfdbfe; border-radius: 8px; background: #eff6ff;">
            <div style="font-size: 10px; text-transform: uppercase; color: #1e40af; font-weight: 600;">Net Bakiye</div>
            <div style="font-size: 17px; font-weight: 700; color: ${netBalance >= 0 ? '#1d4ed8' : '#b91c1c'}; margin-top: 2px;">${escapeHtml(netBalance.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺</div>
          </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead>
            <tr style="background: ${escapeHtml(accent)}; color: #ffffff;">
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: center; width: 38px;">#</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 65px;">Tür</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: left;">Cari Adı / Ünvan</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 105px;">VKN / TCKN</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 175px;">İletişim</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 130px;">İl / İlçe</th>
              <th style="padding: 8px; border: 1px solid ${escapeHtml(accent)}; text-align: right; width: 115px;">Bakiye</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background: #f3f4f6; font-weight: 700;">
              <td colspan="6" style="padding: 9px 10px; border: 1px solid #d1d5db; text-align: right;">GENEL NET BAKİYE (${list.length} Cari):</td>
              <td style="padding: 9px 10px; border: 1px solid #d1d5db; text-align: right; color: ${netBalance >= 0 ? '#047857' : '#b91c1c'}; white-space: nowrap;">
                ${escapeHtml(netBalance.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  };

  const getPrintableCustomerList = () => {
    if (printListOnlySelected && selectedCustomerIds.length > 0) {
      return filteredCustomers.filter((c) => selectedCustomerIds.includes(c.id));
    }
    return filteredCustomers;
  };

  const handlePrintCariList = async () => {
    const list = getPrintableCustomerList();
    if (list.length === 0) {
      toast.error('Yazdırılacak cari hesap bulunamadı.');
      return;
    }
    const bodyHtml = buildCariListBodyHtml(list);
    await printHtmlDocument(wrapPrintableHtml('Cari Hesaplar Listesi', bodyHtml, 'landscape'));
  };

  const handleDownloadCariListPDF = async () => {
    const list = getPrintableCustomerList();
    if (list.length === 0) {
      toast.error('PDF oluşturulacak cari hesap bulunamadı.');
      return;
    }
    setIsExportingPdf(true);
    const toastId = toast.loading('Cari Hesaplar PDF hazırlanıyor...');
    try {
      const bodyHtml = buildCariListBodyHtml(list);
      const dateStr = new Date().toISOString().slice(0, 10);
      await downloadHtmlAsPdf(bodyHtml, `Cari_Hesaplar_${dateStr}.pdf`, 'landscape');
      toast.success('PDF başarıyla indirildi.', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error('PDF oluşturulurken hata oluştu.', { id: toastId });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const buildEkstreBodyHtml = (customer: Customer, txList: CustomerTransaction[]) => {
    const accent = store.settings?.invoiceTemplate_color || '#1f2937';
    const companyName = store.settings?.companyName || store.settings?.printer_header_text || 'Esila Ticari';
    const totalDebit = txList
      .filter((tx) => tx.type === 'Satış' || tx.type === 'Alış' || tx.type === 'Borçlandırma' || tx.type === 'Devir')
      .reduce((s, tx) => s + Math.abs(Number(tx.amount) || 0), 0);
    const totalCredit = txList
      .filter((tx) => tx.type === 'Tahsilat' || tx.type === 'Ödeme')
      .reduce((s, tx) => s + Math.abs(Number(tx.amount) || 0), 0);

    const filterNote =
      historyDateStart || historyDateEnd || historyTypeFilter !== 'all'
        ? `Filtre: ${historyDateStart || '...'} - ${historyDateEnd || '...'}${historyTypeFilter !== 'all' ? ` • İşlem: ${historyTypeFilter}` : ''}`
        : '';

    const rowsHtml =
      txList.length === 0
        ? `<tr><td colspan="4" style="padding: 18px; text-align: center; color: #6b7280; border: 1px solid #e5e7eb;">Kayıtlı hesap hareketi bulunmuyor.</td></tr>`
        : txList
            .map((tx, idx) => {
              const isDebit = tx.type === 'Satış' || tx.type === 'Alış' || tx.type === 'Borçlandırma';
              const amtColor = isDebit ? '#b91c1c' : '#047857';
              return `
                <tr style="background: ${idx % 2 === 1 ? '#f9fafb' : '#ffffff'};">
                  <td style="padding: 8px 10px; border: 1px solid #e5e7eb; white-space: nowrap; color: #374151;">${escapeHtml(new Date(tx.date).toLocaleDateString('tr-TR'))}</td>
                  <td style="padding: 8px 10px; border: 1px solid #e5e7eb; font-weight: 600; color: ${amtColor};">${escapeHtml(tx.type)}</td>
                  <td style="padding: 8px 10px; border: 1px solid #e5e7eb; color: #1f2937;">${escapeHtml(tx.description || '-')}</td>
                  <td style="padding: 8px 10px; border: 1px solid #e5e7eb; text-align: right; font-weight: 700; color: ${amtColor}; white-space: nowrap;">
                    ${escapeHtml((Number(tx.amount) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺
                  </td>
                </tr>
              `;
            })
            .join('');

    const bal = Number(customer.balance) || 0;
    return `
      <div style="padding: 28px; background: #ffffff; color: #111827; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${escapeHtml(accent)}; padding-bottom: 16px; margin-bottom: 20px;">
          <div>
            <h1 style="margin: 0; font-size: 24px; font-weight: 800; color: ${escapeHtml(accent)};">CARİ HESAP EKSTRESİ</h1>
            <div style="margin-top: 6px; font-size: 16px; font-weight: 700; color: #111827;">${escapeHtml(customer.companyName || customer.name)}</div>
            <div style="margin-top: 2px; font-size: 12px; color: #4b5563;">Vergi D. / No: ${escapeHtml(customer.taxOffice || '-')} / ${escapeHtml(customer.taxNumber || '-')}</div>
            <div style="margin-top: 4px; font-size: 11px; color: #6b7280;">Çıktı Tarihi: ${escapeHtml(new Date().toLocaleString('tr-TR'))}</div>
            ${filterNote ? `<div style="margin-top: 2px; font-size: 11px; color: #4b5563;">${escapeHtml(filterNote)}</div>` : ''}
          </div>
          <div style="text-align: right;">
            ${store.settings?.companyLogo ? `<img src="${escapeHtml(store.settings.companyLogo)}" alt="Logo" style="max-height: 56px; max-width: 170px; object-fit: contain; margin-bottom: 6px;" />` : ''}
            <div style="font-size: 15px; font-weight: 700; color: ${escapeHtml(accent)};">${escapeHtml(companyName)}</div>
            ${store.settings?.phone ? `<div style="font-size: 11px; color: #6b7280;">Tel: ${escapeHtml(store.settings.phone)}</div>` : ''}
          </div>
        </div>

        <div style="display: flex; gap: 14px; margin-bottom: 20px;">
          <div style="flex: 1; padding: 12px 14px; border: 1px solid #d1d5db; border-radius: 8px; background: #f9fafb;">
            <div style="font-size: 11px; font-weight: 600; color: #6b7280;">Müşteri / Firma Yetkilisi</div>
            <div style="font-size: 15px; font-weight: 700; color: #111827; margin-top: 3px;">${escapeHtml(customer.name || '-')}</div>
            <div style="font-size: 12px; color: #4b5563; margin-top: 2px;">${escapeHtml(customer.phone || '')}${customer.email ? ` • ${escapeHtml(customer.email)}` : ''}</div>
          </div>
          <div style="flex: 1; padding: 12px 14px; border: 1px solid #bfdbfe; border-radius: 8px; background: #eff6ff;">
            <div style="font-size: 11px; font-weight: 700; color: #1e40af;">Güncel Bakiye</div>
            <div style="font-size: 20px; font-weight: 800; color: ${bal >= 0 ? '#047857' : '#b91c1c'}; margin-top: 2px;">
              ${escapeHtml(bal.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} ₺
            </div>
            <div style="font-size: 11px; color: #1d4ed8; margin-top: 2px;">
              ${bal >= 0 ? 'Müşteri Borçludur' : 'Firmamız Borçludur (Fazla Tahsilat)'}
            </div>
          </div>
        </div>

        <div style="margin-bottom: 8px; font-size: 14px; font-weight: 700; color: ${escapeHtml(accent)};">Hesap Hareketleri (${txList.length} kayıt)</div>
        <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
          <thead>
            <tr style="background: ${escapeHtml(accent)}; color: #ffffff;">
              <th style="padding: 9px 10px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 100px;">Tarih</th>
              <th style="padding: 9px 10px; border: 1px solid ${escapeHtml(accent)}; text-align: left; width: 110px;">İşlem Tipi</th>
              <th style="padding: 9px 10px; border: 1px solid ${escapeHtml(accent)}; text-align: left;">Açıklama</th>
              <th style="padding: 9px 10px; border: 1px solid ${escapeHtml(accent)}; text-align: right; width: 125px;">Tutar</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background: #f3f4f6; font-weight: 700;">
              <td colspan="3" style="padding: 9px 10px; border: 1px solid #d1d5db; text-align: right;">Toplam Borçlandırma / Tahsilat Özeti:</td>
              <td style="padding: 9px 10px; border: 1px solid #d1d5db; text-align: right; white-space: nowrap;">
                +${escapeHtml(totalDebit.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} / -${escapeHtml(totalCredit.toLocaleString('tr-TR', { minimumFractionDigits: 2 }))} ₺
              </td>
            </tr>
          </tfoot>
        </table>

        <div style="display: flex; justify-content: space-between; margin-top: 48px; padding: 0 24px;">
          <div style="text-align: center;">
            <div style="width: 180px; border-top: 1px solid #374151; margin-bottom: 6px;"></div>
            <div style="font-size: 12px; color: #374151;">Müşteri Kaşe / İmza</div>
          </div>
          <div style="text-align: center;">
            <div style="width: 180px; border-top: 1px solid #374151; margin-bottom: 6px;"></div>
            <div style="font-size: 12px; color: #374151;">Firma Yetkilisi İmza</div>
          </div>
        </div>
      </div>
    `;
  };

  const handlePrintEkstre = async () => {
    if (!selectedCustomerForHistory) return;
    const bodyHtml = buildEkstreBodyHtml(selectedCustomerForHistory, customerHistoryTransactions);
    await printHtmlDocument(
      wrapPrintableHtml(
        `Cari Ekstre - ${selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}`,
        bodyHtml,
        'portrait'
      )
    );
  };

  const downloadEkstrePDF = async () => {
    if (!selectedCustomerForHistory) return;
    setIsExportingPdf(true);
    const toastId = toast.loading("PDF hazırlanıyor...");
    try {
      const bodyHtml = buildEkstreBodyHtml(selectedCustomerForHistory, customerHistoryTransactions);
      const safeName = (selectedCustomerForHistory.companyName || selectedCustomerForHistory.name || 'Cari')
        .replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ_-]+/g, '_')
        .slice(0, 60);
      await downloadHtmlAsPdf(bodyHtml, `Cari_Ekstre_${safeName}.pdf`, 'portrait');
      toast.success("PDF başarıyla indirildi.", { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error("PDF oluşturulurken hata oluştu.", { id: toastId });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const fileInputRefHistory = useRef<HTMLInputElement>(null);

  const importHistoryFromExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedCustomerForHistory) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<any>(worksheet);

        // Güvenlik Kontrolü: Kod parçacığı veya Link içeriyorsa reddet
        const securityRegex = /(<script|javascript:|onload=|onerror=|<\?php|<iframe|<object|<embed|<applet|<html|<body|https?:\/\/[^\s]+|www\.[^\s]+|<a\s+href=)/i;
        let hasMaliciousContent = false;
        for (const row of jsonData) {
           for (const key in (row as any)) {
              const val = String(row[key] || '');
              if (securityRegex.test(val)) {
                 hasMaliciousContent = true;
                 break;
              }
           }
           if (hasMaliciousContent) break;
        }

        if (hasMaliciousContent) {
           alert("Hata: Yüklemeye çalıştığınız Excel dosyasında güvenlik riski taşıyan kod parçacıkları veya linkler (http://, https://, www., vb.) tespit edildi. Lütfen dosyanızı temizleyip tekrar deneyin.");
           return;
        }


        let successCount = 0;
        let totalAmountChange = 0;
        
        const newTransactions = jsonData.map(row => {
          let dateStr = row['Tarih'] || row['TARIH'] || row['Date'] || row['DATE'] || row['tarih'];
          const typeStr = row['İşlem Tipi'] || row['ISLEM TIPI'] || row['Type'] || row['TYPE'] || row['tip'] || row['TİP'];
          const descStr = row['Açıklama'] || row['ACIKLAMA'] || row['Description'] || row['DESCRIPTION'] || row['açıklama'];
          const amountStr = row['Tutar'] || row['TUTAR'] || row['Amount'] || row['AMOUNT'] || row['tutar'];

          if(dateStr === 'GENEL TOPLAM / BAKİYE') return null; // Skip summary row
          if(!dateStr || !typeStr || amountStr === undefined) return null;
          
          let amount = parseFloat(String(amountStr).replace(',', '.'));
          if(isNaN(amount)) return null;

          let dateVal;
          if (typeof dateStr === 'number') {
            const dateObj = new Date(Math.round((dateStr - 25569) * 86400 * 1000));
            dateVal = new Date(dateObj.getTime() + dateObj.getTimezoneOffset() * 60000).toISOString().split('T')[0];
          } else {
             dateVal = String(dateStr);
          }

          successCount++;
          totalAmountChange += amount;
          return {
             id: `TR-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
             customerId: selectedCustomerForHistory.id,
             date: dateVal,
             type: typeStr,
             description: descStr || '',
             amount: amount,
          };
        }).filter(Boolean) as CustomerTransaction[];

        if(newTransactions.length > 0) {
            setTransactions((prev: any) => [...(prev || []), ...newTransactions]);
            
            // Update customer balance
            setCustomers((prev: any) => (prev || []).map(c => {
               if (c.id === selectedCustomerForHistory.id) {
                 const updated = { ...c, balance: c.balance + totalAmountChange };
                 setSelectedCustomerForHistory(updated);
                 return updated;
               }
               return c;
            }));
            
            toast.success(`${successCount} adet işlem başarıyla içeri aktarıldı.`);
        } else {
            toast.error('İçeri aktarılacak geçerli veri bulunamadı.');
        }
      } catch (error) {
        console.error(error);
        toast.error('Excel dosyası okunurken bir hata oluştu.');
      }
    };
    reader.readAsArrayBuffer(file);
    // Reset file input
    if (fileInputRefHistory.current) {
        fileInputRefHistory.current.value = '';
    }
  };

  const downloadHistoryExcel = (customer: Customer) => {
    const customerTransactions = transactions.filter(t => t.customerId === customer.id);
    
    // Sort transactions by date (optional, but good practice)
    const sortedTransactions = customerTransactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const exportData = sortedTransactions.map(t => ({
      'Tarih': t.date,
      'İşlem Tipi': t.type as string,
      'Açıklama': t.description,
      'Tutar': t.amount,
      'Kasa/Banka': ''
    }));

    // Add current balance as the last row for summary
    exportData.push({
      'Tarih': 'GENEL TOPLAM / BAKİYE',
      'İşlem Tipi': '',
      'Açıklama': '',
      'Tutar': customer.balance,
      'Kasa/Banka': ''
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Hareketler");
    
    // Auto-size columns slightly
    const wscols = [
      {wch: 15}, // Tarih
      {wch: 15}, // İşlem Tipi
      {wch: 40}, // Açıklama
      {wch: 15}, // Tutar
      {wch: 20}  // Kasa/Banka
    ];
    ws['!cols'] = wscols;

    XLSX.writeFile(wb, `${customer.name.replace(/\s+/g, '_')}_Hareketler.xlsx`);
  };

  const sendHistoryEmail = async (customer: Customer) => {
    if (!customer.email) {
      toast.error("Bu carinin e-posta adresi kayıtlı değil.");
      return;
    }
    const subject = `Cari Hesap Ekstresi - ${store.settings.companyName || customer.companyName || customer.name}`;
    
    // Şablon yükleme veya varsayılan
    const templateRaw = store.settings.email_template_customer || defaultTemplates.customer_statement;
    const body = parseEmailTemplate(templateRaw, {
      MUSTERI_ADI: customer.companyName || customer.name || '',
      BAKIYE: (customer.balance || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' }),
      FIRMA_ADI: store.settings.companyName || '',
      FIRMA_TELEFON: store.settings.phone || '',
      FIRMA_MAIL: store.settings.email || '',
      FIRMA_ADRES: store.settings.address || '',
      FIRMA_VERGI_DAIRESI: store.settings.taxOffice || '',
      FIRMA_VKN: store.settings.taxNumber || '',
      TARIH: new Date().toLocaleDateString('tr-TR')
    });
    
    const promise = fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: customer.email, subject, html: body })
    }).then(async res => {
      if (!res.ok) {
         try {
           const errData = await res.json();
           if (errData.error) throw new Error(errData.error);
         } catch(e: any) {
           throw new Error(e.message || 'Mail gönderilemedi.');
         }
         throw new Error('Mail gönderilemedi.');
      }
      return res.json();
    });

    toast.promise(promise, {
      loading: 'E-posta gönderiliyor...',
      success: 'E-posta başarıyla gönderildi.',
      error: (err) => err.message || 'Mail gönderimi sırasında hata oluştu.'
    });
  };

  useEffect(() => {
    if (!isModalOpen) return;
    if (cachedProvincesList) {
      setProvinces(cachedProvincesList);
      return;
    }
    import('turkey-neighbourhoods').then(({ getCities, getDistrictsByCityCode }) => {
      const cities = getCities();
      const formattedProvinces: Province[] = cities.map(city => ({
        id: parseInt(city.code, 10),
        name: city.name,
        districts: getDistrictsByCityCode(city.code).map((dName: string, idx: number) => ({
          id: idx + 1,
          name: dName
        }))
      }));
      const sorted = formattedProvinces.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      cachedProvincesList = sorted;
      setProvinces(sorted);
    }).catch(err => {
      console.error("Could not load provinces via turkey-neighbourhoods:", err);
    });
  }, [isModalOpen]);

  useEffect(() => {
    if (formData.city) {
      const selectedProvince = provinces.find(p => p.name === formData.city);
      if (selectedProvince) {
        setDistricts(selectedProvince.districts.sort((a, b) => a.name.localeCompare(b.name, 'tr')));
      } else {
        setDistricts([]);
      }
    } else {
      setDistricts([]);
    }
  }, [formData.city, provinces]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportToExcel = () => {
    const exportData = filteredCustomers.map(c => ({
      'Tür': c.customerType,
      'Cari Tipi': c.type,
      'Ad Soyad / Yetkili': c.name,
      'Firma Unvanı': c.companyName || '',
      'E-Posta': c.email || '',
      'Telefon': c.phone || '',
      'İl': c.city || '',
      'İlçe': c.district || '',
      'Adres': c.address || '',
      'Vergi Dairesi': c.taxOffice || '',
      'Vergi / TC No': c.taxNumber || '',
      'IBAN': c.iban || '',
      'Durum': c.status,
      'Bakiye': c.balance
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Cariler");
    XLSX.writeFile(wb, "cari_listesi.xlsx");
  };

  const importFromExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);

        // Güvenlik Kontrolü: Kod parçacığı veya Link içeriyorsa reddet
        const securityRegex = /(<script|javascript:|onload=|onerror=|<\?php|<iframe|<object|<embed|<applet|<html|<body|https?:\/\/[^\s]+|www\.[^\s]+|<a\s+href=)/i;
        let hasMaliciousContent = false;
        const rowsToValidate = Array.isArray(data) ? data : [];
        for (const row of rowsToValidate) {
           for (const key in row) {
              const val = String(row[key] || '');
              if (securityRegex.test(val)) {
                 hasMaliciousContent = true;
                 break;
              }
           }
           if (hasMaliciousContent) break;
        }

        if (hasMaliciousContent) {
           alert("Hata: Yüklemeye çalıştığınız Excel dosyasında güvenlik riski taşıyan kod parçacıkları veya linkler (http://, https://, www., vb.) tespit edildi. Lütfen dosyanızı temizleyip tekrar deneyin.");
           return;
        }

        
        const newCustomers: Customer[] = data.map((row: any) => ({
          id: Math.random().toString(36).substr(2, 9),
          customerType: (row['Tür'] === 'Tüzel' ? 'Tüzel' : 'Şahıs') as 'Şahıs' | 'Tüzel',
          type: (row['Cari Tipi'] === 'Satıcı' ? 'Satıcı' : 'Alıcı') as 'Alıcı' | 'Satıcı',
          name: row['Ad Soyad / Yetkili']?.toString() || '',
          companyName: row['Firma Unvanı']?.toString() || '',
          email: row['E-Posta']?.toString() || '',
          phone: row['Telefon']?.toString() || '',
          city: row['İl']?.toString() || '',
          district: row['İlçe']?.toString() || '',
          address: row['Adres']?.toString() || '',
          taxOffice: row['Vergi Dairesi']?.toString() || '',
          taxNumber: row['Vergi / TC No']?.toString() || '',
          iban: row['IBAN']?.toString() || '',
          status: (row['Durum'] === 'Pasif' ? 'Pasif' : 'Aktif') as 'Aktif' | 'Pasif',
          balance: Number(row['Bakiye']) || 0
        })).filter((c: any) => c.name || c.companyName);
        
        if (newCustomers.length > 0) {
          setCustomers((prev: any) => [...(prev || []), ...newCustomers]);
          alert(`${newCustomers.length} cari başarıyla eklendi.`);
        }
      } catch (error) {
        console.error("Error importing excel:", error);
        alert("Excel dosyası okunurken bir hata oluştu.");
      }
    };
    reader.readAsBinaryString(file);
    if (fileInputRef.current) {
        fileInputRef.current.value = '';
    }
  };

  const roleLower = String(currentUser?.role || '').trim().toLowerCase();
  const isAdminRole =
    !currentUser ||
    roleLower === 'admin' ||
    roleLower === 'yönetici' ||
    roleLower === 'superadmin' ||
    roleLower === 'süper admin';

  const visibleCustomersByRole = (customers || []).filter((c) => {
    if (!isAdminRole) {
      if (c.assignedUser && String(c.assignedUser) !== String(currentUser?.id)) {
        return false;
      }
    }
    return true;
  });

  const aliciCount = visibleCustomersByRole.filter((c) => (c.type === 'Satıcı' ? 'Satıcı' : 'Alıcı') === 'Alıcı').length;
  const saticiCount = visibleCustomersByRole.filter((c) => (c.type === 'Satıcı' ? 'Satıcı' : 'Alıcı') === 'Satıcı').length;

  const filteredCustomers = visibleCustomersByRole.filter(c => {
    // Filter by normalized type unless viewing Tümü
    const normalizedType = c.type === 'Satıcı' ? 'Satıcı' : 'Alıcı';
    if (activeTab !== 'Tümü' && activeTab !== 'CRM' && normalizedType !== activeTab) {
      return false;
    }

    const searchStr = searchTerm.trim().toLowerCase();
    if (!searchStr) return true;
    const matchName = String(c.name || '').toLowerCase().includes(searchStr);
    const matchTitle = String(c.companyName || '').toLowerCase().includes(searchStr);
    const matchEmail = String(c.email || '').toLowerCase().includes(searchStr);
    const matchPhone = String(c.phone || '').toLowerCase().includes(searchStr);
    const matchTax = String(c.taxNumber || '').toLowerCase().includes(searchStr);
    const matchId = String(c.id || '').toLowerCase().includes(searchStr);
    return matchName || matchTitle || matchEmail || matchPhone || matchTax || matchId;
  }).reverse(); // Sort newest first based on insertion order

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filteredCustomers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedCustomers = itemsPerPage === -1 ? filteredCustomers : filteredCustomers.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, activeTab]);

  useEffect(() => {
    const handleOpenNewCari = () => {
      handleAddNew();
    };
    window.addEventListener('open-new-cari', handleOpenNewCari);
    return () => window.removeEventListener('open-new-cari', handleOpenNewCari);
  }, [store.settings, activeTab]);

  const handleAddNew = () => {
    const nextId = `${store.settings.prefix_customer || 'CAR'}-${store.settings.next_customer_id || 1001}-${Math.random().toString(36).substr(2, 3).toUpperCase()}`;
    const defaultType: 'Alıcı' | 'Satıcı' = activeTab === 'Satıcı' ? 'Satıcı' : 'Alıcı';
    setFormData({ ...INITIAL_FORM, id: nextId, type: defaultType });
    setIsEditing(false);
    setIsModalOpen(true);
  };

  const handleEdit = (customer: Customer) => {
    setFormData({
      ...INITIAL_FORM,
      ...customer,
      type: customer.type === 'Satıcı' ? 'Satıcı' : 'Alıcı',
      customerType: customer.customerType === 'Tüzel' ? 'Tüzel' : 'Şahıs',
      status: customer.status === 'Pasif' ? 'Pasif' : 'Aktif',
    });
    setIsEditing(true);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Bu cariyi silmek istediğinize emin misiniz? (Cariye ait tüm hesap hareketleri ve kasa kayıtları da silinecektir.)')) {
      setCustomers((prev: any) => (prev || []).filter(c => String(c.id) !== String(id)));
      
      // Remove associated transactions
      if (store.transactions) {
          setTransactions((prev: any) => (prev || []).filter(t => String(t.customerId) !== String(id)));
      }
      
      // Remove associated cash transactions
      if (store.cashTransactions) {
          setCashTransactions((prev: any) => (prev || []).filter(ct => String(ct.customerId) !== String(id)));
      }
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedCustomer: Customer = {
      ...formData,
      type: formData.type === 'Satıcı' ? 'Satıcı' : 'Alıcı',
      customerType: formData.customerType === 'Tüzel' ? 'Tüzel' : 'Şahıs',
      status: formData.status === 'Pasif' ? 'Pasif' : 'Aktif',
      balance: Number(formData.balance) || 0,
    };

    if (isEditing) {
      setCustomers((prev: any) => (prev || []).map((c: any) => String(c.id) === String(normalizedCustomer.id) ? normalizedCustomer : c));
      toast.success('Cari başarıyla güncellendi.');
    } else {
      const newCustomer = {
        ...normalizedCustomer,
        id: normalizedCustomer.id || `CAR-${Date.now()}-${Math.random().toString(36).substr(2, 3).toUpperCase()}`,
        assignedUser: normalizedCustomer.assignedUser || currentUser?.id,
      };
      setCustomers((prev: any) => [...(prev || []), newCustomer]);
      store.setSettings({
        ...store.settings,
        next_customer_id: (store.settings.next_customer_id || 1001) + 1
      });
      toast.success('Yeni cari başarıyla kaydedildi.');
    }

    if (activeTab !== 'Tümü' && activeTab !== 'CRM' && normalizedCustomer.type !== activeTab) {
      setActiveTab(normalizedCustomer.type);
    }
    setIsModalOpen(false);
  };

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500">
        <User size={48} className="mb-4 opacity-50" />
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>Cariler modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  const customerHistoryTransactions = selectedCustomerForHistory 
    ? transactions.filter(t => {
        if (t.customerId !== selectedCustomerForHistory.id) return false;
        
        if (historyTypeFilter !== 'all' && t.type !== historyTypeFilter) return false;

        if (historyDateStart && new Date(t.date) < new Date(historyDateStart)) return false;
        
        if (historyDateEnd) {
          const end = new Date(historyDateEnd);
          end.setHours(23, 59, 59, 999);
          if (new Date(t.date) > end) return false;
        }

        return true;
      }).sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()) 
    : [];

  return (
    <div className="relative">
      <div className={printEkstreModalOpen ? "print:hidden space-y-6" : "space-y-6"}>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        
        <h2 className="text-2xl font-bold text-gray-800">Cari Hesaplar</h2>
        {activeView === 'liste' && (
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => {
              setPrintListOnlySelected(selectedCustomerIds.length > 0);
              setPrintListModalOpen(true);
            }}
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg transition-colors font-medium flex items-center gap-2 print:hidden"
            title="Yazdır / PDF"
          >
            <Printer size={18} />
            <span className="hidden sm:inline">Yazdır / PDF</span>
          </button>

          <input type="file" ref={fileInputRef} onChange={importFromExcel} className="hidden" accept=".xlsx, .xls, .csv" />
          {selectedCustomerIds.length > 0 && (
            <div className="relative group z-20">
              <button 
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
              >
                <MoreHorizontal size={18} />
                <span className="hidden sm:inline">Toplu İşlemler ({selectedCustomerIds.length})</span>
                <ChevronDown size={14} />
              </button>
              <div className="absolute right-0 mt-2 w-72 bg-white border border-gray-100 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all flex flex-col overflow-hidden">
                <button 
                  onClick={() => {
                    setBulkWhatsAppMode('ekstre');
                    setIsBulkWhatsAppOpen(true);
                  }}
                  className="px-4 py-3 text-left text-sm hover:bg-emerald-50 flex items-center gap-2 border-b text-gray-700 font-medium"
                >
                  <FileText size={16} className="text-emerald-600" />
                  Toplu WhatsApp Cari Ekstresi
                </button>
                <button 
                  onClick={() => {
                    setBulkWhatsAppMode('hatirlatma');
                    setIsBulkWhatsAppOpen(true);
                  }}
                  className="px-4 py-3 text-left text-sm hover:bg-emerald-50 flex items-center gap-2 border-b text-gray-700 font-medium"
                >
                  <MessageCircle size={16} className="text-green-600" />
                  Toplu WhatsApp Borç Hatırlatması
                </button>
                <button 
                  onClick={() => setIsBulkSMSOpen(true)}
                  className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b text-gray-700"
                >
                  <MessageSquare size={16} className="text-blue-600" />
                  Toplu SMS Gönder
                </button>
                <button 
                  onClick={sendBulkMutabakatSMS}
                  className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b text-gray-700"
                >
                  <CheckCircle size={16} className="text-emerald-600" />
                  Toplu Mutabakat Formu Gönder (SMS)
                </button>
                <button 
                  onClick={sendBulkPaymentReminderSMS}
                  className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700"
                >
                  <CreditCard size={16} className="text-orange-600" />
                  Toplu Ödeme Hatırlatması Gönder (SMS)
                </button>
              </div>
            </div>
          )}
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors"
          >
            <Upload size={18} />
            <span className="hidden sm:inline">İçe Aktar</span>
          </button>
          <button 
            onClick={exportToExcel}
            className="bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 px-4 py-2 rounded-lg flex items-center gap-2 transition-colors"
          >
            <Download size={18} />
            <span className="hidden sm:inline">Dışa Aktar</span>
          </button>
          {canCreate && (
            <button 
              onClick={handleAddNew}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-sm"
            >
              <Plus size={18} />
              <span>Yeni Cari Ekle</span>
            </button>
          )}
        </div>
        )}
      </div>

      {activeView === 'liste' && (
      <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-gray-200">
        <div className="flex flex-wrap space-x-1">
          <button
            onClick={() => setActiveTab('Tümü')}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 ${activeTab === 'Tümü' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
          >
            Tümü ({visibleCustomersByRole.length})
          </button>
          <button
            onClick={() => setActiveTab('Alıcı')}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 ${activeTab === 'Alıcı' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
          >
            Müşteriler (Alıcı) ({aliciCount})
          </button>
          <button
            onClick={() => setActiveTab('Satıcı')}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 ${activeTab === 'Satıcı' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
          >
            Tedarikçiler (Satıcı) ({saticiCount})
          </button>
          <button
            onClick={() => setActiveTab('CRM')}
            className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 ${activeTab === 'CRM' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
          >
            CRM
          </button>
        </div>
        
        {exchangeRates && (
          <div className="flex items-center gap-4 px-4 py-2 sm:py-0 text-sm font-medium text-gray-600">
            <div className="flex items-center gap-1.5 bg-gray-50 px-2 py-1 rounded border border-gray-100">
              <span title="Dolar">🇺🇸</span> <span>{exchangeRates.USD.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺</span>
            </div>
            <div className="flex items-center gap-1.5 bg-gray-50 px-2 py-1 rounded border border-gray-100">
              <span title="Euro">🇪🇺</span> <span>{exchangeRates.EUR.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺</span>
            </div>
            <div className="flex items-center gap-1.5 bg-gray-50 px-2 py-1 rounded border border-gray-100">
              <span title="Sterlin">🇬🇧</span> <span>{exchangeRates.GBP.toLocaleString('tr-TR', { minimumFractionDigits: 4 })} ₺</span>
            </div>
          </div>
        )}
      </div>

      {activeTab === 'CRM' ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <CRM />
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto print:border-none print:shadow-none print:overflow-visible">
          <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row justify-between gap-4 print:hidden">
            <div className="relative max-w-full sm:max-w-md w-full">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
            <input 
              type="text" 
              placeholder="Cari ara..." 
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button 
               onClick={() => {
                 const debtors = filteredCustomers.filter(c => c.balance > 0).map(c => c.id);
                 if (debtors.length === 0) {
                   toast.error('Listede borçlu cari bulunamadı.');
                   return;
                 }
                 setSelectedCustomerIds(debtors);
               }}
               className="text-sm px-3.5 py-2 bg-red-50 text-red-700 hover:bg-red-100 font-medium rounded-lg transition-colors border border-red-200 whitespace-nowrap tabular-nums"
            >
               Borçlu Carileri Seç ({filteredCustomers.filter(c => c.balance > 0).length})
            </button>
            <button
              onClick={() => {
                const withPhone = filteredCustomers
                  .filter((c) => Boolean(normalizePhoneClient(c.phone || '')))
                  .map((c) => c.id);
                if (withPhone.length === 0) {
                  toast.error('Listede telefon numarası kayıtlı cari bulunamadı.');
                  return;
                }
                setSelectedCustomerIds(withPhone);
              }}
              className="text-sm px-3.5 py-2 bg-slate-50 text-slate-700 hover:bg-slate-100 font-medium rounded-lg transition-colors border border-slate-200 whitespace-nowrap tabular-nums"
            >
              Telefonlu Tümünü Seç ({filteredCustomers.filter((c) => Boolean(normalizePhoneClient(c.phone || ''))).length})
            </button>
          </div>
        </div>

        {/* Multi-Select One-Click Bulk WhatsApp Action Bar */}
        {selectedCustomerIds.length > 0 && (() => {
          const selectedList = selectedCustomerIds
            .map((id) => customers.find((x) => x.id === id))
            .filter((c): c is Customer => Boolean(c));
          const validPhoneCount = selectedList.filter((c) => Boolean(normalizePhoneClient(c.phone || ''))).length;
          const totalSelectedBalance = selectedList.reduce((acc, c) => acc + (Number(c.balance) || 0), 0);
          return (
            <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-700 tabular-nums">
                <span className="font-semibold text-emerald-900">
                  {selectedList.length} cari seçildi
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-600">
                  {validPhoneCount} WhatsApp numarası hazır
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-600">
                  Toplam Bakiye:{' '}
                  <strong className="font-semibold text-slate-900">
                    {totalSelectedBalance.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerIds([])}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 underline ml-1"
                >
                  Seçimi Temizle
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (validPhoneCount === 0) {
                      toast.error('Seçili carilerin geçerli WhatsApp telefon numarası bulunmuyor.');
                      return;
                    }
                    setBulkWhatsAppMode('ekstre');
                    setIsBulkWhatsAppOpen(true);
                  }}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg flex items-center gap-2 transition-colors shadow-sm whitespace-nowrap"
                >
                  <FileText size={16} />
                  <span>WhatsApp Cari Ekstresi Gönder ({validPhoneCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (validPhoneCount === 0) {
                      toast.error('Seçili carilerin geçerli WhatsApp telefon numarası bulunmuyor.');
                      return;
                    }
                    setBulkWhatsAppMode('hatirlatma');
                    setIsBulkWhatsAppOpen(true);
                  }}
                  className="px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-sm font-semibold rounded-lg flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <MessageCircle size={16} className="text-emerald-600" />
                  <span>WhatsApp Borç Hatırlatması ({validPhoneCount})</span>
                </button>
              </div>
            </div>
          );
        })()}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-gray-50 text-gray-600 font-medium">
              <tr>
                <th className="px-6 py-4 w-12 text-center">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500 border-gray-300"
                    checked={
                      paginatedCustomers.length > 0 &&
                      paginatedCustomers.every((c) => selectedCustomerIds.includes(c.id))
                    }
                    onChange={(e) => {
                      const pageIds = paginatedCustomers.map((c) => c.id);
                      if (e.target.checked) {
                        setSelectedCustomerIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                      } else {
                        setSelectedCustomerIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                      }
                    }}
                  />
                </th>
                <th className="px-6 py-4">Cari Türü</th>
                <th className="px-6 py-4">Cari Adı / Ünvan</th>
                <th className="px-6 py-4">İletişim</th>
                <th className="px-6 py-4">Adres</th>
                <th className="px-6 py-4">Bakiye</th>
                <th className="px-6 py-4 text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {paginatedCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-gray-500">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                paginatedCustomers.map((customer) => (
                  <tr key={customer.id} className={`hover:bg-emerald-50/30 transition-colors ${selectedCustomerIds.includes(customer.id) ? 'bg-emerald-50/50' : ''}`}>
                    <td className="px-6 py-4 text-center">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500 border-gray-300"
                        checked={selectedCustomerIds.includes(customer.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedCustomerIds([...selectedCustomerIds, customer.id]);
                          } else {
                            setSelectedCustomerIds(selectedCustomerIds.filter(id => id !== customer.id));
                          }
                        }}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                        customer.customerType === 'Tüzel' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'
                      }`}>
                        {customer.customerType === 'Tüzel' ? <Building size={12} /> : <User size={12} />}
                        {customer.customerType}
                      </span>
                      <div className="text-xs text-gray-500 mt-1">{customer.type}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-800">
                        {customer.companyName || customer.name}
                      </div>
                      <div className="text-sm text-gray-500">
                        {customer.companyName ? customer.name : ''}
                      </div>
                      <div className="text-xs text-gray-400 mt-0.5">#{customer.id}</div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2 text-sm text-gray-600 mb-1">
                        <Mail size={14} className="text-emerald-500" /> {customer.email}
                      </div>
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Phone size={14} className="text-emerald-500" /> {customer.phone}
                        {customer.phone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setWaCariModal({
                                customer,
                                initialMessage: buildCariWhatsAppMessage({
                                  customerName: customer.companyName || customer.name,
                                  balance: Number(customer.balance) || 0,
                                  companyName: store.settings?.companyName || 'Esila Ticari',
                                  mode: 'bakiye'
                                })
                              });
                            }}
                            className="bg-green-100 hover:bg-green-200 text-green-700 p-1 rounded-full transition-colors ml-1"
                            title="WhatsApp Business ile Mesaj Gönder"
                          >
                            <MessageCircle size={12} />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      <div className="flex items-center gap-2">
                        <MapPin size={14} className="text-gray-400 min-w-[14px]" />
                        <span className="truncate max-w-[200px]">
                          {customer.city ? `${customer.city}${customer.district ? `, ${customer.district}` : ''}` : customer.address}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={`font-semibold ${customer.balance > 0 ? 'text-emerald-600' : customer.balance < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                          {Number(customer.balance).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                        </span>
                        {customer.riskLimit && customer.balance > customer.riskLimit && (
                           <span className="text-[10px] bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                             Risk Limiti Aşıldı
                           </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          title="Cari Hesap Ekstresi (Geçmiş)"
                          onClick={() => handleOpenHistory(customer)}
                          className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-blue-600 transition-colors"
                        >
                          <History size={18} />
                        </button>
                        <button 
                          title="Kapsamlı Cari Raporu"
                          onClick={() => { setSelectedCustomerForReport(customer); setIsReportModalOpen(true); }}
                          className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-indigo-600 transition-colors"
                        >
                          <FileText size={18} />
                        </button>
                        <button 
                          title="Ödeme Yap"
                          onClick={() => handleOpenPayment(customer, 'Ödeme')}
                          className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-red-500 transition-colors"
                        >
                          <CreditCard size={18} />
                        </button>
                        <button 
                          title="Tahsilat Al"
                          onClick={() => handleOpenPayment(customer, 'Tahsilat')}
                          className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-emerald-600 transition-colors"
                        >
                          <CreditCard size={18} />
                        </button>
                        <button 
                          title="PayTR Ödeme Linki Gönder / Sanal POS"
                          onClick={() => setPaytrCustomerModal(customer)}
                          className="p-2 bg-indigo-50 hover:bg-indigo-100 rounded-lg text-indigo-600 transition-colors"
                        >
                          <Link2 size={18} />
                        </button>
                        <button 
                          title="Manuel Borçlandır"
                          onClick={() => handleOpenPayment(customer, 'Borçlandırma')}
                          className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-orange-600 transition-colors"
                        >
                          <Plus size={18} />
                        </button>
                        <div className="w-px h-6 bg-gray-200 mx-1"></div>
                        {canEdit && (
                          <button 
                            title="Düzenle"
                            onClick={() => handleEdit(customer)}
                            className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-emerald-600 transition-colors"
                          >
                            <Edit2 size={18} />
                          </button>
                        )}
                        {canDelete && (
                          <button 
                            title="Sil"
                            onClick={(e) => { e.stopPropagation(); handleDelete(customer.id); }}
                            className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 hover:text-red-600 transition-colors"
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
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
          totalItems={filteredCustomers.length}
        />
      </div>
      )}

      {activeView === 'hatirlatmalar' && (
        <div className="space-y-6 animate-fade-in flex flex-col h-full bg-white p-6 rounded-xl border border-gray-100 shadow-sm mt-6">
          <div className="flex justify-between items-center border-b pb-4">
             <div>
                <h3 className="text-xl font-semibold text-gray-800">Toplu Taksit Hatırlatmaları</h3>
                <p className="text-sm text-gray-500 mt-1">Vadesi yaklaşan (7 gün) veya gecikmiş taksitleri olan carilere toplu WhatsApp/SMS gönderin.</p>
             </div>
             <div className="flex gap-2">
                <button 
                  onClick={() => setIsReminderWhatsAppOpen(true)}
                  disabled={selectedReminderIds.length === 0}
                  className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <MessageCircle size={18} />
                  <span className="hidden sm:inline">WhatsApp ({selectedReminderIds.length})</span>
                </button>
                <button 
                  onClick={() => setIsReminderSMSOpen(true)}
                  disabled={selectedReminderIds.length === 0}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <MessageSquare size={18} />
                  <span className="hidden sm:inline">SMS ({selectedReminderIds.length})</span>
                </button>
             </div>
          </div>
          
          <div className="flex-1 overflow-auto border rounded-xl bg-white shadow-sm">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50/80 sticky top-0 z-10 backdrop-blur-sm border-b">
                <tr>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 w-10 text-center">
                    <input 
                      type="checkbox"
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      checked={selectedReminderIds.length === reminderCustomers.length && reminderCustomers.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedReminderIds(reminderCustomers.map((c: any) => c.id));
                        else setSelectedReminderIds([]);
                      }}
                    />
                  </th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Müşteri</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Durum</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider">Telefon</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Bekleyen Tutar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {reminderCustomers.map((c: any) => (
                  <tr key={c.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-4 py-3 text-center">
                      <input 
                        type="checkbox"
                        checked={selectedReminderIds.includes(c.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedReminderIds(prev => [...prev, c.id]);
                          else setSelectedReminderIds(prev => prev.filter(id => id !== c.id));
                        }}
                        className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">{c.name || c.companyName}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${c.isOverdue ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'}`}>
                        {c.isOverdue ? 'Gecikmiş' : 'Yaklaşan'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{c.phone || '-'}</td>
                    <td className="px-4 py-3 text-right font-medium text-gray-900">
                      {c.totalRelevantAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </td>
                  </tr>
                ))}
                {reminderCustomers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                      Vadesi yaklaşan veya geciken taksit bulunamadı.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-3xl max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-6 border-b bg-gray-50 flex justify-between items-center rounded-t-xl shrink-0">
              <div>
                <h3 className="font-bold text-xl text-gray-800">{isEditing ? 'Cari Düzenle' : 'Yeni Cari Ekle'}</h3>
                <p className="text-sm text-gray-500 mt-1">Müşteri veya tedarikçi bilgilerini eksiksiz doldurun.</p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-2 text-gray-500 hover:bg-gray-200 rounded-lg hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleSave} className="flex flex-col overflow-hidden">
              <div className="p-4 sm:p-6 space-y-6 overflow-y-auto">
              
                {isEditing && formData.riskLimit && formData.balance > formData.riskLimit && (
                  <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-r-lg mb-2">
                    <div className="flex items-center gap-2">
                      <Landmark className="text-red-500" size={20} />
                      <p className="text-red-700 font-medium">Uyarı: Bu carinin bakiyesi ({(formData.balance || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}), belirlenen risk limitini ({(formData.riskLimit || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}) aşmaktadır!</p>
                    </div>
                  </div>
                )}

                   <div className="flex gap-4 sm:p-6 pb-4 border-b">
                <div className="flex-1">
                   <label className="block text-sm font-semibold text-gray-700 mb-2">Cari Türü</label>
                   <div className="flex flex-wrap gap-4">
                     <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="customerType" 
                          value="Şahıs" 
                          checked={formData.customerType === 'Şahıs'}
                          onChange={(e) => setFormData({...formData, customerType: e.target.value as 'Şahıs'|'Tüzel', taxNumber: ''})}
                          className="text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span>Şahıs</span>
                     </label>
                     <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="customerType" 
                          value="Tüzel" 
                          checked={formData.customerType === 'Tüzel'}
                          onChange={(e) => setFormData({...formData, customerType: e.target.value as 'Şahıs'|'Tüzel', taxNumber: ''})}
                          className="text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span>Tüzel</span>
                     </label>
                   </div>
                </div>
                <div className="flex-1">
                   <label className="block text-sm font-semibold text-gray-700 mb-2">Bağlantı Tipi</label>
                   <div className="flex flex-wrap gap-4">
                     <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="connectionType" 
                          value="Alıcı" 
                          checked={formData.type === 'Alıcı'}
                          onChange={(e) => setFormData({...formData, type: e.target.value as 'Alıcı'|'Satıcı'})}
                          className="text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span>Alıcı (Müşteri)</span>
                     </label>
                     <label className="flex items-center gap-2 cursor-pointer">
                        <input 
                          type="radio" 
                          name="connectionType" 
                          value="Satıcı" 
                          checked={formData.type === 'Satıcı'}
                          onChange={(e) => setFormData({...formData, type: e.target.value as 'Alıcı'|'Satıcı'})}
                          className="text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                        />
                        <span>Satıcı (Tedarikçi)</span>
                     </label>
                   </div>
                </div>
              </div>

              {/* Temel Bilgiler */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:p-6">
                <div className="md:col-span-2">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider mb-4">Temel Bilgiler</h4>
                </div>

                <div className="md:col-span-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {formData.customerType === 'Şahıs' ? 'Ad Soyad' : 'Yetkili Adı Soyadı'}
                  </label>
                  <input 
                    required={formData.customerType === 'Şahıs'}
                    type="text" 
                    value={formData.name || ''}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Örn: Ahmet Yılmaz"
                  />
                </div>

                <div className="md:col-span-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {formData.customerType === 'Şahıs' ? 'Firma Adı (İsteğe Bağlı)' : 'Firma Ünvanı'}
                  </label>
                  <input 
                    required={formData.customerType === 'Tüzel'}
                    type="text" 
                    value={formData.companyName || ''}
                    onChange={(e) => setFormData({...formData, companyName: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Örn: Yılmaz Ticaret"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Telefon</label>
                  <input 
                    type="text" 
                    value={formData.phone || ''}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="05XX XXX XX XX"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">E-Posta</label>
                  <input 
                    type="email" 
                    value={formData.email || ''}
                    onChange={(e) => setFormData({...formData, email: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="ornek@firma.com"
                  />
                </div>
              </div>

              {/* Ticari Bilgiler */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:p-6 pt-4 border-t">
                 <div className="md:col-span-2">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider mb-4">Ticari Bilgiler</h4>
                 </div>
                 
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Vergi Dairesi</label>
                    <input 
                      type="text" 
                      value={formData.taxOffice || ''}
                      onChange={(e) => setFormData({...formData, taxOffice: e.target.value})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="Örn: Kadıköy V.D."
                    />
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {formData.customerType === 'Şahıs' ? 'TC Kimlik Numarası' : 'Vergi Numarası'}
                    </label>
                    <input 
                      type="text" 
                      maxLength={formData.customerType === 'Şahıs' ? 11 : 10}
                      value={formData.taxNumber || ''}
                      onChange={(e) => {
                         const val = e.target.value.replace(/\D/g, ''); // Sadece sayılar
                         setFormData({...formData, taxNumber: val})
                      }}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder={formData.customerType === 'Şahıs' ? '11 Haneli TC Kimlik No' : '10 Haneli Vergi No'}
                    />
                 </div>

                 <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1">IBAN Numarası</label>
                    <input 
                      type="text" 
                      value={formData.iban || ''}
                      onChange={(e) => setFormData({...formData, iban: e.target.value.toUpperCase()})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="TR00 0000 0000 0000 0000 0000 00"
                    />
                 </div>
              </div>

              {/* Adres Bilgileri */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:p-6 pt-4 border-t">
                 <div className="md:col-span-2">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider mb-4">Adres Bilgileri</h4>
                 </div>
                 
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">İl (Şehir)</label>
                    <select
                      value={formData.city || ''}
                      onChange={(e) => setFormData({...formData, city: e.target.value, district: ''})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                    >
                      <option value="">İl Seçin</option>
                      {provinces.map(p => (
                        <option key={p.id} value={p.name}>{p.name}</option>
                      ))}
                    </select>
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">İlçe</label>
                    <select
                      value={formData.district || ''}
                      onChange={(e) => setFormData({...formData, district: e.target.value})}
                      disabled={!formData.city || districts.length === 0}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white disabled:bg-gray-100"
                    >
                      <option value="">İlçe Seçin</option>
                      {districts.map(d => (
                        <option key={d.id} value={d.name}>{d.name}</option>
                      ))}
                    </select>
                 </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Açık Adres</label>
                  <textarea 
                    rows={2}
                    value={formData.address || ''}
                    onChange={(e) => setFormData({...formData, address: e.target.value})}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    placeholder="Mahalle, Sokak, No, Daire vb."
                  />
                </div>
              </div>

              {/* E-Fatura Varsayılanları */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:p-6 pt-4 border-t">
                 <div className="md:col-span-3">
                  <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider mb-2">E-Fatura Ayarları (Varsayılan)</h4>
                  <p className="text-xs text-gray-500 mb-4">Bu cari için işlem yapıldığında seçili e-fatura ayarları otomatik olarak tanımlanır.</p>
                 </div>

                 <div>
                   <label className="block text-sm font-medium text-gray-700 mb-1">Fatura Formatı</label>
                   <select 
                     value={formData.efaturaType || ''} 
                     onChange={(e) => setFormData({...formData, efaturaType: e.target.value})}
                     className="w-full p-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 text-sm bg-white"
                   >
                     <option value="">Seçiniz</option>
                     <option value="E-Fatura">E-Fatura (Mükellef)</option>
                     <option value="E-Arşiv">E-Arşiv (Son Tüketici)</option>
                   </select>
                 </div>

                 <div>
                   <label className="block text-sm font-medium text-gray-700 mb-1">Fatura Türü (GİB)</label>
                   <select 
                     value={formData.efaturaInvoiceType || ''} 
                     onChange={(e) => setFormData({...formData, efaturaInvoiceType: e.target.value})}
                     className="w-full p-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 text-sm bg-white"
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
                   <label className="block text-sm font-medium text-gray-700 mb-1">Senaryo Türü</label>
                   <select 
                     value={formData.efaturaScenario || ''} 
                     onChange={(e) => setFormData({...formData, efaturaScenario: e.target.value})}
                     className="w-full p-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 text-sm bg-white"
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

              {/* Finansal */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:p-6 pt-4 border-t">
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Cari Durumu</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({...formData, status: e.target.value as 'Aktif'|'Pasif'})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Pasif">Pasif</option>
                    </select>
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Açılış Bakiyesi (₺)</label>
                    <input 
                      type="number" 
                      value={formData.balance}
                      onChange={(e) => setFormData({...formData, balance: Number(e.target.value)})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                    />
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Risk Limiti (₺)</label>
                    <input 
                      type="number" 
                      value={formData.riskLimit || ''}
                      onChange={(e) => setFormData({...formData, riskLimit: Number(e.target.value) || undefined})}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                      placeholder="Örn: 50000"
                    />
                 </div>
              </div>
              </div>
              <div className="p-4 sm:p-6 bg-gray-50 border-t flex justify-end gap-3 rounded-b-xl shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)} 
                  className="px-6 py-2.5 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium border border-gray-200"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className="px-8 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-2 font-medium shadow-sm"
                >
                  <Save size={18} />
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* History / Ekstre Modal */}
      {isHistoryModalOpen && selectedCustomerForHistory && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-4xl max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-6 border-b bg-gray-50 flex justify-between items-center rounded-t-xl shrink-0">
              <div>
                <h3 className="font-bold text-xl text-gray-800">Geçmiş İşlemler</h3>
                <p className="text-sm text-gray-500 mt-1">
                  {selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <input 
                  type="file" 
                  ref={fileInputRefHistory} 
                  onChange={importHistoryFromExcel} 
                  className="hidden" 
                  accept=".xlsx, .xls, .csv" 
                />
                <button 
                  onClick={() => fileInputRefHistory.current?.click()} 
                  className="bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-2"
                  title="Excel Yükle"
                >
                  <Upload size={18} />
                  <span className="hidden sm:inline">Yükle</span>
                </button>
                <button 
                  onClick={() => downloadHistoryExcel(selectedCustomerForHistory)} 
                  className="bg-blue-600 text-white px-3 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
                  title="Excel İndir"
                >
                  <Download size={18} />
                  <span className="hidden sm:inline">Excel</span>
                </button>
                <button 
                  onClick={() => printCustomerHistory(selectedCustomerForHistory)} 
                  className="bg-emerald-600 text-white px-3 py-2 rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-2"
                  title="Yazdır / PDF"
                >
                  <Printer size={18} />
                  <span className="hidden sm:inline">Yazdır/PDF</span>
                </button>
                <button 
                  onClick={() => sendHistoryEmail(selectedCustomerForHistory)} 
                  className="bg-emerald-50 text-emerald-700 px-3 py-2 rounded-lg hover:bg-emerald-100 transition-colors flex items-center gap-2"
                  title="E-Posta Gönder"
                >
                  <Send size={18} />
                  <span className="hidden sm:inline">E-Posta</span>
                </button>
                {selectedCustomerForHistory.phone && (
                  <div className="relative group">
                    <button className="bg-green-100 text-green-700 px-3 py-2 rounded-lg hover:bg-green-200 transition-colors flex items-center gap-2">
                      <MessageCircle size={18} />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </button>
                    <div className="absolute right-0 mt-1 w-56 bg-white border border-gray-100 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10 flex flex-col overflow-hidden">
                      <button 
                        onClick={() => {
                          setWaCariModal({
                            customer: selectedCustomerForHistory,
                            initialMessage: buildCariWhatsAppMessage({
                              customerName: selectedCustomerForHistory.companyName || selectedCustomerForHistory.name,
                              balance: Number(selectedCustomerForHistory.balance) || 0,
                              companyName: store.settings?.companyName || 'Esila Ticari',
                              mode: 'hatirlatma'
                            })
                          });
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b"
                      >
                        <CreditCard size={14} className="text-gray-500" />
                        Bakiye Hatırlatma
                      </button>
                      <button 
                        onClick={() => {
                          const text = `Sayın ${selectedCustomerForHistory.companyName || selectedCustomerForHistory.name} yetkilisi, güncel kayıtlarımıza göre ${new Date().toLocaleDateString('tr-TR')} tarihi itibarıyla bakiyemiz *${Math.abs(Number(selectedCustomerForHistory.balance) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL* (${(selectedCustomerForHistory.balance || 0) >= 0 ? 'Borç' : 'Alacak'}) tutarında mutabıktır. Teyit etmenizi rica ederiz. Saygılarımızla, ${store.settings?.companyName || 'Esila Ticari'}`;
                          setWaCariModal({
                            customer: selectedCustomerForHistory,
                            initialMessage: text
                          });
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b"
                      >
                        <CheckCircle size={14} className="text-gray-500" />
                        Mutabakat Mesajı
                      </button>
                      <button 
                        onClick={() => {
                          const bankNameStr = store.settings?.bankName ? store.settings.bankName : 'Belirtilmemiş';
                          const ibanStr = store.settings?.iban ? store.settings.iban : 'Belirtilmemiş';
                          const text = `Merhaba ${selectedCustomerForHistory.companyName || selectedCustomerForHistory.name},\n${store.settings?.companyName || 'Esila Ticari'} ödeme hesap bilgilerimiz aşağıdaki gibidir:\nBanka: ${bankNameStr}\nIBAN: ${ibanStr}\nAlıcı: ${store.settings?.companyName || 'Esila Ticari'}`;
                          setWaCariModal({
                            customer: selectedCustomerForHistory,
                            initialMessage: text
                          });
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                      >
                        <Landmark size={14} className="text-gray-500" />
                        IBAN / Ödeme Bilgileri
                      </button>
                    </div>
                  </div>
                )}
                
                {selectedCustomerForHistory.phone && (
                  <div className="relative group">
                    <button className="bg-blue-100 text-blue-700 px-3 py-2 rounded-lg hover:bg-blue-200 transition-colors flex items-center gap-2">
                      <MessageSquare size={18} />
                      <span className="hidden sm:inline">SMS</span>
                    </button>
                    <div className="absolute right-0 mt-1 w-56 bg-white border border-gray-100 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10 flex flex-col overflow-hidden">
                      <button 
                        onClick={async () => {
                          const text = `Sayın ${selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}, güncel bakiye durumunuz: ${(selectedCustomerForHistory.balance || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL (${selectedCustomerForHistory.balance > 0 ? 'Borçlu' : 'Alacaklı'}). Detaylı bilgi için bizimle iletişime geçebilirsiniz. İyi çalışmalar dileriz. - ${store.settings?.companyName || 'Şirket'}`;
                          try {
                             toast.loading("SMS gönderiliyor...", { id: 'singleSms' });
                             await sendSMS(store.settings, [selectedCustomerForHistory.phone], text);
                             toast.success("SMS başarıyla gönderildi!", { id: 'singleSms' });
                          } catch (e: any) {
                             toast.error(e.message || "SMS Gönderilemedi", { id: 'singleSms' });
                          }
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b"
                      >
                        <CreditCard size={14} className="text-gray-500" />
                        Bakiye Hatırlatma
                      </button>
                      <button 
                        onClick={async () => {
                          const text = `Sayın ${selectedCustomerForHistory.companyName || selectedCustomerForHistory.name} yetkilisi, ${new Date().toLocaleDateString('tr-TR')} tarihi itibariyle bakiyemiz ${(selectedCustomerForHistory.balance || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL tutarında mutabıktır. ${store.settings?.companyName || 'Şirket'}`;
                          try {
                             toast.loading("SMS gönderiliyor...", { id: 'singleSms' });
                             await sendSMS(store.settings, [selectedCustomerForHistory.phone], text);
                             toast.success("SMS başarıyla gönderildi!", { id: 'singleSms' });
                          } catch (e: any) {
                             toast.error(e.message || "SMS Gönderilemedi", { id: 'singleSms' });
                          }
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2 border-b"
                      >
                        <CheckCircle size={14} className="text-gray-500" />
                        Mutabakat Mesajı
                      </button>
                      <button 
                        onClick={async () => {
                          const bankNameStr = store.settings?.bankName ? store.settings.bankName : 'xxxx Bankası';
                          const ibanStr = store.settings?.iban ? store.settings.iban : 'TRxx xxxx xxxx xxxx xxxx xxxx xx';
                          const text = `Merhaba, ${store.settings?.companyName || 'Şirket'} ödeme hesap bilgilerimiz:\nBanka: ${bankNameStr}\nIBAN: ${ibanStr}\nAlıcı: ${store.settings?.companyName || 'Şirket'}`;
                          try {
                             toast.loading("SMS gönderiliyor...", { id: 'singleSms' });
                             await sendSMS(store.settings, [selectedCustomerForHistory.phone], text);
                             toast.success("SMS başarıyla gönderildi!", { id: 'singleSms' });
                          } catch (e: any) {
                             toast.error(e.message || "SMS Gönderilemedi", { id: 'singleSms' });
                          }
                        }}
                        className="px-4 py-3 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                      >
                        <Landmark size={14} className="text-gray-500" />
                        IBAN / Ödeme Bilgileri
                      </button>
                    </div>
                  </div>
                )}
                <button
                  onClick={() => setPaytrCustomerModal(selectedCustomerForHistory)}
                  className="h-10 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
                  title="PayTR Ödeme Linki Oluştur ve Gönder"
                >
                  <Link2 size={16} />
                  <span className="hidden sm:inline">PayTR Ödeme Linki</span>
                </button>
                <button onClick={() => setIsHistoryModalOpen(false)} className="h-10 w-10 flex items-center justify-center text-gray-500 hover:bg-gray-200 rounded-lg hover:text-red-500 transition-colors ml-2">
                  <X size={24} />
                </button>
              </div>
            </div>
            
            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <div className="flex justify-between items-center bg-gray-50 p-4 rounded-lg border border-gray-100 mb-4">
                <span className="text-gray-600 font-medium">Güncel Bakiye:</span>
                <span className={`text-xl font-bold ${selectedCustomerForHistory.balance > 0 ? 'text-emerald-600' : selectedCustomerForHistory.balance < 0 ? 'text-red-600' : 'text-gray-800'}`}>
                  {(selectedCustomerForHistory.balance || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                </span>
              </div>
              
              <table className="w-full text-left">
                <thead className="bg-gray-50 text-gray-600 font-medium">
                  <tr>
                    <th className="px-6 py-4 rounded-tl-lg">Tarih</th>
                    <th className="px-6 py-4">Açıklama</th>
                    <th className="px-6 py-4">İşlem Türü</th>
                    <th className="px-6 py-4 text-right">Tutar</th>
                    <th className="px-6 py-4 text-center rounded-tr-lg">İşlemler</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {customerHistoryTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-gray-500">
                        Herhangi bir işlem bulunamadı.
                      </td>
                    </tr>
                  ) : (
                    customerHistoryTransactions.map(t => (
                      <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-6 py-4 text-sm text-gray-600">{new Date(t.date).toLocaleDateString('tr-TR')}</td>
                        <td className="px-6 py-4 text-sm text-gray-800">{t.description}</td>
                        <td className="px-6 py-4 text-sm">
                          <span className={`px-2 py-1 rounded-full text-xs font-medium bg-gray-100 ${t.type === 'Tahsilat' || t.type === 'Satış' ? 'text-emerald-700 bg-emerald-100' : 'text-red-700 bg-red-100'}`}>
                            {t.type}
                          </span>
                        </td>
                        <td className={`px-6 py-4 text-right font-medium ${t.amount >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {t.amount >= 0 ? '+' : ''}{(t.amount || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex justify-center flex-row gap-2">
                            <button onClick={() => {
                              setEditingTransaction(t);
                              setEditingTransactionForm(t);
                            }} className="text-blue-600 hover:text-blue-800 transition-colors" title="Düzenle">
                              <Edit2 size={16} />
                            </button>
                            <button onClick={() => handleDeleteTransaction(t)} className="text-red-600 hover:text-red-800 transition-colors" title="Sil">
                              <Trash2 size={16} />
                            </button>
                            {(t.type === 'Tahsilat' || t.type === 'Ödeme') && (
                              <button onClick={() => printPaymentReceipt(t, selectedCustomerForHistory)} className="text-gray-600 hover:text-gray-800 transition-colors" title="Makbuz Yazdır">
                                <Printer size={16} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {selectedCustomerForHistory.installments && selectedCustomerForHistory.installments.length > 0 && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mt-6 flex-shrink-0 flex flex-col max-h-[45vh]">
                <div className="p-4 border-b bg-indigo-50/50 flex justify-between items-center">
                  <div className="flex items-center gap-3">
                    <h4 className="font-bold text-indigo-900">Taksit Planı</h4>
                    <span className="text-xs font-semibold bg-indigo-100 text-indigo-700 px-2 py-1 rounded-full">
                      Kalan Taksit Borcu: {selectedCustomerForHistory.installments?.filter(i => !i.isPaid).reduce((sum, i) => sum + i.amount, 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </span>
                  </div>
                  {selectedInstallmentIds.length > 0 && (
                    <button 
                      onClick={() => {
                        const selectedAmount = selectedCustomerForHistory.installments
                          ?.filter(i => selectedInstallmentIds.includes(i.id))
                          .reduce((sum, i) => sum + i.amount, 0) || 0;
                        setPaymentForm({
                          amount: selectedAmount,
                          description: `${selectedInstallmentIds.length} Adet Taksit Tahsilatı`,
                          type: 'Tahsilat',
                          date: new Date().toISOString().split('T')[0],
                          installmentIds: selectedInstallmentIds
                        });
                        setIsPaymentModalOpen(true);
                      }}
                      className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-indigo-700 transition-colors flex items-center gap-2"
                    >
                      <span>Toplu Tahsil Et ({selectedInstallmentIds.length})</span>
                    </button>
                  )}
                </div>
                <div className="overflow-auto relative">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50/50 sticky top-0 z-10 shadow-sm">
                      <tr>
                        <th className="px-4 py-3 text-xs font-semibold text-gray-500 w-10 text-center">
                          <input 
                            type="checkbox"
                            className="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 cursor-pointer"
                            onChange={(e) => {
                              const unpaidIds = selectedCustomerForHistory.installments?.filter(i => !i.isPaid).map(i => i.id) || [];
                              if (e.target.checked) {
                                setSelectedInstallmentIds(unpaidIds);
                              } else {
                                setSelectedInstallmentIds([]);
                              }
                            }}
                            checked={
                              (selectedCustomerForHistory.installments?.filter(i => !i.isPaid).length || 0) > 0 && 
                              selectedInstallmentIds.length === (selectedCustomerForHistory.installments?.filter(i => !i.isPaid).length || 0)
                            }
                          />
                        </th>
                        <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase">Tarih</th>
                        <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase">Açıklama</th>
                        <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase">Durum</th>
                        <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase text-right">Tutar</th>
                        <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase text-center">İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {selectedCustomerForHistory.installments.map(inst => (
                        <tr key={inst.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-4 text-center">
                            {!inst.isPaid && (
                              <input 
                                type="checkbox"
                                className="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50 cursor-pointer"
                                checked={selectedInstallmentIds.includes(inst.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedInstallmentIds(prev => [...prev, inst.id]);
                                  } else {
                                    setSelectedInstallmentIds(prev => prev.filter(id => id !== inst.id));
                                  }
                                }}
                              />
                            )}
                          </td>
                          <td className="px-6 py-4 text-sm text-gray-600">{new Date(inst.dueDate).toLocaleDateString('tr-TR')}</td>
                          <td className="px-6 py-4 text-sm text-gray-800">{inst.description}</td>
                          <td className="px-6 py-4 text-sm">
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${inst.isPaid ? 'bg-emerald-100 text-emerald-700' : new Date(inst.dueDate) < new Date() ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'}`}>
                              {inst.isPaid ? 'Ödendi' : new Date(inst.dueDate) < new Date() ? 'Gecikti' : 'Bekliyor'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right font-medium text-gray-900">
                            {inst.amount.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                          </td>
                          <td className="px-6 py-4 text-center">
                            {!inst.isPaid && (
                              <div className="flex justify-center items-center gap-3">
                                <button
                                  onClick={() => {
                                    setPaymentForm({
                                      amount: inst.amount,
                                      description: inst.description + ' Tahsilatı',
                                      type: 'Tahsilat',
                                      date: new Date().toISOString().split('T')[0],
                                      installmentId: inst.id
                                    });
                                    setIsPaymentModalOpen(true);
                                  }}
                                  className="text-indigo-600 hover:text-indigo-800 transition-colors text-sm font-medium"
                                >
                                  Tahsil Et
                                </button>
                                
                                <button
                                  onClick={() => {
                                    setPostponeForm({
                                      installmentId: inst.id,
                                      oldDate: inst.dueDate,
                                      newDate: inst.dueDate,
                                      notifyCustomer: true
                                    });
                                    setIsPostponeModalOpen(true);
                                  }}
                                  className="text-orange-600 hover:text-orange-800 transition-colors text-sm font-medium"
                                >
                                  Ertele
                                </button>
                                {new Date(inst.dueDate).getTime() < new Date().setHours(0,0,0,0) && (
                                  <button
                                    onClick={() => {
                                      const today = new Date();
                                      today.setHours(0,0,0,0);
                                      const due = new Date(inst.dueDate);
                                      due.setHours(0,0,0,0);
                                      const days = Math.max(0, Math.floor((today.getTime() - due.getTime()) / (1000 * 3600 * 24)));
                                      
                                      const rate = 5; // %5 aylık temerrüt faizi varsayımı
                                      // Aylık %5 = günlük % (5/30)
                                      const interest = Number(((inst.amount * (rate / 30) * days) / 100).toFixed(2));
                                      const nextMonth = new Date();
                                      nextMonth.setMonth(nextMonth.getMonth() + 1);

                                      setInterestForm({
                                        installmentId: inst.id,
                                        baseAmount: inst.amount,
                                        daysOverdue: days,
                                        ratePerMonth: rate,
                                        interestAmount: interest,
                                        newTotalAmount: inst.amount + interest,
                                        newDueDate: nextMonth.toISOString().split('T')[0]
                                      });
                                      setIsInterestModalOpen(true);
                                    }}
                                    className="text-red-600 hover:text-red-800 transition-colors text-sm font-medium"
                                  >
                                    Yapılandır
                                  </button>
                                )}

                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* Payment / Tahsilat Modal */}
      {isPaymentModalOpen && selectedCustomerForHistory && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
             <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-gray-800">
                {paymentForm.type === 'Tahsilat' ? 'Tahsilat Al' : paymentForm.type === 'Ödeme' ? 'Ödeme Yap' : 'Manuel Borçlandır'}
              </h3>
              <button type="button" onClick={() => setIsPaymentModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleSavePayment} className="p-4 sm:p-6 space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cari: <span className="font-bold text-gray-900">{selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}</span></label>
               </div>
               <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">İşlem Türü</label>
                 <select 
                   value={paymentForm.type}
                   onChange={e => setPaymentForm({...paymentForm, type: e.target.value as 'Tahsilat'|'Ödeme'|'Borçlandırma'})}
                   className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                 >
                    <option value="Tahsilat">Tahsilat (Alınan)</option>
                    <option value="Ödeme">Ödeme (Verilen)</option>
                    <option value="Borçlandırma">Manuel Borçlandır</option>
                 </select>
               </div>
               <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tarih</label>
                <input 
                  type="date"
                  value={paymentForm.date}
                  onChange={(e) => setPaymentForm({...paymentForm, date: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                />
              </div>
               <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tutar (₺)</label>
                <input 
                  required
                  type="number" 
                  min="0.01" step="0.01"
                  value={paymentForm.amount || ''}
                  onChange={(e) => setPaymentForm({...paymentForm, amount: Number(e.target.value)})}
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
                      onClick={() => startListening('paymentDescription', (text) => setPaymentForm(prev => ({ ...prev, description: prev.description ? `${prev.description} ${text}` : text })))}
                      className={`p-1.5 rounded-full flex items-center justify-center transition-colors ${
                        isListening && activeSpeechField === 'paymentDescription' ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                      title={isListening && activeSpeechField === 'paymentDescription' ? 'Dinlemeyi Durdur' : 'Sesle Yazdır'}
                    >
                      {isListening && activeSpeechField === 'paymentDescription' ? <MicOff size={16} /> : <Mic size={16} />}
                    </button>
                  )}
                </div>
                <textarea 
                  rows={2}
                  required
                  value={paymentForm.description}
                  onChange={(e) => setPaymentForm({...paymentForm, description: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-emerald-500 focus:border-emerald-500"
                  placeholder="Nakit tahsilat, EFT/Havale vb."
                />
              </div>
              
              {paymentForm.installmentId || (paymentForm.installmentIds && paymentForm.installmentIds.length > 0) ? (
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paymentForm.notifyCustomer}
                    onChange={(e) => setPaymentForm({...paymentForm, notifyCustomer: e.target.checked})}
                    className="rounded border-gray-300 text-emerald-600 shadow-sm focus:border-emerald-300 focus:ring focus:ring-emerald-200 focus:ring-opacity-50"
                  />
                  <span className="text-sm text-gray-700">Kısmi ödemede oluşacak yeni ara taksiti müşteriye e-posta ile bildir</span>
                </label>
              </div>
              ) : null}
              <div className="pt-4 flex justify-end gap-3">

                <button 
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className={`px-6 py-2 text-white rounded-lg transition-colors flex items-center gap-2 ${paymentForm.type === 'Tahsilat' ? 'bg-emerald-600 hover:bg-emerald-700' : paymentForm.type === 'Ödeme' ? 'bg-red-600 hover:bg-red-700' : 'bg-orange-600 hover:bg-orange-700'}`}
                >
                  <Save size={18} />
                  {paymentForm.type === 'Tahsilat' ? 'Tahsilat Al' : paymentForm.type === 'Ödeme' ? 'Ödeme Yap' : 'Manuel Borçlandır'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      </div>
      
      
      {/* Taksit Ertele Modal */}
      {isPostponeModalOpen && selectedCustomerForHistory && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
             <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <Calendar className="text-orange-600" size={20} />
                Taksit Ertele (Ötele)
              </h3>
              <button type="button" onClick={() => setIsPostponeModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handlePostponeInstallment} className="p-4 sm:p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mevcut Vade Tarihi</label>
                <input 
                  type="date"
                  value={postponeForm.oldDate.split('T')[0]}
                  disabled
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Yeni Vade Tarihi</label>
                <input 
                  type="date"
                  value={postponeForm.newDate.split('T')[0]}
                  onChange={(e) => setPostponeForm({...postponeForm, newDate: e.target.value})}
                  min={new Date().toISOString().split('T')[0]}
                  required
                  className="w-full px-4 py-2 border border-orange-300 rounded-lg focus:ring-orange-500 focus:border-orange-500 bg-orange-50/10"
                />
              </div>
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postponeForm.notifyCustomer}
                    onChange={(e) => setPostponeForm({...postponeForm, notifyCustomer: e.target.checked})}
                    className="rounded border-gray-300 text-orange-600 shadow-sm focus:border-orange-300 focus:ring focus:ring-orange-200 focus:ring-opacity-50"
                  />
                  <span className="text-sm text-gray-700">Ertelemeyi müşteriye e-posta ile bildir</span>
                </label>
              </div>
              <div className="pt-4 flex justify-end gap-3 border-t">
                <button 
                  type="button"
                  onClick={() => setIsPostponeModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className="px-6 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg transition-colors shadow-sm"
                >
                  Ertele
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      
      {/* Taksit Gecikme Faizi / Yapılandırma Modal */}
      {isInterestModalOpen && selectedCustomerForHistory && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
             <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <AlertCircle className="text-red-600" size={20} />
                Gecikme Faizi & Yapılandırma
              </h3>
              <button type="button" onClick={() => setIsInterestModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleApplyInterest} className="p-4 sm:p-6 space-y-4">
              <div className="bg-red-50 p-3 rounded-lg border border-red-100 mb-4">
                <p className="text-sm text-red-800">
                  Bu taksit <strong>{interestForm.daysOverdue} gün</strong> gecikmiş durumda. 
                  Otomatik faiz hesaplaması yaparak yeni bir ödeme tarihi belirleyebilirsiniz.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Ana Para</label>
                  <input 
                    type="text"
                    value={interestForm.baseAmount.toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺'}
                    disabled
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-500 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Aylık Faiz Oranı (%)</label>
                  <input 
                    type="number"
                    step="0.01"
                    min="0"
                    value={interestForm.ratePerMonth}
                    onChange={(e) => {
                      const rate = Number(e.target.value);
                      const interest = Number(((interestForm.baseAmount * (rate / 30) * interestForm.daysOverdue) / 100).toFixed(2));
                      setInterestForm({
                        ...interestForm, 
                        ratePerMonth: rate,
                        interestAmount: interest,
                        newTotalAmount: interestForm.baseAmount + interest
                      });
                    }}
                    required
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-red-500 focus:border-red-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Hesaplanan Faiz</label>
                  <div className="relative">
                    <input 
                      type="number"
                      step="0.01"
                      min="0"
                      value={interestForm.interestAmount}
                      onChange={(e) => {
                        const interest = Number(e.target.value);
                        setInterestForm({
                          ...interestForm,
                          interestAmount: interest,
                          newTotalAmount: interestForm.baseAmount + interest
                        });
                      }}
                      className="w-full px-4 py-2 border border-red-300 rounded-lg bg-red-50/30 text-red-700 focus:ring-red-500 focus:border-red-500"
                    />
                    <span className="absolute right-3 top-2.5 text-red-600 font-medium">₺</span>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Yeni Toplam Tutar</label>
                  <div className="relative">
                    <input 
                      type="number"
                      step="0.01"
                      value={interestForm.newTotalAmount}
                      disabled
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 font-bold text-gray-900"
                    />
                    <span className="absolute right-3 top-2.5 text-gray-600 font-bold">₺</span>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Yeni Vade Tarihi</label>
                <input 
                  type="date"
                  value={interestForm.newDueDate}
                  onChange={(e) => setInterestForm({...interestForm, newDueDate: e.target.value})}
                  min={new Date().toISOString().split('T')[0]}
                  required
                  className="w-full px-4 py-2 border border-red-300 rounded-lg focus:ring-red-500 focus:border-red-500"
                />
              </div>
              <div className="pt-4 flex justify-end gap-3 border-t">
                <button 
                  type="button"
                  onClick={() => setIsInterestModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className="px-6 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors shadow-sm"
                >
                  Faizle Yapılandır
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Taksit Ekle Modal */}
      {isInstallmentModalOpen && selectedCustomerForHistory && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-md overflow-hidden">
             <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <Calendar className="text-indigo-600" size={20} />
                Taksit Planı Oluştur
              </h3>
              <button type="button" onClick={() => setIsInstallmentModalOpen(false)} className="text-gray-500 hover:text-red-500 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleSaveInstallmentPlan} className="p-4 sm:p-6 space-y-4">
               <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cari: <span className="font-bold text-gray-900">{selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}</span></label>
               </div>
               
               <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Toplam Tutar</label>
                    <input 
                      type="number" 
                      required 
                      step="0.01" 
                      className="w-full p-2 border border-gray-300 rounded-lg" 
                      value={installmentForm.totalAmount || ''} 
                      onChange={e => setInstallmentForm({...installmentForm, totalAmount: Number(e.target.value)})}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Taksit Sayısı</label>
                    <input 
                      type="number" 
                      required 
                      min="1" 
                      max="120"
                      className="w-full p-2 border border-gray-300 rounded-lg" 
                      value={installmentForm.count} 
                      onChange={e => setInstallmentForm({...installmentForm, count: Number(e.target.value)})}
                    />
                  </div>
               </div>

               <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">İlk Taksit Tarihi</label>
                    <input 
                      type="date" 
                      required 
                      className="w-full p-2 border border-gray-300 rounded-lg" 
                      value={installmentForm.firstDueDate} 
                      onChange={e => setInstallmentForm({...installmentForm, firstDueDate: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Periyot</label>
                    <select 
                      className="w-full p-2 border border-gray-300 rounded-lg" 
                      value={installmentForm.period} 
                      onChange={e => setInstallmentForm({...installmentForm, period: e.target.value})}
                    >
                        <option value="monthly">Aylık</option>
                        <option value="weekly">Haftalık</option>
                        <option value="daily">Günlük</option>
                    </select>
                  </div>
               </div>

               <div>
                 <label className="block text-sm font-medium text-gray-700 mb-1">Açıklama (Örn: Senet, Kredi Kartı)</label>
                 <input 
                    type="text" 
                    required 
                    className="w-full p-2 border border-gray-300 rounded-lg" 
                    value={installmentForm.description} 
                    onChange={e => setInstallmentForm({...installmentForm, description: e.target.value})}
                 />
               </div>

               <div className="flex items-center gap-2 mt-4 bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <input 
                    type="checkbox" 
                    id="addToBalance" 
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
                    checked={installmentForm.addToBalance}
                    onChange={e => setInstallmentForm({...installmentForm, addToBalance: e.target.checked})}
                  />
                  <label htmlFor="addToBalance" className="text-sm text-gray-700 cursor-pointer select-none">
                    Toplam tutarı müşterinin hesabına <span className="font-bold">borç</span> olarak yansıt.
                  </label>
               </div>
               
               <div className="pt-4 flex justify-end gap-3 border-t">
                <button 
                  type="button" 
                  onClick={() => setIsInstallmentModalOpen(false)} 
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  İptal
                </button>
                <button 
                  type="submit" 
                  className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-2"
                >
                  <Save size={18} />
                  Oluştur ({installmentForm.totalAmount > 0 && installmentForm.count > 0 ? (installmentForm.totalAmount / installmentForm.count).toLocaleString('tr-TR', { minimumFractionDigits: 2 }) + ' ₺ x ' + installmentForm.count : '...'})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* A4 Ekstre Print Modal */}
      {printEkstreModalOpen && selectedCustomerForHistory && (
        <div className="print-target fixed inset-0 bg-gray-500/75 z-50 flex items-start justify-center p-4 sm:p-6 shadow-2xl backdrop-blur-sm overflow-y-auto print:bg-white print:p-0 print:m-0 animate-fade-in print:block print:relative print:h-auto print:overflow-visible">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-full sm:max-w-4xl mb-8 print:shadow-none print:max-w-full print:m-0 print:rounded-none print:block">
            {/* Modal Header */}
            <div className="p-4 border-b flex justify-between items-center bg-gray-50 rounded-t-xl no-print">
              <div className="flex items-center gap-3">
                <FileText className="text-gray-400" />
                <h3 className="text-lg font-bold text-gray-800">Cari Ekstre Yazdır (A4)</h3>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  type="button"
                  onClick={handlePrintEkstre}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-900 text-white rounded-lg transition-colors font-medium flex items-center gap-2"
                >
                  <Printer size={18} />
                  Yazdır
                </button>
                <button 
                  type="button"
                  onClick={downloadEkstrePDF}
                  disabled={isExportingPdf}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-400 text-white rounded-lg transition-colors font-medium flex items-center gap-2"
                >
                  <Download size={18} />
                  {isExportingPdf ? 'Hazırlanıyor...' : 'PDF İndir'}
                </button>
                <button onClick={() => setPrintEkstreModalOpen(false)} className="text-gray-500 hover:text-gray-700 transition-colors p-2">
                  <X size={24} />
                </button>
              </div>
            </div>

            {/* Print Content - A4 Document Format */}
            <div id="ekstre-print-content" className="p-8 md:p-12 print:p-4 print:text-black font-sans bg-white">
              <div className="flex justify-between items-start mb-8 border-b-2 pb-6" style={{ borderColor: store.settings?.invoiceTemplate_color || '#1f2937' }}>
                <div>
                  <h1 className="text-3xl font-bold mb-2" style={{ color: store.settings?.invoiceTemplate_color || '#111827' }}>CARİ HESAP EKSTRESİ</h1>
                  <p className="text-gray-600 print:text-black mt-2 font-bold text-xl">
                    {selectedCustomerForHistory.companyName || selectedCustomerForHistory.name}
                  </p>
                  <p className="text-gray-500 print:text-black">
                    Vergi D., No: {selectedCustomerForHistory.taxOffice || '-'} / {selectedCustomerForHistory.taxNumber || '-'}
                  </p>
                  <p className="text-gray-500 print:text-black mt-2">
                    Çıktı Tarihi: {new Date().toLocaleString('tr-TR')}
                  </p>
                </div>
                <div className="text-right">
                  {store.settings.companyLogo ? (
                    <img src={store.settings.companyLogo} alt="Logo" className="max-h-20 object-contain ml-auto mb-2" />
                  ) : (
                    <h2 className="font-logo text-3xl font-bold mb-2" style={{ color: store.settings?.invoiceTemplate_color || '#1e3a8a' }}>{store.settings.printer_header_text || 'esila'}</h2>
                  )}
                  <p className="text-sm font-medium" style={{ color: store.settings?.invoiceTemplate_color || '#4b5563' }}>{store.settings.companyName}</p>
                </div>
              </div>

              {/* Summary Metrics */}
              <div className="grid grid-cols-2 gap-6 mb-8">
                <div className="p-4 rounded-lg border print:bg-transparent" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb', backgroundColor: '#f9fafb' }}>
                  <p className="text-sm font-medium mb-1" style={{ color: store.settings?.invoiceTemplate_color || '#6b7280' }}>Müşteri/Firma Yetkilisi</p>
                  <p className="text-lg font-bold text-gray-800 print:text-black">
                    {selectedCustomerForHistory.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <p className="text-gray-600 print:text-black">{selectedCustomerForHistory.phone}</p>
                    {selectedCustomerForHistory.phone && (
                      <a 
                        href={`https://wa.me/${selectedCustomerForHistory.phone.replace(/[^0-9]/g, '')}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="bg-green-100 hover:bg-green-200 text-green-700 p-1 rounded-full transition-colors print:hidden"
                        title="WhatsApp'tan Mesaj Gönder"
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}
                  </div>
                </div>
                <div className="p-4 rounded-lg border print:bg-transparent" style={{ borderColor: store.settings?.invoiceTemplate_color || '#bfdbfe', backgroundColor: '#eff6ff' }}>
                  <p className="text-sm font-bold mb-1" style={{ color: store.settings?.invoiceTemplate_color || '#2563eb' }}>Güncel Bakiye</p>
                  <p className={`text-2xl font-bold ${selectedCustomerForHistory.balance >= 0 ? 'text-emerald-700' : 'text-red-700'} print:text-black`}>
                    {(selectedCustomerForHistory.balance || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                  </p>
                  <p className="text-xs opacity-80 mt-1" style={{ color: store.settings?.invoiceTemplate_color || '#1d4ed8' }}>
                    {selectedCustomerForHistory.balance >= 0 ? 'Müşteri Borçludur' : 'Firmamız Borçludur (Fazla Tahsilat)'}
                  </p>
                </div>
              </div>

              {/* Transactions List */}
              <div className="mb-4">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 border-b pb-2" style={{ borderBottomColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                  <h3 className="font-bold print:text-black" style={{ color: store.settings?.invoiceTemplate_color || '#1f2937' }}>Hesap Hareketleri</h3>
                  <div className="flex flex-wrap gap-2 mt-2 sm:mt-0 print:hidden">
                    <input 
                      type="date"
                      value={historyDateStart}
                      onChange={(e) => setHistoryDateStart(e.target.value)}
                      className="px-2 py-1.5 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                      title="Başlangıç Tarihi"
                    />
                    <input 
                      type="date"
                      value={historyDateEnd}
                      onChange={(e) => setHistoryDateEnd(e.target.value)}
                      className="px-2 py-1.5 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                      title="Bitiş Tarihi"
                    />
                    <select
                      value={historyTypeFilter}
                      onChange={(e) => setHistoryTypeFilter(e.target.value)}
                      className="px-2 py-1.5 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-blue-500 outline-none bg-white"
                    >
                      <option value="all">Tüm İşlemler</option>
                      <option value="Satış">Satış</option>
                      <option value="Tahsilat">Tahsilat</option>
                      <option value="Ödeme">Ödeme</option>
                      <option value="Alış">Alış</option>
                      <option value="Borçlandırma">Borçlandırma</option>
                      <option value="Devir">Devir</option>
                    </select>
                  </div>
                </div>
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="font-semibold" style={{ backgroundColor: store.settings?.invoiceTemplate_color ? `${store.settings.invoiceTemplate_color}1a` : '#f3f4f6', color: store.settings?.invoiceTemplate_color || '#1f2937' }}>
                      <th className="p-3 border w-32" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>Tarih</th>
                      <th className="p-3 border w-32" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>İşlem Tipi</th>
                      <th className="p-3 border" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>Açıklama</th>
                      <th className="p-3 border text-right w-36" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>Tutar</th>
                      <th className="p-3 border text-center w-24 print:hidden" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerHistoryTransactions.map(tx => (
                      <tr key={tx.id} className="border-b" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                        <td className="p-3 border-x text-gray-600 print:text-black whitespace-nowrap" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          {new Date(tx.date).toLocaleDateString('tr-TR')}
                        </td>
                        <td className="p-3 border-x" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          <span className={`font-medium ${tx.type === 'Satış' || tx.type === 'Alış' ? 'text-red-700 print:text-black' : 'text-emerald-700 print:text-black'}`}>
                            {tx.type}
                          </span>
                        </td>
                        <td className="p-3 border-x text-gray-800 print:text-black text-xs" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          {tx.description}
                        </td>
                        <td className={`p-3 border-x text-right font-bold whitespace-nowrap ${tx.type === 'Satış' || tx.type === 'Alış' ? 'text-red-700 print:text-black' : 'text-emerald-700 print:text-black'}`} style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          {(tx.amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                        </td>
                        <td className="p-3 border-x text-center print:hidden" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          <div className="flex justify-center items-center gap-2">
                             <button onClick={() => {
                               setEditingTransaction(tx);
                               setEditingTransactionForm(tx);
                             }} className="text-blue-600 hover:text-blue-800 transition-colors" title="Düzenle">
                               <Edit2 size={16} />
                             </button>
                             <button onClick={() => handleDeleteTransaction(tx)} className="text-red-600 hover:text-red-800 transition-colors" title="Sil">
                               <Trash2 size={16} />
                             </button>
                             {(tx.type === 'Tahsilat' || tx.type === 'Ödeme') && (
                               <button onClick={() => printPaymentReceipt(tx, selectedCustomerForHistory)} className="text-gray-600 hover:text-gray-800 transition-colors print:hidden" title="Makbuz Yazdır">
                                 <Printer size={16} />
                               </button>
                             )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {customerHistoryTransactions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-gray-500 border" style={{ borderColor: store.settings?.invoiceTemplate_color || '#e5e7eb' }}>
                          Kayıtlı hesap hareketi bulunmuyor.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-12 flex justify-between px-8 no-print">
                <div className="text-center">
                  <div className="w-48 h-px mb-2" style={{ backgroundColor: store.settings?.invoiceTemplate_color || '#d1d5db' }}></div>
                  <p className="text-gray-500">Müşteri Kaşe/İmza</p>
                </div>
                <div className="text-center">
                  <div className="w-48 h-px mb-2" style={{ backgroundColor: store.settings?.invoiceTemplate_color || '#d1d5db' }}></div>
                  <p className="text-gray-500">Firma Yetkilisi İmza</p>
                </div>
              </div>
              <div className="mt-20 print:flex justify-between px-8 hidden text-black">
                <div className="text-center">
                  <div className="w-48 h-px mb-2" style={{ backgroundColor: store.settings?.invoiceTemplate_color || '#000' }}></div>
                  <p>Müşteri Kaşe/İmza</p>
                </div>
                <div className="text-center">
                  <div className="w-48 h-px mb-2" style={{ backgroundColor: store.settings?.invoiceTemplate_color || '#000' }}></div>
                  <p>Firma Yetkilisi İmza</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cari Hesaplar Listesi Yazdır / PDF Önizleme Modalı */}
      {printListModalOpen && (() => {
        const printableList = getPrintableCustomerList();
        const totalRec = printableList.reduce((s, c) => s + (Number(c.balance) > 0 ? Number(c.balance) : 0), 0);
        const totalPay = printableList.reduce((s, c) => s + (Number(c.balance) < 0 ? Math.abs(Number(c.balance)) : 0), 0);
        const netBal = printableList.reduce((s, c) => s + (Number(c.balance) || 0), 0);
        return (
          <div className="fixed inset-0 bg-gray-900/60 z-50 flex items-start justify-center p-4 sm:p-6 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl my-4 overflow-hidden">
              <div className="p-4 border-b flex flex-wrap justify-between items-center gap-3 bg-gray-50">
                <div className="flex items-center gap-3">
                  <Printer className="text-emerald-600" size={22} />
                  <div>
                    <h3 className="text-lg font-bold text-gray-800">Cari Hesaplar Listesi — Yazdır / PDF</h3>
                    <p className="text-xs text-gray-500">
                      {activeTab === 'Satıcı' ? 'Tedarikçiler (Satıcı)' : 'Müşteriler (Alıcı)'} • {printableList.length} kayıt
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedCustomerIds.length > 0 && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-medium text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={printListOnlySelected}
                        onChange={(e) => setPrintListOnlySelected(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Sadece Seçililer ({selectedCustomerIds.length})</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handlePrintCariList}
                    disabled={printableList.length === 0}
                    className="px-4 py-2 bg-gray-800 hover:bg-gray-900 disabled:bg-gray-400 text-white rounded-lg transition-colors font-medium text-sm flex items-center gap-2"
                  >
                    <Printer size={16} />
                    Yazdır
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCariListPDF}
                    disabled={isExportingPdf || printableList.length === 0}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-400 text-white rounded-lg transition-colors font-medium text-sm flex items-center gap-2"
                  >
                    <Download size={16} />
                    {isExportingPdf ? 'PDF Hazırlanıyor...' : 'PDF İndir'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintListModalOpen(false)}
                    className="text-gray-500 hover:text-gray-700 transition-colors p-2"
                  >
                    <X size={22} />
                  </button>
                </div>
              </div>

              <div className="p-6 max-h-[75vh] overflow-y-auto space-y-5 bg-white">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                    <div className="text-[11px] font-semibold uppercase text-gray-500">Toplam Cari</div>
                    <div className="text-xl font-bold text-gray-900 mt-0.5">{printableList.length}</div>
                  </div>
                  <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50">
                    <div className="text-[11px] font-semibold uppercase text-emerald-700">Toplam Alacak</div>
                    <div className="text-xl font-bold text-emerald-700 mt-0.5">{totalRec.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                  </div>
                  <div className="p-3 rounded-lg border border-red-200 bg-red-50">
                    <div className="text-[11px] font-semibold uppercase text-red-700">Toplam Borç</div>
                    <div className="text-xl font-bold text-red-700 mt-0.5">{totalPay.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺</div>
                  </div>
                  <div className="p-3 rounded-lg border border-blue-200 bg-blue-50">
                    <div className="text-[11px] font-semibold uppercase text-blue-700">Net Bakiye</div>
                    <div className={`text-xl font-bold mt-0.5 ${netBal >= 0 ? 'text-blue-700' : 'text-red-700'}`}>
                      {netBal.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-emerald-800 text-white text-xs uppercase">
                      <tr>
                        <th className="p-2.5 text-center w-10">#</th>
                        <th className="p-2.5">Tür</th>
                        <th className="p-2.5">Cari Adı / Ünvan</th>
                        <th className="p-2.5">VKN / TCKN</th>
                        <th className="p-2.5">İletişim</th>
                        <th className="p-2.5">İl / İlçe</th>
                        <th className="p-2.5 text-right">Bakiye</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {printableList.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-gray-500">
                            Yazdırılacak cari hesap bulunamadı.
                          </td>
                        </tr>
                      ) : (
                        printableList.map((c, idx) => (
                          <tr key={c.id} className={idx % 2 === 1 ? 'bg-gray-50/70' : 'bg-white'}>
                            <td className="p-2.5 text-center text-gray-500">{idx + 1}</td>
                            <td className="p-2.5 text-xs text-gray-700">{c.customerType}</td>
                            <td className="p-2.5">
                              <div className="font-semibold text-gray-900">{c.companyName || c.name}</div>
                              {c.companyName && c.name && <div className="text-xs text-gray-500">{c.name}</div>}
                            </td>
                            <td className="p-2.5 font-mono text-xs text-gray-700">{c.taxNumber || '-'}</td>
                            <td className="p-2.5 text-xs text-gray-600">
                              <div>{c.phone || '-'}</div>
                              {c.email && <div className="text-gray-400">{c.email}</div>}
                            </td>
                            <td className="p-2.5 text-xs text-gray-600">
                              {c.city ? `${c.city}${c.district ? ` / ${c.district}` : ''}` : c.address || '-'}
                            </td>
                            <td className={`p-2.5 text-right font-bold whitespace-nowrap ${Number(c.balance) > 0 ? 'text-emerald-700' : Number(c.balance) < 0 ? 'text-red-700' : 'text-gray-600'}`}>
                              {(Number(c.balance) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ₺
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit Transaction Modal */}
      {editingTransaction && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 animate-fade-in" style={{ zIndex: 60 }}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col">
            <div className="p-4 border-b bg-gray-50 flex justify-between items-center rounded-t-xl">
              <h3 className="font-bold text-lg text-gray-800">İşlem Düzenle</h3>
              <button onClick={() => setEditingTransaction(null)} className="text-gray-500 hover:text-gray-700 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleEditTransactionSubmit} className="p-4 sm:p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tarih</label>
                <input
                  type="date"
                  required
                  value={editingTransactionForm.date || ''}
                  onChange={e => setEditingTransactionForm({...editingTransactionForm, date: e.target.value})}
                  className="w-full border rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">İşlem Tipi</label>
                <select
                  required
                  value={editingTransactionForm.type || ''}
                  onChange={e => setEditingTransactionForm({...editingTransactionForm, type: e.target.value as any})}
                  className="w-full border rounded-lg px-3 py-2 bg-white"
                >
                  <option value="Satış">Satış</option>
                  <option value="Alış">Alış</option>
                  <option value="Tahsilat">Tahsilat</option>
                  <option value="Ödeme">Ödeme</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tutar</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="0"
                    value={Math.abs(Number(editingTransactionForm.amount) || 0)}
                    onChange={e => setEditingTransactionForm({...editingTransactionForm, amount: Number(e.target.value)})}
                    className="w-full border rounded-lg pl-3 pr-8 py-2 text-right"
                  />
                  <span className="absolute right-3 top-2 text-gray-500">₺</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Açıklama</label>
                <textarea
                  required
                  rows={3}
                  value={editingTransactionForm.description || ''}
                  onChange={e => setEditingTransactionForm({...editingTransactionForm, description: e.target.value})}
                  className="w-full border rounded-lg px-3 py-2"
                ></textarea>
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingTransaction(null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk WhatsApp Business Modal (Cari Ekstresi / Borç Hatırlatması / Bakiye Özeti) */}
      {isBulkWhatsAppOpen && (
        <WhatsAppSendModal
          isOpen={isBulkWhatsAppOpen}
          onClose={() => setIsBulkWhatsAppOpen(false)}
          module="cari"
          title={
            bulkWhatsAppMode === 'ekstre'
              ? 'Toplu WhatsApp Cari Ekstresi Gönderimi'
              : bulkWhatsAppMode === 'hatirlatma'
              ? 'Toplu WhatsApp Borç Hatırlatması'
              : 'Toplu WhatsApp Bakiye Bilgilendirmesi'
          }
          bulkModeOptions={[
            { id: 'ekstre', label: 'Cari Ekstresi' },
            { id: 'hatirlatma', label: 'Borç Hatırlatması' },
            { id: 'bakiye', label: 'Bakiye Özeti' }
          ]}
          activeBulkMode={bulkWhatsAppMode}
          onBulkModeChange={(modeId) =>
            setBulkWhatsAppMode(modeId as 'ekstre' | 'hatirlatma' | 'bakiye')
          }
          bulkRecipients={selectedCustomerIds
            .map((id) => customers.find((x) => x.id === id))
            .filter((c): c is Customer => Boolean(c))
            .map((c) => {
              const customerTxs = (transactions || []).filter(
                (t) => String(t.customerId) === String(c.id)
              );
              const stmt = buildCariStatementSummary(customerTxs, 5);
              const absBal = Math.abs(Number(c.balance) || 0).toLocaleString('tr-TR', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              });
              const balLabel =
                (c.balance || 0) > 0 ? 'Borç' : (c.balance || 0) < 0 ? 'Alacak' : 'Sıfır';
              return {
                entityId: c.id,
                recipientName: c.companyName || c.name,
                phone: c.phone || '',
                subtitle: `Bakiye: ₺${absBal} (${balLabel}) · ${stmt.transactionCount} hareket`,
                message: buildCariWhatsAppMessage({
                  customerName: c.companyName || c.name,
                  balance: Number(c.balance) || 0,
                  companyName: store.settings?.companyName || 'Esila Ticari',
                  mode: bulkWhatsAppMode,
                  recentSummary: stmt.recentSummary,
                  totalDebit: stmt.totalDebit,
                  totalCredit: stmt.totalCredit,
                  transactionCount: stmt.transactionCount,
                  bankName: store.settings?.bankName,
                  iban: store.settings?.iban
                })
              };
            })}
          onSentSuccess={() => {
            setSelectedCustomerIds([]);
          }}
        />
      )}

      {/* WhatsApp Business Modal for Installment Reminders */}
      {isReminderWhatsAppOpen && (
        <WhatsAppSendModal
          isOpen={isReminderWhatsAppOpen}
          onClose={() => setIsReminderWhatsAppOpen(false)}
          module="cari"
          title="Taksit Hatırlatma Toplu WhatsApp Gönderimi"
          bulkRecipients={selectedReminderIds
            .map((id) => reminderCustomers.find((c: any) => c.id === id))
            .filter((c: any) => Boolean(c && c.phone))
            .map((customer: any) => ({
              entityId: customer.id,
              recipientName: customer.companyName || customer.name,
              phone: customer.phone,
              message: `Sayın ${customer.companyName || customer.name},\n${store.settings?.companyName || 'Esila Ticari'} kayıtlarımızda ${customer.isOverdue ? 'vadesi geçmiş' : 'vadesi yaklaşan'} ₺${Number(customer.totalRelevantAmount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} tutarında taksit ödemeniz bulunmaktadır.\nBilginize sunar, iyi çalışmalar dileriz.`
            }))}
          onSentSuccess={() => {
            setSelectedReminderIds([]);
          }}
        />
      )}

      {/* SMS Modal for Reminders */}
      {isReminderSMSOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
            <div className="p-4 border-b bg-gray-50 flex justify-between items-center rounded-t-xl">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <MessageSquare className="text-blue-600" />
                Toplu SMS Hatırlatması
              </h3>
              <button onClick={() => setIsReminderSMSOpen(false)} className="text-gray-500 hover:text-gray-700 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <div className="p-4 sm:p-6 space-y-4">
              <p className="text-sm text-gray-600">
                Seçilen <strong>{selectedReminderIds.length}</strong> cariye aynı anda toplu SMS gönderilecektir. (Sadece telefon numarası olan carilere gönderilir).
              </p>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mesaj İçeriği Şablonu</label>
                <textarea 
                  value={reminderSMSText || "Sayın müşterimiz, sistemimizde vadesi yaklaşan veya geçmiş taksit ödemeniz bulunmaktadır. Detaylı bilgi için lütfen iletişime geçiniz."}
                  onChange={(e) => setReminderSMSText(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 h-32 text-sm"
                  placeholder="Gönderilecek mesajınızı yazın..."
                />
              </div>
            </div>
            
            <div className="p-4 border-t bg-gray-50 flex justify-end gap-3">
              <button 
                onClick={() => setIsReminderSMSOpen(false)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg transition-colors font-medium"
              >
                İptal
              </button>
              <button 
                onClick={async () => {
                  const phones = selectedReminderIds
                    .map(id => reminderCustomers.find((c: any) => c.id === id)?.phone)
                    .filter(Boolean) as string[];
                  if (phones.length === 0) {
                     toast.error("Seçili carilerin geçerli telefon numarası bulunmuyor.");
                     return;
                  }
                  const textToSend = reminderSMSText || "Sayın müşterimiz, sistemimizde vadesi yaklaşan veya geçmiş taksit ödemeniz bulunmaktadır. Detaylı bilgi için lütfen iletişime geçiniz.";
                  
                  try {
                    const tenantId = localStorage.getItem('esila_tenant_id') || '1111111111';
                    const res = await fetch('/api/send-sms', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'x-tenant-id': tenantId },
                      body: JSON.stringify({
                        phones: phones.map(p => {
                           const phone = p.replace(/\D/g, '');
                           return phone.startsWith('90') ? phone : (phone.startsWith('0') ? '9' + phone : '90' + phone);
                        }),
                        message: textToSend
                      })
                    });
                    const data = await res.json();
                    if (!data.success) throw new Error(data.error || "Bilinmeyen hata");
                    
                    toast.success(phones.length + " adet SMS başarıyla gönderildi.");
                    setReminderSMSText('');
                    setIsReminderSMSOpen(false);
                    setSelectedReminderIds([]);
                  } catch (err: any) {
                    toast.error(err.message || "SMS Gönderilemedi");
                  }
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium flex items-center gap-2"
              >
                <Send size={18} />
                Gönder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk SMS Modal */}
      {isBulkSMSOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
            <div className="p-4 border-b bg-gray-50 flex justify-between items-center rounded-t-xl">
              <h3 className="font-bold text-lg text-gray-800 flex items-center gap-2">
                <MessageSquare className="text-blue-600" />
                Toplu SMS Gönder
              </h3>
              <button onClick={() => setIsBulkSMSOpen(false)} className="text-gray-500 hover:text-gray-700 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <div className="p-4 sm:p-6 space-y-4">
              <p className="text-sm text-gray-600">
                Seçilen <strong>{selectedCustomerIds.length}</strong> cariye aynı anda toplu SMS gönderilecektir. (Sadece telefon numarası olan carilere gönderilir).
              </p>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Mesaj İçeriği</label>
                <textarea 
                  value={bulkSMSText}
                  onChange={(e) => setBulkSMSText(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 h-32"
                  placeholder="Gönderilecek mesajınızı yazın..."
                />
              </div>
            </div>
            
            <div className="p-4 border-t bg-gray-50 flex justify-end gap-3">
              <button 
                onClick={() => setIsBulkSMSOpen(false)}
                className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-lg transition-colors font-medium"
              >
                İptal
              </button>
              <button 
                onClick={async () => {
                  const phones = selectedCustomerIds
                    .map(id => customers.find(c => c.id === id)?.phone)
                    .filter(Boolean) as string[];
                  if (phones.length === 0) {
                     toast.error("Seçili carilerin geçerli telefon numarası bulunmuyor.");
                     return;
                  }
                  if (!bulkSMSText.trim()) {
                     toast.error("Lütfen bir mesaj içeriği yazın.");
                     return;
                  }
                  try {
                    toast.loading("SMS'ler gönderiliyor...", { id: 'bulkSms' });
                    await sendSMS(store.settings, phones, bulkSMSText);
                    toast.success(`${phones.length} kişiye SMS başarıyla gönderildi!`, { id: 'bulkSms' });
                    setBulkSMSText('');
                    setIsBulkSMSOpen(false);
                    setSelectedCustomerIds([]);
                  } catch (err: any) {
                    toast.error(err.message || "SMS gönderilirken bir hata oluştu.", { id: 'bulkSms' });
                  }
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium flex-1 text-center"
              >
                Gönder
              </button>
            </div>
          </div>
        </div>
      )}
    
      {/* Comprehensive Report Modal */}
      <CariRaporModal 
        isOpen={isReportModalOpen} 
        onClose={() => setIsReportModalOpen(false)} 
        customer={selectedCustomerForReport} 
      />

      {/* Single Customer WhatsApp Business Modal */}
      {waCariModal && (() => {
        const singleTxs = (transactions || []).filter(
          (t) => String(t.customerId) === String(waCariModal.customer.id)
        );
        const singleStmt = buildCariStatementSummary(singleTxs, 5);
        return (
        <WhatsAppSendModal
          isOpen={Boolean(waCariModal)}
          onClose={() => setWaCariModal(null)}
          module="cari"
          title={`Cari WhatsApp Gönderimi — ${waCariModal.customer.companyName || waCariModal.customer.name}`}
          recipientName={waCariModal.customer.companyName || waCariModal.customer.name}
          phone={waCariModal.customer.phone || ''}
          entityId={waCariModal.customer.id}
          initialMessage={waCariModal.initialMessage}
          presetTemplates={[
            {
              label: 'Cari Ekstresi',
              body: buildCariWhatsAppMessage({
                customerName: waCariModal.customer.companyName || waCariModal.customer.name,
                balance: Number(waCariModal.customer.balance) || 0,
                companyName: store.settings?.companyName || 'Esila Ticari',
                mode: 'ekstre',
                recentSummary: singleStmt.recentSummary,
                totalDebit: singleStmt.totalDebit,
                totalCredit: singleStmt.totalCredit,
                transactionCount: singleStmt.transactionCount,
                bankName: store.settings?.bankName,
                iban: store.settings?.iban
              })
            },
            {
              label: 'Borç Hatırlatma',
              body: buildCariWhatsAppMessage({
                customerName: waCariModal.customer.companyName || waCariModal.customer.name,
                balance: Number(waCariModal.customer.balance) || 0,
                companyName: store.settings?.companyName || 'Esila Ticari',
                mode: 'hatirlatma',
                bankName: store.settings?.bankName,
                iban: store.settings?.iban
              })
            },
            {
              label: 'Bakiye Özeti',
              body: buildCariWhatsAppMessage({
                customerName: waCariModal.customer.companyName || waCariModal.customer.name,
                balance: Number(waCariModal.customer.balance) || 0,
                companyName: store.settings?.companyName || 'Esila Ticari',
                mode: 'bakiye'
              })
            },
            {
              label: 'Tahsilat Teşekkürü',
              body: buildCariWhatsAppMessage({
                customerName: waCariModal.customer.companyName || waCariModal.customer.name,
                balance: Number(waCariModal.customer.balance) || 0,
                companyName: store.settings?.companyName || 'Esila Ticari',
                mode: 'tesekkur'
              })
            },
            {
              label: 'IBAN Bilgisi',
              body: `Merhaba ${waCariModal.customer.companyName || waCariModal.customer.name},\n${store.settings?.companyName || 'Esila Ticari'} ödeme hesap bilgilerimiz:\nBanka: ${store.settings?.bankName || 'Belirtilmemiş'}\nIBAN: ${store.settings?.iban || 'Belirtilmemiş'}\nAlıcı: ${store.settings?.companyName || 'Esila Ticari'}`
            }
          ]}
        />
        );
      })()}

      {paytrCustomerModal && (
        <PaytrPaymentModal
          isOpen={true}
          onClose={() => setPaytrCustomerModal(null)}
          module="cari"
          defaultTab="link"
          entityId={paytrCustomerModal.id}
          customerId={paytrCustomerModal.id}
          customerName={paytrCustomerModal.companyName || paytrCustomerModal.name}
          customerEmail={paytrCustomerModal.email || ''}
          customerPhone={paytrCustomerModal.phone || ''}
          customerAddress={[paytrCustomerModal.address, paytrCustomerModal.district, paytrCustomerModal.city].filter(Boolean).join(', ')}
          title={`Cari Ödeme Linki - ${paytrCustomerModal.companyName || paytrCustomerModal.name}`}
          description={`${paytrCustomerModal.companyName || paytrCustomerModal.name} cari bakiye tahsilatı`}
          amount={Math.max(0, Number(paytrCustomerModal.balance || 0))}
          allowEditAmount={true}
          onPaymentSuccess={(info) => {
            const txId = `PAYTR-CTX-${info.merchantOid}`.slice(0, 64);
            setTransactions((prev: any) => {
              const list = prev || [];
              if (list.some((t: any) => t.id === txId)) return list;
              return [
                ...list,
                {
                  id: txId,
                  customerId: paytrCustomerModal.id,
                  date: new Date().toISOString().split('T')[0],
                  type: 'Alacak' as const,
                  amount: info.amount,
                  description: `PayTR Online Tahsilat [${info.merchantOid}]`,
                },
              ];
            });
            setCustomers((prev: any) =>
              (prev || []).map((c: any) =>
                c.id === paytrCustomerModal.id
                  ? { ...c, balance: Number((Number(c.balance || 0) - info.amount).toFixed(2)) }
                  : c
              )
            );
          }}
        />
      )}
    </div>
  );
};
