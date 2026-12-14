import {
  ArrowRight,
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
  onClearAuthError?: () => void;
  onServerAuthenticated: (session: ServerAuthSession) => void;
  onClearServerSession: () => void;
  onOpenPublicSite?: () => void;
}

type AuthTab = 'google' | 'password';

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
  onClearAuthError,
  onServerAuthenticated,
  onClearServerSession,
  onOpenPublicSite,
}: AuthScreenProps) {
  const [imageError, setImageError] = useState(false);
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<AuthTab>('google');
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
        const res = await fetch('/api/auth/status', { credentials: 'include' });
        if (!res.ok) return;
        const data = (await res.json()) as AuthStatusResponse;
        if (!active) return;
        setAuthStatus(data);
      } catch {
        // Offline or server unavailable; Google Sign-In remains primary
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
    onClearAuthError?.();
    const trimmedId = identifier.trim();
    const trimmedCode = passcode.trim();
    if (!trimmedId || !trimmedCode) {
      setFormError('İstifadəçi adı və şifrəni daxil edin.');
      return;
    }

    setFormBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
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
          role?: 'admin' | 'customer';
          account: 'elman' | 'admin' | 'panel_user' | 'customer';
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
        setFormError(data.error || 'İstifadəçi adı və ya şifrə yanlışdır.');
        return;
      }

      if (!data.token || !data.user || data.user.role !== 'admin') {
        setFormError('Bu hesabın idarəetmə panelinə giriş icazəsi yoxdur.');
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
    } catch {
      setFormError('Serverlə əlaqə yaradıla bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleInitialSetup = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    onClearAuthError?.();
    const code = setupPasscode.trim();
    const confirm = setupConfirm.trim();
    if (code.length < 6) {
      setFormError('Şifrə minimum 6 simvol olmalıdır.');
      return;
    }
    if (code !== confirm) {
      setFormError('Daxil edilən şifrələr uyğun gəlmir.');
      return;
    }

    setFormBusy(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        credentials: 'include',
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

      if (!res.ok || !data.token || !data.user) {
        setFormError(data.error || 'İlkin şifrə yadda saxlanılmadı.');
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
    } catch {
      setFormError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: serverSession?.token
          ? { Authorization: `Bearer ${serverSession.token}` }
          : undefined,
      });
    } catch {
      // Ignore network errors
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

  const expectedGoogleHint =
    serverSession?.account === 'admin'
      ? OWNER_EMAIL
      : serverSession?.account === 'elman'
      ? STOREFRONT_OWNER_EMAIL
      : undefined;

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

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
        <div className="w-full max-w-5xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-2 items-stretch shadow-xs">
          {/* Left Panel: Clean Dual-Mode Auth Card */}
          <div className="p-7 sm:p-11 flex flex-col justify-between gap-7">
            <div className="space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#165DFF] dark:text-blue-400 font-semibold">
                İdarəetmə Paneli · GİRİŞ
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0D1A30] dark:text-white text-balance leading-tight">
                Admin Panelinə Giriş
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
                Kataloq, qiymətlər, anbar qalığı və onlayn sifarişləri idarə etmək üçün
                hesabınıza daxil olun.
              </p>
            </div>

            <div className="space-y-4">
              {!isOnline ? (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-lg text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    İnternet bağlantısı yoxdur. Canlı məlumat bazasına qoşulmaq üçün internet
                    bağlantısı lazımdır.
                  </span>
                </div>
              ) : null}

              {unauthorizedEmail ? (
                <div className="p-4 bg-red-50/90 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl space-y-3">
                  <div className="flex items-start gap-2.5 text-red-900 dark:text-red-200">
                    <ShieldAlert className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold">Bu Google hesabının giriş icazəsi yoxdur</p>
                      <p className="mt-1 text-red-800 dark:text-red-300">
                        Hal-hazırda <span className="font-mono font-semibold">{unauthorizedEmail}</span>{' '}
                        hesabı aktivdir. Panel üçün{' '}
                        <span className="font-mono font-semibold">{OWNER_EMAIL}</span>,{' '}
                        <span className="font-mono font-semibold">{STOREFRONT_OWNER_EMAIL}</span>{' '}
                        və ya icazəli Gmail hesabı ilə daxil olun.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      disabled={combinedBusy}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Çıx və başqa Gmail seç</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {authError || formError ? (
                <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300 space-y-2">
                  <p>{formError || authError}</p>
                  {isEmbeddedFrame && typeof window !== 'undefined' ? (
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

              {/* Step 2 after server password login when Google cloud session is not active yet */}
              {serverSession && !hasAuthorizedGoogleUser ? (
                <div className="p-4 sm:p-5 bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl space-y-4">
                  <div className="flex items-start gap-3 text-emerald-950 dark:text-emerald-100">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed space-y-1">
                      <p className="font-bold text-sm">
                        Şifrə təsdiqləndi · {serverSession.displayName}
                      </p>
                      <p className="text-emerald-900 dark:text-emerald-200">
                        Canlı anbar və sifariş məlumatlarını açmaq üçün icazəli Google
                        hesabınızı (
                        <span className="font-mono font-semibold">
                          {expectedGoogleHint || `${OWNER_EMAIL} / ${STOREFRONT_OWNER_EMAIL}`}
                        </span>
                        ) aşağıdakı düymə ilə təsdiqləyin.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void onSignIn(expectedGoogleHint)}
                      disabled={combinedBusy || !isOnline}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#172554] hover:bg-[#1E3A8A] dark:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {busy ? 'Qoşulur...' : 'Google ilə Bulud Bazasını Qoş'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSwitchAccount()}
                      disabled={combinedBusy}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Başqa hesabla giriş
                    </button>
                  </div>

                  {isEmbeddedFrame && typeof window !== 'undefined' ? (
                    <div className="pt-2 border-t border-emerald-200/80 dark:border-emerald-900/60 flex items-center justify-between gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                      <span>Pop-up açılmırsa:</span>
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Yeni pəncərədə aç</span>
                      </a>
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  {/* Clean 2-tab mode switcher */}
                  <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('google');
                        setFormError(null);
                        onClearAuthError?.();
                      }}
                      className={`py-2 px-3 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                        activeTab === 'google'
                          ? 'bg-white dark:bg-[#16223A] text-[#0D1A30] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#0D1A30] dark:hover:text-white'
                      }`}
                    >
                      Google ilə Giriş
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('password');
                        setFormError(null);
                        onClearAuthError?.();
                      }}
                      className={`py-2 px-3 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                        activeTab === 'password'
                          ? 'bg-white dark:bg-[#16223A] text-[#0D1A30] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#0D1A30] dark:hover:text-white'
                      }`}
                    >
                      İstifadəçi adı / Parol
                    </button>
                  </div>

                  {activeTab === 'google' ? (
                    <div className="space-y-4">
                      {hasAuthorizedGoogleUser && authorizedGoogleEmail ? (
                        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                          <span className="truncate">
                            Hazır Google hesabı:{' '}
                            <span className="font-mono font-semibold">
                              {authorizedGoogleEmail}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => void onSignOut()}
                            className="shrink-0 font-semibold text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                          >
                            Çıxış
                          </button>
                        </div>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => void onSignIn()}
                        disabled={combinedBusy || !isOnline}
                        className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 text-sm font-bold text-white bg-[#172554] hover:bg-[#1E3A8A] dark:bg-blue-700 dark:hover:bg-blue-600 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {busy ? 'Giriş edilir...' : 'Google (Gmail) ilə Daxil Ol'}
                        </span>
                      </button>

                      {/* Quick 1-click admin account hints */}
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Sürətli Admin Seçimi
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => void onSignIn(OWNER_EMAIL)}
                            disabled={combinedBusy || !isOnline}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-left bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 hover:border-[#165DFF] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0D1A30] dark:text-white">
                                Sabir · Baş Admin
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {OWNER_EMAIL}
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void onSignIn(STOREFRONT_OWNER_EMAIL)}
                            disabled={combinedBusy || !isOnline}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-left bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 hover:border-[#165DFF] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0D1A30] dark:text-white">
                                Elman · Mağaza Sahibi
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {STOREFRONT_OWNER_EMAIL}
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </button>
                        </div>
                      </div>

                      {isEmbeddedFrame && typeof window !== 'undefined' ? (
                        <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg flex items-center justify-between gap-3 text-xs text-blue-900 dark:text-blue-200">
                          <span>Daxili önizləmə pəncərəsində pop-up açılmasa:</span>
                          <a
                            href={window.location.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-[#165DFF] dark:text-blue-300 hover:underline shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Yeni pəncərədə aç</span>
                          </a>
                        </div>
                      ) : null}
                    </div>
                  ) : setupMode && !statusLoading ? (
                    <form onSubmit={handleInitialSetup} className="space-y-3.5">
                      <div className="p-3 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 rounded-lg text-xs text-blue-900 dark:text-blue-200 space-y-1">
                        <p className="font-semibold">İlkin Giriş Şifrəsini Təyin Et</p>
                        <p className="text-blue-800 dark:text-blue-300">
                          Hesab:{' '}
                          <span className="font-mono font-bold">
                            {setupAccount === 'elman' ? 'Elman' : 'Sabir'}
                          </span>{' '}
                          ({setupAccount === 'elman' ? STOREFRONT_OWNER_EMAIL : OWNER_EMAIL})
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="setup-passcode"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Yeni şifrə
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
                            aria-label={showSetupPasscode ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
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
                          Şifrəni təkrar daxil edin
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="setup-confirm"
                            type={showSetupPasscode ? 'text' : 'password'}
                            value={setupConfirm}
                            onChange={(e) => setSetupConfirm(e.target.value)}
                            placeholder="Şifrəni təsdiqləyin"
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
                            {formBusy ? 'Yadda saxlanılır...' : 'Yadda Saxla və Daxil Ol'}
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
                          Giriş formuna qayıt
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handlePasscodeLogin} className="space-y-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { label: 'Elman', value: 'Elman' },
                          { label: 'Sabir', value: 'Sabir' },
                        ].map((preset) => {
                          const isSelected =
                            identifier.trim().toLowerCase() === preset.value.toLowerCase();
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => {
                                setIdentifier(preset.value);
                                setFormError(null);
                              }}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-[#165DFF] bg-blue-50 dark:bg-blue-950/50 text-[#165DFF] dark:text-blue-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            setIdentifier('');
                            setFormError(null);
                          }}
                          className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Digər istifadəçi
                        </button>
                      </div>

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
                            placeholder="Elman, Sabir və ya istifadəçi adı"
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
                            Parol
                          </label>
                          {authStatus &&
                          (!authStatus.elmanConfigured || !authStatus.adminConfigured) ? (
                            <button
                              type="button"
                              onClick={() => {
                                const lower = identifier.trim().toLowerCase();
                                setSetupAccount(
                                  lower === 'sabir' ||
                                    lower === 'admin' ||
                                    lower === OWNER_EMAIL.toLowerCase()
                                    ? 'admin'
                                    : 'elman'
                                );
                                setSetupMode(true);
                                setFormError(null);
                              }}
                              className="text-[11px] font-semibold text-[#165DFF] dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              İlkin parol təyin et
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
                            placeholder="Parolunuzu daxil edin"
                            autoComplete="current-password"
                            required
                            className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPasscode((v) => !v)}
                            aria-label={showPasscode ? 'Parolu gizlət' : 'Parolu göstər'}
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
                        <span>{formBusy ? 'Yoxlanılır...' : 'Daxil Ol'}</span>
                      </button>
                    </form>
                  )}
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
                <span>Şifrələnmiş sessiya</span>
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
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-transparent"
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
