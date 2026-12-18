import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Filter,
  Heart,
  Home,
  Layers,
  LayoutGrid,
  List,
  LogIn,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  Minus,
  Moon,
  Package,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Sun,
  Tag,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { db, STOREFRONT_OWNER_EMAIL } from '../firebase';
import {
  DEFAULT_STOREFRONT_META,
  PROMO_CODE_PATTERN,
  PUBLIC_ORDER_LIMITS,
  type PromoCodeRecord,
  type PublicOrderCustomerType,
  type PublicOrderDeliveryMethod,
  type PublicOrderItem,
  type PublicOrderPaymentMethod,
  type PublicProduct,
  type StorefrontCategoryConfig,
  type StorefrontMeta,
  type UsageScope,
} from '../types/inventory';
import { isValidStationeryIconId } from '../utils/stationeryAssets';
import {
  FEATURED_BRANDS,
  FREE_COURIER_THRESHOLD_AZN,
  getProductPriceTiers,
  getStorefrontCategoryImage,
  matchStorefrontCategoryMeta,
  normalizeAz,
  resolveTieredUnitPrice,
  STANDARD_COURIER_FEE_AZN,
  STOREFRONT_CATEGORIES,
  STOREFRONT_HERO_IMAGES,
  type StorefrontCategoryId,
} from '../utils/storefrontCatalog';
import { navigateAppRoute } from '../utils/appRoute';
import type { AppTheme } from '../utils/theme';
import { normalizePromoCodeInput } from './CampaignsModule';
import type { ServerAuthSession } from './AuthScreen';
import { CustomerAuthModal } from './CustomerAuthModal';
import { NewYearSnowOverlay } from './NewYearSnowOverlay';
import { ProductThumb } from './ProductThumb';
import { StorefrontBrandLogo } from './StorefrontBrandLogo';
import { StorefrontWelcomeNoticeModal } from './StorefrontWelcomeNoticeModal';

interface PublicStorefrontProps {
  theme: AppTheme;
  onToggleTheme: () => void;
  onOpenLogin?: () => void;
  customerUser?: {
    displayName: string;
    email: string;
    phone?: string;
    isAdminStaff?: boolean;
  } | null;
  onAuthSessionSuccess?: (session: ServerAuthSession) => Promise<void> | void;
  onCustomerGoogleSignIn?: () => Promise<{ ok: boolean; error?: string }>;
  onCustomerSignOut?: () => Promise<void> | void;
}

interface StorefrontCartEntry {
  product: PublicProduct;
  quantity: number;
}

interface SubmittedOrderSummary {
  orderNumber: string;
  customerType: PublicOrderCustomerType;
  customerName: string;
  customerPhone: string;
  companyName?: string;
  companyTaxId?: string;
  requiresEInvoice?: boolean;
  deliveryMethod: PublicOrderDeliveryMethod;
  paymentMethod: PublicOrderPaymentMethod;
  fulfillmentLabel: string;
  subtotalAmount: number;
  discountAmount: number;
  deliveryFee: number;
  totalAmount: number;
  itemCount: number;
  createdAtIso: string;
  itemsSummary: string;
  summaryText: string;
}

type StoreSort = 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'name_asc';
type ShowcaseTab = 'all' | 'bestsellers' | 'discounts' | 'bundles';
type HeroCampaign = 'school' | 'corporate' | 'creative';
type CatalogViewMode = 'grid' | 'list';
type DrawerView = 'bag' | 'wishlist';
type CheckoutStep = 'cart' | 'checkout';

const HERO_SLIDE_ORDER: HeroCampaign[] = ['school', 'corporate', 'creative'];

const CART_STORAGE_KEY = 'mektebli_sayt_cart_v2';
const WISHLIST_STORAGE_KEY = 'mektebli_sayt_wishlist_v1';
const USER_NOTICE_SEEN_KEY = 'mektebli_sayt_user_notice_seen_rev';
const HOME_PRODUCT_PREVIEW_COUNT = 12;
const CATALOG_LOAD_STEP = 12;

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

function formatUsageScopeLabel(scope?: UsageScope): string {
  if (scope === 'school') return 'Məktəb';
  if (scope === 'office') return 'Ofis';
  if (scope === 'both') return 'Məktəb və Ofis';
  return 'Universal';
}

function formatPaymentMethodText(method: PublicOrderPaymentMethod): string {
  if (method === 'online_card') return 'Onlayn kartla ödəniş';
  if (method === 'bank_transfer') return 'Bank köçürməsi (B2B)';
  return 'Qapıda nağd / kart';
}

