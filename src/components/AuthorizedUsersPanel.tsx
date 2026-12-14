import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { OWNER_EMAIL } from '../firebase';
import {
  AUTH_LIMITS,
  EMAIL_PATTERN,
  type AuthorizedUser,
} from '../types/inventory';
import type { ServerAuthSession } from './AuthScreen';

interface BuiltInAccountSummary {
  key: 'elman' | 'admin';
  username: string;
  displayName: string;
  email: string;
  roleLabel: string;
  configured: boolean;
  source: 'env' | 'claimed' | 'unconfigured';
  updatedAt?: string;
  canManagePassword: boolean;
}

interface PanelUserSummary {
  usernameKey: string;
  username: string;
  displayName: string;
  email?: string;
  roleLabel?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AuthorizedUsersPanelProps {
  isAdmin: boolean;
  authorizedUsers: AuthorizedUser[];
  serverSession: ServerAuthSession | null;
  onEnsureServerSession?: () => Promise<ServerAuthSession | null>;
  onAddUser: (email: string, label?: string) => Promise<void>;
  onRequestDeleteUser: (user: AuthorizedUser) => void;
}

export function AuthorizedUsersPanel({
  isAdmin,
  authorizedUsers,
  serverSession,
  onEnsureServerSession,
  onAddUser,
  onRequestDeleteUser,
}: AuthorizedUsersPanelProps) {
  // Gmail allowlist state
  const [emailInput, setEmailInput] = useState<string>('');
  const [labelInput, setLabelInput] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // Panel username/password users state
  const [builtInAccounts, setBuiltInAccounts] = useState<BuiltInAccountSummary[]>([]);
  const [panelUsers, setPanelUsers] = useState<PanelUserSummary[]>([]);
  const [panelLoading, setPanelLoading] = useState<boolean>(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelSuccess, setPanelSuccess] = useState<string | null>(null);

  const [newUsername, setNewUsername] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [newDisplayName, setNewDisplayName] = useState<string>('');
  const [newUserEmail, setNewUserEmail] = useState<string>('');
  const [newRoleLabel, setNewRoleLabel] = useState<string>('');
  const [creatingPanelUser, setCreatingPanelUser] = useState<boolean>(false);

  // Inline password edit state (built-in or custom)
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingPassword, setEditingPassword] = useState<string>('');
  const [showEditingPassword, setShowEditingPassword] = useState<boolean>(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const shareUrl = (() => {
    if (typeof window === 'undefined') {
      return 'https://ais-pre-l7yorhyeumcmc36f4mxw5p-258308573473.europe-west2.run.app';
    }
    const basePath = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    return `${window.location.origin}${basePath}`;
  })();

  const getValidToken = useCallback(async (): Promise<string | null> => {
    if (serverSession?.token) {
      return serverSession.token;
    }
    if (onEnsureServerSession) {
      const next = await onEnsureServerSession();
      return next?.token ?? null;
    }
    return null;
  }, [serverSession?.token, onEnsureServerSession]);

  const loadPanelUsers = useCallback(async () => {
    setPanelLoading(true);
    setPanelError(null);
    try {
      const token = await getValidToken();
      if (!token) {
        setPanelError(
          'Server sessiyası hazır deyil. Zəhmət olmasa səhifəni yeniləyin və ya yenidən daxil olun.'
        );
        return;
      }
      const res = await fetch('/api/admin/users', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        builtInAccounts?: BuiltInAccountSummary[];
        users?: PanelUserSummary[];
      };
      if (!res.ok) {
        setPanelError(data.error || 'Panel istifadəçiləri yüklənə bilmədi.');
        return;
      }
      setBuiltInAccounts(data.builtInAccounts || []);
      setPanelUsers(data.users || []);
    } catch {
      setPanelError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setPanelLoading(false);
    }
  }, [getValidToken]);

  useEffect(() => {
    void loadPanelUsers();
  }, [loadPanelUsers]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = emailInput.trim().toLowerCase().slice(0, AUTH_LIMITS.EMAIL_MAX);
    if (!normalized || !EMAIL_PATTERN.test(normalized)) {
      setError('Düzgün Gmail və ya e-poçt ünvanı daxil edin (məs: dostum@gmail.com).');
      return;
    }

    if (normalized === OWNER_EMAIL.toLowerCase()) {
      setError('Sizin hesabınız artıq əsas mağaza sahibi kimi sistemdədir.');
      return;
    }

    if (authorizedUsers.some((u) => u.email.toLowerCase() === normalized)) {
      setError('Bu Gmail ünvanına artıq giriş icazəsi verilib.');
      return;
    }

    const cleanLabel = labelInput.trim().slice(0, AUTH_LIMITS.LABEL_MAX);

    setBusy(true);
    try {
      await onAddUser(normalized, cleanLabel || undefined);
      setEmailInput('');
      setLabelInput('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'İstifadəçi əlavə edilərkən xəta baş verdi.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePanelUser = async (e: FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    setPanelSuccess(null);

    const username = newUsername.trim();
    const password = newPassword.trim();
    const email = newUserEmail.trim().toLowerCase();
    const displayName = newDisplayName.trim();
    const roleLabel = newRoleLabel.trim();

    if (username.length < 2) {
      setPanelError('İstifadəçi adı minimum 2 simvol olmalıdır.');
      return;
    }
    if (password.length < 6) {
      setPanelError('Parol minimum 6 simvol olmalıdır.');
      return;
    }
    if (email && !EMAIL_PATTERN.test(email)) {
      setPanelError('Düzgün Gmail / e-poçt ünvanı daxil edin.');
      return;
    }

    setCreatingPanelUser(true);
    try {
      const token = await getValidToken();
      if (!token) {
        setPanelError('Server sessiyası təsdiqlənmədi.');
        return;
      }

      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          username,
          password,
          displayName: displayName || undefined,
          email: email || undefined,
          roleLabel: roleLabel || undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        updatedBuiltIn?: string;
        alreadyMatchesEnv?: boolean;
        builtInAccount?: BuiltInAccountSummary;
        user?: PanelUserSummary;
      };

      if (!res.ok) {
        setPanelError(data.error || 'İstifadəçi əlavə edilə bilmədi.');
        return;
      }

      // If admin also specified a linked Gmail not yet in allowlist, add it automatically
      if (
        isAdmin &&
        email &&
        email !== OWNER_EMAIL.toLowerCase() &&
        !authorizedUsers.some((u) => u.email.toLowerCase() === email)
      ) {
        try {
          await onAddUser(email, displayName || username);
        } catch {
          // Non-fatal: panel user is created; allowlist error can be handled separately
        }
      }

      setNewUsername('');
      setNewPassword('');
      setNewDisplayName('');
      setNewUserEmail('');
      setNewRoleLabel('');
      setPanelSuccess(
        data.alreadyMatchesEnv
          ? 'Elman hesabı artıq bu parolla aktivdir.'
          : data.updatedBuiltIn === 'elman'
          ? 'Elman hesabının parolu yeniləndi.'
          : `"${data.user?.username || username}" istifadəçisi əlavə edildi.`
      );
      await loadPanelUsers();
    } catch {
      setPanelError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setCreatingPanelUser(false);
    }
  };

  const handleSavePassword = async (targetKey: string) => {
    setPanelError(null);
    setPanelSuccess(null);
    const trimmed = editingPassword.trim();
    if (trimmed.length < 6) {
      setPanelError('Yeni parol minimum 6 simvol olmalıdır.');
      return;
    }

    setSavingKey(targetKey);
    try {
      const token = await getValidToken();
      if (!token) {
        setPanelError('Server sessiyası təsdiqlənmədi.');
        return;
      }

      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetKey)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: trimmed }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPanelError(data.error || 'Parol yenilənə bilmədi.');
        return;
      }

      setEditingKey(null);
      setEditingPassword('');
      setShowEditingPassword(false);
      setPanelSuccess('Parol uğurla yeniləndi.');
      await loadPanelUsers();
    } catch {
      setPanelError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleToggleUserActive = async (userItem: PanelUserSummary) => {
    setPanelError(null);
    setPanelSuccess(null);
    setSavingKey(userItem.usernameKey);
    try {
      const token = await getValidToken();
      if (!token) {
        setPanelError('Server sessiyası təsdiqlənmədi.');
        return;
      }
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(userItem.usernameKey)}`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ active: !userItem.active }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPanelError(data.error || 'Status dəyişdirilə bilmədi.');
        return;
      }
      setPanelSuccess(
        !userItem.active
          ? `"${userItem.username}" aktiv edildi.`
          : `"${userItem.username}" deaktiv edildi.`
      );
      await loadPanelUsers();
    } catch {
      setPanelError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleDeletePanelUser = async (usernameKey: string) => {
    setPanelError(null);
    setPanelSuccess(null);
    setSavingKey(usernameKey);
    try {
      const token = await getValidToken();
      if (!token) {
        setPanelError('Server sessiyası təsdiqlənmədi.');
        return;
      }
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(usernameKey)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPanelError(data.error || 'İstifadəçi silinə bilmədi.');
        return;
      }
      setConfirmDeleteKey(null);
      setPanelSuccess('İstifadəçi silindi.');
      await loadPanelUsers();
    } catch {
      setPanelError('Serverlə əlaqə yaradıla bilmədi.');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section className="space-y-6">
      {/* Admin Panel Username & Password Users Management */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#165DFF] dark:text-blue-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Admin Panel İstifadəçiləri (İstifadəçi adı və Parol)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Giriş ekranında istifadəçi adı və parolla daxil ola bilən mağaza heyəti hesablarını
              yaradın və parolları idarə edin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPanelUsers()}
            disabled={panelLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#165DFF] rounded-lg cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${panelLoading ? 'animate-spin' : ''}`} />
            <span>Yenilə</span>
          </button>
        </div>

        <div className="p-5 space-y-5">
          {panelError ? (
            <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
              {panelError}
            </div>
          ) : null}

          {panelSuccess ? (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{panelSuccess}</span>
            </div>
          ) : null}

          {/* Add new username/password user form */}
          <form
            onSubmit={handleCreatePanelUser}
            className="p-4 bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Yeni istifadəçi əlavə et
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Parol minimum 6 simvol
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="panel-new-username"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  İstifadəçi adı (Username) *
                </label>
                <input
                  id="panel-new-username"
                  type="text"
                  required
                  maxLength={40}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="məs: Elman və ya kassir1"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="panel-new-password"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Parol *
                </label>
                <div className="relative">
                  <input
                    id="panel-new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={64}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 simvol"
                    autoComplete="new-password"
                    className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    aria-label={showNewPassword ? 'Parolu gizlət' : 'Parolu göstər'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="panel-new-displayname"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Ad və Soyad (istəyə bağlı)
                </label>
                <input
                  id="panel-new-displayname"
                  type="text"
                  maxLength={80}
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="məs: Elman Axundov"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="panel-new-role"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Vəzifə (istəyə bağlı)
                </label>
                <input
                  id="panel-new-role"
                  type="text"
                  maxLength={40}
                  value={newRoleLabel}
                  onChange={(e) => setNewRoleLabel(e.target.value)}
                  placeholder="məs: Kassir, Menecer"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="panel-new-email"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1"
                >
                  Əlaqəli Gmail (istəyə bağlı)
                </label>
                <input
                  id="panel-new-email"
                  type="email"
                  maxLength={160}
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="bulud bazası üçün Gmail"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={creatingPanelUser || !newUsername.trim() || newPassword.trim().length < 6}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{creatingPanelUser ? 'Yadda saxlanılır...' : 'İstifadəçi əlavə et'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Built-in + Custom panel accounts list */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {builtInAccounts.map((acc) => {
              const isEditing = editingKey === acc.key;
              return (
                <div
                  key={acc.key}
                  className="px-4 py-3.5 bg-slate-50/60 dark:bg-slate-900/40 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {acc.username}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                          {acc.roleLabel}
                        </span>
                        {acc.configured ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                            {acc.source === 'env' ? 'Server Secret (Env)' : 'Parol aktivdir'}
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                            Parol təyin edilməyib
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
                        {acc.email}
                      </div>
                    </div>

                    {acc.canManagePassword ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingKey(null);
                            setEditingPassword('');
                          } else {
                            setEditingKey(acc.key);
                            setEditingPassword('');
                            setShowEditingPassword(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-[#165DFF] rounded-lg cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {isEditing
                            ? 'Ləğv et'
                            : acc.configured
                            ? 'Parolu dəyiş'
                            : 'Parol təyin et'}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {acc.source === 'env' ? 'Secrets ilə idarə olunur' : 'Qorunan hesab'}
                      </span>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <div className="relative flex-1 min-w-[200px]">
                        <input
                          type={showEditingPassword ? 'text' : 'password'}
                          value={editingPassword}
                          onChange={(e) => setEditingPassword(e.target.value)}
                          placeholder="Yeni parol (min. 6 simvol)"
                          autoComplete="new-password"
                          className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditingPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showEditingPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={savingKey === acc.key || editingPassword.trim().length < 6}
                        onClick={() => void handleSavePassword(acc.key)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {savingKey === acc.key ? 'Saxlanılır...' : 'Yadda saxla'}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {panelUsers.length === 0 && !panelLoading ? (
              <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
                Əlavə yaradılmış panel istifadəçisi hələ yoxdur. Yuxarıdakı formdan yeni
                istifadəçi adı və parol əlavə edə bilərsiniz.
              </div>
            ) : null}

            {panelUsers.map((u) => {
              const isEditing = editingKey === u.usernameKey;
              const isConfirmingDelete = confirmDeleteKey === u.usernameKey;
              return (
                <div key={u.usernameKey} className="px-4 py-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {u.username}
                        </span>
                        {u.displayName && u.displayName !== u.username ? (
                          <span className="text-xs text-slate-600 dark:text-slate-300">
                            ({u.displayName})
                          </span>
                        ) : null}
                        {u.roleLabel ? (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {u.roleLabel}
                          </span>
                        ) : null}
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                            u.active
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {u.active ? 'Aktiv' : 'Deaktiv'}
                        </span>
                      </div>
                      {u.email ? (
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono truncate">
                          {u.email}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingKey(null);
                            setEditingPassword('');
                          } else {
                            setEditingKey(u.usernameKey);
                            setEditingPassword('');
                            setShowEditingPassword(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#165DFF] rounded-lg cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{isEditing ? 'Ləğv et' : 'Parolu dəyiş'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={savingKey === u.usernameKey}
                        onClick={() => void handleToggleUserActive(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-400 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        {u.active ? (
                          <>
                            <UserX className="w-3.5 h-3.5 text-amber-600" />
                            <span>Deaktiv et</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Aktiv et</span>
                          </>
                        )}
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingKey === u.usernameKey}
                            onClick={() => void handleDeletePanelUser(u.usernameKey)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg cursor-pointer disabled:opacity-50"
                          >
                            Təsdiqlə
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            Xeyr
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(u.usernameKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 border border-slate-200 dark:border-slate-700 hover:border-red-200 dark:hover:border-red-800 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Sil</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <div className="relative flex-1 min-w-[200px]">
                        <input
                          type={showEditingPassword ? 'text' : 'password'}
                          value={editingPassword}
                          onChange={(e) => setEditingPassword(e.target.value)}
                          placeholder="Yeni parol (min. 6 simvol)"
                          autoComplete="new-password"
                          className="w-full pl-3 pr-9 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditingPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showEditingPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={
                          savingKey === u.usernameKey || editingPassword.trim().length < 6
                        }
                        onClick={() => void handleSavePassword(u.usernameKey)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {savingKey === u.usernameKey ? 'Saxlanılır...' : 'Yadda saxla'}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Share instructions + Link copy */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Dostunuza və ya işçinizə giriş linkini göndərin
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
            Bulud anbar sinxronizasiyası üçün Google (Gmail) hesabına icazə verin və saytın
            linkini paylaşın.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
          <div className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
            {shareUrl}
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Link kopyalandı</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                <span>Linki kopyala</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isAdmin ? (
        <>
          {/* Add new authorized email */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Yeni icazəli Gmail əlavə et
            </h2>

            {error ? (
              <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            ) : null}

            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 md:grid-cols-[1fr_240px_auto] gap-3"
            >
              <input
                type="email"
                required
                maxLength={AUTH_LIMITS.EMAIL_MAX}
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Gmail ünvanı (məs: dostum@gmail.com)"
                aria-label="Gmail ünvanı"
                className="px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <input
                type="text"
                maxLength={AUTH_LIMITS.LABEL_MAX}
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Ad və ya qeyd (istəyə bağlı)"
                aria-label="Ad və ya qeyd"
                className="px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={busy || !emailInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{busy ? 'Əlavə edilir...' : 'İcazə ver'}</span>
              </button>
            </form>
          </div>

          {/* Authorized Google users list */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  İcazəli Google hesabları
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {authorizedUsers.length + 1} hesab
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="px-5 py-3.5 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/50">
                <div className="min-w-0">
                  <div className="text-sm font-medium font-mono text-slate-900 dark:text-slate-100 truncate">
                    {OWNER_EMAIL}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Əsas mağaza sahibi · Bütün hüquqlar aktivdir
                  </div>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  Admin
                </span>
              </div>

              {authorizedUsers.map((authUser) => (
                <div
                  key={authUser.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium font-mono text-slate-900 dark:text-slate-100 truncate">
                      {authUser.email}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {authUser.label ? `${authUser.label} · ` : ''}
                      Mağaza girişi aktivdir
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteUser(authUser)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 border border-slate-200 dark:border-slate-700 hover:border-red-200 dark:hover:border-red-800 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Girişi ləğv et</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
