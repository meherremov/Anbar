import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Moon,
  Package,
  ShieldAlert,
  ShieldCheck,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import stationeryShowcaseImg from '../assets/images/login_stationery_showcase_1794854445504.jpg';
import { OWNER_EMAIL, STOREFRONT_OWNER_EMAIL } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { AppTheme } from '../utils/theme';
import { PWAInstallButton } from './PWAInstallButton';

export interface ServerAuthSession {
  token: string;
  role: 'admin' | 'customer';
  account: 'elman' | 'admin' | 'panel_user' | 'customer';
  email: string;
  displayName: string;
  username?: string;
  canManageUsers?: boolean;
  phone?: string;
  exp: number;
}

interface AuthStatusResponse {
  elmanConfigured: boolean;
  elmanSource: 'env' | 'claimed' | 'unconfigured';
  adminConfigured: boolean;
  adminSource: 'env' | 'claimed' | 'unconfigured';
  customUserCount?: number;
}

interface AuthScreenProps {
  unauthorizedEmail: string | null;
  authError: string | null;
  busy: boolean;
  theme: AppTheme;
  serverSession: ServerAuthSession | null;
  hasAuthorizedGoogleUser?: boolean;
  authorizedGoogleEmail?: string | null;
  onToggleTheme: () => void;
  onSignIn: (
    loginHintEmail?: string,
    options?: { autoAfterPasscode?: boolean }
  ) => Promise<boolean> | Promise<void> | void;
  onSignOut: () => void;
  onServerAuthenticated: (session: ServerAuthSession) => void;
  onClearServerSession: () => void;
  onOpenPublicSite?: () => void;
}

