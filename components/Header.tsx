import React, { useState, useRef, useEffect } from 'react';
import { Bell, Search, User, LogOut, Settings as SettingsIcon, Package, ShoppingCart, Users, Menu, LifeBuoy, X, Maximize, Minimize, Command, ChevronRight, Download } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { hasPermission, isAdminUser } from '../lib/permissions';
import { usePWAInstall } from '../src/hooks/usePWAInstall';
import { toast } from 'react-hot-toast';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Yönetim Paneli',
  hizlisatis: 'Hızlı Satış',
  cariler: 'Cariler',
  urunler: 'Ürünler',
  satislar: 'Satışlar',
  siparisler: 'Siparişler',
  satinalma: 'Satın Alma',
  uretim: 'Üretim',
  efatura: 'E-Fatura',
  eirsaliye: 'E-İrsaliye',
  emustahsil: 'E-Müstahsil Makbuzu',
  depo: 'Depo',
  sayim: 'Stok Sayım',
  kasa: 'Kasa & Banka',
  ceksenet: 'Çek & Senet',
  personel: 'Personel',
  crm: 'CRM & Kampanya',
  whatsapp: 'WhatsApp Business',
  mutabakat: 'Mutabakat',
  ariza: 'Arıza Formları',
  ajanda: 'Ajanda & Notlar',
  dokumanlar: 'Dökümanlar',
  raporlar: 'Raporlar',
  teklif: 'Teklifler',
  ayarlar: 'Ayarlar',
  tanitim: 'Tanıtım',
};

