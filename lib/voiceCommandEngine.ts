import {
  Customer,
  Product,
  Order,
  OrderStatus,
  CashTransaction,
  BankAccount,
  Proposal,
  ServiceTicket,
  ServiceTicketStatus,
  ReminderNote,
  User,
  UserPermissions,
} from '../types';
import type { EInvoice } from './store';
import { foldTurkishToAscii } from './turkishText';
import { hasPermission } from './permissions';
import { isCustomerActive, isProductActive } from './statusUtils';

export interface VoiceCommandContext {
  currentUser?: User;
  products: Product[];
  customers: Customer[];
  orders: Order[];
  proposals: Proposal[];
  eInvoices: EInvoice[];
  cashTransactions: CashTransaction[];
  bankAccounts: BankAccount[];
  serviceTickets: ServiceTicket[];
  reminderNotes: ReminderNote[];
  transactions: any[];
}

export interface VoiceMetricItem {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

export interface VoiceEntityRow {
  id: string;
  title: string;
  subtitle?: string;
  value?: string;
  status?: 'Aktif' | 'Pasif';
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

export type PendingVoiceAction =
  | {
      kind: 'cash_transaction';
      type: 'Gelir' | 'Gider';
      amount: number;
      description: string;
      category: CashTransaction['category'];
    }
  | {
      kind: 'toggle_product_status';
      productId: string;
      productName: string;
      nextStatus: 'Aktif' | 'Pasif';
    }
  | {
      kind: 'toggle_customer_status';
      customerId: string;
      customerName: string;
      nextStatus: 'Aktif' | 'Pasif';
    };

export interface VoiceCommandResult {
  matched: boolean;
  category: 'navigation' | 'query' | 'action' | 'system' | 'help' | 'unknown';
  title: string;
  message: string;
  spokenText?: string;
  navigateTo?: string;
  openCommandPalette?: boolean;
  triggerPrint?: boolean;
  stopListening?: boolean;
  showGuide?: boolean;
  metrics?: VoiceMetricItem[];
  rows?: VoiceEntityRow[];
  ctaLabel?: string;
  ctaPage?: string;
  createReminder?: {
    title: string;
    description: string;
    date: string;
  };
  pendingAction?: PendingVoiceAction;
}

export interface VoiceGuideItem {
  category: 'Navigasyon' | 'Canlı Sorgular' | 'Hızlı İşlemler';
  command: string;
  description: string;
}

export const VOICE_COMMAND_GUIDE: VoiceGuideItem[] = [
  { category: 'Navigasyon', command: 'Hızlı satışa git', description: 'POS hızlı satış ekranını açar' },
  { category: 'Navigasyon', command: 'Carileri aç', description: 'Cari hesap listesine geçer' },
  { category: 'Navigasyon', command: 'Ürünlere git', description: 'Ürün ve stok ekranını açar' },
  { category: 'Navigasyon', command: 'E-faturayı aç', description: 'E-Fatura / E-Arşiv modülüne geçer' },
  { category: 'Navigasyon', command: 'Raporları göster', description: 'Finansal ve satış raporlarını açar' },
  { category: 'Canlı Sorgular', command: 'Bugünkü satışlar', description: 'Günlük sipariş adedi ve toplam ciro' },
  { category: 'Canlı Sorgular', command: 'Kasa durumu', description: 'Güncel kasa, banka ve net bakiye' },
  { category: 'Canlı Sorgular', command: 'Kritik stoklar', description: 'Azalan veya tükenen aktif ürünleri listeler' },
  { category: 'Canlı Sorgular', command: 'Toplam alacak', description: 'Borçlu/alacaklı cari özeti' },
  { category: 'Canlı Sorgular', command: 'Bekleyen işler', description: 'Bekleyen sipariş, teklif, arıza ve taslak faturalar' },
  { category: 'Canlı Sorgular', command: 'Stok ara [ürün adı]', description: 'Ürünün güncel stok, fiyat ve aktiflik durumu' },
  { category: 'Canlı Sorgular', command: 'Cari ara [firma adı]', description: 'Carinin güncel bakiyesi ve iletişim bilgisi' },
  { category: 'Hızlı İşlemler', command: 'Not ekle yarın tedarikçiyi ara', description: 'Ajandaya otomatik tarihli hatırlatıcı kaydeder' },
  { category: 'Hızlı İşlemler', command: 'Gider ekle 750 kargo ücreti', description: 'Onaylı hızlı kasa gider kaydı oluşturur' },
  { category: 'Hızlı İşlemler', command: 'Gelir ekle 2500 nakit tahsilat', description: 'Onaylı hızlı kasa gelir kaydı oluşturur' },
  { category: 'Hızlı İşlemler', command: 'Komut paletini aç', description: 'Ctrl+K hızlı geçiş penceresini açar' },
];

export function normalizeTurkish(text: string): string {
  return foldTurkishToAscii(text);
}

const formatTry = (amount: number): string =>
  `${Number(amount || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;

interface RouteDef {
  page: string;
  label: string;
  permission?: keyof UserPermissions;
  keywords: string[];
}

const ROUTE_DEFS: RouteDef[] = [
  { page: 'hizlisatis', label: 'Hızlı Satış (POS)', permission: 'hizlisatis', keywords: ['hizli satis', 'pos', 'perakende', 'barkod satis', 'satis ekrani'] },
  { page: 'sayim', label: 'Stok Sayım', permission: 'stoksayim', keywords: ['stok sayim', 'sayim', 'sayima'] },
  { page: 'satinalma', label: 'Satın Alma', permission: 'satinalma', keywords: ['satin alma', 'satinalma', 'mal kabul', 'tedarik'] },
  { page: 'ceksenet', label: 'Çek & Senet', permission: 'ceksenet', keywords: ['cek senet', 'cekler', 'senetler', 'cek'] },
  { page: 'efatura', label: 'E-Fatura / E-Arşiv', permission: 'efatura', keywords: ['e fatura', 'efatura', 'e-fatura', 'e arsiv', 'earsiv', 'faturalar', 'fatura'] },
  { page: 'eirsaliye', label: 'E-İrsaliye', permission: 'eirsaliye', keywords: ['e irsaliye', 'eirsaliye', 'e-irsaliye', 'irsaliyeler', 'irsaliye'] },
  { page: 'emustahsil', label: 'E-Müstahsil Makbuzu', permission: 'emustahsil', keywords: ['e mustahsil', 'emustahsil', 'e-mustahsil', 'mustahsil', 'mustahsil makbuzu', 'e mm', 'emm'] },
  { page: 'dashboard', label: 'Ana Sayfa', keywords: ['ana sayfa', 'anasayfa', 'panel', 'dashboard', 'gosterge', 'baslangic'] },
  { page: 'cariler', label: 'Cariler', permission: 'cariler', keywords: ['cariler', 'cari hesaplar', 'cari', 'musteriler', 'musteri', 'tedarikciler'] },
  { page: 'urunler', label: 'Ürünler & Stok', permission: 'urunler', keywords: ['urunler', 'urun listesi', 'stoklar', 'envanter'] },
  { page: 'satislar', label: 'Satışlar', permission: 'satislar', keywords: ['satislar', 'satis gecmisi', 'yapilan satislar'] },
  { page: 'siparisler', label: 'Siparişler', permission: 'siparisler', keywords: ['siparisler', 'siparis'] },
  { page: 'depo', label: 'Depo & Transfer', permission: 'depo', keywords: ['depolar', 'depo', 'depo transfer', 'transferler'] },
  { page: 'kasa', label: 'Kasa & Banka', permission: 'kasa', keywords: ['kasa banka', 'kasa', 'banka', 'bankalar', 'finans'] },
  { page: 'personel', label: 'Personel & İK', permission: 'personel', keywords: ['personel', 'calisanlar', 'insan kaynaklari', 'puantaj', 'maas'] },
  { page: 'mutabakat', label: 'Mutabakat', permission: 'mutabakat', keywords: ['mutabakat', 'mutabakatlar'] },
  { page: 'ariza', label: 'Arıza & Teknik Servis', permission: 'ariza', keywords: ['ariza', 'arizalar', 'teknik servis', 'servis'] },
  { page: 'ajanda', label: 'Ajanda & Notlar', permission: 'ajanda', keywords: ['ajanda', 'notlar', 'hatirlatici', 'hatirlaticilar', 'takvim'] },
  { page: 'raporlar', label: 'Raporlar', permission: 'raporlar', keywords: ['raporlar', 'rapor', 'analiz', 'istatistik'] },
  { page: 'teklif', label: 'Teklifler', permission: 'teklifler', keywords: ['teklifler', 'teklif'] },
  { page: 'uretim', label: 'Üretim & Reçete', permission: 'uretim', keywords: ['uretim', 'recete', 'is emri', 'bom'] },
  { page: 'dokumanlar', label: 'Dökümanlar', permission: 'dokumanlar', keywords: ['dokumanlar', 'dokuman', 'arsiv', 'belgeler'] },
  { page: 'crm', label: 'CRM & Kampanya', permission: 'crm', keywords: ['crm', 'kampanya', 'firsatlar'] },
  { page: 'whatsapp', label: 'WhatsApp Business', keywords: ['whatsapp', 'vatsap', 'mesajlasma'] },
  { page: 'ayarlar', label: 'Ayarlar', keywords: ['ayarlar', 'sistem ayarlari', 'yapilandirma'] },
];

const TURKISH_NUMBER_WORDS: Record<string, number> = {
  sifir: 0,
  bir: 1,
  iki: 2,
  uc: 3,
  dort: 4,
  bes: 5,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
  yirmi: 20,
  otuz: 30,
  kirk: 40,
  elli: 50,
  altmis: 60,
  yetmis: 70,
  seksen: 80,
  doksan: 90,
  yuz: 100,
  bin: 1000,
  milyon: 1000000,
};

function parseTurkishNumberFromText(raw: string): { amount: number | null; restText: string } {
  // 1) Try numeric pattern like "1.250,50", "1500", "750 tl", "750 lira"
  const digitMatch = raw.match(/(\d+(?:[.,]\d{1,3})*(?:[.,]\d{1,2})?)\s*(?:tl|lira|try|₺)?/i);
  if (digitMatch) {
    let numStr = digitMatch[1];
    // Handle Turkish thousand separator vs decimal separator
    if (numStr.includes('.') && numStr.includes(',')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else if (numStr.includes(',')) {
      const parts = numStr.split(',');
      numStr = parts[1].length === 3 ? parts.join('') : parts.join('.');
    } else if (numStr.includes('.')) {
      const parts = numStr.split('.');
      if (parts.length > 2 || parts[parts.length - 1].length === 3) {
        numStr = parts.join('');
      }
    }
    const parsed = Number(numStr);
    if (Number.isFinite(parsed) && parsed > 0) {
      const restText = raw.replace(digitMatch[0], ' ').replace(/\s+/g, ' ').trim();
      return { amount: parsed, restText };
    }
  }

  // 2) Try Turkish spoken words ("bin beş yüz", "iki yüz elli")
  const tokens = normalizeTurkish(raw).split(' ');
  let total = 0;
  let current = 0;
  let foundNumber = false;
  const remainingTokens: string[] = [];

  for (const token of tokens) {
    const val = TURKISH_NUMBER_WORDS[token];
    if (val !== undefined) {
      foundNumber = true;
      if (val === 100) {
        current = (current === 0 ? 1 : current) * 100;
      } else if (val >= 1000) {
        total += (current === 0 ? 1 : current) * val;
        current = 0;
      } else {
        current += val;
      }
    } else if (token !== 'tl' && token !== 'lira' && token !== 'turk' && token !== 'lirasi') {
      remainingTokens.push(token);
    }
  }

  const finalAmount = total + current;
  if (foundNumber && finalAmount > 0) {
    return { amount: finalAmount, restText: remainingTokens.join(' ').trim() };
  }

  return { amount: null, restText: raw.trim() };
}

function scoreNameMatch(queryNorm: string, candidate: string): number {
  const candNorm = normalizeTurkish(candidate);
  if (!candNorm || !queryNorm) return 0;
  if (candNorm === queryNorm) return 100;
  if (candNorm.startsWith(queryNorm)) return 85;
  if (candNorm.includes(queryNorm)) return 70;
  if (queryNorm.includes(candNorm) && candNorm.length >= 3) return 60;

  const qTokens = queryNorm.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;
  let hits = 0;
  for (const qt of qTokens) {
    if (candNorm.includes(qt)) hits++;
  }
  return hits > 0 ? Math.round((hits / qTokens.length) * 55) : 0;
}

function findMatchingProducts(query: string, products: Product[]): Product[] {
  const qNorm = normalizeTurkish(query);
  if (!qNorm) return [];
  return (products || [])
    .map((p) => {
      const score = Math.max(
        scoreNameMatch(qNorm, p.name || ''),
        scoreNameMatch(qNorm, p.code || ''),
        scoreNameMatch(qNorm, p.barcode || ''),
        scoreNameMatch(qNorm, p.brand || '') * 0.7
      );
      return { product: p, score };
    })
    .filter((item) => item.score >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.product);
}

function findMatchingCustomers(query: string, customers: Customer[]): Customer[] {
  const qNorm = normalizeTurkish(query);
  if (!qNorm) return [];
  return (customers || [])
    .map((c) => {
      const score = Math.max(
        scoreNameMatch(qNorm, c.companyName || ''),
        scoreNameMatch(qNorm, c.name || ''),
        scoreNameMatch(qNorm, c.taxNumber || ''),
        scoreNameMatch(qNorm, c.phone || '') * 0.6
      );
      return { customer: c, score };
    })
    .filter((item) => item.score >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.customer);
}

function computeCustomerBalance(customer: Customer, transactions: any[]): number {
  const custTxs = (transactions || []).filter((t: any) => String(t.customerId) === String(customer.id));
  if (custTxs.length === 0) {
    return Number(customer.balance || 0);
  }
  return custTxs.reduce((acc: number, t: any) => {
    const amt = Number(t.amount || 0);
    if (t.type === 'Satış' || t.type === 'Ödeme' || t.type === 'Borçlandırma' || t.type === 'Vade Farkı') {
      return acc + amt;
    }
    if (t.type === 'Tahsilat' || t.type === 'Alış' || t.type === 'İade') {
      return acc - amt;
    }
    return acc;
  }, 0);
}

export function interpretVoiceCommand(rawInput: string, ctx: VoiceCommandContext): VoiceCommandResult {
  const raw = String(rawInput || '').trim();
  const norm = normalizeTurkish(raw);

  if (!norm) {
    return {
      matched: false,
      category: 'unknown',
      title: 'Komut algılanamadı',
      message: 'Lütfen bir komut söyleyin veya yazın.',
    };
  }

  // 1. System commands
  if (/(dinlemeyi durdur|mikrofonu kapat|sesli komutu kapat|sus|kapat)$/.test(norm)) {
    return {
      matched: true,
      category: 'system',
      title: 'Dinleme durduruldu',
      message: 'Sesli komut mikrofonu kapatıldı.',
      stopListening: true,
    };
  }

  if (norm.includes('komut palet') || norm.includes('hizli arama')) {
    return {
      matched: true,
      category: 'system',
      title: 'Komut Paleti açılıyor',
      message: 'Hızlı sayfa geçiş paleti açıldı.',
      spokenText: 'Komut paleti açıldı.',
      openCommandPalette: true,
    };
  }

  if (norm === 'yazdir' || norm.includes('ekrani yazdir') || norm.includes('sayfayi yazdir')) {
    return {
      matched: true,
      category: 'system',
      title: 'Yazdırma başlatılıyor',
      message: 'Mevcut ekran yazdırma penceresine gönderildi.',
      spokenText: 'Yazdırma penceresi açılıyor.',
      triggerPrint: true,
    };
  }

  if (norm === 'yardim' || norm.includes('ne diyebilirim') || norm.includes('komutlari goster') || norm.includes('sesli komutlar')) {
    return {
      matched: true,
      category: 'help',
      title: 'Sesli Komut Rehberi',
      message: 'Aşağıdaki örnek komutlara tıklayabilir veya doğrudan konuşabilirsiniz.',
      spokenText: 'Komut rehberi açıldı.',
      showGuide: true,
    };
  }

  // 2. Quick Action: Add reminder note ("not ekle ...", "hatırlat ...", "ajandaya ekle ...")
  const noteMatch = raw.match(/^(?:ajandaya\s+)?(?:not\s+ekle|hat[ıi]rlat(?:[ıi]c[ıi]\s+ekle)?|ajandaya\s+yaz)\s+(.+)$/i);
  if (noteMatch && noteMatch[1]?.trim()) {
    let body = noteMatch[1].trim();
    const targetDate = new Date();
    let dateLabel = 'Bugün';
    if (/\byar[ıi]n\b/i.test(body)) {
      targetDate.setDate(targetDate.getDate() + 1);
      dateLabel = 'Yarın';
      body = body.replace(/\byar[ıi]n\b/gi, '').replace(/\s+/g, ' ').trim();
    }
    const isoDate = targetDate.toISOString().split('T')[0];
    const cleanTitle = body.length > 60 ? `${body.slice(0, 57)}...` : body || 'Sesli Not';
    return {
      matched: true,
      category: 'action',
      title: 'Ajanda notu eklendi',
      message: `${dateLabel} (${isoDate}) tarihine kaydedildi: "${cleanTitle}"`,
      spokenText: `Notunuz ${dateLabel.toLowerCase()} için ajandaya eklendi.`,
      createReminder: {
        title: cleanTitle,
        description: body || cleanTitle,
        date: isoDate,
      },
      ctaLabel: 'Ajandaya Git',
      ctaPage: 'ajanda',
    };
  }

  // 3. Quick Action: Cash Income / Expense ("gider ekle 750 kargo", "gelir ekle 2500 tahsilat")
  const isExpenseCmd = /(gider ekle|masraf ekle|odeme ekle|kasadan cik|gider yaz|masraf yaz|\bmasraf\b|\bgider\b)/.test(norm)
    && !/(kasa durum|gelir gider|rapor|ozet|git|ac)/.test(norm);
  const isIncomeCmd = /(gelir ekle|tahsilat ekle|kasaya ekle|gelir yaz|kasaya gir)/.test(norm)
    && !/(kasa durum|gelir gider|rapor|ozet|git|ac)/.test(norm);

  if (isExpenseCmd || isIncomeCmd) {
    if (!hasPermission(ctx.currentUser, 'kasa', 'create')) {
      return {
        matched: true,
        category: 'action',
        title: 'Yetki gerekli',
        message: 'Kasa kaydı oluşturmak için Kasa ekleme yetkiniz bulunmuyor.',
        spokenText: 'Kasa kaydı oluşturma yetkiniz bulunmuyor.',
      };
    }

    const stripped = raw
      .replace(/^(?:kasa(?:ya|dan)?\s+)?(?:gelir|gider|masraf|tahsilat|[öo]deme)\s*(?:ekle|yaz|gir|[çc][ıi]k)?\s*/i, '')
      .trim();
    const { amount, restText } = parseTurkishNumberFromText(stripped || raw);

    if (!amount || amount <= 0) {
      return {
        matched: true,
        category: 'action',
        title: 'Tutar anlaşılamadı',
        message: 'Lütfen tutar belirterek tekrar deneyin. Örnek: "Gider ekle 750 kargo ücreti".',
        spokenText: 'Tutar anlaşılamadı. Örnek olarak gider ekle yedi yüz elli kargo diyebilirsiniz.',
      };
    }

    const txType: 'Gelir' | 'Gider' = isExpenseCmd ? 'Gider' : 'Gelir';
    const description =
      restText
        .replace(/^(?:tl|lira|türk lirası|için)\s+/i, '')
        .trim() || (txType === 'Gider' ? 'Sesli hızlı gider kaydı' : 'Sesli hızlı gelir kaydı');

    return {
      matched: true,
      category: 'action',
      title: `Kasa ${txType} Onayı`,
      message: `${formatTry(amount)} tutarında kasa ${txType.toLowerCase()} kaydı hazır. Kaydetmek için onaylayın.`,
      spokenText: `${amount} lira ${txType.toLowerCase()} kaydı hazır. Onay bekliyor.`,
      pendingAction: {
        kind: 'cash_transaction',
        type: txType,
        amount,
        description,
        category: txType === 'Gider' ? 'Diğer Gider' : 'Diğer Gelir',
      },
    };
  }

  // 4. Quick Action: Toggle Product / Customer Active/Passive status
  const statusToggleMatch = norm.match(/^(.+?)\s+(pasif|aktif)\s+(?:yap|et|durumuna al|hale getir)$/);
  if (statusToggleMatch) {
    const targetQuery = statusToggleMatch[1].replace(/^(?:urun|urunu|cari|cariyi|musteri|musteriyi)\s+/, '').trim();
    const nextStatus: 'Aktif' | 'Pasif' = statusToggleMatch[2] === 'pasif' ? 'Pasif' : 'Aktif';
    const prefersCustomer = /\b(cari|cariyi|musteri|musteriyi|firma|firmayi)\b/.test(statusToggleMatch[1]);
    const prefersProduct = /\b(urun|urunu|stok|stogu)\b/.test(statusToggleMatch[1]);

    if (!prefersCustomer) {
      const matchedProducts = findMatchingProducts(targetQuery, ctx.products);
      if (matchedProducts.length > 0 && (prefersProduct || findMatchingCustomers(targetQuery, ctx.customers).length === 0)) {
        const prod = matchedProducts[0];
        return {
          matched: true,
          category: 'action',
          title: 'Ürün Durumu Güncelleme Onayı',
          message: `"${prod.name}" ürününü ${nextStatus} durumuna almak için onaylayın.`,
          spokenText: `${prod.name} ürününü ${nextStatus.toLowerCase()} yapmak için onaylayın.`,
          pendingAction: {
            kind: 'toggle_product_status',
            productId: prod.id,
            productName: prod.name,
            nextStatus,
          },
        };
      }
    }

    const matchedCustomers = findMatchingCustomers(targetQuery, ctx.customers);
    if (matchedCustomers.length > 0) {
      const cust = matchedCustomers[0];
      const custName = cust.companyName || cust.name;
      return {
        matched: true,
        category: 'action',
        title: 'Cari Durumu Güncelleme Onayı',
        message: `"${custName}" carisini ${nextStatus} durumuna almak için onaylayın.`,
        spokenText: `${custName} carisini ${nextStatus.toLowerCase()} yapmak için onaylayın.`,
        pendingAction: {
          kind: 'toggle_customer_status',
          customerId: cust.id,
          customerName: custName,
          nextStatus,
        },
      };
    }
  }

  // 5. Live Data Queries
  // 5a. Today's sales & summary
  if (/(bugunku satis|bugun satis|gunluk satis|bugun ciro|bugunku ciro|gunluk ozet|gunun ozeti|ciro ne kadar|satis ozeti)/.test(norm)) {
    const todayIso = new Date().toISOString().split('T')[0];
    const todayOrders = (ctx.orders || []).filter(
      (o) => String(o.date || '').startsWith(todayIso) && o.status !== OrderStatus.CANCELLED
    );
    const todayRevenue = todayOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);

    const todayCash = (ctx.cashTransactions || []).filter((t) => String(t.date || '').startsWith(todayIso));
    const todayIn = todayCash.filter((t) => t.type === 'Gelir').reduce((s, t) => s + Number(t.amount || 0), 0);
    const todayOut = todayCash.filter((t) => t.type === 'Gider').reduce((s, t) => s + Number(t.amount || 0), 0);

    return {
      matched: true,
      category: 'query',
      title: 'Günlük Satış & Kasa Özeti',
      message: `Bugün ${todayOrders.length} adet satış ile toplam ${formatTry(todayRevenue)} ciro kaydedildi.`,
      spokenText: `Bugün ${todayOrders.length} satışla toplam ${Math.round(todayRevenue)} lira ciro yapıldı.`,
      metrics: [
        { label: 'Bugünkü Ciro', value: formatTry(todayRevenue), tone: 'positive' },
        { label: 'Sipariş / Satış', value: `${todayOrders.length} adet` },
        { label: 'Bugün Tahsilat', value: formatTry(todayIn), tone: 'positive' },
        { label: 'Bugün Gider', value: formatTry(todayOut), tone: todayOut > 0 ? 'negative' : 'default' },
      ],
      ctaLabel: 'Satışları Aç',
      ctaPage: 'satislar',
    };
  }

  // 5b. Cash & Bank balance
  if (/(kasa durum|kasa bakiye|kasada ne kadar|banka bakiye|gelir gider|nakit durum)/.test(norm)) {
    const totalIn = (ctx.cashTransactions || [])
      .filter((t) => t.type === 'Gelir')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalOut = (ctx.cashTransactions || [])
      .filter((t) => t.type === 'Gider')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const netCash = totalIn - totalOut;
    const bankTotal = (ctx.bankAccounts || []).reduce((s, b) => s + Number(b.balance || 0), 0);

    return {
      matched: true,
      category: 'query',
      title: 'Kasa & Banka Durumu',
      message: `Net kasa bakiyeniz ${formatTry(netCash)}, toplam banka bakiyeniz ${formatTry(bankTotal)}.`,
      spokenText: `Net kasa bakiyesi ${Math.round(netCash)} lira, toplam banka bakiyesi ${Math.round(bankTotal)} lira.`,
      metrics: [
        { label: 'Net Kasa', value: formatTry(netCash), tone: netCash >= 0 ? 'positive' : 'negative' },
        { label: 'Toplam Banka', value: formatTry(bankTotal), tone: 'positive' },
        { label: 'Toplam Gelir', value: formatTry(totalIn) },
        { label: 'Toplam Gider', value: formatTry(totalOut), tone: 'negative' },
      ],
      ctaLabel: 'Kasa & Bankaya Git',
      ctaPage: 'kasa',
    };
  }

  // 5c. Critical / Low stock query
  if (/(kritik stok|biten urun|stogu azalan|azalan stok|tukenen urun|stok uyari)/.test(norm)) {
    const activeProducts = (ctx.products || []).filter((p) => isProductActive(p));
    const critical = activeProducts
      .filter((p) => {
        const stock = Number(p.stock || 0);
        const min = Number(p.minStock ?? 5);
        return stock <= min;
      })
      .sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0));

    const outOfStockCount = critical.filter((p) => Number(p.stock || 0) <= 0).length;

    return {
      matched: true,
      category: 'query',
      title: 'Kritik Stok Raporu',
      message:
        critical.length === 0
          ? 'Kritik seviyede aktif ürün bulunmuyor.'
          : `${critical.length} aktif ürün kritik seviyede (${outOfStockCount} tanesi tükenmiş).`,
      spokenText:
        critical.length === 0
          ? 'Kritik stok seviyesinde ürün bulunmuyor.'
          : `${critical.length} aktif ürün kritik stok seviyesinde.`,
      metrics: [
        { label: 'Kritik Ürün', value: `${critical.length} adet`, tone: critical.length > 0 ? 'warning' : 'positive' },
        { label: 'Tükenen', value: `${outOfStockCount} adet`, tone: outOfStockCount > 0 ? 'negative' : 'positive' },
      ],
      rows: critical.slice(0, 6).map((p) => ({
        id: p.id,
        title: p.name,
        subtitle: `Kod: ${p.code || '-'} · Min: ${p.minStock ?? 5}`,
        value: `${Number(p.stock || 0)} ${p.unit || 'Adet'}`,
        status: isProductActive(p) ? 'Aktif' : 'Pasif',
        tone: Number(p.stock || 0) <= 0 ? 'negative' : 'warning',
      })),
      ctaLabel: 'Ürünlere Git',
      ctaPage: 'urunler',
    };
  }

  // 5d. Pending workload summary
  if (/(bekleyen is|bekleyen siparis|bekleyen teklif|bekleyen fatura|bekleyen ariza|taslak fatura)/.test(norm)) {
    const pendingOrders = (ctx.orders || []).filter(
      (o) => o.status === OrderStatus.PENDING || o.status === OrderStatus.PREPARED
    ).length;
    const pendingProposals = (ctx.proposals || []).filter((p) => p.status === 'Bekliyor').length;
    const draftInvoices = (ctx.eInvoices || []).filter((i) => i.status === 'Taslak').length;
    const openTickets = (ctx.serviceTickets || []).filter(
      (s) => s.status !== ServiceTicketStatus.COMPLETED && s.status !== ServiceTicketStatus.CANCELLED
    ).length;

    const ctaPage = norm.includes('fatura')
      ? 'efatura'
      : norm.includes('teklif')
        ? 'teklif'
        : norm.includes('ariza')
          ? 'ariza'
          : 'siparisler';

    return {
      matched: true,
      category: 'query',
      title: 'Bekleyen İşler Özeti',
      message: `${pendingOrders} sipariş, ${pendingProposals} teklif, ${draftInvoices} taslak fatura ve ${openTickets} açık servis kaydı bekliyor.`,
      spokenText: `${pendingOrders} bekleyen sipariş, ${pendingProposals} teklif ve ${draftInvoices} taslak fatura bulunuyor.`,
      metrics: [
        { label: 'Bekleyen Sipariş', value: `${pendingOrders}`, tone: pendingOrders > 0 ? 'warning' : 'default' },
        { label: 'Bekleyen Teklif', value: `${pendingProposals}` },
        { label: 'Taslak E-Fatura', value: `${draftInvoices}`, tone: draftInvoices > 0 ? 'warning' : 'default' },
        { label: 'Açık Arıza', value: `${openTickets}` },
      ],
      ctaLabel: 'İlgili Modüle Git',
      ctaPage,
    };
  }

  // 5e. Receivables / Payables summary
  if (/(toplam alacak|toplam borc|borclu cariler|alacakli cariler|cari ozeti|alacaklar)/.test(norm)) {
    const enriched = (ctx.customers || []).map((c) => ({
      customer: c,
      bal: computeCustomerBalance(c, ctx.transactions),
    }));
    const receivables = enriched.filter((x) => x.bal > 0);
    const payables = enriched.filter((x) => x.bal < 0);
    const totalRec = receivables.reduce((s, x) => s + x.bal, 0);
    const totalPay = payables.reduce((s, x) => s + Math.abs(x.bal), 0);
    const topDebtors = [...receivables].sort((a, b) => b.bal - a.bal).slice(0, 5);

    return {
      matched: true,
      category: 'query',
      title: 'Cari Alacak & Borç Özeti',
      message: `${receivables.length} cariden toplam ${formatTry(totalRec)} alacak, ${payables.length} cariye ${formatTry(totalPay)} borç görünüyor.`,
      spokenText: `Toplam alacağınız ${Math.round(totalRec)} lira, toplam borcunuz ${Math.round(totalPay)} lira.`,
      metrics: [
        { label: 'Toplam Alacak', value: formatTry(totalRec), tone: 'positive' },
        { label: 'Toplam Borç', value: formatTry(totalPay), tone: totalPay > 0 ? 'negative' : 'default' },
      ],
      rows: topDebtors.map(({ customer, bal }) => ({
        id: customer.id,
        title: customer.companyName || customer.name,
        subtitle: customer.phone || customer.city || 'Cari Hesap',
        value: formatTry(bal),
        status: isCustomerActive(customer) ? 'Aktif' : 'Pasif',
        tone: 'positive',
      })),
      ctaLabel: 'Carilere Git',
      ctaPage: 'cariler',
    };
  }

  // 5f. Specific Product search ("stok ara laptop", "laptop fiyatı", "laptop kaç tane")
  const productSearchMatch =
    norm.match(/^(?:urun ara|stok ara|fiyat sor|urun bul)\s+(.+)$/) ||
    norm.match(/^(.+?)\s+(?:stogu|stok|fiyati|fiyat|kac tane|kac adet|ne kadar)$/);

  if (productSearchMatch && !/(kasa|cari|musteri|alacak|borc|ciro|satis|kritik)/.test(productSearchMatch[1])) {
    const query = productSearchMatch[1].trim();
    const matches = findMatchingProducts(query, ctx.products);
    if (matches.length > 0) {
      const top = matches[0];
      const topActive = isProductActive(top);
      return {
        matched: true,
        category: 'query',
        title: `Ürün Sonuçları: "${query}"`,
        message: `${top.name}: ${Number(top.stock || 0)} ${top.unit || 'Adet'} stok · Satış ${formatTry(top.price || 0)}${!topActive ? ' (Pasif)' : ''}.`,
        spokenText: `${top.name} stokta ${Number(top.stock || 0)} ${top.unit || 'adet'}, satış fiyatı ${Math.round(top.price || 0)} lira.`,
        rows: matches.map((p) => ({
          id: p.id,
          title: p.name,
          subtitle: `Kod: ${p.code || '-'} · Fiyat: ${formatTry(p.price || 0)}`,
          value: `${Number(p.stock || 0)} ${p.unit || 'Adet'}`,
          status: isProductActive(p) ? 'Aktif' : 'Pasif',
          tone: Number(p.stock || 0) <= Number(p.minStock ?? 5) ? 'warning' : 'default',
        })),
        ctaLabel: 'Ürünlere Git',
        ctaPage: 'urunler',
      };
    }
  }

  // 5g. Specific Customer search ("cari ara ahmet", "ahmet bakiyesi", "ahmet borcu")
  const customerSearchMatch =
    norm.match(/^(?:cari ara|musteri ara|firma ara|cari bul)\s+(.+)$/) ||
    norm.match(/^(.+?)\s+(?:bakiyesi|bakiye|borcu|alacagi|hesabi)$/);

  if (customerSearchMatch && !/(kasa|banka|toplam)/.test(customerSearchMatch[1])) {
    const query = customerSearchMatch[1].trim();
    const matches = findMatchingCustomers(query, ctx.customers);
    if (matches.length > 0) {
      const top = matches[0];
      const bal = computeCustomerBalance(top, ctx.transactions);
      const label = top.companyName || top.name;
      const balDesc = bal > 0 ? `${formatTry(bal)} Borçlu` : bal < 0 ? `${formatTry(Math.abs(bal))} Alacaklı` : 'Bakiye 0 ₺';

      return {
        matched: true,
        category: 'query',
        title: `Cari Sonuçları: "${query}"`,
        message: `${label} güncel durumu: ${balDesc}${!isCustomerActive(top) ? ' (Pasif Cari)' : ''}.`,
        spokenText: `${label} güncel bakiyesi ${Math.round(Math.abs(bal))} lira.`,
        rows: matches.map((c) => {
          const cBal = computeCustomerBalance(c, ctx.transactions);
          return {
            id: c.id,
            title: c.companyName || c.name,
            subtitle: c.phone || c.email || c.city || 'Cari',
            value: cBal === 0 ? '0,00 ₺' : `${formatTry(Math.abs(cBal))} ${cBal > 0 ? 'Borç' : 'Alacak'}`,
            status: isCustomerActive(c) ? 'Aktif' : 'Pasif',
            tone: cBal > 0 ? 'positive' : cBal < 0 ? 'negative' : 'default',
          };
        }),
        ctaLabel: 'Carilere Git',
        ctaPage: 'cariler',
      };
    }
  }

  // 6. Navigation matching (exact & fuzzy across all ERP routes)
  let bestRoute: { route: RouteDef; score: number } | null = null;
  for (const route of ROUTE_DEFS) {
    for (const kw of route.keywords) {
      let score = 0;
      if (norm === kw) {
        score = 100 + kw.length;
      } else if (norm.includes(kw)) {
        score = 70 + kw.length;
      }
      if (score > (bestRoute?.score || 0)) {
        bestRoute = { route, score };
      }
    }
  }

  if (bestRoute) {
    const { route } = bestRoute;
    if (route.permission && !hasPermission(ctx.currentUser, route.permission, 'view')) {
      return {
        matched: true,
        category: 'navigation',
        title: 'Erişim Yetkisi Yok',
        message: `${route.label} ekranını görüntüleme yetkiniz bulunmuyor.`,
        spokenText: `${route.label} ekranına erişim yetkiniz yok.`,
      };
    }

    return {
      matched: true,
      category: 'navigation',
      title: `${route.label}`,
      message: `${route.label} ekranına geçildi.`,
      spokenText: `${route.label} açıldı.`,
      navigateTo: route.page,
    };
  }

  // 7. Fallback smart search: if user simply said a product or customer name!
  if (norm.length >= 3) {
    const fallbackProducts = findMatchingProducts(norm, ctx.products);
    if (fallbackProducts.length > 0) {
      const top = fallbackProducts[0];
      return {
        matched: true,
        category: 'query',
        title: `Ürün Eşleşmesi: "${raw}"`,
        message: `${top.name} — Stok: ${Number(top.stock || 0)} ${top.unit || 'Adet'} · Fiyat: ${formatTry(top.price || 0)}.`,
        spokenText: `${top.name} bulundu, stok ${Number(top.stock || 0)} adet.`,
        rows: fallbackProducts.slice(0, 4).map((p) => ({
          id: p.id,
          title: p.name,
          subtitle: `Kod: ${p.code || '-'} · Fiyat: ${formatTry(p.price || 0)}`,
          value: `${Number(p.stock || 0)} ${p.unit || 'Adet'}`,
          status: isProductActive(p) ? 'Aktif' : 'Pasif',
        })),
        ctaLabel: 'Ürünlere Git',
        ctaPage: 'urunler',
      };
    }

    const fallbackCustomers = findMatchingCustomers(norm, ctx.customers);
    if (fallbackCustomers.length > 0) {
      const top = fallbackCustomers[0];
      const bal = computeCustomerBalance(top, ctx.transactions);
      return {
        matched: true,
        category: 'query',
        title: `Cari Eşleşmesi: "${raw}"`,
        message: `${top.companyName || top.name} — Güncel bakiye: ${formatTry(Math.abs(bal))}.`,
        spokenText: `${top.companyName || top.name} carisi bulundu.`,
        rows: fallbackCustomers.slice(0, 4).map((c) => {
          const cBal = computeCustomerBalance(c, ctx.transactions);
          return {
            id: c.id,
            title: c.companyName || c.name,
            subtitle: c.phone || c.city || 'Cari',
            value: formatTry(Math.abs(cBal)),
            status: isCustomerActive(c) ? 'Aktif' : 'Pasif',
          };
        }),
        ctaLabel: 'Carilere Git',
        ctaPage: 'cariler',
      };
    }
  }

  return {
    matched: false,
    category: 'unknown',
    title: 'Komut eşleşmedi',
    message: `"${raw}" için uygun bir işlem bulunamadı. "Komut Rehberi" sekmesinden örnekleri görebilirsiniz.`,
    spokenText: 'Komut anlaşılamadı. Tekrar deneyebilirsiniz.',
  };
}