export function PublicStorefront({
  theme,
  onToggleTheme,
  onOpenLogin,
  customerUser = null,
  onAuthSessionSuccess,
  onCustomerGoogleSignIn,
  onCustomerSignOut,
}: PublicStorefrontProps) {
  const shouldReduceMotion = useReducedMotion();
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const handleAuthNavigate = () => {
    if (onAuthSessionSuccess && onCustomerGoogleSignIn) {
      setAuthModalOpen(true);
    } else if (onOpenLogin) {
      onOpenLogin();
    } else {
      navigateAppRoute('panel');
    }
  };
  const canvasBgClass = 'bg-[#F6F8FC] dark:bg-[#070B14]';
  const heroSectionClass =
    'relative overflow-hidden bg-gradient-to-b from-white via-[#F6F8FC] to-[#EEF3FB] text-[#0B132B] border-b border-slate-200/80 dark:from-[#0B1222] dark:via-[#080E1B] dark:to-[#070B14] dark:text-white dark:border-slate-800/80';
  const primaryCtaClass =
    'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-sm shadow-blue-600/20';
  const cardActionBtnClass =
    'bg-[#0B132B] hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]';
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [meta, setMeta] = useState<StorefrontMeta>({
    ...DEFAULT_STOREFRONT_META,
    ownerId: '',
  });
  const [metaLoaded, setMetaLoaded] = useState<boolean>(false);
  const [welcomeNoticeOpen, setWelcomeNoticeOpen] = useState<boolean>(false);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Navigation, Layout & Hero Carousel state
  const [megaMenuOpen, setMegaMenuOpen] = useState<boolean>(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [desktopFiltersOpen, setDesktopFiltersOpen] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<CatalogViewMode>('grid');
  const [heroCampaign, setHeroCampaign] = useState<HeroCampaign>('school');
  const [heroPaused, setHeroPaused] = useState<boolean>(false);
  const [heroImgFailedMap, setHeroImgFailedMap] = useState<Record<string, boolean>>({});
  const [failedImageKeys, setFailedImageKeys] = useState<Record<string, boolean>>({});

  // Smart search & Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchFocused, setSearchFocused] = useState<boolean>(false);
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('all');
  const [selectedCategoryPillar, setSelectedCategoryPillar] = useState<
    'all' | StorefrontCategoryId
  >('all');
  const [selectedCustomCategory, setSelectedCustomCategory] = useState<string | null>(
    null
  );
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('all');
  const [selectedUsageScope, setSelectedUsageScope] = useState<'all' | 'school' | 'office'>('all');
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [maxPriceFilter, setMaxPriceFilter] = useState<number>(0);
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [onlyDiscounted, setOnlyDiscounted] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<StoreSort>('featured');
  const [visibleCount, setVisibleCount] = useState<number>(HOME_PRODUCT_PREVIEW_COUNT);

  // Card quantity draft state
  const [cardQuantities, setCardQuantities] = useState<Record<string, number>>({});

  // Persistent Cart, Wishlist, Compare & History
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

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as string[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Drawers & Modals
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerView, setDrawerView] = useState<DrawerView>('bag');
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>('cart');

  // PDP Modal state
  const [pdpProduct, setPdpProduct] = useState<PublicProduct | null>(null);
  const [pdpQty, setPdpQty] = useState<number>(1);
  const [pdpActiveImageIdx, setPdpActiveImageIdx] = useState<number>(0);
  const [pdpCustomImgFailed, setPdpCustomImgFailed] = useState<boolean>(false);

  // Feedback toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Checkout Form & Promo
  const [promoInput, setPromoInput] = useState<string>('');
  const [appliedPromo, setAppliedPromo] = useState<PromoCodeRecord | null>(null);
  const [promoBusy, setPromoBusy] = useState<boolean>(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  const [customerType, setCustomerType] = useState<PublicOrderCustomerType>('retail');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>('');
  const [companyTaxId, setCompanyTaxId] = useState<string>('');
  const [contactPerson, setContactPerson] = useState<string>('');
  const [requiresEInvoice, setRequiresEInvoice] = useState<boolean>(true);
  const [deliveryMethod, setDeliveryMethod] =
    useState<PublicOrderDeliveryMethod>('courier');
  const [paymentMethod, setPaymentMethod] =
    useState<PublicOrderPaymentMethod>('cash_on_delivery');
  const [deliveryAddress, setDeliveryAddress] = useState<string>('');
  const [orderNote, setOrderNote] = useState<string>('');
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] =
    useState<SubmittedOrderSummary | null>(null);
  const [copiedOrderNo, setCopiedOrderNo] = useState<string | null>(null);

  const megaMenuRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (shouldReduceMotion || heroPaused) return;
    const timer = window.setInterval(() => {
      setHeroCampaign((prev) => {
        const idx = HERO_SLIDE_ORDER.indexOf(prev);
        return HERO_SLIDE_ORDER[(idx + 1) % HERO_SLIDE_ORDER.length];
      });
    }, 7000);
    return () => window.clearInterval(timer);
  }, [shouldReduceMotion, heroPaused]);

  useEffect(() => {
    if (!pdpProduct && !drawerOpen && !mobileFiltersOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pdpProduct) setPdpProduct(null);
        else if (drawerOpen) setDrawerOpen(false);
        else if (mobileFiltersOpen) setMobileFiltersOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdpProduct, drawerOpen, mobileFiltersOpen]);

  useEffect(() => {
    if (!customerUser) return;
    if (customerUser.displayName) {
      setCustomerName((prev) => (prev.trim() ? prev : customerUser.displayName));
    }
    if (customerUser.phone) {
      setCustomerPhone((prev) => (prev.trim() ? prev : customerUser.phone || ''));
    }
  }, [customerUser]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (megaMenuRef.current && !megaMenuRef.current.contains(e.target as Node)) {
        setMegaMenuOpen(false);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // Ignore
    }
  }, [wishlistIds]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2400);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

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
            sku: typeof data.sku === 'string' && data.sku ? data.sku : undefined,
            subCategory:
              typeof data.subCategory === 'string' && data.subCategory
                ? data.subCategory
                : undefined,
            usageScope:
              data.usageScope === 'school' ||
              data.usageScope === 'office' ||
              data.usageScope === 'both'
                ? data.usageScope
                : undefined,
            compareAtPrice:
              typeof data.compareAtPrice === 'number'
                ? data.compareAtPrice
                : undefined,
            wholesalePrice:
              typeof data.wholesalePrice === 'number'
                ? data.wholesalePrice
                : undefined,
            wholesaleMinQty:
              typeof data.wholesaleMinQty === 'number'
                ? data.wholesaleMinQty
                : undefined,
            bulkPrice:
              typeof data.bulkPrice === 'number' ? data.bulkPrice : undefined,
            isBestSeller: Boolean(data.isBestSeller),
            isNewArrival: Boolean(data.isNewArrival),
            isBundle: Boolean(data.isBundle),
            dimensions:
              typeof data.dimensions === 'string' && data.dimensions
                ? data.dimensions
                : undefined,
            color:
              typeof data.color === 'string' && data.color ? data.color : undefined,
            packSize:
              typeof data.packSize === 'string' && data.packSize
                ? data.packSize
                : undefined,
            originCountry:
              typeof data.originCountry === 'string' && data.originCountry
                ? data.originCountry
                : undefined,
            description:
              typeof data.description === 'string' && data.description
                ? data.description
                : undefined,
            imageKey:
              typeof data.imageKey === 'string' && data.imageKey
                ? data.imageKey
                : undefined,
            imageUrl:
              typeof data.imageUrl === 'string' && data.imageUrl
                ? data.imageUrl
                : undefined,
            imageDataUrl:
              typeof data.imageDataUrl === 'string' && data.imageDataUrl
                ? data.imageDataUrl
                : undefined,
            visible: Boolean(data.visible),
            ownerId: String(data.ownerId || ''),
            ownerEmail:
              typeof data.ownerEmail === 'string' && data.ownerEmail
                ? data.ownerEmail.toLowerCase()
                : undefined,
            updatedAt: data.updatedAt || null,
          };
        });
        setProducts(list);
        setCatalogLoading(false);
      },
      (err) => {
        console.error('Public catalog load error:', err);
        setCatalogError('Kataloq yüklənərkən bağlantı xətası baş verdi.');
        setCatalogLoading(false);
      }
    );

    const unsubMeta = onSnapshot(
      doc(db, 'storefront_meta', 'main'),
      (snap) => {
        if (!snap.exists()) {
          setMeta({ ...DEFAULT_STOREFRONT_META, ownerId: '' });
          setMetaLoaded(true);
          return;
        }
        const data = snap.data();
        const brands = Array.isArray(data.brands)
          ? data.brands
              .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
              .map((b) => b.trim())
          : [];
        const storefrontCategories: StorefrontCategoryConfig[] = Array.isArray(
          data.storefrontCategories
        )
          ? data.storefrontCategories
              .map((item) => {
                if (!item || typeof item !== 'object') return null;
                const rec = item as Record<string, unknown>;
                const name = typeof rec.name === 'string' ? rec.name.trim() : '';
                if (!name) return null;
                const subs = Array.isArray(rec.subCategories)
                  ? rec.subCategories
                      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                      .map((s) => s.trim())
                  : [];
                return { name, subCategories: subs };
              })
              .filter((v): v is StorefrontCategoryConfig => v !== null)
          : [];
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
          courierFee:
            typeof data.courierFee === 'number' &&
            Number.isFinite(data.courierFee) &&
            data.courierFee >= 0
              ? data.courierFee
              : DEFAULT_STOREFRONT_META.courierFee,
          freeCourierThreshold:
            typeof data.freeCourierThreshold === 'number' &&
            Number.isFinite(data.freeCourierThreshold) &&
            data.freeCourierThreshold >= 0
              ? data.freeCourierThreshold
              : DEFAULT_STOREFRONT_META.freeCourierThreshold,
          brands,
          storefrontCategories,
          promoBannerEnabled: Boolean(data.promoBannerEnabled),
          promoBannerBadge:
            typeof data.promoBannerBadge === 'string' && data.promoBannerBadge.trim()
              ? data.promoBannerBadge.trim()
              : DEFAULT_STOREFRONT_META.promoBannerBadge,
          promoBannerText:
            typeof data.promoBannerText === 'string' ? data.promoBannerText.trim() : '',
          promoBannerLink:
            typeof data.promoBannerLink === 'string' ? data.promoBannerLink.trim() : '',
          newYearThemeEnabled:
            typeof data.newYearThemeEnabled === 'boolean'
              ? data.newYearThemeEnabled
              : true,
          userNoticeEnabled:
            typeof data.userNoticeEnabled === 'boolean'
              ? data.userNoticeEnabled
              : true,
          userNoticeBadge:
            typeof data.userNoticeBadge === 'string' && data.userNoticeBadge.trim()
              ? data.userNoticeBadge.trim()
              : DEFAULT_STOREFRONT_META.userNoticeBadge,
          userNoticeTitle:
            typeof data.userNoticeTitle === 'string' && data.userNoticeTitle.trim()
              ? data.userNoticeTitle.trim()
              : DEFAULT_STOREFRONT_META.userNoticeTitle,
          userNoticeMessage:
            typeof data.userNoticeMessage === 'string'
              ? data.userNoticeMessage.trim()
              : DEFAULT_STOREFRONT_META.userNoticeMessage,
          userNoticeHighlight:
            typeof data.userNoticeHighlight === 'string'
              ? data.userNoticeHighlight.trim()
              : DEFAULT_STOREFRONT_META.userNoticeHighlight,
          userNoticeCtaLabel:
            typeof data.userNoticeCtaLabel === 'string'
              ? data.userNoticeCtaLabel.trim()
              : DEFAULT_STOREFRONT_META.userNoticeCtaLabel,
          userNoticeCtaTarget:
            typeof data.userNoticeCtaTarget === 'string'
              ? data.userNoticeCtaTarget.trim()
              : DEFAULT_STOREFRONT_META.userNoticeCtaTarget,
          userNoticeRevision:
            typeof data.userNoticeRevision === 'number' &&
            Number.isInteger(data.userNoticeRevision) &&
            data.userNoticeRevision >= 1
              ? data.userNoticeRevision
              : DEFAULT_STOREFRONT_META.userNoticeRevision,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
          ownerEmail:
            typeof data.ownerEmail === 'string' ? data.ownerEmail.toLowerCase() : '',
          updatedAt: data.updatedAt || null,
        });
        setMetaLoaded(true);
      },
      (err) => {
        console.error('Storefront meta load error:', err);
        setMetaLoaded(true);
      }
    );

    return () => {
      unsubProducts();
      unsubMeta();
    };
  }, []);

  const currentNoticeRevision =
    typeof meta.userNoticeRevision === 'number' && meta.userNoticeRevision >= 1
      ? meta.userNoticeRevision
      : 1;

  useEffect(() => {
    if (!metaLoaded) return;
    if (meta.userNoticeEnabled === false) {
      setWelcomeNoticeOpen(false);
      return;
    }
    const hasTitle = Boolean(
      (meta.userNoticeTitle ?? DEFAULT_STOREFRONT_META.userNoticeTitle ?? '').trim()
    );
    if (!hasTitle) return;

    let seenRev = '';
    try {
      seenRev = window.localStorage.getItem(USER_NOTICE_SEEN_KEY) || '';
    } catch {
      seenRev = '';
    }
    if (seenRev === String(currentNoticeRevision)) return;

    const timer = window.setTimeout(() => {
      setWelcomeNoticeOpen(true);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    metaLoaded,
    meta.userNoticeEnabled,
    meta.userNoticeTitle,
    currentNoticeRevision,
  ]);

  const storefrontProducts = useMemo(() => {
    const targetEmail = STOREFRONT_OWNER_EMAIL.toLowerCase();
    const targetOwnerId =
      meta.ownerEmail?.toLowerCase() === targetEmail && meta.ownerId
        ? meta.ownerId
        : '';
    const hasScopedCatalog =
      Boolean(targetOwnerId) ||
      products.some((p) => p.ownerEmail?.toLowerCase() === targetEmail);
    if (!hasScopedCatalog) {
      return products;
    }
    return products.filter((p) => {
      if (p.ownerEmail) {
        return p.ownerEmail.toLowerCase() === targetEmail;
      }
      if (targetOwnerId) {
        return p.ownerId === targetOwnerId;
      }
      return false;
    });
  }, [products, meta.ownerEmail, meta.ownerId]);

  useEffect(() => {
    if (storefrontProducts.length === 0) return;
    const byId = new Map(storefrontProducts.map((p) => [p.id, p]));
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
          live.wholesalePrice !== entry.product.wholesalePrice ||
          live.bulkPrice !== entry.product.bulkPrice ||
          live.name !== entry.product.name ||
          live.stockQuantity !== entry.product.stockQuantity ||
          live.imageUrl !== entry.product.imageUrl ||
          live.imageDataUrl !== entry.product.imageDataUrl
        ) {
          changed = true;
        }
        next[id] = { product: live, quantity: clampedQty };
      }
      return changed ? next : prev;
    });
  }, [storefrontProducts]);

  const baseVisibleProducts = useMemo(() => {
    return storefrontProducts.filter((p) => meta.showOutOfStock || p.inStock);
  }, [storefrontProducts, meta.showOutOfStock]);

  const catalogMaxPrice = useMemo(() => {
    if (baseVisibleProducts.length === 0) return 100;
    const maxVal = Math.max(...baseVisibleProducts.map((p) => p.salePrice));
    return Math.max(10, Math.ceil(maxVal));
  }, [baseVisibleProducts]);

  useEffect(() => {
    if (maxPriceFilter === 0 || maxPriceFilter > catalogMaxPrice) {
      setMaxPriceFilter(catalogMaxPrice);
    }
  }, [catalogMaxPrice, maxPriceFilter]);

  const effectiveMaxPrice = maxPriceFilter > 0 ? maxPriceFilter : catalogMaxPrice;

  const availableBrands = useMemo(() => {
    const counts = new Map<string, number>();
    const hasMetaBrands = Array.isArray(meta.brands) && meta.brands.length > 0;
    if (hasMetaBrands) {
      for (const b of meta.brands!) counts.set(b, 0);
    } else if (baseVisibleProducts.length === 0) {
      for (const b of FEATURED_BRANDS) counts.set(b, 0);
    }
    for (const p of baseVisibleProducts) {
      if (p.brand) {
        counts.set(p.brand, (counts.get(p.brand) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .filter(
        ([name, count]) =>
          count > 0 ||
          Boolean(meta.brands?.includes(name)) ||
          baseVisibleProducts.length === 0
      )
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'az'));
  }, [baseVisibleProducts, meta.brands]);

  const popularBrandLinks = useMemo(() => {
    const fromCatalog = availableBrands.map((b) => b.name).slice(0, 4);
    return fromCatalog.length > 0
      ? fromCatalog
      : ['SvetoCopy', 'Maped', 'Deli', 'Faber-Castell'];
  }, [availableBrands]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<StorefrontCategoryId, number>();
    for (const c of STOREFRONT_CATEGORIES) counts.set(c.id, 0);
    for (const p of baseVisibleProducts) {
      const metaMatch = matchStorefrontCategoryMeta(p.category, p.name);
      if (metaMatch) {
        counts.set(metaMatch.id, (counts.get(metaMatch.id) || 0) + 1);
      }
    }
    return counts;
  }, [baseVisibleProducts]);

  const customCategoriesList = useMemo(() => {
    const customMap = new Map<string, { name: string; count: number; subCategories: string[] }>();
    const pillarNorms = new Set(STOREFRONT_CATEGORIES.map((c) => normalizeAz(c.title)));
    const registerCustom = (rawName: string, subList: string[] = []) => {
      const trimmed = rawName.trim();
      if (!trimmed || trimmed.toLowerCase() === 'digər') return;
      if (pillarNorms.has(normalizeAz(trimmed))) return;
      if (matchStorefrontCategoryMeta(trimmed)) return;
      const key = normalizeAz(trimmed);
      const existing = customMap.get(key);
      if (!existing) {
        customMap.set(key, { name: trimmed, count: 0, subCategories: [...subList] });
      } else {
        for (const sub of subList) {
          if (!existing.subCategories.includes(sub)) existing.subCategories.push(sub);
        }
      }
    };

    for (const cfg of meta.storefrontCategories || []) {
      registerCustom(cfg.name, cfg.subCategories || []);
    }
    for (const p of baseVisibleProducts) {
      if (!matchStorefrontCategoryMeta(p.category, p.name)) {
        registerCustom(p.category, p.subCategory ? [p.subCategory] : []);
        const entry = customMap.get(normalizeAz(p.category));
        if (entry) entry.count += 1;
      }
    }
    return Array.from(customMap.values());
  }, [meta.storefrontCategories, baseVisibleProducts]);

  const activeCategoryMeta = useMemo(
    () =>
      selectedCategoryPillar === 'all'
        ? null
        : STOREFRONT_CATEGORIES.find((c) => c.id === selectedCategoryPillar) || null,
    [selectedCategoryPillar]
  );

  const activeSubCategories = useMemo(() => {
    if (selectedCategoryPillar !== 'all' && activeCategoryMeta) {
      const configured = (meta.storefrontCategories || []).find(
        (cfg) =>
          normalizeAz(cfg.name) === normalizeAz(activeCategoryMeta.title) ||
          activeCategoryMeta.aliases.some((a) => normalizeAz(cfg.name).includes(normalizeAz(a)))
      );
      const merged = new Set<string>(
        configured && configured.subCategories.length > 0
          ? configured.subCategories
          : activeCategoryMeta.subCategories
      );
      for (const p of baseVisibleProducts) {
        if (
          p.subCategory &&
          matchStorefrontCategoryMeta(p.category, p.name)?.id === selectedCategoryPillar
        ) {
          merged.add(p.subCategory);
        }
      }
      return Array.from(merged);
    }
    if (selectedCustomCategory) {
      const found = customCategoriesList.find(
        (c) => normalizeAz(c.name) === normalizeAz(selectedCustomCategory)
      );
      return found ? found.subCategories : [];
    }
    return [];
  }, [
    selectedCategoryPillar,
    activeCategoryMeta,
    selectedCustomCategory,
    meta.storefrontCategories,
    baseVisibleProducts,
    customCategoriesList,
  ]);

  const instantSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return baseVisibleProducts
      .filter((p) =>
        `${p.name} ${p.brand || ''} ${p.sku || ''} ${p.productId} ${p.category} ${
          p.subCategory || ''
        }`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 6);
  }, [baseVisibleProducts, searchQuery]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = baseVisibleProducts.filter((p) => {
      if (showcaseTab === 'bestsellers' && !p.isBestSeller) return false;
      if (
        showcaseTab === 'discounts' &&
        !(typeof p.compareAtPrice === 'number' && p.compareAtPrice > p.salePrice)
      ) {
        return false;
      }
      if (showcaseTab === 'bundles' && !p.isBundle) return false;

      if (selectedCategoryPillar !== 'all') {
        const matched = matchStorefrontCategoryMeta(p.category, p.name);
        if (!matched || matched.id !== selectedCategoryPillar) return false;
      } else if (selectedCustomCategory) {
        if (normalizeAz(p.category) !== normalizeAz(selectedCustomCategory)) {
          return false;
        }
      }

      if (
        selectedSubCategory !== 'all' &&
        (p.subCategory || '').toLowerCase() !== selectedSubCategory.toLowerCase()
      ) {
        return false;
      }

      if (selectedUsageScope !== 'all') {
        const scope = p.usageScope || 'both';
        if (scope !== 'both' && scope !== selectedUsageScope) return false;
      }

      if (selectedBrands.length > 0 && !selectedBrands.includes(p.brand || '')) {
        return false;
      }

      if (p.salePrice > effectiveMaxPrice + 0.001) return false;
      if (onlyInStock && !p.inStock) return false;
      if (
        onlyDiscounted &&
        !(typeof p.compareAtPrice === 'number' && p.compareAtPrice > p.salePrice)
      ) {
        return false;
      }

      if (q) {
        const hay = `${p.name} ${p.brand || ''} ${p.sku || ''} ${p.productId} ${
          p.category
        } ${p.subCategory || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'price_asc') return a.salePrice - b.salePrice;
      if (sortBy === 'price_desc') return b.salePrice - a.salePrice;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, 'az');
      if (sortBy === 'newest') {
        const aNew = a.isNewArrival ? 1 : 0;
        const bNew = b.isNewArrival ? 1 : 0;
        if (aNew !== bNew) return bNew - aNew;
        return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
      }
      if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
      const aPop = (a.isBestSeller ? 2 : 0) + (a.isBundle ? 1 : 0);
      const bPop = (b.isBestSeller ? 2 : 0) + (b.isBundle ? 1 : 0);
      if (aPop !== bPop) return bPop - aPop;
      return (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0);
    });
    return sorted;
  }, [
    baseVisibleProducts,
    showcaseTab,
    selectedCategoryPillar,
    selectedCustomCategory,
    selectedSubCategory,
    selectedUsageScope,
    selectedBrands,
    effectiveMaxPrice,
    onlyInStock,
    onlyDiscounted,
    searchQuery,
    sortBy,
  ]);

  const isCatalogFiltered =
    Boolean(searchQuery.trim()) ||
    showcaseTab !== 'all' ||
    selectedCategoryPillar !== 'all' ||
    Boolean(selectedCustomCategory) ||
    selectedSubCategory !== 'all' ||
    selectedUsageScope !== 'all' ||
    selectedBrands.length > 0 ||
    onlyInStock ||
    onlyDiscounted;

  useEffect(() => {
    setVisibleCount(
      isCatalogFiltered ? CATALOG_LOAD_STEP : HOME_PRODUCT_PREVIEW_COUNT
    );
  }, [
    isCatalogFiltered,
    showcaseTab,
    selectedCategoryPillar,
    selectedCustomCategory,
    selectedSubCategory,
    selectedUsageScope,
    selectedBrands,
    effectiveMaxPrice,
    onlyInStock,
    onlyDiscounted,
    searchQuery,
    sortBy,
  ]);

  const displayedProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const cartItems = useMemo(() => Object.values(cart), [cart]);
  const cartTotalUnits = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const pricedCartLines = useMemo(() => {
    return cartItems.map((entry) => {
      const tier = resolveTieredUnitPrice(entry.product, entry.quantity);
      const lineTotal = Math.round(entry.quantity * tier.unitPrice * 100) / 100;
      const retailLineTotal =
        Math.round(entry.quantity * entry.product.salePrice * 100) / 100;
      const wholesaleSaved = Math.max(
        0,
        Math.round((retailLineTotal - lineTotal) * 100) / 100
      );
      return {
        ...entry,
        effectiveUnitPrice: tier.unitPrice,
        tierLabel: tier.tierLabel,
        isDiscountedTier: tier.isDiscountedTier,
        lineTotal,
        wholesaleSaved,
      };
    });
  }, [cartItems]);

  const cartSubtotal = useMemo(
    () =>
      Math.round(
        pricedCartLines.reduce((sum, item) => sum + item.lineTotal, 0) * 100
      ) / 100,
    [pricedCartLines]
  );

  const promoResult = useMemo(() => {
    if (!appliedPromo) return null;
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!appliedPromo.active) {
      return { valid: false as const, error: 'Bu promo-kod deaktiv edilib.' };
    }
    if (appliedPromo.expiresAt && appliedPromo.expiresAt < todayIso) {
      return { valid: false as const, error: 'Bu promo-kodun bitmə tarixi keçib.' };
    }
    if (
      typeof appliedPromo.usageLimit === 'number' &&
      appliedPromo.usedCount >= appliedPromo.usageLimit
    ) {
      return { valid: false as const, error: 'Bu promo-kodun istifadə limiti dolub.' };
    }
    if (cartSubtotal < appliedPromo.minSubtotal) {
      return {
        valid: false as const,
        error: `${appliedPromo.code} kodu üçün minimum sifariş məbləği ${appliedPromo.minSubtotal.toFixed(0)} ₼ olmalıdır.`,
      };
    }
    const discountAmount =
      Math.round(cartSubtotal * (appliedPromo.percent / 100) * 100) / 100;
    return {
      valid: true as const,
      code: appliedPromo.code,
      percent: appliedPromo.percent,
      discountAmount,
      label: `${appliedPromo.code} — ${appliedPromo.label} (-${appliedPromo.percent}%)`,
    };
  }, [appliedPromo, cartSubtotal]);

  const promoDiscountAmount =
    promoResult && promoResult.valid ? promoResult.discountAmount : 0;

  const afterPromoSubtotal = Math.max(
    0,
    Math.round((cartSubtotal - promoDiscountAmount) * 100) / 100
  );

  const effectiveCourierFee =
    typeof meta.courierFee === 'number' &&
    Number.isFinite(meta.courierFee) &&
    meta.courierFee >= 0
      ? meta.courierFee
      : STANDARD_COURIER_FEE_AZN;

  const effectiveFreeThreshold =
    typeof meta.freeCourierThreshold === 'number' &&
    Number.isFinite(meta.freeCourierThreshold) &&
    meta.freeCourierThreshold >= 0
      ? meta.freeCourierThreshold
      : FREE_COURIER_THRESHOLD_AZN;

  const deliveryFee =
    cartItems.length === 0 ||
    deliveryMethod === 'pickup' ||
    effectiveFreeThreshold === 0 ||
    afterPromoSubtotal >= effectiveFreeThreshold
      ? 0
      : effectiveCourierFee;

  const cartFinalTotal =
    Math.round((afterPromoSubtotal + deliveryFee) * 100) / 100;

  const wishlistProducts = useMemo(() => {
    const byId = new Map(storefrontProducts.map((p) => [p.id, p]));
    return wishlistIds
      .map((id) => byId.get(id))
      .filter((p): p is PublicProduct => Boolean(p));
  }, [storefrontProducts, wishlistIds]);

  const pdpRelatedProducts = useMemo(() => {
    if (!pdpProduct) return [];
    const pdpCat = matchStorefrontCategoryMeta(pdpProduct.category, pdpProduct.name);
    return baseVisibleProducts
      .filter((p) => p.id !== pdpProduct.id)
      .filter((p) => {
        if (pdpCat) {
          return matchStorefrontCategoryMeta(p.category, p.name)?.id === pdpCat.id;
        }
        return p.category === pdpProduct.category;
      })
      .slice(0, 4);
  }, [pdpProduct, baseVisibleProducts]);

  const getCardQty = (product: PublicProduct) => {
    const raw = cardQuantities[product.id] ?? 1;
    const max = Math.max(1, Math.floor(product.stockQuantity));
    return Math.min(max, Math.max(1, raw));
  };

  const setCardQty = (product: PublicProduct, next: number) => {
    const max = Math.max(1, Math.floor(product.stockQuantity));
    setCardQuantities((prev) => ({
      ...prev,
      [product.id]: Math.min(max, Math.max(1, next)),
    }));
  };

  const addToCart = (product: PublicProduct, qtyToAdd = 1) => {
    if (!product.inStock) return;
    const safeAdd = Math.max(1, Math.floor(qtyToAdd));
    setSubmittedOrder(null);
    setOrderError(null);
    setCart((prev) => {
      const existing = prev[product.id];
      const maxStock = Math.max(1, Math.floor(product.stockQuantity));
      const nextQty = existing
        ? Math.min(maxStock, existing.quantity + safeAdd)
        : Math.min(maxStock, safeAdd);
      return {
        ...prev,
        [product.id]: { product, quantity: nextQty },
      };
    });
    setToastMessage(`"${product.name}" səbətə əlavə edildi`);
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

  const toggleWishlist = (product: PublicProduct) => {
    setWishlistIds((prev) => {
      if (prev.includes(product.id)) {
        setToastMessage('Seçilmişlərdən çıxarıldı');
        return prev.filter((id) => id !== product.id);
      }
      setToastMessage('Seçilmişlərə əlavə edildi');
      return [product.id, ...prev].slice(0, 30);
    });
  };

  const openPdp = (product: PublicProduct) => {
    setPdpProduct(product);
    setPdpQty(1);
    setPdpActiveImageIdx(0);
    setPdpCustomImgFailed(false);
  };

  const jumpToCategoryPillar = (
    pillarId: 'all' | StorefrontCategoryId,
    subCat = 'all'
  ) => {
    setSelectedCategoryPillar(pillarId);
    setSelectedCustomCategory(null);
    setSelectedSubCategory(subCat);
    setShowcaseTab('all');
    setMegaMenuOpen(false);
    const el = document.getElementById('kataloq');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const jumpToBannerCategory = (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    const pillar = matchStorefrontCategoryMeta(clean);
    if (pillar) {
      jumpToCategoryPillar(pillar.id);
      return;
    }
    const custom = customCategoriesList.find(
      (c) => normalizeAz(c.name) === normalizeAz(clean)
    );
    if (custom) {
      setSelectedCategoryPillar('all');
      setSelectedCustomCategory(custom.name);
      setSelectedSubCategory('all');
      setShowcaseTab('all');
    } else {
      setSearchQuery(clean);
    }
    document.getElementById('kataloq')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const markWelcomeNoticeSeen = () => {
    try {
      window.localStorage.setItem(
        USER_NOTICE_SEEN_KEY,
        String(currentNoticeRevision)
      );
    } catch {
      // Ignore storage failures
    }
  };

  const handleCloseWelcomeNotice = () => {
    markWelcomeNoticeSeen();
    setWelcomeNoticeOpen(false);
  };

  const handleWelcomeNoticeAction = () => {
    markWelcomeNoticeSeen();
    setWelcomeNoticeOpen(false);
    const target = (
      meta.userNoticeCtaTarget ||
      DEFAULT_STOREFRONT_META.userNoticeCtaTarget ||
      'discounts'
    ).trim();
    const lowered = target.toLowerCase();
    if (!target || lowered === 'discounts') {
      setShowcaseTab('discounts');
      document
        .getElementById('kataloq')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (lowered === 'catalog' || lowered === 'all') {
      setShowcaseTab('all');
      document
        .getElementById('kataloq')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (
      /^https?:\/\//i.test(target) ||
      (target.startsWith('/') && !target.startsWith('//'))
    ) {
      window.location.assign(target);
      return;
    }
    jumpToBannerCategory(target);
  };

  const handleApplyPromo = async () => {
    setPromoError(null);
    const clean = normalizePromoCodeInput(promoInput);
    if (!clean || clean.length < 2 || !PROMO_CODE_PATTERN.test(clean)) {
      setPromoError('Düzgün promo-kod daxil edin (məs: MEKTEB15).');
      return;
    }
    setPromoBusy(true);
    try {
      const snap = await getDoc(doc(db, 'promo_codes', clean));
      if (!snap.exists()) {
        setPromoError('Bu promo-kod tapılmadı və ya aktiv deyil.');
        return;
      }
      const data = snap.data();
      const record: PromoCodeRecord = {
        id: snap.id,
        code: String(data.code || snap.id),
        label: String(data.label || 'Endirim'),
        percent: typeof data.percent === 'number' ? data.percent : 0,
        minSubtotal: typeof data.minSubtotal === 'number' ? data.minSubtotal : 0,
        expiresAt: typeof data.expiresAt === 'string' && data.expiresAt ? data.expiresAt : undefined,
        usageLimit: typeof data.usageLimit === 'number' ? data.usageLimit : undefined,
        usedCount: typeof data.usedCount === 'number' ? data.usedCount : 0,
        active: Boolean(data.active),
        ownerId: String(data.ownerId || ''),
        createdAt: data.createdAt || null,
        updatedAt: data.updatedAt || null,
      };
      const todayIso = new Date().toISOString().slice(0, 10);
      if (!record.active) {
        setPromoError('Bu promo-kod hazırda aktiv deyil.');
        return;
      }
      if (record.expiresAt && record.expiresAt < todayIso) {
        setPromoError('Bu promo-kodun bitmə tarixi keçib.');
        return;
      }
      if (
        typeof record.usageLimit === 'number' &&
        record.usedCount >= record.usageLimit
      ) {
        setPromoError('Bu promo-kodun istifadə limiti dolub.');
        return;
      }
      if (cartSubtotal < record.minSubtotal) {
        setPromoError(
          `${record.code} kodu üçün minimum sifariş məbləği ${record.minSubtotal.toFixed(0)} ₼ olmalıdır.`
        );
        return;
      }
      setAppliedPromo(record);
      setToastMessage(`${record.code} promo-kodu tətbiq edildi (-${record.percent}%)`);
    } catch (err) {
      console.error('Promo code verification failed:', err);
      setPromoError('Promo-kodu yoxlamaq mümkün olmadı.');
    } finally {
      setPromoBusy(false);
    }
  };

  const handleCustomerTypeChange = (nextType: PublicOrderCustomerType) => {
    setCustomerType(nextType);
    if (nextType === 'corporate') {
      setPaymentMethod('bank_transfer');
    } else if (paymentMethod === 'bank_transfer') {
      setPaymentMethod('cash_on_delivery');
    }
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
        'Onlayn sifariş qəbulu müvəqqəti olaraq dayandırılıb. Zəhmət olmasa mağaza ilə əlaqə saxlayın.'
      );
      return;
    }

    const cleanName = customerName
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.CUSTOMER_NAME_MAX);
    const cleanPhone = customerPhone
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.CUSTOMER_PHONE_MAX);
    const cleanCompanyName = companyName
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.COMPANY_NAME_MAX);
    const cleanTaxId = companyTaxId
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.TAX_ID_MAX);
    const cleanContactPerson = contactPerson
      .trim()
      .slice(0, PUBLIC_ORDER_LIMITS.CONTACT_PERSON_MAX);
    const cleanRawAddress = deliveryAddress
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
    if (customerType === 'corporate') {
      if (cleanCompanyName.length < 2) {
        setOrderError('Hüquqi şəxs üçün şirkətin adını daxil edin.');
        return;
      }
      if (cleanTaxId.replace(/\D/g, '').length < 9) {
        setOrderError('Şirkət VÖEN-ni düzgün daxil edin (10 rəqəm).');
        return;
      }
    }
    if (deliveryMethod === 'courier' && cleanRawAddress.length < 4) {
      setOrderError('Kuryerlə çatdırılma üçün ünvanı daxil edin.');
      return;
    }
    if (cartItems.length > PUBLIC_ORDER_LIMITS.MAX_ITEMS) {
      setOrderError(
        `Bir sifarişdə maksimum ${PUBLIC_ORDER_LIMITS.MAX_ITEMS} müxtəlif məhsul ola bilər.`
      );
      return;
    }

    const fulfillmentLabel =
      deliveryMethod === 'pickup'
        ? 'Mağazadan təhvilalma'
        : `Kuryerlə çatdırılma: ${cleanRawAddress}`;

    const finalDeliveryAddress =
      deliveryMethod === 'pickup'
        ? 'Mağazadan təhvilalma'
        : cleanRawAddress;

    const orderItems: PublicOrderItem[] = pricedCartLines
      .slice(0, PUBLIC_ORDER_LIMITS.MAX_ITEMS)
      .map((entry) => {
        const unitPrice = Math.round(entry.effectiveUnitPrice * 100) / 100;
        const quantity = Math.max(1, Math.round(entry.quantity * 100) / 100);
        const rawPid = entry.product.productId || entry.product.id || 'item';
        const safePid =
          rawPid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'item';
        return {
          productId: safePid,
          productName: entry.product.name.slice(0, 160),
          unit: entry.product.unit.slice(0, 24) || 'ədəd',
          quantity,
          unitPrice,
          lineTotal: Math.round(quantity * unitPrice * 100) / 100,
        };
      });

    const itemCount = Math.min(
      10000,
      Math.max(
        1,
        Math.round(
          orderItems.reduce((sum, item) => sum + item.quantity, 0) * 100
        ) / 100
      )
    );

    const orderId = makeOrderDocId();
    const orderNumber = makeOrderNumber();
    const payload: Record<string, unknown> = {
      orderNumber,
      storeOwnerId: meta.ownerId,
      customerName: cleanName,
      customerPhone: cleanPhone,
      customerType,
      deliveryMethod,
      paymentMethod,
      deliveryAddress: finalDeliveryAddress,
      items: orderItems,
      itemCount,
      subtotalAmount: cartSubtotal,
      deliveryFee,
      totalAmount: cartFinalTotal,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (cleanNote) {
      payload.note = cleanNote;
    }
    if (promoResult && promoResult.valid) {
      payload.promoCode = promoResult.code;
      payload.discountAmount = promoDiscountAmount;
    }
    if (customerType === 'corporate') {
      payload.companyName = cleanCompanyName;
      payload.companyTaxId = cleanTaxId;
      payload.requiresEInvoice = requiresEInvoice;
      if (cleanContactPerson) {
        payload.contactPerson = cleanContactPerson;
      }
    }

    setSubmittingOrder(true);
    try {
      await setDoc(doc(db, 'public_orders', orderId), payload);

      const summaryLines = [
        `Sifariş: ${orderNumber}`,
        `Müştəri növü: ${
          customerType === 'corporate' ? 'Hüquqi şəxs (B2B)' : 'Fiziki şəxs (Pərakəndə)'
        }`,
        `Ad: ${cleanName}`,
        `Telefon: ${cleanPhone}`,
        ...(customerType === 'corporate'
          ? [
              `Şirkət: ${cleanCompanyName} (VÖEN: ${cleanTaxId})`,
              `e-Qaimə: ${requiresEInvoice ? 'Tələb olunur' : 'Xeyr'}`,
            ]
          : []),
        `Təhvil: ${fulfillmentLabel}`,
        `Ödəniş: ${formatPaymentMethodText(paymentMethod)}`,
        '',
        ...orderItems.map(
          (item, idx) =>
            `${idx + 1}. ${item.productName} — ${item.quantity} ${item.unit} × ${item.unitPrice.toFixed(
              2
            )} ₼ = ${item.lineTotal.toFixed(2)} ₼`
        ),
        '',
        ...(promoDiscountAmount > 0 && appliedPromo
          ? [`Promo endirim (${appliedPromo.code}): -${promoDiscountAmount.toFixed(2)} ₼`]
          : []),
        `Çatdırılma: ${deliveryFee === 0 ? 'Pulsuz' : formatMoney(deliveryFee)}`,
        `Yekun cəmi: ${cartFinalTotal.toFixed(2)} ₼`,
      ];

      const summary: SubmittedOrderSummary = {
        orderNumber,
        customerType,
        customerName: cleanName,
        customerPhone: cleanPhone,
        companyName: customerType === 'corporate' ? cleanCompanyName : undefined,
        companyTaxId: customerType === 'corporate' ? cleanTaxId : undefined,
        requiresEInvoice:
          customerType === 'corporate' ? requiresEInvoice : undefined,
        deliveryMethod,
        paymentMethod,
        fulfillmentLabel,
        subtotalAmount: cartSubtotal,
        discountAmount: promoDiscountAmount,
        deliveryFee,
        totalAmount: cartFinalTotal,
        itemCount,
        createdAtIso: new Date().toISOString(),
        itemsSummary: orderItems
          .map((i) => `${i.productName} × ${i.quantity}`)
          .join(', '),
        summaryText: summaryLines.join('\n'),
      };

      setSubmittedOrder(summary);
      setCart({});
      setAppliedPromo(null);
      setPromoInput('');
      setOrderNote('');
      setCheckoutStep('cart');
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
      : whatsappDigits && pricedCartLines.length > 0
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
          [
            `Salam! ${meta.storeName} kataloqundan sifariş etmək istəyirəm:`,
            ...pricedCartLines.map(
              (item, idx) =>
                `${idx + 1}. ${item.product.name} — ${item.quantity} ${item.product.unit} (${item.lineTotal.toFixed(
                  2
                )} ₼)`
            ),
            `Cəmi: ${cartFinalTotal.toFixed(2)} ₼`,
          ].join('\n')
        )}`
      : whatsappDigits
      ? `https://wa.me/${whatsappDigits}`
      : '';

  const handleCopySummary = async (orderNumber: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOrderNo(orderNumber);
      window.setTimeout(() => setCopiedOrderNo(null), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setShowcaseTab('all');
    setSelectedCategoryPillar('all');
    setSelectedCustomCategory(null);
    setSelectedSubCategory('all');
    setSelectedUsageScope('all');
    setSelectedBrands([]);
    setMaxPriceFilter(catalogMaxPrice);
    setOnlyInStock(false);
    setOnlyDiscounted(false);
  };

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    showcaseTab !== 'all' ||
    selectedCategoryPillar !== 'all' ||
    Boolean(selectedCustomCategory) ||
    selectedSubCategory !== 'all' ||
    selectedUsageScope !== 'all' ||
    selectedBrands.length > 0 ||
    effectiveMaxPrice < catalogMaxPrice ||
    onlyInStock ||
    onlyDiscounted;

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const pdpTiers = useMemo(
    () => (pdpProduct ? getProductPriceTiers(pdpProduct) : []),
    [pdpProduct]
  );

  const pdpActiveTier = useMemo(
    () => (pdpProduct ? resolveTieredUnitPrice(pdpProduct, pdpQty) : null),
    [pdpProduct, pdpQty]
  );

  const newYearEnabled = meta.newYearThemeEnabled !== false;

  const activeFilterCount =
    (selectedCategoryPillar !== 'all' ? 1 : 0) +
    (selectedCustomCategory ? 1 : 0) +
    (selectedSubCategory !== 'all' ? 1 : 0) +
    (selectedUsageScope !== 'all' ? 1 : 0) +
    selectedBrands.length +
    (effectiveMaxPrice < catalogMaxPrice ? 1 : 0) +
    (onlyInStock ? 1 : 0) +
    (onlyDiscounted ? 1 : 0);

  const heroSlides: Array<{
    id: HeroCampaign;
    tabLabel: string;
    eyebrow: string;
    headline: string;
    subtext: string;
    ctaLabel: string;
    ctaAction: () => void;
    secondaryLabel: string;
    secondaryAction: () => void;
    image: string;
    imageAlt: string;
    captionTag: string;
    captionTitle: string;
  }> = [
    {
      id: 'school',
      tabLabel: '01. Məktəb',
      eyebrow: 'B2C · Pərakəndə Kolleksiya',
      headline: meta.heroHeadline,
      subtext: meta.heroSubtext,
      ctaLabel: 'Kataloqa keç',
      ctaAction: () => {
        setShowcaseTab('all');
        document.getElementById('kataloq')?.scrollIntoView({ behavior: 'smooth' });
      },
      secondaryLabel: 'Endirimlərə bax',
      secondaryAction: () => {
        setShowcaseTab('discounts');
        document.getElementById('kataloq')?.scrollIntoView({ behavior: 'smooth' });
      },
      image: STOREFRONT_HERO_IMAGES.school,
      imageAlt: 'Məktəb və dəftərxana ləvazimatları',
      captionTag: 'Məktəb Mövsümü',
      captionTitle: 'Dəftər, qələm və çanta seçimi',
    },
    {
      id: 'corporate',
      tabLabel: '02. Ofis (B2B)',
      eyebrow: 'B2B · Korporativ Təchizat',
      headline: 'Şirkətlər üçün e-Qaiməli və topdan ofis təchizatı',
      subtext:
        'Korporativ müqavilə, bank köçürməsi, 10+ və 50+ ədəd üzrə pilləli topdan qiymətlər və Bakı daxili operativ çatdırılma.',
      ctaLabel: 'Ofis paketlərinə bax',
      ctaAction: () => {
        setShowcaseTab('bundles');
        document.getElementById('kataloq')?.scrollIntoView({ behavior: 'smooth' });
      },
      secondaryLabel: 'Korporativ Sifariş',
      secondaryAction: () => {
        document.getElementById('korporativ')?.scrollIntoView({ behavior: 'smooth' });
      },
      image: STOREFRONT_HERO_IMAGES.corporate,
      imageAlt: 'Korporativ ofis təchizatı paketi',
      captionTag: 'Topdan Tariflər',
      captionTitle: 'A4 kağız, arxiv və ofis texnikası',
    },
    {
      id: 'creative',
      tabLabel: '03. Yaradıcılıq',
      eyebrow: 'Rəsm · Bloknot · Dizayn',
      headline: 'Yaradıcılıq, rəsm və premium bloknot kolleksiyası',
      subtext:
        'Akvarel boyalar, rəngli karandaş dəstləri, keyfiyyətli eskiz albomları və gündəlik planlaşdırıcılar bir arada.',
      ctaLabel: 'Çanta və rəsm bölməsi',
      ctaAction: () => {
        jumpToCategoryPillar('school_bags_art');
      },
      secondaryLabel: 'Kağız və bloknotlar',
      secondaryAction: () => {
        jumpToCategoryPillar('paper_notebooks');
      },
      image: STOREFRONT_HERO_IMAGES.creative,
      imageAlt: 'Premium bloknotlar, akvarel boyalar və yazı alətləri',
      captionTag: 'Seçilmiş Seriya',
      captionTitle: 'Rəsm alətləri və bərk üzlü bloknotlar',
    },
  ];

  const activeHeroIndex = Math.max(
    0,
    heroSlides.findIndex((slide) => slide.id === heroCampaign)
  );
  const activeHeroSlide = heroSlides[activeHeroIndex] || heroSlides[0];

  const goPrevHero = () => {
    const nextIdx = (activeHeroIndex - 1 + heroSlides.length) % heroSlides.length;
    setHeroCampaign(heroSlides[nextIdx].id);
  };

  const goNextHero = () => {
    const nextIdx = (activeHeroIndex + 1) % heroSlides.length;
    setHeroCampaign(heroSlides[nextIdx].id);
  };

  const focusSearchRail = () => {
    searchBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 240);
  };

  return (
    <div
      className={`min-h-screen ${canvasBgClass} text-[#0B132B] dark:text-slate-100 flex flex-col pb-16 lg:pb-0 transition-colors`}
    >
      <NewYearSnowOverlay enabled={newYearEnabled} />
      {/* Strict 1-Row 3-Zone Architectural Header */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 bg-white/90 dark:bg-[#070B14]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80">
        <div
          ref={megaMenuRef}
          className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-4 sm:gap-6 relative"
        >
          {/* Zone 1: Creative Stationery Brand Mark & Wordmark */}
          <a
            href="#top"
            aria-label={meta.storeName}
            className="inline-flex items-center whitespace-nowrap shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
          >
            <StorefrontBrandLogo
              storeName={meta.storeName}
              size="header"
              newYearMode={newYearEnabled}
            />
          </a>

          {/* Zone 2: Clean Typographic Nav Links */}
          <nav
            aria-label="Əsas menyu"
            className="hidden lg:flex items-center gap-7 text-[13px] font-semibold text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => setMegaMenuOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                megaMenuOpen
                  ? 'border-[#2563EB] text-[#0B132B] dark:text-white'
                  : 'border-transparent hover:text-[#0B132B] dark:hover:text-white'
              }`}
            >
              <span>Bütün Kateqoriyalar</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  megaMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowcaseTab('discounts');
                document
                  .getElementById('kataloq')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`py-1 border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                showcaseTab === 'discounts'
                  ? 'border-[#2563EB] text-[#0B132B] dark:text-white'
                  : 'border-transparent hover:text-[#0B132B] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              Endirimlər
            </button>

            <button
              type="button"
              onClick={() => {
                setSortBy('newest');
                setShowcaseTab('all');
                document
                  .getElementById('kataloq')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="py-1 border-b-2 border-transparent hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#0B132B] dark:hover:text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              Yeni Məhsullar
            </button>

            <a
              href="#korporativ"
              className="py-1 border-b-2 border-transparent hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#0B132B] dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Korporativ (B2B)
            </a>

            <a
              href="#catdirilma"
              className="py-1 border-b-2 border-transparent hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#0B132B] dark:hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Çatdırılma
            </a>
          </nav>

          {/* Zone 3: Compact Utility Triggers + GİRİŞ + Primary Cart CTA */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Gündüz rejimi' : 'Gecə rejimi'}
              title={theme === 'dark' ? 'Gündüz rejimi' : 'Gecə rejimi'}
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerView('wishlist');
                setDrawerOpen(true);
              }}
              aria-label="Seçilmişlər"
              title="Seçilmişlər"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 whitespace-nowrap transition-colors cursor-pointer"
            >
              <Heart
                className={`w-4 h-4 ${
                  wishlistProducts.length > 0 ? 'text-rose-600 fill-rose-600' : ''
                }`}
              />
              {wishlistProducts.length > 0 ? (
                <span className="font-mono tabular-nums text-[11px] font-bold">
                  {wishlistProducts.length}
                </span>
              ) : null}
            </button>

            {customerUser ? (
              <div className="inline-flex items-center gap-1 sm:gap-1.5 shrink-0">
                {customerUser.isAdminStaff ? (
                  <button
                    type="button"
                    onClick={() => navigateAppRoute('panel')}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white bg-[#0B132B] hover:bg-[#1E3A8A] dark:bg-blue-700 dark:hover:bg-blue-600 rounded-xl whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Admin Panel</span>
                    <span className="sm:hidden">Panel</span>
                  </button>
                ) : null}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#0B132B] dark:text-white bg-slate-100/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl whitespace-nowrap shrink-0">
                  <User className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
                  <span className="max-w-[85px] sm:max-w-[115px] truncate">
                    {customerUser.displayName}
                  </span>
                  {onCustomerSignOut ? (
                    <button
                      type="button"
                      onClick={() => void onCustomerSignOut()}
                      title="Hesabdan çıx"
                      aria-label="Hesabdan çıx"
                      className="ml-0.5 p-0.5 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleAuthNavigate}
                aria-label="Hesaba giriş"
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold tracking-wide text-[#0B132B] dark:text-white bg-white dark:bg-[#0F172A] border border-slate-300/90 dark:border-slate-700 hover:border-[#2563EB] dark:hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-slate-800 rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                <span>GİRİŞ</span>
              </button>
            )}

            <motion.button
              type="button"
              whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
              onClick={() => {
                setDrawerView('bag');
                setCheckoutStep('cart');
                setDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer bg-[#2563EB] hover:bg-[#1D4ED8] shadow-sm shadow-blue-600/20"
            >
              <ShoppingBag className="w-4 h-4 text-white" />
              <span>Səbət</span>
              <motion.span
                key={cartTotalUnits}
                initial={shouldReduceMotion ? false : { scale: 1.28, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="font-mono tabular-nums text-xs text-white/95 inline-block"
              >
                ({cartTotalUnits})
              </motion.span>
              {cartTotalUnits > 0 ? (
                <span className="hidden md:inline font-mono tabular-nums text-xs border-l border-white/25 pl-2">
                  {formatMoney(cartSubtotal)}
                </span>
              ) : null}
            </motion.button>
          </div>

          {/* Architectural Mega Menu */}
          <AnimatePresence>
            {megaMenuOpen ? (
              <motion.div
                key="mega-menu-panel"
                initial={
                  shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.99 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99 }
                }
                transition={{
                  duration: shouldReduceMotion ? 0.01 : 0.18,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="absolute left-4 right-4 top-full mt-2 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 z-50"
              >
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-bold text-[#0B132B] dark:text-white">
                    Kataloq Bölmələri
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Məktəb və korporativ təchizat üzrə kateqoriyalar
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToCategoryPillar('all')}
                  className="text-xs font-semibold text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Tam kataloqa keç →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
                {STOREFRONT_CATEGORIES.map((cat, idx) => (
                  <div
                    key={cat.id}
                    className="py-3 lg:py-0 lg:px-4 first:lg:pl-0 last:lg:pr-0 space-y-3"
                  >
                    <button
                      type="button"
                      onClick={() => jumpToCategoryPillar(cat.id)}
                      className="flex items-start gap-2.5 text-left w-full group cursor-pointer"
                    >
                      <span className="font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-400 pt-0.5">
                        0{idx + 1}
                      </span>
                      <span className="font-display text-sm font-bold text-[#0B132B] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-blue-400 leading-snug transition-colors">
                        {cat.title}
                      </span>
                    </button>
                    <ul className="space-y-1.5 pl-6">
                      {cat.subCategories.map((sub) => (
                        <li key={sub}>
                          <button
                            type="button"
                            onClick={() => jumpToCategoryPillar(cat.id, sub)}
                            className="text-xs text-slate-600 dark:text-slate-400 hover:text-[#2563EB] dark:hover:text-blue-400 cursor-pointer text-left transition-colors"
                          >
                            {sub}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </motion.div>
          ) : null}
          </AnimatePresence>
        </div>
      </header>

      {/* Live Admin-Controlled Campaign Announcement Bar */}
      {meta.promoBannerEnabled && meta.promoBannerText ? (
        <div className="bg-[#0B132B] text-white border-b border-slate-900">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <Megaphone className="w-3 h-3 text-[#2563EB]" />
              <span>{meta.promoBannerBadge || 'AKSİYA'}</span>
            </span>
            <span className="text-white/30" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-slate-100 text-center">
              {meta.promoBannerText}
            </span>
            {meta.promoBannerLink ? (
              /^https?:\/\//i.test(meta.promoBannerLink) ||
              (meta.promoBannerLink.startsWith('/') &&
                !meta.promoBannerLink.startsWith('//')) ? (
                <a
                  href={meta.promoBannerLink}
                  target={/^https?:\/\//i.test(meta.promoBannerLink) ? '_blank' : undefined}
                  rel={/^https?:\/\//i.test(meta.promoBannerLink) ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline whitespace-nowrap"
                >
                  <span>Ətraflı</span>
                  <ArrowRight className="w-3 h-3" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => jumpToBannerCategory(meta.promoBannerLink!)}
                  className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>Bax</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Non-Sticky Architectural Search & Quick-Jump Rail */}
      <div className="bg-white/95 dark:bg-[#090F1E] border-b border-slate-200/80 dark:border-slate-800/80">
        <div
          ref={searchBoxRef}
          className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap lg:flex-nowrap items-center gap-3 relative"
        >
          <button
            type="button"
            onClick={() => setMegaMenuOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-semibold text-[#0B132B] dark:text-slate-200 shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>Bölmələr</span>
          </button>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Məhsul adı, brend (SvetoCopy, Maped, Deli...) və ya SKU kodu axtarın..."
              className="w-full pl-10 pr-9 py-2.5 bg-[#F1F5F9]/80 dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-xl text-sm text-[#0B132B] dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-[#111C33] focus:border-[#2563EB] dark:focus:border-blue-500 focus:ring-2 focus:ring-[#2563EB]/12 transition-all"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Axtarışı təmizlə"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}

            {/* Instant Real-Time Search Dropdown */}
            <AnimatePresence>
              {searchFocused && searchQuery.trim().length > 0 ? (
                <motion.div
                  key="instant-search-dropdown"
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.01 : 0.16,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden z-50"
                >
                {instantSearchResults.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                    "{searchQuery}" üzrə uyğun məhsul tapılmadı.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {instantSearchResults.map((item) => (
                      <div
                        key={item.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSearchFocused(false);
                            openPdp(item);
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <ProductThumb
                            name={item.name}
                            category={item.category}
                            icon={item.icon}
                            imageUrl={item.imageUrl}
                            imageDataUrl={item.imageDataUrl}
                            sizeClassName="w-9 h-9 rounded-lg"
                            imgClassName="w-7 h-7"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0B132B] dark:text-white truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                              {[item.sku || item.productId, item.brand, item.category]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono tabular-nums text-xs font-bold text-[#0B132B] dark:text-white">
                            {formatMoney(item.salePrice)}
                          </span>
                          {item.inStock ? (
                            <button
                              type="button"
                              onClick={() => addToCart(item, 1)}
                              className="px-2.5 py-1 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              + Səbət
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <div className="hidden xl:flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Populyar:
            </span>
            {popularBrandLinks.map((brandName) => (
              <button
                key={brandName}
                type="button"
                onClick={() => {
                  setSelectedBrands([brandName]);
                  document
                    .getElementById('kataloq')
                    ?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="hover:text-[#2563EB] dark:hover:text-blue-400 transition-colors cursor-pointer font-medium"
              >
                {brandName}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main id="top" className="flex-1">
        {/* Atelier Editorial 3-Slide Hero Stage */}
        <section
          className={heroSectionClass}
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          onFocusCapture={() => setHeroPaused(true)}
          onBlurCapture={() => setHeroPaused(false)}
        >
          {/* Architectural Drafting Dots & Subtle Cobalt Ambient Wash */}
          <div
            className="pointer-events-none absolute inset-0 bg-atelier-dots opacity-80"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -top-24 right-0 w-[520px] h-[420px] rounded-full bg-blue-500/[0.08] dark:bg-blue-500/[0.14] blur-3xl"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center min-h-[300px] lg:min-h-[344px]">
              {/* Left Editorial Copy & Slide Controls */}
              <div className="lg:col-span-6 flex flex-col justify-between gap-5">
                {/* Clean Underlined 3-Slide Selector */}
                <div className="flex items-center justify-between gap-3 border-b border-slate-200/90 dark:border-white/10 pb-2.5">
                  <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto">
                    {heroSlides.map((slide) => {
                      const isActive = slide.id === activeHeroSlide.id;
                      return (
                        <button
                          key={slide.id}
                          type="button"
                          onClick={() => setHeroCampaign(slide.id)}
                          className={`relative text-xs font-semibold tracking-wide pb-2.5 -mb-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                            isActive
                              ? 'text-[#0B132B] dark:text-white'
                              : 'text-slate-500 hover:text-[#0B132B] dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          {slide.tabLabel}
                          {isActive ? (
                            <motion.span
                              layoutId="hero-active-tab-underline"
                              transition={{
                                duration: shouldReduceMotion ? 0.01 : 0.24,
                                ease: [0.16, 1, 0.3, 1],
                              }}
                              className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2563EB] dark:bg-[#38BDF8] rounded-full"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                    <motion.button
                      type="button"
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
                      onClick={goPrevHero}
                      aria-label="Əvvəlki slayd"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70 hover:border-[#2563EB] dark:hover:border-blue-400 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shadow-2xs"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
                      onClick={goNextHero}
                      aria-label="Növbəti slayd"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/70 hover:border-[#2563EB] dark:hover:border-blue-400 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shadow-2xs"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </motion.button>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeHeroSlide.id}
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                    transition={{
                      duration: shouldReduceMotion ? 0.01 : 0.24,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="space-y-4"
                  >
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#2563EB] dark:text-[#60A5FA]">
                      {activeHeroSlide.eyebrow}
                    </div>

                    <h1 className="font-display text-3xl sm:text-[2.35rem] lg:text-[2.7rem] font-extrabold tracking-tight leading-[1.08] text-balance text-[#0B132B] dark:text-white">
                      {activeHeroSlide.headline}
                    </h1>

                    <p className="text-sm sm:text-[15px] leading-relaxed max-w-xl text-slate-600 dark:text-slate-300">
                      {activeHeroSlide.subtext}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <motion.button
                        type="button"
                        whileHover={shouldReduceMotion ? undefined : { y: -1 }}
                        whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                        onClick={activeHeroSlide.ctaAction}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${primaryCtaClass}`}
                      >
                        <span>{activeHeroSlide.ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileHover={shouldReduceMotion ? undefined : { y: -1 }}
                        whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                        onClick={activeHeroSlide.secondaryAction}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold whitespace-nowrap transition-colors border-slate-300/90 bg-white/90 hover:border-[#2563EB] hover:text-[#2563EB] text-[#0B132B] dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-blue-400 dark:hover:text-blue-300 dark:text-white cursor-pointer"
                      >
                        <span>{activeHeroSlide.secondaryLabel}</span>
                      </motion.button>
                    </div>
                  </motion.div>
                </AnimatePresence>

                {/* Quiet Trust Strip (Zero-Pill Typography) */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 pt-1">
                  <span>
                    {effectiveFreeThreshold === 0
                      ? 'Bakı daxili pulsuz kuryer'
                      : `${effectiveFreeThreshold.toFixed(0)} ₼+ pulsuz çatdırılma`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>10+ topdan endirim</span>
                  <span aria-hidden="true">·</span>
                  <span>Rəsmi e-Qaimə (B2B)</span>
                </div>
              </div>

              {/* Right Studio Campaign Visual Carousel Stage */}
              <div className="lg:col-span-6">
                <div className="relative h-[240px] sm:h-[296px] lg:h-[332px] rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-[#0B132B] shadow-[0_24px_54px_-24px_rgba(11,19,43,0.34)] dark:shadow-[0_24px_54px_-24px_rgba(0,0,0,0.85)]">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeHeroSlide.id}
                      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
                      transition={{
                        duration: shouldReduceMotion ? 0.01 : 0.35,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="absolute inset-0"
                    >
                      {!heroImgFailedMap[activeHeroSlide.id] ? (
                        <img
                          src={activeHeroSlide.image}
                          alt={activeHeroSlide.imageAlt}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                          onError={() =>
                            setHeroImgFailedMap((prev) => ({
                              ...prev,
                              [activeHeroSlide.id]: true,
                            }))
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[#0B132B] to-[#1D4ED8] text-white">
                          <Package className="w-10 h-10 text-[#60A5FA] mb-2" />
                          <p className="font-display text-sm font-bold">{meta.storeName}</p>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Scrim for Guaranteed Contrast */}
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/75 via-[#070B14]/15 to-transparent"
                    aria-hidden="true"
                  />

                  {/* Frosted Architectural Caption Bar & Indicators */}
                  <div className="absolute inset-x-3.5 sm:inset-x-4 bottom-3.5 px-4 py-3 rounded-xl bg-[#0B132B]/72 backdrop-blur-md border border-white/15 flex items-end justify-between gap-4">
                    <div className="text-white min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#93C5FD]">
                        {activeHeroSlide.captionTag}
                      </div>
                      <div className="font-display text-sm sm:text-base font-bold leading-snug mt-0.5 truncate">
                        {activeHeroSlide.captionTitle}
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0 pb-1"
                      role="tablist"
                      aria-label="Kampaniya slaydları"
                    >
                      {heroSlides.map((slide, idx) => {
                        const active = slide.id === activeHeroSlide.id;
                        return (
                          <button
                            key={slide.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-label={`Slayd ${idx + 1}: ${slide.tabLabel}`}
                            onClick={() => setHeroCampaign(slide.id)}
                            className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                              active
                                ? 'w-7 bg-[#38BDF8]'
                                : 'w-2 bg-white/40 hover:bg-white/75'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Subtle Auto-Advance Progress Line */}
                  {!shouldReduceMotion && !heroPaused ? (
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/15 overflow-hidden"
                      aria-hidden="true"
                    >
                      <motion.div
                        key={activeHeroSlide.id}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 7, ease: 'linear' }}
                        className="h-full w-full bg-[#38BDF8] origin-left"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Category Strip (Gallery Editorial Studio Tiles) */}
        <section
          id="kateqoriyalar"
          className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-5"
        >
          <div className="flex items-center justify-between gap-3 mb-3.5">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-[0.16em] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                Kataloq İndeksi
              </span>
              <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#0B132B] dark:text-white">
                Əsas Məhsul Bölmələri
              </h2>
            </div>
            {selectedCategoryPillar !== 'all' ? (
              <button
                type="button"
                onClick={() => jumpToCategoryPillar('all')}
                className="text-xs font-semibold hover:underline cursor-pointer shrink-0 text-[#2563EB] dark:text-blue-400"
              >
                Hamısını göstər →
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            {STOREFRONT_CATEGORIES.map((cat, idx) => {
              const count = categoryCounts.get(cat.id) || 0;
              const active = selectedCategoryPillar === cat.id;

              return (
                <motion.button
                  key={cat.id}
                  type="button"
                  title={cat.title}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.01 : 0.24,
                    delay: shouldReduceMotion ? 0 : idx * 0.045,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={shouldReduceMotion ? undefined : { y: -3 }}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                  onClick={() => jumpToCategoryPillar(active ? 'all' : cat.id)}
                  className={`group bg-white dark:bg-[#0F172A] rounded-2xl p-3 text-left border flex items-center gap-3 transition-all duration-200 cursor-pointer ${
                    active
                      ? 'border-[#2563EB] ring-1 ring-[#2563EB]/30 shadow-md shadow-blue-600/10'
                      : 'border-slate-200/90 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700/70 hover:shadow-md hover:shadow-slate-900/5'
                  }`}
                >
                  <div className="relative w-13 h-13 rounded-xl bg-[#F1F5F9] dark:bg-slate-900 overflow-hidden border border-slate-200/70 dark:border-slate-800 shrink-0 flex items-center justify-center">
                    {!failedImageKeys[`cat_${cat.id}`] ? (
                      <img
                        src={cat.image}
                        alt={cat.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImageKeys((prev) => ({
                            ...prev,
                            [`cat_${cat.id}`]: true,
                          }))
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    ) : (
                      <Package className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums leading-none">
                      0{idx + 1} · {count} çeşid
                    </div>
                    <h3 className="font-display text-xs sm:text-[13px] font-bold text-[#0B132B] dark:text-white leading-tight truncate mt-1">
                      {cat.shortTitle}
                    </h3>
                  </div>
                  <ArrowRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      active
                        ? 'text-[#2563EB] dark:text-blue-400'
                        : 'text-slate-400 group-hover:text-[#2563EB] dark:group-hover:text-blue-400'
                    }`}
                  />
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Architectural Catalog Showcase + Flexible Filter Rail */}
        <section
          id="kataloq"
          className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-5"
        >
          {/* Underlined Showcase Tabs + View & Sort Controls */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-6 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Bütün Məhsullar' },
                  { id: 'bestsellers', label: 'Ən Çox Satılanlar' },
                  { id: 'discounts', label: 'Həftənin Endirimləri' },
                  { id: 'bundles', label: 'Ofislər üçün Hazır Paketlər' },
                ] as Array<{ id: ShowcaseTab; label: string }>
              ).map((tab) => {
                const isActive = showcaseTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setShowcaseTab(tab.id)}
                    className={`relative py-3 text-xs sm:text-sm font-semibold whitespace-nowrap -mb-px transition-colors cursor-pointer ${
                      isActive
                        ? 'text-[#0B132B] dark:text-white'
                        : 'text-slate-500 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                    {isActive ? (
                      <motion.span
                        layoutId="catalog-active-tab-underline"
                        transition={{
                          duration: shouldReduceMotion ? 0.01 : 0.24,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2563EB] dark:bg-[#38BDF8] rounded-full"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 pb-3 lg:pb-2">
              {/* Mobile Filter Drawer Trigger */}
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(true)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0F172A] border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0B132B] dark:text-slate-200 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                <span>
                  Filtrlər{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>

              {/* Desktop Collapsible Filter Toggle */}
              <button
                type="button"
                onClick={() => setDesktopFiltersOpen((v) => !v)}
                className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  desktopFiltersOpen
                    ? 'bg-white dark:bg-[#0F172A] border-slate-300 dark:border-slate-700 text-[#0B132B] dark:text-slate-100 hover:border-[#2563EB]'
                    : 'bg-[#0B132B] dark:bg-[#2563EB] border-[#0B132B] dark:border-[#2563EB] text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>
                  {desktopFiltersOpen ? 'Filtrləri gizlət' : 'Filtrləri göstər'}
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
              </button>

              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {displayedProducts.length < filteredProducts.length
                  ? `${displayedProducts.length} / ${filteredProducts.length} məhsul`
                  : `${filteredProducts.length} məhsul`}
              </span>

              {/* Grid / List View Switcher */}
              <div
                className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-0.5"
                role="group"
                aria-label="Görünüş rejimi"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Kart görünüşü"
                  aria-pressed={viewMode === 'grid'}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#0B132B] dark:bg-[#2563EB] text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="Siyahı görünüşü"
                  aria-pressed={viewMode === 'list'}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#0B132B] dark:bg-[#2563EB] text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as StoreSort)}
                aria-label="Sıralama"
                className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl text-[#0B132B] dark:text-slate-100 focus:outline-none focus:border-[#2563EB] dark:focus:border-blue-500"
              >
                <option value="featured">Populyarlığa görə</option>
                <option value="price_asc">Qiymət: ucuzdan bahaya</option>
                <option value="price_desc">Qiymət: bahadan ucuza</option>
                <option value="newest">Yeni əlavə olunanlar</option>
                <option value="name_asc">Ada görə (A–Z)</option>
              </select>
            </div>
          </div>

          {(() => {
            const filterControlsBody = (
              <div className="space-y-5">
                {/* Usage Scope */}
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    İstifadə sahəsi
                  </div>
                  <div className="grid grid-cols-3 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-x divide-slate-200 dark:divide-slate-800">
                    {(
                      [
                        { id: 'all', label: 'Hamısı' },
                        { id: 'school', label: 'Məktəb' },
                        { id: 'office', label: 'Ofis' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedUsageScope(opt.id)}
                        className={`py-2 px-2 text-xs font-semibold cursor-pointer transition-colors ${
                          selectedUsageScope === opt.id
                            ? 'bg-[#0B132B] dark:bg-[#2563EB] text-white'
                            : 'bg-white dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category + Subcategory */}
                <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Kateqoriya
                  </div>
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategoryPillar('all');
                        setSelectedCustomCategory(null);
                        setSelectedSubCategory('all');
                      }}
                      className={`w-full text-left py-2 px-2 rounded-lg text-sm leading-snug flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        selectedCategoryPillar === 'all' && !selectedCustomCategory
                          ? 'bg-blue-50/80 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA] font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span>Bütün kateqoriyalar</span>
                      <span className="font-mono tabular-nums text-xs opacity-75">
                        {baseVisibleProducts.length}
                      </span>
                    </button>
                    {STOREFRONT_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategoryPillar(cat.id);
                          setSelectedCustomCategory(null);
                          setSelectedSubCategory('all');
                        }}
                        className={`w-full text-left py-2 px-2 rounded-lg text-sm leading-snug flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          selectedCategoryPillar === cat.id
                            ? 'bg-blue-50/80 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA] font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="truncate">{cat.shortTitle}</span>
                        <span className="font-mono tabular-nums text-xs opacity-75">
                          {categoryCounts.get(cat.id) || 0}
                        </span>
                      </button>
                    ))}
                    {customCategoriesList.map((customCat) => (
                      <button
                        key={customCat.name}
                        type="button"
                        onClick={() => {
                          setSelectedCategoryPillar('all');
                          setSelectedCustomCategory(customCat.name);
                          setSelectedSubCategory('all');
                        }}
                        className={`w-full text-left py-2 px-2 rounded-lg text-sm leading-snug flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          selectedCustomCategory === customCat.name
                            ? 'bg-blue-50/80 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA] font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="truncate">{customCat.name}</span>
                        <span className="font-mono tabular-nums text-xs opacity-75">
                          {customCat.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  {activeSubCategories.length > 0 ? (
                    <div className="pt-2.5 space-y-1 pl-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Alt-kateqoriya
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedSubCategory('all')}
                        className={`block w-full text-left text-xs leading-snug py-1.5 cursor-pointer ${
                          selectedSubCategory === 'all'
                            ? 'text-[#2563EB] font-bold'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white'
                        }`}
                      >
                        Hamısı
                      </button>
                      {activeSubCategories.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setSelectedSubCategory(sub)}
                          className={`block w-full text-left text-xs leading-snug py-1.5 cursor-pointer ${
                            selectedSubCategory === sub
                              ? 'text-[#2563EB] font-bold'
                              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B132B] dark:hover:text-white'
                          }`}
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Price Range Slider + Quick Presets */}
                <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Maksimum qiymət
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#0B132B] dark:text-white">
                      {formatMoney(effectiveMaxPrice)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={Math.max(2, catalogMaxPrice)}
                    step={1}
                    value={Math.min(Math.max(2, catalogMaxPrice), effectiveMaxPrice)}
                    onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                    aria-label="Maksimum qiymət aralığı"
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                    <span>1 ₼</span>
                    <span>{Math.max(2, catalogMaxPrice)} ₼</span>
                  </div>
                  <div
                    className="grid grid-cols-4 gap-1.5 pt-0.5"
                    role="group"
                    aria-label="Sürətli maksimum qiymət seçimi"
                  >
                    {[1, 2, 3, 5, 10, 15, 20, 30].map((preset) => {
                      const isActive = effectiveMaxPrice === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setMaxPriceFilter(
                              isActive ? catalogMaxPrice : Math.min(preset, catalogMaxPrice)
                            )
                          }
                          aria-pressed={isActive}
                          className={`py-1.5 px-1 rounded-lg border text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-2xs'
                              : 'bg-[#F8FAFC] dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-[#0B132B] dark:text-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] dark:hover:border-blue-400 dark:hover:text-blue-300'
                          }`}
                        >
                          {preset} ₼
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Brands */}
                {availableBrands.length > 0 ? (
                  <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Brendlər
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {availableBrands.map((b) => (
                        <label
                          key={b.name}
                          className="flex items-center justify-between gap-2 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer hover:text-[#0B132B] dark:hover:text-white"
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={selectedBrands.includes(b.name)}
                              onChange={() => toggleBrand(b.name)}
                              className="w-3.5 h-3.5 rounded-sm border-slate-300 accent-[#2563EB]"
                            />
                            <span className="truncate">{b.name}</span>
                          </span>
                          <span className="font-mono tabular-nums text-xs text-slate-400">
                            {b.count}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Stock & Discounts */}
                <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <label className="flex items-center gap-2 text-[13px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyInStock}
                      onChange={(e) => setOnlyInStock(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-sm border-slate-300 accent-[#2563EB]"
                    />
                    <span>Yalnız anbarda olanlar</span>
                  </label>
                  <label className="flex items-center gap-2 text-[13px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyDiscounted}
                      onChange={(e) => setOnlyDiscounted(e.target.checked)}
                      className="w-3.5 h-3.5 rounded-sm border-slate-300 accent-[#2563EB]"
                    />
                    <span>Yalnız endirimli məhsullar</span>
                  </label>
                </div>
              </div>
            );

            return (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                  {/* Desktop Collapsible Filter Rail */}
                  <AnimatePresence initial={false}>
                    {desktopFiltersOpen ? (
                      <motion.aside
                        key="desktop-filter-rail"
                        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: -14 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                        transition={{
                          duration: shouldReduceMotion ? 0.01 : 0.2,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="hidden lg:block lg:col-span-3 bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-5 lg:sticky lg:top-20 shadow-xs"
                      >
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B132B] dark:text-white">
                            <Filter className="w-4 h-4 text-[#2563EB]" />
                            <span>Filtrlər</span>
                          </div>
                          {hasActiveFilter ? (
                            <button
                              type="button"
                              onClick={resetAllFilters}
                              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                            >
                              Təmizlə
                            </button>
                          ) : null}
                        </div>
                        {filterControlsBody}
                      </motion.aside>
                    ) : null}
                  </AnimatePresence>

                  {/* Studio Gallery Product Grid / List */}
                  <div className={desktopFiltersOpen ? 'lg:col-span-9' : 'lg:col-span-12'}>
                    {catalogLoading ? (
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 ${
                          desktopFiltersOpen ? 'xl:grid-cols-3' : 'lg:grid-cols-3 xl:grid-cols-4'
                        } gap-5`}
                      >
                        {[1, 2, 3, 4, 5, 6].map((idx) => (
                          <div
                            key={idx}
                            className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4"
                          >
                            <div className="h-52 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                            <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded-sm animate-pulse" />
                            <div className="h-4 w-1/2 bg-slate-100 dark:bg-slate-800/70 rounded-sm animate-pulse" />
                          </div>
                        ))}
                      </div>
                    ) : catalogError ? (
                      <div className="bg-white dark:bg-[#0F172A] border border-red-200 dark:border-red-900 rounded-xl p-8 text-center">
                        <p className="text-sm font-medium text-red-700 dark:text-red-300">
                          {catalogError}
                        </p>
                      </div>
                    ) : filteredProducts.length === 0 ? (
                      <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-3">
                        <ShoppingBag className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
                        <h3 className="font-display text-lg font-bold text-[#0B132B] dark:text-white">
                          {baseVisibleProducts.length === 0
                            ? 'Vitrinə hələ məhsul əlavə edilməyib'
                            : 'Seçilmiş filtrlərə uyğun məhsul tapılmadı'}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                          {baseVisibleProducts.length === 0
                            ? 'Məhsullar tezliklə vitrinə əlavə olunacaq.'
                            : 'Kateqoriya, brend və ya qiymət aralığı filtrlərini dəyişdirin.'}
                        </p>
                        {baseVisibleProducts.length > 0 ? (
                          <button
                            type="button"
                            onClick={resetAllFilters}
                            className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Filtrləri sıfırla
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <div
                          className={
                            viewMode === 'list'
                              ? 'space-y-3.5'
                              : `grid grid-cols-1 sm:grid-cols-2 ${
                                  desktopFiltersOpen
                                    ? 'xl:grid-cols-3'
                                    : 'lg:grid-cols-3 xl:grid-cols-4'
                                } gap-5 sm:gap-6`
                          }
                        >
                          {displayedProducts.map((product, productIdx) => {
                            const cardQty = getCardQty(product);
                            const inCart = cart[product.id];
                            const activeQty = inCart ? inCart.quantity : cardQty;
                            const tierInfo = resolveTieredUnitPrice(product, activeQty);
                            const minWholesalePrice =
                              typeof product.wholesalePrice === 'number' &&
                              product.wholesalePrice > 0
                                ? product.wholesalePrice
                                : Math.round(product.salePrice * 0.92 * 100) / 100;
                            const wholesaleMin = product.wholesaleMinQty || 10;
                            const isLowStock =
                              product.inStock && product.stockQuantity <= 10;
                            const isWishlisted = wishlistIds.includes(product.id);
                            const hasDiscount =
                              typeof product.compareAtPrice === 'number' &&
                              product.compareAtPrice > product.salePrice;
                            const discountPct = hasDiscount
                              ? Math.round(
                                  ((product.compareAtPrice! - product.salePrice) /
                                    product.compareAtPrice!) *
                                    100
                                )
                              : 0;
                            const editorialTag = hasDiscount
                              ? `-${discountPct}% ENDİRİM`
                              : product.isBundle
                              ? 'OFİS PAKETİ'
                              : product.isBestSeller
                              ? 'ƏN ÇOX SATILAN'
                              : product.isNewArrival
                              ? 'YENİ'
                              : null;
                            const cardStaggerDelay = shouldReduceMotion
                              ? 0
                              : Math.min(productIdx % HOME_PRODUCT_PREVIEW_COUNT, 11) * 0.028;

                            if (viewMode === 'list') {
                              return (
                                <motion.article
                                  key={`list-${product.id}`}
                                  initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{
                                    duration: shouldReduceMotion ? 0.01 : 0.24,
                                    delay: cardStaggerDelay,
                                    ease: [0.16, 1, 0.3, 1],
                                  }}
                                  className="group bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 sm:p-4 transition-all duration-200 hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700"
                                >
                                  {/* List Thumbnail */}
                                  <div className="relative w-full sm:w-32 h-36 sm:h-28 rounded-lg bg-[#F1F5F9] dark:bg-[#0B1324] border border-slate-100 dark:border-slate-800 overflow-hidden shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openPdp(product)}
                                      className="w-full h-full flex items-center justify-center cursor-pointer"
                                      aria-label={`${product.name} ətraflı bax`}
                                    >
                                      <ProductThumb
                                        name={product.name}
                                        category={product.category}
                                        icon={product.icon}
                                        imageUrl={product.imageUrl}
                                        imageDataUrl={product.imageDataUrl}
                                        sizeClassName={
                                          product.imageDataUrl || product.imageUrl
                                            ? 'w-full h-full border-0 bg-transparent shadow-none rounded-none'
                                            : 'w-20 h-20 border-0 bg-transparent shadow-none'
                                        }
                                        imgClassName="w-16 h-16 transition-transform duration-300 group-hover:scale-105"
                                      />
                                    </button>
                                    {editorialTag ? (
                                      <span
                                        className={`pointer-events-none absolute top-2 left-2.5 text-[9px] font-mono font-bold tracking-wider ${
                                          hasDiscount
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-[#0B132B] dark:text-blue-300'
                                        }`}
                                      >
                                        {editorialTag}
                                      </span>
                                    ) : null}
                                  </div>

                                  {/* List Details */}
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      <span className="font-semibold text-[#0B132B]/85 dark:text-blue-300">
                                        {product.brand || product.category}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        {product.sku || product.productId.slice(0, 10)}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      {!product.inStock ? (
                                        <span>Hazırda bitib</span>
                                      ) : isLowStock ? (
                                        <span className="font-medium text-amber-700 dark:text-amber-400">
                                          Məhdud sayda
                                        </span>
                                      ) : (
                                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                          Anbarda var
                                        </span>
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => openPdp(product)}
                                      className="font-display text-left text-base font-bold text-[#0B132B] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors line-clamp-2 cursor-pointer"
                                    >
                                      {product.name}
                                    </button>

                                    {product.description ? (
                                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                                        {product.description}
                                      </p>
                                    ) : null}
                                  </div>

                                  {/* List Price + Action */}
                                  <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between gap-3 sm:min-w-[210px] shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                                    <div className="sm:text-right">
                                      <div className="flex items-baseline sm:justify-end gap-1.5">
                                        <span className="text-lg font-extrabold font-mono tabular-nums text-[#0B132B] dark:text-white">
                                          {formatMoney(tierInfo.unitPrice)}
                                        </span>
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          / {product.unit}
                                        </span>
                                      </div>
                                      <div className="flex items-center sm:justify-end gap-2 text-[11px] font-mono tabular-nums">
                                        {hasDiscount ? (
                                          <span className="text-slate-400 line-through">
                                            {formatMoney(product.compareAtPrice!)}
                                          </span>
                                        ) : null}
                                        <span className="text-slate-500 dark:text-slate-400">
                                          Topdan {wholesaleMin}+:{' '}
                                          <strong className="text-[#0B132B] dark:text-blue-300">
                                            {formatMoney(minWholesalePrice)}
                                          </strong>
                                        </span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <motion.button
                                        type="button"
                                        whileTap={shouldReduceMotion ? undefined : { scale: 0.86 }}
                                        onClick={() => toggleWishlist(product)}
                                        aria-label="Seçilmişlərə əlavə et"
                                        className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                          isWishlisted
                                            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-600'
                                            : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600'
                                        }`}
                                      >
                                        <motion.span
                                          key={isWishlisted ? 'wish-on' : 'wish-off'}
                                          initial={false}
                                          animate={
                                            !shouldReduceMotion && isWishlisted
                                              ? { scale: [1, 1.32, 1] }
                                              : { scale: 1 }
                                          }
                                          transition={{ duration: 0.24 }}
                                          className="inline-flex"
                                        >
                                          <Heart
                                            className={`w-4 h-4 ${
                                              isWishlisted ? 'fill-rose-600 text-rose-600' : ''
                                            }`}
                                          />
                                        </motion.span>
                                      </motion.button>

                                      {!product.inStock ? (
                                        <span className="text-xs font-semibold px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">
                                          Stokda yoxdur
                                        </span>
                                      ) : inCart ? (
                                        <motion.div
                                          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
                                          animate={{ opacity: 1, scale: 1 }}
                                          transition={{ duration: 0.16 }}
                                          className="inline-flex items-stretch h-9 border border-emerald-600 dark:border-emerald-700 rounded-lg overflow-hidden"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => adjustCartQty(product.id, -1)}
                                            className="px-2.5 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 cursor-pointer"
                                            aria-label="Miqdarı azalt"
                                          >
                                            <Minus className="w-3 h-3" />
                                          </button>
                                          <span className="px-2.5 flex items-center text-xs font-mono font-bold tabular-nums bg-slate-50 dark:bg-slate-900">
                                            {inCart.quantity}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => adjustCartQty(product.id, 1)}
                                            disabled={
                                              inCart.quantity >= Math.floor(product.stockQuantity)
                                            }
                                            className="px-2.5 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 disabled:opacity-40 cursor-pointer"
                                            aria-label="Miqdarı artır"
                                          >
                                            <Plus className="w-3 h-3" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setDrawerView('bag');
                                              setCheckoutStep('cart');
                                              setDrawerOpen(true);
                                            }}
                                            className="px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                                          >
                                            Səbət
                                          </button>
                                        </motion.div>
                                      ) : (
                                        <motion.button
                                          type="button"
                                          whileTap={shouldReduceMotion ? undefined : { scale: 0.95 }}
                                          onClick={() => addToCart(product, cardQty)}
                                          className={`inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${cardActionBtnClass}`}
                                        >
                                          <ShoppingBag className="w-3.5 h-3.5" />
                                          <span>Səbətə at</span>
                                        </motion.button>
                                      )}
                                    </div>
                                  </div>
                                </motion.article>
                              );
                            }

                            return (
                              <motion.article
                                key={`grid-${product.id}`}
                                initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                  duration: shouldReduceMotion ? 0.01 : 0.26,
                                  delay: cardStaggerDelay,
                                  ease: [0.16, 1, 0.3, 1],
                                }}
                                className="group bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_20px_40px_-18px_rgba(11,19,43,0.18)] dark:hover:shadow-[0_20px_40px_-18px_rgba(0,0,0,0.75)] hover:border-blue-200 dark:hover:border-blue-800/80"
                              >
                                <div>
                                  {/* Gallery Studio Image Pedestal */}
                                  <div className="relative h-56 sm:h-60 bg-gradient-to-b from-[#F1F5F9] to-[#F8FAFC] dark:from-[#0B1222] dark:to-[#0F172A] border-b border-slate-100 dark:border-slate-800/80 overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => openPdp(product)}
                                      className="w-full h-full flex items-center justify-center cursor-pointer"
                                      aria-label={`${product.name} ətraflı bax`}
                                    >
                                      <ProductThumb
                                        name={product.name}
                                        category={product.category}
                                        icon={product.icon}
                                        imageUrl={product.imageUrl}
                                        imageDataUrl={product.imageDataUrl}
                                        sizeClassName={
                                          product.imageDataUrl || product.imageUrl
                                            ? 'w-full h-full border-0 bg-transparent shadow-none rounded-none'
                                            : 'w-28 h-28 border-0 bg-transparent shadow-none'
                                        }
                                        imgClassName="w-24 h-24 drop-shadow-md transition-transform duration-300 ease-out group-hover:scale-[1.06]"
                                      />
                                    </button>

                                    {/* Single Quiet Text Kicker (Zero-Pill) */}
                                    {editorialTag ? (
                                      <span
                                        className={`pointer-events-none absolute top-3.5 left-4 text-[10px] font-mono font-bold tracking-wider ${
                                          hasDiscount
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-[#2563EB] dark:text-blue-400'
                                        }`}
                                      >
                                        {editorialTag}
                                      </span>
                                    ) : null}

                                    {/* Floating Wishlist Trigger */}
                                    <motion.button
                                      type="button"
                                      whileTap={shouldReduceMotion ? undefined : { scale: 0.84 }}
                                      onClick={() => toggleWishlist(product)}
                                      aria-label="Seçilmişlərə əlavə et"
                                      className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-sm transition-colors duration-150 cursor-pointer ${
                                        isWishlisted
                                          ? 'bg-rose-50/95 dark:bg-rose-950/80 border-rose-200 dark:border-rose-800 text-rose-600'
                                          : 'bg-white/90 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-700/80 text-slate-500 dark:text-slate-300 hover:text-rose-600 hover:border-rose-200'
                                      }`}
                                    >
                                      <motion.span
                                        key={isWishlisted ? 'wish-grid-on' : 'wish-grid-off'}
                                        initial={false}
                                        animate={
                                          !shouldReduceMotion && isWishlisted
                                            ? { scale: [1, 1.35, 1] }
                                            : { scale: 1 }
                                        }
                                        transition={{ duration: 0.24 }}
                                        className="inline-flex"
                                      >
                                        <Heart
                                          className={`w-3.5 h-3.5 ${
                                            isWishlisted ? 'text-rose-600 fill-rose-600' : ''
                                          }`}
                                        />
                                      </motion.span>
                                    </motion.button>

                                    {/* Subtle Hover Quick-View Button */}
                                    <button
                                      type="button"
                                      onClick={() => openPdp(product)}
                                      className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-[#0B132B] dark:text-white shadow-sm absolute bottom-3 right-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 focus-visible:opacity-100 focus-visible:translate-y-0 transition-all duration-200 cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
                                      <span>Tez baxış</span>
                                    </button>
                                  </div>

                                  {/* Modern Card Typography */}
                                  <div className="p-4 sm:p-5 space-y-2">
                                    <div className="flex items-center justify-between gap-2 text-[11px]">
                                      <span className="font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 truncate">
                                        {product.brand || product.category}
                                      </span>
                                      <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums truncate">
                                        {product.sku || product.productId.slice(0, 10)}
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => openPdp(product)}
                                      className="font-display text-left text-[15px] sm:text-base font-bold text-[#0B132B] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug min-h-[2.625rem] w-full cursor-pointer"
                                    >
                                      {product.name}
                                    </button>

                                    <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
                                      {!product.inStock ? (
                                        <span className="text-slate-400">Hazırda bitib</span>
                                      ) : isLowStock ? (
                                        <span className="font-medium text-amber-700 dark:text-amber-400">
                                          Məhdud sayda
                                        </span>
                                      ) : (
                                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                          Anbarda var
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => openPdp(product)}
                                        className="text-[11px] font-semibold text-slate-500 hover:text-[#2563EB] dark:text-slate-400 dark:hover:text-blue-400 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                                      >
                                        Ətraflı →
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {/* Refined Inset Price & Action Block */}
                                <div className="px-4 sm:px-5 pb-4 sm:pb-5 space-y-3">
                                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#0B1222] border border-slate-100 dark:border-slate-800/80 px-3.5 py-2.5 flex items-center justify-between gap-3">
                                    <div>
                                      <div className="flex items-baseline gap-1.5">
                                        <span className="text-lg sm:text-[19px] font-extrabold font-mono tabular-nums tracking-tight text-[#0B132B] dark:text-white">
                                          {formatMoney(tierInfo.unitPrice)}
                                        </span>
                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                          / {product.unit}
                                        </span>
                                      </div>
                                      {hasDiscount ? (
                                        <span className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                                          {formatMoney(product.compareAtPrice!)}
                                        </span>
                                      ) : null}
                                    </div>

                                    <div className="text-right tabular-nums shrink-0">
                                      <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                        Topdan ({wholesaleMin}+)
                                      </div>
                                      <div className="text-xs font-extrabold font-mono text-[#2563EB] dark:text-blue-400">
                                        {formatMoney(minWholesalePrice)}
                                      </div>
                                    </div>
                                  </div>

                                  {!product.inStock ? (
                                    <div className="text-xs font-semibold text-center py-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500">
                                      Stokda yoxdur
                                    </div>
                                  ) : inCart ? (
                                    <motion.div
                                      initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                      className="flex items-stretch h-10 border border-emerald-600 dark:border-emerald-700 rounded-lg overflow-hidden"
                                    >
                                      <div className="inline-flex items-center bg-slate-50 dark:bg-slate-900 border-r border-emerald-600/30">
                                        <button
                                          type="button"
                                          onClick={() => adjustCartQty(product.id, -1)}
                                          className="px-3 h-full text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                                          aria-label="Miqdarı azalt"
                                        >
                                          <Minus className="w-3.5 h-3.5" />
                                        </button>
                                        <span className="px-2.5 text-xs font-mono font-bold tabular-nums text-[#0B132B] dark:text-white">
                                          {inCart.quantity}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => adjustCartQty(product.id, 1)}
                                          disabled={
                                            inCart.quantity >= Math.floor(product.stockQuantity)
                                          }
                                          className="px-3 h-full text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
                                          aria-label="Miqdarı artır"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDrawerView('bag');
                                          setCheckoutStep('cart');
                                          setDrawerOpen(true);
                                        }}
                                        className="flex-1 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                                      >
                                        Səbətdədir
                                      </button>
                                    </motion.div>
                                  ) : (
                                    <div className="flex items-stretch gap-2 h-10">
                                      <div className="inline-flex items-center bg-[#F1F5F9] dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => setCardQty(product, cardQty - 1)}
                                          className="px-2.5 h-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                                          aria-label="Sayını azalt"
                                        >
                                          <Minus className="w-3 h-3" />
                                        </button>
                                        <span className="px-2 text-xs font-mono font-bold tabular-nums text-[#0B132B] dark:text-white">
                                          {cardQty}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => setCardQty(product, cardQty + 1)}
                                          disabled={cardQty >= Math.floor(product.stockQuantity)}
                                          className="px-2.5 h-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
                                          aria-label="Sayını artır"
                                        >
                                          <Plus className="w-3 h-3" />
                                        </button>
                                      </div>
                                      <motion.button
                                        type="button"
                                        whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                                        onClick={() => addToCart(product, cardQty)}
                                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 rounded-lg text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${cardActionBtnClass}`}
                                      >
                                        <ShoppingBag className="w-3.5 h-3.5" />
                                        <span>Səbətə at</span>
                                      </motion.button>
                                    </div>
                                  )}
                                </div>
                              </motion.article>
                            );
                          })}
                        </div>

                        {filteredProducts.length > HOME_PRODUCT_PREVIEW_COUNT ? (
                          <div className="mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <span className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                              Hazırda{' '}
                              <strong className="font-mono text-[#0B132B] dark:text-white">
                                {displayedProducts.length}
                              </strong>{' '}
                              /{' '}
                              <strong className="font-mono text-[#0B132B] dark:text-white">
                                {filteredProducts.length}
                              </strong>{' '}
                              məhsul göstərilir
                            </span>

                            <div className="flex flex-wrap items-center gap-2.5">
                              {displayedProducts.length < filteredProducts.length ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVisibleCount((prev) => prev + CATALOG_LOAD_STEP)
                                    }
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:border-[#2563EB] text-xs font-semibold text-[#0B132B] dark:text-white whitespace-nowrap transition-colors cursor-pointer"
                                  >
                                    <span>
                                      Daha çox göstər (+
                                      {Math.min(
                                        CATALOG_LOAD_STEP,
                                        filteredProducts.length - displayedProducts.length
                                      )}
                                      )
                                    </span>
                                  </button>
                                  {filteredProducts.length - displayedProducts.length >
                                  CATALOG_LOAD_STEP ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setVisibleCount(filteredProducts.length)
                                      }
                                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B132B] dark:bg-[#2563EB] hover:opacity-90 text-xs font-semibold text-white whitespace-nowrap transition-opacity cursor-pointer"
                                    >
                                      <span>
                                        Hamısını göstər ({filteredProducts.length})
                                      </span>
                                    </button>
                                  ) : null}
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVisibleCount(HOME_PRODUCT_PREVIEW_COUNT);
                                    document
                                      .getElementById('kataloq')
                                      ?.scrollIntoView({ behavior: 'smooth' });
                                  }}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:border-[#2563EB] text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors cursor-pointer"
                                >
                                  <span>Az göstər ({HOME_PRODUCT_PREVIEW_COUNT} məhsul)</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>

                {/* Mobile Slide-Over Filter Drawer */}
                <AnimatePresence>
                  {mobileFiltersOpen ? (
                    <motion.div
                      key="mobile-filter-drawer"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
                      className="fixed inset-0 z-50 lg:hidden flex justify-start bg-slate-950/60 backdrop-blur-[2px]"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Kataloq filtrləri"
                    >
                      <div
                        className="absolute inset-0"
                        onClick={() => setMobileFiltersOpen(false)}
                        aria-hidden="true"
                      />
                      <motion.aside
                        initial={shouldReduceMotion ? { x: 0 } : { x: '-100%' }}
                        animate={{ x: 0 }}
                        exit={shouldReduceMotion ? { x: 0 } : { x: '-100%' }}
                        transition={{
                          duration: shouldReduceMotion ? 0.01 : 0.24,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="relative z-10 w-[86%] max-w-sm bg-white dark:bg-[#0F172A] h-full flex flex-col border-r border-slate-200 dark:border-slate-800 shadow-2xl"
                      >
                        <div className="px-5 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B132B] dark:text-white">
                            <Filter className="w-4 h-4 text-[#2563EB]" />
                            <span>Filtrlər</span>
                          </div>
                          <div className="flex items-center gap-3">
                            {hasActiveFilter ? (
                              <button
                                type="button"
                                onClick={resetAllFilters}
                                className="text-xs font-semibold text-[#2563EB] cursor-pointer"
                              >
                                Təmizlə
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setMobileFiltersOpen(false)}
                              aria-label="Bağla"
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-5">{filterControlsBody}</div>
                        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-[#F6F8FC] dark:bg-[#0B1222]">
                          <button
                            type="button"
                            onClick={() => setMobileFiltersOpen(false)}
                            className="w-full py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                          >
                            Nəticələri göstər ({filteredProducts.length})
                          </button>
                        </div>
                      </motion.aside>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </>
            );
          })()}
        </section>

        {/* Corporate B2B Procurement Strip (Layered Atelier Indigo) */}
        <section
          id="korporativ"
          className="relative overflow-hidden bg-gradient-to-br from-[#0B132B] via-[#101E42] to-[#0B132B] text-white border-y border-slate-800/80 py-10 sm:py-12"
        >
          <div
            className="pointer-events-none absolute inset-0 bg-atelier-dots-dark opacity-70"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -right-12 w-[420px] h-[320px] rounded-full bg-blue-500/20 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
            <div className="lg:col-span-4 space-y-3">
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] font-semibold text-[#93C5FD]">
                Korporativ Təchizat (B2B)
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight leading-snug text-balance">
                Şirkətlər üçün müqaviləli ofis təchizatı
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                VÖEN ilə qeydiyyatsız rəsmiləşdirmə, e-Qaimə və topdan qiymət cədvəli.
              </p>
              <div className="pt-1.5">
                <motion.button
                  type="button"
                  whileHover={shouldReduceMotion ? undefined : { y: -1 }}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                  onClick={() => {
                    setCustomerType('corporate');
                    setPaymentMethod('bank_transfer');
                    setDrawerView('bag');
                    setCheckoutStep(cartItems.length > 0 ? 'checkout' : 'cart');
                    setDrawerOpen(true);
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-semibold whitespace-nowrap cursor-pointer ${primaryCtaClass}`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Korporativ Sifariş Rəsmiləşdir</span>
                </motion.button>
              </div>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {[
                {
                  num: '01',
                  title: 'Rəsmi Müqavilə və e-Qaimə',
                  desc: 'Hüquqi şəxslər və fərdi sahibkarlar üçün VÖEN üzərindən e-Qaimə sənədləşməsi.',
                  Icon: FileText,
                },
                {
                  num: '02',
                  title: 'Pilləli Topdan Qiymət',
                  desc: '10+ və 50+ ədəd sifarişlərdə avtomatik topdan endirimlər.',
                  Icon: Tag,
                },
                {
                  num: '03',
                  title: 'Bakı Daxili Çatdırılma',
                  desc:
                    effectiveFreeThreshold === 0
                      ? 'Bütün korporativ sifarişlərdə ofisinizə pulsuz kuryer təhvili.'
                      : `${effectiveFreeThreshold.toFixed(
                          0
                        )} ₼+ sifarişlərdə ofisinizə pulsuz kuryer təhvili.`,
                  Icon: Truck,
                },
                {
                  num: '04',
                  title: 'Fərdi Menecer Dəstəyi',
                  desc: 'Aylıq təchizat siyahısı və bank köçürmələrinin izlənməsi.',
                  Icon: ShieldCheck,
                },
              ].map((row, rowIdx) => (
                <motion.div
                  key={row.num}
                  initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.01 : 0.26,
                    delay: shouldReduceMotion ? 0 : rowIdx * 0.05,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={shouldReduceMotion ? undefined : { y: -2 }}
                  className="p-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] backdrop-blur-sm border border-white/10 hover:border-blue-400/35 flex items-start gap-3 transition-colors"
                >
                  <span className="font-mono text-[11px] font-semibold text-[#93C5FD] pt-0.5 shrink-0">
                    {row.num}.
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <row.Icon className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <h3 className="font-display text-xs sm:text-sm font-bold text-white leading-tight truncate">
                        {row.title}
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {row.desc}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Architectural Delivery & Payment Hairline Strip */}
        <section
          id="catdirilma"
          className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-12"
        >
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.28,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 shadow-xs"
          >
            <div className="p-6 sm:p-7 space-y-2.5">
              <div className="flex items-center gap-3 font-display text-sm sm:text-base font-bold text-[#0B132B] dark:text-white">
                <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </span>
                <span>01. Kuryerlə Çatdırılma</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {effectiveFreeThreshold === 0
                  ? 'Bakı daxili eyni gün və ya növbəti iş günü pulsuz kuryer çatdırılması.'
                  : `Bakı daxili eyni gün və ya növbəti iş günü çatdırılma. ${effectiveFreeThreshold.toFixed(
                      0
                    )} ₼-dan aşağı sifarişlərdə ${effectiveCourierFee.toFixed(
                      2
                    )} ₼, ${effectiveFreeThreshold.toFixed(0)} ₼+ sifarişlərdə pulsuz.`}
              </p>
            </div>
            <div className="p-6 sm:p-7 space-y-2.5">
              <div className="flex items-center gap-3 font-display text-sm sm:text-base font-bold text-[#0B132B] dark:text-white">
                <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </span>
                <span>02. Mağazadan Təhvilalma</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Onlayn sifariş verdikdən sonra məhsullarınız anbarda ayrılır və iş
                saatları ərzində növbəsiz təhvil verilir.
              </p>
            </div>
            <div className="p-6 sm:p-7 space-y-2.5">
              <div className="flex items-center gap-3 font-display text-sm sm:text-base font-bold text-[#0B132B] dark:text-white">
                <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </span>
                <span>03. Çevik Ödəniş Üsulları</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Qapıda nağd və ya POS-terminal, onlayn kartla ödəniş, həmçinin şirkətlər
                üçün hesab-faktura əsasında bank köçürməsi.
              </p>
            </div>
          </motion.div>
        </section>
      </main>

      {/* Minimal Bottom Toast */}
      <AnimatePresence>
        {toastMessage && !drawerOpen ? (
          <motion.div
            key="storefront-toast"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.22,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="fixed bottom-20 lg:bottom-5 right-4 lg:right-5 z-40 max-w-xs bg-[#0B132B] text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700/80 flex items-center gap-3"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-medium truncate flex-1">{toastMessage}</span>
            <button
              type="button"
              onClick={() => {
                setDrawerView('bag');
                setDrawerOpen(true);
              }}
              className="text-xs font-bold text-amber-300 hover:underline shrink-0 cursor-pointer"
            >
              Səbət
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Architectural Corporate Footer */}
      <footer className="bg-white dark:bg-[#0A1223] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2.5">
            <StorefrontBrandLogo storeName={meta.storeName} size="footer" />
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {meta.subtitle} — pərakəndə və korporativ təchizat platforması.
            </p>
          </div>

          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="font-bold text-[#0B132B] dark:text-white uppercase tracking-wider text-[11px]">
              Əlaqə və Ünvan
            </div>
            {meta.phone ? (
              <a
                href={`tel:${meta.phone}`}
                className="flex items-center gap-2 hover:text-[#2563EB] transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span className="font-mono">{meta.phone}</span>
              </a>
            ) : null}
            {meta.address ? (
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5" />
                <span>{meta.address}</span>
              </div>
            ) : null}
            {meta.workingHours ? (
              <div className="flex items-center gap-2">
                <Clock className="w-3.5 h-3.5" />
                <span>{meta.workingHours}</span>
              </div>
            ) : null}
            {whatsappOrderHref ? (
              <a
                href={whatsappOrderHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp dəstək</span>
              </a>
            ) : null}
          </div>

          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="font-bold text-[#0D1A30] dark:text-white uppercase tracking-wider text-[11px]">
              Görünüş və Sürətli Keçid
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Gündüz rejimi</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#0D1A30]" />
                    <span>Gecə rejimi</span>
                  </>
                )}
              </button>

              <a
                href="#kataloq"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB]"
              >
                <span>Kataloq</span>
              </a>

              <a
                href="#korporativ"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#2563EB]"
              >
                <span>Korporativ (B2B)</span>
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Product Detail Page (PDP) Modal */}
      <AnimatePresence>
        {pdpProduct ? (
          <motion.div
            key="pdp-dialog"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-[3px]"
            role="dialog"
            aria-modal="true"
            aria-label={pdpProduct.name}
          >
            <div
              className="absolute inset-0"
              onClick={() => setPdpProduct(null)}
              aria-hidden="true"
            />
            <motion.div
              key="pdp-card-shell"
              initial={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.94, y: 22 }
              }
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, scale: 0.96, y: 12 }
              }
              transition={{
                duration: shouldReduceMotion ? 0.01 : 0.28,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative z-10 w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg shadow-2xl p-5 sm:p-8 space-y-7"
            >
              <button
                type="button"
                onClick={() => setPdpProduct(null)}
                aria-label="Bağla"
                className="p-2 text-slate-500 hover:text-[#0D1A30] dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 absolute right-4 top-4 z-20 cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <motion.div
                key={pdpProduct.id}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: shouldReduceMotion ? 0.01 : 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-7"
              >
                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: shouldReduceMotion ? 0.01 : 0.26, delay: shouldReduceMotion ? 0 : 0.04, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-5 space-y-3"
                >
                  <div className="h-64 sm:h-72 rounded-lg bg-[#F1F3F7] dark:bg-[#0B1322] border border-slate-200 dark:border-slate-800 overflow-hidden flex items-center justify-center">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={`pdp-img-${pdpProduct.id}-${pdpActiveImageIdx}`}
                        initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.98 }}
                        transition={{ duration: shouldReduceMotion ? 0.01 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="w-full h-full flex items-center justify-center"
                      >
                        {pdpActiveImageIdx === 0 ? (
                          (pdpProduct.imageDataUrl || pdpProduct.imageUrl) && !pdpCustomImgFailed ? (
                            <img
                              src={pdpProduct.imageDataUrl || pdpProduct.imageUrl}
                              alt={pdpProduct.name}
                              referrerPolicy="no-referrer"
                              onError={() => setPdpCustomImgFailed(true)}
                              className="w-full h-full object-contain p-3"
                            />
                          ) : (
                            <ProductThumb
                              name={pdpProduct.name}
                              category={pdpProduct.category}
                              icon={pdpProduct.icon}
                              sizeClassName="w-40 h-40 border-0 bg-transparent shadow-none"
                              imgClassName="w-32 h-32"
                            />
                          )
                        ) : pdpActiveImageIdx === 1 && !failedImageKeys[`pdp_cat_${pdpProduct.id}`] ? (
                          <img
                            src={getStorefrontCategoryImage(
                              pdpProduct.category,
                              pdpProduct.name,
                              pdpProduct.imageKey
                            )}
                            alt={pdpProduct.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImageKeys((prev) => ({
                                ...prev,
                                [`pdp_cat_${pdpProduct.id}`]: true,
                              }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : pdpActiveImageIdx === 1 ? (
                          <ProductThumb
                            name={pdpProduct.name}
                            category={pdpProduct.category}
                            icon={pdpProduct.icon}
                            sizeClassName="w-40 h-40 border-0 bg-transparent shadow-none"
                            imgClassName="w-32 h-32"
                          />
                        ) : (
                          <div className="p-6 text-center space-y-2">
                            <Package className="w-10 h-10 text-[#2563EB] mx-auto" />
                            <div className="text-xs font-semibold text-[#0D1A30] dark:text-white">
                              {pdpProduct.packSize || `1 ${pdpProduct.unit}`}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              SKU: {pdpProduct.sku || pdpProduct.productId}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { idx: 0, label: 'Məhsul' },
                      { idx: 1, label: 'Kateqoriya' },
                      { idx: 2, label: 'Qablaşdırma' },
                    ].map((thumb) => (
                      <button
                        key={thumb.idx}
                        type="button"
                        onClick={() => setPdpActiveImageIdx(thumb.idx)}
                        className={`py-2 px-2 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                          pdpActiveImageIdx === thumb.idx
                            ? 'border-[#165DFF] bg-blue-50 dark:bg-blue-950/50 text-[#165DFF]'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        {thumb.label}
                      </button>
                    ))}
                  </div>
                </motion.div>

                <motion.div
                  initial={shouldReduceMotion ? false : { opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: shouldReduceMotion ? 0.01 : 0.26, delay: shouldReduceMotion ? 0 : 0.07, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-7 space-y-5"
                >
                  <div className="space-y-1.5 pr-8">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {pdpProduct.category}
                      {pdpProduct.subCategory ? ` · ${pdpProduct.subCategory}` : ''}
                      {pdpProduct.brand ? ` · ${pdpProduct.brand}` : ''}
                    </div>
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0D1A30] dark:text-white leading-snug">
                      {pdpProduct.name}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      <span>SKU: {pdpProduct.sku || pdpProduct.productId}</span>
                      <span>·</span>
                      <span
                        className={
                          pdpProduct.inStock
                            ? 'text-emerald-700 dark:text-emerald-400 font-sans font-semibold'
                            : 'text-slate-500 font-sans'
                        }
                      >
                        {pdpProduct.inStock ? 'Anbarda var' : 'Hazırda bitib'}
                      </span>
                    </div>
                  </div>

                  {pdpProduct.description ? (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {pdpProduct.description}
                    </p>
                  ) : null}

                  {/* Architectural High-Contrast Price Showcase */}
                  {(() => {
                    const activeUnitPrice = pdpActiveTier?.unitPrice ?? pdpProduct.salePrice;
                    const lineTotal = activeUnitPrice * pdpQty;
                    const compareBase =
                      typeof pdpProduct.compareAtPrice === 'number' &&
                      pdpProduct.compareAtPrice > activeUnitPrice
                        ? pdpProduct.compareAtPrice
                        : pdpProduct.salePrice > activeUnitPrice
                        ? pdpProduct.salePrice
                        : 0;
                    const totalSavings =
                      compareBase > activeUnitPrice
                        ? Math.round((compareBase - activeUnitPrice) * pdpQty * 100) / 100
                        : 0;
                    const discountPct =
                      compareBase > activeUnitPrice
                        ? Math.round(((compareBase - activeUnitPrice) / compareBase) * 100)
                        : 0;

                    return (
                      <div className="rounded-lg overflow-hidden border border-[#172554]/15 dark:border-slate-700 shadow-sm">
                        {/* Contrast Navy Price Ticket Header */}
                        <div className="bg-[#172554] dark:bg-[#091224] text-white px-4 sm:px-5 py-4 flex flex-wrap items-end justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px] font-medium text-blue-200/80">
                              <span>
                                {pdpActiveTier?.isDiscountedTier
                                  ? pdpActiveTier.tierLabel
                                  : 'Cari vahid qiymət'}
                              </span>
                              {discountPct > 0 ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono font-bold text-[#FF977D]">
                                    -{discountPct}% endirim
                                  </span>
                                </>
                              ) : null}
                            </div>

                            <div className="flex items-baseline gap-2.5">
                              <motion.span
                                key={activeUnitPrice}
                                initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                className="text-2xl sm:text-[30px] font-extrabold font-mono tabular-nums tracking-tight text-white leading-none"
                              >
                                {formatMoney(activeUnitPrice)}
                              </motion.span>
                              <span className="text-xs font-medium text-blue-200/75">
                                / {pdpProduct.unit}
                              </span>
                              {compareBase > activeUnitPrice ? (
                                <span className="text-xs sm:text-sm font-mono tabular-nums text-blue-200/55 line-through">
                                  {formatMoney(compareBase)}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="text-left sm:text-right space-y-0.5">
                            <div className="text-[11px] font-medium text-blue-200/80 tabular-nums">
                              {pdpQty} {pdpProduct.unit} üzrə cəm
                            </div>
                            <motion.div
                              key={lineTotal}
                              initial={shouldReduceMotion ? false : { opacity: 0.65, scale: 0.97 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.15 }}
                              className="text-lg sm:text-xl font-extrabold font-mono tabular-nums text-[#FF977D] leading-tight"
                            >
                              {formatMoney(lineTotal)}
                            </motion.div>
                            {totalSavings > 0 ? (
                              <div className="text-[11px] font-medium text-emerald-300 tabular-nums">
                                Qənaət: {formatMoney(totalSavings)}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {/* Interactive Segmented Tier Selector */}
                        <div className="bg-[#F4F6FA] dark:bg-slate-900/95 p-3 space-y-2 border-t border-white/10">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-[#172554] dark:text-slate-200">
                              Topdan Tarif Pillələri
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              Sətrə klikləyin
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {pdpTiers.map((tier) => {
                              const isActive = pdpActiveTier?.unitPrice === tier.unitPrice;
                              return (
                                <button
                                  key={tier.rangeLabel}
                                  type="button"
                                  onClick={() => {
                                    const maxStock = Math.max(
                                      1,
                                      Math.floor(pdpProduct.stockQuantity)
                                    );
                                    setPdpQty(Math.min(maxStock, tier.minQty));
                                  }}
                                  className={`p-2.5 rounded-md text-left transition-all duration-150 cursor-pointer ${
                                    isActive
                                      ? 'bg-white dark:bg-[#13203B] ring-2 ring-[#2563EB] shadow-sm'
                                      : 'bg-white/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 hover:border-[#172554]/40 dark:hover:border-slate-600'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                    <span className="truncate">{tier.rangeLabel}</span>
                                    {isActive ? (
                                      <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                                    ) : null}
                                  </div>
                                  <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#172554] dark:text-white mt-1">
                                    {formatMoney(tier.unitPrice)}
                                  </div>
                                  {tier.savingsPercent > 0 ? (
                                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                                      -{tier.savingsPercent}% qənaət
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-slate-400 mt-0.5">
                                      Standart tarif
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {pdpProduct.inStock ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-md bg-[#F6F7F9] dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => setPdpQty((q) => Math.max(1, q - 1))}
                          className="p-2.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={Math.max(1, Math.floor(pdpProduct.stockQuantity))}
                          value={pdpQty}
                          onChange={(e) => {
                            const parsed = Math.max(1, Math.floor(Number(e.target.value) || 1));
                            setPdpQty(
                              Math.min(
                                Math.max(1, Math.floor(pdpProduct.stockQuantity)),
                                parsed
                              )
                            );
                          }}
                          className="w-14 text-center text-sm font-mono font-bold bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPdpQty((q) =>
                              Math.min(
                                Math.max(1, Math.floor(pdpProduct.stockQuantity)),
                                q + 1
                              )
                            )
                          }
                          className="p-2.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          addToCart(pdpProduct, pdpQty);
                          setPdpProduct(null);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold cursor-pointer transition-colors"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>
                          Səbətə at (
                          {formatMoney((pdpActiveTier?.unitPrice ?? pdpProduct.salePrice) * pdpQty)}
                          )
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleWishlist(pdpProduct)}
                        className="p-3 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label="Seçilmişlərə at"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            wishlistIds.includes(pdpProduct.id)
                              ? 'text-rose-500 fill-rose-500'
                              : ''
                          }`}
                        />
                      </button>
                    </div>
                  ) : null}

                  <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-[#0D1A30] dark:text-slate-200">
                      Texniki Xüsusiyyətlər
                    </div>
                    <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {[
                        { label: 'Brend', value: pdpProduct.brand || '—' },
                        {
                          label: 'Ölçü',
                          value: pdpProduct.dimensions || 'Standart format',
                        },
                        { label: 'Rəng', value: pdpProduct.color || 'Standart' },
                        {
                          label: 'Qablaşdırma sayı',
                          value: pdpProduct.packSize || `1 ${pdpProduct.unit}`,
                        },
                        {
                          label: 'İstehsalçı ölkə',
                          value: pdpProduct.originCountry || '—',
                        },
                        {
                          label: 'İstifadə sahəsi',
                          value: formatUsageScopeLabel(pdpProduct.usageScope),
                        },
                      ].map((row) => (
                        <div key={row.label} className="grid grid-cols-2 px-3.5 py-2">
                          <dt className="text-slate-500 dark:text-slate-400">{row.label}</dt>
                          <dd className="font-semibold text-[#0D1A30] dark:text-white">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </motion.div>
              </motion.div>

              {pdpRelatedProducts.length > 0 ? (
                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#0D1A30] dark:text-white">
                    Oxşar Məhsullar
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {pdpRelatedProducts.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => openPdp(rel)}
                        className="text-left p-3 rounded-md border border-slate-200 dark:border-slate-800 hover:border-[#165DFF] bg-[#F6F7F9] dark:bg-slate-900/60 space-y-2 cursor-pointer transition-colors"
                      >
                        <ProductThumb
                          name={rel.name}
                          category={rel.category}
                          icon={rel.icon}
                          imageUrl={rel.imageUrl}
                          imageDataUrl={rel.imageDataUrl}
                          sizeClassName="w-10 h-10 rounded-sm"
                          imgClassName="w-7 h-7"
                        />
                        <div className="text-xs font-semibold text-[#0D1A30] dark:text-white line-clamp-2">
                          {rel.name}
                        </div>
                        <div className="text-xs font-mono font-bold text-[#0D1A30] dark:text-blue-400">
                          {formatMoney(rel.salePrice)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Slide-Over Cart / Checkout / Wishlist Drawer */}
      <AnimatePresence>
        {drawerOpen ? (
          <motion.div
            key="cart-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.18 }}
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/65 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label={drawerView === 'wishlist' ? 'Seçilmişlər' : 'Səbət və sifariş'}
          >
            <div
              className="absolute inset-0"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              key="cart-drawer-panel"
              initial={shouldReduceMotion ? { x: 0 } : { x: '100%' }}
              animate={{ x: 0 }}
              exit={shouldReduceMotion ? { x: 0 } : { x: '100%' }}
              transition={{
                duration: shouldReduceMotion ? 0.01 : 0.25,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative z-10 w-full max-w-lg bg-white dark:bg-[#0F172A] h-full flex flex-col border-l border-slate-200 dark:border-slate-800 shadow-2xl"
            >
              <div className="px-5 h-16 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => setDrawerView('bag')}
                    className={`py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                      drawerView === 'bag'
                        ? 'border-[#2563EB] text-[#0B132B] dark:text-white'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white'
                    }`}
                  >
                    Səbət ({cartTotalUnits})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerView('wishlist')}
                    className={`py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                      drawerView === 'wishlist'
                        ? 'border-[#2563EB] text-[#0B132B] dark:text-white'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0B132B] dark:hover:text-white'
                    }`}
                  >
                    Seçilmişlər ({wishlistProducts.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Bağla"
                  className="p-2 text-slate-500 hover:text-[#0B132B] dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {drawerView === 'wishlist' ? (
                  wishlistProducts.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <Heart className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="font-display text-sm font-bold text-[#0B132B] dark:text-white">
                        Seçilmişlər siyahısı boşdur
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bəyəndiyiniz məhsulları ürək ikonu ilə yadda saxlaya bilərsiniz.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {wishlistProducts.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb
                              name={item.name}
                              category={item.category}
                              icon={item.icon}
                              imageUrl={item.imageUrl}
                              imageDataUrl={item.imageDataUrl}
                              sizeClassName="w-11 h-11 rounded-lg"
                              imgClassName="w-8 h-8"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B132B] dark:text-white truncate">
                                {item.name}
                              </div>
                              <div className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatMoney(item.salePrice)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.inStock ? (
                              <button
                                type="button"
                                onClick={() => addToCart(item, 1)}
                                className="px-3 py-1.5 rounded-lg bg-[#0B132B] hover:bg-[#2563EB] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Səbətə
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => toggleWishlist(item)}
                              aria-label="Seçilmişlərdən sil"
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : submittedOrder ? (
                  <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-bold text-[#0B132B] dark:text-white">
                          Sifarişiniz qəbul olundu!
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Sifariş kodu:{' '}
                          <strong className="font-mono">{submittedOrder.orderNumber}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 rounded-lg p-3.5 text-xs space-y-1.5 border border-emerald-200/80 dark:border-emerald-900">
                      <div>
                        <strong>Növ:</strong>{' '}
                        {submittedOrder.customerType === 'corporate'
                          ? `Korporativ (${submittedOrder.companyName} · VÖEN: ${submittedOrder.companyTaxId})`
                          : 'Fiziki şəxs (Pərakəndə)'}
                      </div>
                      <div>
                        <strong>Təhvil:</strong> {submittedOrder.fulfillmentLabel}
                      </div>
                      <div>
                        <strong>Ödəniş:</strong>{' '}
                        {formatPaymentMethodText(submittedOrder.paymentMethod)}
                      </div>
                      <div className="pt-1 font-mono font-bold text-sm">
                        Yekun məbləğ: {formatMoney(submittedOrder.totalAmount)}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {whatsappOrderHref ? (
                        <a
                          href={whatsappOrderHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>WhatsApp ilə göndər</span>
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          handleCopySummary(
                            submittedOrder.orderNumber,
                            submittedOrder.summaryText
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                      >
                        {copiedOrderNo === submittedOrder.orderNumber ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Kopyalandı</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Kopyala</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : pricedCartLines.length === 0 ? (
                  <div className="py-14 text-center space-y-2.5">
                    <ShoppingBag className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                    <p className="font-display text-base font-bold text-[#0B132B] dark:text-white">
                      Səbətiniz boşdur
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kataloqdan məktəb və ofis məhsullarını seçib səbətə əlavə edin.
                    </p>
                  </div>
                ) : checkoutStep === 'cart' ? (
                  <div className="space-y-4">
                    {/* Free Courier Delivery Progress Indicator */}
                    {effectiveFreeThreshold > 0 ? (
                      <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-800 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B132B] dark:text-slate-100">
                            <Truck className="w-3.5 h-3.5 text-[#2563EB]" />
                            {cartSubtotal >= effectiveFreeThreshold
                              ? 'Pulsuz kuryer çatdırılması qazandınız!'
                              : `Pulsuz çatdırılma üçün ${formatMoney(
                                  Math.max(0, effectiveFreeThreshold - cartSubtotal)
                                )} qalıb`}
                          </span>
                          <span className="font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                            {Math.min(
                              100,
                              Math.round((cartSubtotal / effectiveFreeThreshold) * 100)
                            )}
                            %
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <motion.div
                            initial={false}
                            animate={{
                              scaleX: Math.min(1, cartSubtotal / effectiveFreeThreshold),
                            }}
                            transition={{
                              duration: shouldReduceMotion ? 0.01 : 0.35,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            className={`h-full w-full rounded-full origin-left transition-colors duration-300 ${
                              cartSubtotal >= effectiveFreeThreshold
                                ? 'bg-emerald-500'
                                : 'bg-[#2563EB]'
                            }`}
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <AnimatePresence initial={false}>
                        {pricedCartLines.map((entry) => (
                          <motion.div
                            key={entry.product.id}
                            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: 10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x: 16 }}
                            transition={{
                              duration: shouldReduceMotion ? 0.01 : 0.18,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            className="p-3.5 flex items-center justify-between gap-3"
                          >
                          <div className="flex items-center gap-3 min-w-0">
                            <ProductThumb
                              name={entry.product.name}
                              category={entry.product.category}
                              icon={entry.product.icon}
                              imageUrl={entry.product.imageUrl}
                              imageDataUrl={entry.product.imageDataUrl}
                              sizeClassName="w-11 h-11 rounded-lg"
                              imgClassName="w-8 h-8"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#0B132B] dark:text-white truncate">
                                {entry.product.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatMoney(entry.effectiveUnitPrice)} / {entry.product.unit}
                                {entry.isDiscountedTier ? (
                                  <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                                    ({entry.tierLabel})
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                onClick={() => adjustCartQty(entry.product.id, -1)}
                                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                aria-label="Miqdarı azalt"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 text-xs font-mono font-bold tabular-nums">
                                {entry.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustCartQty(entry.product.id, 1)}
                                disabled={
                                  entry.quantity >= Math.floor(entry.product.stockQuantity)
                                }
                                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                                aria-label="Miqdarı artır"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="text-right min-w-[64px]">
                              <div className="text-xs font-mono font-bold tabular-nums">
                                {formatMoney(entry.lineTotal)}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => removeFromCart(entry.product.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Promo-kod
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          placeholder="Promo-kodu daxil edin"
                          className="flex-1 px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono uppercase focus:outline-none focus:border-[#0B132B]"
                        />
                        <button
                          type="button"
                          disabled={promoBusy}
                          onClick={() => void handleApplyPromo()}
                          className="px-3.5 py-2 rounded-lg bg-[#0B132B] hover:bg-[#1A2F58] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          {promoBusy ? 'Yoxlanılır...' : 'Tətbiq et'}
                        </button>
                      </div>
                      {promoError ? (
                        <p className="text-[11px] text-red-600">{promoError}</p>
                      ) : promoResult && !promoResult.valid ? (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          {promoResult.error}
                        </p>
                      ) : promoResult && promoResult.valid ? (
                        <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                          <span>{promoResult.label}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedPromo(null);
                              setPromoInput('');
                            }}
                            className="underline cursor-pointer"
                          >
                            Ləğv et
                          </button>
                        </div>
                      ) : null}
                    </div>

                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Məhsulların cəmi:</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoney(cartSubtotal)}
                        </span>
                      </div>
                      {promoDiscountAmount > 0 ? (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                          <span>Promo-kod endirimi:</span>
                          <span className="font-mono font-semibold tabular-nums">
                            -{formatMoney(promoDiscountAmount)}
                          </span>
                        </div>
                      ) : null}
                      <div className="flex justify-between">
                        <span className="text-slate-500">
                          {effectiveFreeThreshold === 0
                            ? 'Çatdırılma:'
                            : `Çatdırılma (${effectiveFreeThreshold.toFixed(0)} ₼+ pulsuz):`}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {deliveryFee === 0 ? 'Pulsuz' : formatMoney(deliveryFee)}
                        </span>
                      </div>
                      <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex justify-between text-sm font-extrabold text-[#0B132B] dark:text-white">
                        <span>Yekun məbləğ:</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(cartFinalTotal)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCheckoutStep('checkout')}
                      className="w-full py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm shadow-[#2563EB]/15"
                    >
                      <span>Sifarişi rəsmiləşdir</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitOrder} className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('cart')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Səbətə qayıt</span>
                    </button>

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Müştəri növü
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleCustomerTypeChange('retail')}
                          className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            customerType === 'retail'
                              ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <User className="w-3.5 h-3.5" />
                          <span>Fiziki şəxs</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCustomerTypeChange('corporate')}
                          className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            customerType === 'corporate'
                              ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Building2 className="w-3.5 h-3.5" />
                          <span>Hüquqi şəxs (B2B)</span>
                        </button>
                      </div>
                    </div>

                    {customerType === 'corporate' ? (
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold mb-1">
                              Şirkətin adı *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={PUBLIC_ORDER_LIMITS.COMPANY_NAME_MAX}
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              placeholder="Məs: ABC Holding MMC"
                              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold mb-1">
                              VÖEN *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={PUBLIC_ORDER_LIMITS.TAX_ID_MAX}
                              value={companyTaxId}
                              onChange={(e) => setCompanyTaxId(e.target.value)}
                              placeholder="10 rəqəmli VÖEN"
                              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">
                            Əlaqədar şəxs
                          </label>
                          <input
                            type="text"
                            maxLength={PUBLIC_ORDER_LIMITS.CONTACT_PERSON_MAX}
                            value={contactPerson}
                            onChange={(e) => setContactPerson(e.target.value)}
                            placeholder="Təchizat üzrə məsul şəxs"
                            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                          />
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={requiresEInvoice}
                            onChange={(e) => setRequiresEInvoice(e.target.checked)}
                            className="w-4 h-4 rounded-sm accent-[#2563EB]"
                          />
                          <span>Elektron qaimə-faktura (e-Qaimə) tələb olunur</span>
                        </label>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {customerType === 'corporate' ? 'Sifarişçi Ad/Soyad *' : 'Ad və Soyad *'}
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={PUBLIC_ORDER_LIMITS.CUSTOMER_NAME_MAX}
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Ad Soyad"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Əlaqə telefonu *
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={PUBLIC_ORDER_LIMITS.CUSTOMER_PHONE_MAX}
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+994 50 000 00 00"
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Çatdırılma üsulu
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDeliveryMethod('courier')}
                          className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            deliveryMethod === 'courier'
                              ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Kuryerlə ünvana</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryMethod('pickup')}
                          className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            deliveryMethod === 'pickup'
                              ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Store className="w-3.5 h-3.5" />
                          <span>Mağazadan al</span>
                        </button>
                      </div>
                    </div>

                    {deliveryMethod === 'courier' ? (
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Çatdırılma ünvanı *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={PUBLIC_ORDER_LIMITS.DELIVERY_ADDRESS_MAX}
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Bakı şəh., küçə, bina, ofis/mənzil..."
                          className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                        />
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Ödəniş üsulu
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'cash_on_delivery', label: 'Qapıda nağd/kart' },
                            { id: 'online_card', label: 'Onlayn kartla' },
                            { id: 'bank_transfer', label: 'Bank köçürməsi' },
                          ] as Array<{ id: PublicOrderPaymentMethod; label: string }>
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setPaymentMethod(pm.id)}
                            className={`p-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              paymentMethod === pm.id
                                ? 'border-[#2563EB] bg-blue-50/70 dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Əlavə qeyd
                      </label>
                      <textarea
                        rows={2}
                        maxLength={PUBLIC_ORDER_LIMITS.NOTE_MAX}
                        value={orderNote}
                        onChange={(e) => setOrderNote(e.target.value)}
                        placeholder="Çatdırılma vaxtı və ya əlavə istəklər..."
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs resize-none"
                      />
                    </div>

                    {orderError ? (
                      <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                        {orderError}
                      </div>
                    ) : null}

                    <div className="p-3.5 rounded-xl bg-[#F6F8FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm font-extrabold">
                      <span>Ödəniləcək yekun məbləğ:</span>
                      <span className="font-mono tabular-nums text-[#0B132B] dark:text-white">
                        {formatMoney(cartFinalTotal)}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={submittingOrder}
                      className="w-full py-3 rounded-xl bg-[#0B132B] hover:bg-[#1B315A] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {submittingOrder
                        ? 'Sifariş göndərilir...'
                        : 'Sifarişi Təsdiqlə və Göndər'}
                    </button>
                  </form>
                )}
              </div>
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Compact Fixed Mobile Bottom Navigation Bar (≤14% total mobile sticky height with header) */}
      <nav
        aria-label="Mobil naviqasiya"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white/95 dark:bg-[#070B14]/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 px-2"
      >
        <div className="max-w-md mx-auto h-full grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#2563EB] cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Ana səhifə</span>
          </button>

          <button
            type="button"
            onClick={() =>
              document.getElementById('kataloq')?.scrollIntoView({ behavior: 'smooth' })
            }
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#2563EB] cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
            <span>Kataloq</span>
          </button>

          <button
            type="button"
            onClick={focusSearchRail}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#2563EB] cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>Axtarış</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDrawerView('wishlist');
              setDrawerOpen(true);
            }}
            className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#2563EB] cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                wishlistProducts.length > 0 ? 'text-rose-600 fill-rose-600' : ''
              }`}
            />
            <span>
              Sevimlilər{wishlistProducts.length > 0 ? ` (${wishlistProducts.length})` : ''}
            </span>
          </button>

          <motion.button
            type="button"
            whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
            onClick={() => {
              setDrawerView('bag');
              setCheckoutStep('cart');
              setDrawerOpen(true);
            }}
            className="relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#2563EB] dark:text-blue-400 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <motion.span
              key={cartTotalUnits}
              initial={shouldReduceMotion ? false : { scale: 1.25 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.2 }}
              className="tabular-nums inline-block"
            >
              Səbət{cartTotalUnits > 0 ? ` (${cartTotalUnits})` : ''}
            </motion.span>
          </motion.button>
        </div>
      </nav>

      {onAuthSessionSuccess && onCustomerGoogleSignIn ? (
        <CustomerAuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSessionSuccess={async (session) => {
            await onAuthSessionSuccess(session);
            if (session.role === 'customer') {
              setToastMessage(`Xoş gəldiniz, ${session.displayName}!`);
            }
          }}
          onGoogleSignIn={async () => {
            const result = await onCustomerGoogleSignIn();
            if (result.ok) {
              setToastMessage('Google hesabı ilə giriş edildi.');
            }
            return result;
          }}
        />
      ) : null}

      <StorefrontWelcomeNoticeModal
        open={welcomeNoticeOpen}
        content={{
          storeName: meta.storeName,
          badge:
            meta.userNoticeBadge ??
            DEFAULT_STOREFRONT_META.userNoticeBadge ??
            'YENİ İL KAMPANİYASI',
          title:
            meta.userNoticeTitle ??
            DEFAULT_STOREFRONT_META.userNoticeTitle ??
            'Yeni İliniz Mübarək! Bayram Endirimləri Başladı',
          message:
            meta.userNoticeMessage ??
            DEFAULT_STOREFRONT_META.userNoticeMessage ??
            '',
          highlight:
            meta.userNoticeHighlight ??
            DEFAULT_STOREFRONT_META.userNoticeHighlight ??
            '',
          ctaLabel:
            meta.userNoticeCtaLabel ??
            DEFAULT_STOREFRONT_META.userNoticeCtaLabel ??
            '',
          ctaTarget:
            meta.userNoticeCtaTarget ??
            DEFAULT_STOREFRONT_META.userNoticeCtaTarget ??
            '',
          newYearAtmosphere: newYearEnabled,
        }}
        onAction={handleWelcomeNoticeAction}
        onClose={handleCloseWelcomeNotice}
      />
    </div>
  );
}
