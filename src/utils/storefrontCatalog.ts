import heroCorporateOfficeImg from '../assets/images/hero_corporate_office_1796766961463.jpg';
import heroCreativeArtImg from '../assets/images/hero_creative_art_notebooks_1797580598188.jpg';
import heroSchoolSeasonImg from '../assets/images/hero_storefront_stationery_1796757972030.jpg';
import catOfficeArchivingImg from '../assets/images/cat_office_archiving_1796766961971.jpg';
import catOfficeTechImg from '../assets/images/cat_office_tech_1796766962883.jpg';
import catPaperNotebooksImg from '../assets/images/cat_paper_notebooks_1796766962141.jpg';
import catSchoolArtImg from '../assets/images/cat_school_art_1796766962427.jpg';
import catWritingToolsImg from '../assets/images/cat_writing_tools_1796766961534.jpg';
import type { PublicProduct, StationeryIconId, UsageScope } from '../types/inventory';

export const STOREFRONT_HERO_IMAGES = {
  school: heroSchoolSeasonImg,
  corporate: heroCorporateOfficeImg,
  creative: heroCreativeArtImg,
} as const;

export type StorefrontCategoryId =
  | 'writing_tools'
  | 'paper_notebooks'
  | 'office_archiving'
  | 'school_bags_art'
  | 'office_tech';

export interface StorefrontCategoryMeta {
  id: StorefrontCategoryId;
  title: string;
  shortTitle: string;
  description: string;
  image: string;
  subCategories: string[];
  aliases: string[];
}

export const STOREFRONT_CATEGORIES: StorefrontCategoryMeta[] = [
  {
    id: 'writing_tools',
    title: 'Yazı alətləri',
    shortTitle: 'Yazı alətləri',
    description: 'Qələmlər, markerlər, karandaşlar və tekstmarkerlər',
    image: catWritingToolsImg,
    subCategories: ['Qələmlər', 'Markerlər', 'Karandaşlar', 'Korrektorlar'],
    aliases: ['yazı alətləri', 'qələm və marker', 'qələm', 'marker'],
  },
  {
    id: 'paper_notebooks',
    title: 'Kağız və dəftər məhsulları',
    shortTitle: 'Kağız və dəftər',
    description: 'A4/A3 ofis kağızları, bloknotlar və məktəb dəftərləri',
    image: catPaperNotebooksImg,
    subCategories: ['A4 Çap Kağızı', 'Bloknotlar', 'Məktəb Dəftərləri', 'Yapışqanlı Stikerlər'],
    aliases: ['kağız və dəftər məhsulları', 'kağız və dəftər', 'kağız', 'dəftər'],
  },
  {
    id: 'office_archiving',
    title: 'Ofis təşkilatçıları və arxivləmə',
    shortTitle: 'Arxiv və ofis',
    description: 'Qovluqlar, fayllar, steplerlər və masaüstü dəstlər',
    image: catOfficeArchivingImg,
    subCategories: ['Qovluqlar', 'Fayllar', 'Masaüstü Dəstlər', 'Stepler və Sancaqlar'],
    aliases: [
      'ofis təşkilatçıları və arxivləmə',
      'qovluq və arxiv',
      'masaüstü ləvazimat',
      'yapışqan və skotç',
      'arxiv',
    ],
  },
  {
    id: 'school_bags_art',
    title: 'Məktəb çantaları və rəsm ləvazimatları',
    shortTitle: 'Çanta və rəsm',
    description: 'Ortopedik çantalar, penallar, boyalar və fırçalar',
    image: catSchoolArtImg,
    subCategories: ['Məktəb Çantaları', 'Rəsm Boyaları', 'Fırça və Albomlar', 'Penallar'],
    aliases: ['məktəb çantaları və rəsm ləvazimatları', 'çanta', 'rəsm', 'oyuncaq', 'kitab'],
  },
  {
    id: 'office_tech',
    title: 'Ofis texnikası və sərf materialları',
    shortTitle: 'Ofis texnikası',
    description: 'Katriclər, kalkulyatorlar, laminasiya və batareyalar',
    image: catOfficeTechImg,
    subCategories: ['Katriclər', 'Kalkulyatorlar', 'Laminasiya Plyonkası', 'Batareyalar'],
    aliases: ['ofis texnikası və sərf materialları', 'ofis texnikası', 'katric', 'batareya'],
  },
];

