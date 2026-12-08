import {
  Check,
  Clock,
  Copy,
  Lock,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  PackageCheck,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import heroStorefrontImg from '../assets/images/hero_storefront_stationery_1796757972030.jpg';
import { db } from '../firebase';
import {
  DEFAULT_STOREFRONT_META,
  PUBLIC_ORDER_LIMITS,
  type PublicOrderItem,
  type PublicProduct,
  type StorefrontMeta,
} from '../types/inventory';
import { isValidStationeryIconId } from '../utils/stationeryAssets';
import type { AppTheme } from '../utils/theme';
import { ProductThumb } from './ProductThumb';

interface PublicStorefrontProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  onNavigatePanel: () => void;
}

interface StorefrontCartEntry {
  product: PublicProduct;
  quantity: number;
}

interface SubmittedOrderSummary {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  totalAmount: number;
  itemCount: number;
  summaryText: string;
}

type StoreSort = 'featured' | 'name_asc' | 'price_asc' | 'price_desc';

const CART_STORAGE_KEY = 'mektebli_sayt_cart_v1';

function makeOrderDocId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `ord_${Date.now()}_${rand}`;
}

function makeOrderNumber(): string {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ONL-${yy}${mm}${dd}-${rand}`;
}

function formatMoney(value: number): string {
  return `${value.toFixed(2)} ₼`;
}

function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    return `994${digits.slice(1)}`;
  }
  return digits;
}

export function PublicStorefront({
  theme,
  onToggleTheme,
  onNavigatePanel,
}: PublicStorefrontProps) {
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [meta, setMeta] = useState<StorefrontMeta>({
    ...DEFAULT_STOREFRONT_META,
    ownerId: '',
  });
  const [metaLoaded, setMetaLoaded] = useState<boolean>(false);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<StoreSort>('featured');

  const [cart, setCart] = useState<Record<string, StorefrontCartEntry>>(() => {
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, StorefrontCartEntry>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const [bagOpen, setBagOpen] = useState<boolean>(false);
  const [quickViewProduct, setQuickViewProduct] = useState<PublicProduct | null>(
    null
  );

  // Checkout form inside shopping bag
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [orderNote, setOrderNote] = useState<string>('');
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] =
    useState<SubmittedOrderSummary | null>(null);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  // Sync cart safely to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  // Subscribe to sanitized public catalog & storefront metadata (no authentication required)
  useEffect(() => {
    setCatalogLoading(true);
    setCatalogError(null);

    const productsQuery = query(
      collection(db, 'public_products'),
      where('visible', '==', true),
      limit(300)
    );

    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list: PublicProduct[] = snapshot.docs.map((d) => {
          const data = d.data();
          const stockQty =
            typeof data.stockQuantity === 'number' ? data.stockQuantity : 0;
          return {
            id: d.id,
            productId: String(data.productId || d.id),
            name: String(data.name || ''),
            category: String(data.category || 'Digər'),
            brand:
              typeof data.brand === 'string' && data.brand.trim()
                ? data.brand.trim()
                : undefined,
            unit: String(data.unit || 'ədəd'),
            salePrice: typeof data.salePrice === 'number' ? data.salePrice : 0,
            stockQuantity: stockQty,
            inStock:
              typeof data.inStock === 'boolean' ? data.inStock : stockQty > 0,
            icon: isValidStationeryIconId(data.icon) ? data.icon : undefined,
            visible: Boolean(data.visible),
            ownerId: String(data.ownerId || ''),
            updatedAt: data.updatedAt || null,
          };
        });
        setProducts(list);
        setCatalogLoading(false);
      },
      (error) => {
        console.error('Public catalog load error:', error);
        setCatalogError(
          'Məhsul kataloqu yüklənərkən bağlantı xətası baş verdi.'
        );
        setCatalogLoading(false);
      }
    );

    const unsubMeta = onSnapshot(
      doc(db, 'storefront_meta', 'main'),
      (snap) => {
        setMetaLoaded(true);
        if (!snap.exists()) {
          setMeta({ ...DEFAULT_STOREFRONT_META, ownerId: '' });
          return;
        }
        const data = snap.data();
        setMeta({
          storeName:
            typeof data.storeName === 'string' && data.storeName.trim()
              ? data.storeName.trim()
              : DEFAULT_STOREFRONT_META.storeName,
          subtitle:
            typeof data.subtitle === 'string' && data.subtitle.trim()
              ? data.subtitle.trim()
              : DEFAULT_STOREFRONT_META.subtitle,
          address: typeof data.address === 'string' ? data.address.trim() : '',
          phone: typeof data.phone === 'string' ? data.phone.trim() : '',
          whatsapp: typeof data.whatsapp === 'string' ? data.whatsapp.trim() : '',
          workingHours:
            typeof data.workingHours === 'string' && data.workingHours.trim()
              ? data.workingHours.trim()
              : DEFAULT_STOREFRONT_META.workingHours,
          heroHeadline:
            typeof data.heroHeadline === 'string' && data.heroHeadline.trim()
              ? data.heroHeadline.trim()
              : DEFAULT_STOREFRONT_META.heroHeadline,
          heroSubtext:
            typeof data.heroSubtext === 'string' && data.heroSubtext.trim()
              ? data.heroSubtext.trim()
              : DEFAULT_STOREFRONT_META.heroSubtext,
          showOutOfStock: Boolean(data.showOutOfStock),
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
          updatedAt: data.updatedAt || null,
        });
      },
      (error) => {
        console.error('Storefront meta load error:', error);
        setMetaLoaded(true);
      }
    );

    return () => {
      unsubProducts();
      unsubMeta();
    };
  }, []);

  // Reconcile cart items with live public_products prices/availability
  useEffect(() => {
    if (products.length === 0) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      let changed = false;
      const next: Record<string, StorefrontCartEntry> = {};
      for (const [id, entry] of Object.entries(prev)) {
        const live = byId.get(id);
        if (!live || !live.inStock) {
          changed = true;
          continue;
        }
        const maxAllowed = Math.max(1, Math.floor(live.stockQuantity));
        const clampedQty = Math.min(entry.quantity, maxAllowed);
        if (
          clampedQty !== entry.quantity ||
          live.salePrice !== entry.product.salePrice ||
          live.name !== entry.product.name ||
          live.stockQuantity !== entry.product.stockQuantity
        ) {
          changed = true;
        }
        next[id] = { product: live, quantity: clampedQty };
      }
      return changed ? next : prev;
    });
  }, [products]);

  const baseVisibleProducts = useMemo(() => {
    return products.filter((p) => meta.showOutOfStock || p.inStock);
  }, [products, meta.showOutOfStock]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of baseVisibleProducts) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'az'));
  }, [baseVisibleProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = baseVisibleProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) {
        return false;
      }
      if (onlyInStock && !p.inStock) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.category} ${p.brand || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, 'az');
      }
      if (sortBy === 'price_asc') {
        return a.salePrice - b.salePrice;
      }
      if (sortBy === 'price_desc') {
        return b.salePrice - a.salePrice;
      }
      // Featured: in-stock first, then most recently updated
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      const aMs = a.updatedAt?.toMillis?.() ?? 0;
      const bMs = b.updatedAt?.toMillis?.() ?? 0;
      return bMs - aMs;
    });

    return sorted;
  }, [baseVisibleProducts, selectedCategory, onlyInStock, searchQuery, sortBy]);

  const cartItems = useMemo(() => Object.values(cart), [cart]);
  const cartTotalUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );
  const cartTotalAmount = useMemo(
    () =>
      Math.round(
        cartItems.reduce(
          (sum, item) => sum + item.quantity * item.product.salePrice,
          0
        ) * 100
      ) / 100,
    [cartItems]
  );

  const addToCart = (product: PublicProduct) => {
    if (!product.inStock) return;
    setSubmittedOrder(null);
    setOrderError(null);
    setCart((prev) => {
      const existing = prev[product.id];
      const maxStock = Math.max(1, Math.floor(product.stockQuantity));
      const nextQty = existing ? Math.min(maxStock, existing.quantity + 1) : 1;
      return {
        ...prev,
        [product.id]: { product, quantity: nextQty },
      };
    });
  };

  const adjustCartQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const entry = prev[productId];
      if (!entry) return prev;
      const maxStock = Math.max(1, Math.floor(entry.product.stockQuantity));
      const nextQty = entry.quantity + delta;
      if (nextQty <= 0) {
        const clone = { ...prev };
        delete clone[productId];
        return clone;
      }
      return {
        ...prev,
        [productId]: {
          ...entry,
          quantity: Math.min(maxStock, nextQty),
        },
      };
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => {
      if (!prev[productId]) return prev;
      const clone = { ...prev };
      delete clone[productId];
      return clone;
    });
  };

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    setOrderError(null);

    if (cartItems.length === 0) {
      setOrderError('Sifariş göndərmək üçün səbətə məhsul əlavə edin.');
      return;
    }
    if (!meta.ownerId) {
      setOrderError(
        'Mağaza sahibi hələ onlayn sifariş qəbulunu aktivləşdirməyib. Zəhmət olmasa telefon və ya WhatsApp vasitəsilə əlaqə saxlayın.'
      );
      return;
    }

    const cleanName = customerName
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.CUSTOMER_NAME_MAX);
    const cleanPhone = customerPhone
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.CUSTOMER_PHONE_MAX);
    const cleanAddress = deliveryAddress
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.DELIVERY_ADDRESS_MAX);
    const cleanNote = orderNote.trim().slice(0, PUBLIC_ORDER_LIMITS.NOTE_MAX);

    if (cleanName.length < 2) {
      setOrderError('Zəhmət olmasa ad və soyadınızı daxil edin.');
      return;
    }
    if (cleanPhone.length < 5) {
      setOrderError('Zəhmət olmasa düzgün əlaqə nömrəsi daxil edin.');
      return;
    }
    if (cartItems.length > PUBLIC_ORDER_LIMITS.MAX_ITEMS) {
      setOrderError(
        `Bir sifarişdə maksimum ${PUBLIC_ORDER_LIMITS.MAX_ITEMS} müxtəlif məhsul ola bilər.`
      );
      return;
    }

    const orderItems: PublicOrderItem[] = cartItems.map((entry) => {
      const unitPrice = Math.round(entry.product.salePrice * 100) / 100;
      const quantity = Math.max(1, Math.round(entry.quantity * 100) / 100);
      return {
        productId: entry.product.productId || entry.product.id,
        productName: entry.product.name.slice(0, 160),
        unit: entry.product.unit.slice(0, 24) || 'ədəd',
        quantity,
        unitPrice,
        lineTotal: Math.round(quantity * unitPrice * 100) / 100,
      };
    });

    const itemCount =
      Math.round(
        orderItems.reduce((sum, item) => sum + item.quantity, 0) * 100
      ) / 100;
    const totalAmount =
      Math.round(
        orderItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100
      ) / 100;

    const orderId = makeOrderDocId();
    const orderNumber = makeOrderNumber();
    const payload: Record<string, unknown> = {
      orderNumber,
      storeOwnerId: meta.ownerId,
      customerName: cleanName,
      customerPhone: cleanPhone,
      items: orderItems,
      itemCount,
      totalAmount,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanAddress) payload.deliveryAddress = cleanAddress;
    if (cleanNote) payload.note = cleanNote;

    const summaryLines = [
      `Sifariş №: ${orderNumber}`,
      `Müştəri: ${cleanName}`,
      `Telefon: ${cleanPhone}`,
      cleanAddress ? `Ünvan: ${cleanAddress}` : '',
      '--- Məhsullar ---',
      ...orderItems.map(
        (item, idx) =>
          `${idx + 1}. ${item.productName} — ${item.quantity} ${item.unit} × ${item.unitPrice.toFixed(2)} ₼ = ${item.lineTotal.toFixed(2)} ₼`
      ),
      `Yekun məbləğ: ${totalAmount.toFixed(2)} ₼`,
      cleanNote ? `Qeyd: ${cleanNote}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setSubmittingOrder(true);
    try {
      await setDoc(doc(db, 'public_orders', orderId), payload);
      setCart({});
      setSubmittedOrder({
        orderNumber,
        customerName: cleanName,
        customerPhone: cleanPhone,
        totalAmount,
        itemCount,
        summaryText: summaryLines,
      });
      setOrderNote('');
    } catch (err) {
      console.error('Public order submit failed:', err);
      setOrderError(
        'Sifarişi göndərmək mümkün olmadı. İnternet bağlantısını yoxlayın və yenidən cəhd edin.'
      );
    } finally {
      setSubmittingOrder(false);
    }
  };

  const whatsappDigits = normalizeWhatsappNumber(meta.whatsapp || meta.phone);
  const whatsappOrderHref =
    whatsappDigits && submittedOrder
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
          submittedOrder.summaryText
        )}`
      : whatsappDigits && cartItems.length > 0
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
          [
            `Salam! ${meta.storeName} kataloqundan sifariş etmək istəyirəm:`,
            ...cartItems.map(
              (item, idx) =>
                `${idx + 1}. ${item.product.name} — ${item.quantity} ${item.product.unit} (${(
                  item.quantity * item.product.salePrice
                ).toFixed(2)} ₼)`
            ),
            `Cəmi: ${cartTotalAmount.toFixed(2)} ₼`,
          ].join('\n')
        )}`
      : whatsappDigits
      ? `https://wa.me/${whatsappDigits}`
      : '';

  const handleCopySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F4]/92 dark:bg-[#0F172A]/92 backdrop-blur-md border-b border-stone-200/90 dark:border-slate-800">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap group"
          >
            <span className="w-9 h-9 rounded-lg bg-[#13233F] text-[#F59E0B] inline-flex items-center justify-center">
              <ShoppingCart className="w-4 h-4" />
            </span>
            <div className="leading-none">
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                {meta.storeName}
              </span>
              <span className="hidden sm:block text-[11px] font-medium text-stone-500 dark:text-slate-400 mt-0.5">
                Onlayn Kataloq
              </span>
            </div>
          </a>

          {/* Zone 2: Clean Single-Line Nav */}
          <nav
            aria-label="Sayt menyusu"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-700 dark:text-slate-300"
          >
            <a
              href="#kataloq"
              className="whitespace-nowrap hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              Kataloq
            </a>
            <a
              href="#kateqoriyalar"
              className="whitespace-nowrap hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              Kateqoriyalar
            </a>
            <a
              href="#elaqe"
              className="whitespace-nowrap hover:text-slate-950 dark:hover:text-white transition-colors"
            >
              Əlaqə
            </a>
            <button
              type="button"
              onClick={onNavigatePanel}
              className="whitespace-nowrap hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              Panel
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Rəng rejimini dəyiş"
              className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white whitespace-nowrap cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Gündüz</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-700" />
                  <span>Gecə</span>
                </>
              )}
            </button>
          </nav>

          {/* Zone 3: Single Primary Bag CTA */}
          <button
            type="button"
            onClick={() => setBagOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#13233F] dark:bg-blue-600 hover:bg-[#1E355E] dark:hover:bg-blue-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4 text-[#F59E0B] dark:text-white" />
            <span>Səbət</span>
            <span className="font-mono tabular-nums px-1.5 py-0.5 text-xs rounded bg-white/15">
              {cartTotalUnits}
            </span>
          </button>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Editorial Hero Section */}
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-8">
          <div className="bg-white dark:bg-[#131C31] border border-stone-200/90 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-xs">
            <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-400">
                  {meta.subtitle}
                </p>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12] text-balance">
                  {meta.heroHeadline}
                </h1>
                <p className="text-sm sm:text-base text-stone-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  {meta.heroSubtext}
                </p>
              </div>

              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href="#kataloq"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    <span>Məhsullara bax</span>
                  </a>
                  {whatsappOrderHref && cartItems.length === 0 ? (
                    <a
                      href={whatsappOrderHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-stone-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold whitespace-nowrap transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>WhatsApp ilə yaz</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="md:hidden inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                    <span>{theme === 'dark' ? 'Gündüz' : 'Gecə'}</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 dark:text-slate-400 tabular-nums">
                  <span>
                    <strong className="text-slate-900 dark:text-white font-semibold">
                      {baseVisibleProducts.length}
                    </strong>{' '}
                    məhsul çeşidi
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-slate-900 dark:text-white font-semibold">
                      {categories.length}
                    </strong>{' '}
                    kateqoriya
                  </span>
                  {meta.workingHours ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{meta.workingHours}</span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[420px] bg-stone-100 dark:bg-slate-900 border-t lg:border-t-0 lg:border-l border-stone-200 dark:border-slate-800">
              {!heroImgFailed ? (
                <img
                  src={heroStorefrontImg}
                  alt="Məktəbli dəftərxana və ofis ləvazımatları kataloqu"
                  className="w-full h-full object-cover lg:h-full"
                  onError={() => setHeroImgFailed(true)}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-[#13233F] to-slate-900 text-white">
                  <ShoppingCart className="w-10 h-10 text-[#F59E0B] mb-2" />
                  <p className="text-sm font-semibold">{meta.storeName}</p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Categories & Filter Controls */}
        <section
          id="kataloq"
          className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Mağaza Kataloqu
              </h2>
              <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">
                Qiymətlər və mövcudluq mağaza anbarı ilə birbaşa yenilənir
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyInStock}
                  onChange={(e) => setOnlyInStock(e.target.checked)}
                  className="w-4 h-4 rounded border-stone-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                />
                <span>Yalnız stokda olanlar</span>
              </label>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as StoreSort)}
                aria-label="Sıralama"
                className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="featured">Seçilmiş və stokda</option>
                <option value="name_asc">Ada görə (A–Z)</option>
                <option value="price_asc">Qiymət: ucuzdan bahaya</option>
                <option value="price_desc">Qiymət: bahadan ucuza</option>
              </select>
            </div>
          </div>

          {/* Search Bar & Category Tabs */}
          <div
            id="kateqoriyalar"
            className="bg-white dark:bg-[#131C31] border border-stone-200/90 dark:border-slate-800 rounded-xl p-4 space-y-4 shadow-xs"
          >
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Məhsul adı, brend və ya kateqoriya üzrə axtarın..."
                className="w-full pl-10 pr-4 py-2.5 bg-[#FAF8F4] dark:bg-slate-900 border border-stone-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {categories.length > 0 ? (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-[#13233F] dark:bg-blue-600 text-white'
                      : 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700'
                  }`}
                >
                  Hamısı ({baseVisibleProducts.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedCategory === cat.name
                        ? 'bg-[#13233F] dark:bg-blue-600 text-white'
                        : 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat.name} ({cat.count})
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Product Grid States */}
          {catalogLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-[#131C31] border border-stone-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
                >
                  <div className="h-32 rounded-lg bg-stone-100 dark:bg-slate-800 animate-pulse" />
                  <div className="h-4 w-3/4 bg-stone-200 dark:bg-slate-800 rounded animate-pulse" />
                  <div className="h-4 w-1/2 bg-stone-100 dark:bg-slate-800/70 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : catalogError ? (
            <div className="bg-white dark:bg-[#131C31] border border-red-200 dark:border-red-900 rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-red-700 dark:text-red-300">
                {catalogError}
              </p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white dark:bg-[#131C31] border border-stone-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <ShoppingBag className="w-9 h-9 text-stone-300 dark:text-slate-600 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {baseVisibleProducts.length === 0
                  ? 'Vitrinə hələ məhsul əlavə edilməyib'
                  : 'Axtarışa uyğun məhsul tapılmadı'}
              </h3>
              <p className="text-sm text-stone-600 dark:text-slate-400 max-w-md mx-auto">
                {baseVisibleProducts.length === 0
                  ? 'Mağaza sahibi idarəetmə panelindən məhsulları sayta sinxronlaşdırdıqdan sonra bütün çeşidlər burada görünəcək.'
                  : 'Axtarış sözünü və ya seçilmiş kateqoriyanı dəyişin.'}
              </p>
              {baseVisibleProducts.length === 0 ? (
                <button
                  type="button"
                  onClick={onNavigatePanel}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>İdarəetmə Panelinə keç (/panel)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                    setOnlyInStock(false);
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold border border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Filtrləri təmizlə
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProducts.map((product) => {
                const inCart = cart[product.id];
                return (
                  <article
                    key={product.id}
                    className="bg-white dark:bg-[#131C31] border border-stone-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700 transition-colors shadow-xs"
                  >
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={() => setQuickViewProduct(product)}
                        className="w-full h-36 rounded-lg bg-[#FAF8F4] dark:bg-slate-900/70 border border-stone-200/70 dark:border-slate-800 flex items-center justify-center p-4 cursor-pointer group"
                        aria-label={`${product.name} haqqında ətraflı`}
                      >
                        <ProductThumb
                          name={product.name}
                          category={product.category}
                          icon={product.icon}
                          sizeClassName="w-20 h-20 border-0 bg-transparent dark:bg-transparent"
                          imgClassName="w-16 h-16 transition-transform duration-200 group-hover:scale-105"
                        />
                      </button>

                      <div className="space-y-1.5">
                        <div className="text-xs text-stone-500 dark:text-slate-400 truncate">
                          {product.category}
                          {product.brand ? ` · ${product.brand}` : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(product)}
                          className="text-left text-base font-bold text-slate-900 dark:text-white hover:text-blue-700 dark:hover:text-blue-400 line-clamp-2 leading-snug cursor-pointer"
                        >
                          {product.name}
                        </button>
                        <div className="flex items-center gap-2 text-xs pt-0.5">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              product.inStock ? 'bg-emerald-500' : 'bg-stone-400'
                            }`}
                          />
                          <span
                            className={
                              product.inStock
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-stone-500 dark:text-slate-400'
                            }
                          >
                            {product.inStock
                              ? `Stokda var (${product.stockQuantity} ${product.unit})`
                              : 'Hazırda bitib'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="leading-tight">
                        <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatMoney(product.salePrice)}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-slate-400">
                          1 {product.unit}
                        </div>
                      </div>

                      {!product.inStock ? (
                        <span className="text-xs font-medium text-stone-400 dark:text-slate-500">
                          Stokda yoxdur
                        </span>
                      ) : inCart ? (
                        <div className="inline-flex items-center border border-stone-300 dark:border-slate-700 rounded-lg bg-[#FAF8F4] dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => adjustCartQty(product.id, -1)}
                            className="p-2 text-slate-700 dark:text-slate-200 hover:bg-stone-200/60 dark:hover:bg-slate-800 cursor-pointer"
                            aria-label="Miqdarı azalt"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {inCart.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustCartQty(product.id, 1)}
                            disabled={inCart.quantity >= Math.floor(product.stockQuantity)}
                            className="p-2 text-slate-700 dark:text-slate-200 hover:bg-stone-200/60 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                            aria-label="Miqdarı artır"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addToCart(product)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#13233F] dark:bg-blue-600 hover:bg-[#1E355E] dark:hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Səbətə at</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Clean Footer */}
      <footer
        id="elaqe"
        className="bg-white dark:bg-[#0F172A] border-t border-stone-200 dark:border-slate-800"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-white">
              <ShoppingCart className="w-4 h-4 text-[#F59E0B]" />
              <span>{meta.storeName}</span>
            </div>
            <p className="text-xs text-stone-600 dark:text-slate-400 leading-relaxed max-w-xs">
              {meta.subtitle}
            </p>
          </div>

          <div className="space-y-2 text-xs text-stone-600 dark:text-slate-400">
            <div className="font-semibold text-slate-900 dark:text-white text-sm">
              Əlaqə məlumatları
            </div>
            {meta.address ? (
              <div className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-stone-400" />
                <span>{meta.address}</span>
              </div>
            ) : null}
            {meta.phone ? (
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                <a
                  href={`tel:${meta.phone}`}
                  className="hover:text-slate-900 dark:hover:text-white"
                >
                  {meta.phone}
                </a>
              </div>
            ) : null}
            {meta.workingHours ? (
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 shrink-0 text-stone-400" />
                <span>{meta.workingHours}</span>
              </div>
            ) : null}
            {whatsappDigits ? (
              <div className="pt-1">
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp dəstəyi</span>
                </a>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col md:items-end justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={onNavigatePanel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 font-semibold self-start md:self-end cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Mağaza Paneli (/panel)</span>
            </button>
            <p className="text-stone-500 dark:text-slate-500">
              © {new Date().getFullYear()} {meta.storeName} · Bütün hüquqlar qorunur
            </p>
          </div>
        </div>
      </footer>

      {/* Product Quick View Modal */}
      {quickViewProduct ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#131C31] border border-stone-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  {quickViewProduct.category}
                  {quickViewProduct.brand ? ` · ${quickViewProduct.brand}` : ''}
                </p>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {quickViewProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuickViewProduct(null)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="h-44 rounded-xl bg-[#FAF8F4] dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800 flex items-center justify-center">
              <ProductThumb
                name={quickViewProduct.name}
                category={quickViewProduct.category}
                icon={quickViewProduct.icon}
                sizeClassName="w-28 h-28 border-0 bg-transparent dark:bg-transparent"
                imgClassName="w-24 h-24"
              />
            </div>

            <div className="flex items-center justify-between text-sm">
              <div>
                <div className="text-xs text-stone-500 dark:text-slate-400">
                  Satış qiyməti
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatMoney(quickViewProduct.salePrice)}{' '}
                  <span className="text-xs font-normal text-stone-500">
                    / {quickViewProduct.unit}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-stone-500 dark:text-slate-400">
                  Mövcudluq
                </div>
                <div
                  className={`text-xs font-semibold ${
                    quickViewProduct.inStock
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-stone-500'
                  }`}
                >
                  {quickViewProduct.inStock
                    ? `${quickViewProduct.stockQuantity} ${quickViewProduct.unit} stokda`
                    : 'Bitib'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={!quickViewProduct.inStock}
                onClick={() => {
                  addToCart(quickViewProduct);
                  setQuickViewProduct(null);
                  setBagOpen(true);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {quickViewProduct.inStock ? 'Səbətə əlavə et' : 'Stokda yoxdur'}
              </button>
              <button
                type="button"
                onClick={() => setQuickViewProduct(null)}
                className="py-2.5 px-4 rounded-xl border border-stone-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Bağla
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Slide-Over Shopping Bag & Order Drawer */}
      {bagOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setBagOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-full max-w-md bg-white dark:bg-[#0F172A] h-full flex flex-col shadow-2xl border-l border-stone-200 dark:border-slate-800">
            <div className="px-5 py-4 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Səbət ({cartTotalUnits})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBagOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Səbəti bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {submittedOrder ? (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <PackageCheck className="w-6 h-6 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-100">
                        Sifarişiniz qəbul olundu!
                      </h3>
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-1">
                        Sifariş nömrəsi:{' '}
                        <span className="font-mono font-bold">
                          {submittedOrder.orderNumber}
                        </span>
                      </p>
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                        Məbləğ: {formatMoney(submittedOrder.totalAmount)} · Mağaza
                        sizinlə əlaqə saxlayacaq.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {whatsappOrderHref ? (
                      <a
                        href={whatsappOrderHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>WhatsApp-da göndər</span>
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleCopySummary(submittedOrder.summaryText)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-200 cursor-pointer"
                    >
                      {copiedSummary ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Kopyalandı</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sifarişi kopyala</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : cartItems.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <ShoppingBag className="w-10 h-10 text-stone-300 dark:text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Səbətiniz boşdur
                  </p>
                  <p className="text-xs text-stone-500 dark:text-slate-400">
                    Kataloqdan məhsulları səbətə əlavə edərək birbaşa sifariş
                    verə bilərsiniz.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {cartItems.map(({ product, quantity }) => (
                      <div
                        key={product.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF8F4] dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProductThumb
                            name={product.name}
                            category={product.category}
                            icon={product.icon}
                            sizeClassName="w-10 h-10"
                            imgClassName="w-8 h-8"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {product.name}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-slate-400">
                              {formatMoney(product.salePrice)} × {quantity}{' '}
                              {product.unit} ={' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {formatMoney(quantity * product.salePrice)}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => adjustCartQty(product.id, -1)}
                            className="p-1.5 rounded-md border border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                            aria-label="Azalt"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-mono font-bold tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustCartQty(product.id, 1)}
                            disabled={quantity >= Math.floor(product.stockQuantity)}
                            className="p-1.5 rounded-md border border-stone-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                            aria-label="Artır"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromCart(product.id)}
                            className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md cursor-pointer"
                            aria-label="Səbətdən sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Customer Order Form */}
                  <form
                    id="public-order-form"
                    onSubmit={handleSubmitOrder}
                    className="space-y-3 pt-4 border-t border-stone-200 dark:border-slate-800"
                  >
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Sifariş məlumatları
                    </h3>

                    {orderError ? (
                      <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                        {orderError}
                      </div>
                    ) : null}

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                        Ad və Soyad *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={PUBLIC_ORDER_LIMITS.CUSTOMER_NAME_MAX}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Məs: Elvin Məmmədov"
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                        Əlaqə nömrəsi *
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={PUBLIC_ORDER_LIMITS.CUSTOMER_PHONE_MAX}
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Məs: 050 123 45 67"
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                        Çatdırılma ünvanı (istəyə bağlı)
                      </label>
                      <input
                        type="text"
                        maxLength={PUBLIC_ORDER_LIMITS.DELIVERY_ADDRESS_MAX}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        placeholder="Mağazadan götürəcəyəm və ya ünvan..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-slate-300 mb-1">
                        Əlavə qeyd (istəyə bağlı)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={PUBLIC_ORDER_LIMITS.NOTE_MAX}
                        value={orderNote}
                        onChange={(e) => setOrderNote(e.target.value)}
                        placeholder="Məs: Rəng və ya çatdırılma vaxtı barədə qeyd..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </form>
                </>
              )}
            </div>

            {cartItems.length > 0 && !submittedOrder ? (
              <div className="p-5 border-t border-stone-200 dark:border-slate-800 bg-[#FAF8F4] dark:bg-slate-900/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-stone-600 dark:text-slate-400">
                    Cəmi ödəniləcək
                  </span>
                  <span className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(cartTotalAmount)}
                  </span>
                </div>

                {metaLoaded && !meta.ownerId ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Onlayn sifariş qəbulu mağaza admini tərəfindən aktivləşdirilməlidir.
                  </p>
                ) : null}

                <button
                  type="submit"
                  form="public-order-form"
                  disabled={submittingOrder || (metaLoaded && !meta.ownerId)}
                  className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  {submittingOrder ? 'Göndərilir...' : 'Sifarişi Göndər'}
                </button>
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
