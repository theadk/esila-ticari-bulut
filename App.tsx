import React, { useState, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { Dashboard } from './pages/Dashboard';
import { Cariler } from './pages/Cariler';
import { Urunler } from './pages/Urunler';
import { Depo } from './pages/Depo';
import { StokSayim } from './pages/StokSayim';
import { Siparisler } from './pages/Siparisler';
import { Satislar } from './pages/Satislar';
import { HizliSatis } from './pages/HizliSatis';
import { Ayarlar } from './pages/Ayarlar';
import { Login } from './pages/Login';
import { Kasa } from './pages/Kasa';
import { Personel } from './pages/Personel';
import { Teklifler } from './pages/Teklifler';
import { Mutabakat } from './pages/Mutabakat';
import { SatinAlma } from './pages/SatinAlma';
import { Uretim } from './pages/Uretim';
import { Raporlar } from './pages/Raporlar';
import { Ariza } from './pages/Ariza';
import { EFatura } from './pages/EFatura';
import { EIrsaliye } from './pages/EIrsaliye';
import { EMustahsil } from './pages/EMustahsil';
import { CustomerDisplay } from './pages/CustomerDisplay';
import { Ajanda } from './pages/Ajanda';
import { Dokumanlar } from './pages/Dokumanlar';
import { CekSenet } from './pages/CekSenet';
import { CRM } from './pages/CRM';
import { WhatsAppBusiness } from './pages/WhatsAppBusiness';
import { SuperAdminLogin } from './src/pages/SuperAdminLogin';
import { SuperAdminDashboard } from './src/pages/SuperAdminDashboard';
import { PublicFormView } from './pages/PublicFormView';
import { MutabakatOnayView } from './pages/MutabakatOnayView';
import { PublicProposalView } from './pages/PublicProposalView';
import { PublicPaymentView } from './pages/PublicPaymentView';
import { TanitimWebsitesi } from './pages/TanitimWebsitesi';
import { FileText, ArrowLeft, Shield } from 'lucide-react';
import { initializeStore, clearSessionStore, setLoggedInUser } from './lib/store';
import { InstallPrompt } from './src/components/InstallPrompt';
import { VoiceNavigator } from './components/VoiceNavigator';
import { CommandPalette } from './components/CommandPalette';
import { useKeyboardShortcuts } from './lib/useKeyboardShortcuts';
import { ToastSpeaker } from './components/ToastSpeaker';
import { GlobalConfirmModal } from './components/GlobalConfirmModal';
import { initClientSecurityGuard } from './lib/securityGuard';
import { setTenantSessionToken, clearTenantSessionToken } from './lib/sessionToken';

initClientSecurityGuard();

const ComingSoon: React.FC<{ title: string }> = ({ title }) => (
  <div className="flex flex-col items-center justify-center h-full text-gray-400">
     <h2 className="text-2xl font-bold text-gray-800 mb-2">{title}</h2>
     <p className="text-xl">Bu modül henüz aktif değil.</p>
     <p className="text-sm">Geliştirme aşamasında...</p>
  </div>
);

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [activePage, setActivePage] = useState('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [tenantInfo, setTenantInfo] = useState<any>(null);

  // Checks via URL params
  const searchParams = new URLSearchParams(window.location.search);
  const isSuperAdminRoute = searchParams.get('admin') === 'true';
  const publicFormId = searchParams.get('public_form');
  const publicFormType = searchParams.get('type');
  const publicTenantId = searchParams.get('t');
  const publicFormToken = searchParams.get('token');
  
  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);
  const [impersonatedTenant, setImpersonatedTenant] = useState<{
    vkn: string;
    name: string;
    package?: string;
  } | null>(null);

  // Verify server-side HttpOnly session cookie on initial load so localStorage alone cannot bypass auth
  useEffect(() => {
    const pathname = window.location.pathname;
    const isPublicStandalone =
      isSuperAdminRoute ||
      Boolean(publicFormToken) ||
      Boolean(publicFormId && publicFormType && publicTenantId) ||
      pathname.startsWith('/musteri-ekrani') ||
      pathname.startsWith('/mutabakat-onay/') ||
      pathname.startsWith('/teklif-onay/') ||
      pathname.startsWith('/odeme/') ||
      pathname.startsWith('/tanitim') ||
      searchParams.get('tanitim') === 'true';

    if (isPublicStandalone) {
      setIsCheckingSession(false);
      return;
    }

    let cancelled = false;
    fetch('/api/session/me', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return null;
        return await res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated && data?.user) {
          if (data.sessionToken) {
            setTenantSessionToken(data.sessionToken);
          }
          localStorage.setItem('esila_tenant_id', String(data.user.vkn || data.session?.vkn || '1111111111'));
          localStorage.setItem('esila_user_id', String(data.user.id));
          setLoggedInUser(data.user);
          if (data.tenant) {
            setTenantInfo(data.tenant);
          }
          setIsAuthenticated(true);
        } else {
          clearTenantSessionToken();
          localStorage.removeItem('esila_tenant_id');
          localStorage.removeItem('esila_user_id');
          clearSessionStore();
          setIsAuthenticated(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearTenantSessionToken();
          setIsAuthenticated(false);
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleReturnToSuperAdmin = () => {
    fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    clearTenantSessionToken();
    setImpersonatedTenant(null);
    setIsAuthenticated(false);
    setTenantInfo(null);
    localStorage.removeItem('esila_tenant_id');
    localStorage.removeItem('esila_user_id');
    clearSessionStore();
  };

  const handleImpersonateTenant = (payload: {
    user: any;
    sessionToken?: string;
    tenant: { vkn: string; name: string; package?: string };
  }) => {
    clearSessionStore();
    setTenantSessionToken(payload.sessionToken || null);
    localStorage.setItem('esila_tenant_id', payload.tenant.vkn);
    localStorage.setItem('esila_user_id', String(payload.user.id));
    localStorage.setItem('esila_saved_username', payload.user.username || payload.user.email || payload.tenant.vkn);
    setLoggedInUser(payload.user);
    setTenantInfo(null);
    setActivePage('dashboard');
    setImpersonatedTenant(payload.tenant);
    setIsAuthenticated(true);
  };

  const handleLogout = async () => {
    if (impersonatedTenant) {
      handleReturnToSuperAdmin();
      return;
    }
    try {
       await fetch('/api/logout', { 
         method: 'POST', 
         credentials: 'include',
         headers: {'Content-Type': 'application/json'},
         body: JSON.stringify({
           vkn: localStorage.getItem('esila_tenant_id'),
           userId: localStorage.getItem('esila_user_id')
         }) 
       }); 
    } catch(e) {}
    clearTenantSessionToken();
    setIsAuthenticated(false);
    setTenantInfo(null);
    setActivePage('dashboard');
    localStorage.removeItem('esila_tenant_id'); 
    localStorage.removeItem('esila_user_id'); 
    clearSessionStore();
  };

  useEffect(() => {
    let timeoutId: any;
    let lastActivityReset = 0;

    const resetTimeout = () => {
      const now = Date.now();
      if (now - lastActivityReset < 5000) return;
      lastActivityReset = now;
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (isAuthenticated) {
          handleLogout();
        }
      }, 30 * 60 * 1000); // 30 minutes
    };

    if (isAuthenticated) {
      resetTimeout();
      window.addEventListener('mousemove', resetTimeout, { passive: true });
      window.addEventListener('keypress', resetTimeout, { passive: true });
      window.addEventListener('click', resetTimeout, { passive: true });
      window.addEventListener('scroll', resetTimeout, { passive: true });
    }

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('mousemove', resetTimeout);
      window.removeEventListener('keypress', resetTimeout);
      window.removeEventListener('click', resetTimeout);
      window.removeEventListener('scroll', resetTimeout);
    };
  }, [isAuthenticated]);

  const activeTenantId = impersonatedTenant?.vkn || (isAuthenticated ? localStorage.getItem('esila_tenant_id') || '' : '');

  useEffect(() => {
    if (isAuthenticated && activeTenantId) {
      initializeStore(true)
        .then((bootstrappedTenant) => {
          if (bootstrappedTenant) {
            setTenantInfo(bootstrappedTenant);
          } else {
            fetch('/api/tenant-info', {
              headers: { 'x-tenant-id': activeTenantId }
            })
              .then((res) => res.json())
              .then((data) => setTenantInfo(data))
              .catch(console.error);
          }
        })
        .catch(console.error);
    }
  }, [isAuthenticated, activeTenantId]);

  useKeyboardShortcuts({
    'ctrl+k': () => setIsCommandPaletteOpen(true),
    'ctrl+b': () => setIsMobileMenuOpen(prev => !prev),
    'ctrl+h': () => setActivePage('dashboard'),
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
      }
    };
    const mq = window.matchMedia('(min-width: 768px)');
    const handleMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    if (mq.addEventListener) {
      mq.addEventListener('change', handleMediaChange);
    } else if ((mq as any).addListener) {
      (mq as any).addListener(handleMediaChange);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (mq.removeEventListener) {
        mq.removeEventListener('change', handleMediaChange);
      } else if ((mq as any).removeListener) {
        (mq as any).removeListener(handleMediaChange);
      }
    };
  }, []);


  if (window.location.pathname.startsWith('/musteri-ekrani')) {
    return <CustomerDisplay />;
  }

  if (publicFormToken) {
    return <PublicFormView token={publicFormToken} />;
  }

  if (publicFormId && publicFormType && publicTenantId) {
    return <PublicFormView id={publicFormId} type={publicFormType} tenantId={publicTenantId} />;
  }

  if (window.location.pathname.startsWith('/mutabakat-onay/')) {
    const mutabakatId = window.location.pathname.split('/').pop() || '';
    const mutabakatVkn = searchParams.get('vkn') || '';
    return <MutabakatOnayView id={mutabakatId} vkn={mutabakatVkn} />;
  }

  if (window.location.pathname.startsWith('/teklif-onay/')) {
    const teklifId = window.location.pathname.split('/').pop() || '';
    const tenantId = searchParams.get('tenantId') || '';
    return (
      <>
        <Toaster position="top-right" />
        <PublicProposalView id={teklifId} tenantId={tenantId} />
      </>
    );
  }

  if (window.location.pathname.startsWith('/odeme/')) {
    const linkId = window.location.pathname.replace(/^\/odeme\//, '').split('/')[0] || '';
    return (
      <>
        <Toaster position="top-right" />
        <PublicPaymentView linkId={linkId} />
      </>
    );
  }

  if (window.location.pathname.startsWith('/tanitim') || searchParams.get('tanitim') === 'true') {
    return (
      <>
        <Toaster position="top-right" />
        <TanitimWebsitesi onBack={() => { window.location.href = '/'; }} />
      </>
    );
  }

  if (isSuperAdminRoute && !impersonatedTenant) {
    if (!superAdminToken) {
      return (
        <>
          <Toaster position="top-right" />
          <SuperAdminLogin onLogin={(token) => setSuperAdminToken(token)} />
        </>
      );
    }
    return (
      <>
        <Toaster position="top-right" />
        <SuperAdminDashboard
          authToken={superAdminToken}
          onImpersonateTenant={handleImpersonateTenant}
          onLogout={() => {
            fetch('/api/superadmin/logout', {
              method: 'POST',
              headers: { Authorization: `Bearer ${superAdminToken}` },
            }).catch(() => {});
            setSuperAdminToken(null);
          }}
        />
      </>
    );
  }

  if (isCheckingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500 text-sm">
        Oturum doğrulanıyor...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <Toaster position="top-right" />
        <Login onLogin={() => setIsAuthenticated(true)} />
        <InstallPrompt />
      </>
    );
  }


  const renderContent = () => {
    switch (activePage) {
      case 'dashboard': return <Dashboard setActivePage={setActivePage} />;
      case 'cariler': return <Cariler />;
      case 'urunler': return <Urunler />;
      case 'depo': return <Depo />;
      case 'sayim': return <StokSayim />;
      case 'satislar': return <Satislar />;
      case 'siparisler': return <Siparisler />;
      case 'hizlisatis': return <HizliSatis />;
      case 'ayarlar': return <Ayarlar />;
      case 'ariza': return <Ariza />;
      case 'kasa': return <Kasa />;
      case 'personel': return <Personel />;
      case 'mutabakat': return <Mutabakat />;
      case 'satinalma': return <SatinAlma />;
      case 'uretim': return <Uretim />;
      case 'raporlar': return <Raporlar />;
      case 'efatura': return <EFatura />;
      case 'eirsaliye': return <EIrsaliye />;
      case 'emustahsil': return <EMustahsil />;
      case 'teklif': return <Teklifler />;
      case 'ajanda': return <Ajanda />;
      case 'dokumanlar': return <Dokumanlar />;
      case 'ceksenet': return <CekSenet />;
      case 'crm': return <CRM />;
      case 'whatsapp': return <WhatsAppBusiness />;
      case 'tanitim': return <TanitimWebsitesi onBack={() => setActivePage('dashboard')} />;
      default: return <ComingSoon title={activePage} />;
    }
  };

  return (
    <div className="flex h-screen supports-[height:100dvh]:h-[100dvh] bg-gray-50 overflow-hidden print:block">
      <Toaster position="top-right" />
      <GlobalConfirmModal />
      <ToastSpeaker />
      {/* Sidebar - Hidden on print */}
      <div
        className={`fixed inset-y-0 left-0 z-[60] h-full max-h-[100dvh] w-64 shrink-0 transform transition-transform duration-200 ease-in-out md:relative md:z-auto md:translate-x-0 md:visible md:pointer-events-auto print:hidden ${
          isMobileMenuOpen
            ? 'translate-x-0 visible pointer-events-auto'
            : '-translate-x-full invisible pointer-events-none'
        }`}
        aria-hidden={!isMobileMenuOpen ? undefined : false}
      >
        <Sidebar
          activePage={activePage}
          setActivePage={(page) => { setActivePage(page); setIsMobileMenuOpen(false); }}
          tenantInfo={tenantInfo}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />
      </div>

      {/* Mobile overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-[55] md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 print:hidden-margin transition-all duration-300 w-full overflow-hidden print:block">
        {impersonatedTenant && (
          <div className="bg-emerald-950 text-white px-4 py-2 flex items-center justify-between gap-3 border-b border-emerald-800 print:hidden shrink-0">
            <div className="flex items-center gap-2 text-xs min-w-0">
              <Shield size={14} className="text-emerald-400 shrink-0" />
              <span className="font-semibold text-emerald-200 whitespace-nowrap">Süper Admin Erişimi</span>
              <span className="text-emerald-600" aria-hidden="true">·</span>
              <span className="font-semibold text-white truncate">{impersonatedTenant.name}</span>
              <span className="text-emerald-600 hidden sm:inline" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-300 hidden sm:inline">VKN: {impersonatedTenant.vkn}</span>
            </div>
            <button
              type="button"
              onClick={handleReturnToSuperAdmin}
              className="px-3 py-1 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft size={13} />
              <span>Süper Admin Paneline Dön</span>
            </button>
          </div>
        )}
        
        {/* Header - Hidden on print */}
        <Header 
          activePage={activePage}
          setActivePage={setActivePage} 
          onLogout={handleLogout} 
          isMobileMenuOpen={isMobileMenuOpen}
          toggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />

        {/* Dynamic Page Content */}
        <main className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 md:p-8 overflow-auto [-webkit-overflow-scrolling:touch] print:block print:p-0 print:m-0">
           {renderContent()}
        </main>
      </div>

      <CommandPalette 
        isOpen={isCommandPaletteOpen} 
        onClose={() => setIsCommandPaletteOpen(false)} 
        setActivePage={setActivePage} 
        tenantInfo={tenantInfo}
      />

      <style>{`
        @media print {
          .print:hidden { display: none !important; }
          .print:hidden-margin { margin-left: 0 !important; }
          body { overflow: visible !important; }
          html, body, #root { height: auto !important; }
          .h-screen { height: auto !important; }
          .overflow-hidden { overflow: visible !important; }
          .overflow-y-auto { overflow: visible !important; }
        }
      `}</style>
      <VoiceNavigator
        setActivePage={setActivePage}
        activePage={activePage}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
      />
      <InstallPrompt />
    </div>
  );
};

export default App;