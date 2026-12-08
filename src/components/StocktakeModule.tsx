import {
  AlertCircle,
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  ImagePlus,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  STOCKTAKE_LIMITS,
  type BarcodeScanResult,
  type Product,
  type StocktakeItemRecord,
  type StocktakeLineDraft,
  type StocktakeRecord,
  type StocktakeScope,
} from '../types/inventory';
import { parseLocaleNumber } from '../utils/barcodeDecoder';
import { ProductThumb } from './ProductThumb';

export interface SaveStocktakePayload {
  title: string;
  scope: StocktakeScope;
  applyToInventory: boolean;
  notes?: string;
  items: StocktakeLineDraft[];
}

interface StocktakeModuleProps {
  products: Product[];
  categories: string[];
  stocktakes: StocktakeRecord[];
  loading: boolean;
  userUid: string;
  hasBlockingModal: boolean;
  externalScan?: { seq: number; scan: BarcodeScanResult } | null;
  lastCreatedProduct?: { seq: number; product: Product } | null;
  onOpenScanner: (tab: 'camera' | 'gallery') => void;
  onCreateMissingProduct: (scan?: BarcodeScanResult) => void;
  onSaveStocktake: (payload: SaveStocktakePayload) => Promise<void>;
  onFetchStocktakeItems: (stocktakeId: string) => Promise<StocktakeItemRecord[]>;
  onRequestDeleteStocktake: (stocktake: StocktakeRecord) => void;
}

type VarianceFilter = 'all' | 'shortage' | 'surplus' | 'matched' | 'uncounted';
type ActiveSubTab = 'active' | 'history';

interface PersistedStocktakeDraft {
  title: string;
  notes: string;
  scope: StocktakeScope;
  categoryFilter: string;
  applyToInventory: boolean;
  lines: StocktakeLineDraft[];
}

interface EvaluatedStocktakeRow {
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  unit: string;
  icon?: Product['icon'];
  systemQty: number;
  countedQty: number;
  diffQty: number;
  unitCost?: number;
  unitPrice: number;
  diffValue: number;
  isCounted: boolean;
  lastScannedAt?: number;
}

