import type { Timestamp } from 'firebase/firestore';

export const FIELD_LIMITS = {
  NAME_MAX: 160,
  BARCODE_MAX: 64,
  BARCODE_FORMAT_MAX: 32,
  CATEGORY_MAX: 64,
  SUBCATEGORY_MAX: 64,
  BRAND_MAX: 80,
  UNIT_MAX: 24,
  SHELF_MAX: 64,
  NOTES_MAX: 500,
  ICON_MAX: 40,
  DIMENSIONS_MAX: 64,
  COLOR_MAX: 40,
  PACK_SIZE_MAX: 40,
  ORIGIN_COUNTRY_MAX: 64,
  IMAGE_URL_MAX: 500,
  IMAGE_DATA_URL_MAX: 150000,
  NUMERIC_MAX: 100000000,
} as const;

export type UsageScope = 'school' | 'office' | 'both';

export const STATIONERY_ICON_IDS = [
  'pen',
  'pencil',
  'notebook',
  'eraser',
  'marker',
  'ruler',
  'folder',
  'paper',
  'glue_tape',
  'scissors_stapler',
  'paint_brush',
  'office_supplies',
  'toy',
  'bag',
  'book',
  'battery',
  'stationery_default',
] as const;

export type StationeryIconId = (typeof STATIONERY_ICON_IDS)[number];

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BARCODE_PATTERN = /^[A-Za-z0-9_\-./+:=?&%# ]+$/;

export const DEFAULT_CATEGORIES = [
  'Yazı alətləri',
  'Kağız və dəftər məhsulları',
  'Ofis təşkilatçıları və arxivləmə',
  'Məktəb çantaları və rəsm ləvazimatları',
  'Ofis texnikası və sərf materialları',
  'Kağız və Dəftər',
  'Qələm və Marker',
  'Qovluq və Arxiv',
  'Ofis Texnikası',
  'Yapışqan və Skotç',
  'Masaüstü Ləvazimat',
  'Digər',
] as const;

export const UNIT_OPTIONS = [
  'ədəd',
  'qutu',
  'paket',
  'dəst',
  'rulon',
  'bağlama',
] as const;

export interface Product {
  id: string;
  name: string;
  barcode: string;
  barcodeFormat: string;
  category: string;
  brand?: string;
  quantity: number;
  unit: string;
  purchasePrice?: number;
  salePrice: number;
  minStock?: number;
  shelfLocation?: string;
  notes?: string;
  icon?: StationeryIconId;
  subCategory?: string;
  usageScope?: UsageScope;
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
  imageUrl?: string;
  imageDataUrl?: string;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProductFormValues {
  name: string;
  barcode: string;
  barcodeFormat: string;
  category: string;
  brand: string;
  quantity: string;
  unit: string;
  purchasePrice: string;
  salePrice: string;
  minStock: string;
  shelfLocation: string;
  notes: string;
  icon: string;
  subCategory: string;
  usageScope: '' | UsageScope;
  compareAtPrice: string;
  wholesalePrice: string;
  wholesaleMinQty: string;
  bulkPrice: string;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isBundle: boolean;
  dimensions: string;
  color: string;
  packSize: string;
  originCountry: string;
  imageUrl: string;
  imageDataUrl: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  subCategories?: string[];
  sortOrder?: number;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type PaymentMethod = 'cash' | 'card' | 'c2c' | 'mobile' | 'transfer';
export type ThermalPaperWidth = '80mm' | '58mm';

export function formatPaymentMethodLabel(method?: PaymentMethod): string {
  switch (method) {
    case 'card':
      return 'Bank kartı';
    case 'c2c':
      return 'C2C (Kartdan karta)';
    case 'mobile':
      return 'Mobil ödəniş';
    case 'transfer':
      return 'Köçürmə';
    case 'cash':
    default:
      return 'Nağd';
  }
}

export const RETURN_LIMITS = {
  REASON_MAX: 160,
} as const;

export interface SaleRecord {
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  purchasePrice?: number;
  totalAmount: number;
  discountAmount?: number;
  ownerId: string;
  receiptNumber?: string;
  paymentMethod?: PaymentMethod;
  cashierEmail?: string;
  soldAt: Timestamp | null;
  returnedQuantity?: number;
  returnedAmount?: number;
  returnReason?: string;
  returnedAt?: Timestamp | null;
}

export function getNetSaleQuantity(sale: SaleRecord): number {
  const returned = typeof sale.returnedQuantity === 'number' ? sale.returnedQuantity : 0;
  return Math.max(0, Math.round((sale.quantity - returned) * 100) / 100);
}

export function getNetSaleAmount(sale: SaleRecord): number {
  const returned = typeof sale.returnedAmount === 'number' ? sale.returnedAmount : 0;
  return Math.max(0, Math.round((sale.totalAmount - returned) * 100) / 100);
}

export function getSaleUnitCost(
  sale: SaleRecord,
  productCostMap?: Map<string, number>
): number | undefined {
  if (
    typeof sale.purchasePrice === 'number' &&
    !Number.isNaN(sale.purchasePrice) &&
    sale.purchasePrice >= 0
  ) {
    return sale.purchasePrice;
  }
  const fallback = productCostMap?.get(sale.productId);
  if (typeof fallback === 'number' && !Number.isNaN(fallback) && fallback >= 0) {
    return fallback;
  }
  return undefined;
}

export function getSaleCostAmount(
  sale: SaleRecord,
  productCostMap?: Map<string, number>
): number | null {
  const netQty = getNetSaleQuantity(sale);
  if (netQty <= 0) {
    return 0;
  }
  const unitCost = getSaleUnitCost(sale, productCostMap);
  if (unitCost === undefined) {
    return null;
  }
  return Math.round(unitCost * netQty * 100) / 100;
}

export function getSaleNetProfit(
  sale: SaleRecord,
  productCostMap?: Map<string, number>
): number | null {
  const cost = getSaleCostAmount(sale, productCostMap);
  if (cost === null) {
    return null;
  }
  return Math.round((getNetSaleAmount(sale) - cost) * 100) / 100;
}

export const MIN_MARKUP_OVER_COST_MULTIPLIER = 1.1;

export function getMinAllowedSalePrice(purchasePrice?: number): number | null {
  if (typeof purchasePrice !== 'number' || !Number.isFinite(purchasePrice)) {
    return null;
  }
  if (purchasePrice <= 0) {
    return 0;
  }
  return Math.round(purchasePrice * MIN_MARKUP_OVER_COST_MULTIPLIER * 100) / 100;
}

export function getMaxItemDiscountAmount(
  unitPrice: number,
  quantity: number,
  purchasePrice?: number
): number {
  const gross = Math.round(Math.max(0, unitPrice) * Math.max(0, quantity) * 100) / 100;
  const minUnit = getMinAllowedSalePrice(purchasePrice);
  if (minUnit === null || minUnit <= 0) {
    return gross;
  }
  const minLine = Math.round(minUnit * Math.max(0, quantity) * 100) / 100;
  return Math.max(0, Math.round((gross - minLine) * 100) / 100);
}

export const RETURN_WINDOW_DAYS = 14;
export const RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export function getSaleTimestampMs(sale: Pick<SaleRecord, 'soldAt' | 'id'>): number {
  if (sale.soldAt && typeof sale.soldAt.toMillis === 'function') {
    return sale.soldAt.toMillis();
  }
  const match = /_(\d{13})_/.exec(sale.id);
  if (match) {
    const parsed = Number(match[1]);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function isSaleWithinReturnWindow(
  sale: Pick<SaleRecord, 'soldAt' | 'id'>,
  nowMs: number = Date.now()
): boolean {
  const ms = getSaleTimestampMs(sale);
  if (ms <= 0) {
    return sale.soldAt === null;
  }
  return nowMs - ms <= RETURN_WINDOW_MS;
}

export function canReturnSale(sale: SaleRecord, nowMs: number = Date.now()): boolean {
  return getNetSaleQuantity(sale) > 0 && isSaleWithinReturnWindow(sale, nowMs);
}

export type ReceiptTemplateId = 'classic' | 'modern' | 'compact' | 'detailed';
export type ReceiptFontScale = 'compact' | 'normal' | 'large';
export type ReceiptDividerStyle = 'dashed' | 'solid' | 'double';
export type ReceiptLogoPreset =
  | 'none'
  | 'stationery'
  | 'bag'
  | 'book'
  | 'star'
  | 'crown';
export type ReceiptPromoStyle = 'boxed' | 'inverted' | 'plain';

export interface ReceiptTemplateMeta {
  id: ReceiptTemplateId;
  name: string;
  description: string;
  badge: string;
}

export const RECEIPT_TEMPLATES: ReceiptTemplateMeta[] = [
  {
    id: 'modern',
    name: 'Müasir Kassa',
    description: 'Qara başlıq zolağı, təmiz sətirlər və kontrastlı yekun bloku',
    badge: 'Tövsiyə',
  },
  {
    id: 'classic',
    name: 'Klassik Termal',
    description: 'Müasirləşdirilmiş standart kassa çeki, barkod və aydın cədvəl',
    badge: 'Standart',
  },
  {
    id: 'compact',
    name: 'Kompakt Ekonom',
    description: 'Kağıza qənaət edən sıx düzülüş və sürətli oxunuş',
    badge: 'Qənaətcil',
  },
  {
    id: 'detailed',
    name: 'Rəsmi / Detallı',
    description: 'Çərçivəli başlıq, VÖEN bloku, sıra cədvəli və imza xətti',
    badge: 'Rəsmi',
  },
];

export const RECEIPT_LOGO_PRESETS: Array<{
  id: ReceiptLogoPreset;
  label: string;
}> = [
  { id: 'none', label: 'Logosuz' },
  { id: 'stationery', label: 'Dəftərxana' },
  { id: 'bag', label: 'Mağaza' },
  { id: 'book', label: 'Kitab' },
  { id: 'star', label: 'Ulduz' },
  { id: 'crown', label: 'Premium' },
];

export const RECEIPT_PROMO_SUGGESTIONS: string[] = [
  'Yeni iliniz mübarək!',
  'Bayramınız mübarək!',
  'Novruz bayramınız mübarək!',
  'Yeni tədris iliniz uğurlu olsun!',
  'Bizi seçdiyiniz üçün təşəkkürlər!',
];

export const LOGO_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export const RECEIPT_LIMITS = {
  STORE_NAME_MAX: 80,
  SUBTITLE_MAX: 100,
  ADDRESS_MAX: 140,
  PHONE_MAX: 40,
  TAX_ID_MAX: 40,
  FOOTER_NOTE_MAX: 160,
  RECEIPT_NUMBER_MAX: 40,
  HEADER_BADGE_MAX: 40,
  LOGO_DATA_URL_MAX: 45000,
  PROMO_BANNER_MAX: 160,
} as const;

export interface ReceiptSettings {
  storeName: string;
  subtitle: string;
  address: string;
  phone: string;
  taxId: string;
  footerNote: string;
  paperWidth: ThermalPaperWidth;
  templateId: ReceiptTemplateId;
  headerBadge: string;
  showBarcode: boolean;
  showItemBarcodes: boolean;
  showCashier: boolean;
  showPaymentMethod: boolean;
  showTaxId: boolean;
  fontScale: ReceiptFontScale;
  dividerStyle: ReceiptDividerStyle;
  showLogo: boolean;
  logoPreset: ReceiptLogoPreset;
  logoDataUrl: string;
  promoBanner: string;
  promoBannerUppercase: boolean;
  promoBannerStyle: ReceiptPromoStyle;
}

export const DEFAULT_RECEIPT_SETTINGS: ReceiptSettings = {
  storeName: 'MƏKTƏBLİ',
  subtitle: 'Dəftərxana Sistemi',
  address: '',
  phone: '',
  taxId: '',
  footerNote: 'Alış-verişiniz üçün təşəkkür edirik!',
  paperWidth: '80mm',
  templateId: 'modern',
  headerBadge: 'SATIŞ ÇEKİ',
  showBarcode: true,
  showItemBarcodes: false,
  showCashier: true,
  showPaymentMethod: true,
  showTaxId: true,
  fontScale: 'normal',
  dividerStyle: 'dashed',
  showLogo: true,
  logoPreset: 'stationery',
  logoDataUrl: '',
  promoBanner: '',
  promoBannerUppercase: false,
  promoBannerStyle: 'boxed',
};

export function isValidReceiptTemplateId(val: unknown): val is ReceiptTemplateId {
  return val === 'classic' || val === 'modern' || val === 'compact' || val === 'detailed';
}

export function isValidReceiptFontScale(val: unknown): val is ReceiptFontScale {
  return val === 'compact' || val === 'normal' || val === 'large';
}

export function isValidReceiptDividerStyle(val: unknown): val is ReceiptDividerStyle {
  return val === 'dashed' || val === 'solid' || val === 'double';
}

export function isValidReceiptLogoPreset(val: unknown): val is ReceiptLogoPreset {
  return (
    val === 'none' ||
    val === 'stationery' ||
    val === 'bag' ||
    val === 'book' ||
    val === 'star' ||
    val === 'crown'
  );
}

export function isValidReceiptPromoStyle(val: unknown): val is ReceiptPromoStyle {
  return val === 'boxed' || val === 'inverted' || val === 'plain';
}

export function formatPromoBannerText(
  text: string,
  uppercase: boolean
): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return uppercase ? trimmed.toLocaleUpperCase('az-AZ') : trimmed;
}

export function sanitizeReceiptSettings(
  input: Partial<ReceiptSettings> | Record<string, unknown>
): ReceiptSettings {
  const raw = input as Record<string, unknown>;
  const storeName =
    typeof raw.storeName === 'string' && raw.storeName.trim()
      ? raw.storeName.trim().slice(0, RECEIPT_LIMITS.STORE_NAME_MAX)
      : DEFAULT_RECEIPT_SETTINGS.storeName;

  const rawLogoDataUrl =
    typeof raw.logoDataUrl === 'string' ? raw.logoDataUrl.trim() : '';
  const safeLogoDataUrl =
    rawLogoDataUrl.length <= RECEIPT_LIMITS.LOGO_DATA_URL_MAX &&
    LOGO_DATA_URL_PATTERN.test(rawLogoDataUrl)
      ? rawLogoDataUrl
      : '';

  return {
    storeName,
    subtitle:
      typeof raw.subtitle === 'string'
        ? raw.subtitle.trim().slice(0, RECEIPT_LIMITS.SUBTITLE_MAX)
        : '',
    address:
      typeof raw.address === 'string'
        ? raw.address.trim().slice(0, RECEIPT_LIMITS.ADDRESS_MAX)
        : '',
    phone:
      typeof raw.phone === 'string'
        ? raw.phone.trim().slice(0, RECEIPT_LIMITS.PHONE_MAX)
        : '',
    taxId:
      typeof raw.taxId === 'string'
        ? raw.taxId.trim().slice(0, RECEIPT_LIMITS.TAX_ID_MAX)
        : '',
    footerNote:
      typeof raw.footerNote === 'string'
        ? raw.footerNote.trim().slice(0, RECEIPT_LIMITS.FOOTER_NOTE_MAX)
        : DEFAULT_RECEIPT_SETTINGS.footerNote,
    paperWidth: raw.paperWidth === '58mm' ? '58mm' : '80mm',
    templateId: isValidReceiptTemplateId(raw.templateId)
      ? raw.templateId
      : DEFAULT_RECEIPT_SETTINGS.templateId,
    headerBadge:
      typeof raw.headerBadge === 'string'
        ? raw.headerBadge.trim().slice(0, RECEIPT_LIMITS.HEADER_BADGE_MAX)
        : DEFAULT_RECEIPT_SETTINGS.headerBadge,
    showBarcode:
      typeof raw.showBarcode === 'boolean'
        ? raw.showBarcode
        : DEFAULT_RECEIPT_SETTINGS.showBarcode,
    showItemBarcodes:
      typeof raw.showItemBarcodes === 'boolean'
        ? raw.showItemBarcodes
        : DEFAULT_RECEIPT_SETTINGS.showItemBarcodes,
    showCashier:
      typeof raw.showCashier === 'boolean'
        ? raw.showCashier
        : DEFAULT_RECEIPT_SETTINGS.showCashier,
    showPaymentMethod:
      typeof raw.showPaymentMethod === 'boolean'
        ? raw.showPaymentMethod
        : DEFAULT_RECEIPT_SETTINGS.showPaymentMethod,
    showTaxId:
      typeof raw.showTaxId === 'boolean'
        ? raw.showTaxId
        : DEFAULT_RECEIPT_SETTINGS.showTaxId,
    fontScale: isValidReceiptFontScale(raw.fontScale)
      ? raw.fontScale
      : DEFAULT_RECEIPT_SETTINGS.fontScale,
    dividerStyle: isValidReceiptDividerStyle(raw.dividerStyle)
      ? raw.dividerStyle
      : DEFAULT_RECEIPT_SETTINGS.dividerStyle,
    showLogo:
      typeof raw.showLogo === 'boolean'
        ? raw.showLogo
        : DEFAULT_RECEIPT_SETTINGS.showLogo,
    logoPreset: isValidReceiptLogoPreset(raw.logoPreset)
      ? raw.logoPreset
      : DEFAULT_RECEIPT_SETTINGS.logoPreset,
    logoDataUrl: safeLogoDataUrl,
    promoBanner:
      typeof raw.promoBanner === 'string'
        ? raw.promoBanner.trim().slice(0, RECEIPT_LIMITS.PROMO_BANNER_MAX)
        : DEFAULT_RECEIPT_SETTINGS.promoBanner,
    promoBannerUppercase:
      typeof raw.promoBannerUppercase === 'boolean'
        ? raw.promoBannerUppercase
        : DEFAULT_RECEIPT_SETTINGS.promoBannerUppercase,
    promoBannerStyle: isValidReceiptPromoStyle(raw.promoBannerStyle)
      ? raw.promoBannerStyle
      : DEFAULT_RECEIPT_SETTINGS.promoBannerStyle,
  };
}

export interface ScreenLockSettings {
  lockEnabled: boolean;
  lockTimeoutSeconds: number;
  lockPinHash?: string;
  lockPinSalt?: string;
  lockPinLength?: number;
}

export const DEFAULT_SCREEN_LOCK_SETTINGS: ScreenLockSettings = {
  lockEnabled: false,
  lockTimeoutSeconds: 180,
};

export interface CheckoutCartItem {
  product: Product;
  quantity: number;
  unitPriceOverride?: number;
  discountAmount?: number;
  discountPercent?: number;
}

export interface ReceiptLineItem {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountAmount?: number;
  lineTotal: number;
}

export interface ReceiptData {
  receiptNumber: string;
  issuedAt: Date;
  cashierLabel: string;
  paymentMethod: PaymentMethod;
  items: ReceiptLineItem[];
  subtotalAmount?: number;
  discountAmount?: number;
  totalAmount: number;
  cashReceived?: number;
  changeAmount?: number;
}

export const AUTH_LIMITS = {
  EMAIL_MAX: 160,
  LABEL_MAX: 80,
} as const;

export const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export interface AuthorizedUser {
  id: string;
  email: string;
  label?: string;
  uid?: string;
  addedBy: string;
  createdAt: Timestamp | null;
}

export interface BarcodeScanResult {
  code: string;
  format: string;
}

export const DEBT_LIMITS = {
  NAME_MAX: 160,
  PHONE_MAX: 40,
  REF_MAX: 40,
  NOTES_MAX: 500,
  TX_NOTE_MAX: 200,
} as const;

export type DebtDirection = 'receivable' | 'payable';
export type DebtTransactionType = 'initial' | 'charge' | 'payment';

export interface DebtRecord {
  id: string;
  direction: DebtDirection;
  counterpartyName: string;
  phone?: string;
  referenceNo?: string;
  totalAmount: number;
  paidAmount: number;
  dueDate?: string;
  notes?: string;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DebtTransaction {
  id: string;
  debtId: string;
  ownerId: string;
  type: DebtTransactionType;
  amount: number;
  note?: string;
  createdAt: Timestamp | null;
}

export function getDebtRemainingAmount(debt: Pick<DebtRecord, 'totalAmount' | 'paidAmount'>): number {
  return Math.max(0, Math.round((debt.totalAmount - debt.paidAmount) * 100) / 100);
}

export function isDebtOverdue(
  debt: Pick<DebtRecord, 'totalAmount' | 'paidAmount' | 'dueDate'>,
  todayKey: string
): boolean {
  if (!debt.dueDate) return false;
  return getDebtRemainingAmount(debt) > 0 && debt.dueDate < todayKey;
}

export const STOCKTAKE_LIMITS = {
  TITLE_MAX: 120,
  NOTES_MAX: 500,
} as const;

export type StocktakeScope = 'full' | 'counted_only';

export interface StocktakeRecord {
  id: string;
  title: string;
  scope: StocktakeScope;
  appliedToInventory: boolean;
  countedProductCount: number;
  matchedCount: number;
  shortageCount: number;
  surplusCount: number;
  shortageUnits: number;
  surplusUnits: number;
  shortageValue: number;
  surplusValue: number;
  notes?: string;
  createdByEmail?: string;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StocktakeItemRecord {
  id: string;
  stocktakeId: string;
  ownerId: string;
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  diffQty: number;
  unitCost?: number;
  unitPrice: number;
  diffValue: number;
  createdAt: Timestamp | null;
}

export interface StocktakeLineDraft {
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  unitCost?: number;
  unitPrice: number;
  lastScannedAt?: number;
}

export const STOREFRONT_LIMITS = {
  STORE_NAME_MAX: 80,
  SUBTITLE_MAX: 120,
  ADDRESS_MAX: 140,
  PHONE_MAX: 40,
  WHATSAPP_MAX: 40,
  WORKING_HOURS_MAX: 80,
  HERO_HEADLINE_MAX: 120,
  HERO_SUBTEXT_MAX: 240,
  USER_NOTICE_BADGE_MAX: 40,
  USER_NOTICE_TITLE_MAX: 120,
  USER_NOTICE_MESSAGE_MAX: 360,
  USER_NOTICE_HIGHLIGHT_MAX: 120,
  USER_NOTICE_CTA_LABEL_MAX: 40,
  USER_NOTICE_CTA_TARGET_MAX: 120,
} as const;

export const PUBLIC_ORDER_LIMITS = {
  ORDER_NUMBER_MAX: 40,
  CUSTOMER_NAME_MAX: 120,
  CUSTOMER_PHONE_MAX: 40,
  DELIVERY_ADDRESS_MAX: 240,
  NOTE_MAX: 500,
  COMPANY_NAME_MAX: 160,
  TAX_ID_MAX: 20,
  CONTACT_PERSON_MAX: 120,
  PROMO_CODE_MAX: 32,
  MAX_ITEMS: 40,
} as const;

export interface PublicProduct {
  id: string;
  productId: string;
  name: string;
  category: string;
  brand?: string;
  unit: string;
  salePrice: number;
  stockQuantity: number;
  inStock: boolean;
  icon?: StationeryIconId;
  sku?: string;
  subCategory?: string;
  usageScope?: UsageScope;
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
  description?: string;
  imageKey?: string;
  imageUrl?: string;
  imageDataUrl?: string;
  visible: boolean;
  ownerId: string;
  ownerEmail?: string;
  updatedAt: Timestamp | null;
}

export interface StorefrontCategoryConfig {
  name: string;
  subCategories: string[];
}

export interface StorefrontMeta {
  storeName: string;
  subtitle: string;
  address: string;
  phone: string;
  whatsapp: string;
  workingHours: string;
  heroHeadline: string;
  heroSubtext: string;
  showOutOfStock: boolean;
  courierFee?: number;
  freeCourierThreshold?: number;
  brands?: string[];
  storefrontCategories?: StorefrontCategoryConfig[];
  promoBannerEnabled?: boolean;
  promoBannerBadge?: string;
  promoBannerText?: string;
  promoBannerLink?: string;
  newYearThemeEnabled?: boolean;
  userNoticeEnabled?: boolean;
  userNoticeBadge?: string;
  userNoticeTitle?: string;
  userNoticeMessage?: string;
  userNoticeHighlight?: string;
  userNoticeCtaLabel?: string;
  userNoticeCtaTarget?: string;
  userNoticeRevision?: number;
  ownerId: string;
  ownerEmail?: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_STOREFRONT_META: Omit<StorefrontMeta, 'ownerId'> = {
  storeName: 'Məktəbli',
  subtitle: 'Məktəb, Ofis və Korporativ Təchizat',
  address: '',
  phone: '',
  whatsapp: '',
  workingHours: 'B.e–Şənbə 09:00 – 20:00',
  heroHeadline: 'Məktəb, ofis və korporativ təchizat üçün vahid platforma',
  heroSubtext:
    'Pərakəndə və topdan sifarişlər, e-Qaimə dəstəyi, anbarla canlı sinxronlaşma və Bakı daxili sürətli çatdırılma.',
  showOutOfStock: false,
  courierFee: 5,
  freeCourierThreshold: 100,
  brands: [],
  storefrontCategories: [],
  promoBannerEnabled: false,
  promoBannerBadge: 'AKSİYA',
  promoBannerText: '',
  promoBannerLink: '',
  newYearThemeEnabled: true,
  userNoticeEnabled: true,
  userNoticeBadge: 'YENİ İL KAMPANİYASI',
  userNoticeTitle: 'Yeni İliniz Mübarək! Bayram Endirimləri Başladı',
  userNoticeMessage:
    'Yeni il münasibətilə bütün məktəb, ofis və hədiyyəlik dəftərxana məhsullarına xüsusi endirim kampaniyası başladı. Seçiminizi elə indi edin!',
  userNoticeHighlight:
    'Seçilmiş məhsullarda xüsusi bayram endirimləri və topdan korporativ tariflər sizi gözləyir',
  userNoticeCtaLabel: 'Endirimlərə Bax',
  userNoticeCtaTarget: 'discounts',
  userNoticeRevision: 1,
};

export const PROMO_CODE_PATTERN = /^[A-Z0-9_\-]+$/;

export interface PromoCodeRecord {
  id: string;
  code: string;
  label: string;
  percent: number;
  minSubtotal: number;
  expiresAt?: string;
  usageLimit?: number;
  usedCount: number;
  active: boolean;
  ownerId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type PublicOrderStatus =
  | 'new'
  | 'confirmed'
  | 'preparing'
  | 'shipping'
  | 'completed'
  | 'cancelled';

export type PublicOrderCustomerType = 'retail' | 'corporate';
export type PublicOrderDeliveryMethod = 'courier' | 'pickup';
export type PublicOrderPaymentMethod =
  | 'cash_on_delivery'
  | 'online_card'
  | 'bank_transfer';

export interface PublicOrderItem {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PublicOrder {
  id: string;
  orderNumber: string;
  storeOwnerId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  note?: string;
  items: PublicOrderItem[];
  itemCount: number;
  totalAmount: number;
  status: PublicOrderStatus;
  stockDeducted?: boolean;
  customerType?: PublicOrderCustomerType;
  companyName?: string;
  companyTaxId?: string;
  contactPerson?: string;
  requiresEInvoice?: boolean;
  deliveryMethod?: PublicOrderDeliveryMethod;
  paymentMethod?: PublicOrderPaymentMethod;
  promoCode?: string;
  discountAmount?: number;
  deliveryFee?: number;
  subtotalAmount?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
export type SortOption = 'updated_desc' | 'name_asc' | 'qty_asc' | 'price_desc';
export type ActiveView =
  | 'pos'
  | 'home'
  | 'search'
  | 'inventory'
  | 'low_stock'
  | 'categories'
  | 'stocktake'
  | 'sales'
  | 'debts'
  | 'orders'
  | 'customers'
  | 'campaigns'
  | 'user_notice'
  | 'storefront'
  | 'users'
  | 'settings';
