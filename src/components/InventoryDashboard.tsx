import {
  AlertCircle,
  Barcode,
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderTree,
  Globe,
  Home,
  ImagePlus,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  Minus,
  Moon,
  Package,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Snowflake,
  Sun,
  Trash2,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  DEFAULT_CATEGORIES,
  getDebtRemainingAmount,
  getNetSaleAmount,
  getSaleCostAmount,
  getSaleNetProfit,
  type ActiveView,
  type AuthorizedUser,
  type BarcodeScanResult,
  type CategoryItem,
  type CheckoutCartItem,
  type DebtDirection,
  type DebtRecord,
  type DebtTransaction,
  type PaymentMethod,
  type Product,
  type PromoCodeRecord,
  type PublicOrder,
  type PublicOrderStatus,
  type PublicProduct,
  type ReceiptData,
  type ReceiptSettings,
  type SaleRecord,
  type ScreenLockSettings,
  type SortOption,
  type StationeryIconId,
  type StockFilter,
  type StocktakeItemRecord,
  type StocktakeRecord,
  type StorefrontCategoryConfig,
  type StorefrontMeta,
} from '../types/inventory';
import { exportCatalogCsv, exportCatalogXlsx } from '../utils/catalogExport';
import type { AppTheme } from '../utils/theme';
import { AdminAnalyticsView } from './AdminAnalyticsView';
import type { ServerAuthSession } from './AuthScreen';
import { AuthorizedUsersPanel } from './AuthorizedUsersPanel';
import { CampaignsModule } from './CampaignsModule';
import { CategoriesBrandsModule } from './CategoriesBrandsModule';
import { CategoryValueChart } from './CategoryValueChart';
import { CustomersModule } from './CustomersModule';
import { DebtsModule, type DebtFormPayload } from './DebtsModule';
import { PosWorkspace } from './PosWorkspace';
import { ProductThumb } from './ProductThumb';
import { PWAInstallButton } from './PWAInstallButton';
import { SalesReportModule } from './SalesReportModule';
import { SettingsPanel } from './SettingsPanel';
import { StocktakeModule, type SaveStocktakePayload } from './StocktakeModule';
import { StorefrontManagerModule } from './StorefrontManagerModule';
import { UserNoticeModule, type SaveUserNoticeInput } from './UserNoticeModule';

interface InventoryDashboardProps {
  activeView: ActiveView;
  onChangeActiveView: (view: ActiveView) => void;
  userUid: string;
  userEmail: string;
  isAdmin: boolean;
  theme: AppTheme;
  onToggleTheme: () => void;
  products: Product[];
  customCategories: CategoryItem[];
  sales: SaleRecord[];
  debts: DebtRecord[];
  stocktakes: StocktakeRecord[];
  authorizedUsers: AuthorizedUser[];
  receiptSettings: ReceiptSettings;
  screenLockSettings: ScreenLockSettings;
  loading: boolean;
  syncNotice: string | null;
  hasBlockingModal: boolean;
  externalSearch?: { seq: number; code: string } | null;
  externalPosScan?: { seq: number; scan: BarcodeScanResult } | null;
  externalStocktakeScan?: { seq: number; scan: BarcodeScanResult } | null;
  lastCreatedStocktakeProduct?: { seq: number; product: Product } | null;
  onSignOut: () => void;
  onSwitchPanelUser?: () => void;
  onLockNow: () => void;
  onOpenPinSetup: () => void;
  onOpenNewProduct: () => void;
  onOpenEditProduct: (product: Product) => void;
  onOpenQuickScanner: (
    tab: 'camera' | 'gallery',
    target?: 'lookup' | 'pos' | 'stocktake'
  ) => void;
  onOpenSale: () => void;
  onOpenReturnModal: (sale?: SaleRecord) => void;
  onConfirmCheckout: (
    items: CheckoutCartItem[],
    options: {
      paymentMethod: PaymentMethod;
      cashReceived?: number;
      discountAmount?: number;
    }
  ) => Promise<ReceiptData>;
  onCreateMissingProductFromPos: (scan?: BarcodeScanResult) => void;
  onCreateMissingProductFromStocktake: (scan?: BarcodeScanResult) => void;
  onOpenReceiptPreview: (receipt: ReceiptData) => void;
  onQuickAdjustQuantity: (product: Product, delta: number) => Promise<void>;
  onRequestDeleteProduct: (product: Product) => void;
  onAddCategory: (name: string) => Promise<void>;
  onDeleteCategory: (cat: CategoryItem) => void;
  onOpenReceiptSettings: () => void;
  onSaveReceiptSettings: (next: ReceiptSettings) => Promise<void>;
  onSaveScreenLockSettings: (next: ScreenLockSettings) => Promise<void>;
  onReprintSale: (sale: SaleRecord) => void;
  onRequestDeleteSale: (sale: SaleRecord) => void;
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
  onSaveStocktake: (payload: SaveStocktakePayload) => Promise<void>;
  onFetchStocktakeItems: (stocktakeId: string) => Promise<StocktakeItemRecord[]>;
  onRequestDeleteStocktake: (stocktake: StocktakeRecord) => void;
  onAddAuthorizedUser: (email: string, label?: string) => Promise<void>;
  onRequestDeleteAuthorizedUser: (authUser: AuthorizedUser) => void;
  serverAuthSession?: ServerAuthSession | null;
  onEnsureServerSession?: () => Promise<ServerAuthSession | null>;
  publicProducts: PublicProduct[];
  publicOrders: PublicOrder[];
  promoCodes: PromoCodeRecord[];
  storefrontMeta: StorefrontMeta;
  storefrontCatalogProducts?: Product[];
  isStorefrontCatalogOwner?: boolean;
  storefrontSourceEmail?: string;
  onOpenPublicSite: () => void;
  onSyncAllToStorefront: () => Promise<void>;
  onSeedStarterStorefront: () => Promise<void>;
  onSaveStorefrontMeta: (
    next: Omit<StorefrontMeta, 'ownerId' | 'updatedAt'>
  ) => Promise<void>;
  onTogglePublicProductVisibility: (
    product: Product,
    nextVisible: boolean
  ) => Promise<void>;
  onBulkAdjustProductPrices: (
    productIds: string[],
    percentChange: number
  ) => Promise<void>;
  onInlineUpdateProduct: (
    product: Product,
    updates: { salePrice?: number; quantity?: number }
  ) => Promise<void>;
  onBulkUpdateVisibility: (
    productIds: string[],
    visible: boolean
  ) => Promise<void>;
  onBulkAdjustStock: (
    productIds: string[],
    delta: number
  ) => Promise<void>;
  onCloneProduct: (product: Product) => void;
  onRenameCategory: (
    categoryItem: CategoryItem | null,
    oldName: string,
    newName: string
  ) => Promise<void>;
  onUpdateCategorySubCategories: (
    categoryItem: CategoryItem | null,
    categoryName: string,
    subCategories: string[]
  ) => Promise<void>;
  onSaveStorefrontCategoriesOrder: (
    ordered: StorefrontCategoryConfig[]
  ) => Promise<void>;
  onSaveManagedBrands: (brands: string[]) => Promise<void>;
  onSavePromoCode: (input: {
    code: string;
    label: string;
    percent: number;
    minSubtotal: number;
    expiresAt?: string;
    usageLimit?: number;
    active: boolean;
  }) => Promise<void>;
  onTogglePromoCodeActive: (promo: PromoCodeRecord) => Promise<void>;
  onDeletePromoCode: (codeId: string) => Promise<void>;
  onSavePromoBanner: (banner: {
    promoBannerEnabled: boolean;
    promoBannerBadge: string;
    promoBannerText: string;
    promoBannerLink: string;
  }) => Promise<void>;
  onSaveUserNotice: (next: SaveUserNoticeInput) => Promise<void>;
  onToggleNewYearTheme: (enabled: boolean) => Promise<void>;
  onUpdatePublicOrderStatus: (
    orderId: string,
    status: PublicOrderStatus
  ) => Promise<void>;
  onRequestDeletePublicOrder: (order: PublicOrder) => void;
}

function getStockStatus(product: Product): {
  label: string;
  tone: 'ok' | 'low' | 'out';
} {
  const min = typeof product.minStock === 'number' ? product.minStock : 5;
  if (product.quantity <= 0) {
    return { label: 'Bitib', tone: 'out' };
  }
  if (product.quantity <= min) {
    return { label: 'Az qalıb', tone: 'low' };
  }
  return { label: 'Stokda var', tone: 'ok' };
}

function formatPrice(val: number): string {
  return `${val.toFixed(2)} AZN`;
}

function formatLiveDate(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function formatLiveTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function getDateKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function LiveClockBadge() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <div className="hidden md:flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
        <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
        <span>{formatLiveDate(now)}</span>
      </div>

      <div className="hidden sm:flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
        <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
        <span>{formatLiveTime(now)}</span>
      </div>
    </>
  );
}