export const FEATURED_BRANDS = [
  'SvetoCopy',
  'Maped',
  'ErichKrause',
  'Faber-Castell',
  'Deli',
  'Casio',
] as const;

export const FREE_COURIER_THRESHOLD_AZN = 100;
export const STANDARD_COURIER_FEE_AZN = 5;

export function normalizeAz(val: string): string {
  return val
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/ç/g, 'c')
    .trim();
}

export function matchStorefrontCategoryMeta(
  category: string,
  name = ''
): StorefrontCategoryMeta | null {
  const normCat = normalizeAz(category);
  const normName = normalizeAz(name);

  for (const meta of STOREFRONT_CATEGORIES) {
    if (normalizeAz(meta.title) === normCat) {
      return meta;
    }
    if (meta.aliases.some((alias) => normCat.includes(normalizeAz(alias)))) {
      return meta;
    }
  }

  if (
    normName.includes('qelem') ||
    normName.includes('marker') ||
    normName.includes('karandas')
  ) {
    return STOREFRONT_CATEGORIES[0];
  }
  if (
    normName.includes('a4') ||
    normName.includes('kagiz') ||
    normName.includes('defter') ||
    normName.includes('bloknot')
  ) {
    return STOREFRONT_CATEGORIES[1];
  }
  if (
    normName.includes('qovluq') ||
    normName.includes('fayl') ||
    normName.includes('stepler') ||
    normName.includes('skotc')
  ) {
    return STOREFRONT_CATEGORIES[2];
  }
  if (
    normName.includes('canta') ||
    normName.includes('boya') ||
    normName.includes('akvarel') ||
    normName.includes('resm')
  ) {
    return STOREFRONT_CATEGORIES[3];
  }
  if (
    normName.includes('katric') ||
    normName.includes('kalkulyator') ||
    normName.includes('laminasiya') ||
    normName.includes('batareya')
  ) {
    return STOREFRONT_CATEGORIES[4];
  }

  return null;
}

export function getStorefrontCategoryImage(
  category: string,
  name = '',
  imageKey?: string
): string {
  if (imageKey) {
    const byKey = STOREFRONT_CATEGORIES.find((c) => c.id === imageKey);
    if (byKey) return byKey.image;
  }
  const matched = matchStorefrontCategoryMeta(category, name);
  return matched ? matched.image : STOREFRONT_HERO_IMAGES.school;
}

export function resolveTieredUnitPrice(
  product: Pick<
    PublicProduct,
    'salePrice' | 'wholesalePrice' | 'wholesaleMinQty' | 'bulkPrice'
  >,
  quantity: number
): { unitPrice: number; tierLabel: string; isDiscountedTier: boolean } {
  const basePrice = Math.max(0, Math.round(product.salePrice * 100) / 100);
  const minQty =
    typeof product.wholesaleMinQty === 'number' && product.wholesaleMinQty > 1
      ? Math.round(product.wholesaleMinQty)
      : 10;

  if (
    quantity >= 50 &&
    typeof product.bulkPrice === 'number' &&
    product.bulkPrice > 0 &&
    product.bulkPrice < basePrice
  ) {
    return {
      unitPrice: Math.round(product.bulkPrice * 100) / 100,
      tierLabel: '50+ ədəd (Korporativ)',
      isDiscountedTier: true,
    };
  }

  if (
    quantity >= minQty &&
    typeof product.wholesalePrice === 'number' &&
    product.wholesalePrice > 0 &&
    product.wholesalePrice < basePrice
  ) {
    return {
      unitPrice: Math.round(product.wholesalePrice * 100) / 100,
      tierLabel: `${minQty}+ ədəd (Topdan)`,
      isDiscountedTier: true,
    };
  }

  return {
    unitPrice: basePrice,
    tierLabel: 'Pərakəndə',
    isDiscountedTier: false,
  };
}

export interface PriceTierRow {
  rangeLabel: string;
  minQty: number;
  unitPrice: number;
  savingsPercent: number;
}