function makeDefaultTitle(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `Sayım — ${dd}.${mm}.${yyyy}`;
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₼`;
}

function formatDateTime(ts: StocktakeRecord['createdAt'], fallbackId?: string): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toLocaleString('az-AZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (fallbackId) {
    const match = /_(\d{13})_/.exec(fallbackId);
    if (match) {
      const parsed = Number(match[1]);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).toLocaleString('az-AZ', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }
    }
  }
  return 'İndi';
}

function playScanBeep(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1320;
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.065);
    window.setTimeout(() => {
      void ctx.close();
    }, 170);
  } catch {
    // Ignore audio context restriction
  }
}

export function StocktakeModule({
  products,
  categories,
  stocktakes,
  loading,
  userUid,
  hasBlockingModal,
  externalScan,
  lastCreatedProduct,
  onOpenScanner,
  onCreateMissingProduct,
  onSaveStocktake,
  onFetchStocktakeItems,
  onRequestDeleteStocktake,
}: StocktakeModuleProps) {
  const draftStorageKey = `ofis_anbari_stocktake_draft_${userUid}`;

  const [subTab, setSubTab] = useState<ActiveSubTab>('active');
  const [title, setTitle] = useState<string>(() => makeDefaultTitle());
  const [notes, setNotes] = useState<string>('');
  const [scope, setScope] = useState<StocktakeScope>('counted_only');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [applyToInventory, setApplyToInventory] = useState<boolean>(false);
  const [lines, setLines] = useState<StocktakeLineDraft[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [varianceFilter, setVarianceFilter] = useState<VarianceFilter>('all');
  const [tableSearch, setTableSearch] = useState<string>('');
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [suggestionsDismissed, setSuggestionsDismissed] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
    missingScan?: BarcodeScanResult;
  }>({
    tone: 'ok',
    text: 'Sayım hazırdır — məhsulları barkodla oxudun və ya siyahıdan seçin.',
  });

  // Detail modal state for past stocktakes
  const [detailStocktake, setDetailStocktake] = useState<StocktakeRecord | null>(null);
  const [detailItems, setDetailItems] = useState<StocktakeItemRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailFilter, setDetailFilter] = useState<
    'all' | 'shortage' | 'surplus' | 'matched'
  >('all');

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;
  const lastExternalSeqRef = useRef<number>(externalScan?.seq ?? 0);
  const lastCreatedSeqRef = useRef<number>(lastCreatedProduct?.seq ?? 0);
  const draftLoadedRef = useRef<boolean>(false);

  // Restore saved stocktake draft from localStorage on mount / user switch
  useEffect(() => {
    draftLoadedRef.current = false;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedStocktakeDraft>;
        if (typeof parsed.title === 'string' && parsed.title.trim()) {
          setTitle(parsed.title);
        }
        if (typeof parsed.notes === 'string') {
          setNotes(parsed.notes);
        }
        if (parsed.scope === 'full' || parsed.scope === 'counted_only') {
          setScope(parsed.scope);
        }
        if (typeof parsed.categoryFilter === 'string') {
          setCategoryFilter(parsed.categoryFilter);
        }
        if (typeof parsed.applyToInventory === 'boolean') {
          setApplyToInventory(parsed.applyToInventory);
        }
        if (Array.isArray(parsed.lines)) {
          setLines(
            parsed.lines.filter(
              (l): l is StocktakeLineDraft =>
                Boolean(l) &&
                typeof l.productId === 'string' &&
                typeof l.countedQty === 'number' &&
                Number.isFinite(l.countedQty)
            )
          );
        }
      }
    } catch {
      // Ignore invalid draft JSON
    } finally {
      draftLoadedRef.current = true;
    }
  }, [draftStorageKey]);

  // Persist active draft locally
  useEffect(() => {
    if (!draftLoadedRef.current) return;
    try {
      const payload: PersistedStocktakeDraft = {
        title,
        notes,
        scope,
        categoryFilter,
        applyToInventory,
        lines,
      };
      window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [draftStorageKey, title, notes, scope, categoryFilter, applyToInventory, lines]);

  // Keep draft line metadata synchronized with latest warehouse inventory
  useEffect(() => {
    if (products.length === 0) return;
    setLines((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const productMap = new Map(products.map((p) => [p.id, p]));
      const next = prev.map((line) => {
        const live = productMap.get(line.productId);
        if (!live) return line;
        if (
          live.name !== line.productName ||
          live.barcode !== line.barcode ||
          live.category !== line.category ||
          live.unit !== line.unit ||
          live.quantity !== line.systemQty ||
          live.purchasePrice !== line.unitCost ||
          live.salePrice !== line.unitPrice
        ) {
          changed = true;
          return {
            ...line,
            productName: live.name,
            barcode: live.barcode,
            category: live.category,
            unit: live.unit,
            systemQty: live.quantity,
            unitCost: live.purchasePrice,
            unitPrice: live.salePrice,
          };
        }
        return line;
      });
      return changed ? next : prev;
    });
  }, [products]);

  // Dismiss suggestion dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSuggestionsDismissed(true);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const incrementProductCount = useCallback((product: Product, addQty = 1) => {
    const cleanAdd = Math.max(0, Math.round(addQty * 100) / 100);
    setQtyDrafts((prev) => {
      if (!(product.id in prev)) return prev;
      const next = { ...prev };
      delete next[product.id];
      return next;
    });

    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === product.id);
      if (idx >= 0) {
        const nextQty = Math.round((prev[idx].countedQty + cleanAdd) * 100) / 100;
        const updated = [...prev];
        updated[idx] = {
          ...prev[idx],
          productName: product.name,
          barcode: product.barcode,
          category: product.category,
          unit: product.unit,
          systemQty: product.quantity,
          unitCost: product.purchasePrice,
          unitPrice: product.salePrice,
          countedQty: nextQty,
          lastScannedAt: Date.now(),
        };
        setStatusBanner({
          tone: 'ok',
          text: `${product.name}: sayılan miqdar ${nextQty} ${product.unit} oldu (Sistem: ${product.quantity})`,
        });
        return updated;
      }

      const newLine: StocktakeLineDraft = {
        productId: product.id,
        productName: product.name,
        barcode: product.barcode,
        category: product.category,
        unit: product.unit,
        systemQty: product.quantity,
        countedQty: cleanAdd,
        unitCost: product.purchasePrice,
        unitPrice: product.salePrice,
        lastScannedAt: Date.now(),
      };
      setStatusBanner({
        tone: 'ok',
        text: `Sayıma əlavə edildi: ${product.name} (${cleanAdd} ${product.unit} · Sistem: ${product.quantity})`,
      });
      return [newLine, ...prev];
    });
  }, []);

  const handleBarcodeHit = useCallback(
    (scan: BarcodeScanResult) => {
      const normalized = scan.code.trim().toLowerCase();
      if (!normalized) return;

      const exactMatch = productsRef.current.find(
        (p) => p.barcode.trim().toLowerCase() === normalized
      );
      if (exactMatch) {
        playScanBeep();
        setSubTab('active');
        incrementProductCount(exactMatch, 1);
        return;
      }

      const nameMatch = productsRef.current.find(
        (p) => p.name.trim().toLowerCase() === normalized
      );
      if (nameMatch) {
        playScanBeep();
        setSubTab('active');
        incrementProductCount(nameMatch, 1);
        return;
      }

      if (scan.format === 'MANUAL' && normalized.length >= 2 && !/^\d+$/.test(normalized)) {
        const partials = productsRef.current.filter((p) =>
          `${p.name} ${p.category}`.toLowerCase().includes(normalized)
        );
        if (partials.length === 1) {
          playScanBeep();
          setSubTab('active');
          incrementProductCount(partials[0], 1);
          return;
        }
      }

      setSubTab('active');
      setStatusBanner({
        tone: 'warn',
        text: `Bu barkodla (${scan.code}) anbarda məhsul tapılmadı. Yeni məhsul kimi əlavə edə bilərsiniz.`,
        missingScan: scan,
      });
    },
    [incrementProductCount]
  );

  // Sync external scans from camera/gallery modal or global USB scanner
  useEffect(() => {
    if (!externalScan || externalScan.seq === lastExternalSeqRef.current) return;
    lastExternalSeqRef.current = externalScan.seq;
    if (hasBlockingModal) return;
    handleBarcodeHit(externalScan.scan);
  }, [externalScan, hasBlockingModal, handleBarcodeHit]);

  // Auto-add newly created missing product directly into the active stocktake
  useEffect(() => {
    if (!lastCreatedProduct || lastCreatedProduct.seq === lastCreatedSeqRef.current) {
      return;
    }
    lastCreatedSeqRef.current = lastCreatedProduct.seq;
    const created = lastCreatedProduct.product;
    const initialCount = created.quantity > 0 ? created.quantity : 1;
    setSubTab('active');
    setLines((prev) => {
      const exists = prev.some((l) => l.productId === created.id);
      if (exists) return prev;
      return [
        {
          productId: created.id,
          productName: created.name,
          barcode: created.barcode,
          category: created.category,
          unit: created.unit,
          systemQty: created.quantity,
          countedQty: initialCount,
          unitCost: created.purchasePrice,
          unitPrice: created.salePrice,
          lastScannedAt: Date.now(),
        },
        ...prev,
      ];
    });
    setStatusBanner({
      tone: 'ok',
      text: `Yeni məhsul yaradıldı və sayıma əlavə edildi: ${created.name} (${initialCount} ${created.unit})`,
    });
  }, [lastCreatedProduct]);

  const handleScanSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = barcodeInput.trim();
    if (!trimmed) return;
    handleBarcodeHit({ code: trimmed, format: 'MANUAL' });
    setBarcodeInput('');
    setSuggestionsDismissed(true);
    scanInputRef.current?.focus();
  };

  const setExactCountQty = (product: Product | StocktakeLineDraft, rawQty: number) => {
    const cleanQty = Math.max(0, Math.round(rawQty * 100) / 100);
    const productId = 'productId' in product ? product.productId : product.id;

    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === productId);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          countedQty: cleanQty,
          lastScannedAt: Date.now(),
        };
        return updated;
      }
      const p = product as Product;
      return [
        {
          productId: p.id,
          productName: p.name,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          systemQty: p.quantity,
          countedQty: cleanQty,
          unitCost: p.purchasePrice,
          unitPrice: p.salePrice,
          lastScannedAt: Date.now(),
        },
        ...prev,
      ];
    });
  };

  const handleQtyDraftChange = (row: EvaluatedStocktakeRow, rawValue: string) => {
    const cleaned = rawValue.replace(/[^\d.,]/g, '');
    setQtyDrafts((prev) => ({ ...prev, [row.productId]: cleaned }));
    if (!cleaned.trim()) return;
    const parsed = parseLocaleNumber(cleaned);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      const targetProduct = productsRef.current.find((p) => p.id === row.productId);
      if (targetProduct) {
        setExactCountQty(targetProduct, parsed);
      } else {
        setExactCountQty(
          {
            productId: row.productId,
            productName: row.productName,
            barcode: row.barcode,
            category: row.category,
            unit: row.unit,
            systemQty: row.systemQty,
            countedQty: row.countedQty,
            unitCost: row.unitCost,
            unitPrice: row.unitPrice,
          },
          parsed
        );
      }
    }
  };

  const handleQtyDraftBlur = (productId: string) => {
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const removeLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
    setQtyDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleResetActiveCount = () => {
    setLines([]);
    setQtyDrafts({});
    setTitle(makeDefaultTitle());
    setNotes('');
    setTableSearch('');
    setVarianceFilter('all');
    setStatusBanner({
      tone: 'ok',
      text: 'Aktiv sayım siyahısı sıfırlandı.',
    });
    scanInputRef.current?.focus();
  };

  const handleMatchAllSystemStock = () => {
    const targetProducts =
      categoryFilter === 'all'
        ? products
        : products.filter((p) => p.category === categoryFilter);
    if (targetProducts.length === 0) return;

    const existingMap = new Map(lines.map((l) => [l.productId, l]));
    const nextLines: StocktakeLineDraft[] = [...lines];
    let added = 0;
    for (const p of targetProducts) {
      if (!existingMap.has(p.id)) {
        nextLines.push({
          productId: p.id,
          productName: p.name,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          systemQty: p.quantity,
          countedQty: p.quantity,
          unitCost: p.purchasePrice,
          unitPrice: p.salePrice,
        });
        added += 1;
      }
    }
    setLines(nextLines);
    setStatusBanner({
      tone: 'ok',
      text:
        added > 0
          ? `${added} məhsul sistem stoku ilə sayım siyahısına əlavə edildi.`
          : 'Seçilən kateqoriyadakı bütün məhsullar artıq siyahıdadır.',
    });
  };

  const productIconMap = useMemo(() => {
    const map = new Map<string, Product['icon']>();
    for (const p of products) {
      if (p.icon) map.set(p.id, p.icon);
    }
    return map;
  }, [products]);

  const inputSuggestions = useMemo(() => {
    if (suggestionsDismissed) return [];
    const q = barcodeInput.trim().toLowerCase();
    if (!q) return [];
    const exactExists = products.some((p) => p.barcode.trim().toLowerCase() === q);
    if (exactExists) return [];
    return products
      .filter((p) =>
        `${p.name} ${p.barcode} ${p.category}`.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, barcodeInput, suggestionsDismissed]);

  // Evaluate all rows in active stocktake (including uncounted warehouse items when scope === 'full')
  const evaluatedRows = useMemo<EvaluatedStocktakeRow[]>(() => {
    const lineMap = new Map(lines.map((l) => [l.productId, l]));
    const rows: EvaluatedStocktakeRow[] = [];

    if (scope === 'full') {
      const scopedProducts =
        categoryFilter === 'all'
          ? products
          : products.filter((p) => p.category === categoryFilter);

      for (const p of scopedProducts) {
        const line = lineMap.get(p.id);
        const systemQty = Math.round(p.quantity * 100) / 100;
        const countedQty = line ? Math.round(line.countedQty * 100) / 100 : 0;
        const diffQty = Math.round((countedQty - systemQty) * 100) / 100;
        const diffValue = Math.round(diffQty * p.salePrice * 100) / 100;
        rows.push({
          productId: p.id,
          productName: p.name,
          barcode: p.barcode,
          category: p.category,
          unit: p.unit,
          icon: p.icon,
          systemQty,
          countedQty,
          diffQty,
          unitCost: p.purchasePrice,
          unitPrice: p.salePrice,
          diffValue,
          isCounted: Boolean(line),
          lastScannedAt: line?.lastScannedAt,
        });
      }

      // Sort: recently scanned on top, then shortages, then rest alphabetically
      rows.sort((a, b) => {
        if ((b.lastScannedAt ?? 0) !== (a.lastScannedAt ?? 0)) {
          return (b.lastScannedAt ?? 0) - (a.lastScannedAt ?? 0);
        }
        if ((a.diffQty < 0) !== (b.diffQty < 0)) {
          return a.diffQty < 0 ? -1 : 1;
        }
        return a.productName.localeCompare(b.productName, 'az');
      });
      return rows;
    }

    // scope === 'counted_only'
    for (const l of lines) {
      if (categoryFilter !== 'all' && l.category !== categoryFilter) continue;
      const systemQty = Math.round(l.systemQty * 100) / 100;
      const countedQty = Math.round(l.countedQty * 100) / 100;
      const diffQty = Math.round((countedQty - systemQty) * 100) / 100;
      const diffValue = Math.round(diffQty * l.unitPrice * 100) / 100;
      rows.push({
        productId: l.productId,
        productName: l.productName,
        barcode: l.barcode,
        category: l.category,
        unit: l.unit,
        icon: productIconMap.get(l.productId),
        systemQty,
        countedQty,
        diffQty,
        unitCost: l.unitCost,
        unitPrice: l.unitPrice,
        diffValue,
        isCounted: true,
        lastScannedAt: l.lastScannedAt,
      });
    }

    rows.sort((a, b) => (b.lastScannedAt ?? 0) - (a.lastScannedAt ?? 0));
    return rows;
  }, [lines, products, scope, categoryFilter, productIconMap]);

  const summary = useMemo(() => {
    let countedLines = 0;
    let uncountedLines = 0;
    let matchedCount = 0;
    let shortageCount = 0;
    let surplusCount = 0;
    let shortageUnits = 0;
    let surplusUnits = 0;
    let shortageValue = 0;
    let surplusValue = 0;

    for (const r of evaluatedRows) {
      if (r.isCounted) countedLines += 1;
      else uncountedLines += 1;

      if (Math.abs(r.diffQty) < 0.001) {
        matchedCount += 1;
      } else if (r.diffQty < 0) {
        shortageCount += 1;
        shortageUnits += Math.abs(r.diffQty);
        shortageValue += Math.abs(r.diffValue);
      } else {
        surplusCount += 1;
        surplusUnits += r.diffQty;
        surplusValue += r.diffValue;
      }
    }

    shortageUnits = Math.round(shortageUnits * 100) / 100;
    surplusUnits = Math.round(surplusUnits * 100) / 100;
    shortageValue = Math.round(shortageValue * 100) / 100;
    surplusValue = Math.round(surplusValue * 100) / 100;
    const netVarianceValue = Math.round((surplusValue - shortageValue) * 100) / 100;

    return {
      totalRows: evaluatedRows.length,
      countedLines,
      uncountedLines,
      matchedCount,
      shortageCount,
      surplusCount,
      shortageUnits,
      surplusUnits,
      shortageValue,
      surplusValue,
      netVarianceValue,
    };
  }, [evaluatedRows]);

  const filteredRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return evaluatedRows.filter((row) => {
      if (varianceFilter === 'shortage' && !(row.diffQty < -0.001)) return false;
      if (varianceFilter === 'surplus' && !(row.diffQty > 0.001)) return false;
      if (varianceFilter === 'matched' && !(Math.abs(row.diffQty) <= 0.001)) return false;
      if (varianceFilter === 'uncounted' && row.isCounted) return false;

      if (q) {
        const hay = `${row.productName} ${row.barcode} ${row.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluatedRows, varianceFilter, tableSearch]);

  const handleFinalizeStocktake = async () => {
    if (saving) return;
    if (evaluatedRows.length === 0) {
      setStatusBanner({
        tone: 'warn',
        text: 'Yadda saxlamaq üçün ən azı 1 məhsul sayılmalıdır.',
      });
      return;
    }

    const cleanTitle = (title.trim() || makeDefaultTitle()).slice(
      0,
      STOCKTAKE_LIMITS.TITLE_MAX
    );

    setSaving(true);
    try {
      await onSaveStocktake({
        title: cleanTitle,
        scope,
        applyToInventory,
        notes: notes.trim().slice(0, STOCKTAKE_LIMITS.NOTES_MAX) || undefined,
        items: evaluatedRows.map((r) => ({
          productId: r.productId,
          productName: r.productName,
          barcode: r.barcode,
          category: r.category,
          unit: r.unit,
          systemQty: r.systemQty,
          countedQty: r.countedQty,
          unitCost: r.unitCost,
          unitPrice: r.unitPrice,
        })),
      });

      setLines([]);
      setQtyDrafts({});
      setTitle(makeDefaultTitle());
      setNotes('');
      setTableSearch('');
      setVarianceFilter('all');
      try {
        window.localStorage.removeItem(draftStorageKey);
      } catch {
        // Ignore storage error
      }
      setStatusBanner({
        tone: 'ok',
        text: applyToInventory
          ? 'Sayım yekunlaşdırıldı və anbar stok miqdarları yeniləndi!'
          : 'Sayım hesabatı yadda saxlanıldı.',
      });
      setSubTab('history');
    } catch (err) {
      setStatusBanner({
        tone: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Sayım yadda saxlanılarkən xəta baş verdi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDetail = async (record: StocktakeRecord) => {
    setDetailStocktake(record);
    setDetailItems([]);
    setDetailFilter('all');
    setDetailError(null);
    setDetailLoading(true);
    try {
      const items = await onFetchStocktakeItems(record.id);
      setDetailItems(items);
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Sayım sətirləri yüklənmədi.'
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredDetailItems = useMemo(() => {
    return detailItems.filter((item) => {
      if (detailFilter === 'shortage') return item.diffQty < -0.001;
      if (detailFilter === 'surplus') return item.diffQty > 0.001;
      if (detailFilter === 'matched') return Math.abs(item.diffQty) <= 0.001;
      return true;
    });
  }, [detailItems, detailFilter]);

  const sortedHistory = useMemo(() => {
    return [...stocktakes].sort((a, b) => {
      const aMs = a.createdAt?.toMillis?.() ?? 0;
      const bMs = b.createdAt?.toMillis?.() ?? 0;
      if (aMs !== bMs) return bMs - aMs;
      return b.id.localeCompare(a.id);
    });
  }, [stocktakes]);

  return (
    <section className="space-y-5">
      {/* Top Sub-Navigation & Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('active')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'active'
                ? 'bg-[#1976F3] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Aktiv Sayım</span>
            {lines.length > 0 ? (
              <span className="font-mono tabular-nums text-[11px] opacity-90">
                ({lines.length})
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'history'
                ? 'bg-[#1976F3] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Keçmiş Sayımlar</span>
            <span className="font-mono tabular-nums text-[11px] opacity-90">
              ({stocktakes.length})
            </span>
          </button>
        </div>

        {subTab === 'active' ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as StocktakeScope);
                setVarianceFilter('all');
              }}
              aria-label="Sayım rejimi"
              className="px-3 py-2 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
            >
              <option value="counted_only">Seçilən Məhsullar Sayımı</option>
              <option value="full">Tam Anbar Sayımı (Sayılmayanlar kəsir sayılır)</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Kateqoriya üzrə sayım"
              className="px-3 py-2 bg-white dark:bg-[#131C31] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
            >
              <option value="all">Bütün kateqoriyalar</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {subTab === 'active' ? (
        <>
          {/* Barcode Scan & Quick Add Bar */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-xs">
            <div className="relative" ref={searchBoxRef}>
              <form
                onSubmit={handleScanSubmit}
                className="flex flex-wrap sm:flex-nowrap items-stretch gap-2.5"
              >
                <div className="flex-1 min-w-[220px] flex items-center bg-slate-50 dark:bg-slate-900 focus-within:bg-white dark:focus-within:bg-slate-950 border-2 border-[#3B82F6]/60 focus-within:border-[#1976F3] rounded-xl px-3.5 transition-colors">
                  <Barcode className="w-5 h-5 text-[#1976F3] dark:text-blue-400 shrink-0 mr-2.5" />
                  <input
                    ref={scanInputRef}
                    type="text"
                    value={barcodeInput}
                    onFocus={() => setSuggestionsDismissed(false)}
                    onChange={(e) => {
                      setBarcodeInput(e.target.value);
                      setSuggestionsDismissed(false);
                    }}
                    placeholder="Sayım üçün barkodu oxudun və ya məhsulun adını yazın..."
                    aria-label="Sayım üçün barkod və ya məhsul axtarışı"
                    className="w-full py-2.5 bg-transparent text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                  />
                  {barcodeInput ? (
                    <button
                      type="button"
                      onClick={() => {
                        setBarcodeInput('');
                        setSuggestionsDismissed(false);
                        scanInputRef.current?.focus();
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="Axtarışı təmizlə"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={!barcodeInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[#1976F3] hover:bg-[#1565D8] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    +1 Say
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenScanner('camera')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    title="Kamera ilə barkod oxu"
                  >
                    <Camera className="w-4 h-4 text-[#1976F3] dark:text-blue-400" />
                    <span className="hidden sm:inline">Kamera</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenScanner('gallery')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    title="Şəkildən barkod oxu"
                  >
                    <ImagePlus className="w-4 h-4 text-[#1976F3] dark:text-blue-400" />
                    <span className="hidden md:inline">Qalereya</span>
                  </button>
                </div>
              </form>

              {/* Live Suggestion Dropdown */}
              {inputSuggestions.length > 0 ? (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {inputSuggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        playScanBeep();
                        incrementProductCount(item, 1);
                        setBarcodeInput('');
                        setSuggestionsDismissed(true);
                        scanInputRef.current?.focus();
                      }}
                      className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/70 dark:hover:bg-slate-800/70 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumb
                          name={item.name}
                          category={item.category}
                          icon={item.icon}
                          sizeClassName="w-9 h-9"
                          imgClassName="w-7 h-7"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            BAR: {item.barcode} · Sistem stoku: {item.quantity} {item.unit}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-[#1976F3] dark:text-blue-400 shrink-0">
                        +1 Sayıma əlavə et
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Status / Missing Barcode Alert */}
            <div
              className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-3 text-xs font-medium ${
                statusBanner.tone === 'ok'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-200'
                  : statusBanner.tone === 'warn'
                  ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200'
                  : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800 dark:text-red-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {statusBanner.tone === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#05A660] dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">{statusBanner.text}</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {statusBanner.missingScan ? (
                  <button
                    type="button"
                    onClick={() => onCreateMissingProduct(statusBanner.missingScan)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#1976F3] hover:bg-[#1565D8] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yeni məhsul yarat</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleMatchAllSystemStock}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                  title="Qalan məhsulları sistem stoku ilə sayım siyahısına doldur"
                >
                  <PackageCheck className="w-3.5 h-3.5 text-[#1976F3]" />
                  <span>Anbarı siyahıya yüklə</span>
                </button>
                {lines.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleResetActiveCount}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Sıfırla</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* 4-Column Flat KPI Strip (Kəsir / Artıq / Xalis Fərq) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden shadow-xs">
            <div className="p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sayım əhatəsi
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {scope === 'full'
                  ? `${summary.countedLines} / ${summary.totalRows}`
                  : summary.totalRows}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                Uyğun: {summary.matchedCount} çeşid
                {scope === 'full' && summary.uncountedLines > 0
                  ? ` · Sayılmayıb: ${summary.uncountedLines}`
                  : ''}
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-red-50/50 dark:bg-red-950/25">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Kəsir (Çatışmazlıq)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-red-700 dark:text-red-400 mt-1">
                -{formatMoney(summary.shortageValue)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-red-700/80 dark:text-red-300 mt-1">
                {summary.shortageCount} çeşid · -{summary.shortageUnits} vahid
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-blue-50/45 dark:bg-blue-950/25">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Artıq (Çoxluq)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1976F3] dark:text-blue-400 mt-1">
                +{formatMoney(summary.surplusValue)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-blue-700/80 dark:text-blue-300 mt-1">
                {summary.surplusCount} çeşid · +{summary.surplusUnits} vahid
              </div>
            </div>

            <div
              className={`p-4 sm:p-5 ${
                summary.netVarianceValue < 0
                  ? 'bg-red-50/35 dark:bg-red-950/20'
                  : summary.netVarianceValue > 0
                  ? 'bg-amber-50/45 dark:bg-amber-950/20'
                  : 'bg-emerald-50/40 dark:bg-emerald-950/20'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Xalis Sayım Fərqi
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                  summary.netVarianceValue < 0
                    ? 'text-red-700 dark:text-red-400'
                    : summary.netVarianceValue > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[#05A660] dark:text-emerald-400'
                }`}
              >
                {summary.netVarianceValue > 0 ? '+' : ''}
                {formatMoney(summary.netVarianceValue)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Satış qiyməti üzrə xalis fərq
              </div>
            </div>
          </div>

          {/* Count Table & Filters */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
                {(
                  [
                    { id: 'all', label: `Hamısı (${summary.totalRows})` },
                    { id: 'shortage', label: `Kəsir (${summary.shortageCount})` },
                    { id: 'surplus', label: `Artıq (${summary.surplusCount})` },
                    { id: 'matched', label: `Uyğun (${summary.matchedCount})` },
                    ...(scope === 'full'
                      ? [
                          {
                            id: 'uncounted' as const,
                            label: `Sayılmayıb (${summary.uncountedLines})`,
                          },
                        ]
                      : []),
                  ] as Array<{ id: VarianceFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVarianceFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      varianceFilter === tab.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Cədvəldə ad və ya barkod axtar..."
                  className="w-full pl-9 pr-8 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                />
                {tableSearch ? (
                  <button
                    type="button"
                    onClick={() => setTableSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Təmizlə"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Anbar məlumatları yüklənir...
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Barcode className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {evaluatedRows.length === 0
                    ? 'Hələ heç bir məhsul sayılmayıb'
                    : 'Seçilən filtr üzrə məhsul tapılmadı'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {evaluatedRows.length === 0
                    ? 'Yuxarıdakı sahədən barkod oxudun, kamera açın və ya tam anbar sayımı rejimini seçin.'
                    : 'Axtarış və ya fərq filtrini dəyişin.'}
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Stocktake Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F3F6FA] dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-3 px-4">Məhsul</th>
                        <th className="py-3 px-4">Barkod</th>
                        <th className="py-3 px-4 text-right">Sistem stoku</th>
                        <th className="py-3 px-4 text-center">Sayılan say</th>
                        <th className="py-3 px-4 text-right">Kəsir / Artıq</th>
                        <th className="py-3 px-4 text-right">Dəyər fərqi</th>
                        <th className="py-3 px-4 text-right">Əməliyyat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                      {filteredRows.map((row) => {
                        const isShortage = row.diffQty < -0.001;
                        const isSurplus = row.diffQty > 0.001;
                        return (
                          <tr
                            key={row.productId}
                            className={`transition-colors ${
                              isShortage
                                ? 'bg-red-50/30 dark:bg-red-950/15 hover:bg-red-50/60 dark:hover:bg-red-950/25'
                                : isSurplus
                                ? 'bg-blue-50/30 dark:bg-blue-950/15 hover:bg-blue-50/50 dark:hover:bg-blue-950/25'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-3 px-4 max-w-[260px]">
                              <div className="flex items-center gap-3 min-w-0">
                                <ProductThumb
                                  name={row.productName}
                                  category={row.category}
                                  icon={row.icon}
                                  sizeClassName="w-9 h-9"
                                  imgClassName="w-7 h-7"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {row.productName}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {row.category}
                                    {!row.isCounted ? (
                                      <span className="ml-2 font-semibold text-amber-700 dark:text-amber-400">
                                        · Sayılmayıb
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                              {row.barcode}
                            </td>

                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {row.systemQty} {row.unit}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExactCountQty(
                                      {
                                        productId: row.productId,
                                        productName: row.productName,
                                        barcode: row.barcode,
                                        category: row.category,
                                        unit: row.unit,
                                        systemQty: row.systemQty,
                                        countedQty: row.countedQty,
                                        unitCost: row.unitCost,
                                        unitPrice: row.unitPrice,
                                      },
                                      Math.max(0, Math.round((row.countedQty - 1) * 100) / 100)
                                    )
                                  }
                                  disabled={row.countedQty <= 0}
                                  className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                                  aria-label="Sayılanı 1 azalt"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={qtyDrafts[row.productId] ?? String(row.countedQty)}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) => handleQtyDraftChange(row, e.target.value)}
                                  onBlur={() => handleQtyDraftBlur(row.productId)}
                                  aria-label={`${row.productName} sayılan miqdar`}
                                  className="w-16 text-center py-1 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white bg-transparent focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExactCountQty(
                                      {
                                        productId: row.productId,
                                        productName: row.productName,
                                        barcode: row.barcode,
                                        category: row.category,
                                        unit: row.unit,
                                        systemQty: row.systemQty,
                                        countedQty: row.countedQty,
                                        unitCost: row.unitCost,
                                        unitPrice: row.unitPrice,
                                      },
                                      Math.round((row.countedQty + 1) * 100) / 100
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  aria-label="Sayılanı 1 artır"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-bold whitespace-nowrap">
                              {isShortage ? (
                                <span className="text-red-700 dark:text-red-400">
                                  {row.diffQty} {row.unit} (Kəsir)
                                </span>
                              ) : isSurplus ? (
                                <span className="text-[#1976F3] dark:text-blue-400">
                                  +{row.diffQty} {row.unit} (Artıq)
                                </span>
                              ) : (
                                <span className="text-[#05A660] dark:text-emerald-400">
                                  0 (Uyğun)
                                </span>
                              )}
                            </td>

                            <td
                              className={`py-3 px-4 text-right font-mono tabular-nums text-xs font-bold whitespace-nowrap ${
                                isShortage
                                  ? 'text-red-700 dark:text-red-400'
                                  : isSurplus
                                  ? 'text-[#1976F3] dark:text-blue-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {row.diffValue > 0 ? '+' : ''}
                              {formatMoney(row.diffValue)}
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {Math.abs(row.diffQty) > 0.001 || !row.isCounted ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExactCountQty(
                                        {
                                          productId: row.productId,
                                          productName: row.productName,
                                          barcode: row.barcode,
                                          category: row.category,
                                          unit: row.unit,
                                          systemQty: row.systemQty,
                                          countedQty: row.countedQty,
                                          unitCost: row.unitCost,
                                          unitPrice: row.unitPrice,
                                        },
                                        row.systemQty
                                      )
                                    }
                                    className="px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-md cursor-pointer"
                                    title="Sistem stoku qədər təsdiqlə"
                                  >
                                    = Sistem
                                  </button>
                                ) : null}
                                {scope === 'counted_only' ? (
                                  <button
                                    type="button"
                                    onClick={() => removeLine(row.productId)}
                                    className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                                    aria-label={`${row.productName} siyahıdan sil`}
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stocktake Cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.map((row) => {
                    const isShortage = row.diffQty < -0.001;
                    const isSurplus = row.diffQty > 0.001;
                    return (
                      <div key={row.productId} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProductThumb
                              name={row.productName}
                              category={row.category}
                              icon={row.icon}
                              sizeClassName="w-9 h-9"
                              imgClassName="w-7 h-7"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {row.productName}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {row.barcode} · Sistem: {row.systemQty} {row.unit}
                              </div>
                            </div>
                          </div>
                          {scope === 'counted_only' ? (
                            <button
                              type="button"
                              onClick={() => removeLine(row.productId)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Sil"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setExactCountQty(
                                  {
                                    productId: row.productId,
                                    productName: row.productName,
                                    barcode: row.barcode,
                                    category: row.category,
                                    unit: row.unit,
                                    systemQty: row.systemQty,
                                    countedQty: row.countedQty,
                                    unitCost: row.unitCost,
                                    unitPrice: row.unitPrice,
                                  },
                                  Math.max(0, Math.round((row.countedQty - 1) * 100) / 100)
                                )
                              }
                              disabled={row.countedQty <= 0}
                              className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={qtyDrafts[row.productId] ?? String(row.countedQty)}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => handleQtyDraftChange(row, e.target.value)}
                              onBlur={() => handleQtyDraftBlur(row.productId)}
                              className="w-14 text-center py-1 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white bg-transparent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setExactCountQty(
                                  {
                                    productId: row.productId,
                                    productName: row.productName,
                                    barcode: row.barcode,
                                    category: row.category,
                                    unit: row.unit,
                                    systemQty: row.systemQty,
                                    countedQty: row.countedQty,
                                    unitCost: row.unitCost,
                                    unitPrice: row.unitPrice,
                                  },
                                  Math.round((row.countedQty + 1) * 100) / 100
                                )
                              }
                              className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right font-mono tabular-nums text-xs">
                            <div
                              className={`font-bold ${
                                isShortage
                                  ? 'text-red-700 dark:text-red-400'
                                  : isSurplus
                                  ? 'text-[#1976F3] dark:text-blue-400'
                                  : 'text-[#05A660] dark:text-emerald-400'
                              }`}
                            >
                              {isShortage
                                ? `${row.diffQty} ${row.unit} Kəsir`
                                : isSurplus
                                ? `+${row.diffQty} ${row.unit} Artıq`
                                : 'Uyğun (0)'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.diffValue > 0 ? '+' : ''}
                              {formatMoney(row.diffValue)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Finalize & Save Panel */}
          <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="stocktake-title-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Sayım adı / Başlıq
                </label>
                <input
                  id="stocktake-title-input"
                  type="text"
                  maxLength={STOCKTAKE_LIMITS.TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Məs: Dekabr ayı əsas anbar sayımı"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                />
              </div>
              <div>
                <label
                  htmlFor="stocktake-notes-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Qeyd (istəyə bağlı)
                </label>
                <input
                  id="stocktake-notes-input"
                  type="text"
                  maxLength={STOCKTAKE_LIMITS.NOTES_MAX}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Kəsir və ya rəf düzəlişləri haqqında qeyd..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1976F3]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-start sm:items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToInventory}
                  onChange={(e) => setApplyToInventory(e.target.checked)}
                  className="mt-0.5 sm:mt-0 rounded border-slate-300 dark:border-slate-700 text-[#1976F3] focus:ring-[#1976F3]"
                />
                <span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Anbar stokunu sayım nəticəsinə uyğun yenilə
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    (Aktiv edilərsə, məhsulların stok sayı faktiki sayılan miqdara bərabərləşəcək)
                  </span>
                </span>
              </label>

              <button
                type="button"
                disabled={saving || evaluatedRows.length === 0}
                onClick={() => void handleFinalizeStocktake()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#05A660] hover:bg-[#048C50] disabled:opacity-50 rounded-xl shadow-xs whitespace-nowrap cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving ? 'Yadda saxlanılır...' : 'Sayımı Yekunlaşdır və Yadda Saxla'}
                </span>
              </button>
            </div>
          </div>
        </>
      ) : (
        /* History Tab */
        <div className="bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Keçmiş Sayımlar və Kəsir Tarixçəsi
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {sortedHistory.length} sənəd
            </span>
          </div>

          {sortedHistory.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <History className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Hələ heç bir sayım yekunlaşdırılmayıb
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aktiv Sayım bölməsində barkodları oxudub sayımı yadda saxlayın.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sortedHistory.map((st) => {
                const netDiff =
                  Math.round((st.surplusValue - st.shortageValue) * 100) / 100;
                return (
                  <div
                    key={st.id}
                    className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {st.title}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          · {st.scope === 'full' ? 'Tam Anbar' : 'Seçilmiş Məhsullar'}
                        </span>
                        {st.appliedToInventory ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#05A660] dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" />
                            <span>Stok yenilənib</span>
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span>{formatDateTime(st.createdAt, st.id)}</span>
                        <span>· {st.countedProductCount} çeşid</span>
                        <span>· Uyğun: {st.matchedCount}</span>
                      </div>
                      {st.notes ? (
                        <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          {st.notes}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between md:justify-end gap-4 shrink-0">
                      <div className="flex items-center gap-4 text-right font-mono tabular-nums text-xs">
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Kəsir ({st.shortageCount})
                          </div>
                          <div className="font-bold text-red-700 dark:text-red-400">
                            -{formatMoney(st.shortageValue)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Artıq ({st.surplusCount})
                          </div>
                          <div className="font-bold text-[#1976F3] dark:text-blue-400">
                            +{formatMoney(st.surplusValue)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Xalis fərq
                          </div>
                          <div
                            className={`font-bold ${
                              netDiff < 0
                                ? 'text-red-700 dark:text-red-400'
                                : netDiff > 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#05A660] dark:text-emerald-400'
                            }`}
                          >
                            {netDiff > 0 ? '+' : ''}
                            {formatMoney(netDiff)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenDetail(st)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1976F3] dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detallar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteStocktake(st)}
                          className="p-2 text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                          aria-label={`${st.title} sil`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Stocktake Detail Modal */}
      {detailStocktake ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stocktake-detail-title"
        >
          <div className="w-full max-w-4xl bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="stocktake-detail-title"
                  className="text-base font-bold text-slate-900 dark:text-white truncate"
                >
                  {detailStocktake.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {formatDateTime(detailStocktake.createdAt, detailStocktake.id)} ·{' '}
                  {detailStocktake.countedProductCount} çeşid · Kəsir: -
                  {formatMoney(detailStocktake.shortageValue)} · Artıq: +
                  {formatMoney(detailStocktake.surplusValue)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailStocktake(null)}
                className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
                {(
                  [
                    { id: 'all', label: `Hamısı (${detailItems.length})` },
                    { id: 'shortage', label: `Kəsir (${detailStocktake.shortageCount})` },
                    { id: 'surplus', label: `Artıq (${detailStocktake.surplusCount})` },
                    { id: 'matched', label: `Uyğun (${detailStocktake.matchedCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDetailFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      detailFilter === f.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {detailStocktake.notes ? (
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Qeyd: {detailStocktake.notes}
                </span>
              ) : null}
            </div>

            <div className="flex-1 overflow-y-auto">
              {detailLoading ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Sayım siyahısı yüklənir...
                </div>
              ) : detailError ? (
                <div className="p-6 text-center text-xs text-red-600 dark:text-red-400">
                  {detailError}
                </div>
              ) : filteredDetailItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Seçilən filtr üzrə məhsul tapılmadı.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-4">Məhsul</th>
                      <th className="py-2.5 px-4">Barkod</th>
                      <th className="py-2.5 px-4 text-right">Sistem</th>
                      <th className="py-2.5 px-4 text-right">Sayılan</th>
                      <th className="py-2.5 px-4 text-right">Fərq</th>
                      <th className="py-2.5 px-4 text-right">Məbləğ fərqi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {filteredDetailItems.map((item) => {
                      const isShortage = item.diffQty < -0.001;
                      const isSurplus = item.diffQty > 0.001;
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                            {item.productName}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                            {item.barcode}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                            {item.systemQty} {item.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                            {item.countedQty} {item.unit}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                              isShortage
                                ? 'text-red-700 dark:text-red-400'
                                : isSurplus
                                ? 'text-[#1976F3] dark:text-blue-400'
                                : 'text-[#05A660] dark:text-emerald-400'
                            }`}
                          >
                            {isShortage
                              ? `${item.diffQty} ${item.unit} (Kəsir)`
                              : isSurplus
                              ? `+${item.diffQty} ${item.unit} (Artıq)`
                              : '0'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                              isShortage
                                ? 'text-red-700 dark:text-red-400'
                                : isSurplus
                                ? 'text-[#1976F3] dark:text-blue-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.diffValue > 0 ? '+' : ''}
                            {formatMoney(item.diffValue)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailStocktake(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Bağla
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
