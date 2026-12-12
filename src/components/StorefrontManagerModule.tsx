import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  getNetSaleAmount,
  STOREFRONT_LIMITS,
  type Product,
  type PublicOrder,
  type PublicOrderStatus,
  type PublicProduct,
  type SaleRecord,
  type StorefrontMeta,
} from '../types/inventory';
import {
  getGitHubPagesRouteUrl,
  getShareableRouteUrl,
} from '../utils/appRoute';
import { PrintableInvoiceModal } from './PrintableInvoiceModal';
import { ProductThumb } from './ProductThumb';

interface StorefrontManagerModuleProps {
  products: Product[];
  publicProducts: PublicProduct[];
  publicOrders: PublicOrder[];
  sales: SaleRecord[];
  storefrontMeta: StorefrontMeta;
  storeTaxId?: string;
  initialTab?: ManagerTab;
  canEditCatalog?: boolean;
  isStorefrontCatalogOwner?: boolean;
  storefrontSourceEmail?: string;
  onOpenPublicSite: () => void;
  onSyncAllToStorefront: () => Promise<void>;
  onSeedStarterStorefront: () => Promise<void>;
  onOpenNewProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onRequestDeleteProduct: (product: Product) => void;
  onSaveStorefrontMeta: (
    next: Omit<StorefrontMeta, 'ownerId' | 'updatedAt'>
  ) => Promise<void>;
  onToggleNewYearTheme: (enabled: boolean) => Promise<void>;
  onTogglePublicProductVisibility: (
    product: Product,
    nextVisible: boolean
  ) => Promise<void>;
  onUpdatePublicOrderStatus: (
    orderId: string,
    status: PublicOrderStatus
  ) => Promise<void>;
  onRequestDeletePublicOrder: (order: PublicOrder) => void;
}

type ManagerTab = 'orders' | 'catalog' | 'settings';
type OrderFilter = 'all' | PublicOrderStatus;

function formatMoney(value: number): string {
  return `${value.toFixed(2)} ₼`;
}

function formatOrderDate(order: PublicOrder): string {
  const date = order.createdAt?.toDate?.();
  if (!date) return 'İndi';
  return date.toLocaleString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getOrderStatusLabel(status: PublicOrderStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'confirmed':
      return {
        label: 'Təsdiqləndi',
        className: 'text-sky-700 dark:text-sky-400',
      };
    case 'preparing':
      return {
        label: 'Hazırlanır',
        className: 'text-amber-700 dark:text-amber-400',
      };
    case 'shipping':
      return {
        label: 'Kuryerdə',
        className: 'text-indigo-700 dark:text-indigo-400',
      };
    case 'completed':
      return {
        label: 'Tamamlandı',
        className: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'cancelled':
      return {
        label: 'Ləğv edildi',
        className: 'text-red-700 dark:text-red-400',
      };
    case 'new':
    default:
      return {
        label: 'Yeni sifariş',
        className: 'text-[#165DFF] dark:text-blue-400',
      };
  }
}

function normalizeWhatsappDigits(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    return `994${digits.slice(1)}`;
  }
  return digits;
}

function isSameLocalDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

