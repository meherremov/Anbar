import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  MessageCircle,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  STOREFRONT_LIMITS,
  type Product,
  type PublicOrder,
  type PublicOrderStatus,
  type PublicProduct,
  type StorefrontMeta,
} from '../types/inventory';
import { getShareableRouteUrl } from '../utils/appRoute';
import { ProductThumb } from './ProductThumb';

interface StorefrontManagerModuleProps {
  products: Product[];
  publicProducts: PublicProduct[];
  publicOrders: PublicOrder[];
  storefrontMeta: StorefrontMeta;
  onOpenPublicSite: () => void;
  onSyncAllToStorefront: () => Promise<void>;
  onSaveStorefrontMeta: (next: Omit<StorefrontMeta, 'ownerId' | 'updatedAt'>) => Promise<void>;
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
    case 'preparing':
      return {
        label: 'Hazırlanır',
        className: 'text-amber-700 dark:text-amber-400',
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
        className: 'text-blue-700 dark:text-blue-400',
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

export function StorefrontManagerModule({
  products,
  publicProducts,
  publicOrders,
  storefrontMeta,
  onOpenPublicSite,
  onSyncAllToStorefront,
  onSaveStorefrontMeta,
  onTogglePublicProductVisibility,
  onUpdatePublicOrderStatus,
  onRequestDeletePublicOrder,
}: StorefrontManagerModuleProps) {
  const [activeTab, setActiveTab] = useState<ManagerTab>('orders');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('all');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [syncingAll, setSyncingAll] = useState<boolean>(false);
  const [savingMeta, setSavingMeta] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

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
  }, [storefrontMeta]);

  const publicSiteUrl = getShareableRouteUrl('site');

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