export function getProductPriceTiers(
  product: Pick<
    PublicProduct,
    'salePrice' | 'wholesalePrice' | 'wholesaleMinQty' | 'bulkPrice'
  >
): PriceTierRow[] {
  const basePrice = Math.max(0, Math.round(product.salePrice * 100) / 100);
  const minQty =
    typeof product.wholesaleMinQty === 'number' && product.wholesaleMinQty > 1
      ? Math.round(product.wholesaleMinQty)
      : 10;

  const tiers: PriceTierRow[] = [
    {
      rangeLabel: `1 – ${Math.max(1, minQty - 1)} ədəd`,
      minQty: 1,
      unitPrice: basePrice,
      savingsPercent: 0,
    },
  ];

  const wholesale =
    typeof product.wholesalePrice === 'number' &&
    product.wholesalePrice > 0 &&
    product.wholesalePrice < basePrice
      ? Math.round(product.wholesalePrice * 100) / 100
      : Math.round(basePrice * 0.92 * 100) / 100;

  tiers.push({
    rangeLabel: `${minQty} – 49 ədəd`,
    minQty,
    unitPrice: wholesale,
    savingsPercent:
      basePrice > 0 ? Math.max(1, Math.round(((basePrice - wholesale) / basePrice) * 100)) : 0,
  });

  const bulk =
    typeof product.bulkPrice === 'number' &&
    product.bulkPrice > 0 &&
    product.bulkPrice < wholesale
      ? Math.round(product.bulkPrice * 100) / 100
      : Math.round(basePrice * 0.85 * 100) / 100;

  tiers.push({
    rangeLabel: '50+ ədəd',
    minQty: 50,
    unitPrice: bulk,
    savingsPercent:
      basePrice > 0 ? Math.max(1, Math.round(((basePrice - bulk) / basePrice) * 100)) : 0,
  });

  return tiers;
}

export interface StarterCatalogProductSeed {
  name: string;
  barcode: string;
  category: string;
  subCategory: string;
  brand: string;
  usageScope: UsageScope;
  quantity: number;
  unit: string;
  purchasePrice: number;
  salePrice: number;
  compareAtPrice?: number;
  wholesalePrice: number;
  wholesaleMinQty: number;
  bulkPrice: number;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isBundle?: boolean;
  dimensions: string;
  color: string;
  packSize: string;
  originCountry: string;
  shelfLocation: string;
  notes: string;
  icon: StationeryIconId;
}

