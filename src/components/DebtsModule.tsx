import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEBT_LIMITS,
  getDebtRemainingAmount,
  isDebtOverdue,
  type DebtDirection,
  type DebtRecord,
  type DebtTransaction,
} from '../types/inventory';
import { parseLocaleNumber } from '../utils/barcodeDecoder';

export interface DebtFormPayload {
  direction: DebtDirection;
  counterpartyName: string;
  phone?: string;
  referenceNo?: string;
  totalAmount: number;
  paidAmount: number;
  dueDate?: string;
  notes?: string;
}

interface DebtsModuleProps {
  debts: DebtRecord[];
  loading: boolean;
  activeDirection: DebtDirection;
  onChangeDirection: (dir: DebtDirection) => void;
  onCreateDebt: (payload: DebtFormPayload) => Promise<void>;
  onUpdateDebt: (
    debtId: string,
    payload: Omit<DebtFormPayload, 'direction'>
  ) => Promise<void>;
  onRecordDebtTransaction: (
    debt: DebtRecord,
    type: 'payment' | 'charge',
    amount: number,
    note?: string
  ) => Promise<void>;
  onRequestDeleteDebt: (debt: DebtRecord) => void;
  onSubscribeDebtHistory: (
    debtId: string,
    onUpdate: (items: DebtTransaction[]) => void
  ) => () => void;
}

type DebtStatusFilter = 'open' | 'all' | 'paid';

function formatMoney(val: number): string {
  return `${val.toLocaleString('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₼`;
}