function getRecordTimestampMs(
  ts: Product['updatedAt'] | SaleRecord['soldAt'],
  docId: string
): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  const match = /_(\d{13})_/.exec(docId);
  if (match) {
    const parsed = Number(match[1]);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

export function InventoryDashboard({
  activeView,
  onChangeActiveView,
  userUid,
  userEmail,
  isAdmin,
  theme,
  onToggleTheme,
  products,
  customCategories,
  sales,
  debts,
  stocktakes,
  authorizedUsers,
  receiptSettings,
  screenLockSettings,
  loading,
  syncNotice,
  hasBlockingModal,
  externalSearch,
  externalPosScan,
  externalStocktakeScan,
  lastCreatedStocktakeProduct,
  onSignOut,
  onSwitchPanelUser,
  onLockNow,
  onOpenPinSetup,
  onOpenNewProduct,
  onOpenEditProduct,
  onOpenQuickScanner,
  onOpenSale,
  onOpenReturnModal,
  onConfirmCheckout,
  onCreateMissingProductFromPos,
  onCreateMissingProductFromStocktake,
  onOpenReceiptPreview,
  onQuickAdjustQuantity,
  onRequestDeleteProduct,
  onAddCategory,
  onDeleteCategory,
  onOpenReceiptSettings,
  onSaveReceiptSettings,
  onSaveScreenLockSettings,
  onReprintSale,
  onRequestDeleteSale,
  onCreateDebt,
  onUpdateDebt,
  onRecordDebtTransaction,
  onRequestDeleteDebt,
  onSubscribeDebtHistory,
  onSaveStocktake,
  onFetchStocktakeItems,
  onRequestDeleteStocktake,
  onAddAuthorizedUser,
  onRequestDeleteAuthorizedUser,
  serverAuthSession,
  onEnsureServerSession,
  publicProducts,
  publicOrders,
  promoCodes,
  storefrontMeta,
  storefrontCatalogProducts,
  isStorefrontCatalogOwner,
  storefrontSourceEmail,
  onOpenPublicSite,
  onSyncAllToStorefront,
  onSeedStarterStorefront,
  onSaveStorefrontMeta,
  onTogglePublicProductVisibility,
  onBulkAdjustProductPrices,
  onInlineUpdateProduct,
  onBulkUpdateVisibility,
  onBulkAdjustStock,
  onCloneProduct,
  onRenameCategory,
  onUpdateCategorySubCategories,
  onSaveStorefrontCategoriesOrder,
  onSaveManagedBrands,
  onSavePromoCode,
  onTogglePromoCodeActive,
  onDeletePromoCode,
  onSavePromoBanner,
  onSaveUserNotice,
  onToggleNewYearTheme,
  onUpdatePublicOrderStatus,
  onRequestDeletePublicOrder,
}: InventoryDashboardProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('updated_desc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [headerQuickSearch, setHeaderQuickSearch] = useState<string>('');
  const [searchField, setSearchField] = useState<'all' | 'name' | 'barcode'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [newYearToggleBusy, setNewYearToggleBusy] = useState<boolean>(false);
  const [warehouseOpen, setWarehouseOpen] = useState<boolean>(true);
  const canManagePanelUsers = isAdmin || Boolean(isStorefrontCatalogOwner);
  const newYearThemeEnabled = storefrontMeta.newYearThemeEnabled !== false;
  const handleToggleNewYearThemeClick = async () => {
    if (newYearToggleBusy) return;
    setNewYearToggleBusy(true);
    try {
      await onToggleNewYearTheme(!newYearThemeEnabled);
    } finally {
      setNewYearToggleBusy(false);
    }
  };
  const [reportsOpen, setReportsOpen] = useState<boolean>(false);
  const [debtsOpen, setDebtsOpen] = useState<boolean>(false);
  const [debtDirection, setDebtDirection] = useState<DebtDirection>('receivable');
  const [profileMenuOpen, setProfileMenuOpen] = useState<boolean>(false);
  const [notificationsOpen, setNotificationsOpen] = useState<boolean>(false);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkPercentInput, setBulkPercentInput] = useState<string>('10');
  const [bulkStockInput, setBulkStockInput] = useState<string>('10');
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [bulkPanelOpen, setBulkPanelOpen] = useState<boolean>(false);
  const [inlineEdit, setInlineEdit] = useState<{
    productId: string;
    field: 'salePrice' | 'quantity';
    value: string;
  } | null>(null);
  const [inlineSaving, setInlineSaving] = useState<boolean>(false);
  const [exportingXlsx, setExportingXlsx] = useState<boolean>(false);
  const [storefrontSyncBusy, setStorefrontSyncBusy] = useState<boolean>(false);
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getDateKey(new Date()));

  const shouldReduceMotion = useReducedMotion();
  const lastExternalSearchSeqRef = useRef<number>(externalSearch?.seq ?? 0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const profileDropdownRef = useRef<HTMLDivElement | null>(null);
  const notificationsDropdownRef = useRef<HTMLDivElement | null>(null);

  // Unified editable catalog: includes storefront catalog + own warehouse products without duplication
  const catalogProducts = useMemo(() => {
    if (!storefrontCatalogProducts || storefrontCatalogProducts.length === 0) {
      return products;
    }
    const merged = new Map<string, Product>();
    for (const item of storefrontCatalogProducts) {
      merged.set(item.id, item);
    }
    for (const item of products) {
      if (!merged.has(item.id)) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values());
  }, [products, storefrontCatalogProducts]);

  const publicVisibilityMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const pub of publicProducts) {
      map.set(pub.productId || pub.id, pub.visible);
    }
    return map;
  }, [publicProducts]);

  // Update date key only when midnight rolls over
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextKey = getDateKey(new Date());
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!profileMenuOpen && !notificationsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        profileMenuOpen &&
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
      if (
        notificationsOpen &&
        notificationsDropdownRef.current &&
        !notificationsDropdownRef.current.contains(e.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [profileMenuOpen, notificationsOpen]);

  // Global '/' quick-search shortcut & 'Escape' to close popovers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
        setInlineEdit(null);
        return;
      }
      if (e.key === '/' && !hasBlockingModal && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        if (
          activeView === 'inventory' ||
          activeView === 'low_stock' ||
          activeView === 'search'
        ) {
          searchInputRef.current?.focus();
        } else {
          headerSearchInputRef.current?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeView, hasBlockingModal]);

  // Focus search input when switching to Məhsul Axtarışı
  useEffect(() => {
    if (activeView === 'search') {
      window.setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [activeView]);

  useEffect(() => {
    if (!externalSearch || externalSearch.seq === lastExternalSearchSeqRef.current) {
      return;
    }
    lastExternalSearchSeqRef.current = externalSearch.seq;
    onChangeActiveView('search');
    setSelectedCategory('all');
    setStockFilter('all');
    setSearchField('all');
    setSearchQuery(externalSearch.code);
  }, [externalSearch, onChangeActiveView]);

  const allCategoryNames = useMemo(() => {
    const set = new Set<string>([
      ...(storefrontMeta.storefrontCategories || []).map((c) => c.name),
      ...DEFAULT_CATEGORIES,
      ...customCategories.map((c) => c.name),
      ...catalogProducts.map((p) => p.category),
    ]);
    return Array.from(set);
  }, [storefrontMeta.storefrontCategories, customCategories, catalogProducts]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of catalogProducts) {
      counts.set(p.category, (counts.get(p.category) || 0) + 1);
    }
    return counts;
  }, [catalogProducts]);

  const productIconMap = useMemo(() => {
    const map = new Map<string, StationeryIconId>();
    for (const p of catalogProducts) {
      if (p.icon) {
        map.set(p.id, p.icon);
      }
    }
    return map;
  }, [catalogProducts]);

  const productCostMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of catalogProducts) {
      if (
        typeof p.purchasePrice === 'number' &&
        !Number.isNaN(p.purchasePrice) &&
        p.purchasePrice >= 0
      ) {
        map.set(p.id, p.purchasePrice);
      }
    }
    return map;
  }, [catalogProducts]);

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    let lowOrOutCount = 0;

    for (const p of catalogProducts) {
      totalUnits += p.quantity;
      totalValue += p.quantity * p.salePrice;
      const status = getStockStatus(p);
      if (status.tone === 'low' || status.tone === 'out') {
        lowOrOutCount += 1;
      }
    }

    let todaySalesRevenue = 0;
    let todaySalesCost = 0;
    let todaySalesProfit = 0;
    let todayHasCost = false;
    const currentDate = new Date();
    const startOfToday = new Date(
      currentDate.getFullYear(),
      currentDate.getMonth(),
      currentDate.getDate()
    ).getTime();
    for (const s of sales) {
      const ms = getRecordTimestampMs(s.soldAt, s.id);
      if (ms >= startOfToday) {
        todaySalesRevenue += getNetSaleAmount(s);
        const cost = getSaleCostAmount(s, productCostMap);
        const profit = getSaleNetProfit(s, productCostMap);
        if (cost !== null && profit !== null) {
          todaySalesCost += cost;
          todaySalesProfit += profit;
          todayHasCost = true;
        }
      }
    }

    return {
      skuCount: catalogProducts.length,
      totalUnits,
      totalValue,
      lowOrOutCount,
      todaySalesRevenue: Math.round(todaySalesRevenue * 100) / 100,
      todaySalesCost: Math.round(todaySalesCost * 100) / 100,
      todaySalesProfit: Math.round(todaySalesProfit * 100) / 100,
      todayHasCost,
    };
  }, [catalogProducts, productCostMap, sales, todayDateKey]);

  const pendingOrders = useMemo(
    () => publicOrders.filter((o) => o.status === 'new'),
    [publicOrders]
  );

  const criticalStockProducts = useMemo(
    () =>
      catalogProducts
        .filter((p) => p.quantity < 5)
        .sort((a, b) => a.quantity - b.quantity),
    [catalogProducts]
  );

  const totalAlertsCount = pendingOrders.length + criticalStockProducts.length;

  const latestSale = useMemo(() => {
    if (sales.length === 0) return null;
    return [...sales].sort((a, b) => {
      const aMs = a.soldAt?.toMillis?.() ?? 0;
      const bMs = b.soldAt?.toMillis?.() ?? 0;
      return bMs - aMs;
    })[0];
  }, [sales]);

  const debtCounts = useMemo(() => {
    let openReceivables = 0;
    let openPayables = 0;
    for (const d of debts) {
      if (getDebtRemainingAmount(d) > 0) {
        if (d.direction === 'receivable') {
          openReceivables += 1;
        } else {
          openPayables += 1;
        }
      }
    }
    return { openReceivables, openPayables };
  }, [debts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const result = catalogProducts.filter((p) => {
      if (activeView === 'low_stock') {
        const status = getStockStatus(p);
        if (status.tone === 'ok') return false;
      }

      if (selectedCategory !== 'all' && p.category !== selectedCategory) {
        return false;
      }

      if (stockFilter !== 'all') {
        const status = getStockStatus(p);
        if (stockFilter === 'in_stock' && status.tone !== 'ok') return false;
        if (stockFilter === 'low_stock' && status.tone !== 'low') return false;
        if (stockFilter === 'out_of_stock' && status.tone !== 'out') return false;
      }

      if (q) {
        if (searchField === 'name') {
          if (!p.name.toLowerCase().includes(q)) return false;
        } else if (searchField === 'barcode') {
          if (!p.barcode.toLowerCase().includes(q)) return false;
        } else {
          const hay = `${p.name} ${p.barcode} ${p.brand || ''} ${p.category} ${
            p.subCategory || ''
          } ${p.shelfLocation || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }

      return true;
    });

    result.sort((a, b) => {
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, 'az');
      }
      if (sortBy === 'qty_asc') {
        return a.quantity - b.quantity;
      }
      if (sortBy === 'price_desc') {
        return b.salePrice - a.salePrice;
      }
      const aTime = getRecordTimestampMs(a.updatedAt, a.id);
      const bTime = getRecordTimestampMs(b.updatedAt, b.id);
      return bTime - aTime;
    });

    return result;
  }, [catalogProducts, activeView, selectedCategory, stockFilter, searchQuery, searchField, sortBy]);

  const handleHeaderQuickSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSearchField('all');
    setSearchQuery(headerQuickSearch);
    setSelectedCategory('all');
    setStockFilter('all');
    onChangeActiveView('inventory');
  };

  const toggleProductSelection = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedProductIds.includes(p.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProducts.map((p) => p.id));
      setSelectedProductIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedProductIds(filteredProducts.map((p) => p.id));
    }
  };

  const handleApplyBulkPriceAdjustment = async (sign: 1 | -1) => {
    const parsed = Number(bulkPercentInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 95) return;
    const targetIds =
      selectedProductIds.length > 0
        ? selectedProductIds
        : filteredProducts.map((p) => p.id);
    if (targetIds.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkAdjustProductPrices(targetIds, sign * parsed);
      setSelectedProductIds([]);
      setBulkPanelOpen(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleApplyBulkStockAdjustment = async () => {
    const parsed = Number(bulkStockInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const targetIds =
      selectedProductIds.length > 0
        ? selectedProductIds
        : filteredProducts.map((p) => p.id);
    if (targetIds.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkAdjustStock(targetIds, Math.round(parsed * 100) / 100);
      setSelectedProductIds([]);
      setBulkPanelOpen(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleApplyBulkVisibility = async (visible: boolean) => {
    const targetIds =
      selectedProductIds.length > 0
        ? selectedProductIds
        : filteredProducts.map((p) => p.id);
    if (targetIds.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateVisibility(targetIds, visible);
      setSelectedProductIds([]);
      setBulkPanelOpen(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCommitInlineEdit = async (product: Product) => {
    if (!inlineEdit || inlineEdit.productId !== product.id || inlineSaving) return;
    const parsed = Number(inlineEdit.value.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setInlineEdit(null);
      return;
    }
    if (inlineEdit.field === 'salePrice' && parsed <= 0) {
      setInlineEdit(null);
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    const currentValue =
      inlineEdit.field === 'salePrice' ? product.salePrice : product.quantity;
    if (rounded === currentValue) {
      setInlineEdit(null);
      return;
    }
    setInlineSaving(true);
    try {
      await onInlineUpdateProduct(
        product,
        inlineEdit.field === 'salePrice'
          ? { salePrice: rounded }
          : { quantity: rounded }
      );
      setInlineEdit(null);
    } finally {
      setInlineSaving(false);
    }
  };

  const handleExportXlsx = async () => {
    const list =
      selectedProductIds.length > 0
        ? catalogProducts.filter((p) => selectedProductIds.includes(p.id))
        : filteredProducts;
    if (list.length === 0) return;
    setExportingXlsx(true);
    try {
      await exportCatalogXlsx(list);
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleNavSelect = (view: ActiveView, category = 'all') => {
    onChangeActiveView(view);
    setSelectedCategory(category);
    if (view === 'inventory' || view === 'low_stock' || view === 'search') {
      setWarehouseOpen(true);
    }
    if (view === 'sales') {
      setReportsOpen(true);
    }
    if (view === 'debts') {
      setDebtsOpen(true);
    }
    setMobileMenuOpen(false);
  };

  const handleTriggerStorefrontSync = async () => {
    if (storefrontSyncBusy) return;
    setStorefrontSyncBusy(true);
    try {
      await onSyncAllToStorefront();
    } catch (err) {
      console.error('Storefront sync failed:', err);
    } finally {
      setStorefrontSyncBusy(false);
    }
  };

  const isWarehouseActive =
    activeView === 'inventory' ||
    activeView === 'low_stock' ||
    activeView === 'search';

  const headerMeta = useMemo(() => {
    switch (activeView) {
      case 'pos':
        return {
          title: 'Barkodla Satış (POS)',
          subtitle: 'Məhsulu barkodla oxudun və ya əl ilə əlavə edin',
          Icon: Barcode,
        };
      case 'home':
        return {
          title: 'İdarəetmə Paneli (Analitika)',
          subtitle: 'Real vaxt satış dövriyyəsi, B2C/B2B göstəriciləri və stok xəbərdarlıqları',
          Icon: Home,
        };
      case 'search':
        return {
          title: 'Məhsul Axtarışı',
          subtitle: 'Məhsul adı, SKU və ya barkod üzrə sürətli axtarış və redaktə',
          Icon: Search,
        };
      case 'inventory':
        return {
          title: selectedCategory === 'all' ? 'Məhsulların İdarə Edilməsi' : selectedCategory,
          subtitle: 'Kataloq, qiymət, şəkil redaktəsi, kütləvi yeniləmə və stok nəzarəti',
          Icon: Package,
        };
      case 'low_stock':
        return {
          title: 'Kritik və Bitən Stok',
          subtitle: 'Anbarda 5 ədəddən az qalan və tədarük tələb edən məhsullar',
          Icon: AlertCircle,
        };
      case 'orders':
        return {
          title: 'Sifarişlərin İdarə Edilməsi',
          subtitle: 'B2C pərakəndə və B2B korporativ sifarişlər, avtomatik stok və qaimə çapı',
          Icon: ShoppingBag,
        };
      case 'customers':
        return {
          title: 'Müştəri Bazası (CRM)',
          subtitle: 'Pərakəndə və Korporativ (VÖEN) müştəri tarixçəsi, dövriyyə və sürətli əlaqə',
          Icon: Users,
        };
      case 'categories':
        return {
          title: 'Kateqoriya və Brend İdarəetməsi',
          subtitle: 'Kateqoriya, alt-kateqoriya sıralaması və brend kataloqu',
          Icon: FolderTree,
        };
      case 'campaigns':
        return {
          title: 'Kampaniyalar və Promo-kodlar',
          subtitle: 'Canlı endirim kuponları və ana səhifə elan bannerinin idarəsi',
          Icon: Megaphone,
        };
      case 'user_notice':
        return {
          title: 'İstifadəçi Bildirişi',
          subtitle: 'Sayta ilk girişdə açılan Yeni İl təbriki və kampaniya bildirişi',
          Icon: BellRing,
        };
      case 'stocktake':
        return {
          title: 'Anbar Sayımı',
          subtitle: 'Barkodla fiziki sayım, kəsir və artıq məhsulların hesablanması',
          Icon: ClipboardCheck,
        };
      case 'sales':
        return {
          title: 'Günlük Satışlar və Mənfəət',
          subtitle: 'Günlük satış siyahısı, maya dəyəri və xalis gəlir hesablaması',
          Icon: BarChart3,
        };
      case 'debts':
        return {
          title:
            debtDirection === 'receivable'
              ? 'Borclular (Alacaqlar)'
              : 'Şirkətlərə Borcum',
          subtitle: 'Müştəri borcları (alacaqlar) və şirkətlərə olan ödəniş öhdəlikləri',
          Icon: Wallet,
        };
      case 'storefront':
        return {
          title: 'Mağaza Ayarları və Vitrin (/sayt)',
          subtitle: 'Çatdırılma tarifləri, əlaqə məlumatları və sayt vitrini ayarları',
          Icon: Globe,
        };
      case 'users':
        return {
          title: 'İstifadəçilər',
          subtitle: 'Mağaza sisteminə giriş icazəsi olan hesablar',
          Icon: Users,
        };
      case 'settings':
        return {
          title: 'Sistem və Çek Parametrləri',
          subtitle: 'Çek başlığı, Zyklen Z-604 printer və PIN kilid tənzimləmələri',
          Icon: Settings,
        };
    }
  }, [activeView, selectedCategory, debtDirection]);

  const HeaderIcon = headerMeta.Icon;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#13233F] text-white select-none">
      {/* Brand Block */}
      <div className="px-5 pt-5 pb-4 border-b border-white/10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleNavSelect('home')}
          className="flex items-center gap-3 text-left cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-6 h-6 text-[#F59E0B]" />
          </span>
          <div className="leading-tight">
            <div className="text-xl font-extrabold tracking-tight text-white">
              Məktəbli
            </div>
            <div className="text-[11px] font-medium text-slate-300 mt-0.5">
              Dəftərxana Sistemi
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          aria-label="Menyunu bağla"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          E-Ticarət İdarəetmə
        </div>

        <button
          type="button"
          onClick={() => handleNavSelect('home')}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'home'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Home className="w-4 h-4 shrink-0" />
          <span className="truncate">İdarəetmə Paneli</span>
        </button>

        {/* Expandable Məhsullar və Stok Group */}
        <div>
          <button
            type="button"
            onClick={() => {
              setWarehouseOpen((prev) => !prev);
              if (!isWarehouseActive) {
                handleNavSelect('inventory', 'all');
              }
            }}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              isWarehouseActive
                ? 'bg-[#1D72F3] text-white shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <Package className="w-4 h-4 shrink-0" />
              <span className="truncate">Məhsullar və Stok</span>
            </span>
            {warehouseOpen ? (
              <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 opacity-80 shrink-0" />
            )}
          </button>

          {warehouseOpen ? (
            <div className="mt-1 ml-4 pl-3 border-l border-white/15 space-y-1">
              <button
                type="button"
                onClick={() => handleNavSelect('inventory', 'all')}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'inventory' && selectedCategory === 'all'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Bütün Məhsullar</span>
                <span className="font-mono tabular-nums opacity-80">
                  {catalogProducts.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('low_stock', 'all')}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'low_stock'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Azalan / Kritik Stok</span>
                <span
                  className={`font-mono tabular-nums ${
                    metrics.lowOrOutCount > 0 ? 'text-amber-300 font-bold' : 'opacity-80'
                  }`}
                >
                  {metrics.lowOrOutCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('search', 'all')}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'search'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Məhsul Axtarışı</span>
                <Search className="w-3 h-3 opacity-70" />
              </button>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => handleNavSelect('orders')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'orders'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span className="truncate">Sifarişlər (B2C/B2B)</span>
          </span>
          {pendingOrders.length > 0 ? (
            <span className="font-mono tabular-nums text-xs px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 font-bold">
              {pendingOrders.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('customers')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'customers'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Müştərilər (B2C/B2B)</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('categories')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'categories'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <FolderTree className="w-4 h-4 shrink-0" />
            <span className="truncate">Kateqoriya və Brend</span>
          </span>
          <span className="font-mono tabular-nums text-xs opacity-75">
            {allCategoryNames.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('campaigns')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'campaigns'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <Megaphone className="w-4 h-4 shrink-0" />
            <span className="truncate">Kampaniyalar və Promo</span>
          </span>
          {promoCodes.filter((p) => p.active).length > 0 ? (
            <span className="font-mono tabular-nums text-xs opacity-75">
              {promoCodes.filter((p) => p.active).length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('user_notice')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'user_notice'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <BellRing className="w-4 h-4 shrink-0" />
            <span className="truncate">İstifadəçi Bildirişi</span>
          </span>
          <span
            className={`text-[11px] font-semibold ${
              storefrontMeta.userNoticeEnabled !== false
                ? 'text-emerald-300'
                : 'text-slate-400'
            }`}
          >
            {storefrontMeta.userNoticeEnabled !== false ? 'Aktiv' : 'Bağlı'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('storefront')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'storefront'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <Globe className="w-4 h-4 shrink-0" />
            <span className="truncate">Mağaza Ayarları</span>
          </span>
        </button>

        <div className="pt-3 px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Kassa və Anbar (POS)
        </div>

        <button
          type="button"
          onClick={() => handleNavSelect('pos')}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
            activeView === 'pos'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Barcode className="w-4 h-4 shrink-0" />
          <span className="truncate">Barkodla Satış</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            onOpenSale();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <ShoppingCart className="w-4 h-4 shrink-0" />
          <span className="truncate">Sürətli Satış Et</span>
        </button>

        <button
          type="button"
          onClick={() => handleNavSelect('stocktake')}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'stocktake'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3 truncate">
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">Anbar Sayımı</span>
          </span>
          {stocktakes.length > 0 ? (
            <span className="font-mono tabular-nums text-xs opacity-75">
              {stocktakes.length}
            </span>
          ) : null}
        </button>

        {/* Expandable Hesabatlar Group */}
        <div>
          <button
            type="button"
            onClick={() => {
              setReportsOpen((prev) => !prev);
              handleNavSelect('sales');
            }}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              activeView === 'sales'
                ? 'bg-[#1D72F3] text-white shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="truncate">Günlük Satışlar</span>
            </span>
            {reportsOpen ? (
              <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 opacity-80 shrink-0" />
            )}
          </button>

          {reportsOpen ? (
            <div className="mt-1 ml-4 pl-3 border-l border-white/15 space-y-1">
              <button
                type="button"
                onClick={() => handleNavSelect('sales')}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'sales'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Satış Jurnalı</span>
                <span className="font-mono tabular-nums opacity-80">
                  {sales.length}
                </span>
              </button>
            </div>
          ) : null}
        </div>

        {/* Expandable Borc Dəftəri Group */}
        <div>
          <button
            type="button"
            onClick={() => {
              setDebtsOpen((prev) => !prev);
              if (activeView !== 'debts') {
                handleNavSelect('debts');
              }
            }}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              activeView === 'debts'
                ? 'bg-[#1D72F3] text-white shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <Wallet className="w-4 h-4 shrink-0" />
              <span className="truncate">Borc Dəftəri</span>
            </span>
            {debtsOpen ? (
              <ChevronDown className="w-4 h-4 opacity-80 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 opacity-80 shrink-0" />
            )}
          </button>

          {debtsOpen ? (
            <div className="mt-1 ml-4 pl-3 border-l border-white/15 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setDebtDirection('receivable');
                  handleNavSelect('debts');
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'debts' && debtDirection === 'receivable'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Borclular</span>
                <span className="font-mono tabular-nums opacity-80">
                  {debtCounts.openReceivables}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDebtDirection('payable');
                  handleNavSelect('debts');
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeView === 'debts' && debtDirection === 'payable'
                    ? 'bg-white/15 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="truncate">Şirkətlərə Borcum</span>
                <span className="font-mono tabular-nums opacity-80">
                  {debtCounts.openPayables}
                </span>
              </button>
            </div>
          ) : null}
        </div>

        {canManagePanelUsers ? (
          <button
            type="button"
            onClick={() => handleNavSelect('users')}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              activeView === 'users'
                ? 'bg-[#1D72F3] text-white shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 truncate">
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">İstifadəçilər</span>
            </span>
            {isAdmin ? (
              <span className="font-mono tabular-nums text-xs opacity-75">
                {authorizedUsers.length + 1}
              </span>
            ) : null}
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => handleNavSelect('settings')}
          className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
            activeView === 'settings'
              ? 'bg-[#1D72F3] text-white shadow-sm'
              : 'text-slate-200 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span className="truncate">Çek və Sistem Ayarları</span>
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg text-slate-200 hover:bg-red-500/20 hover:text-red-200 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate">Çıxış</span>
        </button>
      </nav>

      {/* Bottom Slogan */}
      <div className="px-5 py-4 border-t border-white/10 text-center">
        <p className="italic text-slate-300/90 text-xs leading-snug tracking-wide">
          Uğurlu biznes
          <br />
          üçün doğru sistem!
        </p>
      </div>
    </div>
  );

  const showInventoryList =
    activeView === 'search' ||
    activeView === 'inventory' ||
    activeView === 'low_stock';

  return (
    <div className="min-h-screen bg-[#F0F4F9] dark:bg-[#0B1120] flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 xl:w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar matching mockup */}
        <header className="sticky top-0 z-20 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-7 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              aria-label="Menyunu aç"
            >
              <Menu className="w-5 h-5" />
            </button>

            <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-[#13233F] dark:text-blue-400 hidden sm:inline-flex items-center justify-center shrink-0">
              <HeaderIcon className="w-6 h-6" />
            </span>

            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                {headerMeta.title}
              </h1>
              {syncNotice ? (
                <p className="text-xs font-semibold text-[#05A660] dark:text-emerald-400 truncate">
                  {syncNotice}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                  {headerMeta.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Right: Global Search, Notifications, Theme, Storefront link, Lock Screen, Clock, Profile */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <form
              onSubmit={handleHeaderQuickSearchSubmit}
              className="hidden md:flex items-center relative w-44 lg:w-56"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                ref={headerSearchInputRef}
                type="text"
                value={headerQuickSearch}
                onChange={(e) => setHeaderQuickSearch(e.target.value)}
                placeholder="Məhsul / SKU axtar..."
                className="w-full pl-8 pr-7 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
              />
              {!headerQuickSearch ? (
                <kbd className="hidden lg:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded absolute right-2 pointer-events-none">
                  /
                </kbd>
              ) : null}
            </form>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Gündüz rejimi' : 'Gecə rejimi'}
              title={theme === 'dark' ? 'Gündüz rejiminə keç' : 'Gecə rejiminə keç'}
              className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-[#1976F3]" />
              )}
            </button>

            {/* Live Notifications Bell Popover */}
            <div className="relative" ref={notificationsDropdownRef}>
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                aria-label="Bildirişlər"
                title="Yeni sifariş və kritik stok bildirişləri"
                className="relative inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {totalAlertsCount > 0 ? (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {totalAlertsCount > 99 ? '99+' : totalAlertsCount}
                  </span>
                ) : null}
              </button>

              {notificationsOpen ? (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Bildirişlər ({totalAlertsCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {pendingOrders.length === 0 && criticalStockProducts.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                        Yeni bildiriş yoxdur. Bütün sifarişlər və stok nəzarətdədir.
                      </div>
                    ) : (
                      <>
                        {pendingOrders.slice(0, 5).map((ord) => (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              handleNavSelect('orders');
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-blue-50/50 dark:hover:bg-slate-800/60 flex items-start justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                Yeni Sifariş · {ord.orderNumber}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {ord.companyName || ord.customerName} · {ord.itemCount} ədəd
                              </div>
                            </div>
                            <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {ord.totalAmount.toFixed(2)} ₼
                            </span>
                          </button>
                        ))}
                        {criticalStockProducts.slice(0, 5).map((prod) => (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              handleNavSelect('low_stock');
                            }}
                            className="w-full px-4 py-2.5 text-left hover:bg-amber-50/50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 truncate">
                                Kritik stok: {prod.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {prod.category}
                              </div>
                            </div>
                            <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                              {prod.quantity} {prod.unit}
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => void handleTriggerStorefrontSync()}
              disabled={storefrontSyncBusy}
              title="Anbar məhsullarını onlayn saytla sinxronlaşdır"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-60 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${storefrontSyncBusy ? 'animate-spin' : ''}`}
              />
              <span className="hidden md:inline">
                {storefrontSyncBusy ? 'Sinxronlaşır...' : 'Sayta sinxronlaşdır'}
              </span>
              <span className="md:hidden">Sinxron</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleNewYearThemeClick()}
              disabled={newYearToggleBusy}
              aria-pressed={newYearThemeEnabled}
              title={
                newYearThemeEnabled
                  ? 'Saytdakı Yeni İl effektini söndür'
                  : 'Saytda Yeni İl effektini aktivləşdir'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer ${
                newYearThemeEnabled
                  ? 'border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Snowflake className={`w-3.5 h-3.5 ${newYearToggleBusy ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">
                {newYearThemeEnabled ? 'Yeni İl: Açıq' : 'Yeni İl: Bağlı'}
              </span>
              <span className="lg:hidden">
                {newYearThemeEnabled ? 'Yeni İl ✓' : 'Yeni İl'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenPublicSite}
              title="Müştəri vitrinini aç (/sayt)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">/sayt</span>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={onLockNow}
              title={
                screenLockSettings.lockPinHash
                  ? 'Ekranı kilidlə'
                  : 'Avtomatik ekran kilidi (PIN) təyin et'
              }
              aria-label="Ekranı kilidlə"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-[#1976F3] dark:text-blue-400" />
              <span className="hidden md:inline">
                {screenLockSettings.lockPinHash ? 'Kilidlə' : 'PIN kilid'}
              </span>
            </button>

            <LiveClockBadge />

            <div className="relative" ref={profileDropdownRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-[#1976F3]/15 text-[#1976F3] dark:text-blue-400 inline-flex items-center justify-center shrink-0">
                  <UserCircle2 className="w-5 h-5" />
                </span>
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 hidden sm:inline max-w-[120px] truncate">
                  {serverAuthSession?.username ||
                    (isAdmin ? 'Admin' : userEmail.split('@')[0])}
                </span>
                <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              </button>

              {profileMenuOpen ? (
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-2 z-30">
                  <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {serverAuthSession?.displayName ||
                        (isAdmin ? 'Mağaza Administratoru' : 'Kassir / İstifadəçi')}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {userEmail}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLockNow();
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4 text-[#1976F3]" />
                    <span>
                      {screenLockSettings.lockPinHash ? 'Ekranı kilidlə' : 'PIN kilid qur'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      handleNavSelect('settings');
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>Parametrlər</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleTheme();
                      setProfileMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-4 h-4 text-amber-400" />
                        <span>Gündüz rejimi</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-4 h-4 text-[#1976F3]" />
                        <span>Gecə rejimi</span>
                      </>
                    )}
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  {onSwitchPanelUser ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onSwitchPanelUser();
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                    >
                      <UserCircle2 className="w-4 h-4 text-[#1976F3]" />
                      <span>Panel istifadəçisini dəyiş</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Tam çıxış</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Workspace Main Body */}
        <main className="flex-1 px-4 sm:px-6 lg:px-7 py-5 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto space-y-5">
          {activeView === 'pos' ? (
            <PosWorkspace
              products={products}
              receiptSettings={receiptSettings}
              externalScan={externalPosScan}
              hasBlockingModal={hasBlockingModal}
              hasPastSales={Boolean(latestSale)}
              onConfirmCheckout={onConfirmCheckout}
              onOpenCameraScanner={() => onOpenQuickScanner('camera', 'pos')}
              onCreateMissingProduct={onCreateMissingProductFromPos}
              onOpenReceiptPreview={onOpenReceiptPreview}
              onOpenReturnModal={() => onOpenReturnModal()}
              onReprintLatestSale={
                latestSale ? () => onReprintSale(latestSale) : undefined
              }
            />
          ) : activeView === 'settings' ? (
            <SettingsPanel
              receiptSettings={receiptSettings}
              screenLockSettings={screenLockSettings}
              theme={theme}
              onToggleTheme={onToggleTheme}
              onSaveReceiptSettings={onSaveReceiptSettings}
              onSaveScreenLockSettings={onSaveScreenLockSettings}
              onOpenPinSetup={onOpenPinSetup}
              onLockNow={onLockNow}
            />
          ) : activeView === 'users' && canManagePanelUsers ? (
            <AuthorizedUsersPanel
              isAdmin={isAdmin}
              authorizedUsers={authorizedUsers}
              serverSession={serverAuthSession ?? null}
              onEnsureServerSession={onEnsureServerSession}
              onAddUser={onAddAuthorizedUser}
              onRequestDeleteUser={onRequestDeleteAuthorizedUser}
            />
          ) : activeView === 'sales' ? (
            <SalesReportModule
              sales={sales}
              productIconMap={productIconMap}
              productCostMap={productCostMap}
              storeName={receiptSettings.storeName}
              loading={loading}
              onOpenSaleModal={() => handleNavSelect('pos')}
              onOpenReceiptSettings={onOpenReceiptSettings}
              onReprintSale={onReprintSale}
              onRequestReturnSale={(sale) => onOpenReturnModal(sale)}
              onRequestDeleteSale={onRequestDeleteSale}
            />
          ) : activeView === 'debts' ? (
            <DebtsModule
              debts={debts}
              loading={loading}
              activeDirection={debtDirection}
              onChangeDirection={setDebtDirection}
              onCreateDebt={onCreateDebt}
              onUpdateDebt={onUpdateDebt}
              onRecordDebtTransaction={onRecordDebtTransaction}
              onRequestDeleteDebt={onRequestDeleteDebt}
              onSubscribeDebtHistory={onSubscribeDebtHistory}
            />
          ) : activeView === 'stocktake' ? (
            <StocktakeModule
              products={products}
              categories={allCategoryNames}
              stocktakes={stocktakes}
              loading={loading}
              userUid={userUid}
              hasBlockingModal={hasBlockingModal}
              externalScan={externalStocktakeScan}
              lastCreatedProduct={lastCreatedStocktakeProduct}
              onOpenScanner={(tab) => onOpenQuickScanner(tab, 'stocktake')}
              onCreateMissingProduct={onCreateMissingProductFromStocktake}
              onSaveStocktake={onSaveStocktake}
              onFetchStocktakeItems={onFetchStocktakeItems}
              onRequestDeleteStocktake={onRequestDeleteStocktake}
            />
          ) : activeView === 'orders' ? (
            <StorefrontManagerModule
              key="orders-module"
              initialTab="orders"
              canEditCatalog
              products={catalogProducts}
              publicProducts={publicProducts}
              publicOrders={publicOrders}
              sales={sales}
              storefrontMeta={storefrontMeta}
              storeTaxId={receiptSettings.taxId}
              isStorefrontCatalogOwner={isStorefrontCatalogOwner}
              storefrontSourceEmail={storefrontSourceEmail}
              onOpenPublicSite={onOpenPublicSite}
              onSyncAllToStorefront={onSyncAllToStorefront}
              onSeedStarterStorefront={onSeedStarterStorefront}
              onOpenNewProduct={onOpenNewProduct}
              onOpenEditProduct={onOpenEditProduct}
              onRequestDeleteProduct={onRequestDeleteProduct}
              onSaveStorefrontMeta={onSaveStorefrontMeta}
              onToggleNewYearTheme={onToggleNewYearTheme}
              onTogglePublicProductVisibility={onTogglePublicProductVisibility}
              onUpdatePublicOrderStatus={onUpdatePublicOrderStatus}
              onRequestDeletePublicOrder={onRequestDeletePublicOrder}
            />
          ) : activeView === 'storefront' ? (
            <StorefrontManagerModule
              key="storefront-settings-module"
              initialTab="settings"
              canEditCatalog
              products={catalogProducts}
              publicProducts={publicProducts}
              publicOrders={publicOrders}
              sales={sales}
              storefrontMeta={storefrontMeta}
              storeTaxId={receiptSettings.taxId}
              isStorefrontCatalogOwner={isStorefrontCatalogOwner}
              storefrontSourceEmail={storefrontSourceEmail}
              onOpenPublicSite={onOpenPublicSite}
              onSyncAllToStorefront={onSyncAllToStorefront}
              onSeedStarterStorefront={onSeedStarterStorefront}
              onOpenNewProduct={onOpenNewProduct}
              onOpenEditProduct={onOpenEditProduct}
              onRequestDeleteProduct={onRequestDeleteProduct}
              onSaveStorefrontMeta={onSaveStorefrontMeta}
              onToggleNewYearTheme={onToggleNewYearTheme}
              onTogglePublicProductVisibility={onTogglePublicProductVisibility}
              onUpdatePublicOrderStatus={onUpdatePublicOrderStatus}
              onRequestDeletePublicOrder={onRequestDeletePublicOrder}
            />
          ) : activeView === 'categories' ? (
            <CategoriesBrandsModule
              categories={customCategories}
              products={catalogProducts}
              storefrontMeta={storefrontMeta}
              onAddCategory={onAddCategory}
              onRenameCategory={onRenameCategory}
              onDeleteCategory={async (categoryId) => {
                const found = customCategories.find((c) => c.id === categoryId);
                if (found) onDeleteCategory(found);
              }}
              onUpdateCategorySubCategories={onUpdateCategorySubCategories}
              onSaveStorefrontCategoriesOrder={onSaveStorefrontCategoriesOrder}
              onSaveManagedBrands={onSaveManagedBrands}
            />
          ) : activeView === 'campaigns' ? (
            <CampaignsModule
              promoCodes={promoCodes}
              storefrontMeta={storefrontMeta}
              categories={allCategoryNames}
              onSavePromoCode={onSavePromoCode}
              onTogglePromoCodeActive={onTogglePromoCodeActive}
              onDeletePromoCode={onDeletePromoCode}
              onSavePromoBanner={onSavePromoBanner}
            />
          ) : activeView === 'user_notice' ? (
            <UserNoticeModule
              storefrontMeta={storefrontMeta}
              categories={allCategoryNames}
              onSaveUserNotice={onSaveUserNotice}
            />
          ) : activeView === 'customers' ? (
            <CustomersModule
              publicOrders={publicOrders}
              debts={debts}
              onNavigateOrders={() => handleNavSelect('orders')}
            />
          ) : activeView === 'home' ? (
            <>
              <AdminAnalyticsView
                products={catalogProducts}
                sales={sales}
                publicOrders={publicOrders}
                onNavigate={(view) => handleNavSelect(view)}
                onAddProduct={onOpenNewProduct}
                onEditProduct={onOpenEditProduct}
                onSyncStorefront={handleTriggerStorefrontSync}
              />

              <CategoryValueChart
                products={catalogProducts}
                loading={loading}
                selectedCategory={selectedCategory}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                  onChangeActiveView('inventory');
                }}
              />

              <SalesReportModule
                sales={sales}
                productIconMap={productIconMap}
                productCostMap={productCostMap}
                loading={loading}
                compact
                onOpenFullReport={() => handleNavSelect('sales', 'all')}
                onOpenSaleModal={() => handleNavSelect('pos')}
                onOpenReceiptSettings={onOpenReceiptSettings}
                onReprintSale={onReprintSale}
                onRequestReturnSale={(sale) => onOpenReturnModal(sale)}
                onRequestDeleteSale={onRequestDeleteSale}
              />
            </>
          ) : showInventoryList ? (
            <>
              {/* Inventory Top Action Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenNewProduct}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] rounded-lg shadow-xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Yeni məhsul</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenQuickScanner('camera', 'lookup')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#1976F3] dark:text-blue-400" />
                    <span>Kamera ilə barkod</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenQuickScanner('gallery', 'lookup')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-[#1976F3] dark:text-blue-400" />
                    <span>Qalereyadan oxu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkPanelOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      bulkPanelOpen || selectedProductIds.length > 0
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-[#1976F3] text-[#1976F3] dark:text-blue-300'
                        : 'bg-white dark:bg-[#131C31] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Percent className="w-4 h-4" />
                    <span>
                      Kütləvi əməliyyat
                      {selectedProductIds.length > 0 ? ` (${selectedProductIds.length})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const list =
                        selectedProductIds.length > 0
                          ? catalogProducts.filter((p) => selectedProductIds.includes(p.id))
                          : filteredProducts;
                      exportCatalogCsv(list);
                    }}
                    disabled={filteredProducts.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportXlsx}
                    disabled={filteredProducts.length === 0 || exportingXlsx}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>{exportingXlsx ? 'Hazırlanır...' : 'Excel (.xlsx)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTriggerStorefrontSync()}
                    disabled={storefrontSyncBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg shadow-xs cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${storefrontSyncBusy ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {storefrontSyncBusy ? 'Sinxronlaşır...' : 'Sayta sinxronlaşdır'}
                    </span>
                  </button>
                </div>

                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Kateqoriya filtri"
                  className="px-3 py-2 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                >
                  <option value="all">Bütün kateqoriyalar</option>
                  {allCategoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({categoryCounts.get(cat) || 0})
                    </option>
                  ))}
                </select>
              </div>

              {bulkPanelOpen ? (
                <section className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Kütləvi Əməliyyatlar (Qiymət, Stok və Sayt Görünürlüyü)
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {selectedProductIds.length > 0
                          ? `Seçilmiş ${selectedProductIds.length} məhsula tətbiq olunacaq.`
                          : `Cədvəldə görünən bütün ${filteredProducts.length} məhsula tətbiq olunacaq.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkPanelOpen(false);
                        setSelectedProductIds([]);
                      }}
                      className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Bağla"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {/* Price % */}
                    <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900/80 border border-blue-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Qiymət:
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={95}
                        step="0.5"
                        value={bulkPercentInput}
                        onChange={(e) => setBulkPercentInput(e.target.value)}
                        className="w-16 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-xs font-mono font-bold text-center"
                      />
                      <span className="text-xs font-bold text-slate-500">%</span>
                      <button
                        type="button"
                        disabled={bulkBusy || filteredProducts.length === 0}
                        onClick={() => handleApplyBulkPriceAdjustment(1)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] disabled:opacity-40 rounded cursor-pointer"
                      >
                        + Artır
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy || filteredProducts.length === 0}
                        onClick={() => handleApplyBulkPriceAdjustment(-1)}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded cursor-pointer"
                      >
                        - Endir
                      </button>
                    </div>

                    {/* Stock +X */}
                    <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900/80 border border-blue-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Anbar stoku:
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step="1"
                        value={bulkStockInput}
                        onChange={(e) => setBulkStockInput(e.target.value)}
                        className="w-16 px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-xs font-mono font-bold text-center"
                      />
                      <button
                        type="button"
                        disabled={bulkBusy || filteredProducts.length === 0}
                        onClick={handleApplyBulkStockAdjustment}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded cursor-pointer"
                      >
                        + Stoku artır
                      </button>
                    </div>

                    {/* Storefront Visibility */}
                    <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900/80 border border-blue-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Vitrin:
                      </span>
                      <button
                        type="button"
                        disabled={bulkBusy || filteredProducts.length === 0}
                        onClick={() => handleApplyBulkVisibility(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 disabled:opacity-40 rounded border border-emerald-200 dark:border-emerald-800 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Aktiv et</span>
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy || filteredProducts.length === 0}
                        onClick={() => handleApplyBulkVisibility(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 disabled:opacity-40 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Gizlət</span>
                      </button>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* Search & Filter Panel */}
              <section
                aria-label="Məhsul axtarış paneli"
                className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={
                        searchField === 'barcode'
                          ? 'Barkod nömrəsi ilə axtar (məs: 4760012345678)...'
                          : searchField === 'name'
                          ? 'Məhsulun adı ilə axtar (məs: A4 kağız, qələm)...'
                          : 'Məhsulun adı və ya barkodu ilə axtar...'
                      }
                      aria-label="Məhsul adı və ya barkod üzrə axtarış"
                      className="w-full pl-10 pr-24 py-2.5 bg-slate-50 dark:bg-slate-900 focus:bg-white dark:focus:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          title="Axtarışı təmizlə"
                          aria-label="Axtarışı təmizlə"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onOpenQuickScanner('camera', 'lookup')}
                        title="Kamera ilə barkod axtar"
                        aria-label="Kamera ilə barkod axtar"
                        className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#1976F3] dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Search Field Scope Selector */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg shrink-0 self-start lg:self-auto">
                    {(
                      [
                        { id: 'all', label: 'Ad və Barkod' },
                        { id: 'name', label: 'Yalnız Ad' },
                        { id: 'barcode', label: 'Yalnız Barkod' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setSearchField(mode.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          searchField === mode.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
                      {(
                        [
                          { id: 'all', label: 'Hamısı' },
                          { id: 'in_stock', label: 'Stokda' },
                          { id: 'low_stock', label: 'Az qalıb' },
                          { id: 'out_of_stock', label: 'Bitib' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStockFilter(tab.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            stockFilter === tab.id
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortOption)}
                      aria-label="Sıralama"
                      className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                    >
                      <option value="updated_desc">Son yenilənənlər</option>
                      <option value="name_asc">Ada görə (A–Z)</option>
                      <option value="qty_asc">Stok (azdan çoxa)</option>
                      <option value="price_desc">Qiymət (yüksəkdən aşağı)</option>
                    </select>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                    Nəticə: {filteredProducts.length} / {catalogProducts.length} məhsul
                  </div>
                </div>
              </section>

              {/* Product List: Loading / Empty / Populated */}
              {loading ? (
                <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="p-4 flex items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                        <div className="h-3 w-32 bg-slate-100 dark:bg-slate-800/70 rounded animate-pulse" />
                      </div>
                      <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                      <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800/70 rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
                  <Barcode className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {catalogProducts.length === 0
                        ? 'Hələ heç bir məhsul əlavə edilməyib'
                        : 'Axtarışa uyğun məhsul tapılmadı'}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      {catalogProducts.length === 0
                        ? 'Mağazanızdakı ofis ləvazımatlarının barkodunu skan edərək ilk məhsulu əlavə edin.'
                        : 'Axtarış sözünü dəyişin və ya filtrləri sıfırlayın.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {catalogProducts.length === 0 ? (
                      <button
                        type="button"
                        onClick={onOpenNewProduct}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>İlk məhsulu əlavə et</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setStockFilter('all');
                          setSelectedCategory('all');
                          onChangeActiveView('inventory');
                        }}
                        className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                      >
                        Filtrləri sıfırla
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop High-Density Animated Table */}
                  <div className="hidden md:block bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F3F6FA] dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <th className="py-3 pl-4 pr-2 w-9">
                              <input
                                type="checkbox"
                                checked={allFilteredSelected}
                                onChange={toggleSelectAllFiltered}
                                aria-label="Hamısını seç"
                                className="w-4 h-4 rounded border-slate-300 text-[#1976F3] cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-3">Məhsul</th>
                            <th className="py-3 px-3">SKU / Barkod</th>
                            <th className="py-3 px-3">Kateqoriya</th>
                            <th className="py-3 px-3">Stok</th>
                            <th className="py-3 px-3 text-right">Pərakəndə / Topdan</th>
                            <th className="py-3 px-3">Vitrin (/sayt)</th>
                            <th className="py-3 px-4 text-right">Əməliyyat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                          <AnimatePresence initial>
                            {filteredProducts.map((product, index) => {
                              const status = getStockStatus(product);
                              const isVisible =
                                publicVisibilityMap.get(product.id) ?? true;
                              const isSelected = selectedProductIds.includes(product.id);
                              const staggerDelay = shouldReduceMotion
                                ? 0
                                : Math.min(index * 0.02, 0.25);
                              return (
                                <motion.tr
                                  key={product.id}
                                  initial={
                                    shouldReduceMotion ? false : { opacity: 0, y: 8 }
                                  }
                                  animate={{
                                    opacity: 1,
                                    y: 0,
                                    transition: {
                                      duration: shouldReduceMotion ? 0 : 0.2,
                                      delay: staggerDelay,
                                      ease: [0.22, 1, 0.36, 1],
                                    },
                                  }}
                                  exit={
                                    shouldReduceMotion
                                      ? { opacity: 0, transition: { duration: 0 } }
                                      : {
                                          opacity: 0,
                                          x: -16,
                                          transition: { duration: 0.16, ease: 'easeIn' },
                                        }
                                  }
                                  className={`hover:bg-blue-50/45 dark:hover:bg-slate-800/60 transition-colors ${
                                    isSelected ? 'bg-blue-50/60 dark:bg-blue-950/30' : ''
                                  }`}
                                >
                                  <td className="py-3 pl-4 pr-2">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleProductSelection(product.id)}
                                      aria-label={`${product.name} seç`}
                                      className="w-4 h-4 rounded border-slate-300 text-[#1976F3] cursor-pointer"
                                    />
                                  </td>

                                  <td className="py-3 px-3 max-w-[270px]">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <ProductThumb
                                        name={product.name}
                                        category={product.category}
                                        icon={product.icon}
                                        imageUrl={product.imageUrl}
                                        imageDataUrl={product.imageDataUrl}
                                        sizeClassName="w-11 h-11"
                                        imgClassName="w-9 h-9"
                                      />
                                      <div className="min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => onOpenEditProduct(product)}
                                          className="text-left font-semibold text-slate-900 dark:text-slate-100 hover:text-[#1976F3] dark:hover:text-blue-400 truncate block w-full cursor-pointer"
                                        >
                                          {product.name}
                                        </button>
                                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                          {[product.brand, product.shelfLocation]
                                            .filter(Boolean)
                                            .join(' · ') || '—'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-3 px-3">
                                    <div className="font-mono tabular-nums text-xs font-medium text-slate-800 dark:text-slate-200">
                                      {product.barcode}
                                    </div>
                                    <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                      {product.barcodeFormat}
                                    </div>
                                  </td>

                                  <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                                    <div className="font-medium truncate max-w-[150px]">
                                      {product.category}
                                    </div>
                                    {product.subCategory ? (
                                      <div className="text-[11px] text-slate-400 truncate max-w-[150px]">
                                        {product.subCategory}
                                      </div>
                                    ) : null}
                                  </td>

                                  <td className="py-3 px-3">
                                    {inlineEdit?.productId === product.id &&
                                    inlineEdit.field === 'quantity' ? (
                                      <div className="inline-flex items-center gap-1">
                                        <input
                                          type="number"
                                          min={0}
                                          step="1"
                                          autoFocus
                                          value={inlineEdit.value}
                                          onChange={(e) =>
                                            setInlineEdit({
                                              ...inlineEdit,
                                              value: e.target.value,
                                            })
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleCommitInlineEdit(product);
                                            } else if (e.key === 'Escape') {
                                              setInlineEdit(null);
                                            }
                                          }}
                                          className="w-16 px-2 py-1 bg-white dark:bg-slate-900 border border-[#1976F3] rounded text-xs font-mono font-bold text-slate-900 dark:text-white text-center focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          disabled={inlineSaving}
                                          onClick={() => void handleCommitInlineEdit(product)}
                                          className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                          aria-label="Yadda saxla"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setInlineEdit(null)}
                                          className="p-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                          aria-label="Ləğv et"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-1.5">
                                        <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900">
                                          <button
                                            type="button"
                                            onClick={() => onQuickAdjustQuantity(product, -1)}
                                            disabled={product.quantity <= 0}
                                            className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                                            aria-label="Stoku 1 azalt"
                                          >
                                            <Minus className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            title="Klikləyib stoku birbaşa yazın"
                                            onClick={() =>
                                              setInlineEdit({
                                                productId: product.id,
                                                field: 'quantity',
                                                value: String(product.quantity),
                                              })
                                            }
                                            className="px-2.5 py-1 font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-[#1976F3] dark:hover:text-blue-400 min-w-[2.5rem] text-center cursor-pointer"
                                          >
                                            {product.quantity}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => onQuickAdjustQuantity(product, 1)}
                                            className="px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                            aria-label="Stoku 1 artır"
                                          >
                                            <Plus className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                        <span
                                          className={`text-[11px] font-medium ${
                                            status.tone === 'out'
                                              ? 'text-red-600 dark:text-red-400'
                                              : status.tone === 'low'
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-slate-500 dark:text-slate-400'
                                          }`}
                                        >
                                          {product.unit}
                                        </span>
                                      </div>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                    {inlineEdit?.productId === product.id &&
                                    inlineEdit.field === 'salePrice' ? (
                                      <div className="inline-flex items-center justify-end gap-1">
                                        <input
                                          type="number"
                                          min={0.01}
                                          step="0.01"
                                          autoFocus
                                          value={inlineEdit.value}
                                          onChange={(e) =>
                                            setInlineEdit({
                                              ...inlineEdit,
                                              value: e.target.value,
                                            })
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleCommitInlineEdit(product);
                                            } else if (e.key === 'Escape') {
                                              setInlineEdit(null);
                                            }
                                          }}
                                          className="w-20 px-2 py-1 bg-white dark:bg-slate-900 border border-[#1976F3] rounded text-xs font-mono font-bold text-slate-900 dark:text-white text-right focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          disabled={inlineSaving}
                                          onClick={() => void handleCommitInlineEdit(product)}
                                          className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                          aria-label="Qiyməti yadda saxla"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setInlineEdit(null)}
                                          className="p-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                          aria-label="Ləğv et"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          title="Klikləyib qiyməti sürətli dəyişin"
                                          onClick={() =>
                                            setInlineEdit({
                                              productId: product.id,
                                              field: 'salePrice',
                                              value: product.salePrice.toFixed(2),
                                            })
                                          }
                                          className="font-semibold text-slate-900 dark:text-slate-100 hover:text-[#1976F3] dark:hover:text-blue-400 underline decoration-dotted decoration-slate-300 dark:decoration-slate-600 underline-offset-4 cursor-pointer"
                                        >
                                          {formatPrice(product.salePrice)}
                                        </button>
                                        {typeof product.wholesalePrice === 'number' &&
                                        product.wholesalePrice > 0 ? (
                                          <div className="text-[11px] text-[#1976F3] dark:text-blue-400">
                                            Topdan: {product.wholesalePrice.toFixed(2)} ₼
                                          </div>
                                        ) : null}
                                      </>
                                    )}
                                  </td>

                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onTogglePublicProductVisibility(product, !isVisible)
                                      }
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                        isVisible
                                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                      }`}
                                    >
                                      {isVisible ? (
                                        <>
                                          <Eye className="w-3.5 h-3.5" />
                                          <span>Aktiv</span>
                                        </>
                                      ) : (
                                        <>
                                          <EyeOff className="w-3.5 h-3.5" />
                                          <span>Gizli</span>
                                        </>
                                      )}
                                    </button>
                                  </td>

                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onCloneProduct(product)}
                                        title="Bu məhsulu kopyala / klonla"
                                        className="p-2 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-lg cursor-pointer"
                                        aria-label={`${product.name} klonla`}
                                      >
                                        <Copy className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onOpenEditProduct(product)}
                                        title="Qiymət, şəkil və məlumatı redaktə et"
                                        className="p-2 text-slate-500 dark:text-slate-400 hover:text-[#1976F3] dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg cursor-pointer"
                                        aria-label={`${product.name} redaktə et`}
                                      >
                                        <Pencil className="w-4 h-4" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onRequestDeleteProduct(product)}
                                        className="p-2 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                                        aria-label={`${product.name} sil`}
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </td>
                                </motion.tr>
                              );
                            })}
                          </AnimatePresence>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Animated Product Cards */}
                  <div className="md:hidden space-y-3">
                    <AnimatePresence mode="popLayout" initial>
                      {filteredProducts.map((product, index) => {
                        const status = getStockStatus(product);
                        const isVisible =
                          publicVisibilityMap.get(product.id) ?? true;
                        const staggerDelay = shouldReduceMotion
                          ? 0
                          : Math.min(index * 0.03, 0.3);
                        return (
                          <motion.div
                            key={product.id}
                            layout={!shouldReduceMotion}
                            initial={
                              shouldReduceMotion
                                ? false
                                : { opacity: 0, y: 10, scale: 0.98 }
                            }
                            animate={{
                              opacity: 1,
                              y: 0,
                              scale: 1,
                              transition: {
                                duration: shouldReduceMotion ? 0 : 0.22,
                                delay: staggerDelay,
                                ease: [0.22, 1, 0.36, 1],
                              },
                            }}
                            exit={
                              shouldReduceMotion
                                ? { opacity: 0, transition: { duration: 0 } }
                                : {
                                    opacity: 0,
                                    scale: 0.96,
                                    y: -8,
                                    transition: { duration: 0.16, ease: 'easeIn' },
                                  }
                            }
                            className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <ProductThumb
                                  name={product.name}
                                  category={product.category}
                                  icon={product.icon}
                                  imageUrl={product.imageUrl}
                                  imageDataUrl={product.imageDataUrl}
                                  sizeClassName="w-11 h-11"
                                  imgClassName="w-9 h-9"
                                />
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenEditProduct(product)}
                                    className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-[#1976F3] dark:hover:text-blue-400 cursor-pointer"
                                  >
                                    {product.name}
                                  </button>
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    {product.category}
                                    {product.brand ? ` · ${product.brand}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                                  {formatPrice(product.salePrice)}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onTogglePublicProductVisibility(product, !isVisible)
                                  }
                                  className={`text-[11px] font-sans font-semibold mt-0.5 cursor-pointer ${
                                    isVisible
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {isVisible ? 'Vitrin: Aktiv' : 'Vitrin: Gizli'}
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                {product.barcode}
                              </span>
                              {status.tone === 'ok' ? (
                                <span className="inline-flex items-center gap-1 font-medium text-[#05A660] dark:text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{status.label}</span>
                                </span>
                              ) : status.tone === 'low' ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  <span>{status.label}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400">
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  <span>{status.label}</span>
                                </span>
                              )}
                            </div>

                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                              <div className="inline-flex items-center gap-1.5">
                                <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <button
                                    type="button"
                                    onClick={() => onQuickAdjustQuantity(product, -1)}
                                    disabled={product.quantity <= 0}
                                    className="px-3 py-2 text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                                    aria-label="Stoku 1 azalt"
                                  >
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <span className="px-3 py-2 font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {product.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onQuickAdjustQuantity(product, 1)}
                                    className="px-3 py-2 text-slate-700 dark:text-slate-300 cursor-pointer"
                                    aria-label="Stoku 1 artır"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                </div>
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {product.unit}
                                </span>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onCloneProduct(product)}
                                  title="Məhsulu klonla"
                                  className="p-2 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 cursor-pointer"
                                  aria-label="Klonla"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onOpenEditProduct(product)}
                                  className="px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  Redaktə
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRequestDeleteProduct(product)}
                                  className="p-2 text-red-700 dark:text-red-400 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                                  aria-label="Sil"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Fixed Mobile / Tablet Quick-Nav Bar */}
      <nav
        aria-label="Mobil sürətli menyu"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-2 py-1.5 grid grid-cols-5 gap-1"
      >
        <button
          type="button"
          onClick={() => handleNavSelect('home')}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            activeView === 'home'
              ? 'text-[#1976F3] dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-4 h-4 mb-0.5" />
          <span>Panel</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavSelect('inventory', 'all')}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            isWarehouseActive
              ? 'text-[#1976F3] dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Package className="w-4 h-4 mb-0.5" />
          <span>Məhsullar</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavSelect('orders')}
          className={`relative flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            activeView === 'orders'
              ? 'text-[#1976F3] dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ShoppingBag className="w-4 h-4 mb-0.5" />
          <span>Sifarişlər</span>
          {pendingOrders.length > 0 ? (
            <span className="absolute top-0.5 right-3 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold flex items-center justify-center">
              {pendingOrders.length}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => handleNavSelect('pos')}
          className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            activeView === 'pos'
              ? 'text-[#1976F3] dark:text-blue-400 bg-blue-50/80 dark:bg-blue-950/40'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Barcode className="w-4 h-4 mb-0.5" />
          <span>Kassa</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>Menyu</span>
        </button>
      </nav>
    </div>
  );
}
