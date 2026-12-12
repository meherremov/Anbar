import {
  BellRing,
  Check,
  Eye,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_STOREFRONT_META,
  STOREFRONT_LIMITS,
  type StorefrontMeta,
} from '../types/inventory';
import {
  StorefrontNoticeCard,
  StorefrontWelcomeNoticeModal,
} from './StorefrontWelcomeNoticeModal';

export interface SaveUserNoticeInput {
  userNoticeEnabled: boolean;
  userNoticeBadge: string;
  userNoticeTitle: string;
  userNoticeMessage: string;
  userNoticeHighlight: string;
  userNoticeCtaLabel: string;
  userNoticeCtaTarget: string;
  userNoticeRevision: number;
}

interface UserNoticeModuleProps {
  storefrontMeta: StorefrontMeta;
  categories: string[];
  onSaveUserNotice: (next: SaveUserNoticeInput) => Promise<void>;
}

interface NoticePreset {
  id: string;
  label: string;
  badge: string;
  title: string;
  message: string;
  highlight: string;
  ctaLabel: string;
  ctaTarget: string;
}

const NOTICE_PRESETS: NoticePreset[] = [
  {
    id: 'new_year',
    label: 'Yeni İl Təbriki & Endirim',
    badge: 'YENİ İL KAMPANİYASI',
    title: 'Yeni İliniz Mübarək! Bayram Endirimləri Başladı',
    message:
      'Yeni il münasibətilə bütün məktəb, ofis və hədiyyəlik dəftərxana məhsullarına xüsusi bayram endirimləri tətbiq olundu. Seçiminizi elə indi edin!',
    highlight:
      'Seçilmiş məhsullarda xüsusi bayram endirimləri və topdan korporativ tariflər sizi gözləyir',
    ctaLabel: 'Endirimlərə Bax',
    ctaTarget: 'discounts',
  },
  {
    id: 'school',
    label: 'Məktəb Mövsümü',
    badge: 'MƏKTƏB SEZONU',
    title: 'Yeni Tədris İli Üçün Bütün Ləvazimatlar Hazırdır',
    message:
      'Çantalar, dəftərlər, rəsm və yazı alətləri bir arada — pərakəndə və sinif sifarişləri üçün əlverişli qiymətlərlə.',
    highlight:
      '10+ ədəd toplu sifarişlərdə avtomatik topdan endirim və Bakı daxili sürətli çatdırılma',
    ctaLabel: 'Kataloqa Keç',
    ctaTarget: 'catalog',
  },
  {
    id: 'b2b',
    label: 'Korporativ (B2B)',
    badge: 'KORPORATİV TƏKLİF',
    title: 'Şirkət və Ofislər Üçün Xüsusi Təchizat Tarifləri',
    message:
      'VÖEN ilə qeydiyyatsız sifariş rəsmiləşdirmə, elektron qaimə-faktura və aylıq təchizat paketlərində sərfəli qiymətlər.',
    highlight:
      '100 ₼-dan yuxarı sifarişlərdə Bakı daxili pulsuz kuryer və 50+ ədəddə korporativ tarif',
    ctaLabel: 'Endirimlərə Bax',
    ctaTarget: 'discounts',
  },
];

