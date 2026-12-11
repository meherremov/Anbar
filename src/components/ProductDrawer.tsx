import {
  Camera,
  Check,
  ChevronDown,
  ImagePlus,
  Link2,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  DEFAULT_CATEGORIES,
  FIELD_LIMITS,
  UNIT_OPTIONS,
  type BarcodeScanResult,
  type Product,
  type ProductFormValues,
  type UsageScope,
} from '../types/inventory';
import {
  generateInternalBarcode,
  parseLocaleNumber,
  validateAndSanitizeProduct,
  type ValidatedProductPayload,
} from '../utils/barcodeDecoder';
import { compressProductImageFile } from '../utils/imageCompressor';
import {
  resolveStationeryIconId,
  STATIONERY_ICON_OPTIONS,
} from '../utils/stationeryAssets';
import { BarcodeGraphic } from './BarcodeGraphic';
import { ProductThumb } from './ProductThumb';

interface ProductDrawerProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  product: Product | null;
  initialBarcode?: BarcodeScanResult | null;
  categories: string[];
  managedBrands?: string[];
  subCategoriesByCategory?: Record<string, string[]>;
  existingProducts: Product[];
  onClose: () => void;
  onCreate: (payload: ValidatedProductPayload) => Promise<void>;
  onUpdate: (productId: string, payload: ValidatedProductPayload) => Promise<void>;
  onDeleteRequest: (product: Product) => void;
  onSelectExistingProduct: (product: Product) => void;
  onOpenScannerForField: (tab: 'camera' | 'gallery') => void;
  scannedBarcodeOverride: BarcodeScanResult | null;
  onConsumeScannedOverride: () => void;
  onAddCategory: (name: string) => Promise<void>;
}

function toFormValues(
  product: Product | null,
  initialBarcode: BarcodeScanResult | null | undefined,
  defaultCategory: string
): ProductFormValues {
  if (product) {
    return {
      name: product.name,
      barcode: product.barcode,
      barcodeFormat: product.barcodeFormat || 'MANUAL',
      category: product.category || defaultCategory,
      brand: product.brand || '',
      quantity: String(product.quantity),
      unit: product.unit || 'ədəd',
      purchasePrice:
        typeof product.purchasePrice === 'number' ? String(product.purchasePrice) : '',
      salePrice: String(product.salePrice),
      minStock: typeof product.minStock === 'number' ? String(product.minStock) : '5',
      shelfLocation: product.shelfLocation || '',
      notes: product.notes || '',
      icon: product.icon || '',
      subCategory: product.subCategory || '',
      usageScope: product.usageScope || '',
      compareAtPrice:
        typeof product.compareAtPrice === 'number'
          ? String(product.compareAtPrice)
          : '',
      wholesalePrice:
        typeof product.wholesalePrice === 'number'
          ? String(product.wholesalePrice)
          : '',
      wholesaleMinQty:
        typeof product.wholesaleMinQty === 'number'
          ? String(product.wholesaleMinQty)
          : '',
      bulkPrice:
        typeof product.bulkPrice === 'number' ? String(product.bulkPrice) : '',
      isBestSeller: Boolean(product.isBestSeller),
      isNewArrival: Boolean(product.isNewArrival),
      isBundle: Boolean(product.isBundle),
      dimensions: product.dimensions || '',
      color: product.color || '',
      packSize: product.packSize || '',
      originCountry: product.originCountry || '',
      imageUrl: product.imageUrl || '',
      imageDataUrl: product.imageDataUrl || '',
    };
  }

  return {
    name: '',
    barcode: initialBarcode?.code || '',
    barcodeFormat: initialBarcode?.format || 'MANUAL',
    category: defaultCategory,
    brand: '',
    quantity: '1',
    unit: 'ədəd',
    purchasePrice: '',
    salePrice: '',
    minStock: '5',
    shelfLocation: '',
    notes: '',
    icon: '',
    subCategory: '',
    usageScope: '',
    compareAtPrice: '',
    wholesalePrice: '',
    wholesaleMinQty: '',
    bulkPrice: '',
    isBestSeller: false,
    isNewArrival: false,
    isBundle: false,
    dimensions: '',
    color: '',
    packSize: '',
    originCountry: '',
    imageUrl: '',
    imageDataUrl: '',
  };
}