function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDueDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function formatTimestamp(ts: DebtRecord['updatedAt']): string {
  if (!ts || typeof ts.toDate !== 'function') return 'İndi';
  return ts.toDate().toLocaleString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getRecordMs(debt: DebtRecord): number {
  if (debt.updatedAt && typeof debt.updatedAt.toMillis === 'function') {
    return debt.updatedAt.toMillis();
  }
  const match = /_(\d{13})_/.exec(debt.id);
  if (match) {
    const parsed = Number(match[1]);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function DebtsModule({
  debts,
  loading,
  activeDirection,
  onChangeDirection,
  onCreateDebt,
  onUpdateDebt,
  onRecordDebtTransaction,
  onRequestDeleteDebt,
  onSubscribeDebtHistory,
}: DebtsModuleProps) {
  const [statusFilter, setStatusFilter] = useState<DebtStatusFilter>('open');
  const [queryText, setQueryText] = useState<string>('');

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [formDirection, setFormDirection] = useState<DebtDirection>(activeDirection);
  const [formName, setFormName] = useState<string>('');
  const [formPhone, setFormPhone] = useState<string>('');
  const [formRef, setFormRef] = useState<string>('');
  const [formTotal, setFormTotal] = useState<string>('');
  const [formPaid, setFormPaid] = useState<string>('0');
  const [formDueDate, setFormDueDate] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState<boolean>(false);

  // Payment / Charge modal state
  const [txTarget, setTxTarget] = useState<DebtRecord | null>(null);
  const [txType, setTxType] = useState<'payment' | 'charge'>('payment');
  const [txAmount, setTxAmount] = useState<string>('');
  const [txNote, setTxNote] = useState<string>('');
  const [txError, setTxError] = useState<string | null>(null);
  const [txSaving, setTxSaving] = useState<boolean>(false);

  // History modal state
  const [historyTarget, setHistoryTarget] = useState<DebtRecord | null>(null);
  const [historyItems, setHistoryItems] = useState<DebtTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  const todayKey = getTodayKey();

  useEffect(() => {
    if (!historyTarget) {
      setHistoryItems([]);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    const unsub = onSubscribeDebtHistory(historyTarget.id, (items) => {
      setHistoryItems(items);
      setHistoryLoading(false);
    });
    return () => unsub();
  }, [historyTarget, onSubscribeDebtHistory]);

  const summary = useMemo(() => {
    let receivableTotal = 0;
    let receivablePaid = 0;
    let receivableRemaining = 0;
    let openReceivableCount = 0;

    let payableTotal = 0;
    let payablePaid = 0;
    let payableRemaining = 0;
    let openPayableCount = 0;

    let overdueCount = 0;

    for (const d of debts) {
      const rem = getDebtRemainingAmount(d);
      if (isDebtOverdue(d, todayKey)) {
        overdueCount += 1;
      }
      if (d.direction === 'receivable') {
        receivableTotal += d.totalAmount;
        receivablePaid += d.paidAmount;
        receivableRemaining += rem;
        if (rem > 0) openReceivableCount += 1;
      } else {
        payableTotal += d.totalAmount;
        payablePaid += d.paidAmount;
        payableRemaining += rem;
        if (rem > 0) openPayableCount += 1;
      }
    }

    const netBalance = receivableRemaining - payableRemaining;

    return {
      receivableTotal: Math.round(receivableTotal * 100) / 100,
      receivablePaid: Math.round(receivablePaid * 100) / 100,
      receivableRemaining: Math.round(receivableRemaining * 100) / 100,
      openReceivableCount,
      payableTotal: Math.round(payableTotal * 100) / 100,
      payablePaid: Math.round(payablePaid * 100) / 100,
      payableRemaining: Math.round(payableRemaining * 100) / 100,
      openPayableCount,
      netBalance: Math.round(netBalance * 100) / 100,
      overdueCount,
    };
  }, [debts, todayKey]);

  const filteredDebts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return [...debts]
      .filter((d) => {
        if (d.direction !== activeDirection) return false;
        const rem = getDebtRemainingAmount(d);
        if (statusFilter === 'open' && rem <= 0) return false;
        if (statusFilter === 'paid' && rem > 0) return false;
        if (q) {
          const hay = `${d.counterpartyName} ${d.phone || ''} ${d.referenceNo || ''} ${
            d.notes || ''
          }`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aRem = getDebtRemainingAmount(a);
        const bRem = getDebtRemainingAmount(b);
        if ((aRem > 0) !== (bRem > 0)) {
          return aRem > 0 ? -1 : 1;
        }
        const aOverdue = isDebtOverdue(a, todayKey);
        const bOverdue = isDebtOverdue(b, todayKey);
        if (aOverdue !== bOverdue) {
          return aOverdue ? -1 : 1;
        }
        return getRecordMs(b) - getRecordMs(a);
      });
  }, [debts, activeDirection, statusFilter, queryText, todayKey]);

  const activeTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let remaining = 0;
    for (const d of filteredDebts) {
      total += d.totalAmount;
      paid += d.paidAmount;
      remaining += getDebtRemainingAmount(d);
    }
    return {
      total: Math.round(total * 100) / 100,
      paid: Math.round(paid * 100) / 100,
      remaining: Math.round(remaining * 100) / 100,
    };
  }, [filteredDebts]);

  const openCreateModal = (dir: DebtDirection = activeDirection) => {
    setEditingDebt(null);
    setFormDirection(dir);
    setFormName('');
    setFormPhone('');
    setFormRef('');
    setFormTotal('');
    setFormPaid('0');
    setFormDueDate('');
    setFormNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (debt: DebtRecord) => {
    setEditingDebt(debt);
    setFormDirection(debt.direction);
    setFormName(debt.counterpartyName);
    setFormPhone(debt.phone || '');
    setFormRef(debt.referenceNo || '');
    setFormTotal(debt.totalAmount.toFixed(2));
    setFormPaid(debt.paidAmount.toFixed(2));
    setFormDueDate(debt.dueDate || '');
    setFormNotes(debt.notes || '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const counterpartyName = formName.trim().slice(0, DEBT_LIMITS.NAME_MAX);
    if (!counterpartyName) {
      setFormError(
        formDirection === 'receivable'
          ? 'Borclu müştərinin adını daxil edin.'
          : 'Şirkət və ya təchizatçının adını daxil edin.'
      );
      return;
    }

    const total = parseLocaleNumber(formTotal);
    if (Number.isNaN(total) || total <= 0 || total > 100_000_000) {
      setFormError('Ümumi borc məbləği 0-dan böyük olmalıdır.');
      return;
    }
    const roundedTotal = Math.round(total * 100) / 100;

    const rawPaid = formPaid.trim() === '' ? 0 : parseLocaleNumber(formPaid);
    if (Number.isNaN(rawPaid) || rawPaid < 0 || rawPaid > 100_000_000) {
      setFormError('Ödənilmiş məbləğ 0 və ya müsbət rəqəm olmalıdır.');
      return;
    }
    const roundedPaid = Math.round(rawPaid * 100) / 100;

    if (roundedPaid > roundedTotal) {
      setFormError('Ödənilmiş məbləğ ümumi borc məbləğindən çox ola bilməz.');
      return;
    }

    const phone = formPhone.trim().slice(0, DEBT_LIMITS.PHONE_MAX);
    const referenceNo = formRef.trim().slice(0, DEBT_LIMITS.REF_MAX);
    const dueDate = formDueDate.trim();
    const notes = formNotes.trim().slice(0, DEBT_LIMITS.NOTES_MAX);

    setFormSaving(true);
    try {
      if (editingDebt) {
        await onUpdateDebt(editingDebt.id, {
          counterpartyName,
          phone: phone || undefined,
          referenceNo: referenceNo || undefined,
          totalAmount: roundedTotal,
          paidAmount: roundedPaid,
          dueDate: dueDate || undefined,
          notes: notes || undefined,
        });
      } else {
        await onCreateDebt({
          direction: formDirection,
          counterpartyName,
          phone: phone || undefined,
          referenceNo: referenceNo || undefined,
          totalAmount: roundedTotal,
          paidAmount: roundedPaid,
          dueDate: dueDate || undefined,
          notes: notes || undefined,
        });
        onChangeDirection(formDirection);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Yadda saxlanılarkən xəta baş verdi.'
      );
    } finally {
      setFormSaving(false);
    }
  };

  const openTxModal = (debt: DebtRecord, type: 'payment' | 'charge') => {
    const remaining = getDebtRemainingAmount(debt);
    setTxTarget(debt);
    setTxType(type);
    setTxAmount(type === 'payment' ? remaining.toFixed(2) : '');
    setTxNote('');
    setTxError(null);
  };

  const handleTxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!txTarget) return;
    setTxError(null);

    const parsed = parseLocaleNumber(txAmount);
    if (Number.isNaN(parsed) || parsed <= 0 || parsed > 100_000_000) {
      setTxError('Məbləğ 0-dan böyük olmalıdır.');
      return;
    }
    const roundedAmount = Math.round(parsed * 100) / 100;
    const remaining = getDebtRemainingAmount(txTarget);

    if (txType === 'payment' && roundedAmount > remaining) {
      setTxError(
        `Ödəniş məbləği qalıq borcdan (${formatMoney(remaining)}) çox ola bilməz.`
      );
      return;
    }

    setTxSaving(true);
    try {
      await onRecordDebtTransaction(
        txTarget,
        txType,
        roundedAmount,
        txNote.trim().slice(0, DEBT_LIMITS.TX_NOTE_MAX) || undefined
      );
      setTxTarget(null);
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : 'Əməliyyat zamanı xəta baş verdi.'
      );
    } finally {
      setTxSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-10 bg-slate-100 dark:bg-slate-800/70 rounded animate-pulse" />
        <div className="h-10 bg-slate-100 dark:bg-slate-800/70 rounded animate-pulse" />
      </section>
    );
  }

  return (
    <section aria-label="Borclular və şirkətlərə borc idarəetməsi" className="space-y-4">
      {/* 4-Column Flat Executive KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl divide-y xl:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => onChangeDirection('receivable')}
          className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
            activeDirection === 'receivable'
              ? 'bg-blue-50/55 dark:bg-blue-950/30'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Borclular (Alacağım)</span>
            <ArrowDownLeft className="w-4 h-4 text-[#1976F3] dark:text-blue-400 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-[#1976F3] dark:text-blue-400 font-mono tabular-nums mt-1">
            {formatMoney(summary.receivableRemaining)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {summary.openReceivableCount} aktiv borclu · Ödənilib: {formatMoney(summary.receivablePaid)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeDirection('payable')}
          className={`p-4 sm:p-5 text-left transition-colors cursor-pointer ${
            activeDirection === 'payable'
              ? 'bg-amber-50/55 dark:bg-amber-950/30'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Şirkətlərə Borcum</span>
            <ArrowUpRight className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums mt-1">
            {formatMoney(summary.payableRemaining)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {summary.openPayableCount} şirkət · Ödənilib: {formatMoney(summary.payablePaid)}
          </div>
        </button>

        <div
          className={`p-4 sm:p-5 ${
            summary.netBalance < 0
              ? 'bg-red-50/40 dark:bg-red-950/25'
              : 'bg-emerald-50/45 dark:bg-emerald-950/25'
          }`}
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Xalis Borc Balansı
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.netBalance < 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {summary.netBalance >= 0 ? '+' : ''}
            {formatMoney(summary.netBalance)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Alacağım − Şirkətlərə borcum
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Gecikən ödənişlər
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.overdueCount > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {summary.overdueCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {summary.overdueCount > 0
              ? 'Son ödəniş tarixi keçib'
              : 'Gecikmiş borc yoxdur'}
          </div>
        </div>
      </div>

      {/* Direction Switcher & Toolbar */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Primary Section Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg self-start">
            <button
              type="button"
              onClick={() => onChangeDirection('receivable')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeDirection === 'receivable'
                  ? 'bg-white dark:bg-slate-800 text-[#1976F3] dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Borclular ({summary.openReceivableCount})</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeDirection('payable')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeDirection === 'payable'
                  ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Şirkətlərə Borcum ({summary.openPayableCount})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(activeDirection)}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white rounded-lg shadow-xs whitespace-nowrap cursor-pointer ${
              activeDirection === 'receivable'
                ? 'bg-[#1976F3] hover:bg-[#1565D8]'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>
              {activeDirection === 'receivable'
                ? 'Yeni borclu əlavə et'
                : 'Şirkət borcu əlavə et'}
            </span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={
                activeDirection === 'receivable'
                  ? 'Borclu adı, telefon və ya qaimə axtar...'
                  : 'Şirkət adı, telefon və ya qaimə axtar...'
              }
              className="w-full pl-10 pr-9 py-2 bg-slate-50 dark:bg-slate-900 focus:bg-white dark:focus:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {queryText ? (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Axtarışı təmizlə"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'open', label: 'Aktiv borclar' },
                { id: 'all', label: 'Hamısı' },
                { id: 'paid', label: 'Ödənilənlər' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Debt Records List */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeDirection === 'receivable'
                ? 'Borcluların Siyahısı (Müştəri Borcları)'
                : 'Şirkətlərə Olan Borclarımın Siyahısı'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span className="font-mono tabular-nums">{filteredDebts.length} qeyd</span>
              <span aria-hidden="true">·</span>
              <span>
                Ümumi:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {formatMoney(activeTotals.total)}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Ödənilən:{' '}
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatMoney(activeTotals.paid)}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Qalıq:{' '}
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    activeDirection === 'receivable'
                      ? 'text-[#1976F3] dark:text-blue-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {formatMoney(activeTotals.remaining)}
                </span>
              </span>
            </p>
          </div>
        </div>

        {filteredDebts.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Wallet className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {activeDirection === 'receivable'
                  ? 'Bu bölmədə borclu qeydi tapılmadı'
                  : 'Şirkətlərə borc qeydi tapılmadı'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {queryText || statusFilter !== 'open'
                  ? 'Axtarış sözünü və ya status filtrini dəyişin.'
                  : activeDirection === 'receivable'
                  ? 'Nisyə mal götürən müştəriləri izləmək üçün "Yeni borclu əlavə et" düyməsinə klikləyin.'
                  : 'Təchizatçı şirkətlərə olan ödəniş öhdəliklərini izləmək üçün "Şirkət borcu əlavə et" düyməsinə klikləyin.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal(activeDirection)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {activeDirection === 'receivable'
                  ? 'Yeni borclu əlavə et'
                  : 'Şirkət borcu əlavə et'}
              </span>
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">
                      {activeDirection === 'receivable' ? 'Borclu / Əlaqə' : 'Şirkət / Qaimə'}
                    </th>
                    <th className="py-3 px-4">Son tarix</th>
                    <th className="py-3 px-4 text-right">Ümumi borc</th>
                    <th className="py-3 px-4 text-right">Ödənilən</th>
                    <th className="py-3 px-4 text-right">Qalıq borc</th>
                    <th className="py-3 px-4 text-right">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filteredDebts.map((debt) => {
                    const remaining = getDebtRemainingAmount(debt);
                    const overdue = isDebtOverdue(debt, todayKey);
                    const isPaid = remaining <= 0;
                    const progressPct =
                      debt.totalAmount > 0
                        ? Math.min(100, Math.round((debt.paidAmount / debt.totalAmount) * 100))
                        : 0;
                    return (
                      <tr
                        key={debt.id}
                        className="hover:bg-blue-50/35 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[300px]">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {debt.counterpartyName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            {debt.phone ? (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Phone className="w-3 h-3" />
                                {debt.phone}
                              </span>
                            ) : null}
                            {debt.referenceNo ? (
                              <span className="font-mono tabular-nums">
                                № {debt.referenceNo}
                              </span>
                            ) : null}
                            {!debt.phone && !debt.referenceNo && debt.notes ? (
                              <span className="truncate max-w-[240px]">{debt.notes}</span>
                            ) : null}
                          </div>
                          {debt.notes && (debt.phone || debt.referenceNo) ? (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                              {debt.notes}
                            </div>
                          ) : null}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {debt.dueDate ? (
                            <div>
                              <div
                                className={`text-xs font-mono tabular-nums font-medium ${
                                  overdue
                                    ? 'text-red-700 dark:text-red-400'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {formatDueDate(debt.dueDate)}
                              </div>
                              {overdue ? (
                                <div className="text-[11px] font-semibold text-red-700 dark:text-red-400 mt-0.5">
                                  Gecikir
                                </div>
                              ) : isPaid ? (
                                <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                                  Bağlanıb
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              {isPaid ? 'Bağlanıb' : '—'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatMoney(debt.totalAmount)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                          {formatMoney(debt.paidAmount)}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div
                            className={`font-mono tabular-nums text-sm font-bold ${
                              isPaid
                                ? 'text-slate-400 dark:text-slate-500'
                                : activeDirection === 'receivable'
                                ? 'text-[#1976F3] dark:text-blue-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isPaid ? 'Ödənilib' : formatMoney(remaining)}
                          </div>
                          <div className="w-24 ml-auto h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1.5">
                            <div
                              className={`h-full transition-all ${
                                isPaid ? 'bg-emerald-500' : 'bg-blue-600'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!isPaid ? (
                              <button
                                type="button"
                                onClick={() => openTxModal(debt, 'payment')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg cursor-pointer"
                                title="Ödəniş qeyd et"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Ödəniş</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openTxModal(debt, 'charge')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800 rounded-lg cursor-pointer"
                              title="Borcu artır (yeni nisyə / qaimə)"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Artır</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(debt)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg cursor-pointer"
                              title="Ödəniş tarixçəsi"
                              aria-label="Ödəniş tarixçəsi"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(debt)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                              title="Redaktə et"
                              aria-label="Redaktə et"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteDebt(debt)}
                              className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                              title="Sil"
                              aria-label="Borc qeydini sil"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 text-xs sm:text-sm font-bold">
                    <td className="py-3 px-4 text-slate-800 dark:text-slate-200" colSpan={2}>
                      Siyahı üzrə cəmi ({filteredDebts.length} qeyd)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {formatMoney(activeTotals.total)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatMoney(activeTotals.paid)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                        activeDirection === 'receivable'
                          ? 'text-[#1976F3] dark:text-blue-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatMoney(activeTotals.remaining)}
                    </td>
                    <td className="py-3 px-4" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDebts.map((debt) => {
                const remaining = getDebtRemainingAmount(debt);
                const overdue = isDebtOverdue(debt, todayKey);
                const isPaid = remaining <= 0;
                return (
                  <div key={debt.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {debt.counterpartyName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                          {debt.phone ? (
                            <span className="font-mono tabular-nums">{debt.phone}</span>
                          ) : null}
                          {debt.referenceNo ? (
                            <span className="font-mono tabular-nums">№ {debt.referenceNo}</span>
                          ) : null}
                          {debt.dueDate ? (
                            <span
                              className={`font-mono tabular-nums ${
                                overdue ? 'text-red-700 dark:text-red-400 font-semibold' : ''
                              }`}
                            >
                              Son: {formatDueDate(debt.dueDate)}
                              {overdue ? ' (Gecikir)' : ''}
                            </span>
                          ) : null}
                        </div>
                        {debt.notes ? (
                          <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                            {debt.notes}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 border border-slate-200/80 dark:border-slate-800 rounded-lg divide-x divide-slate-200/80 dark:divide-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-xs">
                      <div className="px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Ümumi
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {formatMoney(debt.totalAmount)}
                        </div>
                      </div>
                      <div className="px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Ödənilən
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatMoney(debt.paidAmount)}
                        </div>
                      </div>
                      <div className="px-2.5 py-1.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Qalıq
                        </div>
                        <div
                          className={`font-mono tabular-nums font-semibold ${
                            isPaid
                              ? 'text-slate-400'
                              : activeDirection === 'receivable'
                              ? 'text-[#1976F3] dark:text-blue-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isPaid ? 'Ödənilib' : formatMoney(remaining)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {!isPaid ? (
                          <button
                            type="button"
                            onClick={() => openTxModal(debt, 'payment')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ödəniş</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openTxModal(debt, 'charge')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Artır</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setHistoryTarget(debt)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 rounded cursor-pointer"
                          aria-label="Tarixçə"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(debt)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded cursor-pointer"
                          aria-label="Redaktə"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteDebt(debt)}
                          className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded cursor-pointer"
                          aria-label="Sil"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Debt Modal */}
      {formOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="debt-form-modal-title"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
              <h3
                id="debt-form-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {editingDebt
                  ? 'Borc qeydini redaktə et'
                  : formDirection === 'receivable'
                  ? 'Yeni borclu əlavə et'
                  : 'Şirkət borcu əlavə et'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
              {formError ? (
                <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              ) : null}

              {!editingDebt ? (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setFormDirection('receivable')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      formDirection === 'receivable'
                        ? 'bg-white dark:bg-slate-800 text-[#1976F3] dark:text-blue-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Borclu (Müştəri)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormDirection('payable')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      formDirection === 'payable'
                        ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Şirkətə Borcum
                  </button>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {formDirection === 'receivable'
                    ? 'Borclu şəxsin / Müştərinin adı *'
                    : 'Şirkət / Təchizatçı adı *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={DEBT_LIMITS.NAME_MAX}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={
                    formDirection === 'receivable'
                      ? 'Məs: Rəşad Məmmədov'
                      : 'Məs: Ofis Aləmi MMC'
                  }
                  className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Telefon
                  </label>
                  <input
                    type="text"
                    maxLength={DEBT_LIMITS.PHONE_MAX}
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="050 000 00 00"
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Qaimə / Çek №
                  </label>
                  <input
                    type="text"
                    maxLength={DEBT_LIMITS.REF_MAX}
                    value={formRef}
                    onChange={(e) => setFormRef(e.target.value)}
                    placeholder="Məs: Q-2026-14"
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Ümumi borc (₼) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={formTotal}
                    onChange={(e) => setFormTotal(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    {editingDebt ? 'Ödənilən (₼)' : 'İlkin ödəniş (₼)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formPaid}
                    onChange={(e) => setFormPaid(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Son tarix
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  Qeyd
                </label>
                <textarea
                  rows={2}
                  maxLength={DEBT_LIMITS.NOTES_MAX}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Alınan mallar, razılaşma və ya əlavə qeyd..."
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {formSaving ? 'Yadda saxlanılır...' : editingDebt ? 'Yadda saxla' : 'Əlavə et'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Record Payment / Increase Debt Modal */}
      {txTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="debt-tx-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between">
              <div className="min-w-0">
                <h3
                  id="debt-tx-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white truncate"
                >
                  {txType === 'payment' ? 'Ödəniş qeyd et' : 'Borc məbləğini artır'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {txTarget.counterpartyName} · Qalıq:{' '}
                  <span className="font-mono tabular-nums font-semibold">
                    {formatMoney(getDebtRemainingAmount(txTarget))}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxTarget(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTxSubmit} className="p-5 space-y-4">
              {txError ? (
                <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{txError}</span>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {txType === 'payment' ? 'Ödənilən məbləğ (₼) *' : 'Əlavə olunan borc (₼) *'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {txType === 'payment' ? (
                  <div className="flex items-center gap-1.5 mt-2">
                    {[
                      { label: '25%', factor: 0.25 },
                      { label: '50%', factor: 0.5 },
                      { label: 'Tam ödə', factor: 1 },
                    ].map((preset) => {
                      const rem = getDebtRemainingAmount(txTarget);
                      const val = Math.round(rem * preset.factor * 100) / 100;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setTxAmount(val.toFixed(2))}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  Qeyd
                </label>
                <input
                  type="text"
                  maxLength={DEBT_LIMITS.TX_NOTE_MAX}
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  placeholder={
                    txType === 'payment'
                      ? 'Məs: Nağd ödəniş / Kart köçürməsi'
                      : 'Məs: Yeni qaimə üzrə mal götürüldü'
                  }
                  className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTxTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={txSaving}
                  className={`px-5 py-2 text-xs font-semibold text-white disabled:opacity-60 rounded-lg cursor-pointer ${
                    txType === 'payment'
                      ? 'bg-emerald-700 hover:bg-emerald-600'
                      : 'bg-[#1976F3] hover:bg-[#1565D8]'
                  }`}
                >
                  {txSaving
                    ? 'Qeyd edilir...'
                    : txType === 'payment'
                    ? 'Ödənişi təsdiqlə'
                    : 'Borcu artır'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Payment & Charge History Modal */}
      {historyTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="debt-history-modal-title"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3
                  id="debt-history-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-white truncate"
                >
                  Əməliyyat Tarixçəsi — {historyTarget.counterpartyName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  Ümumi: {formatMoney(historyTarget.totalAmount)} · Ödənilib:{' '}
                  {formatMoney(historyTarget.paidAmount)} · Qalıq:{' '}
                  {formatMoney(getDebtRemainingAmount(historyTarget))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {historyLoading ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tarixçə yüklənir...
                </div>
              ) : historyItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <Clock className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                  <p>Hələ əlavə ödəniş və ya borc artımı qeydi yoxdur.</p>
                </div>
              ) : (
                historyItems.map((tx) => {
                  const isPayment = tx.type === 'payment';
                  return (
                    <div
                      key={tx.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {tx.type === 'initial'
                            ? 'İlkin borc qeydi'
                            : tx.type === 'charge'
                            ? 'Borc artırıldı'
                            : 'Ödəniş qəbul edildi / edildi'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar className="w-3 h-3" />
                            {formatTimestamp(tx.createdAt)}
                          </span>
                          {tx.note ? <span>· {tx.note}</span> : null}
                        </div>
                      </div>
                      <div
                        className={`font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                          isPayment
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isPayment ? '−' : '+'}
                        {formatMoney(tx.amount)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
