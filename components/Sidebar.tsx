import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Package,
  ShoppingCart,
  ShoppingBag,
  Factory,
  Warehouse,
  Wallet,
  UserCheck,
  FileText,
  Settings as SettingsIcon,
  Globe,
  FileBadge,
  Handshake,
  Zap,
  Wrench,
  CalendarDays,
  ScanLine,
  CreditCard,
  Folder,
  ShoppingBasket,
  MessageCircle,
  Search,
  ChevronDown,
  ChevronRight,
  BarChart3,
  Truck,
  Sprout,
  X,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { hasPermission } from '../lib/permissions';
import { OrderStatus } from '../types';

interface SidebarProps {
  activePage: string;
  setActivePage: (page: string) => void;
  tenantInfo?: any;
  onCloseMobile?: () => void;
}

interface MenuItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  group: 'genel' | 'ticaret' | 'stok' | 'finans' | 'musteri' | 'yonetim';
  count?: number;
}

const GROUP_LABELS: Record<MenuItem['group'], string> = {
  genel: 'Genel Bakış',
  ticaret: 'Satış & Ticaret',
  stok: 'Stok & Üretim',
  finans: 'Finans & Muhasebe',
  musteri: 'Müşteri & Servis',
  yonetim: 'Yönetim & Rapor',
};

const GROUP_ORDER: MenuItem['group'][] = ['genel', 'ticaret', 'finans', 'stok', 'musteri', 'yonetim'];

