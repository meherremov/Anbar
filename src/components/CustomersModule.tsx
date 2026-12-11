import {
  Building2,
  Download,
  History,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getDebtRemainingAmount,
  type DebtRecord,
  type PublicOrder,
} from '../types/inventory';

interface CustomersModuleProps {
  publicOrders: PublicOrder[];
  debts: DebtRecord[];
  onNavigateOrders?: () => void;
}

interface CustomerProfile {
  key: string;
  displayName: string;
  customerType: 'retail' | 'corporate';
  companyName?: string;
  companyTaxId?: string;
  phone: string;
  address?: string;
  ordersCount: number;
  completedCount: number;
  totalSpent: number;
  lastOrderMs: number;
  lastOrderNumber: string;
  openDebtAmount: number;
  orders: PublicOrder[];
}

type SegmentFilter = 'all' | 'corporate' | 'retail' | 'repeat';
type CustomerSort = 'spent_desc' | 'recent_desc' | 'orders_desc';

function formatMoney(val: number): string {
  return `${val.toLocaleString('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₼`;
}

function normalizePhoneDigits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    return `994${digits.slice(1)}`;
  }
  return digits;
}

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatDate(ms: number): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export function CustomersModule({
  publicOrders,
  debts,
  onNavigateOrders,
}: CustomersModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [sortBy, setSortBy] = useState<CustomerSort>('spent_desc');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfile | null>(null);

  const profiles = useMemo<CustomerProfile[]>(() => {
    const map = new Map<string, CustomerProfile>();

    const openDebtsByPhone = new Map<string, number>();
    const openDebtsByName = new Map<string, number>();
    for (const d of debts) {
      if (d.direction !== 'receivable') continue;
      const rem = getDebtRemainingAmount(d);
      if (rem <= 0) continue;
      const pDigits = normalizePhoneDigits(d.phone);
      if (pDigits) {
        openDebtsByPhone.set(pDigits, (openDebtsByPhone.get(pDigits) || 0) + rem);
      }
      const nKey = normalizeKey(d.counterpartyName);
      if (nKey) {
        openDebtsByName.set(nKey, (openDebtsByName.get(nKey) || 0) + rem);
      }
    }

    for (const order of publicOrders) {
      const phoneDigits = normalizePhoneDigits(order.customerPhone);
      const taxKey = order.companyTaxId ? normalizeKey(order.companyTaxId) : '';
      const nameKey = normalizeKey(order.companyName || order.customerName || 'Müştəri');

      const profileKey = taxKey
        ? `voen:${taxKey}`
        : phoneDigits
        ? `tel:${phoneDigits}`
        : `name:${nameKey}`;

      const orderMs = order.createdAt?.toMillis?.() ?? 0;
      const isActiveOrder = order.status !== 'cancelled';
      const existing = map.get(profileKey);

      if (!existing) {
        const matchedDebt =
          (phoneDigits ? openDebtsByPhone.get(phoneDigits) : undefined) ??
          openDebtsByName.get(nameKey) ??
          0;
        map.set(profileKey, {
          key: profileKey,
          displayName: order.companyName || order.customerName,
          customerType:
            order.customerType === 'corporate' || Boolean(order.companyTaxId)
              ? 'corporate'
              : 'retail',
          companyName: order.companyName,
          companyTaxId: order.companyTaxId,
          phone: order.customerPhone,
          address: order.deliveryAddress,
          ordersCount: 1,
          completedCount: order.status === 'completed' ? 1 : 0,
          totalSpent: isActiveOrder ? order.totalAmount : 0,
          lastOrderMs: orderMs,
          lastOrderNumber: order.orderNumber,
          openDebtAmount: matchedDebt,
          orders: [order],
        });
      } else {
        existing.ordersCount += 1;
        if (order.status === 'completed') existing.completedCount += 1;
        if (isActiveOrder) existing.totalSpent += order.totalAmount;
        if (orderMs >= existing.lastOrderMs) {
          existing.lastOrderMs = orderMs;
          existing.lastOrderNumber = order.orderNumber;
          if (order.deliveryAddress) existing.address = order.deliveryAddress;
        }
        if (order.customerType === 'corporate') {
          existing.customerType = 'corporate';
          if (order.companyName) existing.companyName = order.companyName;
          if (order.companyTaxId) existing.companyTaxId = order.companyTaxId;
        }
        existing.orders.push(order);
      }
    }

    return Array.from(map.values());
  }, [publicOrders, debts]);

  const filtered = useMemo(() => {
    const q = normalizeKey(searchQuery);
    const list = profiles.filter((p) => {
      if (segment === 'corporate' && p.customerType !== 'corporate') return false;
      if (segment === 'retail' && p.customerType !== 'retail') return false;
      if (segment === 'repeat' && p.ordersCount < 2) return false;
      if (!q) return true;
      return (
        normalizeKey(p.displayName).includes(q) ||
        normalizeKey(p.phone).includes(q) ||
        normalizeKey(p.companyTaxId || '').includes(q) ||
        normalizeKey(p.companyName || '').includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'recent_desc') return b.lastOrderMs - a.lastOrderMs;
      if (sortBy === 'orders_desc') return b.ordersCount - a.ordersCount;
      return b.totalSpent - a.totalSpent;
    });
    return list;
  }, [profiles, segment, searchQuery, sortBy]);

  const stats = useMemo(() => {
    const corporateCount = profiles.filter((p) => p.customerType === 'corporate').length;
    const repeatCount = profiles.filter((p) => p.ordersCount >= 2).length;
    const totalRevenue = profiles.reduce((acc, p) => acc + p.totalSpent, 0);
    return {
      totalCount: profiles.length,
      corporateCount,
      repeatCount,
      totalRevenue,
    };
  }, [profiles]);

  const handleExportCsv = () => {
    const headers = [
      'Ad / Şirkət',
      'Seqment',
      'VÖEN',
      'Telefon',
      'Ünvan',
      'Sifariş Sayı',
      'Cəmi Məbləğ (AZN)',
      'Açıq Borc (AZN)',
      'Son Sifariş Tarixi',
    ];
    const rows = filtered.map((c) => [
      csvCell(c.displayName),
      csvCell(c.customerType === 'corporate' ? 'Korporativ (B2B)' : 'Pərakəndə (B2C)'),
      csvCell(c.companyTaxId || ''),
      csvCell(c.phone),
      csvCell(c.address || ''),
      c.ordersCount,
      c.totalSpent.toFixed(2),
      c.openDebtAmount.toFixed(2),
      csvCell(formatDate(c.lastOrderMs)),
    ]);
    const csvContent =
      '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mektebli-musteriler-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Cəmi Müştəri</span>
            <Users className="w-4 h-4 text-[#1976F3]" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.totalCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Onlayn sifariş bazasından
          </div>
        </div>

        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Korporativ (VÖEN)</span>
            <Building2 className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.corporateCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            B2B şirkət və məktəblər
          </div>
        </div>

        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Daimi Müştərilər</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.repeatCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            2 və daha çox sifariş
          </div>
        </div>

        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Müştəri Dövriyyəsi</span>
            <ShoppingBag className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatMoney(stats.totalRevenue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Ləğv edilməmiş sifarişlər
          </div>
        </div>
      </div>

      {/* Filters & Export Bar */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: 'Hamısı' },
                { id: 'corporate', label: 'Korporativ (VÖEN)' },
                { id: 'retail', label: 'Pərakəndə' },
                { id: 'repeat', label: 'Təkrar (2+)' },
              ] as Array<{ id: SegmentFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSegment(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                  segment === tab.id
                    ? 'bg-white dark:bg-slate-800 text-[#1976F3] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as CustomerSort)}
            aria-label="Müştəri sıralaması"
            className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <option value="spent_desc">Ən yüksək məbləğ</option>
            <option value="recent_desc">Ən son sifariş</option>
            <option value="orders_desc">Sifariş sayı</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ad, şirkət, VÖEN, telefon..."
              className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
            />
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV İxrac</span>
          </button>
        </div>
      </div>

      {/* Customer List */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {profiles.length === 0
              ? 'Hələ müştəri qeydi formalaşmayıb'
              : 'Axtarış üzrə müştəri tapılmadı'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Onlayn vitrindən pərakəndə və ya korporativ sifarişlər daxil olduqca müştəri bazası
            avtomatik olaraq burada toplanacaq.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F3F6FA] dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Müştəri / Şirkət</th>
                  <th className="py-3 px-3">Seqment / VÖEN</th>
                  <th className="py-3 px-3">Əlaqə</th>
                  <th className="py-3 px-3 text-center">Sifariş</th>
                  <th className="py-3 px-3 text-right">Cəmi Məbləğ</th>
                  <th className="py-3 px-3">Son Aktivlik</th>
                  <th className="py-3 px-4 text-right">Əməliyyat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filtered.map((customer) => {
                  const waDigits = normalizePhoneDigits(customer.phone);
                  return (
                    <tr
                      key={customer.key}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {customer.displayName}
                        </div>
                        {customer.address ? (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                            {customer.address}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold text-[11px] ${
                            customer.customerType === 'corporate'
                              ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800'
                              : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                          }`}
                        >
                          {customer.customerType === 'corporate' ? 'Korporativ' : 'Pərakəndə'}
                        </span>
                        {customer.companyTaxId ? (
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            VÖEN: {customer.companyTaxId}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <a
                            href={`tel:${customer.phone}`}
                            className="inline-flex items-center gap-1 font-mono text-slate-700 dark:text-slate-200 hover:text-[#1976F3]"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{customer.phone}</span>
                          </a>
                          {waDigits ? (
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="WhatsApp mesajı yaz"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WA</span>
                            </a>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {customer.ordersCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatMoney(customer.totalSpent)}
                        </div>
                        {customer.openDebtAmount > 0 ? (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                            Borc: {formatMoney(customer.openDebtAmount)}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        <div>{formatDate(customer.lastOrderMs)}</div>
                        <div className="font-mono text-[11px]">{customer.lastOrderNumber}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomer(customer)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1976F3] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Tarixçə</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customer Order History Modal */}
      {selectedCustomer ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCustomer(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  {selectedCustomer.displayName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedCustomer.phone}
                  {selectedCustomer.companyTaxId
                    ? ` · VÖEN: ${selectedCustomer.companyTaxId}`
                    : ''}
                  {` · ${selectedCustomer.ordersCount} sifariş`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 space-y-3">
              {selectedCustomer.orders.map((ord) => (
                <div key={ord.id} className="pt-3 first:pt-0 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {ord.orderNumber}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatDate(ord.createdAt?.toMillis?.() ?? 0)}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(ord.totalAmount)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    {ord.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span className="truncate">
                          {item.productName} × {item.quantity} {item.unit}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatMoney(item.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/60">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Cəmi dövriyyə:{' '}
                <span className="font-mono text-slate-900 dark:text-white">
                  {formatMoney(selectedCustomer.totalSpent)}
                </span>
              </div>
              {onNavigateOrders ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(null);
                    onNavigateOrders();
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] rounded-lg cursor-pointer"
                >
                  Sifarişlərə keç
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