export function StorefrontManagerModule({
  products,
  publicProducts,
  publicOrders,
  sales,
  storefrontMeta,
  storeTaxId,
  initialTab = 'orders',
  canEditCatalog = true,
  isStorefrontCatalogOwner = true,
  storefrontSourceEmail = '',
  onOpenPublicSite,
  onSyncAllToStorefront,
  onSeedStarterStorefront,
  onOpenNewProduct,
  onOpenEditProduct,
  onRequestDeleteProduct,
  onSaveStorefrontMeta,
  onToggleNewYearTheme,
  onTogglePublicProductVisibility,
  onUpdatePublicOrderStatus,
  onRequestDeletePublicOrder,
}: StorefrontManagerModuleProps) {
  const [activeTab, setActiveTab] = useState<ManagerTab>(initialTab);
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'all' | 'retail' | 'corporate'>('all');
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [invoiceOrder, setInvoiceOrder] = useState<PublicOrder | null>(null);
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [syncingAll, setSyncingAll] = useState<boolean>(false);
  const [seedingCatalog, setSeedingCatalog] = useState<boolean>(false);
  const [savingMeta, setSavingMeta] = useState<boolean>(false);
  const [togglingNewYear, setTogglingNewYear] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [orderActionError, setOrderActionError] = useState<string | null>(null);

  const [storeName, setStoreName] = useState<string>(storefrontMeta.storeName);
  const [subtitle, setSubtitle] = useState<string>(storefrontMeta.subtitle);
  const [heroHeadline, setHeroHeadline] = useState<string>(
    storefrontMeta.heroHeadline
  );
  const [heroSubtext, setHeroSubtext] = useState<string>(
    storefrontMeta.heroSubtext
  );
  const [phone, setPhone] = useState<string>(storefrontMeta.phone);
  const [whatsapp, setWhatsapp] = useState<string>(storefrontMeta.whatsapp);
  const [address, setAddress] = useState<string>(storefrontMeta.address);
  const [workingHours, setWorkingHours] = useState<string>(
    storefrontMeta.workingHours
  );
  const [showOutOfStock, setShowOutOfStock] = useState<boolean>(
    storefrontMeta.showOutOfStock
  );
  const [newYearThemeEnabled, setNewYearThemeEnabled] = useState<boolean>(
    storefrontMeta.newYearThemeEnabled !== false
  );
  const [courierFee, setCourierFee] = useState<string>(
    String(storefrontMeta.courierFee ?? 5)
  );
  const [freeCourierThreshold, setFreeCourierThreshold] = useState<string>(
    String(storefrontMeta.freeCourierThreshold ?? 100)
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setStoreName(storefrontMeta.storeName);
    setSubtitle(storefrontMeta.subtitle);
    setHeroHeadline(storefrontMeta.heroHeadline);
    setHeroSubtext(storefrontMeta.heroSubtext);
    setPhone(storefrontMeta.phone);
    setWhatsapp(storefrontMeta.whatsapp);
    setAddress(storefrontMeta.address);
    setWorkingHours(storefrontMeta.workingHours);
    setShowOutOfStock(storefrontMeta.showOutOfStock);
    setNewYearThemeEnabled(storefrontMeta.newYearThemeEnabled !== false);
    setCourierFee(String(storefrontMeta.courierFee ?? 5));
    setFreeCourierThreshold(String(storefrontMeta.freeCourierThreshold ?? 100));
  }, [storefrontMeta]);

  const publicSiteUrl = getShareableRouteUrl('site');
  const githubSiteUrl = getGitHubPagesRouteUrl('site');
  const githubPanelUrl = getGitHubPagesRouteUrl('panel');

  const publicProductMap = useMemo(() => {
    return new Map(publicProducts.map((item) => [item.id, item]));
  }, [publicProducts]);

  const catalogStats = useMemo(() => {
    let visibleCount = 0;
    let hiddenCount = 0;
    let notSyncedCount = 0;
    for (const prod of products) {
      const pub = publicProductMap.get(prod.id);
      if (!pub) {
        notSyncedCount += 1;
      } else if (pub.visible) {
        visibleCount += 1;
      } else {
        hiddenCount += 1;
      }
    }
    return { visibleCount, hiddenCount, notSyncedCount };
  }, [products, publicProductMap]);

  const dashboardKpis = useMemo(() => {
    const today = new Date();
    let dailyPosTurnover = 0;
    for (const s of sales) {
      const d = s.soldAt?.toDate?.();
      if (d && isSameLocalDay(d, today)) {
        dailyPosTurnover += getNetSaleAmount(s);
      }
    }
    let dailyOnlineTurnover = 0;
    for (const o of publicOrders) {
      const d = o.createdAt?.toDate?.();
      if (d && isSameLocalDay(d, today) && o.status !== 'cancelled') {
        dailyOnlineTurnover += o.totalAmount;
      }
    }
    const lowStockCount = products.filter((p) => {
      const min = typeof p.minStock === 'number' ? p.minStock : 5;
      return p.quantity <= min;
    }).length;
    const newOrdersCount = publicOrders.filter((o) => o.status === 'new').length;
    return {
      newOrdersCount,
      totalOrdersCount: publicOrders.length,
      dailyTurnover:
        Math.round((dailyPosTurnover + dailyOnlineTurnover) * 100) / 100,
      lowStockCount,
    };
  }, [sales, publicOrders, products]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return publicOrders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (customerTypeFilter === 'corporate' && o.customerType !== 'corporate') return false;
      if (customerTypeFilter === 'retail' && o.customerType === 'corporate') return false;
      if (!q) return true;
      return `${o.orderNumber} ${o.customerName} ${o.customerPhone} ${o.companyName || ''} ${o.companyTaxId || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [publicOrders, orderFilter, customerTypeFilter, orderSearch]);

  const handleExportOrdersCsv = () => {
    if (filteredOrders.length === 0) return;
    const esc = (val: string | number | undefined) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Sifariş №',
      'Tarix',
      'Müştəri / Şirkət',
      'Növ',
      'VÖEN',
      'Telefon',
      'Məhsullar',
      'Ödəniş',
      'Status',
      'Məbləğ (AZN)',
    ];
    const rows = filteredOrders.map((order) => {
      const itemsText = order.items
        .map((it) => `${it.productName} (${it.quantity} ${it.unit})`)
        .join('; ');
      return [
        esc(order.orderNumber),
        esc(formatOrderDate(order)),
        esc(order.companyName || order.customerName),
        esc(order.customerType === 'corporate' ? 'Korporativ' : 'Pərakəndə'),
        esc(order.companyTaxId || ''),
        esc(order.customerPhone),
        esc(itemsText),
        esc(order.paymentMethod),
        esc(getOrderStatusLabel(order.status).label),
        esc(order.totalAmount.toFixed(2)),
      ].join(',');
    });
    const csv = `\uFEFF${headers.map(esc).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sifarisler_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.category} ${p.brand || ''} ${p.barcode}`
        .toLowerCase()
        .includes(q);
    });
    return list.sort((a, b) => a.name.localeCompare(b.name, 'az'));
  }, [products, catalogSearch]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicSiteUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleSyncClick = async () => {
    setSyncingAll(true);
    try {
      await onSyncAllToStorefront();
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSeedClick = async () => {
    setSeedingCatalog(true);
    try {
      await onSeedStarterStorefront();
    } finally {
      setSeedingCatalog(false);
    }
  };

  const handleSaveMetaSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) return;
    setSavingMeta(true);
    try {
      const parsedFee = Math.max(0, Math.round((Number(courierFee) || 0) * 100) / 100);
      const parsedThreshold = Math.max(
        0,
        Math.round((Number(freeCourierThreshold) || 0) * 100) / 100
      );
      await onSaveStorefrontMeta({
        ...storefrontMeta,
        storeName: storeName.trim().slice(0, STOREFRONT_LIMITS.STORE_NAME_MAX),
        subtitle: subtitle.trim().slice(0, STOREFRONT_LIMITS.SUBTITLE_MAX),
        heroHeadline: heroHeadline
          .trim()
          .slice(0, STOREFRONT_LIMITS.HERO_HEADLINE_MAX),
        heroSubtext: heroSubtext
          .trim()
          .slice(0, STOREFRONT_LIMITS.HERO_SUBTEXT_MAX),
        phone: phone.trim().slice(0, STOREFRONT_LIMITS.PHONE_MAX),
        whatsapp: whatsapp.trim().slice(0, STOREFRONT_LIMITS.WHATSAPP_MAX),
        address: address.trim().slice(0, STOREFRONT_LIMITS.ADDRESS_MAX),
        workingHours: workingHours
          .trim()
          .slice(0, STOREFRONT_LIMITS.WORKING_HOURS_MAX),
        showOutOfStock,
        newYearThemeEnabled,
        courierFee: parsedFee,
        freeCourierThreshold: parsedThreshold,
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const isNewYearActive = storefrontMeta.newYearThemeEnabled !== false;
  const handleQuickToggleNewYear = async () => {
    if (togglingNewYear) return;
    setTogglingNewYear(true);
    try {
      await onToggleNewYearTheme(!isNewYearActive);
    } finally {
      setTogglingNewYear(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified 4-Column Architectural KPI Ledger */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Ümumi Sifarişlər</span>
            <ShoppingBag className="w-4 h-4 text-[#165DFF]" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#0D1A30] dark:text-white">
            {dashboardKpis.totalOrdersCount}
          </div>
          <div className="text-[11px] text-[#165DFF] dark:text-blue-400 font-semibold tabular-nums">
            {dashboardKpis.newOrdersCount} yeni sifariş
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Günlük Satış Dövriyyəsi</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#0D1A30] dark:text-white">
            {formatMoney(dashboardKpis.dailyTurnover)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Kassa + Onlayn sifarişlər
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Azalan Stok Xəbərdarlığı</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {dashboardKpis.lowStockCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Minimum həddən aşağı məhsul
          </div>
        </div>

        <div className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Vitrinə Açıq Məhsul</span>
            <Globe className="w-4 h-4 text-[#0D1A30] dark:text-blue-400" />
          </div>
          <div className="font-display text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#0D1A30] dark:text-white">
            {catalogStats.visibleCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {catalogStats.hiddenCount} gizli · {catalogStats.notSyncedCount} gözləyən
          </div>
        </div>
      </section>

      {/* Top Link & Sync Strip */}
      <section className="bg-[#0D1A30] text-white rounded-md p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-300" />
              <h2 className="font-display text-base font-bold text-white">
                B2C / B2B E-Ticarət Vitrini (<span className="font-mono">/sayt</span>)
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              Pərakəndə və korporativ qiymətlər canlı yenilənir; maya dəyəri, borclar və
              kassa hesabatları tam məxfi qalır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-white/20 text-white hover:bg-white/10 cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Linki kopyala</span>
                </>
              )}
            </button>

            {isStorefrontCatalogOwner ? (
              <button
                type="button"
                onClick={handleSeedClick}
                disabled={seedingCatalog}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {seedingCatalog ? 'Yüklənir...' : 'Hazır Kataloq Yüklə (10 Məhsul)'}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleSyncClick}
              disabled={syncingAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-blue-400/40 bg-blue-500/15 text-blue-100 hover:bg-blue-500/25 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`}
              />
              <span>
                {syncingAll
                  ? 'Sinxronlaşır...'
                  : isStorefrontCatalogOwner
                  ? 'Sayta Sinxronlaşdır'
                  : 'Admin Bazasını Sinxronlaşdır'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleQuickToggleNewYear()}
              disabled={togglingNewYear}
              aria-pressed={isNewYearActive}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border cursor-pointer disabled:opacity-50 ${
                isNewYearActive
                  ? 'border-sky-300/60 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                  : 'border-white/20 bg-white/5 text-slate-300 hover:bg-white/15'
              }`}
            >
              <Snowflake className={`w-3.5 h-3.5 ${togglingNewYear ? 'animate-spin' : ''}`} />
              <span>{isNewYearActive ? 'Yeni İl Effekti: Açıq' : 'Yeni İl Effekti: Bağlı'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPublicSite}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#165DFF] hover:bg-[#2B6EFF] text-white cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Saytı Aç (/sayt)</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-white/15 text-xs space-y-1">
          {storefrontSourceEmail ? (
            <div className="text-emerald-300 font-medium">
              Sinxronlaşdırılan əsas anbar: <span className="font-mono">{storefrontSourceEmail}</span> ({products.length} məhsul)
            </div>
          ) : null}
          <div className="font-mono text-slate-200 truncate">
            Aktiv vitrin: {publicSiteUrl}
          </div>
          <div className="font-mono text-[11px] text-slate-400 truncate">
            GitHub Pages: {githubSiteUrl} · Panel: {githubPanelUrl}
          </div>
        </div>
      </section>

      {/* Underlined Architectural Sub-Navigation Tabs */}
      <div className="flex items-center gap-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`inline-flex items-center gap-2 py-3 text-xs sm:text-sm font-semibold border-b-2 -mb-px whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'orders'
              ? 'border-[#165DFF] text-[#0D1A30] dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D1A30] dark:hover:text-white'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Onlayn Sifarişlər ({publicOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 py-3 text-xs sm:text-sm font-semibold border-b-2 -mb-px whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'catalog'
              ? 'border-[#165DFF] text-[#0D1A30] dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D1A30] dark:hover:text-white'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Məhsul İdarəetməsi ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-2 py-3 text-xs sm:text-sm font-semibold border-b-2 -mb-px whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === 'settings'
              ? 'border-[#165DFF] text-[#0D1A30] dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0D1A30] dark:hover:text-white'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>Vitrin Məlumatları</span>
        </button>
      </div>

      {/* Tab 1: Orders Management */}
      {activeTab === 'orders' ? (
        <section className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0F172A]">
              {(
                [
                  { id: 'all', label: 'Hamısı' },
                  { id: 'new', label: 'Yeni' },
                  { id: 'confirmed', label: 'Təsdiqləndi' },
                  { id: 'preparing', label: 'Hazırlanır' },
                  { id: 'shipping', label: 'Kuryerdə' },
                  { id: 'completed', label: 'Tamamlandı' },
                  { id: 'cancelled', label: 'Ləğv' },
                ] as Array<{ id: OrderFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderFilter(f.id)}
                  className={`px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    orderFilter === f.id
                      ? 'bg-[#0D1A30] dark:bg-[#165DFF] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#0F172A]">
                {(
                  [
                    { id: 'all', label: 'B2C + B2B' },
                    { id: 'retail', label: 'Pərakəndə' },
                    { id: 'corporate', label: 'Korporativ / VÖEN' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCustomerTypeFilter(t.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      customerTypeFilter === t.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Sifariş №, müştəri, VÖEN..."
                  className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="button"
                onClick={handleExportOrdersCsv}
                disabled={filteredOrders.length === 0}
                title="Süzülmüş sifarişləri CSV formatında ixrac et"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>İxrac (CSV)</span>
              </button>
            </div>
          </div>

          {orderActionError ? (
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {orderActionError}
            </div>
          ) : null}

          {filteredOrders.length === 0 ? (
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md p-10 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="font-display text-sm font-bold text-[#0D1A30] dark:text-white">
                {publicOrders.length === 0
                  ? 'Hələ onlayn sifariş gəlməyib'
                  : 'Bu filtr üzrə sifariş yoxdur'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pərakəndə və ya korporativ müştərilər <span className="font-mono">/sayt</span>{' '}
                ünvanından sifariş verdikdə burada görünəcək.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-[#0F172A]">
              {filteredOrders.map((order) => {
                const statusInfo = getOrderStatusLabel(order.status);
                const customerWa = normalizeWhatsappDigits(order.customerPhone);
                const isBusy = updatingOrderId === order.id;

                return (
                  <div key={order.id} className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-sm font-bold text-[#0D1A30] dark:text-white">
                            {order.orderNumber}
                          </span>
                          <span className={`text-xs font-semibold ${statusInfo.className}`}>
                            {statusInfo.label}
                          </span>
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            ·{' '}
                            {order.customerType === 'corporate'
                              ? 'Korporativ / VÖEN'
                              : 'Pərakəndə'}
                          </span>
                          {order.stockDeducted ? (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              Stokdan çıxılıb
                            </span>
                          ) : null}
                          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{formatOrderDate(order)}</span>
                          </span>
                        </div>

                        <div className="font-display text-sm font-bold text-[#0D1A30] dark:text-slate-200">
                          {order.customerName}
                        </div>

                        {order.customerType === 'corporate' && order.companyName ? (
                          <div className="p-2.5 rounded-sm bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-0.5">
                            <div className="flex items-center gap-1.5 font-bold text-[#0D1A30] dark:text-white">
                              <Building2 className="w-3.5 h-3.5 text-[#165DFF]" />
                              <span>{order.companyName}</span>
                              {order.companyTaxId ? (
                                <span className="font-mono text-slate-600 dark:text-slate-300">
                                  · VÖEN: {order.companyTaxId}
                                </span>
                              ) : null}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3">
                              {order.contactPerson ? (
                                <span>Əlaqədar şəxs: {order.contactPerson}</span>
                              ) : null}
                              {order.requiresEInvoice ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#165DFF] dark:text-blue-400">
                                  <FileText className="w-3 h-3" />
                                  <span>e-Qaimə tələb olunur</span>
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                          <a
                            href={`tel:${order.customerPhone}`}
                            className="inline-flex items-center gap-1 hover:text-[#165DFF] font-mono"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{order.customerPhone}</span>
                          </a>
                          {customerWa ? (
                            <a
                              href={`https://wa.me/${customerWa}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          ) : null}
                          {order.paymentMethod ? (
                            <span>
                              Ödəniş:{' '}
                              {order.paymentMethod === 'bank_transfer'
                                ? 'Bank köçürməsi'
                                : order.paymentMethod === 'online_card'
                                ? 'Onlayn kart'
                                : 'Qapıda nağd/kart'}
                            </span>
                          ) : null}
                          {order.deliveryAddress ? (
                            <span>Ünvan: {order.deliveryAddress}</span>
                          ) : null}
                        </div>

                        {order.note ? (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-[#F6F7F9] dark:bg-slate-900/70 px-3 py-1.5 rounded-sm">
                            Qeyd: {order.note}
                          </p>
                        ) : null}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <div className="text-lg font-extrabold font-mono tabular-nums text-[#0D1A30] dark:text-white">
                          {formatMoney(order.totalAmount)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {order.itemCount} vahid məhsul
                        </div>
                        {order.promoCode ? (
                          <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                            {order.promoCode}: -
                            {formatMoney(order.discountAmount || 0)}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-1.5">
                      {order.items.map((item, idx) => (
                        <div
                          key={`${order.id}_${idx}`}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {idx + 1}. {item.productName} ({item.quantity}{' '}
                            {item.unit} × {item.unitPrice.toFixed(2)} ₼)
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-[#0D1A30] dark:text-white shrink-0">
                            {formatMoney(item.lineTotal)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'new', label: 'Yeni' },
                            { id: 'confirmed', label: 'Təsdiqləndi' },
                            { id: 'preparing', label: 'Hazırlanır' },
                            { id: 'shipping', label: 'Kuryerdə' },
                            { id: 'completed', label: 'Tamamlandı' },
                            { id: 'cancelled', label: 'Ləğv edildi' },
                          ] as Array<{ id: PublicOrderStatus; label: string }>
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            disabled={isBusy || order.status === st.id}
                            onClick={async () => {
                              setUpdatingOrderId(order.id);
                              setOrderActionError(null);
                              try {
                                await onUpdatePublicOrderStatus(order.id, st.id);
                              } catch (err) {
                                setOrderActionError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Status yenilənərkən xəta baş verdi.'
                                );
                              } finally {
                                setUpdatingOrderId(null);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-sm text-xs font-semibold transition-colors cursor-pointer ${
                              order.status === st.id
                                ? 'bg-[#0D1A30] dark:bg-[#165DFF] text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(order)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 rounded-sm cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Qaimə / Çek Çap Et</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDeletePublicOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-sm cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Sil</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 2: Storefront Product CRUD & Visibility */}
      {activeTab === 'catalog' ? (
        <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="SKU, ad, brend və ya kateqoriya üzrə axtar..."
                className="w-full pl-9 pr-3 py-2 bg-[#F6F7F9] dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-xs text-[#0D1A30] dark:text-white focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            {canEditCatalog ? (
              <button
                type="button"
                onClick={onOpenNewProduct}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#165DFF] hover:bg-[#124ED8] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Məhsul Əlavə Et</span>
              </button>
            ) : null}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCatalog.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Uyğun məhsul tapılmadı.
              </div>
            ) : (
              filteredCatalog.map((product) => {
                const pub = publicProductMap.get(product.id);
                const isVisible = pub ? pub.visible : false;
                const isSynced = Boolean(pub);
                const busy = togglingId === product.id;

                return (
                  <div
                    key={product.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductThumb
                        name={product.name}
                        category={product.category}
                        icon={product.icon}
                        imageUrl={product.imageUrl}
                        imageDataUrl={product.imageDataUrl}
                        sizeClassName="w-10 h-10 rounded-sm"
                        imgClassName="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0D1A30] dark:text-white truncate">
                          {product.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          <span className="font-mono">{product.barcode}</span> ·{' '}
                          {product.category} · Pərakəndə:{' '}
                          <strong className="font-mono tabular-nums text-[#0D1A30] dark:text-slate-200">
                            {product.salePrice.toFixed(2)} ₼
                          </strong>
                          {typeof product.wholesalePrice === 'number'
                            ? ` · Topdan: ${product.wholesalePrice.toFixed(2)} ₼`
                            : ''}{' '}
                          · Stok: {product.quantity} {product.unit}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canEditCatalog ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenEditProduct(product)}
                            className="p-2 rounded-sm border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#165DFF] hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                            aria-label={`${product.name} redaktə et`}
                            title="Redaktə et (Qiymət və Şəkil)"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onRequestDeleteProduct(product)}
                            className="p-2 rounded-sm border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                            aria-label={`${product.name} sil`}
                            title="Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : null}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setTogglingId(product.id);
                          try {
                            await onTogglePublicProductVisibility(
                              product,
                              !isVisible
                            );
                          } finally {
                            setTogglingId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                          isVisible
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                            : 'bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isVisible ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Saytda görünür</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>{isSynced ? 'Gizlidir' : 'Sayta əlavə et'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {/* Tab 3: Storefront Meta Settings */}
      {activeTab === 'settings' ? (
        <form
          onSubmit={handleSaveMetaSubmit}
          className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mağaza Adı *
              </label>
              <input
                type="text"
                required
                maxLength={STOREFRONT_LIMITS.STORE_NAME_MAX}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alt Başlıq
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.SUBTITLE_MAX}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Vitrin Başlığı (Hero)
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.HERO_HEADLINE_MAX}
                value={heroHeadline}
                onChange={(e) => setHeroHeadline(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Qısa Təsvir
              </label>
              <textarea
                rows={2}
                maxLength={STOREFRONT_LIMITS.HERO_SUBTEXT_MAX}
                value={heroSubtext}
                onChange={(e) => setHeroSubtext(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Əlaqə Telefonu
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+994 50 000 00 00"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                WhatsApp Nömrəsi
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.WHATSAPP_MAX}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="994501234567"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mağaza Ünvanı
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.ADDRESS_MAX}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Bakı şəh., ..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                İş Saatları
              </label>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.WORKING_HOURS_MAX}
                value={workingHours}
                onChange={(e) => setWorkingHours(e.target.value)}
                placeholder="B.e–Şənbə 09:00 – 20:00"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Bakı daxili kuryer çatdırılma haqqı (₼)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={courierFee}
                onChange={(e) => setCourierFee(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm font-mono focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Pulsuz çatdırılma üçün minimum sifariş (₼)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={freeCourierThreshold}
                onChange={(e) => setFreeCourierThreshold(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-sm font-mono focus:outline-none focus:border-[#165DFF]"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showOutOfStock}
                onChange={(e) => setShowOutOfStock(e.target.checked)}
                className="w-4 h-4 rounded-sm border-slate-300 text-[#165DFF]"
              />
              <span>
                Stoku bitmiş məhsulları da saytda ("Hazırda bitib" qeydi ilə) göstər
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newYearThemeEnabled}
                onChange={(e) => setNewYearThemeEnabled(e.target.checked)}
                className="w-4 h-4 rounded-sm border-slate-300 text-[#165DFF]"
              />
              <span>
                Saytda Yeni İl atmosferini göstər (loqo qar aksenti və yüngül qar yağışı)
              </span>
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingMeta || !storeName.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#165DFF] hover:bg-[#124ED8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {savingMeta ? 'Yadda saxlanılır...' : 'Mağaza və Çatdırılma Ayarlarını Yadda Saxla'}
              </span>
            </button>
          </div>
        </form>
      ) : null}

      <PrintableInvoiceModal
        order={invoiceOrder}
        storefrontMeta={storefrontMeta}
        storeTaxId={storeTaxId}
        onClose={() => setInvoiceOrder(null)}
      />
    </div>
  );
}
