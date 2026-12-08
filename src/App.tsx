import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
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
import { AuthScreen } from './components/AuthScreen';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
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
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
} from './firebase';
import {
  DEFAULT_RECEIPT_SETTINGS,
  DEFAULT_SCREEN_LOCK_SETTINGS,
  DEFAULT_STOREFRONT_META,
  getMaxItemDiscountAmount,
  getMinAllowedSalePrice,
  isSaleWithinReturnWindow,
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
import type { ValidatedProductPayload } from './utils/barcodeDecoder';
import { isValidStationeryIconId } from './utils/stationeryAssets';
import { useAppTheme } from './utils/theme';

restoreRedirectedRouteIfNeeded();

function buildPublicProductPayload(
  source: {
    id: string;
    name: string;
    category: string;
    brand?: string;
    unit: string;
    salePrice: number;
    quantity: number;
    icon?: StationeryIconId;
  },
  visible: boolean,
  ownerId: string
): Record<string, unknown> {
  const stockQty = Math.max(0, Math.round(source.quantity * 100) / 100);
  const payload: Record<string, unknown> = {
    productId: source.id,
    name: source.name.trim().slice(0, 160),
    category: (source.category.trim() || 'Digər').slice(0, 64),
    unit: (source.unit.trim() || 'ədəd').slice(0, 24),
    salePrice: Math.max(0, Math.round(source.salePrice * 100) / 100),
    stockQuantity: stockQty,
    inStock: stockQty > 0,
    visible,
    ownerId,
    updatedAt: serverTimestamp(),
  };
  if (source.brand && source.brand.trim()) {
    payload.brand = source.brand.trim().slice(0, 80);
  }
  if (source.icon && isValidStationeryIconId(source.icon)) {
    payload.icon = source.icon;
  }
  return payload;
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
  docPath: string
): Promise<'online' | 'offline'> {
  const promise = writeOp();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    promise.catch((err) => {
      console.error('Deferred offline sync error:', docPath, err);
    });
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    return 'offline';
  }

  let timedOut = false;
  return new Promise<'online' | 'offline'>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      timedOut = true;
      resolve('offline');
    }, 1800);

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
          console.error('Deferred sync error:', docPath, error);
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

  const [products, setProducts] = useState<Product[]>([]);
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const [publicProducts, setPublicProducts] = useState<PublicProduct[]>([]);
  const publicProductsRef = useRef<PublicProduct[]>(publicProducts);
  publicProductsRef.current = publicProducts;
  const [publicOrders, setPublicOrders] = useState<PublicOrder[]>([]);
  const [storefrontMeta, setStorefrontMeta] = useState<StorefrontMeta>({
    ...DEFAULT_STOREFRONT_META,
    ownerId: '',
  });
  const storefrontMetaRef = useRef<StorefrontMeta>(storefrontMeta);
  storefrontMetaRef.current = storefrontMeta;
  const [storefrontLoaded, setStorefrontLoaded] = useState<{
    products: boolean;
    meta: boolean;
  }>({ products: false, meta: false });
  const autoSeededStorefrontRef = useRef<boolean>(false);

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

  const [activeView, setActiveView] = useState<ActiveView>('pos');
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

  const isAdmin =
    Boolean(user) &&
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();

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
    if (isAdmin) {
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
  }, [authReady, user, isAdmin]);

  const isAuthorizedStoreUser =
    Boolean(user) && Boolean(user?.emailVerified) && (isAdmin || isAllowlistedUser);

  useEffect(() => {
    if (
      appRoute !== 'panel' ||
      !authReady ||
      !accessChecked ||
      !isAuthorizedStoreUser ||
      !user
    ) {
      setProducts([]);
      setPublicProducts([]);
      setPublicOrders([]);
      setStorefrontMeta({ ...DEFAULT_STOREFRONT_META, ownerId: '' });
      setStorefrontLoaded({ products: false, meta: false });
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
    const productsQuery = query(
      collection(db, productsPath),
      where('ownerId', '==', user.uid)
    );
    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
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
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        setProducts(list);
        setDataLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, productsPath);
      }
    );

    const categoriesPath = 'categories';
    const categoriesQuery = query(
      collection(db, categoriesPath),
      where('ownerId', '==', user.uid)
    );
    const unsubCategories = onSnapshot(
      categoriesQuery,
      (snapshot) => {
        const list: CategoryItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || ''),
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt || null,
          };
        });
        setCategories(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, categoriesPath);
      }
    );

    const salesPath = 'sales';
    const salesQuery = query(
      collection(db, salesPath),
      where('ownerId', '==', user.uid)
    );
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

        // Restore session lock state across page refresh if PIN is still configured
        if (lockPinHash && lockPinSalt) {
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
    const stocktakesQuery = query(
      collection(db, stocktakesPath),
      where('ownerId', '==', user.uid)
    );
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
    const publicProductsQuery = query(
      collection(db, publicProductsPath),
      where('ownerId', '==', user.uid)
    );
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
            visible: typeof data.visible === 'boolean' ? data.visible : true,
            ownerId: String(data.ownerId || ''),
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
          setStorefrontMeta({ ...DEFAULT_STOREFRONT_META, ownerId: '' });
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
            ownerId: String(data.ownerId || ''),
            updatedAt: data.updatedAt || null,
          });
        }
        setStorefrontLoaded((prev) => ({ ...prev, meta: true }));
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, storefrontMetaPath);
      }
    );

    const publicOrdersPath = 'public_orders';
    const publicOrdersQuery = query(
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
            data.status === 'preparing' ||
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
      unsubPublicOrders();
      unsubCategories();
      unsubSales();
      unsubDebts();
      unsubStocktakes();
      unsubReceiptSettings();
      if (unsubAuthUsers) unsubAuthUsers();
    };
  }, [appRoute, authReady, accessChecked, isAuthorizedStoreUser, isAdmin, user]);

  const syncProductsToPublicCatalog = useCallback(
    async (
      sourceProducts: Product[],
      existingPublic: PublicProduct[],
      ownerUid: string,
      onlyDiff = true
    ): Promise<number> => {
      const existingMap = new Map(existingPublic.map((item) => [item.id, item]));
      const toWrite: Array<{ id: string; payload: Record<string, unknown> }> = [];

      for (const prod of sourceProducts) {
        const currentPub = existingMap.get(prod.id);
        const stockQty = Math.max(0, Math.round(prod.quantity * 100) / 100);
        const salePrice = Math.max(0, Math.round(prod.salePrice * 100) / 100);
        const brandVal = prod.brand?.trim() || undefined;
        const iconVal = prod.icon;
        const visible = currentPub ? currentPub.visible : true;

        const needsUpdate =
          !onlyDiff ||
          !currentPub ||
          currentPub.name !== prod.name.trim().slice(0, 160) ||
          currentPub.category !== (prod.category.trim() || 'Digər').slice(0, 64) ||
          (currentPub.brand || undefined) !== brandVal ||
          currentPub.unit !== (prod.unit.trim() || 'ədəd').slice(0, 24) ||
          Math.abs(currentPub.salePrice - salePrice) > 0.001 ||
          Math.abs(currentPub.stockQuantity - stockQty) > 0.001 ||
          currentPub.inStock !== (stockQty > 0) ||
          currentPub.icon !== iconVal;

        if (needsUpdate) {
          toWrite.push({
            id: prod.id,
            payload: buildPublicProductPayload(prod, visible, ownerUid),
          });
        }
      }

      const CHUNK_SIZE = 420;
      for (let i = 0; i < toWrite.length; i += CHUNK_SIZE) {
        const slice = toWrite.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const item of slice) {
          batch.set(doc(db, 'public_products', item.id), item.payload);
        }
        await runOfflineSafeWrite(
          () => batch.commit(),
          OperationType.WRITE,
          'public_products:sync'
        );
      }

      return toWrite.length;
    },
    []
  );

  // Auto-seed storefront_meta/main and diff-sync warehouse catalog once per admin session
  useEffect(() => {
    if (
      appRoute !== 'panel' ||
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
        if (!storefrontMetaRef.current.ownerId) {
          const rs = receiptSettingsRef.current;
          const seedPayload: Record<string, unknown> = {
            storeName: (rs.storeName || DEFAULT_STOREFRONT_META.storeName).slice(
              0,
              STOREFRONT_LIMITS.STORE_NAME_MAX
            ),
            subtitle: (rs.subtitle || DEFAULT_STOREFRONT_META.subtitle).slice(
              0,
              STOREFRONT_LIMITS.SUBTITLE_MAX
            ),
            heroHeadline: DEFAULT_STOREFRONT_META.heroHeadline,
            heroSubtext: DEFAULT_STOREFRONT_META.heroSubtext,
            workingHours: DEFAULT_STOREFRONT_META.workingHours,
            showOutOfStock: false,
            ownerId: user.uid,
            updatedAt: serverTimestamp(),
          };
          if (rs.address?.trim()) {
            seedPayload.address = rs.address
              .trim()
              .slice(0, STOREFRONT_LIMITS.ADDRESS_MAX);
          }
          if (rs.phone?.trim()) {
            seedPayload.phone = rs.phone
              .trim()
              .slice(0, STOREFRONT_LIMITS.PHONE_MAX);
          }
          await runOfflineSafeWrite(
            () => setDoc(doc(db, 'storefront_meta', 'main'), seedPayload),
            OperationType.CREATE,
            'storefront_meta/main'
          );
        }

        if (productsRef.current.length > 0) {
          await syncProductsToPublicCatalog(
            productsRef.current,
            publicProductsRef.current,
            user.uid,
            true
          );
        }
      } catch (err) {
        console.error('Initial storefront auto-sync skipped:', err);
      }
    };

    void runInitialSync();
  }, [
    appRoute,
    isAuthorizedStoreUser,
    user,
    dataLoading,
    storefrontLoaded.products,
    storefrontLoaded.meta,
    syncProductsToPublicCatalog,
  ]);

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Giriş pəncərəsi bağlandı. Yenidən cəhd edin.');
      } else {
        setAuthError('Google ilə giriş zamanı xəta baş verdi. Yenidən cəhd edin.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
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

  const handleCreateProduct = useCallback(
    async (payload: ValidatedProductPayload) => {
      if (!user) return;
      const productId = makeSafeDocId('prod');
      const docPath = `products/${productId}`;
      const docData: Record<string, unknown> = {
        name: payload.name,
        barcode: payload.barcode,
        barcodeFormat: payload.barcodeFormat,
        category: payload.category,
        quantity: payload.quantity,
        unit: payload.unit,
        salePrice: payload.salePrice,
        icon: payload.icon,
        ownerId: user.uid,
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

      const batch = writeBatch(db);
      batch.set(doc(db, 'products', productId), docData);
      batch.set(
        doc(db, 'public_products', productId),
        buildPublicProductPayload(
          {
            id: productId,
            name: payload.name,
            category: payload.category,
            brand: payload.brand,
            unit: payload.unit,
            salePrice: payload.salePrice,
            quantity: payload.quantity,
            icon: payload.icon,
          },
          true,
          user.uid
        )
      );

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
          ownerId: user.uid,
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
          : 'Məhsul əlavə edildi və yadda saxlanıldı'
      );
    },
    [user, showNotice]
  );

  const handleUpdateProduct = useCallback(
    async (productId: string, payload: ValidatedProductPayload) => {
      if (!user) return;
      const docPath = `products/${productId}`;
      const updateData: Record<string, FieldValue | string | number> = {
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
        updatedAt: serverTimestamp(),
      };

      const existingPublic = publicProductsRef.current.find(
        (p) => p.id === productId
      );
      const batch = writeBatch(db);
      batch.update(doc(db, 'products', productId), updateData);
      batch.set(
        doc(db, 'public_products', productId),
        buildPublicProductPayload(
          {
            id: productId,
            name: payload.name,
            category: payload.category,
            brand: payload.brand,
            unit: payload.unit,
            salePrice: payload.salePrice,
            quantity: payload.quantity,
            icon: payload.icon,
          },
          existingPublic ? existingPublic.visible : true,
          user.uid
        )
      );

      const mode = await runOfflineSafeWrite(
        () => batch.commit(),
        OperationType.UPDATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? 'Dəyişikliklər oflayn yadda saxlanıldı'
          : 'Dəyişikliklər yadda saxlanıldı'
      );
    },
    [user, showNotice]
  );

  const handleQuickAdjustQuantity = useCallback(
    async (product: Product, delta: number) => {
      const nextQty = Math.max(0, Math.round((product.quantity + delta) * 100) / 100);
      const docPath = `products/${product.id}`;
      const existingPublic = publicProductsRef.current.find(
        (p) => p.id === product.id
      );
      const batch = writeBatch(db);
      batch.update(doc(db, 'products', product.id), {
        quantity: nextQty,
        updatedAt: serverTimestamp(),
      });
      if (user) {
        batch.set(
          doc(db, 'public_products', product.id),
          buildPublicProductPayload(
            { ...product, quantity: nextQty },
            existingPublic ? existingPublic.visible : true,
            user.uid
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
    [user, showNotice]
  );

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
        throw new Error('İstifadəçi sessiyası tapılmadı.');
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
          if (sourceData.ownerId !== user.uid) {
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

        for (const entry of baseItems) {
          const currentPub = publicProductsRef.current.find(
            (p) => p.id === entry.productId
          );
          const localProd = productsRef.current.find(
            (p) => p.id === entry.productId
          );
          batch.set(
            doc(db, 'public_products', entry.productId),
            buildPublicProductPayload(
              {
                id: entry.productId,
                name: entry.productName,
                category: entry.category,
                brand: localProd?.brand,
                unit: entry.unit,
                salePrice: localProd?.salePrice ?? entry.unitPrice,
                quantity: entry.nextQty,
                icon: localProd?.icon,
              },
              currentPub ? currentPub.visible : true,
              user.uid
            )
          );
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
            if (data.ownerId !== user.uid) {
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
            syncBatch.set(
              doc(db, 'public_products', localProd.id),
              buildPublicProductPayload(
                { ...localProd, quantity: nextQty },
                currentPub ? currentPub.visible : true,
                user.uid
              )
            );
          }
          void syncBatch.commit().catch((err) => {
            console.error('Public catalog post-checkout sync error:', err);
          });
        } catch {
          // Ignore non-critical storefront sync error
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
    [user, showNotice]
  );

  const handleReturnSale = useCallback(
    async (
      sale: SaleRecord,
      returnQuantity: number,
      reason?: string
    ): Promise<{ stockRestored: boolean }> => {
      if (!user) {
        throw new Error('İstifadəçi sessiyası tapılmadı.');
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
        if (saleData.ownerId !== user.uid) {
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
        if (productData && productData.ownerId === user.uid) {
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
          if (saleData.ownerId !== user.uid) {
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
          if (productSnap.exists() && productSnap.data().ownerId === user.uid) {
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

        if (result.stockRestored) {
          const localProd = productsRef.current.find((p) => p.id === sale.productId);
          if (localProd) {
            const currentPub = publicProductsRef.current.find(
              (p) => p.id === localProd.id
            );
            const nextProdQty = Math.round((localProd.quantity + cleanQty) * 100) / 100;
            void setDoc(
              doc(db, 'public_products', localProd.id),
              buildPublicProductPayload(
                { ...localProd, quantity: nextProdQty },
                currentPub ? currentPub.visible : true,
                user.uid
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
    [user, showNotice]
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
      const alreadyExists = categories.some(
        (c) => c.name.toLowerCase() === name.toLowerCase()
      );
      if (alreadyExists) return;

      const catId = makeSafeDocId('cat');
      const docPath = `categories/${catId}`;
      const mode = await runOfflineSafeWrite(
        () =>
          setDoc(doc(db, 'categories', catId), {
            name,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
          }),
        OperationType.CREATE,
        docPath
      );
      showNotice(
        mode === 'offline'
          ? `"${name}" kateqoriyası oflayn əlavə edildi`
          : `"${name}" kateqoriyası əlavə edildi`
      );
    },
    [user, categories, showNotice]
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
              liveProduct.ownerId === user.uid &&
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

      if (payload.applyToInventory) {
        const updatedProducts = preparedItems
          .filter((entry) => entry.shouldUpdateProduct && entry.liveProduct)
          .map((entry) => ({
            ...entry.liveProduct!,
            quantity: entry.countedQty,
          }));
        if (updatedProducts.length > 0) {
          void syncProductsToPublicCatalog(
            updatedProducts,
            publicProductsRef.current,
            user.uid,
            false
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
    [user, showNotice, syncProductsToPublicCatalog]
  );

  const handleSyncAllToStorefront = useCallback(async () => {
    if (!user) return;
    if (!storefrontMetaRef.current.ownerId) {
      const rs = receiptSettingsRef.current;
      const seedPayload: Record<string, unknown> = {
        storeName: (rs.storeName || DEFAULT_STOREFRONT_META.storeName).slice(
          0,
          STOREFRONT_LIMITS.STORE_NAME_MAX
        ),
        subtitle: (rs.subtitle || DEFAULT_STOREFRONT_META.subtitle).slice(
          0,
          STOREFRONT_LIMITS.SUBTITLE_MAX
        ),
        heroHeadline: DEFAULT_STOREFRONT_META.heroHeadline,
        heroSubtext: DEFAULT_STOREFRONT_META.heroSubtext,
        workingHours: DEFAULT_STOREFRONT_META.workingHours,
        showOutOfStock: false,
        ownerId: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (rs.address?.trim()) {
        seedPayload.address = rs.address
          .trim()
          .slice(0, STOREFRONT_LIMITS.ADDRESS_MAX);
      }
      if (rs.phone?.trim()) {
        seedPayload.phone = rs.phone.trim().slice(0, STOREFRONT_LIMITS.PHONE_MAX);
      }
      await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), seedPayload),
        OperationType.CREATE,
        'storefront_meta/main'
      );
    }
    const updatedCount = await syncProductsToPublicCatalog(
      productsRef.current,
      publicProductsRef.current,
      user.uid,
      false
    );
    showNotice(`Sayt kataloqu yeniləndi (${updatedCount} məhsul sinxronlaşdırıldı)`);
  }, [user, showNotice, syncProductsToPublicCatalog]);

  const handleSaveStorefrontMeta = useCallback(
    async (next: Omit<StorefrontMeta, 'ownerId' | 'updatedAt'>) => {
      if (!user) return;
      const effectiveOwnerId = storefrontMetaRef.current.ownerId || user.uid;
      const payload: Record<string, unknown> = {
        storeName:
          next.storeName.trim().slice(0, STOREFRONT_LIMITS.STORE_NAME_MAX) ||
          DEFAULT_STOREFRONT_META.storeName,
        subtitle: next.subtitle.trim().slice(0, STOREFRONT_LIMITS.SUBTITLE_MAX),
        address: next.address.trim().slice(0, STOREFRONT_LIMITS.ADDRESS_MAX),
        phone: next.phone.trim().slice(0, STOREFRONT_LIMITS.PHONE_MAX),
        whatsapp: next.whatsapp.trim().slice(0, STOREFRONT_LIMITS.WHATSAPP_MAX),
        workingHours: next.workingHours
          .trim()
          .slice(0, STOREFRONT_LIMITS.WORKING_HOURS_MAX),
        heroHeadline: next.heroHeadline
          .trim()
          .slice(0, STOREFRONT_LIMITS.HERO_HEADLINE_MAX),
        heroSubtext: next.heroSubtext
          .trim()
          .slice(0, STOREFRONT_LIMITS.HERO_SUBTEXT_MAX),
        showOutOfStock: Boolean(next.showOutOfStock),
        ownerId: effectiveOwnerId,
        updatedAt: serverTimestamp(),
      };
      const mode = await runOfflineSafeWrite(
        () => setDoc(doc(db, 'storefront_meta', 'main'), payload),
        OperationType.WRITE,
        'storefront_meta/main'
      );
      showNotice(
        mode === 'offline'
          ? 'Sayt ayarları oflayn yadda saxlanıldı'
          : 'Onlayn sayt məlumatları yeniləndi'
      );
    },
    [user, showNotice]
  );

  const handleTogglePublicProductVisibility = useCallback(
    async (product: Product, nextVisible: boolean) => {
      if (!user) return;
      const mode = await runOfflineSafeWrite(
        () =>
          setDoc(
            doc(db, 'public_products', product.id),
            buildPublicProductPayload(product, nextVisible, user.uid)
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
    [user, showNotice]
  );

  const handleUpdatePublicOrderStatus = useCallback(
    async (orderId: string, status: PublicOrderStatus) => {
      if (!user) return;
      await runOfflineSafeWrite(
        () =>
          updateDoc(doc(db, 'public_orders', orderId), {
            status,
            updatedAt: serverTimestamp(),
          }),
        OperationType.UPDATE,
        `public_orders/${orderId}`
      );
      showNotice('Sifariş statusu yeniləndi');
    },
    [user, showNotice]
  );

  const handleFetchStocktakeItems = useCallback(
    async (stocktakeId: string): Promise<StocktakeItemRecord[]> => {
      if (!user) return [];
      const itemsPath = `stocktakes/${stocktakeId}/items`;
      try {
        const snap = await getDocs(
          query(
            collection(db, 'stocktakes', stocktakeId, 'items'),
            where('ownerId', '==', user.uid)
          )
        );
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
    [user]
  );

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      if (deleteTargetProduct) {
        const path = `products/${deleteTargetProduct.id}`;
        const hasPublicCopy = publicProductsRef.current.some(
          (p) => p.id === deleteTargetProduct.id
        );
        const batch = writeBatch(db);
        batch.delete(doc(db, 'products', deleteTargetProduct.id));
        if (hasPublicCopy) {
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
              const itemSnap = await getDocs(
                query(
                  collection(db, 'stocktakes', stocktakeId, 'items'),
                  where('ownerId', '==', user.uid)
                )
              );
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
      const match = products.find(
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
    [scannerTarget, products, showNotice]
  );

  const productIconMap = useMemo(() => {
    const map = new Map<string, StationeryIconId>();
    for (const p of products) {
      if (p.icon) {
        map.set(p.id, p.icon);
      }
    }
    return map;
  }, [products]);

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

  if (appRoute === 'site') {
    return (
      <>
        <PublicStorefront
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigatePanel={() => navigateAppRoute('panel')}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (!authReady || !accessChecked) {
    return (
      <div className="min-h-screen bg-[#F0F4F9] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Sistem yüklənir...
        </div>
      </div>
    );
  }

  if (!user || !isAuthorizedStoreUser) {
    return (
      <>
        <AuthScreen
          unauthorizedEmail={
            user && !isAuthorizedStoreUser ? user.email || 'naməlum hesab' : null
          }
          authError={authError}
          busy={authBusy}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onOpenPublicSite={() => navigateAppRoute('site')}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <>
      <GlobalBarcodeListener
        enabled={appRoute === 'panel' && isAuthorizedStoreUser && !isScreenLocked}
        onScan={handleGlobalBarcodeScan}
      />

      <InventoryDashboard
        activeView={activeView}
        onChangeActiveView={setActiveView}
        userUid={user.uid}
        userEmail={user.email || OWNER_EMAIL}
        isAdmin={isAdmin}
        theme={theme}
        onToggleTheme={toggleTheme}
        products={products}
        customCategories={categories}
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
        publicProducts={publicProducts}
        publicOrders={publicOrders}
        storefrontMeta={storefrontMeta}
        onOpenPublicSite={() => navigateAppRoute('site')}
        onSyncAllToStorefront={handleSyncAllToStorefront}
        onSaveStorefrontMeta={handleSaveStorefrontMeta}
        onTogglePublicProductVisibility={handleTogglePublicProductVisibility}
        onUpdatePublicOrderStatus={handleUpdatePublicOrderStatus}
        onRequestDeletePublicOrder={(order) => setDeleteTargetPublicOrder(order)}
      />

      <ProductDrawer
        isOpen={drawerOpen}
        mode={drawerMode}
        product={editingProduct}
        initialBarcode={initialBarcode}
        categories={categories.map((c) => c.name)}
        existingProducts={products}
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
        products={products}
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
          userEmail={user.email || OWNER_EMAIL}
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
