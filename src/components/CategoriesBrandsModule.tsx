import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  FolderTree,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DEFAULT_CATEGORIES,
  FIELD_LIMITS,
  type CategoryItem,
  type Product,
  type StorefrontCategoryConfig,
  type StorefrontMeta,
} from '../types/inventory';

interface CategoriesBrandsModuleProps {
  categories: CategoryItem[];
  products: Product[];
  storefrontMeta: StorefrontMeta;
  onAddCategory: (name: string) => Promise<void>;
  onRenameCategory: (categoryItem: CategoryItem | null, oldName: string, newName: string) => Promise<void>;
  onDeleteCategory: (categoryId: string, categoryName: string) => Promise<void>;
  onUpdateCategorySubCategories: (
    categoryItem: CategoryItem | null,
    categoryName: string,
    subCategories: string[]
  ) => Promise<void>;
  onSaveStorefrontCategoriesOrder: (ordered: StorefrontCategoryConfig[]) => Promise<void>;
  onSaveManagedBrands: (brands: string[]) => Promise<void>;
}

export function CategoriesBrandsModule({
  categories,
  products,
  storefrontMeta,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onUpdateCategorySubCategories,
  onSaveStorefrontCategoriesOrder,
  onSaveManagedBrands,
}: CategoriesBrandsModuleProps) {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);

  const [editingCatName, setEditingCatName] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const [subDraftByCat, setSubDraftByCat] = useState<Record<string, string>>({});
  const [newBrandInput, setNewBrandInput] = useState('');

  // Unified ordered category list: storefrontMeta.storefrontCategories order -> Firestore categories -> products -> defaults
  const orderedCategories = useMemo(() => {
    const docMap = new Map<string, CategoryItem>();
    for (const c of categories) {
      docMap.set(c.name, c);
    }

    const subMap = new Map<string, Set<string>>();
    const addSub = (cat: string, sub?: string) => {
      if (!sub?.trim()) return;
      if (!subMap.has(cat)) subMap.set(cat, new Set());
      subMap.get(cat)!.add(sub.trim());
    };

    for (const c of categories) {
      for (const s of c.subCategories || []) addSub(c.name, s);
    }
    for (const sc of storefrontMeta.storefrontCategories || []) {
      for (const s of sc.subCategories || []) addSub(sc.name, s);
    }
    for (const p of products) {
      if (p.category && p.subCategory) {
        addSub(p.category, p.subCategory);
      }
    }

    const countMap = new Map<string, number>();
    for (const p of products) {
      countMap.set(p.category, (countMap.get(p.category) || 0) + 1);
    }

    const orderList: string[] = [];
    const seen = new Set<string>();
    const pushName = (name: string) => {
      const clean = name.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      orderList.push(clean);
    };

    for (const sc of storefrontMeta.storefrontCategories || []) pushName(sc.name);
    const sortedDocs = [...categories].sort(
      (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)
    );
    for (const c of sortedDocs) pushName(c.name);
    for (const p of products) pushName(p.category);
    for (const d of DEFAULT_CATEGORIES) pushName(d);

    return orderList.map((name) => ({
      name,
      doc: docMap.get(name) || null,
      subCategories: Array.from(subMap.get(name) || []),
      productCount: countMap.get(name) || 0,
    }));
  }, [categories, products, storefrontMeta.storefrontCategories]);

  const allBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of storefrontMeta.brands || []) {
      const clean = b.trim();
      if (clean && !counts.has(clean)) counts.set(clean, 0);
    }
    for (const p of products) {
      const clean = p.brand?.trim();
      if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name,
        count,
        isSavedInMeta: (storefrontMeta.brands || []).includes(name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'az'));
  }, [storefrontMeta.brands, products]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
    if (!clean) return;
    setCreatingCat(true);
    try {
      await onAddCategory(clean);
      setNewCategoryName('');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleMoveCategory = async (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= orderedCategories.length) return;
    const next = [...orderedCategories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    setSavingAction(true);
    try {
      await onSaveStorefrontCategoriesOrder(
        next.map((c) => ({ name: c.name, subCategories: c.subCategories }))
      );
    } finally {
      setSavingAction(false);
    }
  };

  const handleCommitRename = async (
    docItem: CategoryItem | null,
    oldName: string
  ) => {
    const clean = renameDraft.trim().slice(0, FIELD_LIMITS.CATEGORY_MAX);
    if (!clean || clean === oldName) {
      setEditingCatName(null);
      return;
    }
    setSavingAction(true);
    try {
      await onRenameCategory(docItem, oldName, clean);
      setEditingCatName(null);
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddSubCategory = async (
    docItem: CategoryItem | null,
    categoryName: string,
    currentSubs: string[]
  ) => {
    const draft = (subDraftByCat[categoryName] || '').trim().slice(0, FIELD_LIMITS.SUBCATEGORY_MAX);
    if (!draft) return;
    if (currentSubs.some((s) => s.toLowerCase() === draft.toLowerCase())) {
      setSubDraftByCat((prev) => ({ ...prev, [categoryName]: '' }));
      return;
    }
    setSavingAction(true);
    try {
      await onUpdateCategorySubCategories(docItem, categoryName, [...currentSubs, draft]);
      setSubDraftByCat((prev) => ({ ...prev, [categoryName]: '' }));
    } finally {
      setSavingAction(false);
    }
  };

  const handleRemoveSubCategory = async (
    docItem: CategoryItem | null,
    categoryName: string,
    currentSubs: string[],
    targetSub: string
  ) => {
    setSavingAction(true);
    try {
      await onUpdateCategorySubCategories(
        docItem,
        categoryName,
        currentSubs.filter((s) => s !== targetSub)
      );
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBrandInput.trim().slice(0, FIELD_LIMITS.BRAND_MAX);
    if (!clean) return;
    const current = storefrontMeta.brands || [];
    if (current.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setNewBrandInput('');
      return;
    }
    setSavingAction(true);
    try {
      await onSaveManagedBrands([...current, clean]);
      setNewBrandInput('');
    } finally {
      setSavingAction(false);
    }
  };

  const handleRemoveBrand = async (brandName: string) => {
    const current = storefrontMeta.brands || [];
    setSavingAction(true);
    try {
      await onSaveManagedBrands(current.filter((b) => b !== brandName));
    } finally {
      setSavingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          Kateqoriya və Brend İdarəetməsi
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Kateqoriyaların sırası, alt-kateqoriyalar və brend siyahısı canlı olaraq məhsul forması və vitrinlə (/sayt) sinxronlaşır
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Left 2 cols: Categories & Sub-categories */}
        <section className="xl:col-span-2 bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Kateqoriyalar və Alt-kateqoriyalar ({orderedCategories.length})
              </h3>
            </div>

            <form onSubmit={handleCreateCategory} className="flex gap-2">
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.CATEGORY_MAX}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Yeni kateqoriya adı..."
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={creatingCat}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Əlavə et</span>
              </button>
            </form>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {orderedCategories.map((cat, idx) => {
              const isEditing = editingCatName === cat.name;
              return (
                <div key={cat.name} className="py-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || savingAction}
                          onClick={() => handleMoveCategory(idx, -1)}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Yuxarı qaldır"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedCategories.length - 1 || savingAction}
                          onClick={() => handleMoveCategory(idx, 1)}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          title="Aşağı endir"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={FIELD_LIMITS.CATEGORY_MAX}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-blue-500 rounded text-xs font-semibold text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={savingAction}
                            onClick={() => handleCommitRename(cat.doc, cat.name)}
                            className="p-1 bg-blue-600 text-white rounded cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCatName(null)}
                            className="p-1 text-slate-500 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {cat.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            ({cat.productCount} məhsul)
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatName(cat.name);
                          setRenameDraft(cat.name);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Adını dəyiş</span>
                      </button>
                      {cat.doc ? (
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(cat.doc!.id, cat.name)}
                          className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md cursor-pointer"
                          title="Kateqoriyanı sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Sub-categories */}
                  <div className="pl-12 flex flex-wrap items-center gap-1.5">
                    {cat.subCategories.map((sub) => (
                      <span
                        key={sub}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800 text-[11px] font-medium text-blue-800 dark:text-blue-200"
                      >
                        <span>{sub}</span>
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() =>
                            handleRemoveSubCategory(cat.doc, cat.name, cat.subCategories, sub)
                          }
                          className="hover:text-red-600 cursor-pointer"
                          aria-label={`${sub} sil`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}

                    <div className="inline-flex items-center gap-1">
                      <input
                        type="text"
                        maxLength={FIELD_LIMITS.SUBCATEGORY_MAX}
                        value={subDraftByCat[cat.name] || ''}
                        onChange={(e) =>
                          setSubDraftByCat((prev) => ({
                            ...prev,
                            [cat.name]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddSubCategory(cat.doc, cat.name, cat.subCategories);
                          }
                        }}
                        placeholder="+ Alt-kateqoriya"
                        className="w-32 px-2 py-0.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-[11px] text-slate-900 dark:text-white"
                      />
                      {(subDraftByCat[cat.name] || '').trim() ? (
                        <button
                          type="button"
                          disabled={savingAction}
                          onClick={() =>
                            handleAddSubCategory(cat.doc, cat.name, cat.subCategories)
                          }
                          className="px-2 py-0.5 bg-blue-600 text-white text-[11px] font-semibold rounded cursor-pointer"
                        >
                          Əlavə et
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right col: Brands */}
        <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <Tag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Brend Siyahısı ({allBrands.length})
            </h3>
          </div>

          <form onSubmit={handleAddBrand} className="flex gap-2">
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.BRAND_MAX}
              value={newBrandInput}
              onChange={(e) => setNewBrandInput(e.target.value)}
              placeholder="Məs: Faber-Castell, Double A"
              className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={savingAction}
              className="inline-flex items-center gap-1 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Əlavə et</span>
            </button>
          </form>

          {allBrands.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Brend əlavə etdikdə həm məhsul formasında, həm də sayt filtrində görünəcək.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {allBrands.map((b) => (
                <div
                  key={b.name}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-900 dark:text-white truncate block">
                      {b.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {b.count} məhsulda istifadə olunur
                    </span>
                  </div>
                  {b.isSavedInMeta ? (
                    <button
                      type="button"
                      disabled={savingAction}
                      onClick={() => handleRemoveBrand(b.name)}
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                      title="Brendi siyahıdan çıxar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