export function UserNoticeModule({
  storefrontMeta,
  categories,
  onSaveUserNotice,
}: UserNoticeModuleProps) {
  const currentRevision =
    typeof storefrontMeta.userNoticeRevision === 'number' &&
    storefrontMeta.userNoticeRevision >= 1
      ? storefrontMeta.userNoticeRevision
      : 1;

  const [enabled, setEnabled] = useState<boolean>(
    storefrontMeta.userNoticeEnabled !== false
  );
  const [badge, setBadge] = useState<string>(
    storefrontMeta.userNoticeBadge ||
      DEFAULT_STOREFRONT_META.userNoticeBadge ||
      'YENİ İL KAMPANİYASI'
  );
  const [title, setTitle] = useState<string>(
    storefrontMeta.userNoticeTitle ||
      DEFAULT_STOREFRONT_META.userNoticeTitle ||
      ''
  );
  const [message, setMessage] = useState<string>(
    storefrontMeta.userNoticeMessage ??
      DEFAULT_STOREFRONT_META.userNoticeMessage ??
      ''
  );
  const [highlight, setHighlight] = useState<string>(
    storefrontMeta.userNoticeHighlight ??
      DEFAULT_STOREFRONT_META.userNoticeHighlight ??
      ''
  );
  const [ctaLabel, setCtaLabel] = useState<string>(
    storefrontMeta.userNoticeCtaLabel ||
      DEFAULT_STOREFRONT_META.userNoticeCtaLabel ||
      'Endirimlərə Bax'
  );
  const [ctaTarget, setCtaTarget] = useState<string>(
    storefrontMeta.userNoticeCtaTarget ||
      DEFAULT_STOREFRONT_META.userNoticeCtaTarget ||
      'discounts'
  );
  const [republishForAll, setRepublishForAll] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [previewDark, setPreviewDark] = useState<boolean>(false);
  const [testModalOpen, setTestModalOpen] = useState<boolean>(false);

  useEffect(() => {
    setEnabled(storefrontMeta.userNoticeEnabled !== false);
    setBadge(
      storefrontMeta.userNoticeBadge ||
        DEFAULT_STOREFRONT_META.userNoticeBadge ||
        'YENİ İL KAMPANİYASI'
    );
    setTitle(
      storefrontMeta.userNoticeTitle ||
        DEFAULT_STOREFRONT_META.userNoticeTitle ||
        ''
    );
    setMessage(
      storefrontMeta.userNoticeMessage ??
        DEFAULT_STOREFRONT_META.userNoticeMessage ??
        ''
    );
    setHighlight(
      storefrontMeta.userNoticeHighlight ??
        DEFAULT_STOREFRONT_META.userNoticeHighlight ??
        ''
    );
    setCtaLabel(
      storefrontMeta.userNoticeCtaLabel ||
        DEFAULT_STOREFRONT_META.userNoticeCtaLabel ||
        'Endirimlərə Bax'
    );
    setCtaTarget(
      storefrontMeta.userNoticeCtaTarget ||
        DEFAULT_STOREFRONT_META.userNoticeCtaTarget ||
        'discounts'
    );
  }, [storefrontMeta]);

  const allCategoryChoices = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...categories])
  );

  const applyPreset = (preset: NoticePreset) => {
    setEnabled(true);
    setBadge(preset.badge);
    setTitle(preset.title);
    setMessage(preset.message);
    setHighlight(preset.highlight);
    setCtaLabel(preset.ctaLabel);
    setCtaTarget(preset.ctaTarget);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const nextRevision = republishForAll
        ? currentRevision + 1
        : currentRevision;
      await onSaveUserNotice({
        userNoticeEnabled: enabled,
        userNoticeBadge: badge
          .trim()
          .slice(0, STOREFRONT_LIMITS.USER_NOTICE_BADGE_MAX),
        userNoticeTitle: title
          .trim()
          .slice(0, STOREFRONT_LIMITS.USER_NOTICE_TITLE_MAX),
        userNoticeMessage: message
          .trim()
          .slice(0, STOREFRONT_LIMITS.USER_NOTICE_MESSAGE_MAX),
        userNoticeHighlight: highlight
          .trim()
          .slice(0, STOREFRONT_LIMITS.USER_NOTICE_HIGHLIGHT_MAX),
        userNoticeCtaLabel: ctaLabel
          .trim()
          .slice(0, STOREFRONT_LIMITS.USER_NOTICE_CTA_LABEL_MAX),
        userNoticeCtaTarget:
          ctaTarget.trim().slice(0, STOREFRONT_LIMITS.USER_NOTICE_CTA_TARGET_MAX) ||
          'discounts',
        userNoticeRevision: nextRevision,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const previewContent = {
    storeName: storefrontMeta.storeName || DEFAULT_STOREFRONT_META.storeName,
    badge,
    title,
    message,
    highlight,
    ctaLabel,
    ctaTarget,
    newYearAtmosphere: storefrontMeta.newYearThemeEnabled !== false,
  };

  return (
    <div className="space-y-6">
      {/* Section Overview & Quick Preset Strip */}
      <div className="bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span
              className={`font-semibold ${
                enabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {enabled ? 'Saytda Aktivdir' : 'Hazırda Bağlıdır'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Nəşr #{currentRevision}</span>
            <span aria-hidden="true">·</span>
            <span>Sayta ilk girişdə açılır</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ziyarətçilər /sayt səhifəsinə ilk daxil olduqda gördükləri təbrik və endirim kampaniyası pəncərəsini buradan redaktə edin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {NOTICE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-300 dark:hover:border-blue-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#165DFF] dark:text-blue-400" />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 12-Column Split Studio: Editor Form (7) + Live Preview Stage (5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-7 bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <BellRing className="w-4 h-4 text-[#165DFF] dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Bildiriş Məzmunu və Parametrləri
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setTestModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#165DFF] dark:text-blue-400" />
              <span>Böyük Önizləmə</span>
            </button>
          </div>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Sayta ilk girişdə bildirişi göstər
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Bağlandıqda yeni ziyarətçilərə açılış pəncərəsi göstərilməyəcək
              </div>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-[#165DFF]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Üst başlıq etiketi
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {badge.length}/{STOREFRONT_LIMITS.USER_NOTICE_BADGE_MAX}
                </span>
              </div>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.USER_NOTICE_BADGE_MAX}
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="YENİ İL KAMPANİYASI"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Əsas düymə yazısı
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {ctaLabel.length}/{STOREFRONT_LIMITS.USER_NOTICE_CTA_LABEL_MAX}
                </span>
              </div>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.USER_NOTICE_CTA_LABEL_MAX}
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Endirimlərə Bax"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#165DFF]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Əsas təbrik və kampaniya başlığı *
              </label>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {title.length}/{STOREFRONT_LIMITS.USER_NOTICE_TITLE_MAX}
              </span>
            </div>
            <input
              type="text"
              required
              maxLength={STOREFRONT_LIMITS.USER_NOTICE_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Yeni İliniz Mübarək! Bayram Endirimləri Başladı"
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#165DFF]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Ətraflı təbrik və elan mətni
              </label>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {message.length}/{STOREFRONT_LIMITS.USER_NOTICE_MESSAGE_MAX}
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={STOREFRONT_LIMITS.USER_NOTICE_MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Yeni il münasibətilə bütün məktəb və ofis məhsullarına xüsusi endirim kampaniyamız başladı..."
              className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs leading-relaxed text-slate-900 dark:text-white resize-none focus:outline-none focus:border-[#165DFF]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Xüsusi endirim / fürsət sətri
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {highlight.length}/{STOREFRONT_LIMITS.USER_NOTICE_HIGHLIGHT_MAX}
                </span>
              </div>
              <input
                type="text"
                maxLength={STOREFRONT_LIMITS.USER_NOTICE_HIGHLIGHT_MAX}
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
                placeholder="Seçilmiş məhsullarda 30%-dək endirim..."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#165DFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Düyməyə basanda yönləndirmə
              </label>
              <input
                type="text"
                list="user-notice-target-options"
                maxLength={STOREFRONT_LIMITS.USER_NOTICE_CTA_TARGET_MAX}
                value={ctaTarget}
                onChange={(e) => setCtaTarget(e.target.value)}
                placeholder="discounts"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#165DFF]"
              />
              <datalist id="user-notice-target-options">
                <option value="discounts">Endirimlər bölməsi</option>
                <option value="catalog">Bütün kataloq</option>
                {allCategoryChoices.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={republishForAll}
              onChange={(e) => setRepublishForAll(e.target.checked)}
              className="w-4 h-4 rounded text-[#165DFF]"
            />
            <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Yadda saxlayarkən əvvəlcə bağlamış ziyarətçilərə də yeni bildiriş kimi təkrar göstər
            </span>
          </label>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#165DFF] hover:bg-[#124ED8] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {saving
                  ? 'Yadda saxlanılır...'
                  : savedNotice
                  ? 'Bildiriş Yeniləndi!'
                  : 'Bildirişi Yadda Saxla'}
              </span>
            </button>
          </div>
        </form>

        {/* Live Real-Time Preview Stage */}
        <div className="xl:col-span-5 bg-white dark:bg-[#131C31] border border-slate-200/90 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Canlı Önizləmə
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Müştərinin sayta ilk daxil olduqda görəcəyi görünüş
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPreviewDark(false)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  !previewDark
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>Gündüz</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDark(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  previewDark
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>Gecə</span>
              </button>
            </div>
          </div>

          <div
            className={`rounded-xl p-4 sm:p-5 border transition-colors ${
              previewDark
                ? 'dark bg-[#080E1A] border-slate-800'
                : 'bg-[#F1F5F9] border-slate-200'
            }`}
          >
            <StorefrontNoticeCard
              previewMode
              content={previewContent}
              onAction={() => setTestModalOpen(true)}
            />
          </div>
        </div>
      </div>

      <StorefrontWelcomeNoticeModal
        open={testModalOpen}
        content={previewContent}
        onAction={() => setTestModalOpen(false)}
        onClose={() => setTestModalOpen(false)}
      />
    </div>
  );
}
