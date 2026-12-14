import {
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ServerAuthSession } from './AuthScreen';

interface CustomerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSessionSuccess: (session: ServerAuthSession) => Promise<void> | void;
  onGoogleSignIn: () => Promise<{ ok: boolean; error?: string }>;
}

export function CustomerAuthModal({
  isOpen,
  onClose,
  onSessionSuccess,
  onGoogleSignIn,
}: CustomerAuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  const [identifier, setIdentifier] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isEmbeddedFrame = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const trimmedId = identifier.trim();
    const trimmedCode = passcode.trim();
    if (!trimmedId || !trimmedCode) {
      setError('E-poçt ünvanı (və ya istifadəçi adı) və şifrəni daxil edin.');
      return;
    }

    setBusy(true);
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
        token?: string;
        user?: {
          role?: 'admin' | 'customer';
          account: 'elman' | 'admin' | 'panel_user' | 'customer';
          email: string;
          displayName: string;
          username?: string;
          canManageUsers?: boolean;
          phone?: string;
          exp: number;
        };
      };

      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'E-poçt ünvanı və ya şifrə yanlışdır.');
        return;
      }

      const session: ServerAuthSession = {
        token: data.token,
        role: data.user.role === 'admin' ? 'admin' : 'customer',
        account: data.user.account,
        email: data.user.email || '',
        displayName: data.user.displayName,
        username: data.user.username,
        canManageUsers: data.user.canManageUsers,
        phone: data.user.phone,
        exp: data.user.exp,
      };
      setPasscode('');
      setIdentifier('');
      onClose();
      await onSessionSuccess(session);
    } catch {
      setError('Serverlə əlaqə yaradıla bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (displayName.trim().length < 2) {
      setError('Ad və soyad minimum 2 simvol olmalıdır.');
      return;
    }
    if (!email.trim()) {
      setError('E-poçt ünvanını daxil edin.');
      return;
    }
    if (regPassword.trim().length < 6) {
      setError('Şifrə minimum 6 simvol olmalıdır.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password: regPassword.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        token?: string;
        user?: {
          role?: 'admin' | 'customer';
          account: 'elman' | 'admin' | 'customer';
          email: string;
          displayName: string;
          phone?: string;
          exp: number;
        };
      };

      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Qeydiyyat zamanı xəta baş verdi.');
        return;
      }

      const session: ServerAuthSession = {
        token: data.token,
        role: 'customer',
        account: 'customer',
        email: data.user.email,
        displayName: data.user.displayName,
        phone: data.user.phone,
        exp: data.user.exp,
      };
      setRegPassword('');
      onClose();
      await onSessionSuccess(session);
    } catch {
      setError('Serverlə əlaqə yaradıla bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await onGoogleSignIn();
      if (res.ok) {
        onClose();
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2
              id="customer-auth-title"
              className="font-display text-lg font-extrabold text-[#172554] dark:text-white"
            >
              Məktəbli · Hesaba Giriş
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Müştəri və admin hesabları üçün təhlükəsiz giriş
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Bağla"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                tab === 'login'
                  ? 'bg-white dark:bg-slate-800 text-[#172554] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              GİRİŞ
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-white dark:bg-slate-800 text-[#172554] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Qeydiyyat
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {error ? (
            <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300 space-y-2">
              <p>{error}</p>
              {isEmbeddedFrame && typeof window !== 'undefined' ? (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Yeni brauzer pəncərəsində aç</span>
                </a>
              ) : null}
            </div>
          ) : null}

          {tab === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => void handleGoogleClick()}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-[#172554] dark:hover:border-blue-400 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4 text-[#165DFF]" />
                <span>{busy ? 'Yoxlanılır...' : 'Google (Gmail) ilə 1-Klik Giriş'}</span>
              </button>

              <div className="relative py-0.5 flex items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  və ya
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="cust-login-id"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    E-poçt və ya istifadəçi adı
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="cust-login-id"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="E-poçt və ya istifadəçi adı"
                      autoComplete="username"
                      required
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="cust-login-pass"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Şifrə
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="cust-login-pass"
                      type={showPasscode ? 'text' : 'password'}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Şifrənizi daxil edin"
                      autoComplete="current-password"
                      required
                      className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={showPasscode ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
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
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold tracking-wide text-white bg-[#172554] hover:bg-[#1E3A8A] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{busy ? 'Yoxlanılır...' : 'Daxil Ol'}</span>
                </button>
              </form>
            </>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="cust-reg-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Ad və Soyad
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cust-reg-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Məsələn: Əli Məmmədov"
                    required
                    minLength={2}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cust-reg-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  E-poçt ünvanı
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cust-reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ad@example.com"
                    autoComplete="email"
                    required
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cust-reg-phone"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Telefon nömrəsi (opsional)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cust-reg-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+994 50 123 45 67"
                    autoComplete="tel"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cust-reg-pass"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Şifrə
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cust-reg-pass"
                    type={showRegPassword ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimum 6 simvol"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#172554] dark:focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    aria-label={showRegPassword ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showRegPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#E14D2A] hover:bg-[#C73E1E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{busy ? 'Yaradılır...' : 'Qeydiyyatdan keç'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