export function ProductDrawer({
  isOpen,
  mode,
  product,
  initialBarcode,
  categories,
  managedBrands = [],
  subCategoriesByCategory = {},
  existingProducts,
  onClose,
  onCreate,
  onUpdate,
  onDeleteRequest,
  onSelectExistingProduct,
  onOpenScannerForField,
  scannedBarcodeOverride,
  onConsumeScannedOverride,
  onAddCategory,
}: ProductDrawerProps) {
  const allCategories = useMemo(() => {
    const merged = new Set<string>([...DEFAULT_CATEGORIES, ...categories]);
    if (product?.category) {
      merged.add(product.category);
    }
    return Array.from(merged);
  }, [categories, product?.category]);

  const brandSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const b of managedBrands) {
      if (b.trim()) set.add(b.trim());
    }
    for (const p of existingProducts) {
      if (p.brand?.trim()) set.add(p.brand.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'az'));
  }, [managedBrands, existingProducts]);

  const [form, setForm] = useState<ProductFormValues>(() =>
    toFormValues(product, initialBarcode, allCategories[0] || 'Digər')
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingImage, setUploadingImage] = useState<boolean>(false);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [newCategoryName, setNewCategoryName] = useState<string>('');
  const [showNewCategoryInput, setShowNewCategoryInput] = useState<boolean>(false);
  const [showStorefrontSection, setShowStorefrontSection] = useState<boolean>(false);

  const lastSavedSerializedRef = useRef<string>('');
  const isInitialMountRef = useRef<boolean>(true);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  const subCategorySuggestions = useMemo(() => {
    const list = subCategoriesByCategory[form.category] || [];
    const set = new Set<string>(list);
    for (const p of existingProducts) {
      if (p.category === form.category && p.subCategory?.trim()) {
        set.add(p.subCategory.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'az'));
  }, [subCategoriesByCategory, form.category, existingProducts]);

  useEffect(() => {
    if (!isOpen) return;
    const initial = toFormValues(product, initialBarcode, allCategories[0] || 'Digər');
    setForm(initial);
    setError(null);
    setAutoSaveState('idle');
    setShowNewCategoryInput(false);
    setNewCategoryName('');
    setShowStorefrontSection(
      Boolean(
        product &&
          (product.wholesalePrice ||
            product.bulkPrice ||
            product.compareAtPrice ||
            product.usageScope ||
            product.subCategory ||
            product.dimensions ||
            product.color ||
            product.packSize ||
            product.originCountry ||
            product.isBestSeller ||
            product.isNewArrival ||
            product.isBundle)
      )
    );
    lastSavedSerializedRef.current = JSON.stringify(initial);
    isInitialMountRef.current = true;
  }, [isOpen, mode, product?.id, product?.barcode, initialBarcode?.code]);

  // Apply barcode scanned from Camera/Gallery modal or GlobalBarcodeListener while drawer is open
  useEffect(() => {
    if (isOpen && scannedBarcodeOverride) {
      setForm((prev) => {
        if (!prev.name.trim()) {
          window.setTimeout(() => nameInputRef.current?.focus(), 0);
        }
        return {
          ...prev,
          barcode: scannedBarcodeOverride.code,
          barcodeFormat: scannedBarcodeOverride.format,
        };
      });
      setError(null);
      onConsumeScannedOverride();
    }
  }, [isOpen, scannedBarcodeOverride, onConsumeScannedOverride]);

  const duplicateProduct = useMemo(() => {
    const trimmed = form.barcode.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      existingProducts.find(
        (p) =>
          p.barcode.trim().toLowerCase() === trimmed &&
          (mode === 'edit' ? p.id !== product?.id : true)
      ) || null
    );
  }, [existingProducts, form.barcode, mode, product?.id]);

  const priceOrderError = useMemo(() => {
    if (form.purchasePrice.trim() === '' || form.salePrice.trim() === '') {
      return null;
    }
    const purchase = parseLocaleNumber(form.purchasePrice);
    const sale = parseLocaleNumber(form.salePrice);
    if (Number.isNaN(purchase) || Number.isNaN(sale) || purchase < 0 || sale < 0) {
      return null;
    }
    const roundedPurchase = Math.round(purchase * 100) / 100;
    const roundedSale = Math.round(sale * 100) / 100;
    if (roundedPurchase > roundedSale) {
      return `Alış qiyməti (${roundedPurchase.toFixed(2)} ₼) satış qiymətindən (${roundedSale.toFixed(2)} ₼) çox ola bilməz!`;
    }
    return null;
  }, [form.purchasePrice, form.salePrice]);

  // Automatic cloud save when editing an existing product
  useEffect(() => {
    if (!isOpen || mode !== 'edit' || !product) return;

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }

    const currentSerialized = JSON.stringify(form);
    if (currentSerialized === lastSavedSerializedRef.current) {
      return;
    }

    setAutoSaveState('idle');

    if (duplicateProduct) {
      return;
    }

    const validation = validateAndSanitizeProduct(form);
    if (!validation.ok) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setAutoSaveState('saving');
      try {
        await onUpdate(product.id, validation.data);
        lastSavedSerializedRef.current = currentSerialized;
        setAutoSaveState('saved');
      } catch (err) {
        setAutoSaveState('idle');
        setError(
          err instanceof Error
            ? err.message
            : 'Avtomatik yadda saxlama zamanı xəta baş verdi.'
        );
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [form, isOpen, mode, product, duplicateProduct, onUpdate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    let effectiveForm = form;
    if (mode === 'create' && !form.barcode.trim()) {
      effectiveForm = {
        ...form,
        barcode: generateInternalBarcode(),
        barcodeFormat: 'INTERNAL_EAN13',
      };
      setForm(effectiveForm);
    }

    if (priceOrderError) {
      setError(priceOrderError);
      return;
    }

    const validation = validateAndSanitizeProduct(effectiveForm);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSaving(true);
    try {
      if (mode === 'create') {
        await onCreate(validation.data);
      } else if (product) {
        await onUpdate(product.id, validation.data);
        lastSavedSerializedRef.current = JSON.stringify(form);
        setAutoSaveState('saved');
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Məlumat yadda saxlanılarkən xəta baş verdi.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async () => {
    const trimmed = newCategoryName.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
    if (!trimmed) return;
    await onAddCategory(trimmed);
    setForm((prev) => ({ ...prev, category: trimmed }));
    setNewCategoryName('');
    setShowNewCategoryInput(false);
  };

  const adjustQty = (delta: number) => {
    const parsed = parseLocaleNumber(form.quantity);
    const current = Number.isNaN(parsed) ? 0 : parsed;
    const next = Math.max(0, Math.round((current + delta) * 100) / 100);
    setForm((prev) => ({ ...prev, quantity: String(next) }));
  };

  const handleImageFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploadingImage(true);
    try {
      const compressedDataUrl = await compressProductImageFile(file);
      setForm((prev) => ({
        ...prev,
        imageDataUrl: compressedDataUrl,
        imageUrl: '',
      }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Şəkil yüklənərkən xəta baş verdi.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60 backdrop-blur-[1px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        className="relative z-10 w-full max-w-xl bg-white dark:bg-[#131C31] h-full flex flex-col border-l border-slate-200 dark:border-slate-800 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
      >
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <ProductThumb
              name={form.name}
              category={form.category}
              icon={form.icon}
              imageUrl={form.imageUrl}
              imageDataUrl={form.imageDataUrl}
              sizeClassName="w-11 h-11"
              imgClassName="w-8 h-8"
            />
            <div className="min-w-0">
              <h2 id="drawer-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {mode === 'create' ? 'Yeni məhsul əlavə et' : 'Məhsulu redaktə et'}
              </h2>
              {mode === 'edit' ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {autoSaveState === 'saving'
                    ? 'Dəyişikliklər yadda saxlanılır...'
                    : autoSaveState === 'saved'
                    ? 'Avtomatik yadda saxlanıldı'
                    : 'Dəyişikliklər avtomatik olaraq buludda yadda saxlanılır'}
                </p>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  Barkodu oxudun və ya barkodsuz məhsul üçün adını yazıb əlavə edin
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            aria-label="Bağla"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {error ? (
            <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}

          {/* Barcode Section */}
          <div className="p-4 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="product-barcode"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Məhsulun barkodu
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    barcode: generateInternalBarcode(),
                    barcodeFormat: 'INTERNAL_EAN13',
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Daxili kod yarat</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="product-barcode"
                type="text"
                value={form.barcode}
                maxLength={FIELD_LIMITS.BARCODE_MAX}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    nameInputRef.current?.focus();
                  }
                }}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    barcode: e.target.value,
                    barcodeFormat: prev.barcodeFormat || 'MANUAL',
                  }))
                }
                placeholder="Məs: 4760012345678"
                className="flex-1 px-3 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenScannerForField('camera')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Kamera</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenScannerForField('gallery')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>Qalereya</span>
                </button>
              </div>
            </div>

            {form.barcode.trim() ? (
              <BarcodeGraphic code={form.barcode.trim()} format={form.barcodeFormat} />
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Barkodsuz məhsul üçün sahəni boş buraxın (avtomatik daxili kod yaranacaq) və ya{' '}
                <span className="font-semibold text-blue-700 dark:text-blue-400">
                  “Daxili kod yarat”
                </span>{' '}
                düyməsinə basın. Satışda məhsulu adı ilə tapıb sata bilərsiniz.
              </p>
            )}

            {duplicateProduct ? (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 rounded-lg flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium">Bu barkod artıq başqa məhsulda qeydiyyatdadır:</p>
                    <p className="mt-0.5 text-amber-800 dark:text-amber-300">{duplicateProduct.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectExistingProduct(duplicateProduct)}
                  className="px-2.5 py-1.5 text-xs font-medium text-amber-900 dark:text-amber-200 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-950 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ona keç
                </button>
              </div>
            ) : null}
          </div>

          {/* Product Name */}
          <div>
            <label htmlFor="product-name" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              Məhsulun adı *
            </label>
            <input
              ref={nameInputRef}
              id="product-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.NAME_MAX}
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Məs: A4 Çap Kağızı 80 q/m² (500 vərəq)"
              className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {/* Product Photo Upload & URL */}
          <div className="p-4 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Məhsul şəkli (URL və ya cihazdan yüklə)
              </span>
              {(form.imageDataUrl || form.imageUrl) ? (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({ ...prev, imageDataUrl: '', imageUrl: '' }))
                  }
                  className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  Şəkli sil
                </button>
              ) : null}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <ProductThumb
                name={form.name}
                category={form.category}
                icon={form.icon}
                imageUrl={form.imageUrl}
                imageDataUrl={form.imageDataUrl}
                sizeClassName="w-20 h-20"
                imgClassName="w-12 h-12"
              />

              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={imageFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/*"
                    onChange={handleImageFileSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => imageFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingImage ? 'Şəkil sıxılır...' : 'Cihazdan şəkil yüklə'}
                    </span>
                  </button>
                  {form.imageDataUrl ? (
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Yüklənmiş şəkil aktivdir ({Math.round(form.imageDataUrl.length / 1024)} KB)
                    </span>
                  ) : null}
                </div>

                <div className="relative">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    maxLength={FIELD_LIMITS.IMAGE_URL_MAX}
                    value={form.imageUrl}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        imageUrl: e.target.value,
                        imageDataUrl: e.target.value.trim() ? '' : prev.imageDataUrl,
                      }))
                    }
                    placeholder="və ya şəkil linki daxil edin (https://...)"
                    className="w-full pl-8 pr-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Stationery PNG Icon Picker */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Ehtiyat ikon (şəkil olmadıqda göstərilir)
              </span>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, icon: '' }))}
                className={`text-xs font-medium px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                  !form.icon
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {!form.icon ? 'Avtomatik seçilir' : 'Avtomatikə qaytar'}
              </button>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {STATIONERY_ICON_OPTIONS.map((opt) => {
                const autoMatchedId = resolveStationeryIconId(form.name, form.category);
                const isSelected = form.icon
                  ? form.icon === opt.id
                  : autoMatchedId === opt.id;
                const isExplicit = form.icon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        icon: prev.icon === opt.id ? '' : opt.id,
                      }))
                    }
                    className={`flex flex-col items-center justify-center gap-1 p-2 rounded-lg border text-center transition-all cursor-pointer ${
                      isSelected
                        ? isExplicit
                          ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/60 dark:border-blue-500 ring-1 ring-blue-600/30'
                          : 'border-blue-400/80 bg-blue-50/40 dark:bg-blue-950/35 dark:border-blue-700'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <img
                      src={opt.src}
                      alt={opt.label}
                      className="w-7 h-7 object-contain select-none"
                    />
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate max-w-full">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category & Brand */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="product-category" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Kateqoriya *
                </label>
                <button
                  type="button"
                  onClick={() => setShowNewCategoryInput((v) => !v)}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
                >
                  {showNewCategoryInput ? 'Ləğv et' : '+ Yeni kateqoriya'}
                </button>
              </div>
              {showNewCategoryInput ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newCategoryName}
                    maxLength={FIELD_LIMITS.CATEGORY_MAX}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateCategory();
                      }
                    }}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Kateqoriya adı"
                    className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={handleCreateCategory}
                    className="px-3 py-2 bg-blue-700 dark:bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-800 dark:hover:bg-blue-500 cursor-pointer"
                  >
                    Əlavə et
                  </button>
                </div>
              ) : (
                <select
                  id="product-category"
                  value={form.category}
                  onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label htmlFor="product-brand" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Marka / Brend
              </label>
              <input
                id="product-brand"
                type="text"
                list="product-brand-suggestions"
                maxLength={FIELD_LIMITS.BRAND_MAX}
                value={form.brand}
                onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value }))}
                placeholder="Məs: Faber-Castell, Double A"
                className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="product-brand-suggestions">
                {brandSuggestions.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Stock Quantity & Unit */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="product-qty" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Stok miqdarı *
              </label>
              <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => adjustQty(-1)}
                  className="px-2.5 py-2.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  aria-label="Azalt"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="product-qty"
                  type="text"
                  inputMode="decimal"
                  required
                  value={form.quantity}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                  className="w-full text-center py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => adjustQty(1)}
                  className="px-2.5 py-2.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  aria-label="Artır"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="product-unit" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Ölçü vahidi
              </label>
              <select
                id="product-unit"
                value={form.unit}
                onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="product-min-stock" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Minimum xəbərdarlıq
              </label>
              <input
                id="product-min-stock"
                type="text"
                inputMode="decimal"
                value={form.minStock}
                onChange={(e) => setForm((prev) => ({ ...prev, minStock: e.target.value }))}
                className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Pricing & Shelf */}
          <div className="p-4 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Qiymət təyinatı (Pərakəndə, Endirimli və Topdan AZN)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="product-purchase-price" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Alış qiyməti (₼)
                </label>
                <input
                  id="product-purchase-price"
                  type="text"
                  inputMode="decimal"
                  value={form.purchasePrice}
                  onChange={(e) => {
                    setError(null);
                    setForm((prev) => ({ ...prev, purchasePrice: e.target.value }));
                  }}
                  placeholder="0.00"
                  aria-invalid={Boolean(priceOrderError)}
                  className={`w-full px-3 py-2 bg-white dark:bg-slate-950 border rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                    priceOrderError
                      ? 'border-red-500 dark:border-red-500 focus:ring-red-500'
                      : 'border-slate-300 dark:border-slate-700 focus:ring-blue-600'
                  }`}
                />
              </div>

              <div>
                <label htmlFor="product-sale-price" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pərakəndə satış (₼) *
                </label>
                <input
                  id="product-sale-price"
                  type="text"
                  inputMode="decimal"
                  required
                  value={form.salePrice}
                  onChange={(e) => {
                    setError(null);
                    setForm((prev) => ({ ...prev, salePrice: e.target.value }));
                  }}
                  placeholder="0.00"
                  aria-invalid={Boolean(priceOrderError)}
                  className={`w-full px-3 py-2 bg-white dark:bg-slate-950 border rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                    priceOrderError
                      ? 'border-red-500 dark:border-red-500 focus:ring-red-500'
                      : 'border-slate-300 dark:border-slate-700 focus:ring-blue-600'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Köhnə / Endirimsiz (₼)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.compareAtPrice}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, compareAtPrice: e.target.value }))
                  }
                  placeholder="Üstü xəttli qiymət"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Topdan qiymət (₼)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.wholesalePrice}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, wholesalePrice: e.target.value }))
                  }
                  placeholder="10+ ədəd"
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Topdan min. say
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.wholesaleMinQty}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, wholesaleMinQty: e.target.value }))
                  }
                  placeholder="10"
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Korporativ 50+ (₼)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.bulkPrice}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, bulkPrice: e.target.value }))
                  }
                  placeholder="50+ ədəd"
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="product-shelf" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Rəf / Yer
                </label>
                <input
                  id="product-shelf"
                  type="text"
                  maxLength={FIELD_LIMITS.SHELF_MAX}
                  value={form.shelfLocation}
                  onChange={(e) => setForm((prev) => ({ ...prev, shelfLocation: e.target.value }))}
                  placeholder="Rəf B-2"
                  className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            {priceOrderError ? (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {priceOrderError}
              </p>
            ) : null}
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="product-notes" className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
              Əlavə qeyd / Məhsul təsviri
            </label>
            <textarea
              id="product-notes"
              rows={2}
              maxLength={FIELD_LIMITS.NOTES_MAX}
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Təchizatçı, istifadə məqsədi və ya saytda görünəcək qısa təsvir..."
              className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {/* Collapsible B2B / Storefront Specs */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/70 dark:bg-slate-900/50">
            <button
              type="button"
              onClick={() => setShowStorefrontSection((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-left text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 cursor-pointer"
            >
              <span>Alt-kateqoriya, Texniki Xüsusiyyətlər və Vitrin Nişanları</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 transition-transform ${
                  showStorefrontSection ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showStorefrontSection ? (
              <div className="p-4 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Alt kateqoriya
                    </label>
                    <input
                      type="text"
                      list="product-subcategory-suggestions"
                      maxLength={FIELD_LIMITS.SUBCATEGORY_MAX}
                      value={form.subCategory}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, subCategory: e.target.value }))
                      }
                      placeholder="Məs: A4 Çap Kağızı"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <datalist id="product-subcategory-suggestions">
                      {subCategorySuggestions.map((sub) => (
                        <option key={sub} value={sub} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      İstifadə sahəsi
                    </label>
                    <select
                      value={form.usageScope}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          usageScope: e.target.value as '' | UsageScope,
                        }))
                      }
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">Seçilməyib</option>
                      <option value="both">Məktəb və Ofis</option>
                      <option value="school">Məktəb</option>
                      <option value="office">Ofis</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Ölçü
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.DIMENSIONS_MAX}
                      value={form.dimensions}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, dimensions: e.target.value }))
                      }
                      placeholder="Məs: 210 × 297 mm"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Rəng
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.COLOR_MAX}
                      value={form.color}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, color: e.target.value }))
                      }
                      placeholder="Məs: Tünd göy"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Qablaşdırma sayı
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.PACK_SIZE_MAX}
                      value={form.packSize}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, packSize: e.target.value }))
                      }
                      placeholder="Məs: 500 vərəq / paket"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      İstehsalçı ölkə
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.ORIGIN_COUNTRY_MAX}
                      value={form.originCountry}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, originCountry: e.target.value }))
                      }
                      placeholder="Məs: Almaniya"
                      className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isBestSeller}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isBestSeller: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Ən çox satılan</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isNewArrival}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isNewArrival: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Yeni məhsul</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isBundle}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, isBundle: e.target.checked }))
                      }
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Hazır ofis paketi</span>
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          {/* Footer actions */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            {mode === 'edit' && product ? (
              <button
                type="button"
                onClick={() => onDeleteRequest(product)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 border border-transparent hover:border-red-200 dark:hover:border-red-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Məhsulu sil</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Bağla
              </button>
              <button
                type="submit"
                disabled={saving || Boolean(priceOrderError)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Yadda saxlanılır...'
                    : mode === 'create'
                    ? 'Məhsulu əlavə et'
                    : 'Yadda saxla'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>
  );
}