  const newOrdersCount = useMemo(
    () => publicOrders.filter((o) => o.status === 'new').length,
    [publicOrders]
  );

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'all') return publicOrders;
    return publicOrders.filter((o) => o.status === orderFilter);
  }, [publicOrders, orderFilter]);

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
      // Ignore clipboard permission errors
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

  const handleSaveMetaSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) return;
    setSavingMeta(true);
    try {
      await onSaveStorefrontMeta({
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
      });
    } finally {
      setSavingMeta(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Link & Sync Banner */}
      <section className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#1976F3] dark:text-blue-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                İctimai Onlayn Vitrin (<span className="font-mono">/sayt</span>)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Müştərilər bu ünvanda yalnız satış qiymətini və stok mövcudluğunu
              görür — maya dəyəri, borclar və kassa hesabatları gizli qalır.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Linki kopyala</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSyncClick}
              disabled={syncingAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`}
              />
              <span>
                {syncingAll
                  ? 'Sinxronlaşdırılır...'
                  : 'Məhsulları Sayta Sinxronlaşdır'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPublicSite}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1976F3] hover:bg-[#1565D8] text-white cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Saytı Aç (/sayt)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="font-mono text-slate-600 dark:text-slate-300 truncate max-w-full">
            {publicSiteUrl}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              Vitrinə açıq:{' '}
              <strong className="text-slate-900 dark:text-white">
                {catalogStats.visibleCount}
              </strong>
            </span>
            <span>
              Gizlədilmiş:{' '}
              <strong className="text-slate-900 dark:text-white">
                {catalogStats.hiddenCount}
              </strong>
            </span>
            {catalogStats.notSyncedCount > 0 ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                Gözləyən: {catalogStats.notSyncedCount}
              </span>
            ) : null}
            <span>
              Yeni sifarişlər:{' '}
              <strong className="text-blue-700 dark:text-blue-400">
                {newOrdersCount}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'orders'
              ? 'bg-[#13233F] dark:bg-blue-600 text-white'
              : 'bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Onlayn Sifarişlər ({publicOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'catalog'
              ? 'bg-[#13233F] dark:bg-blue-600 text-white'
              : 'bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Vitrin Məhsulları ({products.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-[#13233F] dark:bg-blue-600 text-white'
              : 'bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>Vitrin Məlumatları</span>
        </button>
      </div>

      {/* Tab 1: Incoming Online Orders */}
      {activeTab === 'orders' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'Hamısı' },
                { id: 'new', label: 'Yeni' },
                { id: 'preparing', label: 'Hazırlanır' },
                { id: 'completed', label: 'Tamamlandı' },
                { id: 'cancelled', label: 'Ləğv' },
              ] as Array<{ id: OrderFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  orderFilter === f.id
                    ? 'bg-blue-700 text-white'
                    : 'bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {publicOrders.length === 0
                  ? 'Hələ onlayn sifariş gəlməyib'
                  : 'Bu status üzrə sifariş yoxdur'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Müştərilər <span className="font-mono">/sayt</span> ünvanından
                sifariş göndərdikdə dərhal burada görünəcək.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const statusInfo = getOrderStatusLabel(order.status);
                const customerWa = normalizeWhatsappDigits(order.customerPhone);
                const isBusy = updatingOrderId === order.id;

                return (
                  <div
                    key={order.id}
                    className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                            {order.orderNumber}
                          </span>
                          <span className={`text-xs font-semibold ${statusInfo.className}`}>
                            {statusInfo.label}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{formatOrderDate(order)}</span>
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {order.customerName}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                          <a
                            href={`tel:${order.customerPhone}`}
                            className="inline-flex items-center gap-1 hover:text-blue-700 dark:hover:text-blue-400 font-mono"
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
                          {order.deliveryAddress ? (
                            <span>Ünvan: {order.deliveryAddress}</span>
                          ) : null}
                        </div>
                        {order.note ? (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 px-3 py-1.5 rounded-lg">
                            Qeyd: {order.note}
                          </p>
                        ) : null}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(order.totalAmount)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {order.itemCount} vahid məhsul
                        </div>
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
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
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
                            { id: 'preparing', label: 'Hazırlanır' },
                            { id: 'completed', label: 'Tamamlandı' },
                            { id: 'cancelled', label: 'Ləğv et' },
                          ] as Array<{ id: PublicOrderStatus; label: string }>
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            disabled={isBusy || order.status === st.id}
                            onClick={async () => {
                              setUpdatingOrderId(order.id);
                              try {
                                await onUpdatePublicOrderStatus(order.id, st.id);
                              } finally {
                                setUpdatingOrderId(null);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              order.status === st.id
                                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => onRequestDeletePublicOrder(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Sil</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 2: Storefront Product Visibility */}
      {activeTab === 'catalog' ? (
        <section className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Anbar məhsullarında axtar..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              İstədiyiniz məhsulu saytda göstərib və ya gizlədə bilərsiniz
            </div>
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
                    className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductThumb
                        name={product.name}
                        category={product.category}
                        icon={product.icon}
                        sizeClassName="w-9 h-9"
                        imgClassName="w-7 h-7"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {product.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {product.category} ·{' '}
                          <span className="font-mono tabular-nums">
                            {product.salePrice.toFixed(2)} ₼
                          </span>{' '}
                          · Stok: {product.quantity} {product.unit}
                        </div>
                      </div>
                    </div>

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
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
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
                );
              })
            )}
          </div>
        </section>
      ) : null}

      {/* Tab 3: Storefront Meta Configuration */}
      {activeTab === 'settings' ? (
        <form
          onSubmit={handleSaveMetaSubmit}
          className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 shadow-xs"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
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
                placeholder="Hər gün 09:00 – 20:00"
                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showOutOfStock}
              onChange={(e) => setShowOutOfStock(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-700"
            />
            <span>Stoku bitmiş məhsulları da saytda ("Hazırda bitib" qeydi ilə) göstər</span>
          </label>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingMeta || !storeName.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1976F3] hover:bg-[#1565D8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{savingMeta ? 'Yadda saxlanılır...' : 'Sayt Ayarlarını Yadda Saxla'}</span>
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