export const Sidebar: React.FC<SidebarProps> = ({ activePage, setActivePage, tenantInfo, onCloseMobile }) => {
  const store = useAppStore();
  const currentUser =
    store.users.find((u) => String(u.id) === String(localStorage.getItem('esila_user_id'))) ||
    store.users[0];
  const [menuQuery, setMenuQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const pendingOrdersCount = useMemo(
    () => (store.orders || []).filter((o) => o.status === OrderStatus.PENDING).length,
    [store.orders]
  );
  const lowStockCount = useMemo(
    () => (store.products || []).filter((p) => Number(p.stock) < 10).length,
    [store.products]
  );
  const openTicketsCount = useMemo(
    () =>
      (store.serviceTickets || []).filter(
        (t) => t.status !== 'Tamamlandı' && t.status !== 'İptal'
      ).length,
    [store.serviceTickets]
  );
  const pendingProposalsCount = useMemo(
    () => (store.proposals || []).filter((p) => p.status === 'Bekliyor').length,
    [store.proposals]
  );

  const allMenuItems: MenuItem[] = useMemo(
    () => [
      { id: 'dashboard', label: 'Yönetim Paneli', icon: LayoutDashboard, group: 'genel' },
      { id: 'hizlisatis', label: 'Hızlı Satış', icon: Zap, group: 'ticaret' },
      { id: 'satislar', label: 'Satışlar', icon: ShoppingBasket, group: 'ticaret' },
      { id: 'siparisler', label: 'Siparişler', icon: ShoppingCart, group: 'ticaret', count: pendingOrdersCount },
      { id: 'teklif', label: 'Teklifler', icon: FileBadge, group: 'ticaret', count: pendingProposalsCount },
      { id: 'satinalma', label: 'Satın Alma', icon: ShoppingBag, group: 'ticaret' },
      { id: 'kasa', label: 'Kasa & Banka', icon: Wallet, group: 'finans' },
      { id: 'efatura', label: 'E-Fatura', icon: FileText, group: 'finans' },
      { id: 'eirsaliye', label: 'E-İrsaliye', icon: Truck, group: 'finans' },
      { id: 'emustahsil', label: 'E-Müstahsil', icon: Sprout, group: 'finans' },
      { id: 'ceksenet', label: 'Çek & Senet', icon: CreditCard, group: 'finans' },
      { id: 'mutabakat', label: 'Mutabakat', icon: Handshake, group: 'finans' },
      { id: 'urunler', label: 'Ürünler', icon: Package, group: 'stok', count: lowStockCount },
      { id: 'depo', label: 'Depo', icon: Warehouse, group: 'stok' },
      { id: 'sayim', label: 'Stok Sayım', icon: ScanLine, group: 'stok' },
      { id: 'uretim', label: 'Üretim', icon: Factory, group: 'stok' },
      { id: 'cariler', label: 'Cariler', icon: Users, group: 'musteri' },
      { id: 'ariza', label: 'Arıza Formları', icon: Wrench, group: 'musteri', count: openTicketsCount },
      { id: 'crm', label: 'CRM & Kampanya', icon: Users, group: 'musteri' },
      { id: 'whatsapp', label: 'WhatsApp Business', icon: MessageCircle, group: 'musteri' },
      { id: 'personel', label: 'Personel', icon: UserCheck, group: 'yonetim' },
      { id: 'ajanda', label: 'Ajanda & Notlar', icon: CalendarDays, group: 'yonetim' },
      { id: 'dokumanlar', label: 'Dökümanlar', icon: Folder, group: 'yonetim' },
      { id: 'raporlar', label: 'Raporlar', icon: BarChart3, group: 'yonetim' },
      { id: 'ayarlar', label: 'Ayarlar', icon: SettingsIcon, group: 'yonetim' },
    ],
    [pendingOrdersCount, pendingProposalsCount, lowStockCount, openTicketsCount]
  );

  const allowedModules = useMemo(() => {
    if (!tenantInfo?.modules) return ['all'];
    if (typeof tenantInfo.modules === 'string') {
      try {
        return JSON.parse(tenantInfo.modules);
      } catch {
        return ['all'];
      }
    }
    return tenantInfo.modules;
  }, [tenantInfo]);

  const permissionMap: Record<string, string> = {
    hizlisatis: 'hizlisatis',
    terminal: 'terminal',
    cariler: 'cariler',
    crm: 'crm',
    urunler: 'urunler',
    satislar: 'satislar',
    siparisler: 'siparisler',
    satinalma: 'satinalma',
    uretim: 'uretim',
    ceksenet: 'ceksenet',
    efatura: 'efatura',
    eirsaliye: 'eirsaliye',
    emustahsil: 'emustahsil',
    depo: 'depo',
    sayim: 'stoksayim',
    kasa: 'kasa',
    personel: 'personel',
    mutabakat: 'mutabakat',
    ariza: 'ariza',
    ajanda: 'ajanda',
    whatsapp: 'whatsapp',
    dokumanlar: 'dokumanlar',
    raporlar: 'raporlar',
    teklif: 'teklifler',
    ayarlar: 'ayarlar',
  };

  const visibleMenuItems = useMemo(() => {
    const query = menuQuery.trim().toLowerCase();
    return allMenuItems.filter((item) => {
      if (!allowedModules.includes('all') && item.id !== 'ayarlar' && item.id !== 'dashboard') {
        if (!allowedModules.includes(item.id)) return false;
      }

      if (item.id !== 'dashboard') {
        const normalizedRole = String(currentUser?.role || '').toLowerCase();
        const isAdmin = normalizedRole === 'admin' || normalizedRole === 'superadmin';
        if (!isAdmin) {
          const moduleName = permissionMap[item.id];
          if (moduleName && currentUser?.permissions) {
            if (!hasPermission(currentUser, moduleName as any, 'view')) return false;
          }
        }
      }

      if (query) {
        return (
          item.label.toLowerCase().includes(query) ||
          GROUP_LABELS[item.group].toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [allMenuItems, allowedModules, currentUser, menuQuery]);

  const canViewSettings = useMemo(() => {
    const normalizedRole = String(currentUser?.role || '').toLowerCase();
    if (normalizedRole === 'admin' || normalizedRole === 'superadmin') return true;
    if (!currentUser?.permissions) return true;
    return hasPermission(currentUser, 'ayarlar' as any, 'view');
  }, [currentUser]);

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const companyDisplay = store.settings?.companyName || 'Esila Ticari';

  return (
    <aside className="h-full max-h-[100dvh] w-64 bg-gradient-to-b from-emerald-800 via-emerald-900 to-emerald-950 text-white flex flex-col border-r border-emerald-700/60 z-50 select-none">
      {/* Brand Header */}
      <div className="shrink-0 px-5 pt-5 pb-4 border-b border-emerald-700/60">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className="flex-1 min-w-0 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-lg"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 text-white flex items-center justify-center font-bold text-lg shrink-0">
                E
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
                  Esila Ticari
                </div>
                <div className="text-xs font-semibold text-white/90 truncate mt-0.5" title={companyDisplay}>
                  {companyDisplay}
                </div>
              </div>
            </div>
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="md:hidden p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 transition-colors shrink-0"
              aria-label="Menüyü kapat"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Quick Menu Filter */}
        <div className="mt-4 relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-white pointer-events-none"
          />
          <input
            type="text"
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            placeholder="Menüde filtrele..."
            className="w-full bg-emerald-950/45 border border-emerald-600/70 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold text-white placeholder-white/75 focus:outline-none focus:border-white focus:bg-emerald-950/65 transition-colors"
          />
        </div>
      </div>

      {/* Categorized Navigation */}
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 pb-8 px-3 space-y-4">
        {GROUP_ORDER.map((group) => {
          const items = visibleMenuItems.filter((i) => i.group === group);
          if (items.length === 0) return null;
          const isCollapsed = !menuQuery && collapsedGroups[group];

          return (
            <div key={group}>
              {group !== 'genel' && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-bold text-white/95 hover:text-white transition-colors"
                >
                  <span className="truncate">{GROUP_LABELS[group]}</span>
                  {isCollapsed ? <ChevronRight size={14} className="text-white" /> : <ChevronDown size={14} className="text-white" />}
                </button>
              )}

              {!isCollapsed && (
                <ul className="space-y-0.5 mt-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setActivePage(item.id)}
                          className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-bold text-white transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                            isActive
                              ? 'bg-emerald-950/65 ring-1 ring-white/45 shadow-sm'
                              : 'hover:bg-emerald-700/55'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon
                              size={17}
                              className="text-white shrink-0"
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {typeof item.count === 'number' && item.count > 0 && (
                            <span className="text-xs font-mono font-bold tabular-nums text-white shrink-0">
                              {item.count}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}

        {visibleMenuItems.length === 0 && (
          <div className="px-3 py-6 text-center text-xs font-semibold text-white/85">
            Eşleşen modül bulunamadı.
          </div>
        )}
      </nav>

      {/* Pinned Mobile Settings Shortcut + Quiet Footer */}
      <div className="shrink-0 border-t border-emerald-700/60 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {canViewSettings && (
          <div className="md:hidden px-3 pt-2.5 pb-1">
            <button
              type="button"
              onClick={() => setActivePage('ayarlar')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-bold text-white transition-colors ${
                activePage === 'ayarlar'
                  ? 'bg-emerald-950/75 ring-1 ring-white/50 shadow-sm'
                  : 'bg-emerald-700/45 hover:bg-emerald-700/70'
              }`}
            >
              <SettingsIcon size={17} className="text-white shrink-0" />
              <span>Ayarlar</span>
            </button>
          </div>
        )}
        <div className="px-4 py-2.5 flex items-center justify-between text-xs font-bold text-white">
          <a
            href="https://www.esilaticari.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-white hover:underline transition-colors truncate"
          >
            <Globe size={14} className="text-white shrink-0" />
            <span className="truncate">esilaticari.com</span>
          </a>
          {tenantInfo?.package && (
            <span className="text-[11px] font-bold text-white/90 font-mono shrink-0">{tenantInfo.package}</span>
          )}
        </div>
      </div>
    </aside>
  );
};