import React, { useState, useEffect } from 'react';
import {
  Lock,
  User,
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  Building2,
  Landmark,
  HardDrive,
  AlertCircle,
  ArrowLeft,
} from 'lucide-react';

export const SuperAdminLogin: React.FC<{ onLogin: (token: string) => void }> = ({ onLogin }) => {
  const [username, setUsername] = useState(
    localStorage.getItem('esila_admin_saved_username') || 'superadmin'
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberUsername, setRememberUsername] = useState(
    Boolean(localStorage.getItem('esila_admin_saved_username'))
  );
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/superadmin/auth-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setNeedsSetup(Boolean(data.needsSetup));
        if (!localStorage.getItem('esila_admin_saved_username') && data.defaultUsername) {
          setUsername(data.defaultUsername);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Lütfen kullanıcı adı ve şifre giriniz.');
      return;
    }

    if (needsSetup) {
      if (password.length < 8) {
        setError('Süper Admin şifresi en az 8 karakter olmalıdır.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Şifreler eşleşmiyor. Lütfen tekrar kontrol edin.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/superadmin/setup' : '/api/superadmin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.token) {
        setError(data?.error || 'Giriş doğrulaması başarısız oldu.');
        if (res.status === 409 && !needsSetup) {
          setNeedsSetup(true);
        } else if (res.status === 403 && needsSetup) {
          setNeedsSetup(false);
        }
        return;
      }

      if (rememberUsername) {
        localStorage.setItem('esila_admin_saved_username', cleanUser);
      } else {
        localStorage.removeItem('esila_admin_saved_username');
      }

      onLogin(data.token);
    } catch {
      setError('Sunucuya bağlanılamadı. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Left Executive Emerald Panel */}
      <div className="lg:w-[46%] xl:w-[44%] bg-gradient-to-br from-emerald-800 via-emerald-900 to-emerald-950 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle Architectural Grid Backdrop */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full opacity-[0.07] pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="admin-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M 36 0 L 0 0 0 36" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#admin-grid)" />
        </svg>

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center font-bold text-lg text-white shrink-0">
              E
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-white">Esila Ticari</div>
              <div className="text-xs font-medium text-emerald-100/85">Merkezi Yönetim Konsolu</div>
            </div>
          </div>

          <a
            href="/"
            className="text-xs font-semibold text-white/90 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ArrowLeft size={14} /> Firma Girişi
          </a>
        </div>

        {/* Hero Copy & Capabilities */}
        <div className="relative z-10 my-10 lg:my-0 space-y-8 max-w-lg">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-emerald-200 tracking-wide">
              Süper Yönetici Erişimi
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Çoklu firma ve lisans altyapısını tek merkezden yönetin.
            </h1>
            <p className="text-sm text-emerald-100/85 leading-relaxed">
              VKN bazlı kiracı hesapları, lisans paketleri, modül yetkilendirme, ödeme onayları ve
              veritabanı yedekleme operasyonları tek bir kontrol panelinde.
            </p>
          </div>

          <div className="space-y-4 pt-2 border-t border-white/15">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                <Building2 size={17} className="text-white" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">Paket, VKN & Modül Lisans Yönetimi</div>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Özel lisans paketleri oluşturun; aktif modülleri, SMS/e-posta kotalarını ve süreleri anında yönetin.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                <Landmark size={17} className="text-white" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">Havale Onayı & Otomatik Aktivasyon</div>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  Bekleyen ödeme bildirimlerini doğrulayın, tek tıkla lisans uzatın ve yönetici şifrelerini sıfırlayın.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                <HardDrive size={17} className="text-white" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">Canlı Sunucu İzleme & Yedekleme</div>
                <p className="text-xs text-emerald-100/80 mt-0.5">
                  RAM, CPU, disk durumu ve oturum günlüklerini izleyin; veritabanı yedeklerini güvenle indirin.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs text-emerald-100/75 pt-4 border-t border-white/10">
          <span>Esila Ticari Bulut ERP</span>
          <span className="font-mono">esilaticari.com</span>
        </div>
      </div>

      {/* Right Authentication Canvas */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-7 sm:p-9 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {needsSetup ? 'İlk Süper Admin Kurulumu' : 'Süper Admin Girişi'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {needsSetup
                  ? 'Yönetim konsolu için tek seferlik yönetici şifrenizi belirleyin.'
                  : 'Devam etmek için yönetici kimlik bilgilerinizi girin.'}
              </p>
            </div>
          </div>

          {checkingStatus ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Oturum durumu kontrol ediliyor...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {needsSetup && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs leading-relaxed">
                  Sunucuda henüz bir Süper Admin şifresi tanımlanmamış. Aşağıdan kendi şifrenizi belirleyerek yönetim panelini kilitleyip oturum açabilirsiniz.
                </div>
              )}

              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2.5">
                  <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed font-medium">{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kullanıcı Adı
                </label>
                <div className="relative">
                  <User
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="superadmin"
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {needsSetup ? 'Yeni Yönetici Şifresi (En az 8 karakter)' : 'Şifre'}
                </label>
                <div className="relative">
                  <Lock
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={needsSetup ? 8 : undefined}
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full pl-10 pr-11 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 rounded-md transition-colors"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Şifreyi Onayla
                  </label>
                  <div className="relative">
                    <Lock
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••"
                      className="w-full pl-10 pr-4 py-2.5 text-sm border border-slate-300 rounded-xl bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 transition-all"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-0.5">
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberUsername}
                    onChange={(e) => setRememberUsername(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Kullanıcı adını hatırla</span>
                </label>
                <span className="text-[11px] text-slate-400 font-mono">
                  {needsSetup ? 'scrypt koruması' : '5 deneme koruması'}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white font-bold text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <span>
                  {isSubmitting
                    ? 'Doğrulanıyor...'
                    : needsSetup
                    ? 'Şifreyi Kaydet ve Giriş Yap'
                    : 'Yönetim Paneline Giriş Yap'}
                </span>
                <ArrowRight size={17} />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