export function AuthScreen({
  unauthorizedEmail,
  authError,
  busy,
  theme,
  serverSession,
  hasAuthorizedGoogleUser = false,
  authorizedGoogleEmail = null,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onServerAuthenticated,
  onClearServerSession,
  onOpenPublicSite,
}: AuthScreenProps) {
  const [imageError, setImageError] = useState(false);
  const isOnline = useOnlineStatus();

  const [statusLoading, setStatusLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);

  const [identifier, setIdentifier] = useState('Elman');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);

  const [setupMode, setSetupMode] = useState(false);
  const [setupAccount, setSetupAccount] = useState<'elman' | 'admin'>('elman');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [showSetupPasscode, setShowSetupPasscode] = useState(false);

  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchStatus = async () => {
      try {
        const res = await fetch('/api/auth/status');
        if (!res.ok) return;
        const data = (await res.json()) as AuthStatusResponse;
        if (!active) return;
        setAuthStatus(data);
        if (!data.elmanConfigured) {
          setSetupMode(true);
          setSetupAccount('elman');
        }
      } catch {
        // Offline or server unavailable; Google Sign-In fallback remains available
      } finally {
        if (active) setStatusLoading(false);
      }
    };
    void fetchStatus();
    return () => {
      active = false;
    };
  }, []);

  const handlePasscodeLogin = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmedId = identifier.trim();
    const trimmedCode = passcode.trim();
    if (!trimmedId || !trimmedCode) {
      setFormError('İstifadəçi adı və giriş kodunu daxil edin.');
      return;
    }

    setFormBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: trimmedId,
          passcode: trimmedCode,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        account?: 'elman' | 'admin';
        token?: string;
        user?: {
          account: 'elman' | 'admin' | 'panel_user';
          email: string;
          displayName: string;
          username?: string;
          canManageUsers?: boolean;
          exp: number;
        };
      };

      if (!res.ok) {
        if (data.code === 'SETUP_REQUIRED' && data.account) {
          setSetupAccount(data.account);
          setSetupMode(true);
          setFormError(null);
          return;
        }
        setFormError(data.error || 'İstifadəçi adı və ya giriş kodu yanlışdır.');
        return;
      }

      if (!data.token || !data.user) {
        setFormError('Giriş cavabı natamam oldu. Yenidən cəhd edin.');
        return;
      }

      const session: ServerAuthSession = {
        token: data.token,
        role: 'admin',
        account: data.user.account,
        email: data.user.email || '',
        displayName: data.user.displayName,
        username: data.user.username,
        canManageUsers: data.user.canManageUsers,
        exp: data.user.exp,
      };
      setPasscode('');
      onServerAuthenticated(session);
      if (!hasAuthorizedGoogleUser && isOnline) {
        await onSignIn(
          session.account === 'admin' ? session.email || undefined : undefined,
          { autoAfterPasscode: true }
        );
      }
    } catch {
      setFormError('Serverlə əlaqə yaradıla bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleInitialSetup = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const code = setupPasscode.trim();
    const confirm = setupConfirm.trim();
    if (code.length < 6) {
      setFormError('Giriş kodu minimum 6 simvol olmalıdır.');
      return;
    }
    if (code !== confirm) {
      setFormError('Daxil edilən kodlar uyğun gəlmir.');
      return;
    }

    setFormBusy(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: setupAccount,
          passcode: code,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        user?: {
          account: 'elman' | 'admin';
          email: string;
          displayName: string;
          username?: string;
          canManageUsers?: boolean;
          exp: number;
        };
      };

      if (!res.ok) {
        setFormError(data.error || 'İlkin kod yadda saxlanılmadı.');
        return;
      }

      if (!data.token || !data.user) {
        setFormError('Giriş cavabı natamam oldu.');
        return;
      }

      const session: ServerAuthSession = {
        token: data.token,
        role: 'admin',
        account: data.user.account,
        email: data.user.email,
        displayName: data.user.displayName,
        username: data.user.username,
        canManageUsers: data.user.canManageUsers,
        exp: data.user.exp,
      };
      setSetupPasscode('');
      setSetupConfirm('');
      setSetupMode(false);
      setAuthStatus((prev) =>
        prev
          ? {
              ...prev,
              elmanConfigured: setupAccount === 'elman' ? true : prev.elmanConfigured,
              adminConfigured: setupAccount === 'admin' ? true : prev.adminConfigured,
            }
          : prev
      );
      onServerAuthenticated(session);
      if (!hasAuthorizedGoogleUser && isOnline) {
        await onSignIn(
          session.account === 'admin' ? session.email || undefined : undefined,
          { autoAfterPasscode: true }
        );
      }
    } catch {
      setFormError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (serverSession?.token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${serverSession.token}` },
        });
      } catch {
        // Ignore network errors
      }
    }
    onClearServerSession();
    setFormError(null);
  };

  const combinedBusy = busy || formBusy;
  const isEmbeddedFrame = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#080E1A] flex flex-col transition-colors">
      <header className="w-full max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-xl font-extrabold tracking-tight text-[#0D1A30] dark:text-white whitespace-nowrap shrink-0">
          Məktəbli
        </span>

        <nav className="flex items-center gap-3 sm:gap-6 text-xs font-semibold text-slate-600 dark:text-slate-400">
          {onOpenPublicSite ? (
            <button
              type="button"
              onClick={onOpenPublicSite}
              className="inline-flex items-center gap-1.5 hover:text-[#165DFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Onlayn Sayt (/sayt)</span>
            </button>
          ) : null}
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 hover:border-[#165DFF] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            aria-label="Rəng rejimini dəyiş"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Gündüz</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#0D1A30]" />
                <span>Gecə</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-5xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-2 items-stretch">
          {/* Left Panel: GİRİŞ Form */}
          <div className="p-8 sm:p-11 flex flex-col justify-between gap-7">
            <div className="space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#165DFF] dark:text-blue-400 font-semibold">
                İdarəetmə Paneli · GİRİŞ
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0D1A30] dark:text-white text-balance leading-tight">
                Admin Panelinə Giriş
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
                Kataloq, qiymətlər, anbar qalığı və onlayn sifarişləri idarə etmək üçün hesabınıza
                daxil olun.
              </p>
            </div>

            <div className="space-y-4">
              {unauthorizedEmail ? (
                <div className="p-4 bg-red-50/80 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl space-y-3">
                  <div className="flex items-start gap-2.5 text-red-900 dark:text-red-200">
                    <ShieldAlert className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold">Giriş məhdudlaşdırılıb</p>
                      <p className="mt-1 text-red-800 dark:text-red-300">
                        Hal-hazırda <span className="font-mono">{unauthorizedEmail}</span> Google
                        hesabı ilə daxil olmusunuz. Bu hesab mağaza sahibi ({OWNER_EMAIL})
                        tərəfindən &ldquo;İcazəli hesablar&rdquo; siyahısına əlavə edilməyib.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-red-800 dark:text-red-200 bg-white dark:bg-slate-900 border border-red-300 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-950 rounded-lg transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Hesabdan çıx və düzgün hesabla daxil ol</span>
                  </button>
                </div>
              ) : (
                <>
                  {authError || formError ? (
                    <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300 space-y-2">
                      <p>{formError || authError}</p>
                      {!formError && authError && isEmbeddedFrame && typeof window !== 'undefined' ? (
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Saytı yeni brauzer pəncərəsində aç</span>
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  {!isOnline ? (
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-lg text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        İnternet bağlantısı yoxdur. Canlı məlumat bazası üçün internet bağlantısı
                        lazımdır.
                      </span>
                    </div>
                  ) : null}

                  {hasAuthorizedGoogleUser && authorizedGoogleEmail ? (
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                      <span className="truncate">
                        Google bağlantısı hazırdır:{' '}
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {authorizedGoogleEmail}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="shrink-0 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Dəyiş
                      </button>
                    </div>
                  ) : null}

                  {serverSession ? (
                    <div className="p-4 bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl space-y-3">
                      <div className="flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="text-xs leading-relaxed">
                          <p className="font-bold">
                            Giriş kodu təsdiqləndi ({serverSession.displayName})
                          </p>
                          <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                            Canlı anbar və sifariş bazasını açmaq üçün mağazaya icazəli Google
                            hesabınızla (<span className="font-mono font-semibold">sabirismayil01@gmail.com</span>{' '}
                            və ya icazəli Gmail) qoşulmanı təsdiqləyin.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void onSignIn(
                              serverSession.account === 'admin'
                                ? serverSession.email || undefined
                                : undefined
                            )
                          }
                          disabled={combinedBusy || !isOnline}
                          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {busy ? 'Təsdiqlənir...' : 'İcazəli Google Hesabı ilə Paneli Aç'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSwitchAccount()}
                          className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          Başqa hesabla giriş
                        </button>
                      </div>
                    </div>
                  ) : setupMode && !statusLoading ? (
                    <form onSubmit={handleInitialSetup} className="space-y-3.5">
                      <div className="p-3 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg text-xs text-blue-900 dark:text-blue-200 space-y-1">
                        <p className="font-semibold">İlkin Giriş Kodunu Təyin Et</p>
                        <p className="text-blue-800 dark:text-blue-300">
                          İstifadəçi adı:{' '}
                          <span className="font-mono font-bold">
                            {setupAccount === 'elman' ? 'Elman' : 'Sabir'}
                          </span>{' '}
                          (
                          {setupAccount === 'elman'
                            ? STOREFRONT_OWNER_EMAIL
                            : OWNER_EMAIL}
                          ). İlk giriş parolunu bir dəfə təyin edin və ya Secrets bölməsində{' '}
                          <span className="font-mono">ELMAN_ACCESS_CODE</span> əlavə edin.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="setup-passcode"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Yeni giriş kodu
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="setup-passcode"
                            type={showSetupPasscode ? 'text' : 'password'}
                            value={setupPasscode}
                            onChange={(e) => setSetupPasscode(e.target.value)}
                            placeholder="Minimum 6 simvol"
                            autoComplete="new-password"
                            required
                            minLength={6}
                            className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSetupPasscode((v) => !v)}
                            aria-label={showSetupPasscode ? 'Kodu gizlət' : 'Kodu göstər'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showSetupPasscode ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="setup-confirm"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Kodu təkrar daxil edin
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="setup-confirm"
                            type={showSetupPasscode ? 'text' : 'password'}
                            value={setupConfirm}
                            onChange={(e) => setSetupConfirm(e.target.value)}
                            placeholder="Kodu təsdiqləyin"
                            autoComplete="new-password"
                            required
                            minLength={6}
                            className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="submit"
                          disabled={combinedBusy}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                        >
                          <LogIn className="w-4 h-4" />
                          <span>
                            {formBusy ? 'Yadda saxlanılır...' : 'Kodu Yadda Saxla və GİRİŞ Et'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSetupMode(false);
                            setFormError(null);
                          }}
                          className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          Giriş formuna keç
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handlePasscodeLogin} className="space-y-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="login-identifier"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          İstifadəçi adı və ya E-poçt
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="login-identifier"
                            type="text"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder="Elman və ya istifadəçi adı"
                            autoComplete="username"
                            required
                            className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="login-passcode"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            Parol / Giriş kodu
                          </label>
                          {authStatus && !authStatus.elmanConfigured ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSetupAccount('elman');
                                setSetupMode(true);
                                setFormError(null);
                              }}
                              className="text-[11px] font-semibold text-[#165DFF] dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              Elman üçün ilkin parol təyin et
                            </button>
                          ) : null}
                        </div>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="login-passcode"
                            type={showPasscode ? 'text' : 'password'}
                            value={passcode}
                            onChange={(e) => setPasscode(e.target.value)}
                            placeholder="Parolu daxil edin"
                            autoComplete="current-password"
                            required
                            className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPasscode((v) => !v)}
                            aria-label={showPasscode ? 'Kodu gizlət' : 'Kodu göstər'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showPasscode ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={combinedBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold tracking-wide text-white bg-blue-700 hover:bg-blue-600 shadow-xs disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>{formBusy ? 'Yoxlanılır...' : 'GİRİŞ'}</span>
                      </button>
                    </form>
                  )}

                  {!serverSession ? (
                    <>
                      <div className="relative py-1 flex items-center">
                        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                        <span className="shrink mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          və ya
                        </span>
                        <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                      </div>

                      <button
                        type="button"
                        onClick={() => void onSignIn()}
                        disabled={combinedBusy || !isOnline}
                        className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#165DFF] hover:bg-white dark:hover:bg-slate-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-[#165DFF]" />
                        <span>{busy ? 'Giriş edilir...' : 'Google hesabı ilə birbaşa GİRİŞ'}</span>
                      </button>
                    </>
                  ) : null}
                </>
              )}

              {onOpenPublicSite ? (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-xs font-semibold text-[#0D1A30] dark:text-slate-200">
                    Onlayn vitrin baxışı
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPublicSite}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0D1A30] dark:text-white bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#165DFF] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#165DFF]" />
                    <span>Canlı Sayta Bax (/sayt)</span>
                  </button>
                </div>
              ) : null}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Yalnız mağaza rəhbərliyi</span>
                <span aria-hidden="true">·</span>
                <span>Şifrələnmiş giriş doğrulaması</span>
                <span aria-hidden="true">·</span>
                <span>Canlı anbar sinxronizasiyası</span>
              </div>
            </div>
          </div>

          {/* Right Panel: Curated Visual */}
          <div className="relative bg-slate-900 min-h-[260px] lg:min-h-full border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
            {!imageError ? (
              <>
                <img
                  src={stationeryShowcaseImg}
                  alt="Ofis ləvazımatları mağazası məhsul nümunələri"
                  className="w-full h-full object-cover lg:h-full"
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/45 via-transparent to-slate-950/15"
                  aria-hidden="true"
                />
              </>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-slate-300 bg-gradient-to-br from-slate-800 to-slate-950">
                <Package className="w-10 h-10 mb-2 text-blue-400" />
                <span className="text-sm font-medium text-white">Ofis Anbarı</span>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