interface HeaderProps {
  activePage?: string;
  setActivePage: (page: string) => void;
  onLogout: () => void;
  isMobileMenuOpen?: boolean;
  toggleMobileMenu: () => void;
  onOpenCommandPalette?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activePage = 'dashboard',
  setActivePage,
  onLogout,
  isMobileMenuOpen = false,
  toggleMobileMenu,
  onOpenCommandPalette,
}) => {
  const store = useAppStore();
  const { canInstall, promptInstall } = usePWAInstall();
  const [searchTerm, setSearchTerm] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);
  
  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        toast.error(`Tam ekran moduna geçilemedi: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject || !supportMessage) {
      toast.error('Lütfen konu ve mesaj alanlarını doldurunuz.');
      return;
    }
    
    setIsSubmittingSupport(true);
    try {
      const html = `
        <div style="font-family: sans-serif; p-4;">
          <h2 style="color: #059669;">Yeni Destek Talebi</h2>
          <p><strong>Firma VKN:</strong> ${localStorage.getItem('esila_tenant_id')}</p>
          <p><strong>Firma Adı:</strong> ${store.settings.companyName}</p>
          <p><strong>Kullanıcı:</strong> admin@esila.com</p>
          <hr/>
          <p><strong>Konu:</strong> ${supportSubject}</p>
          <p><strong>Mesaj:</strong><br/>${supportMessage.replace(/\n/g, '<br/>')}</p>
        </div>
      `;
      // Destek taleplerini şirkete veya destek ekibine (admin email vb.) gönder
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tenant-id': localStorage.getItem('esila_tenant_id') || '' },
        body: JSON.stringify({
          to: 'ahdurko@gmail.com',
          subject: `Destek Talebi: ${supportSubject}`,
          html: html,
        })
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('Destek talebiniz başarıyla iletildi.');
        setShowSupportModal(false);
        setSupportSubject('');
        setSupportMessage('');
      } else {
        toast.error('Destek talebi iletilemedi: ' + (data.error || 'Bilinmeyen hata'));
      }
    } catch (error: any) {
      toast.error('Bağlantı hatası: ' + error.message);
    } finally {
      setIsSubmittingSupport(false);
    }
  };

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setShowResults(false);
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) setShowNotifications(false);
      if (userRef.current && !userRef.current.contains(event.target as Node)) setShowUserMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Get current user
  const currentUser = store.users?.find(u => u.id === localStorage.getItem('esila_user_id')) || store.users?.[0];

  // Track previous tickets for instant toast notifications
  const prevTicketsRef = useRef(store.serviceTickets);
  
  useEffect(() => {
    if (!currentUser) return;
    
    const prevTickets = prevTicketsRef.current || [];
    const currentTickets = store.serviceTickets || [];
    
    if (prevTickets !== currentTickets) {
      currentTickets.forEach(ticket => {
        const prevTicket = prevTickets.find(t => t.id === ticket.id);
        
        // Match ticket assignment to current user (checking ID or Name loosely)
        const isAssignedToMe = ticket.personnelId === currentUser.id || 
                               (ticket.personnelName && currentUser.name && ticket.personnelName.toLowerCase().includes(currentUser.name.toLowerCase()));
                               
        if (isAssignedToMe) {
          if (!prevTicket && ticket.personnelId) {
            // New ticket assigned to me
            toast.success(`Size yeni bir görev atandı: ${ticket.deviceType}`, {
              icon: '📋',
              duration: 5000,
            });
          } else if (prevTicket && prevTicket.status !== ticket.status) {
            // My ticket's status changed
            toast.success(`Görev durumu güncellendi: ${ticket.deviceType} (${ticket.status})`, {
              icon: '🔄',
              duration: 4000,
            });
          } else if (prevTicket && prevTicket.personnelId !== ticket.personnelId) {
             // Reassigned to me
             toast.success(`Bir görev size devredildi: ${ticket.deviceType}`, {
              icon: '📋',
              duration: 5000,
            });
          }
        }
      });
      
      prevTicketsRef.current = currentTickets;
    }
  }, [store.serviceTickets, currentUser]);

  // Generate notifications
  const lowStockProducts = store.products.filter(p => p.stock < 10);
  const stockNotifications = lowStockProducts.map(p => ({
    id: `stock-${p.id}`,
    title: 'Düşük Stok Uyarısı',
    message: `${p.name} ürünü stokta azaldı (${p.stock} adet kaldı).`,
    time: 'Sürekli',
    type: 'warning',
    onClick: () => setActivePage('urunler')
  }));

  const todayStr = new Date().toISOString().split('T')[0];
  const activeReminders = (store.reminderNotes || []).filter(n => !n.isCompleted && n.date <= todayStr);
  const reminderNotifications = activeReminders.map(r => ({
    id: `note-${r.id}`,
    title: `Hatırlatma: ${r.type}`,
    message: r.title + (r.description ? ` - ${r.description}` : ''),
    time: r.date === todayStr ? 'Bugün' : 'Gecikmiş',
    type: r.date === todayStr ? 'info' : 'error',
    onClick: () => setActivePage('ajanda')
  }));

  const ticketNotifications = (store.serviceTickets || [])
    .filter(t => {
      const isAssignedToMe = t.personnelId === currentUser?.id || 
                             (t.personnelName && currentUser?.name && t.personnelName.toLowerCase().includes(currentUser.name.toLowerCase()));
      return isAssignedToMe && t.status !== 'Tamamlandı' && t.status !== 'İptal';
    })
    .map(t => ({
      id: `ticket-${t.id}`,
      title: `Aktif Görev: ${t.status}`,
      message: `${t.customerName} - ${t.deviceType}`,
      time: 'Yeni',
      type: 'info',
      onClick: () => setActivePage('ariza')
    }));

  const appNotifications = (store.notifications || [])
    .filter(n => n.userId === currentUser?.id && !n.isRead)
    .map(n => ({
      id: `app-${n.id}`,
      title: n.title,
      message: n.message,
      time: new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type: n.type,
      onClick: () => {
        store.setNotifications(store.notifications.map(x => x.id === n.id ? { ...x, isRead: true } : x));
        if (n.link === 'uretim') setActivePage('uretim');
        if (n.link === '/personel') setActivePage('personel');
      }
    }));

  const notifications = [...appNotifications, ...reminderNotifications, ...stockNotifications, ...ticketNotifications];

  // Global search implementation
  const searchResults = {
    products: searchTerm ? store.products.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase())).slice(0, 3) : [],
    customers: searchTerm ? store.customers.filter(c => c.name.toLowerCase().includes(searchTerm.toLowerCase()) || c.companyName?.toLowerCase().includes(searchTerm.toLowerCase())).slice(0, 3) : [],
    orders: searchTerm ? store.orders.filter(o => o.id.toLowerCase().includes(searchTerm.toLowerCase()) || o.customerName.toLowerCase().includes(searchTerm.toLowerCase())).slice(0, 3) : []
  };

  const hasSearchResults = searchResults.products.length > 0 || searchResults.customers.length > 0 || searchResults.orders.length > 0;

  const currentPageTitle = PAGE_TITLES[activePage] || 'Yönetim Paneli';
  const displayUserName = currentUser?.name || store.settings?.companyName || 'Yönetici';
  const displayUserEmail = currentUser?.email || store.settings?.email || '';
  const canViewSettings =
    isAdminUser(currentUser) ||
    hasPermission(currentUser, 'ayarlar', 'view') ||
    hasPermission(currentUser, 'paytr', 'view');

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-3 sm:px-4 md:px-8 print:hidden relative z-30 gap-2 sm:gap-4 shrink-0">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
        {/* Mobile Menu Toggle */}
        <button 
          type="button"
          onClick={toggleMobileMenu}
          aria-expanded={isMobileMenuOpen}
          className="md:hidden p-2 -ml-1 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          aria-label={isMobileMenuOpen ? 'Menüyü kapat' : 'Menüyü aç'}
        >
          {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        {/* Contextual Breadcrumb */}
        <div className="hidden lg:flex items-center gap-2 text-sm text-slate-500 whitespace-nowrap shrink-0">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className="hover:text-slate-900 transition-colors"
          >
            Esila Ticari
          </button>
          <ChevronRight size={14} className="text-slate-400" />
          <span className="font-semibold text-slate-900">{currentPageTitle}</span>
        </div>

        <div className="hidden lg:block h-5 w-px bg-slate-200 shrink-0"></div>

        {/* Search */}
        <div className="flex items-center text-slate-400 gap-2 relative bg-slate-50 border border-slate-200 rounded-lg px-2.5 sm:px-3 py-1.5 focus-within:border-emerald-500 focus-within:bg-white transition-colors flex-1 min-w-0 max-w-xs sm:flex-none" ref={searchRef}>
           <Search size={16} className="text-slate-400 shrink-0" />
           <input 
             type="text" 
             value={searchTerm}
             onChange={(e) => {
               setSearchTerm(e.target.value);
               setShowResults(true);
             }}
             onFocus={() => setShowResults(true)}
             placeholder="Cari, ürün veya sipariş ara..." 
             className="bg-transparent border-none focus:outline-none text-sm text-slate-700 placeholder-slate-400 w-full min-w-0 sm:w-56 md:w-64" 
           />
           {onOpenCommandPalette && (
             <button
               type="button"
               onClick={onOpenCommandPalette}
               title="Hızlı Komut Paleti (Ctrl+K)"
               className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-slate-700 border border-slate-200 bg-white rounded px-1.5 py-0.5 shrink-0"
             >
               <Command size={10} />K
             </button>
           )}
         
          {/* Search Dropdown */}
          {showResults && searchTerm && (
            <div className="absolute top-12 left-0 w-[calc(100vw-1.5rem)] sm:w-96 max-w-sm bg-white border border-gray-200 shadow-xl rounded-xl py-2 max-h-[80vh] overflow-y-auto z-50">
              {!hasSearchResults ? (
                <div className="px-4 py-3 text-sm text-gray-500">Sonuç bulunamadı.</div>
              ) : (
                <>
                  {searchResults.products.length > 0 && (
                    <div className="mb-2">
                      <div className="px-4 py-1 flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
                        <Package size={12} /> Ürünler
                      </div>
                      {searchResults.products.map(p => (
                        <div key={p.id} onClick={() => { setActivePage('urunler'); setShowResults(false); }} className="px-4 py-2 hover:bg-gray-50 cursor-pointer pointer flex justify-between items-center group">
                          <div>
                            <div className="text-sm font-medium text-gray-800 group-hover:text-emerald-600">{p.name}</div>
                            <div className="text-xs text-gray-500">Stok: {p.stock} adet</div>
                          </div>
                          <div className="text-sm font-medium text-gray-600">{Number(p.price || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {searchResults.customers.length > 0 && (
                    <div className="mb-2 border-t border-gray-100 pt-2">
                      <div className="px-4 py-1 flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
                        <Users size={12} /> Cariler
                      </div>
                      {searchResults.customers.map(c => (
                        <div key={c.id} onClick={() => { setActivePage('cariler'); setShowResults(false); }} className="px-4 py-2 hover:bg-gray-50 cursor-pointer flex justify-between items-center group">
                          <div>
                            <div className="text-sm font-medium text-gray-800 group-hover:text-emerald-600">{c.companyName || c.name}</div>
                            <div className="text-xs text-gray-500">{c.type}</div>
                          </div>
                          <div className={`text-xs font-medium px-2 py-1 rounded-full ${c.balance >= 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600'}`}>
                            {Math.abs(c.balance).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })} {c.balance >= 0 ? '(Borç)' : '(Alacak)'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {searchResults.orders.length > 0 && (
                    <div className="border-t border-gray-100 pt-2">
                      <div className="px-4 py-1 flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wider">
                        <ShoppingCart size={12} /> Siparişler
                      </div>
                      {searchResults.orders.map(o => (
                        <div key={o.id} onClick={() => { setActivePage('siparisler'); setShowResults(false); }} className="px-4 py-2 hover:bg-gray-50 cursor-pointer flex justify-between items-center group">
                          <div>
                            <div className="text-sm font-medium text-gray-800 group-hover:text-emerald-600">{o.id}</div>
                            <div className="text-xs text-gray-500">{o.customerName}</div>
                          </div>
                          <div className="text-sm font-medium text-gray-600">{Number(o.total || (o as any).totalAmount || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      
      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
         {/* In-App PWA Install Button (hidden automatically once installed in standalone mode) */}
         {canInstall && (
           <button
             type="button"
             onClick={() => { promptInstall(); }}
             className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition-colors shrink-0"
             title="Uygulamayı Cihaza Yükle"
             aria-label="Uygulamayı Yükle"
           >
             <Download size={15} />
             <span className="hidden sm:inline">Uygulamayı Yükle</span>
             <span className="sm:hidden">Yükle</span>
           </button>
         )}

         {/* Fullscreen Toggle */}
         <button 
           onClick={toggleFullscreen}
           className="hidden sm:flex p-2 text-gray-500 hover:bg-gray-100 rounded-full transition-colors items-center justify-center"
           title="Tam Ekran"
         >
           {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
         </button>

         {/* Mobile Quick Settings Button */}
         {canViewSettings && (
           <button
             type="button"
             onClick={() => setActivePage('ayarlar')}
             className={`md:hidden p-2 rounded-lg transition-colors flex items-center justify-center ${
               activePage === 'ayarlar'
                 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                 : 'text-slate-600 hover:bg-slate-100'
             }`}
             title="Ayarlar"
             aria-label="Ayarlar"
           >
             <SettingsIcon size={20} />
           </button>
         )}

         {/* Notifications */}
         <div className="relative" ref={notifRef}>
           <button 
             onClick={() => setShowNotifications(!showNotifications)}
             className="p-2 text-gray-500 hover:bg-gray-100 rounded-full transition-colors flex items-center justify-center"
           >
              <Bell size={20} />
              {notifications.length > 0 && (
                <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white"></span>
              )}
           </button>
           
           {showNotifications && (
             <div className="absolute top-12 right-0 w-[calc(100vw-1.5rem)] sm:w-80 max-w-xs bg-white border border-gray-200 shadow-xl rounded-xl py-2 overflow-hidden z-50">
               <div className="px-4 py-2 border-b border-gray-100 flex justify-between items-center">
                 <h3 className="font-semibold text-gray-800">Bildirimler</h3>
                 <span className="text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">{notifications.length} Yeni</span>
               </div>
               <div className="overflow-y-auto max-h-96">
                 {notifications.length === 0 ? (
                   <div className="px-4 py-6 text-center text-sm text-gray-500">
                     Yeni bildirim bulunmuyor.
                   </div>
                 ) : (
                   notifications.map((n, idx) => (
                     <div key={n.id || idx} className="px-4 py-3 border-b border-gray-50 hover:bg-gray-50 transition-colors cursor-pointer" onClick={() => { if ((n as any).onClick) (n as any).onClick(); setShowNotifications(false); }}>
                       <div className="flex justify-between items-start mb-1">
                         <span className={`text-sm font-semibold ${(n as any).type === 'error' ? 'text-red-600' : 'text-gray-800'}`}>{n.title}</span>
                         <span className={`text-xs ${(n as any).type === 'error' ? 'text-red-500 font-bold' : 'text-gray-400'}`}>{n.time}</span>
                       </div>
                       <p className="text-xs text-gray-600 line-clamp-2">{n.message}</p>
                     </div>
                   ))
                 )}
               </div>
             </div>
           )}
         </div>

         <div className="h-8 w-px bg-gray-200"></div>

         {/* User Menu */}
         <div className="relative" ref={userRef}>
           <div 
             className="flex items-center gap-3 cursor-pointer select-none group"
             onClick={() => setShowUserMenu(!showUserMenu)}
           >
             <div className="text-right hidden md:block">
               <p className="text-sm font-semibold text-slate-800 group-hover:text-emerald-700 transition-colors whitespace-nowrap">
                 {displayUserName.substring(0, 24)}
               </p>
               <p className="text-xs text-slate-500 whitespace-nowrap">
                 {currentUser?.role || 'Yönetici'}{displayUserEmail ? ` · ${displayUserEmail}` : ''}
               </p>
             </div>
             <div className="h-9 w-9 bg-emerald-50 rounded-lg flex items-center justify-center text-emerald-700 border border-emerald-200 group-hover:border-emerald-300 transition-colors overflow-hidden shrink-0">
                {store.settings.companyLogo ? (
                  <img src={store.settings.companyLogo} alt="Logo" className="w-full h-full object-cover" />
                ) : (
                  <User size={18} />
                )}
             </div>
           </div>

           {showUserMenu && (
             <div className="absolute top-12 right-0 w-60 bg-white border border-slate-200 shadow-lg rounded-xl py-2 overflow-hidden">
               <div className="px-4 py-3 border-b border-slate-100 mb-1">
                 <p className="text-sm font-semibold text-slate-900 truncate">{displayUserName}</p>
                 <p className="text-xs text-slate-500 truncate">{displayUserEmail || store.settings.companyName}</p>
               </div>
               
               <button 
                 onClick={() => { setActivePage('ayarlar'); setShowUserMenu(false); }}
                 className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 hover:text-emerald-600 flex items-center gap-2 transition-colors"
               >
                 <SettingsIcon size={16} /> Firma Ayarları
               </button>

               {canInstall && (
                 <button
                   type="button"
                   onClick={() => { setShowUserMenu(false); promptInstall(); }}
                   className="w-full px-4 py-2 text-left text-sm text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 transition-colors font-medium"
                 >
                   <Download size={16} /> Uygulamayı Yükle
                 </button>
               )}

               <button 
                 onClick={() => { setShowSupportModal(true); setShowUserMenu(false); }}
                 className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 hover:text-blue-600 flex items-center gap-2 transition-colors"
               >
                 <LifeBuoy size={16} /> Destek Talebi
               </button>
               
               <div className="border-t border-gray-100 mt-1 pt-1">
                 <button 
                   onClick={onLogout}
                   className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
                 >
                   <LogOut size={16} /> Çıkış Yap
                 </button>
               </div>
             </div>
           )}
         </div>
      </div>

      {showSupportModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden animate-fade-in relative z-50">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                <LifeBuoy size={24} className="text-blue-600" /> Destek Talebi
              </h2>
              <button onClick={() => setShowSupportModal(false)} className="text-gray-400 hover:text-gray-600 transition-colors">
                <X size={24} />
              </button>
            </div>
            
            <form onSubmit={handleSupportSubmit} className="p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Konu</label>
                  <input
                    type="text"
                    required
                    value={supportSubject}
                    onChange={(e) => setSupportSubject(e.target.value)}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Talebinizin konusu"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mesajınız</label>
                  <textarea
                    required
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    rows={5}
                    className="w-full p-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Yaşadığınız sorunu veya talebinizi detaylıca açıklayınız..."
                  />
                </div>
              </div>
              
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  className="px-4 py-2 border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSupport}
                  className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:bg-blue-300 flex items-center gap-2"
                >
                  {isSubmittingSupport ? (
                    'Gönderiliyor...'
                  ) : (
                    <>Talebi Gönder</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
};
