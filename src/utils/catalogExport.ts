import JSZip from 'jszip';
import type { Product } from '../types/inventory';

function escapeCsvCell(val: string | number | undefined): string {
  const str = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function exportCatalogCsv(
  products: Product[],
  visibilityMap?: Map<string, boolean>,
  filePrefix = 'kataloq'
): void {
  const headers = [
    'Məhsul adı',
    'Barkod / SKU',
    'Kateqoriya',
    'Alt-kateqoriya',
    'Brend',
    'İstifadə sahəsi',
    'Alış qiyməti (AZN)',
    'Pərakəndə qiymət (AZN)',
    'Endirimsiz qiymət (AZN)',
    'Topdan qiymət (AZN)',
    'Topdan min. say',
    'Korporativ qiymət 50+ (AZN)',
    'Stok miqdarı',
    'Vahid',
    'Min. stok',
    'Rəf yeri',
    'Saytda status',
  ];

  const rows = products.map((p) => {
    const isVisible = visibilityMap ? visibilityMap.get(p.id) !== false : true;
    const scopeLabel =
      p.usageScope === 'school'
        ? 'Məktəb'
        : p.usageScope === 'office'
        ? 'Ofis'
        : p.usageScope === 'both'
        ? 'Məktəb və Ofis'
        : '';

    return [
      p.name,
      p.barcode,
      p.category,
      p.subCategory || '',
      p.brand || '',
      scopeLabel,
      typeof p.purchasePrice === 'number' ? p.purchasePrice.toFixed(2) : '',
      p.salePrice.toFixed(2),
      typeof p.compareAtPrice === 'number' ? p.compareAtPrice.toFixed(2) : '',
      typeof p.wholesalePrice === 'number' ? p.wholesalePrice.toFixed(2) : '',
      typeof p.wholesaleMinQty === 'number' ? String(p.wholesaleMinQty) : '',
      typeof p.bulkPrice === 'number' ? p.bulkPrice.toFixed(2) : '',
      String(p.quantity),
      p.unit,
      typeof p.minStock === 'number' ? String(p.minStock) : '5',
      p.shelfLocation || '',
      isVisible ? 'Aktiv' : 'Gizli',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filePrefix}_${getDateStamp()}.csv`);
}

function escapeXml(raw: string | number): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(index1: number): string {
  let n = index1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export async function exportCatalogXlsx(
  products: Product[],
  visibilityMap?: Map<string, boolean>,
  storeName = 'Məktəbli',
  filePrefix = 'kataloq'
): Promise<void> {
  const headers = [
    'Məhsul adı',
    'Barkod / SKU',
    'Kateqoriya',
    'Alt-kateqoriya',
    'Brend',
    'Alış (AZN)',
    'Pərakəndə (AZN)',
    'Endirimsiz (AZN)',
    'Topdan (AZN)',
    'Topdan min.',
    'Korporativ 50+ (AZN)',
    'Stok',
    'Vahid',
    'Status',
  ];

  const sheetRows: Array<Array<string | number>> = [
    [`${storeName} — Məhsul Kataloqu və Qiymət Siyahısı (${getDateStamp()})`],
    headers,
    ...products.map((p) => {
      const isVisible = visibilityMap ? visibilityMap.get(p.id) !== false : true;
      return [
        p.name,
        p.barcode,
        p.category,
        p.subCategory || '',
        p.brand || '',
        typeof p.purchasePrice === 'number' ? p.purchasePrice : '',
        p.salePrice,
        typeof p.compareAtPrice === 'number' ? p.compareAtPrice : '',
        typeof p.wholesalePrice === 'number' ? p.wholesalePrice : '',
        typeof p.wholesaleMinQty === 'number' ? p.wholesaleMinQty : '',
        typeof p.bulkPrice === 'number' ? p.bulkPrice : '',
        p.quantity,
        p.unit,
        isVisible ? 'Aktiv' : 'Gizli',
      ];
    }),
  ];

  const rowsXml = sheetRows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row
        .map((val, cIdx) => {
          if (val === '' || val === undefined || val === null) return '';
          const ref = `${colLetter(cIdx + 1)}${rNum}`;
          const styleId = rNum === 1 ? '1' : rNum === 2 ? '2' : '0';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  const worksheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>` +
    `<col min="1" max="1" width="38" customWidth="1"/>` +
    `<col min="2" max="2" width="18" customWidth="1"/>` +
    `<col min="3" max="5" width="20" customWidth="1"/>` +
    `<col min="6" max="14" width="14" customWidth="1"/>` +
    `</cols>` +
    `<sheetData>${rowsXml}</sheetData>` +
    `</worksheet>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<fonts count="3">` +
    `<font><sz val="11"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>` +
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
    `</fonts>` +
    `<fills count="3">` +
    `<fill><patternFill patternType="none"/></fill>` +
    `<fill><patternFill patternType="gray125"/></fill>` +
    `<fill><patternFill patternType="solid"><fgColor rgb="FF172554"/></patternFill></fill>` +
    `</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="3">` +
    `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
    `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
    `<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
    `</cellXfs>` +
    `</styleSheet>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    `</Types>`;

  const relsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="Kataloq" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', relsXml);
  const xl = zip.folder('xl');
  xl?.file('workbook.xml', workbookXml);
  xl?.file('styles.xml', stylesXml);
  xl?.folder('_rels')?.file('workbook.xml.rels', workbookRelsXml);
  xl?.folder('worksheets')?.file('sheet1.xml', worksheetXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `${filePrefix}_${getDateStamp()}.xlsx`);
}