export const STARTER_B2B_CATALOG_SEEDS: StarterCatalogProductSeed[] = [
  {
    name: 'SvetoCopy Classic A4 Çap Kağızı 80 q/m² (500 vərəq)',
    barcode: 'SVT-A4-500',
    category: 'Kağız və dəftər məhsulları',
    subCategory: 'A4 Çap Kağızı',
    brand: 'SvetoCopy',
    usageScope: 'both',
    quantity: 120,
    unit: 'paket',
    purchasePrice: 6.4,
    salePrice: 8.9,
    compareAtPrice: 9.8,
    wholesalePrice: 8.2,
    wholesaleMinQty: 10,
    bulkPrice: 7.6,
    isBestSeller: true,
    dimensions: '210 × 297 mm (A4)',
    color: 'Parlaq ağ (CIE 146)',
    packSize: '500 vərəq / paket',
    originCountry: 'Rusiya',
    shelfLocation: 'Rəf A-1',
    notes: 'Lazer və şırnaqlı printerlər üçün yüksək ağlıqlı gündəlik ofis kağızı.',
    icon: 'paper',
  },
  {
    name: 'ErichKrause R-301 Gel Qələm 0.5 mm Göy',
    barcode: 'EK-R301-BLU',
    category: 'Yazı alətləri',
    subCategory: 'Qələmlər',
    brand: 'ErichKrause',
    usageScope: 'both',
    quantity: 240,
    unit: 'ədəd',
    purchasePrice: 0.45,
    salePrice: 0.85,
    wholesalePrice: 0.72,
    wholesaleMinQty: 10,
    bulkPrice: 0.62,
    isBestSeller: true,
    dimensions: '142 × 9 mm (ucluq 0.5 mm)',
    color: 'Göy',
    packSize: '12 ədəd / qutu',
    originCountry: 'Almaniya / Çin',
    shelfLocation: 'Rəf B-1',
    notes: 'Erqonomik rezin tutacaqlı, sürətli quruyan gel mürəkkəbli qələm.',
    icon: 'pen',
  },
  {
    name: 'Faber-Castell Textliner 46 Neon Marker Dəsti (4 rəng)',
    barcode: 'FC-TL46-4PK',
    category: 'Yazı alətləri',
    subCategory: 'Markerlər',
    brand: 'Faber-Castell',
    usageScope: 'both',
    quantity: 65,
    unit: 'dəst',
    purchasePrice: 4.1,
    salePrice: 6.5,
    compareAtPrice: 7.4,
    wholesalePrice: 5.8,
    wholesaleMinQty: 10,
    bulkPrice: 5.2,
    isNewArrival: true,
    dimensions: '115 × 105 × 18 mm',
    color: 'Sarı, yaşıl, çəhrayı, narıncı',
    packSize: '4 ədəd / dəst',
    originCountry: 'Almaniya',
    shelfLocation: 'Rəf B-3',
    notes: 'Su əsaslı mürəkkəb, bütün kağız növlərində aydın vurğulama.',
    icon: 'marker',
  },
  {
    name: 'Deli Rio A4 Qövs Mexanizmli Qovluq (75 mm)',
    barcode: 'DL-ARCH-75',
    category: 'Ofis təşkilatçıları və arxivləmə',
    subCategory: 'Qovluqlar',
    brand: 'Deli',
    usageScope: 'office',
    quantity: 95,
    unit: 'ədəd',
    purchasePrice: 2.6,
    salePrice: 4.4,
    wholesalePrice: 3.9,
    wholesaleMinQty: 10,
    bulkPrice: 3.45,
    isBestSeller: true,
    dimensions: '318 × 285 × 75 mm',
    color: 'Tünd göy',
    packSize: '500 vərəq tutumu',
    originCountry: 'Çin',
    shelfLocation: 'Rəf C-2',
    notes: 'Korporativ müqavilə və mühasibat sənədlərinin uzunmüddətli arxivləşdirilməsi üçün.',
    icon: 'folder',
  },
  {
    name: 'Maped Essential Metal Stepler №24/6 + Sancaq Dəsti',
    barcode: 'MP-STP-246',
    category: 'Ofis təşkilatçıları və arxivləmə',
    subCategory: 'Stepler və Sancaqlar',
    brand: 'Maped',
    usageScope: 'office',
    quantity: 48,
    unit: 'dəst',
    purchasePrice: 5.2,
    salePrice: 8.5,
    compareAtPrice: 9.5,
    wholesalePrice: 7.6,
    wholesaleMinQty: 10,
    bulkPrice: 6.9,
    isNewArrival: true,
    dimensions: '132 × 36 × 54 mm',
    color: 'Qara / Gümüşü',
    packSize: '1 stepler + 1000 sancaq',
    originCountry: 'Fransa',
    shelfLocation: 'Rəf C-4',
    notes: '25 vərəqə qədər səlis tikmə gücü və sürüşməyən baza.',
    icon: 'scissors_stapler',
  },
  {
    name: 'Maped Color Peps Akvarel Boya və Fırça Dəsti (24 rəng)',
    barcode: 'MP-ART-24',
    category: 'Məktəb çantaları və rəsm ləvazimatları',
    subCategory: 'Rəsm Boyaları',
    brand: 'Maped',
    usageScope: 'school',
    quantity: 54,
    unit: 'dəst',
    purchasePrice: 6.1,
    salePrice: 9.9,
    compareAtPrice: 11.5,
    wholesalePrice: 8.8,
    wholesaleMinQty: 10,
    bulkPrice: 7.9,
    isNewArrival: true,
    dimensions: '240 × 125 × 20 mm',
    color: '24 canlı rəng',
    packSize: '24 rəng + 1 fırça',
    originCountry: 'Fransa',
    shelfLocation: 'Rəf D-1',
    notes: 'Yüksək piqmentli, asan qarışan məktəb akvarel boyası.',
    icon: 'paint_brush',
  },
  {
    name: 'ErichKrause Ergoline Ortopedik Məktəb Çantası (17L)',
    barcode: 'EK-BAG-17L',
    category: 'Məktəb çantaları və rəsm ləvazimatları',
    subCategory: 'Məktəb Çantaları',
    brand: 'ErichKrause',
    usageScope: 'school',
    quantity: 22,
    unit: 'ədəd',
    purchasePrice: 36.0,
    salePrice: 54.0,
    compareAtPrice: 62.0,
    wholesalePrice: 48.0,
    wholesaleMinQty: 10,
    bulkPrice: 44.0,
    isBestSeller: true,
    dimensions: '380 × 290 × 170 mm',
    color: 'Tünd göy',
    packSize: '17 litr / sukeçirməz',
    originCountry: 'Almaniya',
    shelfLocation: 'Rəf D-5',
    notes: 'Nəfəs alan ortopedik arxa panel və işıqəksedici zolaqlar.',
    icon: 'bag',
  },
  {
    name: 'Casio DJ-120D Plus 12 Rəqəmli Masaüstü Kalkulyator',
    barcode: 'CAS-DJ120D',
    category: 'Ofis texnikası və sərf materialları',
    subCategory: 'Kalkulyatorlar',
    brand: 'Casio',
    usageScope: 'office',
    quantity: 30,
    unit: 'ədəd',
    purchasePrice: 19.5,
    salePrice: 29.9,
    wholesalePrice: 26.9,
    wholesaleMinQty: 10,
    bulkPrice: 24.5,
    isBestSeller: true,
    dimensions: '192 × 144 × 34.6 mm',
    color: 'Gümüşü-qara',
    packSize: '1 ədəd (Günəş + batareya)',
    originCountry: 'Yaponiya',
    shelfLocation: 'Rəf E-1',
    notes: 'Mühasibat və kassa hesablamaları üçün 300 addımlı yoxlama funksiyası.',
    icon: 'office_supplies',
  },
  {
    name: 'Deli A4 Laminasiya Plyonkası 100 mikron (100 ədəd)',
    barcode: 'DL-LAM-100',
    category: 'Ofis texnikası və sərf materialları',
    subCategory: 'Laminasiya Plyonkası',
    brand: 'Deli',
    usageScope: 'office',
    quantity: 70,
    unit: 'qutu',
    purchasePrice: 8.8,
    salePrice: 13.5,
    compareAtPrice: 15.0,
    wholesalePrice: 12.1,
    wholesaleMinQty: 10,
    bulkPrice: 10.9,
    dimensions: '216 × 303 mm (A4)',
    color: 'Şəffaf parlaq',
    packSize: '100 vərəq / qutu',
    originCountry: 'Çin',
    shelfLocation: 'Rəf E-3',
    notes: 'Sertifikat, menyu və rəsmi sənədlərin qorunması üçün.',
    icon: 'paper',
  },
  {
    name: 'Korporativ Ofis Başlanğıc Paketi (A4 Kağız + Qələm + Qovluq + Bloknot)',
    barcode: 'B2B-OFIS-PACK',
    category: 'Ofis təşkilatçıları və arxivləmə',
    subCategory: 'Masaüstü Dəstlər',
    brand: 'Deli',
    usageScope: 'office',
    quantity: 40,
    unit: 'dəst',
    purchasePrice: 18.0,
    salePrice: 26.5,
    compareAtPrice: 31.0,
    wholesalePrice: 23.8,
    wholesaleMinQty: 10,
    bulkPrice: 21.5,
    isBundle: true,
    isBestSeller: true,
    dimensions: '340 × 250 × 120 mm',
    color: 'Qarışıq korporativ',
    packSize: '12 predmetli hazır dəst',
    originCountry: 'Azərbaycan / Qarışıq',
    shelfLocation: 'Rəf C-1',
    notes: 'Yeni işə başlayan əməkdaş və ofislər üçün tam hazır təchizat paketi.',
    icon: 'office_supplies',
  },
];
