import {
  AlertTriangle,
  ArrowUpRight,
  Barcode,
  Building2,
  Clock,
  Layers,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  getNetSaleAmount,
  getNetSaleQuantity,
  type ActiveView,
  type Product,
  type PublicOrder,
  type SaleRecord,
} from '../types/inventory';

interface AdminAnalyticsViewProps {
  products: Product[];
  sales: SaleRecord[];
  publicOrders: PublicOrder[];
  onNavigate: (view: ActiveView) => void;
  onAddProduct: () => void;
  onEditProduct?: (product: Product) => void;
  onSyncStorefront?: () => Promise<void>;
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₼`;
}

function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getSaleTimestampMs(sale: SaleRecord): number {
  if (sale.soldAt && typeof sale.soldAt.toMillis === 'function') {
    return sale.soldAt.toMillis();
  }
  const match = /_(\d{13})_/.exec(sale.id);
  if (match) {
    const parsed = Number(match[1]);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function getOrderTimestampMs(order: PublicOrder): number {
  if (order.createdAt && typeof order.createdAt.toMillis === 'function') {
    return order.createdAt.toMillis();
  }
  return Date.now();
}

export function AdminAnalyticsView({
  products,
  sales,
  publicOrders,
  onNavigate,
  onAddProduct,
  onEditProduct,
  onSyncStorefront,
}: AdminAnalyticsViewProps) {
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState<boolean>(false);

  const analytics = useMemo(() => {
    const now = new Date();
    const todayKey = toLocalDateKey(now.getTime());
    const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

    const activeOrders = publicOrders.filter((o) => o.status !== 'cancelled');
    const pendingOrdersCount = publicOrders.filter((o) => o.status === 'new').length;
    const criticalStockProducts = products.filter((p) => p.quantity < 5);

    // Group POS sales by receiptNumber (or sale.id) to count POS baskets cleanly
    const posReceiptsToday = new Set<string>();
    let todayPosTurnover = 0;
    let monthPosTurnover = 0;
    const monthPosReceipts = new Set<string>();

    for (const s of sales) {
      const ms = getSaleTimestampMs(s);
      const dk = toLocalDateKey(ms);
      const net = getNetSaleAmount(s);
      if (net <= 0) continue;
      const receiptKey = s.receiptNumber || s.id;
      if (dk === todayKey) {
        todayPosTurnover += net;
        posReceiptsToday.add(receiptKey);
      }
      if (dk.startsWith(monthPrefix)) {
        monthPosTurnover += net;
        monthPosReceipts.add(receiptKey);
      }
    }

    let todayOnlineTurnover = 0;
    let todayOnlineCount = 0;
    let monthOnlineTurnover = 0;
    let monthOnlineCount = 0;

    let b2cRevenue = 0;
    let b2cOrderCount = 0;
    let b2bRevenue = 0;
    let b2bOrderCount = 0;

    // Aggregate top products & categories from both POS + Online Orders
    const productStats = new Map<
      string,
      { name: string; category: string; qty: number; revenue: number }
    >();
    const categoryStats = new Map<string, { qty: number; revenue: number }>();

    const prodCategoryLookup = new Map<string, string>();
    for (const p of products) {
      prodCategoryLookup.set(p.id, p.category);
    }

    for (const s of sales) {
      const qty = getNetSaleQuantity(s);
      const rev = getNetSaleAmount(s);
      if (qty <= 0 && rev <= 0) continue;

      // POS sales count as B2C retail by default
      b2cRevenue += rev;
      const prevProd = productStats.get(s.productId) || {
        name: s.productName,
        category: s.category || 'Digər',
        qty: 0,
        revenue: 0,
      };
      productStats.set(s.productId, {
        ...prevProd,
        qty: prevProd.qty + qty,
        revenue: prevProd.revenue + rev,
      });

      const catKey = s.category || 'Digər';
      const prevCat = categoryStats.get(catKey) || { qty: 0, revenue: 0 };
      categoryStats.set(catKey, {
        qty: prevCat.qty + qty,
        revenue: prevCat.revenue + rev,
      });
    }
    const allPosReceiptIds = new Set(
      sales.filter((s) => getNetSaleAmount(s) > 0).map((s) => s.receiptNumber || s.id)
    );
    b2cOrderCount += allPosReceiptIds.size;

    for (const o of activeOrders) {
      const ms = getOrderTimestampMs(o);
      const dk = toLocalDateKey(ms);
      if (dk === todayKey) {
        todayOnlineTurnover += o.totalAmount;
        todayOnlineCount += 1;
      }
      if (dk.startsWith(monthPrefix)) {
        monthOnlineTurnover += o.totalAmount;
        monthOnlineCount += 1;
      }

      if (o.customerType === 'corporate') {
        b2bRevenue += o.totalAmount;
        b2bOrderCount += 1;
      } else {
        b2cRevenue += o.totalAmount;
        b2cOrderCount += 1;
      }

      for (const item of o.items) {
        const cat = prodCategoryLookup.get(item.productId) || 'Onlayn Sifariş';
        const prevProd = productStats.get(item.productId) || {
          name: item.productName,
          category: cat,
          qty: 0,
          revenue: 0,
        };
        productStats.set(item.productId, {
          ...prevProd,
          qty: prevProd.qty + item.quantity,
          revenue: prevProd.revenue + item.lineTotal,
        });

        const prevCat = categoryStats.get(cat) || { qty: 0, revenue: 0 };
        categoryStats.set(cat, {
          qty: prevCat.qty + item.quantity,
          revenue: prevCat.revenue + item.lineTotal,
        });
      }
    }

    const todayTotalTurnover = todayPosTurnover + todayOnlineTurnover;
    const todayTotalOrders = posReceiptsToday.size + todayOnlineCount;
    const monthTotalRevenue = monthPosTurnover + monthOnlineTurnover;
    const monthTotalOrders = monthPosReceipts.size + monthOnlineCount;
    const avgBasket =
      monthTotalOrders > 0 ? monthTotalRevenue / monthTotalOrders : 0;

    // Build daily series for 7 or 30 days
    const dailyMap = new Map<
      string,
      { key: string; label: string; pos: number; online: number; total: number; count: number }
    >();
    const dayKeys: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = toLocalDateKey(d.getTime());
      const label = `${String(d.getDate()).padStart(2, '0')}.${String(
        d.getMonth() + 1
      ).padStart(2, '0')}`;
      dayKeys.push(key);
      dailyMap.set(key, { key, label, pos: 0, online: 0, total: 0, count: 0 });
    }

    for (const s of sales) {
      const dk = toLocalDateKey(getSaleTimestampMs(s));
      const entry = dailyMap.get(dk);
      if (entry) {
        const net = getNetSaleAmount(s);
        entry.pos += net;
        entry.total += net;
        entry.count += 1;
      }
    }

    for (const o of activeOrders) {
      const dk = toLocalDateKey(getOrderTimestampMs(o));
      const entry = dailyMap.get(dk);
      if (entry) {
        entry.online += o.totalAmount;
        entry.total += o.totalAmount;
        entry.count += 1;
      }
    }

    const dailySeries = dayKeys.map((k) => dailyMap.get(k)!);
    const maxDailyTotal = Math.max(
      1,
      ...dailySeries.map((d) => d.total)
    );

    const topProducts = Array.from(productStats.entries())
      .map(([id, stats]) => ({ id, ...stats }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const topCategories = Array.from(categoryStats.entries())
      .map(([category, stats]) => ({ category, ...stats }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const totalChannelRev = b2cRevenue + b2bRevenue;
    const b2cSharePct =
      totalChannelRev > 0 ? Math.round((b2cRevenue / totalChannelRev) * 100) : 0;
    const b2bSharePct = totalChannelRev > 0 ? 100 - b2cSharePct : 0;

    const inventoryRetailValue = products.reduce(
      (sum, p) => sum + Math.max(0, p.quantity) * Math.max(0, p.salePrice),
      0
    );
    const inventoryCostValue = products.reduce(
      (sum, p) =>
        sum +
        Math.max(0, p.quantity) *
          Math.max(0, typeof p.purchasePrice === 'number' ? p.purchasePrice : 0),
      0
    );
    const inventoryTotalUnits = products.reduce(
      (sum, p) => sum + Math.max(0, p.quantity),
      0
    );

    const recentOrders = publicOrders.slice(0, 5);

    return {
      todayTotalTurnover,
      todayTotalOrders,
      monthTotalRevenue,
      monthTotalOrders,
      avgBasket,
      pendingOrdersCount,
      criticalStockProducts,
      dailySeries,
      maxDailyTotal,
      topProducts,
      topCategories,
      b2cRevenue,
      b2cOrderCount,
      b2bRevenue,
      b2bOrderCount,
      b2cSharePct,
      b2bSharePct,
      inventoryRetailValue,
      inventoryCostValue,
      inventoryTotalUnits,
      recentOrders,
    };
  }, [products, sales, publicOrders, rangeDays]);

  const activeHoveredDay =
    analytics.dailySeries.find((d) => d.key === hoveredDayKey) ||
    analytics.dailySeries[analytics.dailySeries.length - 1];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            İdarəetmə Paneli və Satış Analitikası
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mağaza kassası (POS) və onlayn vitrin sifarişlərinin canlı maliyyə və stok icmalı
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-blue-600" />
            <span>Sifarişlərə bax</span>
          </button>
          <button
            type="button"
            onClick={onAddProduct}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>+ Yeni məhsul</span>
          </button>
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={onAddProduct}
          className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 inline-flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
            Yeni Məhsul
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 inline-flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
            Kataloq ({products.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
            Sifarişlər
            {analytics.pendingOrdersCount > 0 ? (
              <span className="block text-[11px] text-amber-600 dark:text-amber-400 font-mono">
                {analytics.pendingOrdersCount} yeni
              </span>
            ) : null}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('pos')}
          className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 inline-flex items-center justify-center shrink-0">
            <Barcode className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
            Barkod Kassa
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 inline-flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
            Müştərilər
          </span>
        </button>

        {onSyncStorefront ? (
          <button
            type="button"
            disabled={syncBusy}
            onClick={async () => {
              setSyncBusy(true);
              try {
                await onSyncStorefront();
              } finally {
                setSyncBusy(false);
              }
            }}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-left transition-colors disabled:opacity-60 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
              <RefreshCw className={`w-4 h-4 ${syncBusy ? 'animate-spin' : ''}`} />
            </span>
            <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 leading-tight">
              {syncBusy ? 'Sinxronlaşır...' : 'Saytı Yenilə'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition-colors cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 inline-flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
              Kampaniyalar
            </span>
          </button>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Bugünkü satış dövriyyəsi</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatMoney(analytics.todayTotalTurnover)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Bugünkü sifariş / çek sayı: {analytics.todayTotalOrders}
          </div>
        </div>

        <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Aylıq ümumi gəlir</span>
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatMoney(analytics.monthTotalRevenue)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Orta səbət: {formatMoney(analytics.avgBasket)} ({analytics.monthTotalOrders} əməliyyat)
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-700 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Gözləyən sifarişlər</span>
            <Clock
              className={`w-4 h-4 ${
                analytics.pendingOrdersCount > 0 ? 'text-amber-600' : 'text-slate-400'
              }`}
            />
          </div>
          <div
            className={`mt-2.5 text-2xl font-bold font-mono tabular-nums ${
              analytics.pendingOrdersCount > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {analytics.pendingOrdersCount}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400">
            <span>Təsdiq gözləyən yeni sifarişlər</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('low_stock')}
          className="text-left bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 hover:border-red-400 dark:hover:border-red-800 rounded-xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Kritik stok xəbərdarlığı (&lt; 5)</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                analytics.criticalStockProducts.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-400'
              }`}
            />
          </div>
          <div
            className={`mt-2.5 text-2xl font-bold font-mono tabular-nums ${
              analytics.criticalStockProducts.length > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {analytics.criticalStockProducts.length}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Anbarda 5 ədəddən az qalan çeşid</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
        </button>
      </div>

      {/* Charts Row: Sales Dynamics + B2C vs B2B */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 7 / 30 Day Sales Dynamics Chart */}
        <section className="lg:col-span-2 bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Son {rangeDays} günlük satış dinamikası (POS + Onlayn)
              </h3>
              {activeHoveredDay ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {activeHoveredDay.label}: {formatMoney(activeHoveredDay.total)} (POS:{' '}
                  {formatMoney(activeHoveredDay.pos)} · Onlayn:{' '}
                  {formatMoney(activeHoveredDay.online)})
                </p>
              ) : null}
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900 self-start">
              <button
                type="button"
                onClick={() => setRangeDays(7)}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  rangeDays === 7
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                7 gün
              </button>
              <button
                type="button"
                onClick={() => setRangeDays(30)}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  rangeDays === 30
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                30 gün
              </button>
            </div>
          </div>

          <div className="pt-5">
            <div className="h-56 flex items-end gap-1 sm:gap-1.5">
              {analytics.dailySeries.map((day) => {
                const heightPct = Math.max(
                  day.total > 0 ? 6 : 2,
                  Math.round((day.total / analytics.maxDailyTotal) * 100)
                );
                const onlinePct =
                  day.total > 0 ? Math.round((day.online / day.total) * 100) : 0;
                const isActive = hoveredDayKey === day.key;
                return (
                  <div
                    key={day.key}
                    onMouseEnter={() => setHoveredDayKey(day.key)}
                    onMouseLeave={() => setHoveredDayKey(null)}
                    className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                    title={`${day.label}: ${formatMoney(day.total)}`}
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm overflow-hidden flex flex-col justify-end transition-all ${
                        day.total === 0
                          ? 'bg-slate-100 dark:bg-slate-800/60'
                          : isActive
                          ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900'
                          : ''
                      }`}
                    >
                      {day.total > 0 ? (
                        <>
                          {onlinePct > 0 ? (
                            <div
                              style={{ height: `${onlinePct}%` }}
                              className="w-full bg-amber-500"
                            />
                          ) : null}
                          <div className="flex-1 w-full bg-blue-600" />
                        </>
                      ) : null}
                    </div>
                    {(rangeDays === 7 ||
                      analytics.dailySeries.indexOf(day) % 5 === 0 ||
                      analytics.dailySeries.indexOf(day) ===
                        analytics.dailySeries.length - 1) ? (
                      <span className="mt-1.5 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                        {day.label}
                      </span>
                    ) : (
                      <span className="mt-1.5 text-[10px] opacity-0 select-none">.</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                <span>Kassa (POS)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                <span>Onlayn Vitrin (/sayt)</span>
              </span>
            </div>
          </div>
        </section>

        {/* B2C vs B2B Sales Ratio */}
        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pərakəndə (B2C) vs Korporativ (B2B)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Bütün aktiv satışların müştəri seqmentinə görə bölgüsü
            </p>
          </div>

          <div className="space-y-4">
            {/* Progress Split Bar */}
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5 font-mono tabular-nums">
                <span className="text-blue-700 dark:text-blue-400">
                  B2C · {analytics.b2cSharePct}%
                </span>
                <span className="text-teal-700 dark:text-teal-400">
                  B2B · {analytics.b2bSharePct}%
                </span>
              </div>
              <div className="h-3.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <div
                  style={{ width: `${analytics.b2cSharePct}%` }}
                  className="bg-blue-600 h-full transition-all"
                />
                <div
                  style={{ width: `${analytics.b2bSharePct}%` }}
                  className="bg-teal-500 h-full transition-all"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Pərakəndə (B2C)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {analytics.b2cOrderCount} sifariş / çek
                    </div>
                  </div>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(analytics.b2cRevenue)}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Korporativ / Topdan (B2B)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {analytics.b2bOrderCount} korporativ sifariş
                    </div>
                  </div>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(analytics.b2bRevenue)}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            VÖEN ilə göndərilən onlayn sifarişlər avtomatik B2B seqmentinə hesablanır.
          </div>
        </section>
      </div>

      {/* Bottom Row: Top Products & Top Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
            Ən çox satılan məhsullar
          </h3>
          {analytics.topProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Hələ satış qeydi yoxdur. Kassa və ya onlayn vitrindən ilk satış tamamlandıqdan sonra burada göstəriləcək.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.topProducts.map((item, idx) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono font-bold inline-flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.category}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {formatMoney(item.revenue)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.qty} ədəd satılıb
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800">
            Ən çox satılan kateqoriyalar
          </h3>
          {analytics.topCategories.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Satışlar başladıqca kateqoriya reytinqi avtomatik hesablanacaq.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {analytics.topCategories.map((cat) => (
                <div
                  key={cat.category}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {cat.category}
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatMoney(cat.revenue)}
                    </span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {cat.qty} ədəd
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Actionable Operational Lists: Recent Orders & Critical Stock + Valuation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Son Onlayn Sifarişlər
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Hamısı
            </button>
          </div>

          {analytics.recentOrders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Hələ onlayn sifariş daxil olmayıb.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
              {analytics.recentOrders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => onNavigate('orders')}
                  className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-md px-1 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {ord.companyName || ord.customerName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {ord.orderNumber} · {ord.itemCount} ədəd
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                      {formatMoney(ord.totalAmount)}
                    </div>
                    <div className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      {ord.status === 'new'
                        ? 'Yeni'
                        : ord.status === 'completed'
                        ? 'Tamamlandı'
                        : ord.status}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Kritik Stok Siyahısı (&lt; 5)
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('low_stock')}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Hamısı
            </button>
          </div>

          {analytics.criticalStockProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-emerald-700 dark:text-emerald-400">
              Bütün məhsulların anbar qalığı normaldır.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 flex-1">
              {analytics.criticalStockProducts.slice(0, 5).map((prod) => (
                <div
                  key={prod.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {prod.name}
                    </div>
                    <div className="text-[11px] font-mono text-rose-600 dark:text-rose-400 font-semibold">
                      Qalıq: {prod.quantity} {prod.unit}
                    </div>
                  </div>
                  {onEditProduct ? (
                    <button
                      type="button"
                      onClick={() => onEditProduct(prod)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/60 rounded-md shrink-0 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Artır</span>
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#0D1A30] text-white rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="pb-3 border-b border-white/15">
            <h3 className="text-sm font-semibold text-white">Anbar Maliyyə Dəyəri</h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Mövcud stokun satış və maya dəyəri qiymətləndirməsi
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Ümumi stok vahidi:</span>
              <span className="font-mono font-bold">
                {analytics.inventoryTotalUnits.toLocaleString('az-AZ')} ədəd
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Anbar satış dəyəri:</span>
              <span className="font-mono font-bold text-emerald-300">
                {formatMoney(analytics.inventoryRetailValue)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Anbar maya dəyəri:</span>
              <span className="font-mono font-bold text-slate-100">
                {formatMoney(analytics.inventoryCostValue)}
              </span>
            </div>
            <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
              <span className="text-slate-200 font-semibold">Potensial marja fərqi:</span>
              <span className="font-mono font-extrabold text-amber-300">
                {formatMoney(
                  Math.max(0, analytics.inventoryRetailValue - analytics.inventoryCostValue)
                )}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
