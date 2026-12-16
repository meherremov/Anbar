import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthScreen, type ServerAuthSession } from './components/AuthScreen';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { normalizePromoCodeInput } from './components/CampaignsModule';
import { type DebtFormPayload } from './components/DebtsModule';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalBarcodeListener } from './components/GlobalBarcodeListener';
import { InventoryDashboard } from './components/InventoryDashboard';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinSetupModal } from './components/PinSetupModal';
import { ProductDrawer } from './components/ProductDrawer';
import { PublicStorefront } from './components/PublicStorefront';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';
import { ReceiptSettingsModal } from './components/ReceiptSettingsModal';
import { ReturnSaleModal } from './components/ReturnSaleModal';
import { SaleModal } from './components/SaleModal';
import { ScreenLockOverlay } from './components/ScreenLockOverlay';
import { type SaveStocktakePayload } from './components/StocktakeModule';
import {
  auth,
  createGoogleAuthProvider,
  db,
  formatGoogleSignInError,
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
  STOREFRONT_OWNER_EMAIL,
} from './firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_RECEIPT_SETTINGS,
  DEFAULT_SCREEN_LOCK_SETTINGS,
  DEFAULT_STOREFRONT_META,
  FIELD_LIMITS,
  getMaxItemDiscountAmount,
  getMinAllowedSalePrice,
  isSaleWithinReturnWindow,
  PROMO_CODE_PATTERN,
  RETURN_WINDOW_DAYS,
  sanitizeReceiptSettings,
  STOCKTAKE_LIMITS,
  STOREFRONT_LIMITS,
  type ActiveView,
  type AuthorizedUser,
  type BarcodeScanResult,
  type CategoryItem,
  type CheckoutCartItem,
  type DebtRecord,
  type DebtTransaction,
  type PaymentMethod,
  type Product,
  type PromoCodeRecord,
  type PublicOrder,
  type PublicOrderItem,
  type PublicOrderStatus,
  type PublicProduct,
  type ReceiptData,
  type ReceiptLineItem,
  type ReceiptSettings,
  type SaleRecord,
  type ScreenLockSettings,
  type StationeryIconId,
  type StocktakeItemRecord,
  type StocktakeRecord,
  type StorefrontCategoryConfig,
  type StorefrontMeta,
} from './types/inventory';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  getCurrentAppRoute,
  navigateAppRoute,
  restoreRedirectedRouteIfNeeded,
  subscribeAppRoute,
  type AppRoute,
} from './utils/appRoute';
import {
  generateInternalBarcode,
  type ValidatedProductPayload,
} from './utils/barcodeDecoder';
import { validateImageDataUrl, validateImageUrl } from './utils/imageCompressor';
import { isValidStationeryIconId } from './utils/stationeryAssets';
import {
  matchStorefrontCategoryMeta,
  STARTER_B2B_CATALOG_SEEDS,
} from './utils/storefrontCatalog';
import { useAppTheme } from './utils/theme';

restoreRedirectedRouteIfNeeded();

function clampNonNegativeMetric(value: unknown, decimals = 2): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Math.min(FIELD_LIMITS.NUMERIC_MAX, Math.max(0, rounded));
}

function buildPublicProductPayload(
  source: {
    id: string;
    name: string;
    barcode?: string;
    category: string;
    brand?: string;
    unit: string;
    salePrice: number;
    quantity: number;
    icon?: StationeryIconId;
    subCategory?: string;
    usageScope?: 'school' | 'office' | 'both';
    compareAtPrice?: number;
    wholesalePrice?: number;
    wholesaleMinQty?: number;
    bulkPrice?: number;
    isBestSeller?: boolean;
    isNewArrival?: boolean;
    isBundle?: boolean;
    dimensions?: string;
    color?: string;
    packSize?: string;
    originCountry?: string;
    notes?: string;
    imageUrl?: string;
    imageDataUrl?: string;
  },
  visible: boolean,
  ownerId: string,
  ownerEmail: string = STOREFRONT_OWNER_EMAIL
): Record<string, unknown> {
  const stockQty = clampNonNegativeMetric(source.quantity, 2) ?? 0;
  const salePrice = clampNonNegativeMetric(source.salePrice, 2) ?? 0;
  const category = (source.category.trim() || 'Digər').slice(0, 64);
  const matchedMeta = matchStorefrontCategoryMeta(category, source.name);
  const payload: Record<string, unknown> = {
    productId: source.id,
    name: (source.name.trim() || 'Adsız məhsul').slice(0, 160),
    category,
    unit: (source.unit.trim() || 'ədəd').slice(0, 24),
    salePrice,
    stockQuantity: stockQty,
    inStock: stockQty > 0,
    visible,
    ownerId: ownerId.trim().slice(0, 128),
    ownerEmail: ownerEmail.trim().toLowerCase().slice(0, 160),
    updatedAt: serverTimestamp(),
  };
  if (source.brand && source.brand.trim()) {
    payload.brand = source.brand.trim().slice(0, 80);
  }
  if (source.icon && isValidStationeryIconId(source.icon)) {
    payload.icon = source.icon;
  }
  if (source.barcode && source.barcode.trim()) {
    payload.sku = source.barcode.trim().slice(0, 64);
  }
  if (source.subCategory && source.subCategory.trim()) {
    payload.subCategory = source.subCategory.trim().slice(0, 64);
  }
  if (
    source.usageScope === 'school' ||
    source.usageScope === 'office' ||
    source.usageScope === 'both'
  ) {
    payload.usageScope = source.usageScope;
  }
  const compareAtPrice = clampNonNegativeMetric(source.compareAtPrice, 2);
  if (compareAtPrice !== undefined) {
    payload.compareAtPrice = compareAtPrice;
  }
  const wholesalePrice = clampNonNegativeMetric(source.wholesalePrice, 2);
  if (wholesalePrice !== undefined) {
    payload.wholesalePrice = wholesalePrice;
  }
  const wholesaleMinQty = clampNonNegativeMetric(source.wholesaleMinQty, 0);
  if (wholesaleMinQty !== undefined) {
    payload.wholesaleMinQty = wholesaleMinQty;
  }
  const bulkPrice = clampNonNegativeMetric(source.bulkPrice, 2);
  if (bulkPrice !== undefined) {
    payload.bulkPrice = bulkPrice;
  }
  if (typeof source.isBestSeller === 'boolean' && source.isBestSeller) {
    payload.isBestSeller = true;
  }
  if (typeof source.isNewArrival === 'boolean' && source.isNewArrival) {
    payload.isNewArrival = true;
  }
  if (typeof source.isBundle === 'boolean' && source.isBundle) {
    payload.isBundle = true;
  }
  if (source.dimensions && source.dimensions.trim()) {
    payload.dimensions = source.dimensions.trim().slice(0, 64);
  }
  if (source.color && source.color.trim()) {
    payload.color = source.color.trim().slice(0, 40);
  }
  if (source.packSize && source.packSize.trim()) {
    payload.packSize = source.packSize.trim().slice(0, 40);
  }
  if (source.originCountry && source.originCountry.trim()) {
    payload.originCountry = source.originCountry.trim().slice(0, 64);
  }
  if (source.notes && source.notes.trim()) {
    payload.description = source.notes.trim().slice(0, 500);
  }
  const cleanImageUrl = source.imageUrl ? validateImageUrl(source.imageUrl) : undefined;
  if (cleanImageUrl) {
    payload.imageUrl = cleanImageUrl;
  }
  const cleanImageDataUrl = source.imageDataUrl
    ? validateImageDataUrl(source.imageDataUrl)
    : undefined;
  if (cleanImageDataUrl) {
    payload.imageDataUrl = cleanImageDataUrl;
  }
  if (matchedMeta) {
    payload.imageKey = matchedMeta.id;
  }
  return payload;
}

function mapFirestoreProductDoc(id: string, data: Record<string, unknown>): Product {
  return {
    id,
    name: String(data.name || ''),
    barcode: String(data.barcode || ''),
    barcodeFormat: String(data.barcodeFormat || 'MANUAL'),
    category: String(data.category || 'Digər'),
    brand: typeof data.brand === 'string' ? data.brand : undefined,
    quantity: typeof data.quantity === 'number' ? data.quantity : 0,
    unit: String(data.unit || 'ədəd'),
    purchasePrice:
      typeof data.purchasePrice === 'number' ? data.purchasePrice : undefined,
    salePrice: typeof data.salePrice === 'number' ? data.salePrice : 0,
    minStock: typeof data.minStock === 'number' ? data.minStock : undefined,
    shelfLocation:
      typeof data.shelfLocation === 'string' ? data.shelfLocation : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    icon: isValidStationeryIconId(data.icon) ? data.icon : undefined,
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
      typeof data.compareAtPrice === 'number' ? data.compareAtPrice : undefined,
    wholesalePrice:
      typeof data.wholesalePrice === 'number' ? data.wholesalePrice : undefined,
    wholesaleMinQty:
      typeof data.wholesaleMinQty === 'number'
        ? data.wholesaleMinQty
        : undefined,
    bulkPrice: typeof data.bulkPrice === 'number' ? data.bulkPrice : undefined,
    isBestSeller: Boolean(data.isBestSeller),
    isNewArrival: Boolean(data.isNewArrival),
    isBundle: Boolean(data.isBundle),
    dimensions:
      typeof data.dimensions === 'string' && data.dimensions
        ? data.dimensions
        : undefined,
    color: typeof data.color === 'string' && data.color ? data.color : undefined,
    packSize:
      typeof data.packSize === 'string' && data.packSize ? data.packSize : undefined,
    originCountry:
      typeof data.originCountry === 'string' && data.originCountry
        ? data.originCountry
        : undefined,
    imageUrl:
      typeof data.imageUrl === 'string' && data.imageUrl
        ? data.imageUrl
        : undefined,
    imageDataUrl:
      typeof data.imageDataUrl === 'string' && data.imageDataUrl
        ? data.imageDataUrl
        : undefined,
    ownerId: String(data.ownerId || ''),
    createdAt: (data.createdAt as Product['createdAt']) || null,
    updatedAt: (data.updatedAt as Product['updatedAt']) || null,
  };
}

function mapFirestoreCategoryDoc(
  id: string,
  data: Record<string, unknown>
): CategoryItem {
  const subCategories = Array.isArray(data.subCategories)
    ? data.subCategories
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, FIELD_LIMITS.SUBCATEGORY_MAX))
    : undefined;
  return {
    id,
    name: String(data.name || ''),
    subCategories: subCategories && subCategories.length > 0 ? subCategories : undefined,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : undefined,
    ownerId: String(data.ownerId || ''),
    createdAt: (data.createdAt as CategoryItem['createdAt']) || null,
    updatedAt: (data.updatedAt as CategoryItem['updatedAt']) || null,
  };
}

const ALLOWLIST_CACHE_PREFIX = 'ofis_anbari_allowlist_';
const SCREEN_LOCK_SESSION_PREFIX = 'ofis_anbari_screen_locked_';

function makeSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function makeReceiptNumber(): string {
  const d = new Date();
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `CHK-${yy}${mm}${dd}-${rand}`;
}

async function runOfflineSafeWrite(
  writeOp: () => Promise<void>,
  opType: OperationType,
  docPath: string,
  timeoutMs = 1800
): Promise<'online' | 'offline'> {
  const promise = writeOp();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    promise.catch((err) => {
      try {
        handleFirestoreError(err, opType, docPath);
      } catch {
        // Error info already logged by handleFirestoreError
      }
    });
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    return 'offline';
  }

  let timedOut = false;
  return new Promise<'online' | 'offline'>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      timedOut = true;
      resolve('offline');
    }, timeoutMs);

    promise.then(
      () => {
        window.clearTimeout(timer);
        if (!timedOut) resolve('online');
      },
      (error) => {
        window.clearTimeout(timer);
        if (!timedOut) {
          try {
            handleFirestoreError(error, opType, docPath);
          } catch (handledErr) {
            reject(handledErr);
          }
        } else {
          try {
            handleFirestoreError(error, opType, docPath);
          } catch {
            // Structured error already logged by handleFirestoreError
          }
        }
      }
    );
  });
}

function isNetworkOrOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('failed to get document') ||
    msg.includes('could not reach') ||
    msg.includes('network')
  );
}

