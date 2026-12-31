import React, { useState } from 'react';
import { 
  Printer, 
  BookOpen, 
  LayoutDashboard, 
  Users, 
  Package, 
  ShoppingCart, 
  Warehouse, 
  Wallet, 
  UserCheck, 
  FileText, 
  Settings as SettingsIcon,
  FileBadge,
  Handshake,
  Zap,
  Wrench,
  CalendarDays,
  ScanLine,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
  Search,
  DollarSign,
  ShoppingBag,
  Factory,
  Landmark,
  Trash2,
  TrendingUp,
  ShieldCheck,
  Mic,
  Truck,
  Sprout,
  MessageCircle,
  CreditCard
} from 'lucide-react';
import { toTurkishLower } from '../lib/turkishText';

export const UserManual: React.FC = () => {
  const [activeSection, setActiveSection] = useState<
    | 'dashboard'
    | 'hizlisatis'
    | 'terminal'
    | 'cariler'
    | 'crm'
    | 'urunler'
    | 'siparisler'
    | 'satinalma'
    | 'uretim'
    | 'efatura'
    | 'eirsaliye'
    | 'emustahsil'
    | 'depo'
    | 'sayim'
    | 'kasa'
    | 'paytr'
    | 'ceksenet'
    | 'dokumanlar'
    | 'personel'
    | 'mutabakat'
    | 'ariza'
    | 'ajanda'
    | 'raporlar'
    | 'teklif'
    | 'ayarlar'
    | 'whatsapp'
    | 'sesliasistan'
    | 'lisansodeme'
  >('dashboard');

  const [searchTerm, setSearchTerm] = useState('');

  const handlePrint = () => {
    window.focus();
    window.print();
  };

  const sectionsList = [
    { id: 'dashboard', label: '1. Panel (Dashboard)', icon: LayoutDashboard, keywords: 'özet grafik kpi ciro panel' },
    { id: 'hizlisatis', label: '2. Hızlı Satış (POS) & Satışlar', icon: Zap, keywords: 'pos kasiyer barkod termal fiş e-arşiv kart' },
    { id: 'terminal', label: '3. El Terminali & Mobil Barkod', icon: ScanLine, keywords: 'mobil barkod okuma depo sayım el terminali' },
    { id: 'cariler', label: '4. Cari Yönetimi', icon: Users, keywords: 'müşteri tedarikçi bakiye ekstre tahsilat' },
    { id: 'crm', label: '5. CRM & Kampanya', icon: Users, keywords: 'fırsat müşteri ilişkileri satış hunisi kampanya' },
    { id: 'urunler', label: '6. Ürün Envanteri (Stok)', icon: Package, keywords: 'stok ürün fiyat barkod kdv kategori' },
    { id: 'siparisler', label: '7. Sipariş Yönetimi', icon: ShoppingCart, keywords: 'sipariş sevkiyat toplu fatura' },
    { id: 'satinalma', label: '8. Satın Alma Yönetimi', icon: ShoppingBag, keywords: 'alış tedarikçi mal kabul gider' },
    { id: 'uretim', label: '9. Üretim & Reçete (BOM)', icon: Factory, keywords: 'reçete bom imalat hammadde iş emri' },
    { id: 'efatura', label: '10. E-Fatura, E-Arşiv & TCMB Kur', icon: FileText, keywords: 'gib e-fatura e-arşiv tcmb döviz xml taslak' },
    { id: 'eirsaliye', label: '11. E-İrsaliye & Depo Mal Kabul', icon: Truck, keywords: 'irsaliye sevkiyat mal kabul şoför plaka' },
    { id: 'emustahsil', label: '12. E-Müstahsil Makbuzu (E-MM)', icon: Sprout, keywords: 'müstahsil stopaj bağkur borsa excel aktarım' },
    { id: 'depo', label: '13. Çoklu Depo & Sevk', icon: Warehouse, keywords: 'depo transfer sevk şube ambar' },
    { id: 'sayim', label: '14. Sesli & Barkodlu Stok Sayım', icon: ScanLine, keywords: 'sayım sapma fark sesli kamera' },
    { id: 'kasa', label: '15. Kasa, Banka & Ekstre Mutabakatı', icon: Wallet, keywords: 'kasa banka mt940 ziraat vakıf katılım enpara excel ekstre gider' },
    { id: 'paytr', label: '16. PayTR Sanal POS, Link & Makbuz', icon: CreditCard, keywords: 'paytr sanal pos kredi kartı ödeme linki 3d secure dijital makbuz taksit cari kasa callback' },
    { id: 'ceksenet', label: '17. Çek & Senet Takibi', icon: DollarSign, keywords: 'çek senet ciro vade portföy' },
    { id: 'dokumanlar', label: '18. Döküman Yönetimi', icon: BookOpen, keywords: 'arşiv belge sözleşme dosya pdf' },
    { id: 'personel', label: '19. Personel, Puantaj & İzin', icon: UserCheck, keywords: 'personel maaş bordro puantaj izin zimmet' },
    { id: 'mutabakat', label: '20. Cari Mutabakat (Dijital)', icon: Handshake, keywords: 'mutabakat ba bs bakiye onay linki' },
    { id: 'ariza', label: '21. Arıza, Servis, IBAN & Kart Ödeme', icon: Wrench, keywords: 'arıza teknik servis iban banka paytr kredi kartı qr bakım' },
    { id: 'ajanda', label: '22. Ajanda, Görev & İş Takvimi', icon: CalendarDays, keywords: 'ajanda görev hatırlatıcı vade takvim' },
    { id: 'raporlar', label: '23. Finansal Raporlar & Nakit Akışı', icon: TrendingUp, keywords: 'rapor nakit akışı cash flow kdv kar zarar ölü stok' },
    { id: 'teklif', label: '24. Teklif, Bulut Onay & Ödeme', icon: FileBadge, keywords: 'teklif onay linki paytr iban pdf' },
    { id: 'ayarlar', label: '25. Ayarlar, Yetkilendirme & Yedekleme', icon: SettingsIcon, keywords: 'ayarlar kullanıcı yetkilendirme rol şablonu kasiyer muhasebe depo iban yedekleme mysql' },
    { id: 'whatsapp', label: '26. WhatsApp Business Entegrasyonu', icon: MessageCircle, keywords: 'whatsapp meta şablon mesaj bildirim' },
    { id: 'sesliasistan', label: '27. Sesli Asistan & Komut Paleti', icon: Mic, keywords: 'sesli asistan tts komut ctrl+k alt+v' },
    { id: 'lisansodeme', label: '28. Lisans, Süper Admin & Veri Eşitleme', icon: Landmark, keywords: 'lisans süper admin ödeme havale mysql bakım eksikleri aktar tam eşitle' },
  ];

  const normalizedSearch = toTurkishLower(searchTerm.trim());
  const filteredSections = sectionsList.filter((s) => {
    if (!normalizedSearch) return true;
    return (
      toTurkishLower(s.label).includes(normalizedSearch) ||
      toTurkishLower(s.keywords).includes(normalizedSearch)
    );
  });

  return (
    <div id="printable-user-manual" className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden animate-fade-in w-full text-gray-800 print-target">
      {/* Header and Quick Actions - HIDE ON PRINT */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-700 text-white p-6 md:p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 no-print border-b border-emerald-900/35">
        <div>
          <div className="flex items-center gap-3">
            <BookOpen className="w-8 h-8 text-emerald-300" />
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight font-sans">ESİLA TİCARİ MODÜLER KULLANIM REHBERİ</h1>
          </div>
          <p className="text-emerald-100 text-sm md:text-base mt-2 max-w-2xl">
            Sistem içindeki tüm <strong>{sectionsList.length} ana modülün</strong> güncel çalışma prensipleri; <strong>PayTR Sanal POS &amp; Dijital Makbuz</strong>, <strong>27 modüllü kullanıcı yetkilendirme ve rol şablonları</strong>, Banka MT940/Excel ekstre aktarımı, otomatik IBAN, E-Dönüşüm ve Süper Admin bakım akışları aşağıda detaylı olarak yer alır.
          </p>
        </div>
        <button
          onClick={handlePrint}
          className="flex items-center gap-2 bg-white text-emerald-800 hover:bg-emerald-50 px-5 py-3 rounded-lg font-semibold shadow-sm transition-all text-sm self-start md:self-auto shrink-0 border border-emerald-100/20 active:scale-95"
        >
          <Printer size={18} />
          <span>Kılavuzu PDF Olarak Kaydet</span>
        </button>
      </div>

      {/* Screen Layout - Double column on screen, sequential on print */}
      <div className="flex flex-col lg:flex-row min-h-[750px] w-full">
        {/* Left Navigation Menu - HIDE ON PRINT */}
        <div className="w-full lg:w-80 bg-gray-50 border-r border-gray-100 p-4 no-print shrink-0">
          <div className="mb-3 px-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Modül veya konu ara (PayTR, IBAN, Yetki)..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
          <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 px-3">Modül Rehberi ({filteredSections.length}/{sectionsList.length})</h2>
          <nav className="space-y-1 max-h-[600px] overflow-y-auto pr-1">
            {filteredSections.map((section) => {
              const Icon = section.icon;
              return (
                <button
                  key={section.id}
                  onClick={() => setActiveSection(section.id as any)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors text-left ${
                    activeSection === section.id 
                      ? 'bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200' 
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 border border-transparent'
                  }`}
                >
                  <Icon size={14} className={activeSection === section.id ? 'text-emerald-700' : 'text-gray-450'} />
                  <span className="truncate">{section.label}</span>
                </button>
              );
            })}
          </nav>
          
          <div className="mt-6 p-4 bg-emerald-50/50 border border-emerald-150 rounded-xl">
            <h4 className="text-xs font-bold text-emerald-800 flex items-center gap-1.5 mb-1.5">
              <HelpCircle size={13} /> PDF Baskı İpucu
            </h4>
            <div className="text-[11px] text-emerald-700/90 leading-relaxed space-y-1">
              <p>Mükemmel A4 mizanpajı için:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Baskı Hedefi: <strong>PDF Olarak Kaydet</strong></li>
                <li><strong>Arka Plan Grafikleri</strong> seçeneğini açın.</li>
                <li>Kenar Boşlukları: <strong>Varsayılan / Minimum</strong></li>
              </ul>
            </div>
          </div>
        </div>

        {/* Right Manual Content Container */}
        <div className="flex-1 p-6 md:p-10 overflow-y-auto w-full prose max-w-none bg-white">
          {/* Print Only Header (Visible only when printed) */}
          <div className="hidden print-header print:block mb-8 pb-4 border-b-2 border-emerald-800">
            <div className="flex justify-between items-center">
              <div>
                <h1 className="text-4xl font-extrabold text-emerald-800 m-0">ESİLA TİCARİ ERP</h1>
                <p className="text-gray-600 text-xs m-1">Kapsamlı Bulut Entegre Ticari Otomasyon ve Kurumsal Kaynak Yönetimi Kılavuzu (v5.0 Güncel Sürüm)</p>
              </div>
              <div className="text-right">
                <span className="font-bold text-xs bg-emerald-50 text-emerald-800 px-3 py-1 rounded border border-emerald-200 uppercase">Resmi Modüler El Kitabı</span>
                <p className="text-gray-500 text-[9px] mt-1 m-0">Baskı Zamanı: {new Date().toLocaleDateString('tr-TR')}</p>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* 1. PANEL (DASHBOARD) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'dashboard' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <LayoutDashboard className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">1. Genel Analiz ve Yönetim Paneli (Dashboard)</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Yönetici Paneli, firmanızın anlık finansal özetini, kritik seviyedeki stok uyarılarını, günlük ciro grafiklerini, sistem bağlantı durumunu ve bekleyen iş listelerini tek bir ekranda toplayan konsolide izleme merkezidir.
            </p>

            {/* Portal Visual Mockup: Dashboard */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-900 text-slate-100 shadow-md p-4 overflow-hidden">
              <div className="flex justify-between items-center text-[10px] text-slate-400 border-b border-slate-850 pb-2 mb-4">
                <span className="font-bold tracking-wider uppercase text-emerald-400">ESİLA CLOUD PORTAL // PANEL</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Canlı İzleme Aktif</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3">
                  <span className="text-[9px] text-slate-400 uppercase font-semibold">Tüm Alacak Cari</span>
                  <p className="text-base font-bold text-emerald-400 m-0 mt-0.5">₺2,481,250</p>
                  <div className="w-full bg-slate-800 h-1 rounded-full mt-2 overflow-hidden">
                    <div className="bg-emerald-400 h-full w-4/5"></div>
                  </div>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3">
                  <span className="text-[9px] text-slate-400 uppercase font-semibold">Toplam Borç Cari</span>
                  <p className="text-base font-bold text-rose-450 m-0 mt-0.5">₺940,300</p>
                  <div className="w-full bg-slate-800 h-1 rounded-full mt-2 overflow-hidden">
                    <div className="bg-rose-450 h-full w-2/5"></div>
                  </div>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3">
                  <span className="text-[9px] text-slate-400 uppercase font-semibold">Günlük Kasa Ciro</span>
                  <p className="text-base font-bold text-amber-400 m-0 mt-0.5">₺120,550</p>
                  <span className="text-[8px] bg-amber-400/10 text-amber-300 px-1 py-0.2 rounded-full mt-1.5 inline-block">74 Slip Fiş</span>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3">
                  <span className="text-[9px] text-slate-400 uppercase font-semibold">Kritik Stok</span>
                  <p className="text-base font-bold text-blue-400 m-0 mt-0.5">18 Kritik Kalem</p>
                  <span className="text-[8px] bg-blue-400/10 text-blue-300 px-1 py-0.2 rounded-full mt-1.5 inline-block">Hızlı Sipariş Aç</span>
                </div>
              </div>

              {/* Weekly Chart Simulation */}
              <div className="bg-slate-850 p-3 rounded-lg border border-slate-800 text-[10px]">
                <p className="font-semibold text-slate-350 mb-2">Haftalık Satış Hacim Grafiği (KDV Dahil / Matrah)</p>
                <div className="flex items-end gap-2.5 h-16 pt-2">
                  <div className="flex-1 flex flex-col items-center">
                    <div className="w-full bg-emerald-500/80 rounded-t h-5"></div>
                    <span className="text-[8px] text-slate-500 mt-1">Pzt</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center">
                    <div className="w-full bg-emerald-500/80 rounded-t h-8"></div>
                    <span className="text-[8px] text-slate-500 mt-1">Sal</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center">
                    <div className="w-full bg-emerald-500/80 rounded-t h-12"></div>
                    <span className="text-[8px] text-slate-500 mt-1">Çar</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center">
                    <div className="w-full bg-emerald-500/80 rounded-t h-6"></div>
                    <span className="text-[8px] text-slate-500 mt-1">Per</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center">
                    <div className="w-full bg-emerald-500 rounded-t h-14"></div>
                    <span className="text-[8px] text-slate-500 mt-1">Cum</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center flex-grow-0">
                    <div className="w-6 bg-amber-500 rounded-t h-16"></div>
                    <span className="text-[8px] text-slate-400 mt-1 font-bold">Cts</span>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">1.1 Temel Kullanım Prensipleri</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Anlık Finansal Takip:</strong> Sayfayı her açtığınızda veritabanından en güncel satış, alış, kasa ve cari bakiyeleri anında derlenir. Bilgiler dinamiktir.</li>
              <li><strong>Kritik Seviye Mal Alarmları:</strong> Tanımladığınız asgari stok limitinin altına düşen malzemeler otomatik algılanarak satın alma sorumlularına uyarı olarak listelenir.</li>
              <li><strong>Özelleştirilebilir Widget Düzeni:</strong> Panel üzerindeki finansal özet kartlarını ve hızlı işlem kısayollarını sürükle-bırak mimarisiyle çalışma alışkanlığınıza göre sıralayabilirsiniz.</li>
              <li><strong>Canlı Sistem & Veritabanı Durumu:</strong> Üst bilgi çubuğundaki durum göstergesi üzerinden sunucu ve veritabanı sağlığını anlık izleyebilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 2. HIZLI SATIŞ (POS) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'hizlisatis' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Zap className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">2. Hızlı Satış Modülü (Perakende POS Kasa & Müşteri Ekranı)</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Barkod okuyucular, dokunmatik POS ekranlar, ikinci ekran (Customer Display) desteği ve hızlı fiş yazıcılar ile anlık perakende satışı sağlayan; kasiyerlerin işlem hızını maksimize eden pratik satış ekranıdır.
            </p>

            {/* Portal Visual Mockup: Hizli Satis */}
            <div className="my-6 border border-emerald-950/20 rounded-xl bg-slate-900 text-slate-100 p-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-3 text-[10px]">
                <span className="font-bold text-emerald-400 uppercase tracking-widest">KASA TERMİNAL // POS-1</span>
                <span className="font-mono bg-slate-800 text-slate-350 px-2 py-0.5 rounded">Kasiyer: Ahmet D. | Müşteri Ekranı: Aktif</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="lg:col-span-2 space-y-2 bg-slate-950 p-2.5 rounded-lg border border-slate-850 text-xs">
                  <div className="flex gap-2">
                    <div className="flex-1 bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-slate-500">8699123456789 (Barkod Taratın veya Yazın...)</span>
                      <Search className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <button className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded text-[10px] font-bold">EKLE</button>
                  </div>

                  {/* Cart Table */}
                  <div className="space-y-1.5 mt-2 max-h-[140px] overflow-y-auto">
                    <div className="bg-slate-900 p-2 rounded flex justify-between items-center text-[11px] border-l-2 border-emerald-500">
                      <div>
                        <p className="font-bold text-slate-200">Esila Pro Kablosuz Mouse</p>
                        <p className="text-[9px] text-slate-500">Adet: 2 // KDV: %20</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-slate-200">₺1,200.00</p>
                        <p className="text-[9px] text-rose-400 font-semibold">%5 İskonto</p>
                      </div>
                    </div>
                    <div className="bg-slate-900 p-2 rounded flex justify-between items-center text-[11px] border-l-2 border-emerald-500">
                      <div>
                        <p className="font-bold text-slate-200">USB Type-C Hub 6in1</p>
                        <p className="text-[9px] text-slate-500">Adet: 1 // KDV: %20</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-slate-200">₺450.00</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Pay Column */}
                <div className="bg-slate-850 p-3 rounded-lg border border-slate-800 flex flex-col justify-between text-xs">
                  <div>
                    <span className="text-[9px] text-slate-500 font-bold block uppercase">Tahsil Edilecek Toplam</span>
                    <h4 className="text-xl font-mono font-extrabold text-emerald-400 my-1">₺1,590.00</h4>
                    
                    <div className="space-y-1 mt-2 text-[10px]">
                      <div className="flex justify-between text-slate-400"><span>Ara Toplam:</span><span>₺1,325.00</span></div>
                      <div className="flex justify-between text-slate-400"><span>KDV Toplamı:</span><span>₺265.00</span></div>
                      <div className="flex justify-between text-slate-400"><span>Net İskonto:</span><span className="text-rose-400">-₺60.00</span></div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1 mt-3">
                    <button className="bg-emerald-600 hover:bg-emerald-700 text-white rounded p-1.5 text-center text-[9px] font-bold">F1 NAKİT</button>
                    <button className="bg-blue-600 hover:bg-blue-750 text-white rounded p-1.5 text-center text-[9px] font-bold">F4 K.KARTI</button>
                    <button className="bg-amber-600 hover:bg-amber-700 text-white rounded p-1.5 text-center text-[9px] font-bold">F5 VERESİYE</button>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">2.1 Hızlı Satış, Barkod, Müşteri Ekranı ve Mobil Kamera Entegrasyonu</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Tak-Çalıştır Barkod Okuyucu:</strong> USB veya kablosuz barkod tabancası ile okutulan barkod doğrudan ürünü sepete ekler ve imleci bir sonraki okutmaya hazır tutar.</li>
              <li><strong>Çift Ekran (Müşteri Bilgi Ekranı / Customer Display):</strong> Kasa arkasında müşteriye dönük ikinci monitörde sepetteki ürünler, ara toplam, kampanya görselleri ve para üstü bilgisi gerçek zamanlı gösterilir.</li>
              <li><strong>Fiyat Gör & Bekleyen Sepet (Park):</strong> Kasada sıra bekleyen müşterileri bekletmemek için mevcut sepeti "Beklemeye Al" ile park edebilir, yeni müşterinin satışını tamamlayıp bekleyen sepete geri dönebilirsiniz.</li>
            </ul>
            <p className="text-sm text-gray-700 leading-relaxed mt-3 bg-emerald-50/50 p-3 rounded-lg border border-emerald-150">
              <strong>Mobil Cihaz ve Telefon Kamerası ile Tarama:</strong> Saha satışlarında veya el terminallerinin bulunmadığı durumlarda, kasiyerler veya satış personeli doğrudan akıllı telefon veya tablet kameralarını kullanarak barkod okutabilir. Ekrandaki kamera ikonuna basıldığında tarayıcı kamera katmanı açılır ve cihazın kamerasını barkoda tutarak saniyeler içerisinde ürünü tanır ve sepete atar.
            </p>
            <h3 className="text-base font-bold text-gray-800 mt-4">2.2 Klavye Kısayolları</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-slate-50 p-2.5 border rounded-lg text-center"><span className="font-mono bg-white border px-1.5 py-0.5 rounded shadow-xs font-bold text-gray-800 mr-2">F1</span> <span className="font-semibold text-emerald-800">Nakit Satış</span></div>
              <div className="bg-slate-50 p-2.5 border rounded-lg text-center"><span className="font-mono bg-white border px-1.5 py-0.5 rounded shadow-xs font-bold text-gray-800 mr-2">F2</span> Barkod Odakla</div>
              <div className="bg-slate-50 p-2.5 border rounded-lg text-center"><span className="font-mono bg-white border px-1.5 py-0.5 rounded shadow-xs font-bold text-gray-800 mr-2">F4</span> <span className="font-semibold text-blue-800">Kredi Kartı</span></div>
              <div className="bg-slate-50 p-2.5 border rounded-lg text-center"><span className="font-mono bg-white border px-1.5 py-0.5 rounded shadow-xs font-bold text-gray-800 mr-2">F5</span> <span className="font-semibold text-amber-800">Cariye Veresiye</span></div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-5">2.3 Satışlar Listesi, E-İrsaliye Kesimi ve Dövizli Satış Yönetimi</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Doğrudan Satış Listesi Görünümü:</strong> <em>Satışlar</em> sayfası açıldığında tüm perakende ve cari satış kayıtları sade, hızlı filtrelenebilir liste formatında doğrudan önünüze gelir.</li>
              <li><strong>Satıştan Tekli &amp; Toplu E-İrsaliye Kesimi:</strong> Her satış satırındaki <strong>E-İrsaliye</strong> aksiyonu ile doğrudan sevkiyat belgesi kesebilir veya birden fazla satışı seçerek toplu e-irsaliye oluşturabilirsiniz.</li>
              <li><strong>Dövizli Satışlarda TCMB Kuru ile TL Fatura:</strong> USD, EUR veya GBP cinsinden yapılan satışlar faturalandırılırken sistem TCMB günlük döviz satış kurunu otomatik çeker, kalemleri TL'ye çevirir ve kur bilgisini fatura üzerine yazar.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 3. EL TERMİNALİ */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'terminal' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <ScanLine className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">3. El Terminali ve Mobil Saha Barkod Operasyonları</h2>
            </div>
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Depo içerisindeki mal kabul, raf adresleme, sevk toplama, fiyat sorgulama ve anlık stok sayım süreçlerini endüstriyel Android el terminalleri veya cep telefonları üzerinden hatasız gerçekleştirmenizi sağlayan modüldür.
            </p>
            <h3 className="text-base font-bold text-gray-800 mt-4">3.1 El Terminali İşlevleri</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Hızlı Barkod & Fiyat Kontrolü:</strong> Reyon veya depoda barkodu okutulan ürünün güncel satış fiyatı, KDV oranı ve hangi depoda kaç adet bulunduğu anında ekrana gelir.</li>
              <li><strong>Mal Kabul & İrsaliye Doğrulama:</strong> Tedarikçiden gelen kolilerin barkodları okutularak sipariş edilen miktar ile fiili teslim alınan miktar karşılaştırılır.</li>
              <li><strong>Sipariş Toplama (Picking):</strong> Müşteri siparişlerindeki ürünlerin depo raflarından doğru adet ve barkodla toplanmasını sağlayarak yanlış ürün gönderimini sıfıra indirir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 4. CARİ YÖNETİMİ (CARİLER) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'cariler' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Users className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">4. Cari Kart Yönetimi (Müşteri & Tedarikçi Finans Defteri)</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Müşteri ve alıcı firmalar ile mal aldığınız tedarikçi (toptancı) hesaplarının borç/alacak bakiyelerini, vadelendirmelerini, taksit planlarını, yasal fatura kimliklerini ve risk sınırlarını organize eden ana modüldür.
            </p>

            {/* Portal Visual Mockup: Cariler */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-gray-500 border-b pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Sanal Ekran: Cari Bilgi Kartı Paneli</span>
                <span className="text-gray-400">Filtrele: Akıllı Cari Arama</span>
              </div>
              <div className="bg-white border rounded-lg p-3 shadow-xs space-y-3 prose max-w-full text-xs">
                <div className="flex flex-col md:flex-row justify-between md:items-center gap-2 border-b pb-2">
                  <div>
                    <h4 className="font-bold text-gray-800 m-0">Ufuk Bilgi Teknolojileri San. Tic. Ltd. Şti.</h4>
                    <span className="text-[10px] bg-emerald-150 text-emerald-800 px-2 py-0.5 rounded-full inline-block mt-1 font-semibold">Tüzel Cari // Müşteri-Alıcı</span>
                  </div>
                  <div className="text-right">
                    <p className="m-0 text-gray-400 text-[10px]">Net Cari Hesap Durumu</p>
                    <p className="m-0 text-sm font-extrabold text-emerald-800">₺142,500.00 Borçlu</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] leading-relaxed">
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-150">
                    <span className="font-semibold block text-gray-505 uppercase text-[9px]">Fatura Bilgileri</span>
                    <p className="m-0 mt-1">VD: Kadıköy Dairesi // No: 9870123456</p>
                    <p className="m-0">Adres: Osmanağa Mh. Söğütlüçeşme Cd. No:44 İstanbul</p>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-150">
                    <span className="font-semibold block text-gray-505 uppercase text-[9px]">Temsilci & Risk Limiti</span>
                    <p className="m-0 mt-1">Sorumlu Personel: <strong>Kadir Can Yılmaz</strong></p>
                    <p className="m-0 text-rose-750">Maksimum Risk Sınırı: ₺200,000.00</p>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border border-slate-150">
                    <span className="font-semibold block text-gray-505 uppercase text-[9px]">İletişim & Onay</span>
                    <p className="m-0 mt-1">E-Posta: info@ufukbt.com</p>
                    <p className="m-0">GSM: +90 (532) 123 4567</p>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">4.1 Granüler Saha Satış Temsilcisi Sınırlaması</h3>
            <p className="text-sm text-gray-700">
              Bu sistemin en kritik kurumsal yeteneği <strong>Müşteri Temsilcisi Atama</strong> altyapısıdır. Şahıs/Tüzel cari açılırken kartın altından bir personel "Satış Temsilcisi" tayin edildiğinde:
            </p>
            <ul className="text-sm space-y-1.5 text-gray-650 pl-5 list-disc">
              <li>Eğer sisteme giriş yapan kullanıcı "admin" değilse, yalnızca <strong>kendisinin sorumlu olduğu carileri</strong> listeleyebilir.</li>
              <li>Diğer satışçıların carilerini, onların bakiyelerini veya telefon numaralarını göremez ve değiştiremez.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">4.2 Cari Hesap Hareket Detayları (Cari Ekstre) ve Taksit Takibi</h3>
            <ul className="text-sm space-y-1.5 text-gray-650 pl-5 list-disc mt-1">
              <li>Her faturanın, tahsilat makbuzunun, tediye fişinin, iade faturasının ve taksit ödemesinin tarihi, evrak numarası, işlem türü ve borç/alacak tutarları net olarak tablo halinde listelenir.</li>
              <li>Seçili tarih aralıklarına göre cari hesap ekstresi süzülebilir, PDF/yazıcı çıktısı alınabilir veya doğrudan müşteriye WhatsApp, SMS ya da E-Posta ile gönderilebilir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 5. CRM & KAMPANYA */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'crm' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Users className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">5. CRM, Müşteri İlişkileri & Kampanya Yönetimi</h2>
            </div>
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Potansiyel müşteri adaylarını (Lead), satış fırsatlarını, müşteri görüşme notlarını takip ettiğiniz ve hedef kitlelere toplu SMS, E-Posta veya WhatsApp kampanyaları düzenleyerek satışlarınızı artırmanızı sağlayan modüldür.
            </p>
            <h3 className="text-base font-bold text-gray-800 mt-4">5.1 Fırsat Pipeline ve Kampanya Özellikleri</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Aday ve Fırsat Yönetimi:</strong> Henüz cari kartı açılmamış potansiyel müşterilerle yapılan telefon/saha görüşmelerini kaydedebilir, "İlk Görüşme", "Teklif Verildi", "Müzakere", "Kazanıldı" aşamalarıyla takip edebilirsiniz.</li>
              <li><strong>Hedefli Kampanya Kurgusu:</strong> Belirli bir şehirdeki, belirli bir ciro üzerindeki veya uzun süredir alım yapmayan müşterileri filtreleyerek özel indirim kampanyaları ve duyurular gönderebilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 6. ÜRÜN ENVANTERİ (ÜRÜNLER) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'urunler' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Package className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">6. Ürün Envanter Kaydı (Stok, Barkod & Toplu İşlemler)</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              İşletmenizin alıp sattığı tüm emtiayı, ticari malları veya hizmet çeşitlerini; barkod, KDV sınıfı, alış/satış fiyatı, tedarik maliyetleri ve kategorileriyle saklayan merkezi stok kütüphanesidir.
            </p>

            {/* Portal Visual Mockup: Ürünler */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-gray-500 border-b pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Sanal Ekran: Envanter Detay Kartı & Toplu İşlem Çubuğu</span>
                <span className="bg-rose-100 text-rose-800 px-2 py-0.5 rounded font-bold inline-flex items-center gap-1"><Trash2 size={10} /> Seçilenleri Sil Aktif</span>
              </div>
              
              <div className="bg-white border rounded-lg p-3 text-xs space-y-3">
                <div className="flex flex-col md:flex-row justify-between md:items-center">
                  <div>
                    <h4 className="font-bold text-gray-800 m-0">Esila Pro Kablosuz Mouse V4</h4>
                    <span className="text-[10px] text-gray-400">Ürün Barkodu: 8699123456789 (EAN-13)</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-black border border-blue-150">Toplam Stok: 240 Adet</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center text-[10px]">
                  <div className="bg-slate-50 p-2 rounded">
                    <span className="text-gray-450 block uppercase">Alış Fiyatı</span>
                    <strong className="text-gray-800 text-xs text-center font-mono">₺650.00</strong>
                  </div>
                  <div className="bg-slate-50 p-2 rounded">
                    <span className="text-gray-450 block uppercase">Önerilen Satış</span>
                    <strong className="text-emerald-800 text-xs text-center font-mono">₺1,200.00</strong>
                  </div>
                  <div className="bg-slate-50 p-2 rounded">
                    <span className="text-gray-450 block uppercase">Vergi Sınıfı</span>
                    <strong className="text-gray-800 text-xs text-center font-mono">%20 KDV</strong>
                  </div>
                  <div className="bg-slate-50 p-2 rounded">
                    <span className="text-gray-450 block uppercase">Kritik Limit</span>
                    <strong className="text-rose-600 text-xs text-center font-bold">15 Adet</strong>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4 font-sans">6.1 Toplu Seçim, Seçilenleri Sil, Fiyat Güncelleme ve Barkod Özellikleri</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Çoklu Ürün Seçimi ve "Seçilenleri Sil" Özelliği:</strong> Ürün listesinin solundaki onay kutularını (checkbox) kullanarak tek tek veya sayfadaki tüm ürünleri seçebilir; üst barda beliren <strong>"Seçilenleri Sil"</strong> butonu ve güvenlik onay penceresi ile birden fazla ürünü veritabanından kalıcı ve güvenli şekilde temizleyebilirsiniz.</li>
              <li><strong>Toplu Fiyat Revizyon Sihirbazı:</strong> Maliyet değişimlerinde belirli bir kategori veya seçili ürünler bazında toplu olarak alış/satış fiyatlarına yüzdesel artış/indirim (+/-%) veya sabit tutar uygulayabilirsiniz.</li>
              <li><strong>Toplu Barkod Etiketi &amp; 7 Hazır Şablon:</strong> Ürün listesinden tekli, çoklu seçimle veya tüm filtrelenmiş ürünler için doğrudan <strong>Toplu Barkod</strong> ekranını açabilirsiniz. <strong>5 termal rulo şablonu</strong> (40×20, 50×30, 60×40, 80×40 Raf Fiyat, 50×30 Karekod) ve <strong>2 A4 tabaka şablonu</strong> (24'lü / 40'lı) arasından seçim yapabilir, 1D/QR kod türü ve etiket alanlarını özelleştirip tek tıkla <em>Stok Kadar</em> adetle canlı önizleyerek yazdırabilirsiniz.</li>
              <li><strong>Excel İle Toplu Ürün Aktarımı:</strong> Binlerce ürünü Excel şablonu üzerinden tek seferde içeri aktarabilir veya mevcut stok listenizi dışa aktarabilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 7. SİPARİŞ YÖNETİMİ (SİPARİŞLER) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'siparisler' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <ShoppingCart className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">7. Sipariş Yönetim Modülü (Alış, Satış & Geçmiş Sipariş Filtreleme)</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Müşterilerinizden toplanan satış siparişleri ile tedarikçi firmalara geçtiğiniz satınalma siparişlerini, lojistik sevk aşamalarını ve geçmiş sipariş arşivini koordine eden ticari akış motorudur.
            </p>

            {/* Portal Visual Mockup: Siparişler */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-gray-500 border-b pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-850">Sipariş İşlem Safhası Simülatörü</span>
                <span className="font-medium">No: ES-2026-613</span>
              </div>

              <div className="flex justify-between items-center max-w-lg mx-auto py-3 relative">
                <div className="absolute top-1/2 left-0 right-0 h-1 bg-emerald-200 -translate-y-1/2 -z-10"></div>
                <div className="flex flex-col items-center bg-white border border-emerald-200 p-1.5 rounded-full z-10 w-8 h-8 justify-center shadow-xs"><CheckCircle2 className="text-emerald-600 w-4 h-4" /></div>
                <div className="flex flex-col items-center bg-white border border-emerald-200 p-1.5 rounded-full z-10 w-8 h-8 justify-center shadow-xs"><CheckCircle2 className="text-emerald-600 w-4 h-4" /></div>
                <div className="flex flex-col items-center bg-emerald-600 border border-emerald-500 p-1.5 rounded-full z-10 w-8 h-8 justify-center text-white shadow-xs"><strong className="text-[10px]">3</strong></div>
                <div className="flex flex-col items-center bg-white border border-gray-200 p-1.5 rounded-full z-10 w-8 h-8 justify-center shadow-xs text-gray-400"><strong className="text-[10px]">4</strong></div>
              </div>
              <div className="grid grid-cols-4 text-[9px] font-bold text-gray-500 text-center max-w-lg mx-auto mt-1">
                <span className="text-emerald-800">Oluşturuldu</span>
                <span className="text-emerald-800">Hazırlanıyor</span>
                <span className="text-emerald-600 font-extrabold">Sevk Edildi</span>
                <span>Tamamlandı</span>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">7.1 Siparişte Rezerve Stok, Kısmi Sevk ve Tamamlama Mantığı</h3>
            <p className="text-sm text-gray-700 leading-relaxed">
              Sipariş statüsü <strong>Oluşturuldu / Hazırlanıyor</strong> durumunda iken eklediğiniz ürünlerin adetleri fiziksel stoktan kalıcı olarak düşülmez; ancak sistemde o siparişe adanmış olarak <strong>rezerve</strong> edilir. Sipariş <strong>Tamamlandı</strong> statüsüne geçirildiğinde:
            </p>
            <ul className="text-sm space-y-1.5 text-gray-650 pl-5 list-disc">
              <li>Müşteri cari hesabına borç (veya alış siparişinde tedarikçi alacak) otomatik işlenir.</li>
              <li>Rezerve edilen stok adetleri ilgili depodan kalıcı olarak düşer ve envanter defteri resmiyet kazanır.</li>
              <li><strong>Gelişmiş Geçmiş Sipariş Filtreleme:</strong> Tarih aralığı, sipariş durumu (Bekleyen, Sevk Edilen, Tamamlanan, İptal), sipariş türü (Alınan/Verilen) ve cari unvanına göre geçmiş siparişleri detaylı süzebilir, Excel/PDF raporu alabilirsiniz.</li>
              <li>Tek tıkla siparişten <strong>E-Fatura / E-Arşiv Fatura</strong> oluşturabilir veya sevkiyat fişi yazdırabilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 8. SATIN ALMA */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'satinalma' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">8. Satın Alma ve Tedarik Zinciri Yönetimi</h2>
            </div>
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Kurum içi departmanlardan gelen satın alma taleplerini onay süreçleriyle yönetebileceğiniz, tedarikçilerden alınan fiyat tekliflerini karşılaştırıp en uygun teklifi satın alma siparişine ve alış faturasına dönüştürebileceğiniz otomasyondur.
            </p>
            <h3 className="text-base font-bold text-gray-800 mt-4">8.1 Satın Alma Akışı</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Kritik Stoktan Otomatik Talep:</strong> Kritik stok seviyesinin altına düşen ürünler için tek tıkla satın alma talep fişi oluşturulur.</li>
              <li><strong>Tedarikçi Teklif Mukayesesi:</strong> Aynı malzeme için farklı toptancılardan alınan birim fiyat, vade ve teslim süresi koşulları yan yana karşılaştırılır.</li>
              <li><strong>Mal Kabul ve Maliyet Güncelleme:</strong> Onaylanan satın alma siparişi depoya ulaştığında stoklar otomatik artar ve ürünlerin son alış maliyetleri güncellenir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 9. ÜRETİM */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'uretim' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Factory className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">9. Üretim Yönetimi (Ürün Reçeteleri / BOM & İş Emirleri)</h2>
            </div>
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Hammadde ve yarı mamullerinizi ürün reçeteleri (BOM - Bill of Materials) altında tanımlayarak üretim iş emirleri oluşturabileceğiniz, fire oranlarını ve birim üretim maliyetlerini takip edebileceğiniz ileri seviye üretim modülüdür.
            </p>
            <h3 className="text-base font-bold text-gray-800 mt-4">9.1 Reçete ve Üretim Tamamlama Prensibi</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc">
              <li><strong>Ürün Reçetesi (BOM) Tanımı:</strong> 1 adet nihai mamul üretmek için hangi hammaddeden kaç birim/gram/metre kullanılacağı ve işçilik/enerji ek maliyetleri reçeteye tanımlanır.</li>
              <li><strong>Otomatik Hammadde Sarfiyatı ve Mamul Girişi:</strong> Üretim iş emri "Tamamlandı" durumuna getirildiğinde, reçetedeki hammaddeler ilgili depodan otomatik düşülür ve üretilen nihai ürün stoğa otomatik eklenir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 10. E-FATURA & E-ARŞİV (EFATURA) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'efatura' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <FileText className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">10. Esila E-Fatura, E-Arşiv ve Termal E-Arşiv Portalı</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Resmi standartlarda, kağıt fatura kesim ihtiyacını ortadan kaldırarak saniyeler içinde kurumsal E-Fatura, E-Arşiv Fatura veya 80mm yazar kasa uyumlu <strong>Termal E-Arşiv Fatura</strong> üreten, taslak fatura yönetimini destekleyen entegrasyon altyapısıdır.
            </p>

            {/* Portal Visual Mockup: EFatura */}
            <div className="my-6 border border-emerald-800/10 rounded-xl bg-slate-100 p-4">
              <div className="bg-white border rounded-lg p-3 shadow-sm max-w-md mx-auto text-xs">
                <div className="flex justify-between items-center border-b pb-2 mb-2">
                  <span className="font-bold text-slate-800 text-[10px] uppercase">Esila E-Fatura Gönderme Arabirimi</span>
                  <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1.5 rounded font-bold">Esila API Bağlantısı Aktif</span>
                </div>
                
                <div className="space-y-2">
                  <div className="bg-slate-50 p-2 rounded border text-[10px] space-y-1">
                    <p className="m-0 text-gray-450 uppercase text-[8px] font-bold">Müşteri VKN/TCKN Sorgulama</p>
                    <p className="m-0 font-bold text-gray-700">3412345678 (Ufuk Bilgi Teknolojileri)</p>
                    <p className="m-0 text-emerald-700">✓ Esila Mükellef Kontrolü: Bu vergi numarası E-Fatura Mükellefidir!</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-center text-[10px]">
                    <div className="bg-slate-50 p-2 rounded">
                      <span className="text-gray-450 block text-[8px] uppercase">Fatura Ön Eki</span>
                      <strong className="text-gray-800 font-mono">ESL2026</strong>
                    </div>
                    <div className="bg-slate-55 p-2 rounded">
                      <span className="text-gray-450 block text-[8px] uppercase">Seçili Şablon</span>
                      <strong className="text-gray-800">Esila Özel Şablon V4</strong>
                    </div>
                  </div>

                  <button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white p-2 rounded text-center text-[10px] font-bold shadow-xs">
                    ETTN KODU ÜRET & ESILA ENTEGRATÖR HAVUZUNA GÖNDER
                  </button>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">10.1 Akıllı Mükellef Sorgulama, Ticari Senaryo, Taslak Kayıt ve Termal E-Arşiv</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Mükellef Otomatik Algılama &amp; Ticari Senaryo:</strong> Müşteriye ait VKN veya TCKN sorgulandığında alıcının E-Fatura mükellefi olup olmadığı otomatik denetlenir; E-Fatura gönderimlerinde varsayılan olarak <strong>Ticari Fatura</strong> senaryosu kullanılır ve çok kalemli satışların tüm satırları eksiksiz olarak XML'e aktarılır.</li>
              <li><strong>Taslak E-Fatura Yönetimi:</strong> Faturayı resmileştirmeden önce <strong>Taslak</strong> olarak kaydedebilir, sonradan kalemlerini, para birimini veya dipnotlarını düzenleyip onaylayabilirsiniz.</li>
              <li><strong>Siparişlerden Toplu E-Fatura / E-Arşiv Dönüştürme:</strong> E-Fatura ekranındaki <strong>"Siparişten Toplu Fatura"</strong> butonuyla henüz faturalanmamış siparişleri arama, durum ve tarih aralığına göre süzüp çoklu seçimle tek seferde <strong>Otomatik (GİB Mükellef Sorgulu)</strong>, <strong>E-Fatura</strong> veya <strong>E-Arşiv</strong> olarak direkt gönderebilir, taslak oluşturabilir ya da gönderim kuyruğuna alabilirsiniz; dövizli siparişler anlık TCMB kuru üzerinden otomatik TL'ye çevrilir.</li>
              <li><strong>Termal E-Arşiv (80mm POS Yazıcı):</strong> Perakende ve saha satışlarında A4 yazıcıya ihtiyaç duymadan, karekodlu (QR) resmi E-Arşiv faturanızı 80mm termal fiş yazıcısından anında basabilirsiniz.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">10.2 Gelen Faturalarda Tam Cari Kimlik Bilgileri ve Otomatik Eşleştirme</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc mt-1.5">
              <li><strong>Eksiksiz Cari Kart Bilgisi Alma:</strong> Gelen e-fatura XML içeriğinden satıcının <strong>tam ünvanı, VKN/TCKN, vergi dairesi, e-posta adresi, telefon numarası ve açık adresi (il/ilçe/mahalle/cadde)</strong> eksiksiz ayrıştırılır; mevcut cari kart güncellenir veya kayıtlı değilse otomatik yeni tedarikçi cari kartı açılır.</li>
              <li><strong>Otomatik Ürün Eşleştirme ve Stok Girişi:</strong> Gelen faturadaki ürün kalemlerini envanterinizle eşleştirerek stoğunu artırır; sistemde olmayan ürünleri otomatik olarak yeni ürün kartı olarak tanımlar.</li>
              <li><strong>Otomatik Ödeme Hatırlatıcı Takvimi:</strong> Faturanın vade tarihini ayrıştırarak <strong>Ajanda</strong> modülüne otomatik ödeme hatırlatması ekler.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">10.3 Dövizli Satışlarda TCMB Kuru ile Otomatik TL Fatura Dönüşümü</h3>
            <ul className="text-sm space-y-2 text-gray-650 pl-5 list-disc mt-1.5">
              <li><strong>Canlı TCMB Kur Çekimi:</strong> USD, EUR, GBP gibi yabancı para birimleriyle oluşturulan satış ve siparişlerde fatura kesimi sırasında <strong>T.C. Merkez Bankası (TCMB)</strong> günlük döviz satış kuru otomatik çekilir.</li>
              <li><strong>Tam TL Hesaplama &amp; Kur İbaresi:</strong> Tüm satır birim fiyatları, iskonto, KDV ve genel toplam tutarları anlık TCMB kuru üzerinden <strong>TL (TRY)</strong> cinsine dönüştürülür. Kullanılan <strong>TCMB döviz kuru, kur tarihi ve orijinal döviz tutarı</strong> hem resmi UBL-TR XML fatura notlarına hem de A4 ve 80mm termal çıktılara otomatik yazdırılır.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 11. E-İRSALİYE & DEPO MAL KABUL (EIRSALIYE) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'eirsaliye' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Truck className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">11. E-İrsaliye Yönetimi (Giden/Gelen) ve Depo Mal Kabul Onayı</h2>
            </div>

            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Mal sevkiyatlarınızı GİB standartlarında UBL-TR <strong>DespatchAdvice</strong> formatında elektronik olarak düzenlemenizi, satış kayıtlarından doğrudan irsaliye kesmenizi ve tedarikçilerden gelen e-irsaliyeleri <strong>Depo Mal Kabul</strong> süreciyle onaylayarak stoğa almanızı sağlayan tam entegre sevkiyat modülüdür.
            </p>

            {/* Portal Visual Mockup: E-İrsaliye */}
            <div className="my-6 border border-emerald-800/15 rounded-xl bg-slate-900 text-slate-100 p-4">
              <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-3 text-[10px]">
                <span className="font-bold text-emerald-400 uppercase tracking-wider">ESİLA E-İRSALİYE // SEVKİYAT &amp; MAL KABUL</span>
                <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold">GİB UBL-TR 1.2 Aktif</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3 space-y-1.5">
                  <span className="text-[9px] text-emerald-400 font-bold uppercase block">Giden E-İrsaliye (Satıştan / Manuel)</span>
                  <p className="text-[11px] font-bold text-white m-0">İrsaliye No: IRS2026000000142</p>
                  <p className="text-[10px] text-slate-300 m-0">Şoför, Araç Plakası, Taşıyıcı VKN ve Fiili Sevk Saati ile tek tıkla gönderim.</p>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-3 space-y-1.5">
                  <span className="text-[9px] text-amber-400 font-bold uppercase block">Gelen E-İrsaliye → Depo Mal Kabul</span>
                  <p className="text-[11px] font-bold text-white m-0">Hedef Depo: Merkez Ana Depo</p>
                  <p className="text-[10px] text-slate-300 m-0">Kabul / Kısmi Kabul yanıtı (ReceiptAdvice) + seçili depoya otomatik stok girişi.</p>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">11.1 Satışlardan ve Manuel Olarak Giden E-İrsaliye Kesimi</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Satışlar Ekranından Doğrudan Kesim:</strong> <em>Satışlar</em> listesindeki her kaydın yanından veya çoklu seçimle seçili satışlar için doğrudan <strong>E-İrsaliye</strong> oluşturabilirsiniz.</li>
              <li><strong>Otomatik Seri &amp; GB/PK Etiket Çekimi:</strong> Entegratör web servisinden firmanıza tanımlı Gönderici Birim (GB), Posta Kutusu (PK) etiketleri ve irsaliye seri ön ekleri tek tıkla senkronize edilir.</li>
              <li><strong>Sevkiyat &amp; Taşıyıcı Bilgileri:</strong> Fiili sevk tarihi/saati, araç plakası, şoför ad-soyad/TCKN veya kargo/taşıyıcı firma bilgileriyle eksiksiz UBL-TR irsaliye çıktısı ve PDF/A4 yazdırma desteklenir.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">11.2 Gelen E-İrsaliyelerin Depo Mal Kabul Onayına Gönderilmesi</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Depo Seçimli Mal Kabul Onayı:</strong> Tedarikçilerden gelen e-irsaliyeler <em>Gelen E-İrsaliyeler</em> sekmesinde listelenir ve <strong>Depo Mal Kabul Onayı</strong> penceresi üzerinden teslim alınan hedef depo seçilir.</li>
              <li><strong>Miktar Doğrulama &amp; İrsaliye Yanıtı:</strong> Gelen ürün kalemleri tek tek kontrol edilerek tam kabul, kısmi kabul veya eksik/red miktarları girilir; resmi <strong>İrsaliye Yanıtı (ReceiptAdvice)</strong> gönderilir.</li>
              <li><strong>Otomatik Stok ve Cari Güncelleme:</strong> Mal kabul onaylandığı anda kabul edilen miktarlar seçtiğiniz deponun envanterine otomatik olarak giriş yapılır ve stok hareket geçmişine işlenir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 12. E-MÜSTAHSİL MAKBUZU (EMUSTAHSIL) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'emustahsil' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Sprout className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-805 my-0">12. E-Müstahsil Makbuzu (E-MM), Alış İşlemi, Toplu Gönderim &amp; Excel Aktarım</h2>
            </div>

            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Deftere tabi olmayan çiftçi ve müstahsillerden yapılan tarımsal/hayvansal ürün alımlarında resmi <strong>E-Müstahsil Makbuzu (E-MM)</strong> düzenlemenizi, alış kaydı oluşturup tekli veya toplu makbuz kesmenizi ve Excel dosyasından toplu veri aktarmanızı sağlayan tam entegre modüldür.
            </p>

            {/* Portal Visual Mockup: E-Müstahsil */}
            <div className="my-6 border border-emerald-800/15 rounded-xl bg-slate-900 text-slate-100 p-4">
              <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-3 text-[10px]">
                <span className="font-bold text-emerald-400 uppercase tracking-wider">ESİLA E-MÜSTAHSİL // ALIŞ &amp; TOPLU E-MM</span>
                <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold">Web Servis Seri No + Excel Aktarım</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-2.5">
                  <span className="text-[9px] text-emerald-400 font-bold uppercase block">1. Alış &amp; Direkt E-MM</span>
                  <p className="text-[10px] text-slate-300 m-0 mt-1">Müstahsil alışı kaydedilir, stok ve cari işlenir, tek tıkla E-MM kesilir.</p>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-2.5">
                  <span className="text-[9px] text-amber-400 font-bold uppercase block">2. Toplu Seçim &amp; Gönderim</span>
                  <p className="text-[10px] text-slate-300 m-0 mt-1">Seçili alış kayıtları sırayla resmi E-MM olarak entegratöre iletilir.</p>
                </div>
                <div className="bg-slate-850 border border-slate-800 rounded-lg p-2.5">
                  <span className="text-[9px] text-blue-400 font-bold uppercase block">3. Excel İçeri Aktarım</span>
                  <p className="text-[10px] text-slate-300 m-0 mt-1">Hazır Excel şablonu ile onlarca müstahsil alışı saniyeler içinde yüklenir.</p>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">12.1 Web Servisten Seri No Çekme &amp; Yasal Kesinti Hesaplama</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Web Servisten Otomatik Seri Çekme:</strong> Entegratör hesabınızda tanımlı <strong>E-MM seri ön ekleri</strong> ve güncel sıra numaraları web servisten otomatik çekilir; manuel seri hatası önlenir.</li>
              <li><strong>Otomatik Kesinti Hesaplaması:</strong> Gelir Vergisi Stopajı (GV), SGK/Bağ-Kur kesintisi, Ticaret Borsası tescil ücreti ve Mera Fonu oranları brüt tutar üzerinden otomatik hesaplanarak net ödenecek tutar belirlenir.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">12.2 Müstahsil Alış İşlemi, Toplu E-MM Gönderimi ve Excel Aktarımı</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Alış Sonrası Direkt E-MM Kesimi:</strong> <em>Alış İşlemleri</em> sekmesinden yeni müstahsil alışı oluşturduğunuzda ürün stoğa, tutar cari hesaba işlenir ve tek tıkla anında <strong>E-MM Kes</strong> butonuyla resmi makbuza dönüştürülür.</li>
              <li><strong>Çoklu Seçimle Toplu Gönderim:</strong> Henüz makbuzu kesilmemiş birden fazla alış kaydını onay kutularıyla seçip <strong>Seçilenleri Toplu E-MM Gönder</strong> butonuyla arka arkaya resmi makbuz olarak iletebilirsiniz.</li>
              <li><strong>Excel ile Toplu İçeri Aktarım:</strong> <strong>Excel Şablonu İndir</strong> ile örnek dosyayı indirip çiftçi TCKN, ad-soyad, ürün, miktar, birim fiyat ve kesinti oranlarını doldurarak <strong>Excel'den Aktar</strong> butonuyla tüm kayıtları tek seferde sisteme yükleyebilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 13. ÇOKLU DEPO & SEVK (DEPO) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'depo' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Warehouse className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-855 my-0">13. Çoklu Depo Yönetimi, Depolar Arası Sevk ve Mal Kabul</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              İşletmenizin şubeleri, merkez ambarı veya araç depoları arasındaki güncel stok dağılımını izleyen ve kontrollü ürün transferini sağlayan lokasyon bazlı envanter modülüdür.
            </p>

            {/* Portal Visual Mockup: Depo */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-gray-500 border-b pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Depolar Arası Sevk Formu Simülasyonu</span>
                <span className="text-xs bg-emerald-50 text-emerald-805 px-2 rounded">Onay Durumu: Sevk Edildi</span>
              </div>

              <div className="bg-white border rounded-lg p-3 text-xs space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-50 p-2 rounded">
                    <span className="text-gray-400 block text-[9px] uppercase">Çıkış Kaynak Deposu</span>
                    <strong className="text-gray-800 text-[11px]">Merkez Lojistik Deposu</strong>
                  </div>
                  <div className="bg-emerald-50 p-2 rounded">
                    <span className="text-emerald-700/80 block text-[9px] uppercase">Giriş Hedef Deposu</span>
                    <strong className="text-emerald-800 text-[11px]">Kadıköy Şube Deposu</strong>
                  </div>
                </div>

                <div className="border border-slate-100 rounded text-[10px]">
                  <div className="bg-slate-50 p-1.5 font-bold border-b flex justify-between">
                    <span>Sevk Edilen Malzeme</span>
                    <span>Gönderilen Adet</span>
                  </div>
                  <div className="p-2 flex justify-between border-b">
                    <span>Esila Pro Kablosuz Mouse</span>
                    <strong className="font-mono text-emerald-850">40 Adet</strong>
                  </div>
                  <div className="p-2 flex justify-between">
                    <span>USB Type-C Hub 6in1</span>
                    <strong className="font-mono text-emerald-850">15 Adet</strong>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">13.1 Çoklu Depo Çalışma Akışı ve Gelen E-İrsaliye Mal Kabulü</h3>
            <p className="text-sm text-gray-700 leading-relaxed">
              Her ürünün tanımlanan her deponun gözünde ayrı stok miktarları tutulur. Şubeler veya depolar arası ürün gönderirken <strong>Depolar Arası Sevk Fişi</strong> kullanılır. Fiş onaylandığında kaynak depodaki stok miktarı azalırken hedef depodaki stok miktarı otomatik olarak artar ve sevk irsaliyesi basılabilir. Ayrıca <strong>Depo → Mal Kabul</strong> akışı üzerinden gelen E-İrsaliyeler ilgili depoya onaylanarak fiziki stok girişi doğrudan kayıt altına alınır.
            </p>
          </section>

          {/* ========================================================= */}
          {/* 14. STOK SAYIM & DENETİM (SAYIM) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'sayim' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <ScanLine className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-855 my-0">14. Sesli &amp; Barkodlu Stok Sayımı ve Fiili Envanter Sapma Denetimi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Fiziki raftaki gerçek mal sayıları ile bilgisayardaki teorik stok durumunu mukayese eden, aradaki fark raporlarını üreterek stok kaçaklarını saptayan denetim modülüdür.
            </p>

            {/* Portal Visual Mockup: Sayim */}
            <div className="my-6 border border-gray-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-gray-500 border-b pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Sanal Ekran: Sayım Defteri Fark Raporu</span>
                <span className="text-rose-600 bg-rose-50 px-2 rounded-full font-bold">Sayım Farkı Tespit Edildi</span>
              </div>

              <div className="overflow-x-auto text-[10px]">
                <table className="w-full text-left bg-white border divide-y divide-gray-150">
                  <thead className="bg-slate-100 font-bold text-gray-700">
                    <tr>
                      <th className="p-2">Malzeme Adı</th>
                      <th className="p-2">Sistem Stoğu</th>
                      <th className="p-2">Sayılan (Fiili)</th>
                      <th className="p-2">Fark / Sapma</th>
                      <th className="p-2">Finans Fark Fişi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-gray-650">
                    <tr>
                      <td className="p-2 font-medium">Esila Pro Kablosuz Mouse</td>
                      <td className="p-2 font-mono">152 Adet</td>
                      <td className="p-2 font-mono">150 Adet</td>
                      <td className="p-2 font-bold text-red-650 font-mono">-2 Adet (Eksik)</td>
                      <td className="p-2"><span className="bg-rose-100 text-rose-800 px-1 py-0.2 rounded text-[7px] font-bold">Stok Gideri</span></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-medium">USB Type-C Hub 6in1</td>
                      <td className="p-2 font-mono">45 Adet</td>
                      <td className="p-2 font-mono">46 Adet</td>
                      <td className="p-2 font-bold text-emerald-650 font-mono">+1 Adet (Fazla)</td>
                      <td className="p-2"><span className="bg-emerald-100 text-emerald-800 px-1 py-0.2 rounded text-[7px] font-bold">Stok Geliri</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">14.1 Sayım Onaylama, Mobil Kamera ve Sesli Stok Sayımı</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Barkod &amp; Kamera ile Hızlı Sayım:</strong> Mağaza personeli el terminali veya cep telefonu kamerası ile rafları taratıp sayılan adeti sisteme girdiğinde, sistem anlık olarak sapma raporu üretir. <strong>Sayımı Onayla ve Stoğu Güncelle</strong> butonuna basıldığında stoklar fiili sayılan adetlere eşitlenir.</li>
              <li><strong>Sesli Stok Sayımı (Eller Serbest):</strong> Mikrofon butonunu aktif ederek <em>"Mouse 25 adet"</em> veya <em>"Kablo ekle 10"</em> gibi Türkçe sesli komutlarla barkod okutmadan hızlı stok sayımı yapabilirsiniz.</li>
              <li><strong>Türkçe Büyük/Küçük Harf Duyarsız Akıllı Eşleştirme:</strong> Ürün kartlarınız tamamen BÜYÜK HARF, küçük harf veya karışık yazılmış olsa dahi Türkçe karakterler (<code>I/ı, İ/i, Ş/ş, Ğ/ğ, Ü/ü, Ö/ö, Ç/ç</code>) otomatik normalize edilerek sesli sayımda ürünler eksiksiz bulunur.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 15. KASA, BANKA & EKSTRE MUTABAKATI (KASA) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'kasa' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Wallet className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">15. Kasa, Banka Hesapları, MT940/Excel Ekstre &amp; Gider Yönetimi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              İşletmenizin sıcak para girdi ve çıktılarını takip eden Nakit, Kredi Kartı POS, PayTR Sanal POS ve Banka hesaplarını; banka ekstre mutabakatlarını ve şirket genel giderlerini tek merkezden yönetmenizi sağlar.
            </p>

            {/* Portal Visual Mockup: Kasa */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-slate-500 border-b border-slate-200 pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Kasa &amp; Banka Dağılım Özeti</span>
                <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">MT940 / Excel / PayTR Aktif</span>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-center">
                <div className="bg-white border border-slate-200 p-3 rounded-lg">
                  <span className="text-slate-500 text-[10px] block uppercase font-medium">Merkez Nakit Kasası</span>
                  <p className="m-0 text-base font-bold text-slate-900 font-mono tabular-nums mt-1">₺145.200,00</p>
                  <span className="text-[10px] text-emerald-700 font-medium mt-1 inline-block">Günlük Kasa Mutabık</span>
                </div>
                <div className="bg-white border border-slate-200 p-3 rounded-lg">
                  <span className="text-slate-500 text-[10px] block uppercase font-medium">Banka &amp; PayTR POS</span>
                  <p className="m-0 text-base font-bold text-blue-700 font-mono tabular-nums mt-1">₺101.750,00</p>
                  <span className="text-[10px] text-blue-700 font-medium mt-1 inline-block">Otomatik Tahsilat &amp; Ekstre</span>
                </div>
                <div className="bg-white border border-slate-200 p-3 rounded-lg">
                  <span className="text-slate-500 text-[10px] block uppercase font-medium">Aylık Genel Gider</span>
                  <p className="m-0 text-base font-bold text-rose-700 font-mono tabular-nums mt-1">₺34.900,00</p>
                  <span className="text-[10px] text-rose-700 font-medium mt-1 inline-block">Elektrik, Kira, Personel</span>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">15.1 Günlük Kasa Kapatma ve Gider Tasnifi</h3>
            <p className="text-sm text-gray-700 leading-relaxed">
              Her akşam gün sonu alınırken fiziki çekmecedeki nakit para ile sistemdeki "Nakit Kasası" bakiyesi mutabık kılınır. Gider kaydederken kategori seçilmesi, Raporlar modülündeki <strong>Nakit Akışı</strong> ve <strong>Kar/Zarar</strong> analizlerine doğrudan yansır.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">15.2 Banka Ekstreleri (MT940 / Web Servis / Evrensel Excel) ve PayTR Aktarımı</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>MT940 &amp; Banka Entegrasyonları:</strong> Ziraat Bankası, Vakıf Katılım ve Enpara.com hesap ekstrelerinizi MT940, CSV veya Excel formatında içeri aktarabilir; açıklama ve IBAN üzerinden carilerle otomatik eşleştirip mükerrer kayıt engellemesiyle kasa/banka hareketlerine işleyebilirsiniz.</li>
              <li><strong>Evrensel Banka Excel Ekstre Aktarımı:</strong> Herhangi bir bankadan aldığınız Excel hesap dökümünü sütun eşleştirme sihirbazıyla tek tıkla sisteme aktarabilirsiniz.</li>
              <li><strong>PayTR Otomatik Kasa / Banka İşleme:</strong> PayTR Sanal POS üzerinden onaylanan kart tahsilatları, PayTR ayarlarında seçtiğiniz varsayılan Kasa veya Banka hesabına otomatik olarak gelir kaydı oluşturur.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 16. PAYTR SANAL POS, ÖDEME LİNKİ & DİJİTAL MAKBUZ */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'paytr' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <CreditCard className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">16. PayTR Sanal POS, Ödeme Linki &amp; Dijital Ödeme Makbuzu</h2>
            </div>

            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Hızlı Satış, Cari Hesaplar, Fiyat Teklifleri ve Arıza/Teknik Servis formlarından 3D Secure korumalı kredi/banka kartı tahsilatı almanızı, müşterilere QR/WhatsApp/E-Posta ile online ödeme linki göndermenizi ve onaylanan tahsilatları otomatik olarak <strong>Cari Hesap</strong> ile <strong>Kasa/Banka</strong> kayıtlarına işlemenizi sağlayan ödeme altyapısıdır.
            </p>

            {/* Visual Mockup: PayTR Confirmation & Sync */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-4">
              <div className="flex flex-wrap justify-between items-center gap-2 text-[10px] text-slate-500 border-b border-slate-200 pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">PayTR 3D Secure Tahsilat &amp; Otomatik Muhasebe Akışı</span>
                <span className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">Cari + Kasa Otomatik İşleme</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-emerald-700 block">1. Ödeme &amp; Link Oluşturma</span>
                  <p className="text-[11px] font-semibold text-slate-900 m-0">iFrame 3D Secure / PayTR Link</p>
                  <p className="text-[11px] text-slate-600 m-0">Satış, Cari, Teklif ve Arıza ekranlarından anında kart tahsilatı veya paylaşılabilir ödeme linki.</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-blue-700 block">2. Dijital Ödeme Makbuzu</span>
                  <p className="text-[11px] font-semibold text-slate-900 font-mono tabular-nums m-0">₺4.850,00 · REF #PTR2026</p>
                  <p className="text-[11px] text-slate-600 m-0">Başarılı ödeme sonrası modern onay ekranı, referans kopyalama, taksit özeti ve tek tıkla yazdırma.</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-700 block">3. Otomatik Muhasebe &amp; Log</span>
                  <p className="text-[11px] font-semibold text-slate-900 m-0">Cari Alacak + Kasa/Banka Girişi</p>
                  <p className="text-[11px] text-slate-600 m-0">Callback onayıyla anında işlenir; başarısız denemeler hata kodu ve nedeni ile kayıt altına alınır.</p>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">16.1 Üye İşyeri Başvurusu, Kurulum ve Test / Canlı Mod</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Hızlı PayTR Başvurusu:</strong> Henüz PayTR mağazanız yoksa <em>Ayarlar → PayTR Sanal POS</em> ekranındaki <strong>PayTR Üye İşyeri Başvurusu</strong> bağlantısıyla doğrudan başvuru yapabilirsiniz.</li>
              <li><strong>Mağaza Bilgileri ve Bildirim URL (Callback):</strong> PayTR panelinden aldığınız <code>Merchant ID</code>, <code>Merchant Key</code> ve <code>Merchant Salt</code> değerlerini girip, ekranda otomatik üretilen <strong>Bildirim URL</strong> adresini PayTR mağaza ayarlarınıza kopyalamanız yeterlidir.</li>
              <li><strong>Bağlantı Testi ve Taksit Seçenekleri:</strong> <em>Test Modu</em> ile sanal kart denemeleri yapabilir, <strong>PayTR Bağlantısını Test Et</strong> butonuyla anahtarları doğrulayabilir, taksit üst limitini ve tahsilatların aktarılacağı varsayılan Kasa/Banka hesabını belirleyebilirsiniz.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">16.2 Onay Sonrası Otomatik Cari &amp; Kasa İşleme ve Modern Dijital Makbuz</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>Otomatik Cari &amp; Kasa Aktarımı:</strong> PayTR ödeme onayı (callback) ulaştığında ilgili müşterinin cari hesabına alacak tahsilatı, seçili Kasa/Banka hesabına ise tutar girişi mükerrer işlem oluşturmadan otomatik işlenir. İhtiyaç halinde <em>Son PayTR Tahsilatları</em> tablosundaki <strong>Cari &amp; Kasaya İşle</strong> butonuyla tek tıkla eşitleme yapılabilir.</li>
              <li><strong>Modern Ödeme Onay &amp; Makbuz Ekranı:</strong> Ödeme tamamlandığında hem panel içinde hem de müşterinin açtığı ödeme, teklif ve arıza sayfalarında ödenen tutarı, kopyalanabilir işlem referans numarasını, tarih/saat, taksit ve kalem özetini gösteren modern onay makbuzu açılır ve tek tıkla yazdırılabilir.</li>
              <li><strong>Genişletilmiş Hata Loglama:</strong> Mağaza pasifliği, test/canlı mod uyumsuzluğu veya kart reddi gibi durumlarda işlemin aşaması, hata kodu ve nedeni <em>Son PayTR Tahsilatları</em> listesinde açıkça görüntülenir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 17. ÇEK & SENET TAKİBİ */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'ceksenet' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <DollarSign className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">17. Çek &amp; Senet Portföy Takibi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Alınan ve verilen çeklerin/senetlerin vade, portföy durumu, ciro, banka tahsilat ve karşılıksız/protesto gibi aşamalarını dijital olarak yönetebileceğiniz finansal evrak takip merkezidir.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">17.1 Portföy &amp; Ciro İşlemleri</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc mt-1.5">
              <li>Müşterilerden tahsilat olarak alınan çekler sistemde "Portföyde" durumunda saklanır ve cari bakiyeden düşülür.</li>
              <li>Portföydeki müşteri çeklerini ödeme olarak tedarikçinize ciro edebilir, tek tıkla "Ciro Edildi" konumuna güncelleyebilirsiniz.</li>
              <li>Kendi firmanıza ait keşide ettiğiniz çek ve senetlerin yaklaşan vadelerini takip ederek nakit akışınızı planlayabilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 18. DÖKÜMAN YÖNETİMİ */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'dokumanlar' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <BookOpen className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">18. Kurumsal Döküman ve Dijital Arşiv Yönetimi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Fatura, teklif, irsaliye, sözleşme, imza sirküleri ve vergi levhası gibi kurum içi veya carilerle ilgili resmi belgeleri bulut depolama mantığıyla saklayan, etiket ve kategori tabanlı akıllı dosya arşiv modülüdür.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">18.1 Akıllı Kategorilendirme ve Hızlı Arama</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc mt-1.5">
              <li>Dosyaları türlerine göre (Fatura, Teklif, Sözleşme, Resmi Evrak vb.) otomatik simgelerle görüntüleyebilirsiniz.</li>
              <li>Eklediğiniz dosyalara özel etiketler ekleyerek binlerce belge arasından saniyeler içinde filtreleme yapabilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 19. PERSONEL & GRANÜLER İZİN (PERSONEL) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'personel' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <UserCheck className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">19. Personel, Puantaj, Maaş Bordrosu &amp; İzin Onayları</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              İşletmenizde çalışan personellerin özlük dosyalarını, günlük puantaj ve mesai hesaplarını, maaş bordrolarını, avans/prim ödemelerini, yıllık izin dökümlerini ve izin onay akışlarını yöneten İK modülüdür.
            </p>

            {/* Portal Visual Mockup: Personel */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between items-center text-[10px] text-slate-500 border-b border-slate-200 pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Kısıtlı Kullanıcı İzin &amp; Bordro Paneli</span>
                <span className="text-[10px] bg-amber-50 text-amber-800 border border-amber-200 font-semibold px-2 py-0.5 rounded">Hassas Yetki Koruması</span>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                <div className="flex justify-between border-b border-slate-100 pb-1.5">
                  <span className="font-semibold text-slate-800">Ad Soyad: Aylin Kaya (Ön Muhasebe)</span>
                  <span className="text-slate-500">Şablon: Muhasebe / Finans</span>
                </div>
                
                <p className="text-[10px] m-0 text-slate-500">Örnek Modül İzin Özeti:</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px] leading-relaxed">
                  <div className="p-1.5 px-2 rounded bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">✓ Kasa &amp; E-Fatura</div>
                  <div className="p-1.5 px-2 rounded bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">✓ PayTR Tahsilat</div>
                  <div className="p-1.5 px-2 rounded bg-rose-50 text-rose-800 font-semibold border border-rose-200">✗ İzin Onayları</div>
                  <div className="p-1.5 px-2 rounded bg-rose-50 text-rose-800 font-semibold border border-rose-200">✗ Sistem Ayarları</div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">19.1 Puantaj, Maaş Bordrosu ve Personel İzin Onay Yetkisi</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Puantaj ve Mesai Hesaplama:</strong> Çalışanların aylık çalışma günleri, fazla mesai saatleri, kesintiler, avanslar ve primler üzerinden net hak edişleri otomatik hesaplanır.</li>
              <li><strong>Resmi Maaş Bordrosu Çıktısı:</strong> Hesaplanan maaşlar için imzalı A4 Maaş Bordrosu ve Tediye Pusulası oluşturulur.</li>
              <li><strong>Hassas İzin Onay Kontrolü:</strong> <em>Personel İzin Onayları</em> yetkisi varsayılan olarak standart kullanıcılarda kapalıdır; yalnızca Admin veya bu yetki açıkça tanımlanmış yöneticiler izin taleplerini onaylayabilir/reddedebilir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 20. CARİ MUTABAKAT (MUTABAKAT) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'mutabakat' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Handshake className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">20. Dijital Cari Mutabakat (BA/BS &amp; Bakiye) ve Bulut Onaylama</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Müşterileriniz ve tedarikçileriniz ile aranızdaki dönem sonu bakiyelerinin karşılıklı uyuşup uyuşmadığını, kağıt mektup göndermeden doğrudan e-posta veya WhatsApp üzerinden şifreli link göndererek doğrulayan dijital mutabakat otomasyonudur.
            </p>

            {/* Portal Visual Mockup: Mutabakat */}
            <div className="my-6 border border-emerald-600/25 rounded-xl bg-slate-900 text-slate-100 p-4 max-w-lg mx-auto">
              <div className="border-b border-emerald-950 pb-2 mb-3 text-center text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                ESİLA SECURE VERIFICATION // MUTABAKAT
              </div>
              <p className="text-[11px] leading-relaxed text-slate-300">
                Sayın Müşteri Yetkilisi, sistemlerimizde kayıtlı bakiye dökümünüz aşağıdadır:
              </p>
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 my-2.5 text-center">
                <span className="text-[9px] text-slate-400 font-medium block uppercase tracking-wide">Dönem Sonu Karşılıklı Bakiye</span>
                <p className="text-xl font-bold text-emerald-400 font-mono tabular-nums m-0 mt-0.5">₺87.950,00 <span className="text-xs font-normal text-slate-300">Borç Bakiye</span></p>
              </div>
              
              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <button className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold p-1.5 rounded text-center">✓ BAKİYE DOĞRUDUR</button>
                <button className="bg-rose-600 hover:bg-rose-700 text-white font-bold p-1.5 rounded text-center">✗ REDDET / İTİRAZ ET</button>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">20.1 Online Doğrulama Linki, WhatsApp ve E-Posta Gönderimi</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li>Her mutabakat kaydı için benzersiz güvenlik token'ı içeren <strong>Onay Paylaşım Linki</strong> üretilir.</li>
              <li>Müşteri linke tıklayıp "Bakiye Doğrudur" veya "İtiraz Et" butonuna bastığında, mutabakat durumu panelinizde anında güncellenir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 21. ARIZA & TEKNİK SERVİS (ARIZA) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'ariza' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Wrench className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">21. Arıza Kayıtları, Teknik Servis, Otomatik IBAN &amp; PayTR Online Ödeme</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Tamir, garanti veya periyodik bakım amacıyla getirilen cihazların seri numaralarından takibini, yedek parça kullanımını, otomatik firma Banka/IBAN paylaşımını, PayTR kredi kartı ile online servis tahsilatını ve tek tıkla satış siparişine dönüştürmeyi sağlayan teknik servis modülüdür.
            </p>

            {/* Portal Visual Mockup: Ariza */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-4 text-xs">
              <div className="flex justify-between items-center text-[10px] text-slate-500 border-b border-slate-200 pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Servis İş Emri Kabul &amp; Ödeme Özeti</span>
                <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-semibold">PayTR + Otomatik IBAN Aktif</span>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[10px] leading-relaxed">
                  <div>
                    <span className="text-slate-500 block uppercase text-[9px]">Marka &amp; Model</span>
                    <strong className="text-slate-800">Esila Pro Soundbar V12</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block uppercase text-[9px]">Cihaz Seri No</span>
                    <strong className="text-slate-800 font-mono">SN987654321A</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block uppercase text-[9px]">Ödeme Seçenekleri</span>
                    <strong className="text-emerald-800">PayTR 3D Kart · Havale/IBAN</strong>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">21.1 Seri Numarası, Periyodik Bakım, QR Takip ve Siparişe Çevirme</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc leading-relaxed">
              <li><strong>Seri Numarası ve Periyodik Bakım:</strong> Cihaza bakım periyodu girildiğinde, sistem teslim tarihinden ilgili ay kadar sonrasına Ajanda'da otomatik <strong>Periyodik Bakım İş Emri</strong> oluşturur.</li>
              <li><strong>QR Kodlu Servis Fişi (A4 &amp; 80mm Termal):</strong> Kabul fişi üzerindeki QR kodu okutan müşteri, cihazının tamir durumunu online olarak sorgulayabilir.</li>
              <li><strong>Tek Tıkla Satış Siparişine Çevirme:</strong> Tamamlanan arıza formunu <strong>Siparişe Çevir</strong> butonuyla doğrudan satış siparişine aktarabilirsiniz; kullanılan tüm yedek parçalar ve işçilik kalemleri siparişe eksiksiz yansır.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">21.2 Arıza Formunda PayTR Online Ödeme ve Otomatik Firma Banka / IBAN</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc leading-relaxed">
              <li><strong>Otomatik Firma Banka / IBAN Çekimi:</strong> <em>Ayarlar → Genel</em> ekranında kayıtlı Banka Adı ve IBAN bilgisi (boş ise Kasa/Banka modülündeki ilk kayıtlı IBAN'lı banka hesabı) arıza formu detay ekranına, A4/80mm/PDF çıktılara, toplu e-posta PDF'lerine ve müşterinin online onay sayfasına otomatik yazdırılır.</li>
              <li><strong>Arıza Formundan Kredi Kartı ile Ödeme:</strong> Hem panel içinden hem de müşteriye gönderilen doğrulamalı Arıza Formu bağlantısından <strong>PayTR 3D Secure</strong> ile doğrudan kart tahsilatı yapılabilir; ödeme tamamlandığında modern dijital makbuz gösterilir ve kayıt cari/kasaya işlenir.</li>
              <li><strong>PayTR Hata Tanılama:</strong> Kart ödeme denemesinde mağaza veya banka kaynaklı bir hata oluşursa neden, aşama ve hata kodu anında <em>Ayarlar → PayTR Sanal POS</em> işlem geçmişine kaydedilir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 22. AJANDA & GÖREV TAKVİMİ (AJANDA) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'ajanda' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <CalendarDays className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">22. Ajanda, Görev Atama ve Konsolide İş Takvimi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Şirketinizin tüm saha operasyonlarını, müşteri ziyaretlerini, gelen fatura son ödeme günlerini, çek/senet vadelerini ve periyodik teknik servis bakımlarını tek bir ticari takvimde birleştiren planlama modülüdür.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">22.1 Otomatik Entegre Hatırlatıcılar</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Fatura ve Çek Vadeleri:</strong> Gelen faturaların ve çek/senetlerin vade günleri takvime otomatik işlenir.</li>
              <li><strong>Görev Atama (To-Do):</strong> Personellere gün ve saat bazlı ticari görev atanabilir, tamamlanma durumları izlenebilir.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 23. RAPORLAR (RAPORLAR) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'raporlar' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <TrendingUp className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">23. Gelişmiş Finansal Raporlar, Nakit Akışı &amp; KDV Analizi</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Mali müşavirinizin ve yöneticilerin iki tarih aralığında <strong>Nakit Akışı (Cash Flow)</strong>, vergi kırılımları, ürün/cari karlılığı, KPI hedefleri ve ölü stokları analiz ettiği Excel/CSV ihracat uyumlu raporlama merkezidir.
            </p>

            {/* Portal Visual Mockup: Raporlar & Nakit Akisi */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-3">
              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                <div className="flex justify-between items-center border-b border-slate-100 pb-1.5">
                  <span className="font-bold text-slate-800 text-[10px] uppercase">Nakit Akışı (Cash Flow) &amp; KDV Konsolidasyon Raporu</span>
                  <span className="text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-semibold">CSV / Excel İhracat</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-[10px] py-1">
                  <div className="bg-emerald-50 p-2 rounded border border-emerald-200">
                    <span className="text-emerald-700 block">Toplam Nakit Girişi</span>
                    <strong className="text-emerald-900 font-mono tabular-nums text-xs">₺412.800,00</strong>
                  </div>
                  <div className="bg-rose-50 p-2 rounded border border-rose-200">
                    <span className="text-rose-700 block">Toplam Nakit Çıkışı</span>
                    <strong className="text-rose-900 font-mono tabular-nums text-xs">₺184.300,00</strong>
                  </div>
                  <div className="bg-blue-50 p-2 rounded border border-blue-200">
                    <span className="text-blue-700 block">Net Nakit Akışı</span>
                    <strong className="text-blue-900 font-mono tabular-nums text-xs">+₺228.500,00</strong>
                  </div>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">23.1 Nakit Akışı (Cash Flow) Sekmesi</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Detaylı Nakit Akışı Analizi:</strong> Seçilen dönemdeki toplam nakit girişleri, nakit çıkışları, net nakit akışı, tahsilat oranı, ödeme yöntemi dağılımı (Nakit, Kredi Kartı, PayTR, Havale/EFT) ve günlük nakit hareketleri grafiksel ve tablosal olarak sunulur.</li>
              <li><strong>Tek Tıkla CSV / Excel Aktarımı:</strong> Nakit akışı ve KDV raporlarını muhasebe süreçleriniz için tek tıkla indirebilirsiniz.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">23.2 Ölü Stok, Cari Yaşlandırma ve Kar-Zarar Raporları</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>İşlem Görmeyen Ürünler (Ölü Stok):</strong> Belirli tarihler arasında hiç satılmamış ürünleri maliyet değerleriyle tespit eder.</li>
              <li><strong>Cari Yaşlandırma ve Ürün Karlılık Analizi:</strong> Alacakların gecikme sürelerini ve ürün bazlı net brüt kar marjlarını raporlar.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 24. TEKLİF YÖNETİMİ (TEKLİF) */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'teklif' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <FileBadge className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">24. Teklif Hazırlama, Bulut Onay Linki &amp; Online Tahsilat</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Müşterilerinize kurumsal fiyat teklifleri hazırlayan, teklif durumlarını izleyen ve müşterinin online şifreli web linki üzerinden teklifi onaylayıp doğrudan PayTR kartla veya IBAN havale ile ödeme yapmasını sağlayan modüldür.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">24.1 Online Teklif Kabulü, PayTR Ödeme ve Satışa Dönüştürme</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Bulut Paylaşım Linki:</strong> Müşteriye gönderilen güvenli link üzerinden müşteri teklifi inceleyip "Onaylıyorum" butonuna bastığında teklif statüsü anında "Onaylandı" olur.</li>
              <li><strong>Teklif Üzerinden PayTR Ödeme &amp; Dijital Makbuz:</strong> Müşteri onay ekranından tek tıkla PayTR 3D Secure kart ödemesi yapabilir, modern dijital ödeme makbuzunu yazdırabilir veya firmanızın otomatik çekilen Banka/IBAN bilgilerini görüntüleyebilir.</li>
              <li><strong>Tek Tıkla Siparişe/Faturaya Dönüştürme:</strong> Onaylanan teklif yeniden veri girişine gerek kalmadan doğrudan satış faturasına veya siparişe dönüştürülür.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 25. AYARLAR, KULLANICI YETKİLENDİRME & YEDEKLEME */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'ayarlar' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <SettingsIcon className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">25. Sistem Ayarları, 27 Modüllü Yetkilendirme, Firma IBAN &amp; Yedekleme</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Şirket ve Banka/IBAN bilgilerinizi, fatura/fiş tasarım şablonlarını, SMTP/SMS/WhatsApp/PayTR entegrasyonlarını, 27 modüllü kullanıcı yetki matrisini ve veritabanı yedekleme süreçlerini yönettiğiniz yönetim merkezidir.
            </p>

            {/* Visual Mockup: Permissions & Backup */}
            <div className="my-6 border border-slate-200 rounded-xl bg-slate-50 p-4">
              <div className="flex flex-wrap justify-between items-center gap-2 text-[10px] text-slate-500 border-b border-slate-200 pb-2 mb-3">
                <span className="font-bold uppercase text-emerald-800">Yetki Matrisi, Rol Şablonları &amp; Sistem Koruması</span>
                <span className="text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1"><ShieldCheck size={11} /> 27 Modül · 5 Hazır Rol Şablonu</span>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <span className="font-bold text-emerald-800 block uppercase text-[10px]">Hazır Rol Şablonları &amp; Hassas İzinler</span>
                  <p className="text-[11px] text-slate-600 m-0">
                    <strong>Kasiyer / POS</strong>, <strong>Muhasebe / Finans</strong>, <strong>Depo &amp; Sevkiyat</strong>, <strong>Teknik Servis</strong> ve <strong>Satış Temsilcisi</strong> şablonlarıyla saniyeler içinde yetkilendirme; <em>PayTR</em>, <em>Ayarlar</em> ve <em>İzin Onayları</em> için varsayılan kapalı hassas koruma.
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <span className="font-bold text-slate-800 block uppercase text-[10px]">Yedekleme &amp; Kesinti Alarmı</span>
                  <p className="text-[11px] text-slate-600 m-0">
                    Tüm şirket verilerinizi tek tıklamayla <code>.json</code> olarak indirebilir, uzak MySQL bağlantısında kesinti oluştuğunda otomatik yönetici e-posta uyarısı alabilirsiniz.
                  </p>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">25.1 27 Modüllü Kullanıcı Yetkilendirme, Rol Şablonları ve Güvenlik</h3>
            <ul className="text-sm space-y-2 text-gray-700 pl-5 list-disc">
              <li><strong>5 Kategoride 27 Modül Yetki Matrisi:</strong> <em>Ayarlar → Kullanıcılar</em> sekmesinde tüm modüller (<em>Satış &amp; Ticaret, Finans &amp; E-Dönüşüm, Stok &amp; Üretim, Müşteri &amp; Servis, Yönetim &amp; Sistem</em>) altında gruplanır; <strong>PayTR Sanal POS</strong>, <strong>Ayarlar &amp; Sistem</strong>, <strong>El Terminali</strong>, <strong>E-İrsaliye</strong>, <strong>E-Müstahsil</strong> ve <strong>WhatsApp Business</strong> dahil her modül için ayrı ayrı <strong>Görüntüle / Oluştur / Düzenle / Sil</strong> izni verilebilir.</li>
              <li><strong>Tek Tıkla Hazır Rol Şablonları:</strong> <em>Kasiyer / POS</em>, <em>Muhasebe / Finans</em>, <em>Depo &amp; Sevkiyat</em>, <em>Teknik Servis</em> ve <em>Satış Temsilcisi</em> şablonlarından biri seçilerek yetkiler anında doldurulabilir; ayrıca modül arama, satır/grup bazlı <em>Tümü</em> kutucuğu ve <em>Tümünü Aç / Yalnızca Görüntüle / Tümünü Kapat</em> kısayolları kullanılabilir.</li>
              <li><strong>Hassas Modül &amp; Sekme Koruması:</strong> <strong>Ayarlar</strong>, <strong>PayTR Sanal POS</strong> ve <strong>Personel İzin Onayları</strong> yeni standart kullanıcılarda varsayılan olarak kapalıdır. Yalnızca görüntüleme izni olan kullanıcılar ayarları salt okunur görür, değişiklik kaydedemez; <em>Kullanıcılar</em>, <em>Yedekleme</em> ve <em>Sistem Durumu</em> sekmeleri yalnızca Admin veya Ayarlar düzenleme yetkisine sahip kullanıcılara açılır.</li>
              <li><strong>Şube / Depo Kısıtlaması ve Son Yönetici Koruması:</strong> Her kullanıcı belirli bir şube veya depoya atanabilir. Sistem, son aktif <strong>Admin</strong> hesabının silinmesini veya pasife alınmasını otomatik olarak engeller.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">25.2 Firma Banka / IBAN, Şablon Editörü ve Veritabanı Yedekleme</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Merkezi Firma Banka / IBAN Ayarı:</strong> <em>Ayarlar → Genel</em> sekmesine girilen Banka Adı ve IBAN bilgisi; Arıza Formları, Teklif onay sayfaları, A4/80mm çıktılar ve e-posta PDF'lerine otomatik olarak yansıtılır.</li>
              <li><strong>Görsel Fatura ve Fiş Şablon Editörü:</strong> E-Fatura ve 80mm termal satış fişlerinizin logosunu, kaşe/imza görselini, banka IBAN tablosunu ve alt bilgi notlarını canlı önizleme ile özelleştirebilirsiniz.</li>
              <li><strong>Veritabanı Kesinti Alarmı &amp; JSON Yedekleme:</strong> Ana MySQL veritabanı bağlantısı koptuğunda yöneticiye otomatik uyarı e-postası gönderilir ve istediğiniz zaman tek tıkla <code>.json</code> yedeği alıp geri yükleyebilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 26. WHATSAPP BUSINESS ENTEGRASYONU */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'whatsapp' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <MessageCircle className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">26. WhatsApp Business Cloud API Entegrasyonu</h2>
            </div>

            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Resmi Meta WhatsApp Business Cloud API bağlantısı üzerinden müşterilerinize onaylı şablon mesajları, PayTR ödeme linkleri, fatura/teklif/mutabakat bilgilendirmeleri ve toplu kampanya duyuruları göndermenizi sağlayan iletişim modülüdür.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">26.1 Temel Özellikler</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Meta Şablon Senkronizasyonu:</strong> WhatsApp Business hesabınızda onaylanmış mesaj şablonlarını çekip tekli veya toplu cari gönderimlerinde kullanabilirsiniz.</li>
              <li><strong>Mesaj Geçmişi &amp; Teslimat Takibi:</strong> Gönderilen ve gelen WhatsApp mesajlarını webhook üzerinden canlı izleyebilirsiniz.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 27. SESLİ ASİSTAN & TTS BİLDİRİM */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'sesliasistan' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Mic className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">27. Sesli Asistan (TTS Bildirim), Sesli Navigasyon &amp; Komut Paleti</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Esila Ticari Pro, görsel uyarıların yanı sıra sistem bildirimlerini Türkçe seslendirir, sesli komutlarla menüler arası geçiş yapmanızı sağlar ve <strong>Ctrl+K</strong> Hızlı Komut Paleti ile yetkili olduğunuz tüm modüllere klavyeden erişim sunar.
            </p>

            <h3 className="text-base font-bold text-gray-800 mt-4">27.1 Çalışma Mantığı</h3>
            <ul className="text-sm space-y-1.5 text-gray-600 pl-5 list-disc">
              <li><strong>Sesli Komut Paneli (Alt+V):</strong> Sağ alttaki mikrofon butonuna tıklayarak veya <code>Alt + V</code> kısayoluyla sesli komut panelini açabilir; sürekli dinleme veya tek komut modunu seçebilirsiniz.</li>
              <li><strong>Tam Modül Navigasyonu:</strong> "Hızlı satışa git", "Carileri aç", "E-faturayı aç", "E-irsaliyeyi aç", "E-müstahsil aç", "Raporları göster" gibi doğal Türkçe komutlarla tüm modüller arasında geçiş yapabilirsiniz.</li>
              <li><strong>Türkçe Harf Duyarsız Canlı Veri Sorguları:</strong> "Bugünkü satışlar", "Kasa durumu", "Kritik stoklar", "Toplam alacak", "Stok ara [ürün]" ve "Cari ara [firma]" komutları büyük/küçük harf farkı gözetmeksizin ürünleri ve carileri eksiksiz bulur.</li>
              <li><strong>Onaylı Hızlı İşlemler:</strong> "Not ekle yarın tedarikçiyi ara", "Gider ekle 750 kargo" veya "[ürün] pasif yap" komutlarıyla hızlı kayıt ve durum güncelleme başlatabilir; finansal kayıtları ekrandaki onay kartından güvenle kaydedebilirsiniz.</li>
              <li><strong>Sesli Bildirim (TTS) &amp; Hızlı Komut Paleti (Ctrl+K):</strong> Sistem yanıtları Türkçe seslendirilir (istenirse sessize alınabilir) ve <code>Ctrl + K</code> ile klavyeden hızlı sayfa geçişi sağlanır.</li>
            </ul>
          </section>

          {/* ========================================================= */}
          {/* 28. LİSANS, SÜPER ADMİN YETKİLENDİRME & VERİ EŞİTLEME */}
          {/* ========================================================= */}
          <section className={`section-block transition-opacity duration-200 ${activeSection === 'lisansodeme' ? 'block' : 'hidden print:block print:mb-12 print:page-break-before'}`}>
            <div className="flex items-center gap-3 border-b-2 border-emerald-600 pb-3 mb-6">
              <span className="p-2 bg-emerald-100 text-emerald-800 rounded-lg shrink-0">
                <Landmark className="w-5 h-5" />
              </span>
              <h2 className="text-xl md:text-2xl font-bold text-gray-800 my-0">28. Lisans Paketleri, Süper Admin, Ödeme &amp; MySQL Veri Eşitleme</h2>
            </div>
            
            <p className="text-sm md:text-base text-gray-600 leading-relaxed">
              Kullanıcı giriş ekranında yer alan <strong>"Kayıt Ol"</strong> ve <strong>"Ödeme Yap"</strong> sekmeleri üzerinden yeni firma kaydı oluşturabilir, lisans ödemelerinizi <strong>Banka Havale / EFT Bildirimi</strong> ile iletebilir ve Süper Admin panelinden firmaların tüm ticari modül yetkileri ile MySQL veritabanı bakım işlemlerini yönetebilirsiniz.
            </p>

            {/* Portal Visual Mockup: Lisans Odeme */}
            <div className="my-6 border border-emerald-600/25 rounded-xl bg-slate-900 text-slate-100 p-4">
              <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-3 text-[10px]">
                <span className="font-bold text-emerald-400 uppercase tracking-wider">SÜPER ADMİN &amp; LİSANS // YETKİLENDİRME VE MYSQL BAKIM</span>
                <span className="bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold">Doğrudan MySQL Kalıcılığı</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
                  <span className="text-[9px] text-emerald-400 font-bold uppercase block">1. Firma &amp; Paket Modül Yetkilendirme</span>
                  <p className="text-[11px] font-bold text-white m-0">E-Fatura · E-İrsaliye · E-Müstahsil · PayTR · WhatsApp · Üretim</p>
                  <p className="text-[10px] text-slate-300 m-0">Süper Admin panelinde her firma veya lisans paketi için ticari modüller tek tıkla açılıp kapatılır.</p>
                </div>
                <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
                  <span className="text-[9px] text-emerald-400 font-bold uppercase block">2. Bakım &amp; MySQL Veri Eşitleme</span>
                  <p className="text-[10px] text-slate-300 m-0">Eski kurulumlardaki yerel veriler açılışta veya <em>Bakım → Eksikleri Aktar / Tam Eşitle</em> ile doğrudan MySQL'e aktarılır.</p>
                  <span className="text-[9px] bg-emerald-600 text-white px-2 py-0.5 rounded inline-block font-bold">✓ Yeni Kurulumda Yerel Dosya Bağımlılığı Yok</span>
                </div>
              </div>
            </div>

            <h3 className="text-base font-bold text-gray-800 mt-4">28.1 Banka Havale / EFT ile Ödeme ve Bildirim Akışı</h3>
            <ul className="text-sm space-y-2 text-gray-600 pl-5 list-disc">
              <li><strong>Kurumsal IBAN Hesapları:</strong> Giriş ekranındaki <strong>"Ödeme Yap"</strong> sekmesine tıkladığınızda anlaşmalı kurumsal banka hesaplarımız ve IBAN numaralarımız listelenir. Yanındaki kopyala butonu ile IBAN numarasını tek tıkla kopyalayabilirsiniz.</li>
              <li><strong>Havale / EFT Bildirim Formu:</strong> Banka üzerinden transferinizi gerçekleştirdikten sonra aynı ekrandaki bildirim formuna <strong>Firma Adı / Ad Soyad, Vergi No / TCKN, Telefon, E-Posta, Havale Gönderen Ad Soyad, Gönderim Yapılan Banka, Gönderilen Tutar (TL)</strong> ve dekont açıklamasını girerek <strong>"Havale / EFT Ödeme Bildirimini Gönder"</strong> butonuna basmanız yeterlidir.</li>
              <li><strong>Anlık Kayıt ve Otomatik E-Posta Onayı:</strong> Bildiriminiz veritabanına referans numarasıyla kaydedilir, sistem yöneticisine anında onay bildirimi düşer ve e-posta adresinize bilgilendirme mesajı iletilir.</li>
            </ul>

            <h3 className="text-base font-bold text-gray-800 mt-4">28.2 Süper Admin Modül Yetkilendirme ve MySQL Bakım Sekmesi</h3>
            <ul className="text-sm space-y-2 text-gray-600 pl-5 list-disc">
              <li><strong>Firma &amp; Paket Modül Aktivasyonu:</strong> Süper Admin panelinde <em>Firmalar → Düzenle</em> veya <em>Lisans Paketleri → Düzenle</em> ekranlarından ticari modüller firma/paket bazlı aktif veya pasif edilebilir; değişiklikler sol menüye ve <code>Ctrl+K</code> komut paletine anında yansır.</li>
              <li><strong>Doğrudan MySQL Kalıcılığı ve Bakım Eşitleme:</strong> Tüm kullanıcılar, firmalar ve ticari kayıtlar doğrudan MySQL veritabanında tutulur. Eski bir sunucudan geçiş yapılırken mevcut yerel veri dosyası açılışta otomatik olarak MySQL'e aktarılır; dilediğinizde <em>Süper Admin → Bakım</em> sekmesindeki <strong>Eksikleri Aktar</strong> veya <strong>Tam Eşitle</strong> butonlarıyla aktarım sayısını doğrulayabilirsiniz.</li>
            </ul>
          </section>

          <div className="mt-12 pt-6 border-t border-gray-200 flex flex-col items-center text-center">
            <span className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Esila Ticari Pro Otomasyonu - Versiyon 5.5 ({sectionsList.length} Modül Güncel Rehber)</span>
            <p className="text-xs text-gray-500 m-1">Bulut veri tescili Esila Ticari kurumsal sözleşmesi kapsamında koruma altındadır.</p>
            <p className="text-[10px] text-gray-400 mt-1">Esila E-Fatura, E-İrsaliye, E-Müstahsil ve PayTR Sanal POS ticari platform kılavuzu.</p>
          </div>
        </div>
      </div>

      {/* Styled Printable Stylesheet inside the component specifically for flawless output */}
      <style>{`
        @media print {
          /* Hide standard elements from view completely */
          .no-print, header, nav, aside, .sidebar, .header, #sidebar, #header {
            display: none !important;
          }
          #printable-user-manual {
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            background: white !important;
            color: black !important;
          }
          .flex-col, .lg:flex-row {
            display: block !important;
          }
          .flex-1 {
            padding: 0 !important;
          }
          .section-block {
            display: block !important;
            page-break-inside: avoid !important;
            border-bottom: 1px solid #ddd !important;
            padding-bottom: 2rem !important;
            margin-bottom: 2rem !important;
          }
          .page-break-before {
            page-break-before: always !important;
          }
          .print-header {
            display: block !important;
          }
          kbd {
            background: #eee !important;
            border: 1px solid #ccc !important;
            color: black !important;
            padding: 0px 4px !important;
            border-radius: 2px !important;
            font-size: 10px !important;
          }
          .visual-illustration, .grid, table, tbody, tr, td, th {
            page-break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
};
