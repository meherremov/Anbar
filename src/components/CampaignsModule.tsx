import {
  Calendar,
  Check,
  Megaphone,
  Percent,
  Plus,
  Sparkles,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  DEFAULT_CATEGORIES,
  PROMO_CODE_PATTERN,
  type PromoCodeRecord,
  type StorefrontMeta,
} from '../types/inventory';

interface CampaignsModuleProps {
  promoCodes: PromoCodeRecord[];
  storefrontMeta: StorefrontMeta;
  categories: string[];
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
}

export function normalizePromoCodeInput(raw: string): string {
  const mapped = raw
    .trim()
    .replace(/ə/g, 'E')
    .replace(/Ə/g, 'E')
    .replace(/ş/g, 'S')
    .replace(/Ş/g, 'S')
    .replace(/ğ/g, 'G')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'U')
    .replace(/Ü/g, 'U')
    .replace(/ö/g, 'O')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'C')
    .replace(/Ç/g, 'C')
    .replace(/ı/g, 'I')
    .replace(/İ/g, 'I')
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '');
  return mapped.slice(0, 32);
}

export function CampaignsModule({
  promoCodes,
  storefrontMeta,
  categories,
  onSavePromoCode,
  onTogglePromoCodeActive,
  onDeletePromoCode,
  onSavePromoBanner,
}: CampaignsModuleProps) {
  const [codeInput, setCodeInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [percentInput, setPercentInput] = useState('15');
  const [minSubtotalInput, setMinSubtotalInput] = useState('30');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [usageLimitInput, setUsageLimitInput] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [savingPromo, setSavingPromo] = useState(false);

  const [bannerEnabled, setBannerEnabled] = useState<boolean>(
    Boolean(storefrontMeta.promoBannerEnabled)
  );
  const [bannerBadge, setBannerBadge] = useState<string>(
    storefrontMeta.promoBannerBadge || 'AKSİYA'
  );
  const [bannerText, setBannerText] = useState<string>(
    storefrontMeta.promoBannerText || ''
  );
  const [bannerLink, setBannerLink] = useState<string>(
    storefrontMeta.promoBannerLink || ''
  );
  const [savingBanner, setSavingBanner] = useState(false);
  const [bannerSaved, setBannerSaved] = useState(false);

  const allCategoryChoices = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...categories])
  );

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    const code = normalizePromoCodeInput(codeInput);
    if (code.length < 2 || !PROMO_CODE_PATTERN.test(code)) {
      setPromoError('Promo-kod ən azı 2 hərf/rəqəmdən ibarət olmalıdır (məs: MEKTEB15).');
      return;
    }
    const label = labelInput.trim().slice(0, 120) || `${percentInput}% endirim kampaniyası`;
    const percent = Math.round(Number(percentInput));
    if (!Number.isFinite(percent) || percent < 1 || percent > 90) {
      setPromoError('Endirim faizi 1% ilə 90% arasında olmalıdır.');
      return;
    }
    const minSubtotal = Math.max(0, Number(minSubtotalInput) || 0);
    const usageLimit = usageLimitInput.trim()
      ? Math.max(1, Math.round(Number(usageLimitInput)))
      : undefined;

    setSavingPromo(true);
    try {
      await onSavePromoCode({
        code,
        label,
        percent,
        minSubtotal,
        expiresAt: expiresAtInput.trim() || undefined,
        usageLimit,
        active: true,
      });
      setCodeInput('');
      setLabelInput('');
      setUsageLimitInput('');
      setExpiresAtInput('');
    } catch (err) {
      setPromoError(
        err instanceof Error ? err.message : 'Promo-kod yadda saxlanılarkən xəta baş verdi.'
      );
    } finally {
      setSavingPromo(false);
    }
  };

  const handleSeedExamples = async () => {
    setSavingPromo(true);
    setPromoError(null);
    try {
      await onSavePromoCode({
        code: 'MEKTEB15',
        label: 'Məktəb mövsümü — 15% endirim (min. 40 ₼)',
        percent: 15,
        minSubtotal: 40,
        usageLimit: 200,
        active: true,
      });
      await onSavePromoCode({
        code: 'OFIS10',
        label: 'Ofis təchizatı — 10% endirim',
        percent: 10,
        minSubtotal: 20,
        active: true,
      });
    } catch (err) {
      setPromoError(
        err instanceof Error ? err.message : 'Nümunə promo-kodlar yaradılmadı.'
      );
    } finally {
      setSavingPromo(false);
    }
  };

  const handleSaveBanner = async (e: FormEvent) => {
    e.preventDefault();
    setSavingBanner(true);
    setBannerSaved(false);
    try {
      await onSavePromoBanner({
        promoBannerEnabled: bannerEnabled,
        promoBannerBadge: bannerBadge.trim().slice(0, 40) || 'AKSİYA',
        promoBannerText: bannerText.trim().slice(0, 200),
        promoBannerLink: bannerLink.trim().slice(0, 120),
      });
      setBannerSaved(true);
      window.setTimeout(() => setBannerSaved(false), 3000);
    } finally {
      setSavingBanner(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Kampaniyalar və Promo-kodlar
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Aktiv endirim kuponları /sayt səbətində real vaxtda yoxlanılır və tətbiq olunur
          </p>
        </div>

        {promoCodes.length === 0 ? (
          <button
            type="button"
            disabled={savingPromo}
            onClick={handleSeedExamples}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-lg cursor-pointer self-start"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Başlanğıc kuponlar yarat (MEKTEB15, OFIS10)</span>
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Promo-code Creator & List */}
        <div className="xl:col-span-2 space-y-5">
          <form
            onSubmit={handleCreatePromo}
            className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <Ticket className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Yeni promo-kod yarat
              </h3>
            </div>

            {promoError ? (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300">
                {promoError}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Promo-kod *
                </label>
                <input
                  type="text"
                  required
                  value={codeInput}
                  onChange={(e) => setCodeInput(normalizePromoCodeInput(e.target.value))}
                  placeholder="MEKTEB15"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono uppercase text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Endirim faizi (%) *
                </label>
                <div className="relative">
                  <Percent className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={1}
                    max={90}
                    required
                    value={percentInput}
                    onChange={(e) => setPercentInput(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Min. sifariş məbləği (₼)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={minSubtotalInput}
                  onChange={(e) => setMinSubtotalInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kampaniya adı / İzah
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Məs: Məktəb mövsümü endirimi"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Bitmə tarixi (opsional)
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={expiresAtInput}
                    onChange={(e) => setExpiresAtInput(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  İstifadə limiti (opsional)
                </label>
                <input
                  type="number"
                  min={1}
                  placeholder="Limitsiz"
                  value={usageLimitInput}
                  onChange={(e) => setUsageLimitInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPromo}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingPromo ? 'Yadda saxlanılır...' : 'Promo-kodu əlavə et'}</span>
              </button>
            </div>
          </form>

          {/* Promo Table */}
          <section className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Mövcud promo-kodlar ({promoCodes.length})
              </h3>
            </div>

            {promoCodes.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Aktiv promo-kod yoxdur. Yuxarıdakı formadan yeni kupon yaradın.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/70 text-[11px] uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-4">Kod</th>
                      <th className="py-2.5 px-4">Kampaniya</th>
                      <th className="py-2.5 px-4 text-right">Endirim</th>
                      <th className="py-2.5 px-4 text-right">Min. səbət</th>
                      <th className="py-2.5 px-4 text-center">İstifadə / Limit</th>
                      <th className="py-2.5 px-4">Bitmə tarixi</th>
                      <th className="py-2.5 px-4 text-right">Status & Əməliyyat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {promoCodes.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 font-mono font-bold text-blue-700 dark:text-blue-300">
                          {p.code}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-200">
                          {p.label}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          -{p.percent}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {p.minSubtotal.toFixed(0)} ₼
                        </td>
                        <td className="py-3 px-4 text-center font-mono tabular-nums">
                          {p.usedCount} / {p.usageLimit ?? '∞'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                          {p.expiresAt || 'Müddətsiz'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onTogglePromoCodeActive(p)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                                p.active
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {p.active ? 'Aktivdir' : 'Deaktiv'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePromoCode(p.id)}
                              className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded cursor-pointer"
                              title="Sil"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Homepage Promotional Banner Editor */}
        <form
          onSubmit={handleSaveBanner}
          className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <Megaphone className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Ana Səhifə Reklam Banneri (/sayt)
            </h3>
          </div>

          <label className="flex items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Reklam bannerini aktiv et
            </span>
            <input
              type="checkbox"
              checked={bannerEnabled}
              onChange={(e) => setBannerEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600"
            />
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Banner nişanı (Badge)
            </label>
            <input
              type="text"
              maxLength={40}
              value={bannerBadge}
              onChange={(e) => setBannerBadge(e.target.value)}
              placeholder="AKSİYA"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Elan / Kampaniya mətni
            </label>
            <textarea
              rows={3}
              maxLength={200}
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="Məs: Məktəb mövsümü başladı! MEKTEB15 kodu ilə bütün dəftər və çantalara 15% endirim!"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Klikləyəndə yönləndirmə (Kateqoriya və ya Link)
            </label>
            <input
              type="text"
              list="banner-category-links"
              maxLength={120}
              value={bannerLink}
              onChange={(e) => setBannerLink(e.target.value)}
              placeholder="Kateqoriya seçin və ya https://... yazın"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
            />
            <datalist id="banner-category-links">
              {allCategoryChoices.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          {bannerEnabled && bannerText.trim() ? (
            <div className="p-3 rounded-lg bg-[#172554] text-white text-xs space-y-1">
              <div className="text-[10px] font-bold uppercase text-amber-300">
                Önizləmə: {bannerBadge || 'AKSİYA'}
              </div>
              <div className="font-medium leading-snug">{bannerText}</div>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={savingBanner}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {savingBanner
                ? 'Yadda saxlanılır...'
                : bannerSaved
                ? 'Banner yeniləndi!'
                : 'Banner ayarlarını yadda saxla'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