function MainApp() {
  const { theme, toggleTheme } = useAppTheme();
  const [appRoute, setAppRoute] = useState<AppRoute>(() => getCurrentAppRoute());
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [accessChecked, setAccessChecked] = useState<boolean>(false);
  const [isAllowlistedUser, setIsAllowlistedUser] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [serverAuthSession, setServerAuthSession] =
    useState<ServerAuthSession | null>(null);
  const [serverSessionReady, setServerSessionReady] = useState<boolean>(false);
  const [panelSwitchLocked, setPanelSwitchLocked] = useState<boolean>(false);

  const [products, setProducts] = useState<Product[]>([]);
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const [publicProducts, setPublicProducts] = useState<PublicProduct[]>([]);
  const publicProductsRef = useRef<PublicProduct[]>(publicProducts);
  publicProductsRef.current = publicProducts;
  const [publicOrders, setPublicOrders] = useState<PublicOrder[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCodeRecord[]>([]);
  const [storefrontSourceProducts, setStorefrontSourceProducts] = useState<
    Product[] | null
  >(null);
  const storefrontSourceProductsRef = useRef<Product[] | null>(
    storefrontSourceProducts
  );
  storefrontSourceProductsRef.current = storefrontSourceProducts;
  const [storefrontSourceCategories, setStorefrontSourceCategories] = useState<
    CategoryItem[]
  >([]);
  const [storefrontMeta, setStorefrontMeta] = useState<StorefrontMeta>({
    ...DEFAULT_STOREFRONT_META,
    ownerId: '',
    ownerEmail: '',
  });
  const storefrontMetaRef = useRef<StorefrontMeta>(storefrontMeta);
  storefrontMetaRef.current = storefrontMeta;
  const [storefrontLoaded, setStorefrontLoaded] = useState<{
    products: boolean;
    meta: boolean;
  }>({ products: false, meta: false });
  const autoSeededStorefrontRef = useRef<boolean>(false);
  const recordedStorefrontUidRef = useRef<string | null>(null);

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const salesRef = useRef<SaleRecord[]>(sales);
  salesRef.current = sales;
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [stocktakes, setStocktakes] = useState<StocktakeRecord[]>([]);
  const [authorizedUsers, setAuthorizedUsers] = useState<AuthorizedUser[]>([]);
  const [receiptSettings, setReceiptSettings] = useState<ReceiptSettings>(
    DEFAULT_RECEIPT_SETTINGS
  );
  const receiptSettingsRef = useRef<ReceiptSettings>(receiptSettings);
  receiptSettingsRef.current = receiptSettings;

  const [screenLock, setScreenLock] = useState<ScreenLockSettings>(
    DEFAULT_SCREEN_LOCK_SETTINGS
  );
  const screenLockRef = useRef<ScreenLockSettings>(screenLock);
  screenLockRef.current = screenLock;

  const [isScreenLocked, setIsScreenLocked] = useState<boolean>(false);
  const [lockReason, setLockReason] = useState<'idle' | 'manual'>('idle');
  const [pinSetupOpen, setPinSetupOpen] = useState<boolean>(false);
  const lastActivityRef = useRef<number>(Date.now());

  const [dataLoading, setDataLoading] = useState<boolean>(true);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const activeViewRef = useRef<ActiveView>(activeView);
  activeViewRef.current = activeView;
  const createdFromStocktakeRef = useRef<boolean>(false);

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [initialBarcode, setInitialBarcode] = useState<BarcodeScanResult | null>(null);
  const [scannedOverride, setScannedOverride] = useState<BarcodeScanResult | null>(null);

  // Scanner modal state
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [scannerTab, setScannerTab] = useState<'camera' | 'gallery'>('camera');
  const [scannerTarget, setScannerTarget] = useState<
    'lookup' | 'field' | 'pos' | 'stocktake'
  >('lookup');

  // Sale, Return & Receipt modals state
  const [saleOpen, setSaleOpen] = useState<boolean>(false);
  const [returnModalOpen, setReturnModalOpen] = useState<boolean>(false);
  const [returnTargetSale, setReturnTargetSale] = useState<SaleRecord | null>(null);
  const [receiptSettingsOpen, setReceiptSettingsOpen] = useState<boolean>(false);
  const [reprintReceipt, setReprintReceipt] = useState<ReceiptData | null>(null);
  const [externalSaleScan, setExternalSaleScan] = useState<{
    seq: number;
    scan: BarcodeScanResult;
  } | null>(null);
  const [externalReturnScan, setExternalReturnScan] = useState<{
    seq: number;
    scan: BarcodeScanResult;
  } | null>(null);
  const [externalPosScan, setExternalPosScan] = useState<{
    seq: number;
    scan: BarcodeScanResult;
  } | null>(null);
  const [externalStocktakeScan, setExternalStocktakeScan] = useState<{
    seq: number;
    scan: BarcodeScanResult;
  } | null>(null);
  const [lastCreatedStocktakeProduct, setLastCreatedStocktakeProduct] = useState<{
    seq: number;
    product: Product;
  } | null>(null);
  const [externalDashboardSearch, setExternalDashboardSearch] = useState<{
    seq: number;
    code: string;
  } | null>(null);

  // Delete confirmation modal state
  const [deleteTargetProduct, setDeleteTargetProduct] = useState<Product | null>(null);
  const [deleteTargetCategory, setDeleteTargetCategory] = useState<CategoryItem | null>(null);
  const [deleteTargetSale, setDeleteTargetSale] = useState<SaleRecord | null>(null);
  const [deleteTargetDebt, setDeleteTargetDebt] = useState<DebtRecord | null>(null);
  const [deleteTargetStocktake, setDeleteTargetStocktake] =
    useState<StocktakeRecord | null>(null);
  const [deleteTargetAuthUser, setDeleteTargetAuthUser] = useState<AuthorizedUser | null>(null);
  const [deleteTargetPublicOrder, setDeleteTargetPublicOrder] =
    useState<PublicOrder | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);

  const showNotice = useCallback((message: string) => {
    setSyncNotice(message);
    window.setTimeout(() => {
      setSyncNotice((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  useEffect(() => {
    return subscribeAppRoute(setAppRoute);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const isStorefrontCatalogOwner =
    Boolean(user) &&
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === STOREFRONT_OWNER_EMAIL.toLowerCase();

  const isAdmin =
    Boolean(user) &&
    Boolean(user?.emailVerified) &&
    (user?.email?.toLowerCase() === OWNER_EMAIL.toLowerCase() ||
      user?.email?.toLowerCase() === STOREFRONT_OWNER_EMAIL.toLowerCase());

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      showNotice('İnternet bərpa olundu — məlumatlar sinxronlaşdırılır');
    }
  }, [isOnline, showNotice]);

  // Check allowlist status for non-admin signed-in users (with offline cache support)
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.email || !user.emailVerified) {
      setIsAllowlistedUser(false);
      setAccessChecked(true);
      return;
    }
    if (isAdmin || isStorefrontCatalogOwner) {
      setIsAllowlistedUser(true);
      setAccessChecked(true);
      return;
    }

    setAccessChecked(false);
    const emailKey = user.email.toLowerCase();
    const cacheKey = `${ALLOWLIST_CACHE_PREFIX}${user.uid}`;
    const docPath = `authorized_users/${emailKey}`;
    const unsubAllowlist = onSnapshot(
      doc(db, 'authorized_users', emailKey),
      (snap) => {
        const exists = snap.exists();
        if (exists) {
          try {
            window.localStorage.setItem(cacheKey, emailKey);
          } catch {
            // Ignore storage errors
          }
          setIsAllowlistedUser(true);
          setAccessChecked(true);
          return;
        }
        if (!snap.metadata.fromCache) {
          try {
            window.localStorage.removeItem(cacheKey);
          } catch {
            // Ignore storage errors
          }
          setIsAllowlistedUser(false);
          setAccessChecked(true);
          return;
        }
        // Snapshot came from empty local cache while offline: consult local fallback
        let cachedEmail: string | null = null;
        try {
          cachedEmail = window.localStorage.getItem(cacheKey);
        } catch {
          cachedEmail = null;
        }
        setIsAllowlistedUser(cachedEmail === emailKey);
        setAccessChecked(true);
      },
      (error) => {
        if (!navigator.onLine) {
          try {
            if (window.localStorage.getItem(cacheKey) === emailKey) {
              setIsAllowlistedUser(true);
              setAccessChecked(true);
              return;
            }
          } catch {
            // Ignore storage errors
          }
        }
        setIsAllowlistedUser(false);
        setAccessChecked(true);
        handleFirestoreError(error, OperationType.GET, docPath);
      }
    );

    return () => unsubAllowlist();
  }, [authReady, user, isAdmin, isStorefrontCatalogOwner]);

  const isAuthorizedStoreUser =
    Boolean(user) && Boolean(user?.emailVerified) && (isAdmin || isAllowlistedUser);

  const hasServerAdminSession = Boolean(
    serverAuthSession &&
      serverAuthSession.role === 'admin' &&
      serverAuthSession.exp > Date.now()
  );

  const isEffectiveAdmin =
    isAdmin ||
    (hasServerAdminSession &&
      (serverAuthSession?.account === 'admin' ||
        serverAuthSession?.account === 'elman'));

  const isEffectiveStorefrontOwner =
    isStorefrontCatalogOwner ||
    (hasServerAdminSession && serverAuthSession?.account === 'elman');

  const panelLoginUnlocked =
    (isAuthorizedStoreUser || hasServerAdminSession) && !panelSwitchLocked;

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const res = await fetch('/api/auth/me', {
          credentials: 'include',
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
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
        if (!active || !data.token || !data.user) return;
        setServerAuthSession({
          token: data.token,
          role: data.user.role === 'admin' ? 'admin' : 'customer',
          account: data.user.account,
          email: data.user.email || '',
          displayName: data.user.displayName,
          username: data.user.username,
          canManageUsers: data.user.canManageUsers,
          phone: data.user.phone,
          exp: data.user.exp,
        });
      } catch {
        // Offline or no active cookie session
      } finally {
        if (active) setServerSessionReady(true);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      appRoute !== 'panel' ||
      !authReady ||
      !accessChecked ||
      !isAuthorizedStoreUser ||
      !panelLoginUnlocked ||
      !user
    ) {
      setProducts([]);
      setPublicOrders([]);
      setPromoCodes([]);
      setStorefrontSourceProducts(null);
      setStorefrontSourceCategories([]);
      if (
        appRoute !== 'panel' ||
        !hasServerAdminSession ||
        !panelLoginUnlocked
      ) {
        setPublicProducts([]);
        setStorefrontMeta({ ...DEFAULT_STOREFRONT_META, ownerId: '', ownerEmail: '' });
        setStorefrontLoaded({ products: false, meta: false });
      }
      autoSeededStorefrontRef.current = false;
      setCategories([]);
      setSales([]);
      setDebts([]);
      setStocktakes([]);
      setAuthorizedUsers([]);
      setReceiptSettings(DEFAULT_RECEIPT_SETTINGS);
      setScreenLock(DEFAULT_SCREEN_LOCK_SETTINGS);
      setIsScreenLocked(false);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);

    const productsPath = 'products';
    const productsQuery = isAdmin
      ? query(collection(db, productsPath), limit(500))
      : query(collection(db, productsPath), where('ownerId', '==', user.uid));
    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((d) =>
          mapFirestoreProductDoc(d.id, d.data() as Record<string, unknown>)
        );
        setProducts(list);
        setDataLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, productsPath);
      }
    );

    const categoriesPath = 'categories';
    const categoriesQuery = isAdmin
      ? query(collection(db, categoriesPath), limit(200))
      : query(collection(db, categoriesPath), where('ownerId', '==', user.uid));
    const unsubCategories = onSnapshot(
      categoriesQuery,
      (snapshot) => {
        const list: CategoryItem[] = snapshot.docs.map((d) =>
          mapFirestoreCategoryDoc(d.id, d.data() as Record<string, unknown>)
        );
        setCategories(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, categoriesPath);
      }
    );

    const salesPath = 'sales';
    const salesQuery = isAdmin
      ? query(collection(db, salesPath), limit(500))
      : query(collection(db, salesPath), where('ownerId', '==', user.uid));
    const unsubSales = onSnapshot(
      salesQuery,
      (snapshot) => {
        const list: SaleRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId || ''),
            productName: String(data.productName || ''),
            barcode: String(data.barcode || ''),
            category: String(data.category || 'Digər'),
            quantity: typeof data.quantity === 'number' ? data.quantity : 0,
            unit: String(data.unit || 'ədəd'),
            unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
            purchasePrice:
              typeof data.purchasePrice === 'number' ? data.purchasePrice : undefined,
            totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
            discountAmount:
              typeof data.discountAmount === 'number' ? data.discountAmount : undefined,
            ownerId: String(data.ownerId || ''),
            receiptNumber:
              typeof data.receiptNumber === 'string' ? data.receiptNumber : undefined,
            paymentMethod:
              data.paymentMethod === 'card' ||
              data.paymentMethod === 'c2c' ||
              data.paymentMethod === 'cash' ||
              data.paymentMethod === 'mobile' ||
              data.paymentMethod === 'transfer'
                ? data.paymentMethod
                : undefined,
            cashierEmail:
              typeof data.cashierEmail === 'string' ? data.cashierEmail : undefined,
            soldAt: data.soldAt || null,
            returnedQuantity:
              typeof data.returnedQuantity === 'number' ? data.returnedQuantity : undefined,
            returnedAmount:
              typeof data.returnedAmount === 'number' ? data.returnedAmount : undefined,
            returnReason:
              typeof data.returnReason === 'string' ? data.returnReason : undefined,
            returnedAt: data.returnedAt || null,
          };
        });
        setSales(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, salesPath);
      }
    );

    const receiptSettingsPath = `store_settings/${user.uid}`;
    const unsubReceiptSettings = onSnapshot(
      doc(db, 'store_settings', user.uid),
      (snap) => {
        if (!snap.exists()) {
          setReceiptSettings(DEFAULT_RECEIPT_SETTINGS);
          setScreenLock(DEFAULT_SCREEN_LOCK_SETTINGS);
          return;
        }
        const data = snap.data();
        setReceiptSettings(sanitizeReceiptSettings(data));

        const lockPinHash =
          typeof data.lockPinHash === 'string' && data.lockPinHash
            ? data.lockPinHash
            : undefined;
        const lockPinSalt =
          typeof data.lockPinSalt === 'string' && data.lockPinSalt
            ? data.lockPinSalt
            : undefined;
        const lockPinLength =
          typeof data.lockPinLength === 'number' &&
          data.lockPinLength >= 4 &&
          data.lockPinLength <= 6
            ? data.lockPinLength
            : undefined;
        const lockTimeoutSeconds =
          typeof data.lockTimeoutSeconds === 'number' && data.lockTimeoutSeconds >= 0
            ? data.lockTimeoutSeconds
            : DEFAULT_SCREEN_LOCK_SETTINGS.lockTimeoutSeconds;
        const lockEnabled =
          typeof data.lockEnabled === 'boolean' ? data.lockEnabled : false;

        setScreenLock({
          lockEnabled,
          lockTimeoutSeconds,
          lockPinHash,
          lockPinSalt,
          lockPinLength,
        });

        // Restore session lock state across page refresh only if lock is enabled and PIN is configured
        if (lockEnabled && lockPinHash && lockPinSalt) {
          try {
            const savedReason = window.sessionStorage.getItem(
              `${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`
            );
            if (savedReason === 'idle' || savedReason === 'manual') {
              setLockReason(savedReason);
              setIsScreenLocked(true);
            }
          } catch {
            // Ignore storage errors
          }
        } else {
          setIsScreenLocked(false);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, receiptSettingsPath);
      }
    );

    let unsubAuthUsers: (() => void) | undefined;
    if (isAdmin) {
      const authUsersPath = 'authorized_users';
      unsubAuthUsers = onSnapshot(
        collection(db, authUsersPath),
        (snapshot) => {
          const list: AuthorizedUser[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              email: String(data.email || d.id),
              label: typeof data.label === 'string' ? data.label : undefined,
              addedBy: String(data.addedBy || ''),
              createdAt: data.createdAt || null,
            };
          });
          setAuthorizedUsers(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, authUsersPath);
        }
      );
    }

    const debtsPath = 'debts';
    const debtsQuery = query(
      collection(db, debtsPath),
      where('ownerId', '==', user.uid)
    );
    const unsubDebts = onSnapshot(
      debtsQuery,
      (snapshot) => {
        const list: DebtRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            direction: data.direction === 'payable' ? 'payable' : 'receivable',
            counterpartyName: String(data.counterpartyName || ''),
            phone:
              typeof data.phone === 'string' && data.phone ? data.phone : undefined,
            referenceNo:
              typeof data.referenceNo === 'string' && data.referenceNo
                ? data.referenceNo
                : undefined,
            totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : 0,
            paidAmount: typeof data.paidAmount === 'number' ? data.paidAmount : 0,
            dueDate:
              typeof data.dueDate === 'string' && data.dueDate
                ? data.dueDate
                : undefined,
            notes:
              typeof data.notes === 'string' && data.notes ? data.notes : undefined,
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        setDebts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, debtsPath);
      }
    );

    const stocktakesPath = 'stocktakes';
    const stocktakesQuery = isAdmin
      ? query(collection(db, stocktakesPath), limit(200))
      : query(collection(db, stocktakesPath), where('ownerId', '==', user.uid));
    const unsubStocktakes = onSnapshot(
      stocktakesQuery,
      (snapshot) => {
        const list: StocktakeRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || 'Sayım'),
            scope: data.scope === 'full' ? 'full' : 'counted_only',
            appliedToInventory: Boolean(data.appliedToInventory),
            countedProductCount:
              typeof data.countedProductCount === 'number'
                ? data.countedProductCount
                : 0,
            matchedCount:
              typeof data.matchedCount === 'number' ? data.matchedCount : 0,
            shortageCount:
              typeof data.shortageCount === 'number' ? data.shortageCount : 0,
            surplusCount:
              typeof data.surplusCount === 'number' ? data.surplusCount : 0,
            shortageUnits:
              typeof data.shortageUnits === 'number' ? data.shortageUnits : 0,
            surplusUnits:
              typeof data.surplusUnits === 'number' ? data.surplusUnits : 0,
            shortageValue:
              typeof data.shortageValue === 'number' ? data.shortageValue : 0,
            surplusValue:
              typeof data.surplusValue === 'number' ? data.surplusValue : 0,
            notes:
              typeof data.notes === 'string' && data.notes ? data.notes : undefined,
            createdByEmail:
              typeof data.createdByEmail === 'string' && data.createdByEmail
                ? data.createdByEmail
                : undefined,
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        list.sort((a, b) => {
          const aMs = a.createdAt?.toMillis?.() ?? 0;
          const bMs = b.createdAt?.toMillis?.() ?? 0;
          if (aMs !== bMs) return bMs - aMs;
          return b.id.localeCompare(a.id);
        });
        setStocktakes(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, stocktakesPath);
      }
    );

    const publicProductsPath = 'public_products';
    const publicProductsQuery = isAdmin
      ? query(collection(db, publicProductsPath), limit(500))
      : query(collection(db, publicProductsPath), where('ownerId', '==', user.uid));
    const unsubPublicProducts = onSnapshot(
      publicProductsQuery,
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
            brand: typeof data.brand === 'string' ? data.brand : undefined,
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
            visible: typeof data.visible === 'boolean' ? data.visible : true,
            ownerId: String(data.ownerId || ''),
            ownerEmail:
              typeof data.ownerEmail === 'string' && data.ownerEmail
                ? data.ownerEmail.toLowerCase()
                : undefined,
            updatedAt: data.updatedAt || null,
          };
        });
        setPublicProducts(list);
        setStorefrontLoaded((prev) => ({ ...prev, products: true }));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, publicProductsPath);
      }
    );

    const storefrontMetaPath = 'storefront_meta/main';
    const unsubStorefrontMeta = onSnapshot(
      doc(db, 'storefront_meta', 'main'),
      (snap) => {
        if (!snap.exists()) {
          setStorefrontMeta({
            ...DEFAULT_STOREFRONT_META,
            ownerId: '',
            ownerEmail: '',
          });
        } else {
          const data = snap.data();
          const brands = Array.isArray(data.brands)
            ? data.brands
                .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
                .map((b) => b.trim().slice(0, FIELD_LIMITS.BRAND_MAX))
            : [];
          const storefrontCategories: StorefrontCategoryConfig[] = Array.isArray(
            data.storefrontCategories
          )
            ? data.storefrontCategories
                .filter(
                  (c): c is { name: string; subCategories?: unknown } =>
                    Boolean(c) && typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string'
                )
                .map((c) => ({
                  name: c.name.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX),
                  subCategories: Array.isArray(c.subCategories)
                    ? c.subCategories
                        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                        .map((s) => s.trim().slice(0, FIELD_LIMITS.SUBCATEGORY_MAX))
                    : [],
                }))
                .filter((c) => c.name.length > 0)
            : [];
          setStorefrontMeta({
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
              typeof data.courierFee === 'number' && Number.isFinite(data.courierFee)
                ? data.courierFee
                : DEFAULT_STOREFRONT_META.courierFee,
            freeCourierThreshold:
              typeof data.freeCourierThreshold === 'number' &&
              Number.isFinite(data.freeCourierThreshold)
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
            ownerId: String(data.ownerId || ''),
            ownerEmail:
              typeof data.ownerEmail === 'string' ? data.ownerEmail.toLowerCase() : '',
            updatedAt: data.updatedAt || null,
          });
        }
        setStorefrontLoaded((prev) => ({ ...prev, meta: true }));
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, storefrontMetaPath);
      }
    );

    const promoCodesPath = 'promo_codes';
    const unsubPromoCodes = onSnapshot(
      query(collection(db, promoCodesPath), limit(100)),
      (snapshot) => {
        const list: PromoCodeRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            code: String(data.code || d.id),
            label: String(data.label || ''),
            percent: typeof data.percent === 'number' ? data.percent : 0,
            minSubtotal: typeof data.minSubtotal === 'number' ? data.minSubtotal : 0,
            expiresAt:
              typeof data.expiresAt === 'string' && data.expiresAt
                ? data.expiresAt
                : undefined,
            usageLimit:
              typeof data.usageLimit === 'number' && data.usageLimit > 0
                ? data.usageLimit
                : undefined,
            usedCount: typeof data.usedCount === 'number' ? data.usedCount : 0,
            active: Boolean(data.active),
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        list.sort((a, b) => {
          const aMs = a.createdAt?.toMillis?.() ?? 0;
          const bMs = b.createdAt?.toMillis?.() ?? 0;
          if (aMs !== bMs) return bMs - aMs;
          return a.code.localeCompare(b.code);
        });
        setPromoCodes(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, promoCodesPath);
      }
    );

    const publicOrdersPath = 'public_orders';
    const publicOrdersQuery = isAdmin
      ? query(collection(db, publicOrdersPath), limit(120))
      : query(
          collection(db, publicOrdersPath),
          where('storeOwnerId', '==', user.uid),
          limit(120)
        );
    const unsubPublicOrders = onSnapshot(
      publicOrdersQuery,
      (snapshot) => {
        const list: PublicOrder[] = snapshot.docs.map((d) => {
          const data = d.data();
          const rawItems = Array.isArray(data.items)
            ? (data.items as Array<Record<string, unknown>>)
            : [];
          const items: PublicOrderItem[] = rawItems.map((it) => ({
            productId: String(it.productId || ''),
            productName: String(it.productName || ''),
            unit: String(it.unit || 'ədəd'),
            quantity: typeof it.quantity === 'number' ? it.quantity : 0,
            unitPrice: typeof it.unitPrice === 'number' ? it.unitPrice : 0,
            lineTotal: typeof it.lineTotal === 'number' ? it.lineTotal : 0,
          }));
          const status: PublicOrderStatus =
            data.status === 'confirmed' ||
            data.status === 'preparing' ||
            data.status === 'shipping' ||
            data.status === 'completed' ||
            data.status === 'cancelled'
              ? data.status
              : 'new';
          return {
            id: d.id,
            orderNumber: String(data.orderNumber || d.id),
            storeOwnerId: String(data.storeOwnerId || ''),
            customerName: String(data.customerName || ''),
            customerPhone: String(data.customerPhone || ''),
            deliveryAddress:
              typeof data.deliveryAddress === 'string' && data.deliveryAddress
                ? data.deliveryAddress
                : undefined,
            note:
              typeof data.note === 'string' && data.note ? data.note : undefined,
            items,
            itemCount: typeof data.itemCount === 'number' ? data.itemCount : 0,
            totalAmount:
              typeof data.totalAmount === 'number' ? data.totalAmount : 0,
            status,
            stockDeducted: Boolean(data.stockDeducted),
            customerType:
              data.customerType === 'corporate' ? 'corporate' : 'retail',
            companyName:
              typeof data.companyName === 'string' && data.companyName
                ? data.companyName
                : undefined,
            companyTaxId:
              typeof data.companyTaxId === 'string' && data.companyTaxId
                ? data.companyTaxId
                : undefined,
            contactPerson:
              typeof data.contactPerson === 'string' && data.contactPerson
                ? data.contactPerson
                : undefined,
            requiresEInvoice: Boolean(data.requiresEInvoice),
            deliveryMethod:
              data.deliveryMethod === 'courier' || data.deliveryMethod === 'pickup'
                ? data.deliveryMethod
                : undefined,
            paymentMethod:
              data.paymentMethod === 'cash_on_delivery' ||
              data.paymentMethod === 'online_card' ||
              data.paymentMethod === 'bank_transfer'
                ? data.paymentMethod
                : undefined,
            promoCode:
              typeof data.promoCode === 'string' && data.promoCode
                ? data.promoCode
                : undefined,
            discountAmount:
              typeof data.discountAmount === 'number'
                ? data.discountAmount
                : undefined,
            deliveryFee:
              typeof data.deliveryFee === 'number' ? data.deliveryFee : undefined,
            subtotalAmount:
              typeof data.subtotalAmount === 'number'
                ? data.subtotalAmount
                : undefined,
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        list.sort((a, b) => {
          const aMs = a.createdAt?.toMillis?.() ?? 0;
          const bMs = b.createdAt?.toMillis?.() ?? 0;
          if (aMs !== bMs) return bMs - aMs;
          return b.id.localeCompare(a.id);
        });
        setPublicOrders(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, publicOrdersPath);
      }
    );

    return () => {
      unsubProducts();
      unsubPublicProducts();
      unsubStorefrontMeta();
      unsubPromoCodes();
      unsubPublicOrders();
      unsubCategories();
      unsubSales();
      unsubDebts();
      unsubStocktakes();
      unsubReceiptSettings();
      if (unsubAuthUsers) unsubAuthUsers();
    };
  }, [
    appRoute,
    authReady,
    accessChecked,
    isAuthorizedStoreUser,
    hasServerAdminSession,
    panelLoginUnlocked,
    isAdmin,
    user,
  ]);

  // Public storefront preview fallback when logged into /panel via server password session without Google Auth
  useEffect(() => {
    if (
      appRoute !== 'panel' ||
      !panelLoginUnlocked ||
      !hasServerAdminSession ||
      (user && isAuthorizedStoreUser)
    ) {
      return;
    }

    const unsubPublicProducts = onSnapshot(
      query(
        collection(db, 'public_products'),
        where('visible', '==', true),
        limit(500)
      ),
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
            brand: typeof data.brand === 'string' ? data.brand : undefined,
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
            visible: typeof data.visible === 'boolean' ? data.visible : true,
            ownerId: String(data.ownerId || ''),
            ownerEmail:
              typeof data.ownerEmail === 'string' && data.ownerEmail
                ? data.ownerEmail.toLowerCase()
                : undefined,
            updatedAt: data.updatedAt || null,
          };
        });
        setPublicProducts(list);
        setStorefrontLoaded((prev) => ({ ...prev, products: true }));
      },
      () => {
        setStorefrontLoaded((prev) => ({ ...prev, products: true }));
      }
    );

    const unsubStorefrontMeta = onSnapshot(
      doc(db, 'storefront_meta', 'main'),
      (snap) => {
        if (!snap.exists()) {
          setStorefrontMeta({
            ...DEFAULT_STOREFRONT_META,
            ownerId: '',
            ownerEmail: '',
          });
        } else {
          const data = snap.data();
          setStorefrontMeta({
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
              typeof data.courierFee === 'number' && Number.isFinite(data.courierFee)
                ? data.courierFee
                : DEFAULT_STOREFRONT_META.courierFee,
            freeCourierThreshold:
              typeof data.freeCourierThreshold === 'number' &&
              Number.isFinite(data.freeCourierThreshold)
                ? data.freeCourierThreshold
                : DEFAULT_STOREFRONT_META.freeCourierThreshold,
            brands: Array.isArray(data.brands)
              ? data.brands.filter((b): b is string => typeof b === 'string')
              : [],
            storefrontCategories: Array.isArray(data.storefrontCategories)
              ? (data.storefrontCategories as StorefrontCategoryConfig[])
              : [],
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
            ownerId: String(data.ownerId || ''),
            ownerEmail:
              typeof data.ownerEmail === 'string' ? data.ownerEmail.toLowerCase() : '',
            updatedAt: data.updatedAt || null,
          });
        }
        setStorefrontLoaded((prev) => ({ ...prev, meta: true }));
      },
      () => {
        setStorefrontLoaded((prev) => ({ ...prev, meta: true }));
      }
    );

    return () => {
      unsubPublicProducts();
      unsubStorefrontMeta();
    };
  }, [
    appRoute,
    panelLoginUnlocked,
    hasServerAdminSession,
    user,
    isAuthorizedStoreUser,
  ]);

  // Live listener for storefront owner's products & categories when super-admin is logged in
  useEffect(() => {
    const ownerUid = storefrontMeta.ownerId;
    if (
      appRoute !== 'panel' ||
      !authReady ||
      !isAuthorizedStoreUser ||
      !panelLoginUnlocked ||
      !isAdmin ||
      isStorefrontCatalogOwner ||
      !user ||
      !ownerUid ||
      ownerUid === user.uid
    ) {
      if (!isAdmin || isStorefrontCatalogOwner) {
        setStorefrontSourceProducts(null);
        setStorefrontSourceCategories([]);
      }
      return;
    }

    const unsubSourceProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerId', '==', ownerUid), limit(500)),
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          mapFirestoreProductDoc(d.id, d.data() as Record<string, unknown>)
        );
        setStorefrontSourceProducts(list);
      },
      (error) => {
        console.error('Storefront owner products live sync skipped:', error);
      }
    );

    const unsubSourceCategories = onSnapshot(
      query(collection(db, 'categories'), where('ownerId', '==', ownerUid), limit(200)),
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          mapFirestoreCategoryDoc(d.id, d.data() as Record<string, unknown>)
        );
        setStorefrontSourceCategories(list);
      },
      (error) => {
        console.error('Storefront owner categories live sync skipped:', error);
      }
    );

    return () => {
      unsubSourceProducts();
      unsubSourceCategories();
    };
  }, [
    appRoute,
    authReady,
    isAuthorizedStoreUser,
    panelLoginUnlocked,
    isAdmin,
    isStorefrontCatalogOwner,
    user,
    storefrontMeta.ownerId,
  ]);

  const syncProductsToPublicCatalog = useCallback(
    async (
      sourceProducts: Product[],
      existingPublic: PublicProduct[],
      ownerUid: string,
      onlyDiff = true,
      ownerEmail: string = STOREFRONT_OWNER_EMAIL
    ): Promise<number> => {
      const normalizedEmail = ownerEmail.toLowerCase();
      const existingMap = new Map(existingPublic.map((item) => [item.id, item]));
      const toWrite: Array<{ id: string; payload: Record<string, unknown> }> = [];

      const validOwnerUid = ownerUid.trim();
      if (!validOwnerUid) return 0;

      for (const prod of sourceProducts) {
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(prod.id)) continue;
        const currentPub = existingMap.get(prod.id);
        const stockQty = clampNonNegativeMetric(prod.quantity, 2) ?? 0;
        const salePrice = clampNonNegativeMetric(prod.salePrice, 2) ?? 0;
        const brandVal = prod.brand?.trim() || undefined;
        const iconVal = prod.icon;
        const visible = currentPub ? currentPub.visible : true;

        const needsUpdate =
          !onlyDiff ||
          !currentPub ||
          currentPub.ownerId !== validOwnerUid ||
          currentPub.ownerEmail?.toLowerCase() !== normalizedEmail ||
          currentPub.name !== (prod.name.trim() || 'Adsız məhsul').slice(0, 160) ||
          currentPub.category !== (prod.category.trim() || 'Digər').slice(0, 64) ||
          (currentPub.brand || undefined) !== brandVal ||
          currentPub.unit !== (prod.unit.trim() || 'ədəd').slice(0, 24) ||
          Math.abs(currentPub.salePrice - salePrice) > 0.001 ||
          Math.abs(currentPub.stockQuantity - stockQty) > 0.001 ||
          currentPub.inStock !== (stockQty > 0) ||
          currentPub.icon !== iconVal ||
          (currentPub.sku || undefined) !== (prod.barcode?.trim() || undefined) ||
          (currentPub.subCategory || undefined) !== (prod.subCategory?.trim() || undefined) ||
          currentPub.wholesalePrice !== prod.wholesalePrice ||
          currentPub.wholesaleMinQty !== prod.wholesaleMinQty ||
          currentPub.bulkPrice !== prod.bulkPrice ||
          currentPub.compareAtPrice !== prod.compareAtPrice ||
          currentPub.usageScope !== prod.usageScope ||
          (currentPub.dimensions || undefined) !== (prod.dimensions?.trim() || undefined) ||
          (currentPub.color || undefined) !== (prod.color?.trim() || undefined) ||
          (currentPub.packSize || undefined) !== (prod.packSize?.trim() || undefined) ||
          (currentPub.originCountry || undefined) !== (prod.originCountry?.trim() || undefined) ||
          (currentPub.description || undefined) !== (prod.notes?.trim() || undefined) ||
          (currentPub.imageUrl || undefined) !== (prod.imageUrl?.trim() || undefined) ||
          (currentPub.imageDataUrl || undefined) !== (prod.imageDataUrl || undefined) ||
          Boolean(currentPub.isBestSeller) !== Boolean(prod.isBestSeller) ||
          Boolean(currentPub.isNewArrival) !== Boolean(prod.isNewArrival) ||
          Boolean(currentPub.isBundle) !== Boolean(prod.isBundle);

        if (needsUpdate) {
          toWrite.push({
            id: prod.id,
            payload: buildPublicProductPayload(
              prod,
              visible,
              validOwnerUid,
              normalizedEmail
            ),
          });
        }
      }

      // Keep batch size small (<= 8) so Firestore security rule evaluations never exceed per-request get/exists limits
      const CHUNK_SIZE = 8;
      for (let i = 0; i < toWrite.length; i += CHUNK_SIZE) {
        const slice = toWrite.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          batch.set(doc(db, 'public_products', item.id), item.payload);
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.WRITE,
          'public_products:sync',
          10000
        );
      }

      return toWrite.length;
    },
    []
  );

  const buildStorefrontMetaPayload = useCallback(
    (
      overrides: Partial<Omit<StorefrontMeta, 'updatedAt'>>,
      fallbackOwnerId: string,
      fallbackOwnerEmail: string = STOREFRONT_OWNER_EMAIL
    ): Record<string, unknown> => {
      const cur = storefrontMetaRef.current;
      const rs = receiptSettingsRef.current;
      const effectiveOwnerId = (overrides.ownerId ?? cur.ownerId ?? fallbackOwnerId).trim();
      const effectiveOwnerEmail = (
        overrides.ownerEmail ??
        cur.ownerEmail ??
        fallbackOwnerEmail
      )
        .trim()
        .toLowerCase();

      const storeName = (
        overrides.storeName ??
        (cur.ownerId ? cur.storeName : rs.storeName || DEFAULT_STOREFRONT_META.storeName)
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.STORE_NAME_MAX);

      const subtitle = (
        overrides.subtitle ??
        (cur.ownerId ? cur.subtitle : rs.subtitle || DEFAULT_STOREFRONT_META.subtitle)
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.SUBTITLE_MAX);

      const address = (overrides.address ?? cur.address ?? rs.address ?? '')
        .trim()
        .slice(0, STOREFRONT_LIMITS.ADDRESS_MAX);
      const phone = (overrides.phone ?? cur.phone ?? rs.phone ?? '')
        .trim()
        .slice(0, STOREFRONT_LIMITS.PHONE_MAX);
      const whatsapp = (overrides.whatsapp ?? cur.whatsapp ?? '')
        .trim()
        .slice(0, STOREFRONT_LIMITS.WHATSAPP_MAX);
      const workingHours = (
        overrides.workingHours ??
        cur.workingHours ??
        DEFAULT_STOREFRONT_META.workingHours
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.WORKING_HOURS_MAX);
      const heroHeadline = (
        overrides.heroHeadline ??
        cur.heroHeadline ??
        DEFAULT_STOREFRONT_META.heroHeadline
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.HERO_HEADLINE_MAX);
      const heroSubtext = (
        overrides.heroSubtext ??
        cur.heroSubtext ??
        DEFAULT_STOREFRONT_META.heroSubtext
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.HERO_SUBTEXT_MAX);

      const courierFee = clampNonNegativeMetric(
        overrides.courierFee ?? cur.courierFee ?? DEFAULT_STOREFRONT_META.courierFee,
        2
      );
      const freeCourierThreshold = clampNonNegativeMetric(
        overrides.freeCourierThreshold ??
          cur.freeCourierThreshold ??
          DEFAULT_STOREFRONT_META.freeCourierThreshold,
        2
      );
      const brands = Array.from(
        new Set(
          (overrides.brands ?? cur.brands ?? [])
            .map((b) => b.trim().slice(0, FIELD_LIMITS.BRAND_MAX))
            .filter(Boolean)
        )
      ).slice(0, 80);

      const storefrontCategories = (
        overrides.storefrontCategories ??
        cur.storefrontCategories ??
        []
      )
        .map((c) => ({
          name: c.name.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX),
          subCategories: Array.from(
            new Set(
              (c.subCategories || [])
                .map((s) => s.trim().slice(0, FIELD_LIMITS.SUBCATEGORY_MAX))
                .filter(Boolean)
            )
          ).slice(0, 30),
        }))
        .filter((c) => c.name.length > 0)
        .slice(0, 40);

      const promoBannerEnabled = Boolean(
        overrides.promoBannerEnabled ?? cur.promoBannerEnabled
      );
      const promoBannerBadge = (
        overrides.promoBannerBadge ??
        cur.promoBannerBadge ??
        DEFAULT_STOREFRONT_META.promoBannerBadge ??
        'AKSİYA'
      )
        .trim()
        .slice(0, 40);
      const promoBannerText = (
        overrides.promoBannerText ??
        cur.promoBannerText ??
        ''
      )
        .trim()
        .slice(0, 200);
      const promoBannerLink = (
        overrides.promoBannerLink ??
        cur.promoBannerLink ??
        ''
      )
        .trim()
        .slice(0, 120);
      const newYearThemeEnabled =
        typeof overrides.newYearThemeEnabled === 'boolean'
          ? overrides.newYearThemeEnabled
          : typeof cur.newYearThemeEnabled === 'boolean'
          ? cur.newYearThemeEnabled
          : true;
      const userNoticeEnabled =
        typeof overrides.userNoticeEnabled === 'boolean'
          ? overrides.userNoticeEnabled
          : typeof cur.userNoticeEnabled === 'boolean'
          ? cur.userNoticeEnabled
          : true;
      const userNoticeBadge = (
        overrides.userNoticeBadge ??
        cur.userNoticeBadge ??
        DEFAULT_STOREFRONT_META.userNoticeBadge ??
        'YENİ İL KAMPANİYASI'
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_BADGE_MAX);
      const userNoticeTitle = (
        overrides.userNoticeTitle ??
        cur.userNoticeTitle ??
        DEFAULT_STOREFRONT_META.userNoticeTitle ??
        ''
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_TITLE_MAX);
      const userNoticeMessage = (
        overrides.userNoticeMessage ??
        cur.userNoticeMessage ??
        DEFAULT_STOREFRONT_META.userNoticeMessage ??
        ''
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_MESSAGE_MAX);
      const userNoticeHighlight = (
        overrides.userNoticeHighlight ??
        cur.userNoticeHighlight ??
        DEFAULT_STOREFRONT_META.userNoticeHighlight ??
        ''
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_HIGHLIGHT_MAX);
      const userNoticeCtaLabel = (
        overrides.userNoticeCtaLabel ??
        cur.userNoticeCtaLabel ??
        DEFAULT_STOREFRONT_META.userNoticeCtaLabel ??
        ''
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_CTA_LABEL_MAX);
      const userNoticeCtaTarget = (
        overrides.userNoticeCtaTarget ??
        cur.userNoticeCtaTarget ??
        DEFAULT_STOREFRONT_META.userNoticeCtaTarget ??
        ''
      )
        .trim()
        .slice(0, STOREFRONT_LIMITS.USER_NOTICE_CTA_TARGET_MAX);
      const rawNoticeRevision =
        overrides.userNoticeRevision ??
        cur.userNoticeRevision ??
        DEFAULT_STOREFRONT_META.userNoticeRevision ??
        1;
      const userNoticeRevision = Math.min(
        1000000,
        Math.max(1, Math.round(Number(rawNoticeRevision) || 1))
      );

      const payload: Record<string, unknown> = {
        storeName: storeName || DEFAULT_STOREFRONT_META.storeName,
        subtitle,
        workingHours,
        heroHeadline,
        heroSubtext,
        showOutOfStock: Boolean(overrides.showOutOfStock ?? cur.showOutOfStock),
        courierFee: courierFee ?? 5,
        freeCourierThreshold: freeCourierThreshold ?? 100,
        brands,
        storefrontCategories,
        promoBannerEnabled,
        promoBannerBadge,
        promoBannerText,
        promoBannerLink,
        newYearThemeEnabled,
        userNoticeEnabled,
        userNoticeBadge,
        userNoticeTitle,
        userNoticeMessage,
        userNoticeHighlight,
        userNoticeCtaLabel,
        userNoticeCtaTarget,
        userNoticeRevision,
        ownerId: effectiveOwnerId,
        ownerEmail: effectiveOwnerEmail,
        updatedAt: serverTimestamp(),
      };
      if (address) payload.address = address;
      if (phone) payload.phone = phone;
      if (whatsapp) payload.whatsapp = whatsapp;
      return payload;
    },
    []
  );

  const upsertStorefrontMetaOwnership = useCallback(
    async (ownerUid: string, ownerEmail: string) => {
      const currentMeta = storefrontMetaRef.current;
      const payload = buildStorefrontMetaPayload(
        {
          ownerId: ownerUid,
          ownerEmail: ownerEmail.toLowerCase(),
        },
        ownerUid,
        ownerEmail
      );

      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        currentMeta.ownerId ? OperationType.UPDATE : OperationType.CREATE,
        'storefront_meta/main',
        10000
      );
    },
    [buildStorefrontMetaPayload]
  );

  const resolveTargetStorefrontCatalog = useCallback(async (): Promise<{
    uid: string;
    products: Product[];
  } | null> => {
    if (!user) return null;
    const targetEmail = STOREFRONT_OWNER_EMAIL.toLowerCase();
    let targetUid = '';

    try {
      const authSnap = await getDoc(doc(db, 'authorized_users', targetEmail));
      if (authSnap.exists()) {
        const uidVal = authSnap.data()?.uid;
        if (typeof uidVal === 'string' && uidVal.trim()) {
          targetUid = uidVal.trim();
        }
      }
    } catch {
      // Ignore allowlist UID lookup error and try fallbacks
    }

    if (
      !targetUid &&
      storefrontMetaRef.current.ownerEmail?.toLowerCase() === targetEmail &&
      storefrontMetaRef.current.ownerId
    ) {
      targetUid = storefrontMetaRef.current.ownerId;
    }

    if (!targetUid) {
      try {
        const salesSnap = await getDocs(
          query(
            collection(db, 'sales'),
            where('cashierEmail', '==', targetEmail),
            limit(1)
          )
        );
        if (!salesSnap.empty) {
          const ownerVal = salesSnap.docs[0].data()?.ownerId;
          if (typeof ownerVal === 'string' && ownerVal.trim()) {
            targetUid = ownerVal.trim();
          }
        }
      } catch {
        // Continue to next lookup
      }
    }

    if (!targetUid) {
      try {
        const stocktakeSnap = await getDocs(
          query(
            collection(db, 'stocktakes'),
            where('createdByEmail', '==', targetEmail),
            limit(1)
          )
        );
        if (!stocktakeSnap.empty) {
          const ownerVal = stocktakeSnap.docs[0].data()?.ownerId;
          if (typeof ownerVal === 'string' && ownerVal.trim()) {
            targetUid = ownerVal.trim();
          }
        }
      } catch {
        // Continue to next lookup
      }
    }

    if (targetUid) {
      const prodSnap = await getDocs(
        query(collection(db, 'products'), where('ownerId', '==', targetUid), limit(500))
      );
      const list = prodSnap.docs.map((d) =>
        mapFirestoreProductDoc(d.id, d.data() as Record<string, unknown>)
      );
      return { uid: targetUid, products: list };
    }

    const otherSnap = await getDocs(
      query(collection(db, 'products'), where('ownerId', '!=', user.uid), limit(500))
    );
    if (otherSnap.empty) {
      return null;
    }
    const byOwner = new Map<string, Product[]>();
    for (const d of otherSnap.docs) {
      const mapped = mapFirestoreProductDoc(d.id, d.data() as Record<string, unknown>);
      if (!mapped.ownerId) continue;
      const arr = byOwner.get(mapped.ownerId) || [];
      arr.push(mapped);
      byOwner.set(mapped.ownerId, arr);
    }
    let bestUid = '';
    let bestProducts: Product[] = [];
    for (const [uidKey, arr] of byOwner.entries()) {
      if (arr.length > bestProducts.length) {
        bestUid = uidKey;
        bestProducts = arr;
      }
    }
    if (!bestUid) return null;
    return { uid: bestUid, products: bestProducts };
  }, [user]);

  const syncTargetAdminCatalogAsSuperAdmin = useCallback(
    async (onlyDiff: boolean): Promise<{ found: boolean; updatedCount: number }> => {
      if (!user || !isAdmin || isStorefrontCatalogOwner) {
        return { found: false, updatedCount: 0 };
      }
      const resolved = await resolveTargetStorefrontCatalog();
      if (!resolved) {
        setStorefrontSourceProducts([]);
        return { found: false, updatedCount: 0 };
      }

      setStorefrontSourceProducts(resolved.products);

      if (
        storefrontMetaRef.current.ownerId !== resolved.uid ||
        storefrontMetaRef.current.ownerEmail?.toLowerCase() !==
          STOREFRONT_OWNER_EMAIL.toLowerCase()
      ) {
        await upsertStorefrontMetaOwnership(resolved.uid, STOREFRONT_OWNER_EMAIL);
      }

      const stalePublic = publicProductsRef.current.filter(
        (pub) =>
          (pub.ownerId !== resolved.uid ||
            !resolved.products.some((src) => src.id === pub.id)) &&
          !productsRef.current.some((src) => src.id === pub.id)
      );
      const CHUNK_SIZE = 50;
      for (let i = 0; i < stalePublic.length; i += CHUNK_SIZE) {
        const slice = stalePublic.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          batch.delete(doc(db, 'public_products', item.id));
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.DELETE,
          'public_products:cleanup',
          10000
        );
      }

      const updatedCount = await syncProductsToPublicCatalog(
        resolved.products,
        publicProductsRef.current.filter((p) => p.ownerId === resolved.uid),
        resolved.uid,
        onlyDiff,
        STOREFRONT_OWNER_EMAIL
      );
      return { found: true, updatedCount: updatedCount + stalePublic.length };
    },
    [
      user,
      isAdmin,
      isStorefrontCatalogOwner,
      resolveTargetStorefrontCatalog,
      upsertStorefrontMetaOwnership,
      syncProductsToPublicCatalog,
    ]
  );

  // Record storefront owner's UID on authorized_users doc when they sign in
  useEffect(() => {
    if (
      appRoute !== 'panel' ||
      !panelLoginUnlocked ||
      !isStorefrontCatalogOwner ||
      !user ||
      recordedStorefrontUidRef.current === user.uid
    ) {
      return;
    }
    recordedStorefrontUidRef.current = user.uid;
    const emailKey = STOREFRONT_OWNER_EMAIL.toLowerCase();
    const recordUid = async () => {
      try {
        const ref = doc(db, 'authorized_users', emailKey);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            email: emailKey,
            label: 'Sayt Admini',
            uid: user.uid,
            addedBy: user.uid,
            createdAt: serverTimestamp(),
          });
        } else if (snap.data()?.uid !== user.uid) {
          await updateDoc(ref, { uid: user.uid });
        }
      } catch (err) {
        console.error('Could not record storefront owner UID:', err);
      }
    };
    void recordUid();
  }, [appRoute, panelLoginUnlocked, isStorefrontCatalogOwner, user]);

  // Auto-seed storefront_meta/main and sync target storefront admin catalog once per session
  useEffect(() => {
    if (
      appRoute !== 'panel' ||
      !panelLoginUnlocked ||
      !isAuthorizedStoreUser ||
      !user ||
      dataLoading ||
      !storefrontLoaded.products ||
      !storefrontLoaded.meta ||
      autoSeededStorefrontRef.current
    ) {
      return;
    }

    autoSeededStorefrontRef.current = true;

    const runInitialSync = async () => {
      try {
        if (isStorefrontCatalogOwner) {
          if (
            !storefrontMetaRef.current.ownerId ||
            storefrontMetaRef.current.ownerId !== user.uid ||
            storefrontMetaRef.current.ownerEmail?.toLowerCase() !==
              STOREFRONT_OWNER_EMAIL.toLowerCase()
          ) {
            await upsertStorefrontMetaOwnership(user.uid, STOREFRONT_OWNER_EMAIL);
          }

          if (productsRef.current.length > 0) {
            await syncProductsToPublicCatalog(
              productsRef.current,
              publicProductsRef.current,
              user.uid,
              true,
              STOREFRONT_OWNER_EMAIL
            );
          }
        } else if (isAdmin) {
          const result = await syncTargetAdminCatalogAsSuperAdmin(true);
          if (result.found && result.updatedCount > 0) {
            showNotice(
              `${STOREFRONT_OWNER_EMAIL} bazası saytla sinxronlaşdırıldı (${result.updatedCount} yeniləmə)`
            );
          }
        }
      } catch (err) {
        console.error('Initial storefront auto-sync skipped:', err);
      }
    };

    void runInitialSync();
  }, [
    appRoute,
    panelLoginUnlocked,
    isAuthorizedStoreUser,
    isAdmin,
    isStorefrontCatalogOwner,
    user,
    dataLoading,
    storefrontLoaded.products,
    storefrontLoaded.meta,
    upsertStorefrontMetaOwnership,
    syncProductsToPublicCatalog,
    syncTargetAdminCatalogAsSuperAdmin,
    showNotice,
  ]);

  const googleSignInInFlightRef = useRef<boolean>(false);

  const handleSignIn = useCallback(
    async (
      loginHintEmail?: string,
      options?: { autoAfterPasscode?: boolean }
    ): Promise<boolean> => {
      if (googleSignInInFlightRef.current) {
        return false;
      }
      googleSignInInFlightRef.current = true;
      setAuthError(null);
      setAuthBusy(true);
      try {
        const provider = createGoogleAuthProvider(loginHintEmail);
        await signInWithPopup(auth, provider);
        setPanelSwitchLocked(false);
        setActiveView('home');
        return true;
      } catch (err) {
        const details = formatGoogleSignInError(err);
        if (!details.isCancelled) {
          console.error('Google Sign-In failed:', details.code || 'unknown', err);
        }
        if (
          options?.autoAfterPasscode &&
          (details.isPopupBlocked || details.code === 'auth/cancelled-popup-request')
        ) {
          return false;
        }
        setAuthError(details.message);
        return false;
      } finally {
        googleSignInInFlightRef.current = false;
        setAuthBusy(false);
      }
    },
    []
  );

  const inFlightServerSessionRef = useRef<Promise<ServerAuthSession | null> | null>(
    null
  );

  const ensureServerSession = useCallback(async (): Promise<ServerAuthSession | null> => {
    if (serverAuthSession && serverAuthSession.exp > Date.now() + 60_000) {
      return serverAuthSession;
    }
    if (!user || (!isAdmin && !isStorefrontCatalogOwner)) {
      return serverAuthSession;
    }
    if (inFlightServerSessionRef.current) {
      return inFlightServerSessionRef.current;
    }
    const promise = (async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/auth/firebase-session', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          token?: string;
          user?: {
            role: 'admin' | 'customer';
            account: 'elman' | 'admin' | 'panel_user' | 'customer';
            email: string;
            displayName: string;
            username?: string;
            canManageUsers?: boolean;
            exp: number;
          };
        };
        if (!data.token || !data.user) return null;
        const nextSession: ServerAuthSession = {
          token: data.token,
          role: data.user.role,
          account: data.user.account,
          email: data.user.email,
          displayName: data.user.displayName,
          username: data.user.username,
          canManageUsers: data.user.canManageUsers,
          exp: data.user.exp,
        };
        setServerAuthSession(nextSession);
        return nextSession;
      } catch {
        return null;
      } finally {
        inFlightServerSessionRef.current = null;
      }
    })();
    inFlightServerSessionRef.current = promise;
    return promise;
  }, [serverAuthSession, user, isAdmin, isStorefrontCatalogOwner]);

  useEffect(() => {
    if (
      appRoute === 'panel' &&
      panelLoginUnlocked &&
      user &&
      (isAdmin || isStorefrontCatalogOwner) &&
      !serverAuthSession
    ) {
      void ensureServerSession();
    }
  }, [
    appRoute,
    panelLoginUnlocked,
    user,
    isAdmin,
    isStorefrontCatalogOwner,
    serverAuthSession,
    ensureServerSession,
  ]);

  const handleServerAuthenticated = useCallback((session: ServerAuthSession) => {
    setServerAuthSession(session);
    if (session.role === 'admin') {
      setPanelSwitchLocked(false);
      setActiveView('home');
    }
  }, []);

  const handleStorefrontAuthSuccess = useCallback(
    async (session: ServerAuthSession) => {
      setServerAuthSession(session);
      if (session.role === 'admin') {
        setPanelSwitchLocked(false);
        setActiveView('home');
        navigateAppRoute('panel');
      }
    },
    []
  );

  const handleCustomerGoogleSignIn = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (googleSignInInFlightRef.current) {
      return { ok: false };
    }
    googleSignInInFlightRef.current = true;
    try {
      const provider = createGoogleAuthProvider();
      await signInWithPopup(auth, provider);
      setPanelSwitchLocked(false);
      return { ok: true };
    } catch (err) {
      const details = formatGoogleSignInError(err);
      if (!details.isCancelled) {
        console.error('Customer Google Sign-In failed:', details.code || 'unknown', err);
      }
      return {
        ok: false,
        error: details.message,
      };
    } finally {
      googleSignInInFlightRef.current = false;
    }
  }, []);

  const handleSwitchPanelUser = useCallback(() => {
    setPanelSwitchLocked(true);
    setActiveView('home');
    setIsScreenLocked(false);
    const tokenToRevoke = serverAuthSession?.token;
    setServerAuthSession(null);
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: tokenToRevoke ? { Authorization: `Bearer ${tokenToRevoke}` } : undefined,
    }).catch(() => {});
  }, [serverAuthSession?.token]);

  const handleSignOut = async () => {
    setAuthError(null);
    setPanelSwitchLocked(false);
    setActiveView('home');
    const tokenToRevoke = serverAuthSession?.token;
    setServerAuthSession(null);
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: tokenToRevoke ? { Authorization: `Bearer ${tokenToRevoke}` } : undefined,
    }).catch(() => {});
    if (user) {
      try {
        window.localStorage.removeItem(`${ALLOWLIST_CACHE_PREFIX}${user.uid}`);
        window.sessionStorage.removeItem(`${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`);
      } catch {
        // Ignore storage errors
      }
    }
    setIsScreenLocked(false);
    await signOut(auth);
  };

  const requireGoogleCloudForWrite = useCallback((): boolean => {
    if (user) return true;
    showNotice('Dəyişiklik etmək üçün yuxarıdakı «Google ilə Qoş» düyməsi ilə Google hesabını qoşun');
    return false;
  }, [user, showNotice]);

  const handleCreateProduct = useCallback(
    async (payload: ValidatedProductPayload) => {
      if (!requireGoogleCloudForWrite() || !user) return;
      const productId = makeSafeDocId('prod');
      const docPath = `products/${productId}`;
      const storefrontTargetOwner = storefrontMetaRef.current.ownerId;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : isAdmin && storefrontTargetOwner
        ? storefrontTargetOwner
        : user.uid;
      const shouldSyncToPublic =
        isStorefrontCatalogOwner ||
        (isAdmin && (!storefrontTargetOwner || targetOwnerId === storefrontTargetOwner));

      const docData: Record<string, unknown> = {
        name: payload.name,
        barcode: payload.barcode,
        barcodeFormat: payload.barcodeFormat,
        category: payload.category,
        quantity: payload.quantity,
        unit: payload.unit,
        salePrice: payload.salePrice,
        icon: payload.icon,
        ownerId: targetOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payload.brand) docData.brand = payload.brand;
      if (typeof payload.purchasePrice === 'number') {
        docData.purchasePrice = payload.purchasePrice;
      }
      if (typeof payload.minStock === 'number') {
        docData.minStock = payload.minStock;
      }
      if (payload.shelfLocation) docData.shelfLocation = payload.shelfLocation;
      if (payload.notes) docData.notes = payload.notes;
      if (payload.subCategory) docData.subCategory = payload.subCategory;
      if (payload.usageScope) docData.usageScope = payload.usageScope;
      if (typeof payload.compareAtPrice === 'number') {
        docData.compareAtPrice = payload.compareAtPrice;
      }
      if (typeof payload.wholesalePrice === 'number') {
        docData.wholesalePrice = payload.wholesalePrice;
      }
      if (typeof payload.wholesaleMinQty === 'number') {
        docData.wholesaleMinQty = payload.wholesaleMinQty;
      }
      if (typeof payload.bulkPrice === 'number') {
        docData.bulkPrice = payload.bulkPrice;
      }
      if (payload.isBestSeller) docData.isBestSeller = true;
      if (payload.isNewArrival) docData.isNewArrival = true;
      if (payload.isBundle) docData.isBundle = true;
      if (payload.dimensions) docData.dimensions = payload.dimensions;
      if (payload.color) docData.color = payload.color;
      if (payload.packSize) docData.packSize = payload.packSize;
      if (payload.originCountry) docData.originCountry = payload.originCountry;
      if (payload.imageUrl) docData.imageUrl = payload.imageUrl;
      if (payload.imageDataUrl) docData.imageDataUrl = payload.imageDataUrl;

      const batch = writeBatch(db);
      batch.set(doc(db, 'products', productId), docData);
      if (shouldSyncToPublic) {
        batch.set(
          doc(db, 'public_products', productId),
          buildPublicProductPayload(
            {
              id: productId,
              name: payload.name,
              barcode: payload.barcode,
              category: payload.category,
              brand: payload.brand,
              unit: payload.unit,
              salePrice: payload.salePrice,
              quantity: payload.quantity,
              icon: payload.icon,
              subCategory: payload.subCategory,
              usageScope: payload.usageScope,
              compareAtPrice: payload.compareAtPrice,
              wholesalePrice: payload.wholesalePrice,
              wholesaleMinQty: payload.wholesaleMinQty,
              bulkPrice: payload.bulkPrice,
              isBestSeller: payload.isBestSeller,
              isNewArrival: payload.isNewArrival,
              isBundle: payload.isBundle,
              dimensions: payload.dimensions,
              color: payload.color,
              packSize: payload.packSize,
              originCountry: payload.originCountry,
              notes: payload.notes,
              imageUrl: payload.imageUrl,
              imageDataUrl: payload.imageDataUrl,
            },
            true,
            targetOwnerId,
            STOREFRONT_OWNER_EMAIL
          )
        );
      }

      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.CREATE,
        docPath
      );
      if (createdFromStocktakeRef.current || activeViewRef.current === 'stocktake') {
        createdFromStocktakeRef.current = false;
        const createdProduct: Product = {
          id: productId,
          name: payload.name,
          barcode: payload.barcode,
          barcodeFormat: payload.barcodeFormat,
          category: payload.category,
          brand: payload.brand,
          quantity: payload.quantity,
          unit: payload.unit,
          purchasePrice: payload.purchasePrice,
          salePrice: payload.salePrice,
          minStock: payload.minStock,
          shelfLocation: payload.shelfLocation,
          notes: payload.notes,
          icon: payload.icon,
          subCategory: payload.subCategory,
          usageScope: payload.usageScope,
          compareAtPrice: payload.compareAtPrice,
          wholesalePrice: payload.wholesalePrice,
          wholesaleMinQty: payload.wholesaleMinQty,
          bulkPrice: payload.bulkPrice,
          isBestSeller: payload.isBestSeller,
          isNewArrival: payload.isNewArrival,
          isBundle: payload.isBundle,
          dimensions: payload.dimensions,
          color: payload.color,
          packSize: payload.packSize,
          originCountry: payload.originCountry,
          imageUrl: payload.imageUrl,
          imageDataUrl: payload.imageDataUrl,
          ownerId: targetOwnerId,
          createdAt: null,
          updatedAt: null,
        };
        setLastCreatedStocktakeProduct((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          product: createdProduct,
        }));
      }
      showNotice(
        mode === 'offline'
          ? 'Məhsul oflayn əlavə edildi (internet gələndə sinxronlaşacaq)'
          : 'Məhsul əlavə edildi və saytla sinxronlaşdırıldı'
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleUpdateProduct = useCallback(
    async (productId: string, payload: ValidatedProductPayload) => {
      if (!requireGoogleCloudForWrite() || !user) return;
      const docPath = `products/${productId}`;
      const existingProduct =
        productsRef.current.find((p) => p.id === productId) ||
        storefrontSourceProductsRef.current?.find((p) => p.id === productId);
      const existingPublic = publicProductsRef.current.find(
        (p) => p.id === productId
      );
      const targetOwnerId =
        existingProduct?.ownerId ||
        existingPublic?.ownerId ||
        storefrontMetaRef.current.ownerId ||
        user.uid;
      const canSyncPublic =
        isStorefrontCatalogOwner ||
        (isAdmin &&
          (Boolean(existingPublic) ||
            targetOwnerId === storefrontMetaRef.current.ownerId ||
            targetOwnerId === user.uid));

      const updateData: Record<string, FieldValue | string | number | boolean> = {
        name: payload.name,
        barcode: payload.barcode,
        barcodeFormat: payload.barcodeFormat,
        category: payload.category,
        quantity: payload.quantity,
        unit: payload.unit,
        salePrice: payload.salePrice,
        icon: payload.icon,
        brand: payload.brand ? payload.brand : deleteField(),
        purchasePrice:
          typeof payload.purchasePrice === 'number' ? payload.purchasePrice : deleteField(),
        minStock: typeof payload.minStock === 'number' ? payload.minStock : deleteField(),
        shelfLocation: payload.shelfLocation ? payload.shelfLocation : deleteField(),
        notes: payload.notes ? payload.notes : deleteField(),
        subCategory: payload.subCategory ? payload.subCategory : deleteField(),
        usageScope: payload.usageScope ? payload.usageScope : deleteField(),
        compareAtPrice:
          typeof payload.compareAtPrice === 'number'
            ? payload.compareAtPrice
            : deleteField(),
        wholesalePrice:
          typeof payload.wholesalePrice === 'number'
            ? payload.wholesalePrice
            : deleteField(),
        wholesaleMinQty:
          typeof payload.wholesaleMinQty === 'number'
            ? payload.wholesaleMinQty
            : deleteField(),
        bulkPrice:
          typeof payload.bulkPrice === 'number' ? payload.bulkPrice : deleteField(),
        isBestSeller: payload.isBestSeller ? true : deleteField(),
        isNewArrival: payload.isNewArrival ? true : deleteField(),
        isBundle: payload.isBundle ? true : deleteField(),
        dimensions: payload.dimensions ? payload.dimensions : deleteField(),
        color: payload.color ? payload.color : deleteField(),
        packSize: payload.packSize ? payload.packSize : deleteField(),
        originCountry: payload.originCountry ? payload.originCountry : deleteField(),
        imageUrl: payload.imageUrl ? payload.imageUrl : deleteField(),
        imageDataUrl: payload.imageDataUrl ? payload.imageDataUrl : deleteField(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      if (existingProduct || isStorefrontCatalogOwner) {
        batch.update(doc(db, 'products', productId), updateData);
      }
      if (canSyncPublic) {
        batch.set(
          doc(db, 'public_products', productId),
          buildPublicProductPayload(
            {
              id: productId,
              name: payload.name,
              barcode: payload.barcode,
              category: payload.category,
              brand: payload.brand,
              unit: payload.unit,
              salePrice: payload.salePrice,
              quantity: payload.quantity,
              icon: payload.icon,
              subCategory: payload.subCategory,
              usageScope: payload.usageScope,
              compareAtPrice: payload.compareAtPrice,
              wholesalePrice: payload.wholesalePrice,
              wholesaleMinQty: payload.wholesaleMinQty,
              bulkPrice: payload.bulkPrice,
              isBestSeller: payload.isBestSeller,
              isNewArrival: payload.isNewArrival,
              isBundle: payload.isBundle,
              dimensions: payload.dimensions,
              color: payload.color,
              packSize: payload.packSize,
              originCountry: payload.originCountry,
              notes: payload.notes,
              imageUrl: payload.imageUrl,
              imageDataUrl: payload.imageDataUrl,
            },
            existingPublic ? existingPublic.visible : true,
            targetOwnerId,
            STOREFRONT_OWNER_EMAIL
          )
        );
      }

      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.UPDATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? 'Dəyişikliklər oflayn yadda saxlanıldı'
          : 'Məhsul məlumatları, qiymət və şəkil yadda saxlanıldı'
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleQuickAdjustQuantity = useCallback(
    async (product: Product, delta: number) => {
      if (!requireGoogleCloudForWrite() || !user) return;
      const nextQty = Math.max(0, Math.round((product.quantity + delta) * 100) / 100);
      const docPath = `products/${product.id}`;
      const existingPublic = publicProductsRef.current.find(
        (p) => p.id === product.id
      );
      const targetOwnerId =
        product.ownerId ||
        existingPublic?.ownerId ||
        storefrontMetaRef.current.ownerId ||
        user?.uid ||
        '';
      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
      if (user && (isStorefrontCatalogOwner || isAdmin) && targetOwnerId) {
        batch.set(
          doc(db, 'public_products', product.id),
          buildPublicProductPayload(
            { ...product, quantity: nextQty },
            existingPublic ? existingPublic.visible : true,
            targetOwnerId,
            STOREFRONT_OWNER_EMAIL
          )
        );
      }
      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.UPDATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? `${product.name}: stok oflayn yeniləndi (${nextQty} ${product.unit})`
          : `${product.name}: stok yeniləndi (${nextQty} ${product.unit})`
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleBulkAdjustProductPrices = useCallback(
    async (productIds: string[], percentChange: number) => {
      if (!user || productIds.length === 0) return;
      if (!Number.isFinite(percentChange) || Math.abs(percentChange) < 0.1) {
        return;
      }
      const multiplier = 1 + percentChange / 100;
      const sourcePool = [
        ...productsRef.current,
        ...(storefrontSourceProductsRef.current ?? []),
      ];
      const byId = new Map<string, Product>();
      for (const p of sourcePool) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }

      const targets = productIds
        .map((id) => byId.get(id))
        .filter((p): p is Product => Boolean(p));
      if (targets.length === 0) return;

      const CHUNK_SIZE = 8;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const slice = targets.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const prod of slice) {
          const rawNextSale = Math.max(0.01, Math.round(prod.salePrice * multiplier * 100) / 100);
          const nextSale =
            typeof prod.purchasePrice === 'number' && rawNextSale < prod.purchasePrice
              ? Math.round(prod.purchasePrice * 100) / 100
              : rawNextSale;
          const updateData: Record<string, FieldValue | number> = {
            salePrice: nextSale,
            updatedAt: serverTimestamp(),
          };
          let nextWholesale = prod.wholesalePrice;
          if (typeof prod.wholesalePrice === 'number' && prod.wholesalePrice > 0) {
            nextWholesale = Math.max(
              0.01,
              Math.round(prod.wholesalePrice * multiplier * 100) / 100
            );
            updateData.wholesalePrice = nextWholesale;
          }
          let nextBulk = prod.bulkPrice;
          if (typeof prod.bulkPrice === 'number' && prod.bulkPrice > 0) {
            nextBulk = Math.max(
              0.01,
              Math.round(prod.bulkPrice * multiplier * 100) / 100
            );
            updateData.bulkPrice = nextBulk;
          }
          let nextCompare = prod.compareAtPrice;
          if (typeof prod.compareAtPrice === 'number' && prod.compareAtPrice > 0) {
            nextCompare = Math.max(
              nextSale,
              Math.round(prod.compareAtPrice * multiplier * 100) / 100
            );
            updateData.compareAtPrice = nextCompare;
          }

          batch.update(doc(db, 'products', prod.id), updateData);

          const existingPublic = publicProductsRef.current.find(
            (pub) => pub.id === prod.id
          );
          const targetOwnerId =
            prod.ownerId ||
            existingPublic?.ownerId ||
            storefrontMetaRef.current.ownerId ||
            user.uid;
          if ((isStorefrontCatalogOwner || isAdmin) && targetOwnerId) {
            batch.set(
              doc(db, 'public_products', prod.id),
              buildPublicProductPayload(
                {
                  ...prod,
                  salePrice: nextSale,
                  wholesalePrice: nextWholesale,
                  bulkPrice: nextBulk,
                  compareAtPrice: nextCompare,
                },
                existingPublic ? existingPublic.visible : true,
                targetOwnerId,
                STOREFRONT_OWNER_EMAIL
              )
            );
          }
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.UPDATE,
          'products:bulk_price',
          10000
        );
      }

      const sign = percentChange > 0 ? `+${percentChange}%` : `${percentChange}%`;
      showNotice(`${targets.length} məhsulun qiyməti (${sign}) yeniləndi`);
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleInlineUpdateProduct = useCallback(
    async (
      product: Product,
      updates: { salePrice?: number; quantity?: number }
    ) => {
      if (!user) return;
      const nextSalePrice =
        typeof updates.salePrice === 'number'
          ? Math.min(FIELD_LIMITS.NUMERIC_MAX, Math.max(0.01, Math.round(updates.salePrice * 100) / 100))
          : product.salePrice;
      const nextQuantity =
        typeof updates.quantity === 'number'
          ? Math.min(FIELD_LIMITS.NUMERIC_MAX, Math.max(0, Math.round(updates.quantity * 100) / 100))
          : product.quantity;

      if (
        typeof product.purchasePrice === 'number' &&
        nextSalePrice < product.purchasePrice
      ) {
        showNotice(
          `Satış qiyməti alış qiymətindən (${product.purchasePrice.toFixed(2)} ₼) az ola bilməz`
        );
        return;
      }

      const existingPublic = publicProductsRef.current.find(
        (p) => p.id === product.id
      );
      const targetOwnerId =
        product.ownerId ||
        existingPublic?.ownerId ||
        storefrontMetaRef.current.ownerId ||
        user.uid;
      const canSyncPublic =
        isStorefrontCatalogOwner ||
        (isAdmin &&
          (Boolean(existingPublic) ||
            targetOwnerId === storefrontMetaRef.current.ownerId ||
            targetOwnerId === user.uid));

      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        salePrice: nextSalePrice,
        quantity: nextQuantity,
        updatedAt: serverTimestamp(),
      });
      if (canSyncPublic && targetOwnerId) {
        batch.set(
          doc(db, 'public_products', product.id),
          buildPublicProductPayload(
            { ...product, salePrice: nextSalePrice, quantity: nextQuantity },
            existingPublic ? existingPublic.visible : true,
            targetOwnerId,
            STOREFRONT_OWNER_EMAIL
          )
        );
      }

      await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.UPDATE,
        `products/${product.id}`
      );
      showNotice(`${product.name} yeniləndi`);
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleBulkUpdateVisibility = useCallback(
    async (productIds: string[], visible: boolean) => {
      if (!user || productIds.length === 0) return;
      const sourcePool = [
        ...productsRef.current,
        ...(storefrontSourceProductsRef.current ?? []),
      ];
      const byId = new Map<string, Product>();
      for (const p of sourcePool) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }
      const targets = productIds
        .map((id) => byId.get(id))
        .filter((p): p is Product => Boolean(p));
      if (targets.length === 0) return;

      const CHUNK_SIZE = 8;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const slice = targets.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const prod of slice) {
          const existingPublic = publicProductsRef.current.find(
            (pub) => pub.id === prod.id
          );
          const targetOwnerId = isStorefrontCatalogOwner
            ? user.uid
            : prod.ownerId ||
              existingPublic?.ownerId ||
              storefrontMetaRef.current.ownerId ||
              user.uid;
          batch.set(
            doc(db, 'public_products', prod.id),
            buildPublicProductPayload(
              prod,
              visible,
              targetOwnerId,
              STOREFRONT_OWNER_EMAIL
            )
          );
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.WRITE,
          'public_products:bulk_visibility',
          10000
        );
      }

      showNotice(
        visible
          ? `${targets.length} məhsul saytda aktiv edildi`
          : `${targets.length} məhsul saytda gizlədildi`
      );
    },
    [user, isStorefrontCatalogOwner, showNotice]
  );

  const handleBulkAdjustStock = useCallback(
    async (productIds: string[], delta: number) => {
      if (!user || productIds.length === 0 || !Number.isFinite(delta) || delta === 0) {
        return;
      }
      const sourcePool = [
        ...productsRef.current,
        ...(storefrontSourceProductsRef.current ?? []),
      ];
      const byId = new Map<string, Product>();
      for (const p of sourcePool) {
        if (!byId.has(p.id)) byId.set(p.id, p);
      }
      const targets = productIds
        .map((id) => byId.get(id))
        .filter((p): p is Product => Boolean(p));
      if (targets.length === 0) return;

      const CHUNK_SIZE = 8;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const slice = targets.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const prod of slice) {
          const nextQty = Math.min(
            FIELD_LIMITS.NUMERIC_MAX,
            Math.max(0, Math.round((prod.quantity + delta) * 100) / 100)
          );
          batch.update(doc(db, 'products', prod.id), {
            quantity: nextQty,
            updatedAt: serverTimestamp(),
          });
          const existingPublic = publicProductsRef.current.find(
            (pub) => pub.id === prod.id
          );
          const targetOwnerId =
            prod.ownerId ||
            existingPublic?.ownerId ||
            storefrontMetaRef.current.ownerId ||
            user.uid;
          if ((isStorefrontCatalogOwner || isAdmin) && targetOwnerId) {
            batch.set(
              doc(db, 'public_products', prod.id),
              buildPublicProductPayload(
                { ...prod, quantity: nextQty },
                existingPublic ? existingPublic.visible : true,
                targetOwnerId,
                STOREFRONT_OWNER_EMAIL
              )
            );
          }
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.UPDATE,
          'products:bulk_stock',
          10000
        );
      }

      showNotice(
        `${targets.length} məhsulun anbar stoku +${delta} yeniləndi`
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleCloneProduct = useCallback((product: Product) => {
    setEditingProduct({
      ...product,
      id: '',
      name: `${product.name.slice(0, 120)} (Kopya)`,
      barcode: generateInternalBarcode(),
      barcodeFormat: 'INTERNAL_EAN13',
    });
    setDrawerMode('create');
    setInitialBarcode(null);
    setDrawerOpen(true);
  }, []);

  const handleConfirmCheckout = useCallback(
    async (
      items: CheckoutCartItem[],
      options: {
        paymentMethod: PaymentMethod;
        cashReceived?: number;
        discountAmount?: number;
      }
    ): Promise<ReceiptData> => {
      if (!user) {
        throw new Error('Satış etmək üçün yuxarıdakı «Google ilə Qoş» düyməsi ilə Google hesabını qoşun.');
      }
      if (items.length === 0) {
        throw new Error('Satış səbəti boşdur.');
      }

      const receiptNumber = makeReceiptNumber();
      const cashierEmail = (user.email || '').slice(0, 160);
      const cashierLabel = cashierEmail.split('@')[0] || 'Kassir';
      const pathHint = `checkout:${receiptNumber}`;

      const executeOfflineBatchCheckout = async (): Promise<ReceiptData> => {
        const baseItems: Array<{
          productRef: ReturnType<typeof doc>;
          productId: string;
          productName: string;
          barcode: string;
          category: string;
          unit: string;
          unitPrice: number;
          unitCost?: number;
          sellQty: number;
          nextQty: number;
          grossLineTotal: number;
          itemDiscount: number;
          afterItemDiscount: number;
          orderHeadroom: number;
        }> = [];

        let grossSubtotal = 0;
        let itemsDiscountTotal = 0;
        let totalOrderHeadroom = 0;

        for (const cartItem of items) {
          const productRef = doc(db, 'products', cartItem.product.id);
          let sourceData: Record<string, unknown> | null = null;
          try {
            const cachedSnap = await getDocFromCache(productRef);
            if (cachedSnap.exists()) {
              sourceData = cachedSnap.data() as Record<string, unknown>;
            }
          } catch {
            // Fall back to live React state snapshot
          }
          if (!sourceData) {
            const localMatch = productsRef.current.find(
              (p) => p.id === cartItem.product.id
            );
            if (localMatch) {
              sourceData = {
                name: localMatch.name,
                barcode: localMatch.barcode,
                category: localMatch.category,
                unit: localMatch.unit,
                salePrice: localMatch.salePrice,
                purchasePrice: localMatch.purchasePrice,
                quantity: localMatch.quantity,
                ownerId: localMatch.ownerId,
              };
            }
          }

          if (!sourceData) {
            throw new Error(`"${cartItem.product.name}" bazada tapılmadı.`);
          }
          if (sourceData.ownerId !== user.uid && !isAdmin) {
            throw new Error(`"${cartItem.product.name}" sizin hesabınıza aid deyil.`);
          }

          const productName = String(sourceData.name || '');
          const unit = String(sourceData.unit || 'ədəd');
          const catalogPrice = Number(sourceData.salePrice ?? 0);
          const unitPrice =
            typeof cartItem.unitPriceOverride === 'number' &&
            !Number.isNaN(cartItem.unitPriceOverride) &&
            cartItem.unitPriceOverride >= 0
              ? Math.round(cartItem.unitPriceOverride * 100) / 100
              : catalogPrice;
          const unitCost =
            typeof sourceData.purchasePrice === 'number' &&
            !Number.isNaN(sourceData.purchasePrice) &&
            sourceData.purchasePrice >= 0
              ? Math.round(sourceData.purchasePrice * 100) / 100
              : undefined;
          const currentQty = Number(sourceData.quantity ?? 0);
          const sellQty = Math.round(cartItem.quantity * 100) / 100;

          if (sellQty <= 0 || sellQty > currentQty) {
            throw new Error(
              `"${productName}" üçün anbarda kifayət qədər stok yoxdur. Mövcud stok: ${currentQty} ${unit}`
            );
          }

          const nextQty = Math.max(0, Math.round((currentQty - sellQty) * 100) / 100);
          const grossLineTotal = Math.round(sellQty * unitPrice * 100) / 100;
          const rawItemDiscount =
            typeof cartItem.discountAmount === 'number' && cartItem.discountAmount > 0
              ? Math.round(cartItem.discountAmount * 100) / 100
              : 0;
          const itemDiscount = Math.min(grossLineTotal, rawItemDiscount);
          const afterItemDiscount = Math.max(
            0,
            Math.round((grossLineTotal - itemDiscount) * 100) / 100
          );

          const maxTotalItemDiscount = getMaxItemDiscountAmount(
            unitPrice,
            sellQty,
            unitCost
          );
          const minLineTotal = Math.max(
            0,
            Math.round((grossLineTotal - maxTotalItemDiscount) * 100) / 100
          );
          const minAllowedUnit = getMinAllowedSalePrice(unitCost);
          if (
            minAllowedUnit !== null &&
            (itemDiscount > 0 || unitPrice < catalogPrice - 0.001) &&
            afterItemDiscount < minLineTotal - 0.01
          ) {
            throw new Error(
              `"${productName}" üçün minimum satış qiyməti maya dəyəri + 10% (${minAllowedUnit.toFixed(2)} AZN) olmalıdır.`
            );
          }
          const orderHeadroom = Math.max(
            0,
            Math.round((afterItemDiscount - minLineTotal) * 100) / 100
          );

          grossSubtotal += grossLineTotal;
          itemsDiscountTotal += itemDiscount;
          totalOrderHeadroom += orderHeadroom;

          baseItems.push({
            productRef,
            productId: cartItem.product.id,
            productName,
            barcode: String(sourceData.barcode || ''),
            category: String(sourceData.category || 'Digər'),
            unit,
            unitPrice,
            unitCost,
            sellQty,
            nextQty,
            grossLineTotal,
            itemDiscount,
            afterItemDiscount,
            orderHeadroom,
          });
        }

        grossSubtotal = Math.round(grossSubtotal * 100) / 100;
        itemsDiscountTotal = Math.round(itemsDiscountTotal * 100) / 100;
        totalOrderHeadroom = Math.round(totalOrderHeadroom * 100) / 100;

        const rawOrderDiscount =
          typeof options.discountAmount === 'number' && options.discountAmount > 0
            ? Math.round(options.discountAmount * 100) / 100
            : 0;
        if (rawOrderDiscount > totalOrderHeadroom + 0.01) {
          throw new Error(
            `Ümumi endirim maya dəyəri + 10% həddindən aşağı düşür. Maksimum endirim: ${totalOrderHeadroom.toFixed(2)} AZN`
          );
        }
        const requestedOrderDiscount = Math.min(totalOrderHeadroom, rawOrderDiscount);

        const lastHeadroomIndex = baseItems.reduce(
          (acc, entry, idx) => (entry.orderHeadroom > 0 ? idx : acc),
          -1
        );
        let remainingOrderDiscount = requestedOrderDiscount;
        const receiptLines: ReceiptLineItem[] = [];
        const batch = writeBatch(db);

        for (let i = 0; i < baseItems.length; i++) {
          const entry = baseItems[i];
          let extraLineDiscount = 0;
          if (
            requestedOrderDiscount > 0 &&
            totalOrderHeadroom > 0 &&
            entry.orderHeadroom > 0
          ) {
            if (i === lastHeadroomIndex) {
              extraLineDiscount = Math.min(
                entry.orderHeadroom,
                remainingOrderDiscount
              );
            } else {
              extraLineDiscount = Math.min(
                entry.orderHeadroom,
                Math.round(
                  requestedOrderDiscount *
                    (entry.orderHeadroom / totalOrderHeadroom) *
                    100
                ) / 100
              );
            }
            extraLineDiscount = Math.max(0, Math.round(extraLineDiscount * 100) / 100);
            remainingOrderDiscount = Math.max(
              0,
              Math.round((remainingOrderDiscount - extraLineDiscount) * 100) / 100
            );
          }

          const lineDiscount = Math.min(
            entry.grossLineTotal,
            Math.round((entry.itemDiscount + extraLineDiscount) * 100) / 100
          );
          const netLineTotal = Math.max(
            0,
            Math.round((entry.grossLineTotal - lineDiscount) * 100) / 100
          );
          const saleId = makeSafeDocId('sale');

          const salePayload: Record<string, unknown> = {
            productId: entry.productId,
            productName: entry.productName.slice(0, 160),
            barcode: entry.barcode.slice(0, 64),
            category: entry.category.slice(0, 64),
            quantity: entry.sellQty,
            unit: entry.unit.slice(0, 24),
            unitPrice: entry.unitPrice,
            totalAmount: netLineTotal,
            ownerId: user.uid,
            receiptNumber,
            paymentMethod: options.paymentMethod,
            soldAt: serverTimestamp(),
          };
          if (typeof entry.unitCost === 'number') {
            salePayload.purchasePrice = entry.unitCost;
          }
          if (lineDiscount > 0) {
            salePayload.discountAmount = lineDiscount;
          }
          if (cashierEmail) {
            salePayload.cashierEmail = cashierEmail;
          }

          batch.update(entry.productRef, {
            quantity: entry.nextQty,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'sales', saleId), salePayload);

          receiptLines.push({
            productId: entry.productId,
            productName: entry.productName,
            barcode: entry.barcode,
            quantity: entry.sellQty,
            unit: entry.unit,
            unitPrice: entry.unitPrice,
            discountAmount: lineDiscount > 0 ? lineDiscount : undefined,
            lineTotal: entry.grossLineTotal,
          });
        }

        const appliedDiscount =
          Math.round((itemsDiscountTotal + requestedOrderDiscount) * 100) / 100;
        const totalAmount = Math.max(
          0,
          Math.round((grossSubtotal - appliedDiscount) * 100) / 100
        );
        const changeAmount =
          typeof options.cashReceived === 'number' && options.cashReceived >= totalAmount
            ? Math.round((options.cashReceived - totalAmount) * 100) / 100
            : undefined;

        if (isStorefrontCatalogOwner || isAdmin) {
          for (const entry of baseItems) {
            const currentPub = publicProductsRef.current.find(
              (p) => p.id === entry.productId
            );
            const localProd = productsRef.current.find(
              (p) => p.id === entry.productId
            );
            const targetOwnerId =
              localProd?.ownerId ||
              currentPub?.ownerId ||
              storefrontMetaRef.current.ownerId ||
              user.uid;
            batch.set(
              doc(db, 'public_products', entry.productId),
              buildPublicProductPayload(
                localProd
                  ? { ...localProd, quantity: entry.nextQty }
                  : {
                      id: entry.productId,
                      name: entry.productName,
                      barcode: entry.barcode,
                      category: entry.category,
                      unit: entry.unit,
                      salePrice: entry.unitPrice,
                      quantity: entry.nextQty,
                    },
                currentPub ? currentPub.visible : true,
                targetOwnerId,
                STOREFRONT_OWNER_EMAIL
              )
            );
          }
        }

        const commitMode = await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.WRITE,
          pathHint
        );

        showNotice(
          commitMode === 'offline'
            ? `Satış oflayn qeydə alındı (${receiptNumber}) · internet gələndə sinxronlaşacaq`
            : `Satış tamamlandı (${receiptNumber}) · ${receiptLines.length} çeşid · ${totalAmount.toFixed(2)} AZN`
        );

        return {
          receiptNumber,
          issuedAt: new Date(),
          cashierLabel,
          paymentMethod: options.paymentMethod,
          items: receiptLines,
          subtotalAmount: grossSubtotal,
          discountAmount: appliedDiscount > 0 ? appliedDiscount : undefined,
          totalAmount,
          cashReceived: options.cashReceived,
          changeAmount,
        };
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return executeOfflineBatchCheckout();
      }

      try {
        const result = await runTransaction(db, async (transaction) => {
          // 1. Read all product snapshots first before any writes
          const snapshots = await Promise.all(
            items.map(async (cartItem) => {
              const productRef = doc(db, 'products', cartItem.product.id);
              const snap = await transaction.get(productRef);
              return { cartItem, productRef, snap };
            })
          );

          const baseItems: Array<{
            productRef: ReturnType<typeof doc>;
            productId: string;
            productName: string;
            barcode: string;
            category: string;
            unit: string;
            unitPrice: number;
            unitCost?: number;
            sellQty: number;
            nextQty: number;
            grossLineTotal: number;
            itemDiscount: number;
            afterItemDiscount: number;
            orderHeadroom: number;
          }> = [];

          let grossSubtotal = 0;
          let itemsDiscountTotal = 0;
          let totalOrderHeadroom = 0;

          for (const { cartItem, productRef, snap } of snapshots) {
            if (!snap.exists()) {
              throw new Error(`"${cartItem.product.name}" bazada tapılmadı.`);
            }
            const data = snap.data();
            if (data.ownerId !== user.uid && !isAdmin) {
              throw new Error(`"${cartItem.product.name}" sizin hesabınıza aid deyil.`);
            }
            const productName = String(data.name || '');
            const unit = String(data.unit || 'ədəd');
            const catalogPrice = Number(data.salePrice ?? 0);
            const unitPrice =
              typeof cartItem.unitPriceOverride === 'number' &&
              !Number.isNaN(cartItem.unitPriceOverride) &&
              cartItem.unitPriceOverride >= 0
                ? Math.round(cartItem.unitPriceOverride * 100) / 100
                : catalogPrice;
            const unitCost =
              typeof data.purchasePrice === 'number' &&
              !Number.isNaN(data.purchasePrice) &&
              data.purchasePrice >= 0
                ? Math.round(data.purchasePrice * 100) / 100
                : undefined;
            const currentQty = Number(data.quantity ?? 0);
            const sellQty = Math.round(cartItem.quantity * 100) / 100;

            if (sellQty <= 0 || sellQty > currentQty) {
              throw new Error(
                `"${productName}" üçün anbarda kifayət qədər stok yoxdur. Mövcud stok: ${currentQty} ${unit}`
              );
            }

            const nextQty = Math.max(0, Math.round((currentQty - sellQty) * 100) / 100);
            const grossLineTotal = Math.round(sellQty * unitPrice * 100) / 100;
            const rawItemDiscount =
              typeof cartItem.discountAmount === 'number' && cartItem.discountAmount > 0
                ? Math.round(cartItem.discountAmount * 100) / 100
                : 0;
            const itemDiscount = Math.min(grossLineTotal, rawItemDiscount);
            const afterItemDiscount = Math.max(
              0,
              Math.round((grossLineTotal - itemDiscount) * 100) / 100
            );

            const maxTotalItemDiscount = getMaxItemDiscountAmount(
              unitPrice,
              sellQty,
              unitCost
            );
            const minLineTotal = Math.max(
              0,
              Math.round((grossLineTotal - maxTotalItemDiscount) * 100) / 100
            );
            const minAllowedUnit = getMinAllowedSalePrice(unitCost);
            if (
              minAllowedUnit !== null &&
              (itemDiscount > 0 || unitPrice < catalogPrice - 0.001) &&
              afterItemDiscount < minLineTotal - 0.01
            ) {
              throw new Error(
                `"${productName}" üçün minimum satış qiyməti maya dəyəri + 10% (${minAllowedUnit.toFixed(2)} AZN) olmalıdır.`
              );
            }
            const orderHeadroom = Math.max(
              0,
              Math.round((afterItemDiscount - minLineTotal) * 100) / 100
            );

            grossSubtotal += grossLineTotal;
            itemsDiscountTotal += itemDiscount;
            totalOrderHeadroom += orderHeadroom;

            baseItems.push({
              productRef,
              productId: cartItem.product.id,
              productName,
              barcode: String(data.barcode || ''),
              category: String(data.category || 'Digər'),
              unit,
              unitPrice,
              unitCost,
              sellQty,
              nextQty,
              grossLineTotal,
              itemDiscount,
              afterItemDiscount,
              orderHeadroom,
            });
          }

          grossSubtotal = Math.round(grossSubtotal * 100) / 100;
          itemsDiscountTotal = Math.round(itemsDiscountTotal * 100) / 100;
          totalOrderHeadroom = Math.round(totalOrderHeadroom * 100) / 100;

          const rawOrderDiscount =
            typeof options.discountAmount === 'number' && options.discountAmount > 0
              ? Math.round(options.discountAmount * 100) / 100
              : 0;
          if (rawOrderDiscount > totalOrderHeadroom + 0.01) {
            throw new Error(
              `Ümumi endirim maya dəyəri + 10% həddindən aşağı düşür. Maksimum endirim: ${totalOrderHeadroom.toFixed(2)} AZN`
            );
          }
          const requestedOrderDiscount = Math.min(totalOrderHeadroom, rawOrderDiscount);

          const lastHeadroomIndex = baseItems.reduce(
            (acc, entry, idx) => (entry.orderHeadroom > 0 ? idx : acc),
            -1
          );
          let remainingOrderDiscount = requestedOrderDiscount;
          const receiptLines: ReceiptLineItem[] = [];

          // 2. Apply all stock deductions and sale records atomically
          for (let i = 0; i < baseItems.length; i++) {
            const entry = baseItems[i];
            let extraLineDiscount = 0;
            if (
              requestedOrderDiscount > 0 &&
              totalOrderHeadroom > 0 &&
              entry.orderHeadroom > 0
            ) {
              if (i === lastHeadroomIndex) {
                extraLineDiscount = Math.min(
                  entry.orderHeadroom,
                  remainingOrderDiscount
                );
              } else {
                extraLineDiscount = Math.min(
                  entry.orderHeadroom,
                  Math.round(
                    requestedOrderDiscount *
                      (entry.orderHeadroom / totalOrderHeadroom) *
                      100
                  ) / 100
                );
              }
              extraLineDiscount = Math.max(0, Math.round(extraLineDiscount * 100) / 100);
              remainingOrderDiscount = Math.max(
                0,
                Math.round((remainingOrderDiscount - extraLineDiscount) * 100) / 100
              );
            }

            const lineDiscount = Math.min(
              entry.grossLineTotal,
              Math.round((entry.itemDiscount + extraLineDiscount) * 100) / 100
            );
            const netLineTotal = Math.max(
              0,
              Math.round((entry.grossLineTotal - lineDiscount) * 100) / 100
            );
            const saleId = makeSafeDocId('sale');

            const salePayload: Record<string, unknown> = {
              productId: entry.productId,
              productName: entry.productName.slice(0, 160),
              barcode: entry.barcode.slice(0, 64),
              category: entry.category.slice(0, 64),
              quantity: entry.sellQty,
              unit: entry.unit.slice(0, 24),
              unitPrice: entry.unitPrice,
              totalAmount: netLineTotal,
              ownerId: user.uid,
              receiptNumber,
              paymentMethod: options.paymentMethod,
              soldAt: serverTimestamp(),
            };
            if (typeof entry.unitCost === 'number') {
              salePayload.purchasePrice = entry.unitCost;
            }
            if (lineDiscount > 0) {
              salePayload.discountAmount = lineDiscount;
            }
            if (cashierEmail) {
              salePayload.cashierEmail = cashierEmail;
            }

            transaction.update(entry.productRef, {
              quantity: entry.nextQty,
              updatedAt: serverTimestamp(),
            });
            transaction.set(doc(db, 'sales', saleId), salePayload);

            receiptLines.push({
              productId: entry.productId,
              productName: entry.productName,
              barcode: entry.barcode,
              quantity: entry.sellQty,
              unit: entry.unit,
              unitPrice: entry.unitPrice,
              discountAmount: lineDiscount > 0 ? lineDiscount : undefined,
              lineTotal: entry.grossLineTotal,
            });
          }

          return {
            lineItems: receiptLines,
            subtotalAmount: grossSubtotal,
            appliedDiscount: Math.round(
              (itemsDiscountTotal + requestedOrderDiscount) * 100
            ) / 100,
          };
        });

        const totalAmount = Math.max(
          0,
          Math.round((result.subtotalAmount - result.appliedDiscount) * 100) / 100
        );
        const changeAmount =
          typeof options.cashReceived === 'number' && options.cashReceived >= totalAmount
            ? Math.round((options.cashReceived - totalAmount) * 100) / 100
            : undefined;

        // Mirror updated stock quantities to sanitized public catalog
        if (isStorefrontCatalogOwner || isAdmin) {
          try {
            const syncBatch = writeBatch(db);
            for (const item of result.lineItems) {
              const localProd = productsRef.current.find((p) => p.id === item.productId);
              if (!localProd) continue;
              const currentPub = publicProductsRef.current.find(
                (p) => p.id === item.productId
              );
              const nextQty = Math.max(
                0,
                Math.round((localProd.quantity - item.quantity) * 100) / 100
              );
              const targetOwnerId =
                localProd.ownerId ||
                currentPub?.ownerId ||
                storefrontMetaRef.current.ownerId ||
                user.uid;
              syncBatch.set(
                doc(db, 'public_products', localProd.id),
                buildPublicProductPayload(
                  { ...localProd, quantity: nextQty },
                  currentPub ? currentPub.visible : true,
                  targetOwnerId,
                  STOREFRONT_OWNER_EMAIL
                )
              );
            }
            void syncBatch.commit().catch((err) => {
              console.error('Public catalog post-checkout sync error:', err);
            });
          } catch {
            // Ignore non-critical storefront sync error
          }
        }

        showNotice(
          `Satış tamamlandı (${receiptNumber}) · ${result.lineItems.length} çeşid · ${totalAmount.toFixed(2)} AZN`
        );

        return {
          receiptNumber,
          issuedAt: new Date(),
          cashierLabel,
          paymentMethod: options.paymentMethod,
          items: result.lineItems,
          subtotalAmount: result.subtotalAmount,
          discountAmount: result.appliedDiscount > 0 ? result.appliedDiscount : undefined,
          totalAmount,
          cashReceived: options.cashReceived,
          changeAmount,
        };
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('kifayət qədər stok') ||
            error.message.includes('tapılmadı') ||
            error.message.includes('aid deyil') ||
            error.message.includes('maya dəyəri'))
        ) {
          throw error;
        }
        if (isNetworkOrOfflineError(error)) {
          return executeOfflineBatchCheckout();
        }
        handleFirestoreError(error, OperationType.WRITE, pathHint);
      }
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const handleReturnSale = useCallback(
    async (
      sale: SaleRecord,
      returnQuantity: number,
      reason?: string
    ): Promise<{ stockRestored: boolean }> => {
      if (!user) {
        throw new Error('Qaytarma etmək üçün yuxarıdakı «Google ilə Qoş» düyməsi ilə Google hesabını qoşun.');
      }
      const cleanQty = Math.round(returnQuantity * 100) / 100;
      if (cleanQty <= 0) {
        throw new Error('Qaytarılacaq miqdar 0-dan böyük olmalıdır.');
      }
      const trimmedReason = reason?.trim().slice(0, 160) || '';
      const pathHint = `sales/${sale.id}:return`;

      const computeReturnTotals = (
        origQty: number,
        origTotal: number,
        prevReturnedQty: number,
        prevReturnedAmt: number
      ) => {
        const remainingQty = Math.max(
          0,
          Math.round((origQty - prevReturnedQty) * 100) / 100
        );
        if (cleanQty > remainingQty + 0.0001) {
          throw new Error(
            `Maksimum qaytarıla bilən miqdar: ${remainingQty} ${sale.unit}`
          );
        }
        const nextReturnedQty = Math.min(
          origQty,
          Math.round((prevReturnedQty + cleanQty) * 100) / 100
        );
        const isFullReturn = nextReturnedQty >= origQty - 0.0001;
        const finalReturnedQty = isFullReturn ? origQty : nextReturnedQty;
        const nextReturnedAmount = isFullReturn
          ? Math.round(origTotal * 100) / 100
          : Math.min(
              Math.round(origTotal * 100) / 100,
              Math.round(
                (prevReturnedAmt + (cleanQty / origQty) * origTotal) * 100
              ) / 100
            );
        return {
          nextReturnedQty: finalReturnedQty,
          nextReturnedAmount,
        };
      };

      const executeOfflineReturn = async (): Promise<{ stockRestored: boolean }> => {
        const saleRef = doc(db, 'sales', sale.id);
        let saleData: Record<string, unknown> | null = null;
        try {
          const cachedSaleSnap = await getDocFromCache(saleRef);
          if (cachedSaleSnap.exists()) {
            saleData = cachedSaleSnap.data() as Record<string, unknown>;
          }
        } catch {
          // Fall back to live state
        }
        if (!saleData) {
          const localSale = salesRef.current.find((s) => s.id === sale.id);
          if (localSale) {
            saleData = {
              ownerId: localSale.ownerId,
              productId: localSale.productId,
              quantity: localSale.quantity,
              totalAmount: localSale.totalAmount,
              returnedQuantity: localSale.returnedQuantity,
              returnedAmount: localSale.returnedAmount,
              soldAt: localSale.soldAt,
            };
          }
        }
        if (!saleData) {
          throw new Error('Satış qeydi bazada tapılmadı.');
        }
        if (saleData.ownerId !== user.uid && !isAdmin) {
          throw new Error('Bu satış qeydi sizin hesabınıza aid deyil.');
        }
        const saleSoldAt = (saleData.soldAt as SaleRecord['soldAt']) ?? sale.soldAt;
        if (!isSaleWithinReturnWindow({ soldAt: saleSoldAt, id: sale.id })) {
          throw new Error(
            `${RETURN_WINDOW_DAYS} gündən əvvəl satılmış məhsul üçün qaytarma müddəti bitib.`
          );
        }

        const origQty = Number(saleData.quantity ?? sale.quantity);
        const origTotal = Number(saleData.totalAmount ?? sale.totalAmount);
        const prevReturnedQty =
          typeof saleData.returnedQuantity === 'number'
            ? saleData.returnedQuantity
            : 0;
        const prevReturnedAmt =
          typeof saleData.returnedAmount === 'number'
            ? saleData.returnedAmount
            : 0;

        const { nextReturnedQty, nextReturnedAmount } = computeReturnTotals(
          origQty,
          origTotal,
          prevReturnedQty,
          prevReturnedAmt
        );

        const productId = String(saleData.productId || sale.productId);
        const productRef = doc(db, 'products', productId);
        let productData: Record<string, unknown> | null = null;
        try {
          const cachedProdSnap = await getDocFromCache(productRef);
          if (cachedProdSnap.exists()) {
            productData = cachedProdSnap.data() as Record<string, unknown>;
          }
        } catch {
          // Fall back to live productsRef
        }
        if (!productData) {
          const localProd = productsRef.current.find((p) => p.id === productId);
          if (localProd) {
            productData = {
              ownerId: localProd.ownerId,
              quantity: localProd.quantity,
            };
          }
        }

        const batch = writeBatch(db);
        const saleUpdate: Record<string, unknown> = {
          returnedQuantity: nextReturnedQty,
          returnedAmount: nextReturnedAmount,
          returnedAt: serverTimestamp(),
        };
        if (trimmedReason) {
          saleUpdate.returnReason = trimmedReason;
        }
        batch.update(saleRef, saleUpdate);

        let stockRestored = false;
        if (productData && (productData.ownerId === user.uid || isAdmin)) {
          const currentQty = Number(productData.quantity ?? 0);
          const nextProdQty = Math.round((currentQty + cleanQty) * 100) / 100;
          batch.update(productRef, {
            quantity: nextProdQty,
            updatedAt: serverTimestamp(),
          });
          stockRestored = true;
        }

        const commitMode = await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.UPDATE,
          pathHint
        );
        showNotice(
          commitMode === 'offline'
            ? `Qaytarma oflayn qeydə alındı: ${sale.productName} (+${cleanQty} ${sale.unit})`
            : stockRestored
            ? `Qaytarma tamamlandı: ${sale.productName} · anbara +${cleanQty} ${sale.unit} əlavə edildi`
            : `Qaytarma tamamlandı: ${sale.productName} (məhsul anbardan silindiyi üçün stok yenilənmədi)`
        );
        return { stockRestored };
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return executeOfflineReturn();
      }

      try {
        const result = await runTransaction(db, async (transaction) => {
          const saleRef = doc(db, 'sales', sale.id);
          const saleSnap = await transaction.get(saleRef);
          if (!saleSnap.exists()) {
            throw new Error('Satış qeydi bazada tapılmadı.');
          }
          const saleData = saleSnap.data();
          if (saleData.ownerId !== user.uid && !isAdmin) {
            throw new Error('Bu satış qeydi sizin hesabınıza aid deyil.');
          }
          const saleSoldAt = (saleData.soldAt as SaleRecord['soldAt']) ?? sale.soldAt;
          if (!isSaleWithinReturnWindow({ soldAt: saleSoldAt, id: sale.id })) {
            throw new Error(
              `${RETURN_WINDOW_DAYS} gündən əvvəl satılmış məhsul üçün qaytarma müddəti bitib.`
            );
          }

          const origQty = Number(saleData.quantity ?? 0);
          const origTotal = Number(saleData.totalAmount ?? 0);
          const prevReturnedQty =
            typeof saleData.returnedQuantity === 'number'
              ? saleData.returnedQuantity
              : 0;
          const prevReturnedAmt =
            typeof saleData.returnedAmount === 'number'
              ? saleData.returnedAmount
              : 0;

          const { nextReturnedQty, nextReturnedAmount } = computeReturnTotals(
            origQty,
            origTotal,
            prevReturnedQty,
            prevReturnedAmt
          );

          const productId = String(saleData.productId || sale.productId);
          const productRef = doc(db, 'products', productId);
          const productSnap = await transaction.get(productRef);

          const saleUpdate: Record<string, unknown> = {
            returnedQuantity: nextReturnedQty,
            returnedAmount: nextReturnedAmount,
            returnedAt: serverTimestamp(),
          };
          if (trimmedReason) {
            saleUpdate.returnReason = trimmedReason;
          }
          transaction.update(saleRef, saleUpdate);

          let stockRestored = false;
          if (
            productSnap.exists() &&
            (productSnap.data().ownerId === user.uid || isAdmin)
          ) {
            const currentQty = Number(productSnap.data().quantity ?? 0);
            const nextProdQty = Math.round((currentQty + cleanQty) * 100) / 100;
            transaction.update(productRef, {
              quantity: nextProdQty,
              updatedAt: serverTimestamp(),
            });
            stockRestored = true;
          }

          return { stockRestored };
        });

        if (result.stockRestored && (isStorefrontCatalogOwner || isAdmin)) {
          const localProd = productsRef.current.find((p) => p.id === sale.productId);
          if (localProd) {
            const currentPub = publicProductsRef.current.find(
              (p) => p.id === localProd.id
            );
            const nextProdQty = Math.round((localProd.quantity + cleanQty) * 100) / 100;
            const targetOwnerId =
              localProd.ownerId ||
              currentPub?.ownerId ||
              storefrontMetaRef.current.ownerId ||
              user.uid;
            void setDoc(
              doc(db, 'public_products', localProd.id),
              buildPublicProductPayload(
                { ...localProd, quantity: nextProdQty },
                currentPub ? currentPub.visible : true,
                targetOwnerId,
                STOREFRONT_OWNER_EMAIL
              )
            ).catch((err) => {
              console.error('Public catalog post-return sync error:', err);
            });
          }
        }

        showNotice(
          result.stockRestored
            ? `Qaytarma tamamlandı: ${sale.productName} · anbara +${cleanQty} ${sale.unit} əlavə edildi`
            : `Qaytarma tamamlandı: ${sale.productName} (məhsul anbardan silindiyi üçün stok yenilənmədi)`
        );
        return result;
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('Maksimum qaytarıla') ||
            error.message.includes('tapılmadı') ||
            error.message.includes('aid deyil') ||
            error.message.includes('0-dan böyük') ||
            error.message.includes('gündən əvvəl'))
        ) {
          throw error;
        }
        if (isNetworkOrOfflineError(error)) {
          return executeOfflineReturn();
        }
        handleFirestoreError(error, OperationType.UPDATE, pathHint);
      }
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice]
  );

  const buildStoreSettingsDoc = useCallback(
    (receipt: ReceiptSettings, lock: ScreenLockSettings, uid: string) => {
      const cleanReceipt = sanitizeReceiptSettings(receipt);
      const payload: Record<string, unknown> = {
        storeName: cleanReceipt.storeName,
        subtitle: cleanReceipt.subtitle,
        address: cleanReceipt.address,
        phone: cleanReceipt.phone,
        taxId: cleanReceipt.taxId,
        footerNote: cleanReceipt.footerNote,
        paperWidth: cleanReceipt.paperWidth,
        templateId: cleanReceipt.templateId,
        headerBadge: cleanReceipt.headerBadge,
        showBarcode: cleanReceipt.showBarcode,
        showItemBarcodes: cleanReceipt.showItemBarcodes,
        showCashier: cleanReceipt.showCashier,
        showPaymentMethod: cleanReceipt.showPaymentMethod,
        showTaxId: cleanReceipt.showTaxId,
        fontScale: cleanReceipt.fontScale,
        dividerStyle: cleanReceipt.dividerStyle,
        showLogo: cleanReceipt.showLogo,
        logoPreset: cleanReceipt.logoPreset,
        logoDataUrl: cleanReceipt.logoDataUrl,
        promoBanner: cleanReceipt.promoBanner,
        promoBannerUppercase: cleanReceipt.promoBannerUppercase,
        promoBannerStyle: cleanReceipt.promoBannerStyle,
        lockEnabled: lock.lockEnabled,
        lockTimeoutSeconds: lock.lockTimeoutSeconds,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      };
      if (lock.lockPinHash && lock.lockPinSalt) {
        payload.lockPinHash = lock.lockPinHash;
        payload.lockPinSalt = lock.lockPinSalt;
        payload.lockPinLength = lock.lockPinLength ?? 4;
      }
      return payload;
    },
    []
  );

  const lockScreen = useCallback(
    (reason: 'idle' | 'manual') => {
      if (!user || !screenLockRef.current.lockPinHash || !screenLockRef.current.lockPinSalt) {
        return;
      }
      setLockReason(reason);
      setIsScreenLocked(true);
      try {
        window.sessionStorage.setItem(
          `${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`,
          reason
        );
      } catch {
        // Ignore storage errors
      }
    },
    [user]
  );

  const unlockScreen = useCallback(() => {
    lastActivityRef.current = Date.now();
    setIsScreenLocked(false);
    if (user) {
      try {
        window.sessionStorage.removeItem(`${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`);
      } catch {
        // Ignore storage errors
      }
    }
  }, [user]);

  const handleSaveReceiptSettings = useCallback(
    async (next: ReceiptSettings) => {
      if (!user) return;
      const docPath = `store_settings/${user.uid}`;
      const payload = buildStoreSettingsDoc(next, screenLockRef.current, user.uid);
      const mode = await runOfflineSafeWrite(
        () => setDoc(doc(db, 'store_settings', user.uid), payload),
        OperationType.WRITE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? 'Çek ayarları oflayn yadda saxlanıldı'
          : 'Çek və printer ayarları yadda saxlanıldı'
      );
    },
    [user, showNotice, buildStoreSettingsDoc]
  );

  const handleSaveScreenLockSettings = useCallback(
    async (next: ScreenLockSettings, lockImmediately = false) => {
      if (!user) return;
      const docPath = `store_settings/${user.uid}`;
      const payload = buildStoreSettingsDoc(receiptSettingsRef.current, next, user.uid);
      setScreenLock(next);
      lastActivityRef.current = Date.now();
      const mode = await runOfflineSafeWrite(
        () => setDoc(doc(db, 'store_settings', user.uid), payload),
        OperationType.WRITE,
        docPath
      );

      if (lockImmediately && next.lockPinHash && next.lockPinSalt) {
        setLockReason('manual');
        setIsScreenLocked(true);
        try {
          window.sessionStorage.setItem(
            `${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`,
            'manual'
          );
        } catch {
          // Ignore storage errors
        }
        return;
      }

      if (!next.lockPinHash || !next.lockPinSalt) {
        setIsScreenLocked(false);
        try {
          window.sessionStorage.removeItem(`${SCREEN_LOCK_SESSION_PREFIX}${user.uid}`);
        } catch {
          // Ignore storage errors
        }
      }

      showNotice(
        mode === 'offline'
          ? 'Ekran kilidi ayarları oflayn yadda saxlanıldı'
          : next.lockPinHash
          ? 'Ekran kilidi ayarları yadda saxlanıldı'
          : 'Ekran kilidi ləğv edildi'
      );
    },
    [user, showNotice, buildStoreSettingsDoc]
  );

  // Automatic idle lock monitor (mousemove/keydown/touch/visibility wake-up)
  useEffect(() => {
    if (
      !isAuthorizedStoreUser ||
      !screenLock.lockEnabled ||
      !screenLock.lockPinHash ||
      !screenLock.lockPinSalt ||
      screenLock.lockTimeoutSeconds <= 0 ||
      isScreenLocked
    ) {
      return;
    }

    lastActivityRef.current = Date.now();
    const timeoutMs = screenLock.lockTimeoutSeconds * 1000;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        lockScreen('idle');
      }
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        checkIdle();
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'pointerdown',
      'wheel',
      'scroll',
    ];
    for (const evt of activityEvents) {
      window.addEventListener(evt, markActive, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(checkIdle, 1000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, markActive);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [
    isAuthorizedStoreUser,
    screenLock.lockEnabled,
    screenLock.lockPinHash,
    screenLock.lockPinSalt,
    screenLock.lockTimeoutSeconds,
    isScreenLocked,
    lockScreen,
  ]);

  const handleReprintSale = useCallback(
    (targetSale: SaleRecord) => {
      const grouped = targetSale.receiptNumber
        ? sales.filter((s) => s.receiptNumber === targetSale.receiptNumber)
        : [targetSale];
      const source = grouped.length > 0 ? grouped : [targetSale];
      const items: ReceiptLineItem[] = source.map((s) => ({
        productId: s.productId,
        productName: s.productName,
        barcode: s.barcode,
        quantity: s.quantity,
        unit: s.unit,
        unitPrice: s.unitPrice,
        discountAmount:
          typeof s.discountAmount === 'number' && s.discountAmount > 0
            ? s.discountAmount
            : undefined,
        lineTotal: Math.round(s.quantity * s.unitPrice * 100) / 100,
      }));
      const totalAmount =
        Math.round(source.reduce((sum, s) => sum + s.totalAmount, 0) * 100) / 100;
      const discountAmount =
        Math.round(source.reduce((sum, s) => sum + (s.discountAmount ?? 0), 0) * 100) /
        100;
      const subtotalAmount =
        Math.round(items.reduce((sum, i) => sum + i.lineTotal, 0) * 100) / 100;
      const issuedAt =
        targetSale.soldAt && typeof targetSale.soldAt.toDate === 'function'
          ? targetSale.soldAt.toDate()
          : new Date();
      const cashierEmail = targetSale.cashierEmail || user?.email || '';
      setReprintReceipt({
        receiptNumber:
          targetSale.receiptNumber || `CHK-${targetSale.id.slice(-6).toUpperCase()}`,
        issuedAt,
        cashierLabel: cashierEmail.split('@')[0] || 'Kassir',
        paymentMethod: targetSale.paymentMethod || 'cash',
        items,
        subtotalAmount: discountAmount > 0 ? subtotalAmount : undefined,
        discountAmount: discountAmount > 0 ? discountAmount : undefined,
        totalAmount,
      });
    },
    [sales, user]
  );

  const handleAddCategory = useCallback(
    async (name: string) => {
      if (!user) return;
      const cleanName = name.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
      if (!cleanName) return;
      const allCats = [...categories, ...storefrontSourceCategories];
      const alreadyExists = allCats.some(
        (c) => c.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (alreadyExists) return;

      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : isAdmin && storefrontMetaRef.current.ownerId
        ? storefrontMetaRef.current.ownerId
        : user.uid;

      const catId = makeSafeDocId('cat');
      const docPath = `categories/${catId}`;
      const mode = await runOfflineSafeWrite(
        () =>
          setDoc(doc(db, 'categories', catId), {
            name: cleanName,
            ownerId: targetOwnerId,
            createdAt: serverTimestamp(),
          }),
        OperationType.CREATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? `"${cleanName}" kateqoriyası oflayn əlavə edildi`
          : `"${cleanName}" kateqoriyası əlavə edildi`
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, categories, storefrontSourceCategories, showNotice]
  );

  const handleAddAuthorizedUser = useCallback(
    async (email: string, label?: string) => {
      if (!user || !isAdmin) return;
      const emailKey = email.trim().toLowerCase();
      const docPath = `authorized_users/${emailKey}`;
      const docData: Record<string, unknown> = {
        email: emailKey,
        addedBy: user.uid,
        createdAt: serverTimestamp(),
      };
      if (label) {
        docData.label = label;
      }
      try {
        await setDoc(doc(db, 'authorized_users', emailKey), docData);
        showNotice(`${emailKey} hesabına giriş icazəsi verildi`);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      }
    },
    [user, isAdmin, showNotice]
  );

  const handleCreateDebt = useCallback(
    async (payload: DebtFormPayload) => {
      if (!user) return;
      const totalAmount = Math.round(payload.totalAmount * 100) / 100;
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        throw new Error('Ümumi borc məbləği 0-dan böyük olmalıdır.');
      }
      const paidAmount = Math.min(
        totalAmount,
        Math.max(0, Math.round(payload.paidAmount * 100) / 100)
      );
      const debtId = makeSafeDocId('debt');
      const debtRef = doc(db, 'debts', debtId);
      const docPath = `debts/${debtId}`;

      const debtDoc: Record<string, unknown> = {
        direction: payload.direction,
        counterpartyName: payload.counterpartyName.trim().slice(0, 160),
        totalAmount,
        paidAmount,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payload.phone?.trim()) {
        debtDoc.phone = payload.phone.trim().slice(0, 40);
      }
      if (payload.referenceNo?.trim()) {
        debtDoc.referenceNo = payload.referenceNo.trim().slice(0, 40);
      }
      if (payload.dueDate?.trim()) {
        debtDoc.dueDate = payload.dueDate.trim().slice(0, 10);
      }
      if (payload.notes?.trim()) {
        debtDoc.notes = payload.notes.trim().slice(0, 500);
      }

      const batch = writeBatch(db);
      batch.set(debtRef, debtDoc);

      const initTxId = makeSafeDocId('dtx');
      const initTxDoc: Record<string, unknown> = {
        debtId,
        ownerId: user.uid,
        type: 'initial',
        amount: totalAmount,
        createdAt: serverTimestamp(),
      };
      if (payload.notes?.trim()) {
        initTxDoc.note = payload.notes.trim().slice(0, 200);
      }
      batch.set(doc(db, 'debts', debtId, 'payments', initTxId), initTxDoc);

      if (paidAmount > 0) {
        const payTxId = makeSafeDocId('dtx');
        batch.set(doc(db, 'debts', debtId, 'payments', payTxId), {
          debtId,
          ownerId: user.uid,
          type: 'payment',
          amount: paidAmount,
          note: 'İlkin ödəniş',
          createdAt: serverTimestamp(),
        });
      }

      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.CREATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? 'Borc qeydi oflayn əlavə edildi'
          : payload.direction === 'receivable'
          ? 'Borclu qeydi əlavə edildi'
          : 'Şirkət borcu əlavə edildi'
      );
    },
    [user, showNotice]
  );

  const handleUpdateDebt = useCallback(
    async (debtId: string, payload: Omit<DebtFormPayload, 'direction'>) => {
      if (!user) return;
      const totalAmount = Math.round(payload.totalAmount * 100) / 100;
      if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
        throw new Error('Ümumi borc məbləği 0-dan böyük olmalıdır.');
      }
      const paidAmount = Math.min(
        totalAmount,
        Math.max(0, Math.round(payload.paidAmount * 100) / 100)
      );
      const docPath = `debts/${debtId}`;
      const updateData: Record<string, FieldValue | string | number> = {
        counterpartyName: payload.counterpartyName.trim().slice(0, 160),
        totalAmount,
        paidAmount,
        phone: payload.phone?.trim() ? payload.phone.trim().slice(0, 40) : deleteField(),
        referenceNo: payload.referenceNo?.trim()
          ? payload.referenceNo.trim().slice(0, 40)
          : deleteField(),
        dueDate: payload.dueDate?.trim()
          ? payload.dueDate.trim().slice(0, 10)
          : deleteField(),
        notes: payload.notes?.trim() ? payload.notes.trim().slice(0, 500) : deleteField(),
        updatedAt: serverTimestamp(),
      };

      const mode = await runOfflineSafeWrite(
        () => updateDoc(doc(db, 'debts', debtId), updateData),
        OperationType.UPDATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? 'Borc məlumatı oflayn yeniləndi'
          : 'Borc məlumatı yeniləndi'
      );
    },
    [user, showNotice]
  );

  const handleRecordDebtTransaction = useCallback(
    async (
      debt: DebtRecord,
      type: 'payment' | 'charge',
      amount: number,
      note?: string
    ) => {
      if (!user) return;
      const cleanAmount = Math.round(amount * 100) / 100;
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        throw new Error('Məbləğ 0-dan böyük olmalıdır.');
      }

      const remaining = Math.max(
        0,
        Math.round((debt.totalAmount - debt.paidAmount) * 100) / 100
      );
      let nextTotal = debt.totalAmount;
      let nextPaid = debt.paidAmount;

      if (type === 'payment') {
        if (cleanAmount > remaining) {
          throw new Error(
            `Ödəniş qalıq borcdan (${remaining.toFixed(2)} ₼) çox ola bilməz.`
          );
        }
        nextPaid = Math.min(
          nextTotal,
          Math.round((debt.paidAmount + cleanAmount) * 100) / 100
        );
      } else {
        nextTotal = Math.round((debt.totalAmount + cleanAmount) * 100) / 100;
      }

      const debtRef = doc(db, 'debts', debt.id);
      const txId = makeSafeDocId('dtx');
      const txRef = doc(db, 'debts', debt.id, 'payments', txId);
      const txDoc: Record<string, unknown> = {
        debtId: debt.id,
        ownerId: user.uid,
        type,
        amount: cleanAmount,
        createdAt: serverTimestamp(),
      };
      if (note?.trim()) {
        txDoc.note = note.trim().slice(0, 200);
      }

      const batch = writeBatch(db);
      batch.update(debtRef, {
        totalAmount: nextTotal,
        paidAmount: nextPaid,
        updatedAt: serverTimestamp(),
      });
      batch.set(txRef, txDoc);

      const docPath = `debts/${debt.id}/payments/${txId}`;
      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.WRITE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? type === 'payment'
            ? 'Ödəniş oflayn qeydə alındı'
            : 'Borc artımı oflayn qeydə alındı'
          : type === 'payment'
          ? `${debt.counterpartyName}: ${cleanAmount.toFixed(2)} ₼ ödəniş qeydə alındı`
          : `${debt.counterpartyName}: ${cleanAmount.toFixed(2)} ₼ əlavə borc yazıldı`
      );
    },
    [user, showNotice]
  );

  const handleSubscribeDebtHistory = useCallback(
    (debtId: string, onUpdate: (items: DebtTransaction[]) => void) => {
      if (!user) {
        onUpdate([]);
        return () => {};
      }
      const txPath = `debts/${debtId}/payments`;
      const txQuery = query(
        collection(db, 'debts', debtId, 'payments'),
        where('ownerId', '==', user.uid)
      );
      return onSnapshot(
        txQuery,
        (snapshot) => {
          const list: DebtTransaction[] = snapshot.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              debtId: String(data.debtId || debtId),
              ownerId: String(data.ownerId || ''),
              type:
                data.type === 'initial' || data.type === 'charge'
                  ? data.type
                  : 'payment',
              amount: typeof data.amount === 'number' ? data.amount : 0,
              note:
                typeof data.note === 'string' && data.note ? data.note : undefined,
              createdAt: data.createdAt || null,
            };
          });
          list.sort((a, b) => {
            const aMs = a.createdAt?.toMillis?.() ?? 0;
            const bMs = b.createdAt?.toMillis?.() ?? 0;
            if (aMs !== bMs) return bMs - aMs;
            return b.id.localeCompare(a.id);
          });
          onUpdate(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, txPath);
        }
      );
    },
    [user]
  );

  const handleSaveStocktake = useCallback(
    async (payload: SaveStocktakePayload) => {
      if (!user) return;
      if (payload.items.length === 0) {
        throw new Error('Yadda saxlamaq üçün ən azı 1 məhsul sayılmalıdır.');
      }

      const stocktakeId = makeSafeDocId('st');
      const stocktakeRef = doc(db, 'stocktakes', stocktakeId);
      const docPath = `stocktakes/${stocktakeId}`;
      const productMap = new Map(productsRef.current.map((p) => [p.id, p]));

      let matchedCount = 0;
      let shortageCount = 0;
      let surplusCount = 0;
      let shortageUnits = 0;
      let surplusUnits = 0;
      let shortageValue = 0;
      let surplusValue = 0;

      const preparedItems = payload.items.map((item) => {
        const liveProduct = productMap.get(item.productId);
        const systemQty = Math.max(0, Math.round(item.systemQty * 100) / 100);
        const countedQty = Math.max(0, Math.round(item.countedQty * 100) / 100);
        const diffQty = Math.round((countedQty - systemQty) * 100) / 100;
        const unitPrice = Math.max(0, Math.round(item.unitPrice * 100) / 100);
        const unitCost =
          typeof item.unitCost === 'number' &&
          !Number.isNaN(item.unitCost) &&
          item.unitCost >= 0
            ? Math.round(item.unitCost * 100) / 100
            : undefined;
        const diffValue = Math.round(diffQty * unitPrice * 100) / 100;

        if (Math.abs(diffQty) < 0.001) {
          matchedCount += 1;
        } else if (diffQty < 0) {
          shortageCount += 1;
          shortageUnits += Math.abs(diffQty);
          shortageValue += Math.abs(diffValue);
        } else {
          surplusCount += 1;
          surplusUnits += diffQty;
          surplusValue += diffValue;
        }

        const safeBarcode = (item.barcode.trim() || item.productId).slice(0, 64);

        return {
          item,
          liveProduct,
          systemQty,
          countedQty,
          diffQty,
          unitPrice,
          unitCost,
          diffValue,
          safeBarcode,
          shouldUpdateProduct: Boolean(
            payload.applyToInventory &&
              liveProduct &&
              (liveProduct.ownerId === user.uid || isAdmin) &&
              Math.abs(diffQty) >= 0.001
          ),
        };
      });

      shortageUnits = Math.round(shortageUnits * 100) / 100;
      surplusUnits = Math.round(surplusUnits * 100) / 100;
      shortageValue = Math.round(shortageValue * 100) / 100;
      surplusValue = Math.round(surplusValue * 100) / 100;

      const cleanTitle =
        (payload.title.trim() || 'Anbar Sayımı').slice(0, STOCKTAKE_LIMITS.TITLE_MAX);
      const cleanNotes = payload.notes?.trim().slice(0, STOCKTAKE_LIMITS.NOTES_MAX);
      const cashierEmail = (user.email || '').trim().slice(0, 160);

      const parentPayload: Record<string, unknown> = {
        title: cleanTitle,
        scope: payload.scope,
        appliedToInventory: Boolean(payload.applyToInventory),
        countedProductCount: preparedItems.length,
        matchedCount,
        shortageCount,
        surplusCount,
        shortageUnits,
        surplusUnits,
        shortageValue,
        surplusValue,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanNotes) parentPayload.notes = cleanNotes;
      if (cashierEmail) parentPayload.createdByEmail = cashierEmail;

      const MAX_OPS_PER_BATCH = 420;
      type ChunkItem = (typeof preparedItems)[number];
      const chunks: ChunkItem[][] = [];
      let currentChunk: ChunkItem[] = [];
      let currentOps = 1; // Reserve 1 op for parent create/update in each batch

      for (const entry of preparedItems) {
        const opsNeeded = entry.shouldUpdateProduct ? 2 : 1;
        if (currentChunk.length > 0 && currentOps + opsNeeded > MAX_OPS_PER_BATCH) {
          chunks.push(currentChunk);
          currentChunk = [];
          currentOps = 1;
        }
        currentChunk.push(entry);
        currentOps += opsNeeded;
      }
      if (currentChunk.length > 0) {
        chunks.push(currentChunk);
      }

      let finalMode: 'online' | 'offline' = 'online';
      for (let c = 0; c < chunks.length; c++) {
        const chunk = chunks[c];
        const batch = writeBatch(db);
        if (c === 0) {
          batch.set(stocktakeRef, parentPayload);
        } else {
          batch.update(stocktakeRef, {
            updatedAt: serverTimestamp(),
          });
        }

        for (const entry of chunk) {
          const itemId = makeSafeDocId('sti');
          const itemDoc: Record<string, unknown> = {
            stocktakeId,
            ownerId: user.uid,
            productId: entry.item.productId,
            productName: entry.item.productName.slice(0, 160),
            barcode: entry.safeBarcode,
            category: entry.item.category.slice(0, 64),
            unit: entry.item.unit.slice(0, 24),
            systemQty: entry.systemQty,
            countedQty: entry.countedQty,
            diffQty: entry.diffQty,
            unitPrice: entry.unitPrice,
            diffValue: entry.diffValue,
            createdAt: serverTimestamp(),
          };
          if (typeof entry.unitCost === 'number') {
            itemDoc.unitCost = entry.unitCost;
          }
          batch.set(doc(db, 'stocktakes', stocktakeId, 'items', itemId), itemDoc);

          if (entry.shouldUpdateProduct) {
            batch.update(doc(db, 'products', entry.item.productId), {
              quantity: entry.countedQty,
              updatedAt: serverTimestamp(),
            });
          }
        }

        const mode = await runOfflineSafeWrite(
          () => batch.commit(),
          c === 0 ? OperationType.CREATE : OperationType.WRITE,
          docPath
        );
        if (mode === 'offline') finalMode = 'offline';
      }

      if (payload.applyToInventory && (isStorefrontCatalogOwner || isAdmin)) {
        const updatedProducts = preparedItems
          .filter((entry) => entry.shouldUpdateProduct && entry.liveProduct)
          .map((entry) => ({
            ...entry.liveProduct!,
            quantity: entry.countedQty,
          }));
        if (updatedProducts.length > 0) {
          const syncOwnerUid = isStorefrontCatalogOwner
            ? user.uid
            : storefrontMetaRef.current.ownerId || user.uid;
          void syncProductsToPublicCatalog(
            updatedProducts,
            publicProductsRef.current,
            syncOwnerUid,
            false,
            STOREFRONT_OWNER_EMAIL
          ).catch((err) => {
            console.error('Public catalog stocktake sync error:', err);
          });
        }
      }

      showNotice(
        finalMode === 'offline'
          ? 'Sayım oflayn yadda saxlanıldı (internet gələndə sinxronlaşacaq)'
          : payload.applyToInventory
          ? `Sayım tamamlandı və anbar qalıqları yeniləndi (${preparedItems.length} çeşid)`
          : `Sayım aktı yadda saxlanıldı (${preparedItems.length} çeşid)`
      );
    },
    [user, isAdmin, isStorefrontCatalogOwner, showNotice, syncProductsToPublicCatalog]
  );

  const handleSyncAllToStorefront = useCallback(async () => {
    if (!user) return;
    if (isStorefrontCatalogOwner) {
      await upsertStorefrontMetaOwnership(user.uid, STOREFRONT_OWNER_EMAIL);
      const stalePublic = publicProductsRef.current.filter(
        (pub) => !productsRef.current.some((src) => src.id === pub.id)
      );
      const CHUNK_SIZE = 50;
      for (let i = 0; i < stalePublic.length; i += CHUNK_SIZE) {
        const slice = stalePublic.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          batch.delete(doc(db, 'public_products', item.id));
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.DELETE,
          'public_products:cleanup',
          10000
        );
      }
      const updatedCount = await syncProductsToPublicCatalog(
        productsRef.current,
        publicProductsRef.current.filter((pub) =>
          productsRef.current.some((src) => src.id === pub.id)
        ),
        user.uid,
        false,
        STOREFRONT_OWNER_EMAIL
      );
      showNotice(
        `Sayt kataloqu tam sinxronlaşdırıldı (${updatedCount} yenilənən, ${stalePublic.length} silinən)`
      );
      return;
    }
    if (isAdmin) {
      const result = await syncTargetAdminCatalogAsSuperAdmin(false);
      let extraUpdated = 0;
      const ownExtra = productsRef.current.filter(
        (prod) => !storefrontSourceProductsRef.current?.some((s) => s.id === prod.id)
      );
      if (ownExtra.length > 0) {
        if (!result.found && !storefrontMetaRef.current.ownerId) {
          await upsertStorefrontMetaOwnership(user.uid, user.email || OWNER_EMAIL);
        }
        const extraOwnerUid =
          storefrontMetaRef.current.ownerId || user.uid;
        extraUpdated = await syncProductsToPublicCatalog(
          ownExtra,
          publicProductsRef.current.filter((p) => p.ownerId === extraOwnerUid),
          extraOwnerUid,
          false,
          storefrontMetaRef.current.ownerEmail || STOREFRONT_OWNER_EMAIL
        );
      }
      if (!result.found && extraUpdated === 0) {
        showNotice(`${STOREFRONT_OWNER_EMAIL} bazasında hələ məhsul tapılmadı`);
        return;
      }
      showNotice(
        `Sayt kataloqu sinxronlaşdırıldı (${result.updatedCount + extraUpdated} məhsul)`
      );
    }
  }, [
    user,
    isAdmin,
    isStorefrontCatalogOwner,
    showNotice,
    upsertStorefrontMetaOwnership,
    syncProductsToPublicCatalog,
    syncTargetAdminCatalogAsSuperAdmin,
  ]);

  const handleSaveStorefrontMeta = useCallback(
    async (next: Omit<StorefrontMeta, 'ownerId' | 'updatedAt'>) => {
      if (!user) return;
      const effectiveOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        {
          ...next,
          ownerId: effectiveOwnerId,
          ownerEmail: STOREFRONT_OWNER_EMAIL.toLowerCase(),
        },
        effectiveOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      const mode = await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice(
        mode === 'offline'
          ? 'Sayt ayarları oflayn yadda saxlanıldı'
          : 'Mağaza və çatdırılma ayarları yeniləndi'
      );
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleTogglePublicProductVisibility = useCallback(
    async (product: Product, nextVisible: boolean) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : product.ownerId || storefrontMetaRef.current.ownerId || user.uid;
      const mode = await runOfflineSafeWrite(
        () =>
          setDoc(
            doc(db, 'public_products', product.id),
            buildPublicProductPayload(
              product,
              nextVisible,
              targetOwnerId,
              STOREFRONT_OWNER_EMAIL
            )
          ),
        OperationType.WRITE,
        `public_products/${product.id}`
      );
      showNotice(
        mode === 'offline'
          ? 'Sayt görünürlüyü oflayn yeniləndi'
          : nextVisible
          ? `"${product.name}" saytda aktiv edildi`
          : `"${product.name}" saytdan gizlədildi`
      );
    },
    [user, isStorefrontCatalogOwner, showNotice]
  );

  const handleUpdatePublicOrderStatus = useCallback(
    async (orderId: string, status: PublicOrderStatus) => {
      if (!user) return;
      const STOCK_ACTIVE_STATUSES: PublicOrderStatus[] = [
        'confirmed',
        'preparing',
        'shipping',
        'completed',
      ];
      const orderRef = doc(db, 'public_orders', orderId);

      try {
        const txResult = await runTransaction(db, async (transaction) => {
          const orderSnap = await transaction.get(orderRef);
          if (!orderSnap.exists()) {
            throw new Error('Sifariş tapılmadı.');
          }
          const orderData = orderSnap.data() as Record<string, unknown>;
          const prevDeducted = Boolean(orderData.stockDeducted);
          const shouldDeduct =
            !prevDeducted && STOCK_ACTIVE_STATUSES.includes(status);
          const shouldRestore = prevDeducted && status === 'cancelled';

          const rawItems = Array.isArray(orderData.items)
            ? (orderData.items as Array<Record<string, unknown>>)
            : [];
          const promoCode =
            typeof orderData.promoCode === 'string' && orderData.promoCode.trim()
              ? orderData.promoCode.trim().toUpperCase()
              : '';

          // Read all referenced products & promo before any writes
          const itemReads =
            shouldDeduct || shouldRestore
              ? await Promise.all(
                  rawItems
                    .filter((it) => typeof it.productId === 'string' && it.productId)
                    .map(async (it) => {
                      const productId = String(it.productId);
                      const qty =
                        typeof it.quantity === 'number' && it.quantity > 0
                          ? it.quantity
                          : 0;
                      const prodRef = doc(db, 'products', productId);
                      const pubRef = doc(db, 'public_products', productId);
                      const [prodSnap, pubSnap] = await Promise.all([
                        transaction.get(prodRef),
                        transaction.get(pubRef),
                      ]);
                      return { productId, qty, prodRef, pubRef, prodSnap, pubSnap };
                    })
                )
              : [];

          const promoRef =
            shouldDeduct && promoCode && PROMO_CODE_PATTERN.test(promoCode)
              ? doc(db, 'promo_codes', promoCode)
              : null;
          const promoSnap = promoRef ? await transaction.get(promoRef) : null;

          const nextDeducted = shouldDeduct
            ? true
            : shouldRestore
            ? false
            : prevDeducted;

          transaction.update(orderRef, {
            status,
            stockDeducted: nextDeducted,
            updatedAt: serverTimestamp(),
          });

          let touchedCount = 0;
          if (shouldDeduct || shouldRestore) {
            for (const entry of itemReads) {
              if (!entry.prodSnap.exists() || entry.qty <= 0) continue;
              const pData = entry.prodSnap.data() as Record<string, unknown>;
              const currentQty =
                typeof pData.quantity === 'number' ? pData.quantity : 0;
              const delta = shouldDeduct ? -entry.qty : entry.qty;
              const nextQty = Math.max(
                0,
                Math.round((currentQty + delta) * 100) / 100
              );

              transaction.update(entry.prodRef, {
                quantity: nextQty,
                updatedAt: serverTimestamp(),
              });

              if (entry.pubSnap.exists()) {
                const pubData = entry.pubSnap.data() as Record<string, unknown>;
                const mapped = mapFirestoreProductDoc(entry.productId, pData);
                const visible =
                  typeof pubData.visible === 'boolean' ? pubData.visible : true;
                transaction.set(
                  entry.pubRef,
                  buildPublicProductPayload(
                    { ...mapped, quantity: nextQty },
                    visible,
                    mapped.ownerId || String(orderData.storeOwnerId || user.uid),
                    STOREFRONT_OWNER_EMAIL
                  )
                );
              }
              touchedCount += 1;
            }
          }

          if (shouldDeduct && promoRef && promoSnap && promoSnap.exists()) {
            const curUsed =
              typeof promoSnap.data()?.usedCount === 'number'
                ? promoSnap.data().usedCount
                : 0;
            transaction.update(promoRef, {
              usedCount: curUsed + 1,
              updatedAt: serverTimestamp(),
            });
          }

          return { shouldDeduct, shouldRestore, touchedCount };
        });

        if (txResult.shouldDeduct && txResult.touchedCount > 0) {
          showNotice(
            `Sifariş statusu yeniləndi · ${txResult.touchedCount} məhsulun anbar qalığı çıxıldı`
          );
        } else if (txResult.shouldRestore && txResult.touchedCount > 0) {
          showNotice(
            `Sifariş ləğv edildi · ${txResult.touchedCount} məhsul anbara geri qaytarıldı`
          );
        } else {
          showNotice('Sifariş statusu yeniləndi');
        }
      } catch (error) {
        if (isNetworkOrOfflineError(error)) {
          await runOfflineSafeWrite(
            () =>
              updateDoc(orderRef, {
                status,
                updatedAt: serverTimestamp(),
              }),
            OperationType.UPDATE,
            `public_orders/${orderId}`
          );
          showNotice('Sifariş statusu oflayn yeniləndi');
          return;
        }
        handleFirestoreError(error, OperationType.UPDATE, `public_orders/${orderId}`);
      }
    },
    [user, showNotice]
  );

  const handleRenameCategory = useCallback(
    async (categoryItem: CategoryItem | null, oldName: string, newName: string) => {
      if (!user) return;
      const cleanOld = oldName.trim();
      const cleanNew = newName.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
      if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : categoryItem?.ownerId || storefrontMetaRef.current.ownerId || user.uid;

      if (categoryItem) {
        await runOfflineSafeWrite(
          () =>
            updateDoc(doc(db, 'categories', categoryItem.id), {
              name: cleanNew,
              updatedAt: serverTimestamp(),
            }),
          OperationType.UPDATE,
          `categories/${categoryItem.id}`
        );
      } else {
        const catId = makeSafeDocId('cat');
        await runOfflineSafeWrite(
          () =>
            setDoc(doc(db, 'categories', catId), {
              name: cleanNew,
              ownerId: targetOwnerId,
              createdAt: serverTimestamp(),
            }),
          OperationType.CREATE,
          `categories/${catId}`
        );
      }

      // Rename category across products & public_products
      const allProds = [
        ...productsRef.current,
        ...(storefrontSourceProductsRef.current ?? []),
      ];
      const uniqueById = new Map<string, Product>();
      for (const p of allProds) {
        if (!uniqueById.has(p.id) && p.category === cleanOld) {
          uniqueById.set(p.id, p);
        }
      }
      const matchingProds = Array.from(uniqueById.values());
      const CHUNK_SIZE = 8;
      for (let i = 0; i < matchingProds.length; i += CHUNK_SIZE) {
        const slice = matchingProds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const prod of slice) {
          batch.update(doc(db, 'products', prod.id), {
            category: cleanNew,
            updatedAt: serverTimestamp(),
          });
          const pub = publicProductsRef.current.find((p) => p.id === prod.id);
          if (pub || isStorefrontCatalogOwner || isAdmin) {
            batch.set(
              doc(db, 'public_products', prod.id),
              buildPublicProductPayload(
                { ...prod, category: cleanNew },
                pub ? pub.visible : true,
                prod.ownerId || targetOwnerId,
                STOREFRONT_OWNER_EMAIL
              )
            );
          }
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.UPDATE,
          'products:rename_category',
          10000
        );
      }

      const curOrder = storefrontMetaRef.current.storefrontCategories ?? [];
      if (curOrder.some((c) => c.name === cleanOld)) {
        const nextOrder = curOrder.map((c) =>
          c.name === cleanOld ? { ...c, name: cleanNew } : c
        );
        const metaPayload = buildStorefrontMetaPayload(
          { storefrontCategories: nextOrder },
          targetOwnerId,
          STOREFRONT_OWNER_EMAIL
        );
        await runOfflineSafeWrite(
          () => setDoc(doc(db, 'storefront_meta', 'main'), metaPayload),
          OperationType.WRITE,
          'storefront_meta/main'
        );
      }

      showNotice(`"${cleanOld}" kateqoriyası "${cleanNew}" adına dəyişdirildi`);
    },
    [user, isAdmin, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleUpdateCategorySubCategories = useCallback(
    async (
      categoryItem: CategoryItem | null,
      categoryName: string,
      subCategories: string[]
    ) => {
      if (!user) return;
      const cleanCat = categoryName.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
      if (!cleanCat) return;
      const cleanSubs = Array.from(
        new Set(
          subCategories
            .map((s) => s.trim().slice(0, FIELD_LIMITS.SUBCATEGORY_MAX))
            .filter(Boolean)
        )
      ).slice(0, 30);

      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : categoryItem?.ownerId || storefrontMetaRef.current.ownerId || user.uid;

      if (categoryItem) {
        await runOfflineSafeWrite(
          () =>
            updateDoc(doc(db, 'categories', categoryItem.id), {
              subCategories: cleanSubs,
              updatedAt: serverTimestamp(),
            }),
          OperationType.UPDATE,
          `categories/${categoryItem.id}`
        );
      } else {
        const catId = makeSafeDocId('cat');
        await runOfflineSafeWrite(
          () =>
            setDoc(doc(db, 'categories', catId), {
              name: cleanCat,
              subCategories: cleanSubs,
              ownerId: targetOwnerId,
              createdAt: serverTimestamp(),
            }),
          OperationType.CREATE,
          `categories/${catId}`
        );
      }

      const curList = [...(storefrontMetaRef.current.storefrontCategories ?? [])];
      const existingIdx = curList.findIndex(
        (c) => c.name.toLowerCase() === cleanCat.toLowerCase()
      );
      if (existingIdx >= 0) {
        curList[existingIdx] = { name: curList[existingIdx].name, subCategories: cleanSubs };
      } else {
        curList.push({ name: cleanCat, subCategories: cleanSubs });
      }
      const metaPayload = buildStorefrontMetaPayload(
        { storefrontCategories: curList },
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), metaPayload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice(`"${cleanCat}" alt-kateqoriyaları yeniləndi`);
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleSaveStorefrontCategoriesOrder = useCallback(
    async (ordered: StorefrontCategoryConfig[]) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        { storefrontCategories: ordered },
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );

      // Update sortOrder on matching category docs
      const mergedCats = [...categories, ...storefrontSourceCategories];
      const byName = new Map(mergedCats.map((c) => [c.name.toLowerCase(), c]));
      const batch = writeBatch(db);
      let hasUpdates = false;
      ordered.forEach((entry, idx) => {
        const docItem = byName.get(entry.name.toLowerCase());
        if (docItem) {
          batch.update(doc(db, 'categories', docItem.id), {
            sortOrder: idx,
            updatedAt: serverTimestamp(),
          });
          hasUpdates = true;
        }
      });
      if (hasUpdates) {
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.UPDATE,
          'categories:reorder'
        );
      }
      showNotice('Kateqoriya sıralaması yadda saxlanıldı');
    },
    [
      user,
      isStorefrontCatalogOwner,
      categories,
      storefrontSourceCategories,
      buildStorefrontMetaPayload,
      showNotice,
    ]
  );

  const handleSaveManagedBrands = useCallback(
    async (brands: string[]) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        { brands },
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice('Brend siyahısı yadda saxlanıldı');
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleSavePromoCode = useCallback(
    async (input: {
      code: string;
      label: string;
      percent: number;
      minSubtotal: number;
      expiresAt?: string;
      usageLimit?: number;
      active: boolean;
    }) => {
      if (!user) return;
      const codeId = normalizePromoCodeInput(input.code);
      if (codeId.length < 2 || !PROMO_CODE_PATTERN.test(codeId)) {
        throw new Error('Promo-kod ən azı 2 simvoldan (A-Z, 0-9, _ və -) ibarət olmalıdır.');
      }
      const cleanLabel = input.label.trim().slice(0, 120) || codeId;
      const percent = Math.min(90, Math.max(1, Math.round(input.percent)));
      const minSubtotal = Math.max(0, Math.round(input.minSubtotal * 100) / 100);
      const promoRef = doc(db, 'promo_codes', codeId);
      const existingSnap = await getDoc(promoRef);

      if (existingSnap.exists()) {
        const updateData: Record<string, FieldValue | string | number | boolean> = {
          label: cleanLabel,
          percent,
          minSubtotal,
          active: Boolean(input.active),
          expiresAt: input.expiresAt?.trim()
            ? input.expiresAt.trim().slice(0, 10)
            : deleteField(),
          usageLimit:
            typeof input.usageLimit === 'number' && input.usageLimit > 0
              ? Math.round(input.usageLimit)
              : deleteField(),
          updatedAt: serverTimestamp(),
        };
        await runOfflineSafeWrite(
          () => updateDoc(promoRef, updateData),
          OperationType.UPDATE,
          `promo_codes/${codeId}`
        );
        showNotice(`"${codeId}" promo-kodu yeniləndi`);
      } else {
        const createData: Record<string, unknown> = {
          code: codeId,
          label: cleanLabel,
          percent,
          minSubtotal,
          usedCount: 0,
          active: Boolean(input.active),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (input.expiresAt?.trim()) {
          createData.expiresAt = input.expiresAt.trim().slice(0, 10);
        }
        if (typeof input.usageLimit === 'number' && input.usageLimit > 0) {
          createData.usageLimit = Math.round(input.usageLimit);
        }
        await runOfflineSafeWrite(
          () => setDoc(promoRef, createData),
          OperationType.CREATE,
          `promo_codes/${codeId}`
        );
        showNotice(`"${codeId}" promo-kodu yaradıldı`);
      }
    },
    [user, showNotice]
  );

  const handleTogglePromoCodeActive = useCallback(
    async (promo: PromoCodeRecord) => {
      if (!user) return;
      const nextActive = !promo.active;
      await runOfflineSafeWrite(
        () =>
          updateDoc(doc(db, 'promo_codes', promo.id), {
            active: nextActive,
            updatedAt: serverTimestamp(),
          }),
        OperationType.UPDATE,
        `promo_codes/${promo.id}`
      );
      showNotice(
        nextActive
          ? `"${promo.code}" promo-kodu aktiv edildi`
          : `"${promo.code}" promo-kodu dayandırıldı`
      );
    },
    [user, showNotice]
  );

  const handleDeletePromoCode = useCallback(
    async (codeId: string) => {
      if (!user) return;
      await runOfflineSafeWrite(
        () => deleteDoc(doc(db, 'promo_codes', codeId)),
        OperationType.DELETE,
        `promo_codes/${codeId}`
      );
      showNotice(`"${codeId}" promo-kodu silindi`);
    },
    [user, showNotice]
  );

  const handleSavePromoBanner = useCallback(
    async (banner: {
      promoBannerEnabled: boolean;
      promoBannerBadge: string;
      promoBannerText: string;
      promoBannerLink: string;
    }) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        banner,
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice('Sayt elan banneri yeniləndi');
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleToggleNewYearTheme = useCallback(
    async (enabled: boolean) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        {
          newYearThemeEnabled: enabled,
          ownerId: targetOwnerId,
          ownerEmail: STOREFRONT_OWNER_EMAIL.toLowerCase(),
        },
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice(
        enabled
          ? 'Yeni İl atmosferi aktivləşdirildi'
          : 'Yeni İl atmosferi söndürüldü'
      );
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleSaveUserNotice = useCallback(
    async (notice: {
      userNoticeEnabled: boolean;
      userNoticeBadge: string;
      userNoticeTitle: string;
      userNoticeMessage: string;
      userNoticeHighlight: string;
      userNoticeCtaLabel: string;
      userNoticeCtaTarget: string;
      userNoticeRevision: number;
    }) => {
      if (!user) return;
      const targetOwnerId = isStorefrontCatalogOwner
        ? user.uid
        : storefrontMetaRef.current.ownerId || user.uid;
      const payload = buildStorefrontMetaPayload(
        {
          ...notice,
          ownerId: targetOwnerId,
          ownerEmail: STOREFRONT_OWNER_EMAIL.toLowerCase(),
        },
        targetOwnerId,
        STOREFRONT_OWNER_EMAIL
      );
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice('İstifadəçi bildirişi yadda saxlanıldı');
    },
    [user, isStorefrontCatalogOwner, buildStorefrontMetaPayload, showNotice]
  );

  const handleSeedStarterStorefront = useCallback(async () => {
    if (!user) return;
    if (!isStorefrontCatalogOwner) {
      showNotice(
        `Sayta məhsul əlavə etmək üçün ${STOREFRONT_OWNER_EMAIL} hesabı aktiv olmalıdır`
      );
      return;
    }
    const existingBarcodes = new Set(
      productsRef.current.map((p) => p.barcode.trim().toLowerCase())
    );
    const missingSeeds = STARTER_B2B_CATALOG_SEEDS.filter(
      (seed) => !existingBarcodes.has(seed.barcode.trim().toLowerCase())
    );
    if (missingSeeds.length === 0) {
      showNotice('Bütün başlanğıc B2C/B2B məhsulları artıq anbarda mövcuddur');
      return;
    }

    const batch = writeBatch(db);
    if (
      !storefrontMetaRef.current.ownerId ||
      storefrontMetaRef.current.ownerId !== user.uid ||
      storefrontMetaRef.current.ownerEmail?.toLowerCase() !==
        STOREFRONT_OWNER_EMAIL.toLowerCase()
    ) {
      const rs = receiptSettingsRef.current;
      const seedMeta: Record<string, unknown> = {
        storeName: (rs.storeName || DEFAULT_STOREFRONT_META.storeName).slice(
          0,
          STOREFRONT_LIMITS.STORE_NAME_MAX
        ),
        subtitle: DEFAULT_STOREFRONT_META.subtitle,
        heroHeadline: DEFAULT_STOREFRONT_META.heroHeadline,
        heroSubtext: DEFAULT_STOREFRONT_META.heroSubtext,
        workingHours: DEFAULT_STOREFRONT_META.workingHours,
        showOutOfStock: false,
        ownerId: user.uid,
        ownerEmail: STOREFRONT_OWNER_EMAIL.toLowerCase(),
        updatedAt: serverTimestamp(),
      };
      if (rs.address?.trim()) {
        seedMeta.address = rs.address.trim().slice(0, STOREFRONT_LIMITS.ADDRESS_MAX);
      }
      if (rs.phone?.trim()) {
        seedMeta.phone = rs.phone.trim().slice(0, STOREFRONT_LIMITS.PHONE_MAX);
      }
      batch.set(doc(db, 'storefront_meta', 'main'), seedMeta);
    }

    for (const seed of missingSeeds) {
      const productId = makeSafeDocId('prod');
      const docData: Record<string, unknown> = {
        name: seed.name,
        barcode: seed.barcode,
        barcodeFormat: 'SKU',
        category: seed.category,
        subCategory: seed.subCategory,
        brand: seed.brand,
        usageScope: seed.usageScope,
        quantity: seed.quantity,
        unit: seed.unit,
        purchasePrice: seed.purchasePrice,
        salePrice: seed.salePrice,
        minStock: 10,
        wholesalePrice: seed.wholesalePrice,
        wholesaleMinQty: seed.wholesaleMinQty,
        bulkPrice: seed.bulkPrice,
        dimensions: seed.dimensions,
        color: seed.color,
        packSize: seed.packSize,
        originCountry: seed.originCountry,
        shelfLocation: seed.shelfLocation,
        notes: seed.notes,
        icon: seed.icon,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof seed.compareAtPrice === 'number') {
        docData.compareAtPrice = seed.compareAtPrice;
      }
      if (seed.isBestSeller) docData.isBestSeller = true;
      if (seed.isNewArrival) docData.isNewArrival = true;
      if (seed.isBundle) docData.isBundle = true;

      batch.set(doc(db, 'products', productId), docData);
      batch.set(
        doc(db, 'public_products', productId),
        buildPublicProductPayload(
          {
            id: productId,
            ...seed,
          },
          true,
          user.uid,
          STOREFRONT_OWNER_EMAIL
        )
      );
    }

    await runOfflineSafeWrite(
      () => batch.commit(),
      OperationType.CREATE,
      'products:starter_seed'
    );
    showNotice(
      `${missingSeeds.length} ədəd B2C/B2B məktəb və ofis məhsulu kataloqa əlavə edildi`
    );
  }, [user, isStorefrontCatalogOwner, showNotice]);

  const handleFetchStocktakeItems = useCallback(
    async (stocktakeId: string): Promise<StocktakeItemRecord[]> => {
      if (!user) return [];
      const itemsPath = `stocktakes/${stocktakeId}/items`;
      try {
        const itemsQuery = isAdmin
          ? collection(db, 'stocktakes', stocktakeId, 'items')
          : query(
              collection(db, 'stocktakes', stocktakeId, 'items'),
              where('ownerId', '==', user.uid)
            );
        const snap = await getDocs(itemsQuery);
        const list: StocktakeItemRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            stocktakeId: String(data.stocktakeId || stocktakeId),
            ownerId: String(data.ownerId || ''),
            productId: String(data.productId || ''),
            productName: String(data.productName || ''),
            barcode: String(data.barcode || ''),
            category: String(data.category || 'Digər'),
            unit: String(data.unit || 'ədəd'),
            systemQty: typeof data.systemQty === 'number' ? data.systemQty : 0,
            countedQty: typeof data.countedQty === 'number' ? data.countedQty : 0,
            diffQty: typeof data.diffQty === 'number' ? data.diffQty : 0,
            unitCost:
              typeof data.unitCost === 'number' ? data.unitCost : undefined,
            unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
            diffValue: typeof data.diffValue === 'number' ? data.diffValue : 0,
            createdAt: data.createdAt || null,
          };
        });
        list.sort((a, b) => {
          if ((a.diffQty < 0) !== (b.diffQty < 0)) {
            return a.diffQty < 0 ? -1 : 1;
          }
          return a.productName.localeCompare(b.productName, 'az');
        });
        return list;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, itemsPath);
        return [];
      }
    },
    [user, isAdmin]
  );

  const handleConfirmDelete = async () => {
    if (!requireGoogleCloudForWrite()) return;
    setDeleting(true);
    try {
      if (deleteTargetProduct) {
        const path = `products/${deleteTargetProduct.id}`;
        const hasPublicCopy = publicProductsRef.current.some(
          (p) => p.id === deleteTargetProduct.id
        );
        const hasPrivateCopy =
          productsRef.current.some((p) => p.id === deleteTargetProduct.id) ||
          Boolean(
            storefrontSourceProductsRef.current?.some(
              (p) => p.id === deleteTargetProduct.id
            )
          );
        const batch = writeBatch(db);
        if (hasPrivateCopy) {
          batch.delete(doc(db, 'products', deleteTargetProduct.id));
        }
        if (hasPublicCopy && (isStorefrontCatalogOwner || isAdmin)) {
          batch.delete(doc(db, 'public_products', deleteTargetProduct.id));
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.DELETE,
          path
        );
        if (editingProduct?.id === deleteTargetProduct.id) {
          setDrawerOpen(false);
          setEditingProduct(null);
        }
        showNotice('Məhsul silindi');
        setDeleteTargetProduct(null);
      } else if (deleteTargetCategory) {
        const path = `categories/${deleteTargetCategory.id}`;
        await runOfflineSafeWrite(
          () => deleteDoc(doc(db, 'categories', deleteTargetCategory.id)),
          OperationType.DELETE,
          path
        );
        showNotice('Kateqoriya silindi');
        setDeleteTargetCategory(null);
      } else if (deleteTargetSale) {
        const path = `sales/${deleteTargetSale.id}`;
        await runOfflineSafeWrite(
          () => deleteDoc(doc(db, 'sales', deleteTargetSale.id)),
          OperationType.DELETE,
          path
        );
        showNotice('Satış qeydi silindi');
        setDeleteTargetSale(null);
      } else if (deleteTargetDebt) {
        const debtId = deleteTargetDebt.id;
        const path = `debts/${debtId}`;
        await runOfflineSafeWrite(
          async () => {
            const batch = writeBatch(db);
            if (user) {
              const txSnap = await getDocs(
                query(
                  collection(db, 'debts', debtId, 'payments'),
                  where('ownerId', '==', user.uid)
                )
              );
              for (const txDoc of txSnap.docs) {
                batch.delete(txDoc.ref);
              }
            }
            batch.delete(doc(db, 'debts', debtId));
            await batch.commit();
          },
          OperationType.DELETE,
          path
        );
        showNotice('Borc qeydi silindi');
        setDeleteTargetDebt(null);
      } else if (deleteTargetStocktake) {
        const stocktakeId = deleteTargetStocktake.id;
        const path = `stocktakes/${stocktakeId}`;
        await runOfflineSafeWrite(
          async () => {
            if (user) {
              const itemsQuery = isAdmin
                ? collection(db, 'stocktakes', stocktakeId, 'items')
                : query(
                    collection(db, 'stocktakes', stocktakeId, 'items'),
                    where('ownerId', '==', user.uid)
                  );
              const itemSnap = await getDocs(itemsQuery);
              const refs = itemSnap.docs.map((d) => d.ref);
              const MAX_DEL_BATCH = 450;
              for (let i = 0; i < refs.length; i += MAX_DEL_BATCH) {
                const slice = refs.slice(i, i + MAX_DEL_BATCH);
                const isLast = i + MAX_DEL_BATCH >= refs.length;
                const batch = writeBatch(db);
                for (const ref of slice) {
                  batch.delete(ref);
                }
                if (isLast) {
                  batch.delete(doc(db, 'stocktakes', stocktakeId));
                }
                await batch.commit();
              }
              if (refs.length === 0) {
                await deleteDoc(doc(db, 'stocktakes', stocktakeId));
              }
            } else {
              await deleteDoc(doc(db, 'stocktakes', stocktakeId));
            }
          },
          OperationType.DELETE,
          path
        );
        showNotice('Sayım aktı silindi');
        setDeleteTargetStocktake(null);
      } else if (deleteTargetPublicOrder) {
        const path = `public_orders/${deleteTargetPublicOrder.id}`;
        await runOfflineSafeWrite(
          () => deleteDoc(doc(db, 'public_orders', deleteTargetPublicOrder.id)),
          OperationType.DELETE,
          path
        );
        showNotice('Onlayn sifariş silindi');
        setDeleteTargetPublicOrder(null);
      } else if (deleteTargetAuthUser) {
        const path = `authorized_users/${deleteTargetAuthUser.id}`;
        try {
          await deleteDoc(doc(db, 'authorized_users', deleteTargetAuthUser.id));
          showNotice(`${deleteTargetAuthUser.email} giriş icazəsi ləğv edildi`);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
        setDeleteTargetAuthUser(null);
      }
    } catch (error) {
      showNotice(
        error instanceof Error
          ? error.message
          : 'Silinmə zamanı xəta baş verdi. Yenidən cəhd edin.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const fallbackServerProducts = useMemo<Product[]>(() => {
    if (user || !hasServerAdminSession) return [];
    return publicProducts.map((pub) => ({
      id: pub.productId || pub.id,
      name: pub.name,
      barcode: pub.sku || pub.productId || pub.id,
      barcodeFormat: 'SKU',
      category: pub.category,
      brand: pub.brand,
      quantity: pub.stockQuantity,
      unit: pub.unit,
      salePrice: pub.salePrice,
      compareAtPrice: pub.compareAtPrice,
      wholesalePrice: pub.wholesalePrice,
      wholesaleMinQty: pub.wholesaleMinQty,
      bulkPrice: pub.bulkPrice,
      isBestSeller: pub.isBestSeller,
      isNewArrival: pub.isNewArrival,
      isBundle: pub.isBundle,
      dimensions: pub.dimensions,
      color: pub.color,
      packSize: pub.packSize,
      originCountry: pub.originCountry,
      notes: pub.description,
      icon: pub.icon,
      subCategory: pub.subCategory,
      usageScope: pub.usageScope,
      imageUrl: pub.imageUrl,
      imageDataUrl: pub.imageDataUrl,
      ownerId: pub.ownerId,
      createdAt: pub.updatedAt,
      updatedAt: pub.updatedAt,
    }));
  }, [user, hasServerAdminSession, publicProducts]);

  const effectivePanelProducts = useMemo(() => {
    if (user && isAuthorizedStoreUser) return products;
    if (hasServerAdminSession) return fallbackServerProducts;
    return products;
  }, [user, isAuthorizedStoreUser, products, hasServerAdminSession, fallbackServerProducts]);

  const handleBarcodeDetected = useCallback(
    (result: BarcodeScanResult) => {
      setScannerOpen(false);
      if (scannerTarget === 'field') {
        setScannedOverride(result);
        return;
      }

      if (scannerTarget === 'pos') {
        setExternalPosScan((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          scan: result,
        }));
        return;
      }

      if (scannerTarget === 'stocktake') {
        setExternalStocktakeScan((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          scan: result,
        }));
        return;
      }

      // Lookup mode: find existing product by barcode, or open create drawer pre-filled
      const match = effectivePanelProducts.find(
        (p) => p.barcode.trim().toLowerCase() === result.code.trim().toLowerCase()
      );
      if (match) {
        setEditingProduct(match);
        setDrawerMode('edit');
        setInitialBarcode(null);
        setDrawerOpen(true);
        showNotice(`Barkod tapıldı: ${match.name}`);
      } else {
        setEditingProduct(null);
        setDrawerMode('create');
        setInitialBarcode(result);
        setDrawerOpen(true);
      }
    },
    [scannerTarget, effectivePanelProducts, showNotice]
  );

  const mergedCategories = useMemo(() => {
    const byId = new Map<string, CategoryItem>();
    for (const c of storefrontSourceCategories) {
      byId.set(c.id, c);
    }
    for (const c of categories) {
      byId.set(c.id, c);
    }
    return Array.from(byId.values());
  }, [categories, storefrontSourceCategories]);

  const unifiedCatalogProducts = useMemo(() => {
    const byId = new Map<string, Product>();
    if (!isStorefrontCatalogOwner && storefrontSourceProducts) {
      for (const p of storefrontSourceProducts) {
        byId.set(p.id, p);
      }
    }
    for (const p of effectivePanelProducts) {
      if (!byId.has(p.id)) {
        byId.set(p.id, p);
      }
    }
    return Array.from(byId.values());
  }, [isStorefrontCatalogOwner, storefrontSourceProducts, effectivePanelProducts]);

  const subCategoriesByCategory = useMemo(() => {
    const map: Record<string, string[]> = {};
    const addSub = (cat: string, sub?: string) => {
      if (!cat || !sub?.trim()) return;
      if (!map[cat]) map[cat] = [];
      const clean = sub.trim();
      if (!map[cat].includes(clean)) map[cat].push(clean);
    };
    for (const c of mergedCategories) {
      for (const s of c.subCategories || []) addSub(c.name, s);
    }
    for (const sc of storefrontMeta.storefrontCategories || []) {
      for (const s of sc.subCategories || []) addSub(sc.name, s);
    }
    for (const p of unifiedCatalogProducts) {
      addSub(p.category, p.subCategory);
    }
    return map;
  }, [mergedCategories, storefrontMeta.storefrontCategories, unifiedCatalogProducts]);

  const drawerCategoryNames = useMemo(() => {
    const names = new Set<string>([...DEFAULT_CATEGORIES]);
    for (const c of mergedCategories) {
      if (c.name.trim()) names.add(c.name.trim());
    }
    for (const sc of storefrontMeta.storefrontCategories || []) {
      if (sc.name.trim()) names.add(sc.name.trim());
    }
    return Array.from(names);
  }, [mergedCategories, storefrontMeta.storefrontCategories]);

  const productIconMap = useMemo(() => {
    const map = new Map<string, StationeryIconId>();
    for (const p of effectivePanelProducts) {
      if (p.icon) {
        map.set(p.id, p.icon);
      }
    }
    return map;
  }, [effectivePanelProducts]);

  const hasAnyBlockingModal = Boolean(
    isScreenLocked ||
      pinSetupOpen ||
      scannerOpen ||
      saleOpen ||
      returnModalOpen ||
      drawerOpen ||
      receiptSettingsOpen ||
      reprintReceipt ||
      deleteTargetProduct ||
      deleteTargetCategory ||
      deleteTargetSale ||
      deleteTargetDebt ||
      deleteTargetStocktake ||
      deleteTargetPublicOrder ||
      deleteTargetAuthUser
  );

  const handleGlobalBarcodeScan = useCallback(
    (result: BarcodeScanResult) => {
      if (scannerOpen) {
        handleBarcodeDetected(result);
        return;
      }

      if (saleOpen) {
        setExternalSaleScan((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          scan: result,
        }));
        return;
      }

      if (returnModalOpen) {
        setExternalReturnScan((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          scan: result,
        }));
        return;
      }

      if (drawerOpen) {
        setScannedOverride(result);
        return;
      }

      const anyBlockingModalOpen = Boolean(
        receiptSettingsOpen ||
          reprintReceipt ||
          deleteTargetProduct ||
          deleteTargetCategory ||
          deleteTargetSale ||
          deleteTargetDebt ||
          deleteTargetStocktake ||
          deleteTargetPublicOrder ||
          deleteTargetAuthUser
      );
      if (!anyBlockingModalOpen) {
        if (activeView === 'pos') {
          setExternalPosScan((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            scan: result,
          }));
        } else if (activeView === 'stocktake') {
          setExternalStocktakeScan((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            scan: result,
          }));
        } else {
          setExternalDashboardSearch((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            code: result.code,
          }));
        }
      }
    },
    [
      scannerOpen,
      saleOpen,
      returnModalOpen,
      drawerOpen,
      activeView,
      receiptSettingsOpen,
      reprintReceipt,
      deleteTargetProduct,
      deleteTargetCategory,
      deleteTargetSale,
      deleteTargetDebt,
      deleteTargetStocktake,
      deleteTargetPublicOrder,
      deleteTargetAuthUser,
      handleBarcodeDetected,
    ]
  );

  const storefrontCustomerUser = serverAuthSession
    ? {
        displayName: serverAuthSession.displayName,
        email: serverAuthSession.email,
        phone: serverAuthSession.phone,
        isAdminStaff: serverAuthSession.role === 'admin',
      }
    : user
    ? {
        displayName:
          user.displayName ||
          (isAdmin
            ? 'Sabir (Admin)'
            : isStorefrontCatalogOwner
            ? 'Elman (Admin)'
            : user.email) ||
          'İstifadəçi',
        email: user.email || '',
        isAdminStaff: isAuthorizedStoreUser,
      }
    : null;

  if (appRoute === 'site') {
    return (
      <>
        <PublicStorefront
          theme={theme}
          onToggleTheme={toggleTheme}
          customerUser={storefrontCustomerUser}
          onAuthSessionSuccess={handleStorefrontAuthSuccess}
          onCustomerGoogleSignIn={handleCustomerGoogleSignIn}
          onCustomerSignOut={handleSignOut}
          onOpenLogin={() => navigateAppRoute('panel')}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!authReady || !accessChecked || !serverSessionReady) {
    return (
      <div className="min-h-screen bg-[#F0F4F9] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Sistem yüklənir...
        </div>
      </div>
    );
  }

  if (!panelLoginUnlocked) {
    return (
      <>
        <AuthScreen
          unauthorizedEmail={
            user && !isAuthorizedStoreUser ? user.email || 'naməlum hesab' : null
          }
          authError={authError}
          busy={authBusy}
          theme={theme}
          serverSession={serverAuthSession}
          hasAuthorizedGoogleUser={Boolean(user && isAuthorizedStoreUser)}
          authorizedGoogleEmail={user && isAuthorizedStoreUser ? user.email : null}
          onToggleTheme={toggleTheme}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onClearAuthError={() => setAuthError(null)}
          onServerAuthenticated={handleServerAuthenticated}
          onClearServerSession={() => {
            setServerAuthSession(null);
            setPanelSwitchLocked(false);
          }}
          onOpenPublicSite={() => navigateAppRoute('site')}
        />
        <OfflineIndicator />
      </>
    );
  }

  const effectivePanelUid =
    user?.uid || serverAuthSession?.account || serverAuthSession?.username || 'panel';
  const effectivePanelEmail =
    user?.email || serverAuthSession?.email || serverAuthSession?.displayName || OWNER_EMAIL;

  return (
    <>
      <GlobalBarcodeListener
        enabled={appRoute === 'panel' && panelLoginUnlocked && !isScreenLocked}
        onScan={handleGlobalBarcodeScan}
      />

      <InventoryDashboard
        activeView={activeView}
        onChangeActiveView={setActiveView}
        userUid={effectivePanelUid}
        userEmail={effectivePanelEmail}
        isAdmin={isEffectiveAdmin}
        theme={theme}
        onToggleTheme={toggleTheme}
        products={effectivePanelProducts}
        customCategories={mergedCategories}
        sales={sales}
        debts={debts}
        stocktakes={stocktakes}
        authorizedUsers={authorizedUsers}
        receiptSettings={receiptSettings}
        screenLockSettings={screenLock}
        loading={dataLoading}
        syncNotice={syncNotice}
        hasBlockingModal={hasAnyBlockingModal}
        externalSearch={externalDashboardSearch}
        externalPosScan={externalPosScan}
        externalStocktakeScan={externalStocktakeScan}
        lastCreatedStocktakeProduct={lastCreatedStocktakeProduct}
        onSignOut={handleSignOut}
        onSwitchPanelUser={handleSwitchPanelUser}
        onLockNow={() => {
          if (screenLock.lockPinHash && screenLock.lockPinSalt) {
            lockScreen('manual');
          } else {
            setPinSetupOpen(true);
          }
        }}
        onOpenPinSetup={() => setPinSetupOpen(true)}
        onOpenNewProduct={() => {
          createdFromStocktakeRef.current = false;
          setEditingProduct(null);
          setInitialBarcode(null);
          setDrawerMode('create');
          setDrawerOpen(true);
        }}
        onOpenEditProduct={(product) => {
          createdFromStocktakeRef.current = false;
          setEditingProduct(product);
          setInitialBarcode(null);
          setDrawerMode('edit');
          setDrawerOpen(true);
        }}
        onOpenQuickScanner={(tab, target = 'lookup') => {
          setScannerTarget(target);
          setScannerTab(tab);
          setScannerOpen(true);
        }}
        onOpenSale={() => setSaleOpen(true)}
        onOpenReturnModal={(sale) => {
          setReturnTargetSale(sale ?? null);
          setReturnModalOpen(true);
        }}
        onConfirmCheckout={handleConfirmCheckout}
        onCreateMissingProductFromPos={(scan) => {
          createdFromStocktakeRef.current = false;
          setEditingProduct(null);
          setDrawerMode('create');
          setInitialBarcode(scan ?? null);
          setDrawerOpen(true);
        }}
        onCreateMissingProductFromStocktake={(scan) => {
          createdFromStocktakeRef.current = true;
          setEditingProduct(null);
          setDrawerMode('create');
          setInitialBarcode(scan ?? null);
          setDrawerOpen(true);
        }}
        onOpenReceiptPreview={(receipt) => setReprintReceipt(receipt)}
        onQuickAdjustQuantity={handleQuickAdjustQuantity}
        onRequestDeleteProduct={(product) => setDeleteTargetProduct(product)}
        onAddCategory={handleAddCategory}
        onDeleteCategory={(cat) => setDeleteTargetCategory(cat)}
        onOpenReceiptSettings={() => setReceiptSettingsOpen(true)}
        onSaveReceiptSettings={handleSaveReceiptSettings}
        onSaveScreenLockSettings={(next) => handleSaveScreenLockSettings(next)}
        onReprintSale={handleReprintSale}
        onRequestDeleteSale={(sale) => setDeleteTargetSale(sale)}
        onCreateDebt={handleCreateDebt}
        onUpdateDebt={handleUpdateDebt}
        onRecordDebtTransaction={handleRecordDebtTransaction}
        onRequestDeleteDebt={(debt) => setDeleteTargetDebt(debt)}
        onSubscribeDebtHistory={handleSubscribeDebtHistory}
        onSaveStocktake={handleSaveStocktake}
        onFetchStocktakeItems={handleFetchStocktakeItems}
        onRequestDeleteStocktake={(stocktake) => setDeleteTargetStocktake(stocktake)}
        onAddAuthorizedUser={handleAddAuthorizedUser}
        onRequestDeleteAuthorizedUser={(authUser) => setDeleteTargetAuthUser(authUser)}
        serverAuthSession={serverAuthSession}
        onEnsureServerSession={ensureServerSession}
        cloudSyncConnected={Boolean(user && isAuthorizedStoreUser)}
        onConnectGoogleCloud={() => {
          const hintEmail =
            serverAuthSession?.account === 'admin'
              ? OWNER_EMAIL
              : serverAuthSession?.account === 'elman'
              ? STOREFRONT_OWNER_EMAIL
              : undefined;
          void handleSignIn(hintEmail);
        }}
        publicProducts={
          isEffectiveAdmin || isEffectiveStorefrontOwner
            ? publicProducts
            : publicProducts.filter(
                (p) =>
                  p.ownerEmail?.toLowerCase() ===
                    STOREFRONT_OWNER_EMAIL.toLowerCase() ||
                  (storefrontMeta.ownerId ? p.ownerId === storefrontMeta.ownerId : false)
              )
        }
        publicOrders={publicOrders}
        promoCodes={promoCodes}
        storefrontMeta={storefrontMeta}
        storefrontCatalogProducts={
          isEffectiveStorefrontOwner ? undefined : storefrontSourceProducts ?? []
        }
        isStorefrontCatalogOwner={isEffectiveStorefrontOwner}
        storefrontSourceEmail={STOREFRONT_OWNER_EMAIL}
        onOpenPublicSite={() => navigateAppRoute('site')}
        onSyncAllToStorefront={handleSyncAllToStorefront}
        onSeedStarterStorefront={handleSeedStarterStorefront}
        onSaveStorefrontMeta={handleSaveStorefrontMeta}
        onTogglePublicProductVisibility={handleTogglePublicProductVisibility}
        onBulkAdjustProductPrices={handleBulkAdjustProductPrices}
        onInlineUpdateProduct={handleInlineUpdateProduct}
        onBulkUpdateVisibility={handleBulkUpdateVisibility}
        onBulkAdjustStock={handleBulkAdjustStock}
        onCloneProduct={handleCloneProduct}
        onRenameCategory={handleRenameCategory}
        onUpdateCategorySubCategories={handleUpdateCategorySubCategories}
        onSaveStorefrontCategoriesOrder={handleSaveStorefrontCategoriesOrder}
        onSaveManagedBrands={handleSaveManagedBrands}
        onSavePromoCode={handleSavePromoCode}
        onTogglePromoCodeActive={handleTogglePromoCodeActive}
        onDeletePromoCode={handleDeletePromoCode}
        onSavePromoBanner={handleSavePromoBanner}
        onSaveUserNotice={handleSaveUserNotice}
        onToggleNewYearTheme={handleToggleNewYearTheme}
        onUpdatePublicOrderStatus={handleUpdatePublicOrderStatus}
        onRequestDeletePublicOrder={(order) => setDeleteTargetPublicOrder(order)}
      />

      <ProductDrawer
        isOpen={drawerOpen}
        mode={drawerMode}
        product={editingProduct}
        initialBarcode={initialBarcode}
        categories={drawerCategoryNames}
        managedBrands={storefrontMeta.brands || []}
        subCategoriesByCategory={subCategoriesByCategory}
        existingProducts={unifiedCatalogProducts}
        onClose={() => {
          createdFromStocktakeRef.current = false;
          setDrawerOpen(false);
          setEditingProduct(null);
          setInitialBarcode(null);
        }}
        onCreate={handleCreateProduct}
        onUpdate={handleUpdateProduct}
        onDeleteRequest={(product) => setDeleteTargetProduct(product)}
        onSelectExistingProduct={(existing) => {
          setEditingProduct(existing);
          setDrawerMode('edit');
          setInitialBarcode(null);
        }}
        onOpenScannerForField={(tab) => {
          setScannerTarget('field');
          setScannerTab(tab);
          setScannerOpen(true);
        }}
        scannedBarcodeOverride={scannedOverride}
        onConsumeScannedOverride={() => setScannedOverride(null)}
        onAddCategory={handleAddCategory}
      />

      <BarcodeScannerModal
        isOpen={scannerOpen}
        initialTab={scannerTab}
        title={
          scannerTarget === 'field'
            ? 'Məhsul üçün barkod oxu'
            : scannerTarget === 'stocktake'
            ? 'Sayım üçün barkod oxu'
            : 'Barkodla məhsul tap və ya əlavə et'
        }
        subtitle={
          scannerTarget === 'field'
            ? 'Barkod oxunduqdan sonra avtomatik olaraq məhsul formasına yazılacaq.'
            : scannerTarget === 'stocktake'
            ? 'Oxunan barkod avtomatik olaraq sayım siyahısına əlavə olunacaq.'
            : 'Barkod mağazada varsa dərhal açılacaq, yoxdursa yeni məhsul kimi əlavə ediləcək.'
        }
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      <SaleModal
        isOpen={saleOpen}
        products={effectivePanelProducts}
        receiptSettings={receiptSettings}
        externalScan={externalSaleScan}
        onClose={() => setSaleOpen(false)}
        onConfirmCheckout={handleConfirmCheckout}
        onCreateMissingProduct={(scan) => {
          setEditingProduct(null);
          setDrawerMode('create');
          setInitialBarcode(scan);
          setDrawerOpen(true);
        }}
        onOpenReceiptSettings={() => setReceiptSettingsOpen(true)}
      />

      <ReturnSaleModal
        isOpen={returnModalOpen}
        initialSale={returnTargetSale}
        sales={sales}
        productIconMap={productIconMap}
        externalScan={externalReturnScan}
        onClose={() => {
          setReturnModalOpen(false);
          setReturnTargetSale(null);
        }}
        onConfirmReturn={handleReturnSale}
      />

      <ReceiptPreviewModal
        isOpen={Boolean(reprintReceipt)}
        receipt={reprintReceipt}
        settings={receiptSettings}
        onClose={() => setReprintReceipt(null)}
        onOpenSettings={() => setReceiptSettingsOpen(true)}
      />

      <ReceiptSettingsModal
        isOpen={receiptSettingsOpen}
        settings={receiptSettings}
        onClose={() => setReceiptSettingsOpen(false)}
        onSave={handleSaveReceiptSettings}
      />

      <PinSetupModal
        isOpen={pinSetupOpen}
        currentSettings={screenLock}
        onClose={() => setPinSetupOpen(false)}
        onSave={handleSaveScreenLockSettings}
      />

      {screenLock.lockPinHash && screenLock.lockPinSalt ? (
        <ScreenLockOverlay
          isOpen={isScreenLocked}
          reason={lockReason}
          storeName={receiptSettings.storeName}
          userEmail={effectivePanelEmail}
          pinHash={screenLock.lockPinHash}
          pinSalt={screenLock.lockPinSalt}
          pinLength={screenLock.lockPinLength ?? 4}
          onUnlock={unlockScreen}
          onSignOut={handleSignOut}
        />
      ) : null}

      <DeleteConfirmModal
        isOpen={Boolean(
          deleteTargetProduct ||
            deleteTargetCategory ||
            deleteTargetSale ||
            deleteTargetDebt ||
            deleteTargetStocktake ||
            deleteTargetPublicOrder ||
            deleteTargetAuthUser
        )}
        title={
          deleteTargetProduct
            ? `"${deleteTargetProduct.name}" silinsin?`
            : deleteTargetSale
            ? `"${deleteTargetSale.productName}" satış qeydi silinsin?`
            : deleteTargetDebt
            ? `"${deleteTargetDebt.counterpartyName}" borc qeydi silinsin?`
            : deleteTargetStocktake
            ? `"${deleteTargetStocktake.title}" sayım aktı silinsin?`
            : deleteTargetPublicOrder
            ? `"${deleteTargetPublicOrder.orderNumber}" onlayn sifarişi silinsin?`
            : deleteTargetAuthUser
            ? `"${deleteTargetAuthUser.email}" giriş icazəsi ləğv edilsin?`
            : `"${deleteTargetCategory?.name}" kateqoriyası silinsin?`
        }
        description={
          deleteTargetProduct
            ? 'Bu məhsulu sildikdən sonra bərpa etmək mümkün olmayacaq. Silmədiyiniz müddətcə bütün məlumatlar sistemdə daimi saxlanılır.'
            : deleteTargetSale
            ? 'Bu satış qeydi satış hesabatından silinəcək (anbar stok miqdarına təsir etmir).'
            : deleteTargetDebt
            ? 'Bu borc qeydi və bütün əlaqəli ödəniş tarixçəsi silinəcək.'
            : deleteTargetStocktake
            ? 'Bu sayım aktı və daxilindəki bütün sayım sətirləri tarixçədən silinəcək (mövcud anbar stokları dəyişməyəcək).'
            : deleteTargetPublicOrder
            ? 'Bu onlayn sifariş qeydi sistemdən silinəcək (anbar stokuna təsir etmir).'
            : deleteTargetAuthUser
            ? 'Bu hesab artıq mağaza sisteminə daxil ola bilməyəcək. İstədiyiniz vaxt yenidən əlavə edə bilərsiniz.'
            : 'Bu kateqoriya siyahıdan silinəcək. Bu kateqoriyaya aid mövcud məhsullar silinməyəcək.'
        }
        busy={deleting}
        onCancel={() => {
          setDeleteTargetProduct(null);
          setDeleteTargetCategory(null);
          setDeleteTargetSale(null);
          setDeleteTargetDebt(null);
          setDeleteTargetStocktake(null);
          setDeleteTargetPublicOrder(null);
          setDeleteTargetAuthUser(null);
        }}
        onConfirm={handleConfirmDelete}
      />

      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
