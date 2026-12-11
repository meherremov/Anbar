import { Building2, Printer, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { PublicOrder, StorefrontMeta } from '../types/inventory';

interface PrintableInvoiceModalProps {
  order: PublicOrder | null;
  storefrontMeta: StorefrontMeta;
  storeTaxId?: string;
  onClose: () => void;
}

function formatMoney(val: number): string {
  return `${val.toLocaleString('az-AZ', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₼`;
}

function formatDateTime(ts: PublicOrder['createdAt']): string {
  if (!ts || typeof ts.toDate !== 'function') {
    return new Date().toLocaleString('az-AZ', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return ts.toDate().toLocaleString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function paymentLabel(method?: PublicOrder['paymentMethod']): string {
  switch (method) {
    case 'online_card':
      return 'Onlayn bank kartı';
    case 'bank_transfer':
      return 'Bank köçürməsi / Hesab-faktura';
    case 'cash_on_delivery':
    default:
      return 'Qapıda nağd / terminal';
  }
}

function statusLabel(status: PublicOrder['status']): string {
  switch (status) {
    case 'new':
      return 'Yeni';
    case 'confirmed':
      return 'Təsdiqləndi';
    case 'preparing':
      return 'Hazırlanır';
    case 'shipping':
      return 'Kuryerdə';
    case 'completed':
      return 'Tamamlandı';
    case 'cancelled':
      return 'Ləğv edildi';
  }
}

export function PrintableInvoiceModal({
  order,
  storefrontMeta,
  storeTaxId,
  onClose,
}: PrintableInvoiceModalProps) {
  if (!order) return null;

  const subtotal =
    typeof order.subtotalAmount === 'number'
      ? order.subtotalAmount
      : order.items.reduce((sum, item) => sum + item.lineTotal, 0);
  const discount = typeof order.discountAmount === 'number' ? order.discountAmount : 0;
  const deliveryFee = typeof order.deliveryFee === 'number' ? order.deliveryFee : 0;

  const handlePrint = () => {
    document.body.setAttribute('data-invoice-print-only', 'true');
    const cleanup = () => {
      document.body.removeAttribute('data-invoice-print-only');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  };

  const invoiceSheet = (
    <div className="bg-white text-slate-900 p-6 sm:p-8 rounded-xl border border-slate-200 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-slate-900 pb-5">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
            {order.customerType === 'corporate'
              ? 'Korporativ Qaimə-Faktura'
              : 'Müştəri Sifariş Qaiməsi / Çeki'}
          </div>
          <h2 className="text-2xl font-extrabold text-slate-950 mt-1">
            {storefrontMeta.storeName || 'Məktəbli'}
          </h2>
          {storefrontMeta.subtitle ? (
            <p className="text-xs text-slate-600">{storefrontMeta.subtitle}</p>
          ) : null}
          <div className="mt-2 space-y-0.5 text-xs text-slate-600">
            {storefrontMeta.address ? <p>Ünvan: {storefrontMeta.address}</p> : null}
            {storefrontMeta.phone ? <p>Əlaqə: {storefrontMeta.phone}</p> : null}
            {storeTaxId ? <p className="font-mono">Satıcı VÖEN: {storeTaxId}</p> : null}
          </div>
        </div>

        <div className="sm:text-right space-y-1">
          <div className="text-xs font-semibold text-slate-500">Qaimə №</div>
          <div className="text-xl font-bold font-mono text-slate-950">
            {order.orderNumber}
          </div>
          <div className="text-xs text-slate-600">Tarix: {formatDateTime(order.createdAt)}</div>
          <div className="inline-block px-2.5 py-0.5 rounded bg-slate-100 text-slate-800 text-xs font-semibold">
            Status: {statusLabel(order.status)}
          </div>
        </div>
      </div>

      {/* Parties Info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
        <div className="space-y-1">
          <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
            Alıcı Məlumatları
          </div>
          {order.customerType === 'corporate' ? (
            <>
              <div className="flex items-center gap-1.5 font-bold text-slate-900 text-sm">
                <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
                <span>{order.companyName || order.customerName}</span>
              </div>
              {order.companyTaxId ? (
                <div className="font-mono text-slate-700">
                  VÖEN: <span className="font-bold">{order.companyTaxId}</span>
                </div>
              ) : null}
              {order.contactPerson ? (
                <div className="text-slate-700">Məsul şəxs: {order.contactPerson}</div>
              ) : null}
              <div className="text-slate-700">Sifarişçi: {order.customerName}</div>
              {order.requiresEInvoice ? (
                <div className="font-semibold text-blue-800">
                  • Rəsmi e-Qaimə tələb olunur
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="font-bold text-slate-900 text-sm">{order.customerName}</div>
              <div className="text-slate-600">Müştəri növü: Pərakəndə (B2C)</div>
            </>
          )}
          <div className="font-mono text-slate-700">Tel: {order.customerPhone}</div>
        </div>

        <div className="space-y-1">
          <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
            Çatdırılma və Ödəniş
          </div>
          <div className="text-slate-700">
            Üsul:{' '}
            <span className="font-semibold">
              {order.deliveryMethod === 'pickup' ? 'Mağazadan təhvil' : 'Kuryer çatdırılması'}
            </span>
          </div>
          {order.deliveryAddress ? (
            <div className="text-slate-700">Ünvan: {order.deliveryAddress}</div>
          ) : null}
          <div className="text-slate-700">
            Ödəniş: <span className="font-semibold">{paymentLabel(order.paymentMethod)}</span>
          </div>
          {order.note ? <div className="text-slate-600 italic">Qeyd: {order.note}</div> : null}
        </div>
      </div>

      {/* Items Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-left">
              <th className="py-2.5 px-3 font-semibold w-10">#</th>
              <th className="py-2.5 px-3 font-semibold">Məhsulun adı</th>
              <th className="py-2.5 px-3 font-semibold text-center">Vahid</th>
              <th className="py-2.5 px-3 font-semibold text-right">Miqdar</th>
              <th className="py-2.5 px-3 font-semibold text-right">Qiymət</th>
              <th className="py-2.5 px-3 font-semibold text-right">Məbləğ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 border-b border-slate-300">
            {order.items.map((item, idx) => (
              <tr key={`${item.productId}_${idx}`}>
                <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-900">
                  {item.productName}
                </td>
                <td className="py-2.5 px-3 text-center text-slate-600">{item.unit}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {item.quantity}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {formatMoney(item.unitPrice)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-950">
                  {formatMoney(item.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex flex-col sm:flex-row justify-between gap-6 items-start sm:items-end pt-2">
        <div className="grid grid-cols-2 gap-8 text-xs text-slate-600 pt-4">
          <div>
            <div className="mb-6 font-semibold text-slate-800">Təhvil verdi (Satıcı):</div>
            <div className="w-40 border-b border-slate-400" />
            <div className="mt-1 text-[10px] text-slate-400">İmza / Möhür</div>
          </div>
          <div>
            <div className="mb-6 font-semibold text-slate-800">Təhvil aldı (Alıcı):</div>
            <div className="w-40 border-b border-slate-400" />
            <div className="mt-1 text-[10px] text-slate-400">İmza / Tarix</div>
          </div>
        </div>

        <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between text-slate-600">
            <span>Məhsul cəmi ({order.itemCount} ədəd):</span>
            <span className="font-mono tabular-nums font-semibold">
              {formatMoney(subtotal)}
            </span>
          </div>
          {discount > 0 ? (
            <div className="flex items-center justify-between text-emerald-700 font-semibold">
              <span>Endirim {order.promoCode ? `(${order.promoCode})` : ''}:</span>
              <span className="font-mono tabular-nums">-{formatMoney(discount)}</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between text-slate-600">
            <span>Çatdırılma haqqı:</span>
            <span className="font-mono tabular-nums font-semibold">
              {deliveryFee > 0 ? formatMoney(deliveryFee) : 'Pulsuz'}
            </span>
          </div>
          <div className="border-t border-slate-300 pt-2 flex items-center justify-between text-sm font-extrabold text-slate-950">
            <span>Yekun məbləğ:</span>
            <span className="font-mono tabular-nums">{formatMoney(order.totalAmount)}</span>
          </div>
        </div>
      </div>
    </div>
  );

  const printPortalRoot =
    typeof document !== 'undefined'
      ? document.getElementById('invoice-print-root')
      : null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-[1px] overflow-y-auto">
        <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
        <div className="relative z-10 w-full max-w-3xl bg-white dark:bg-[#131C31] rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-6">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Qaimə / Çek Çap Görünüşü · {order.orderNumber}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                A4 kağız və ya PDF yadda saxlamaq üçün Çap Et düyməsini sıxın
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Qaiməni Çap Et / PDF</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg cursor-pointer"
                aria-label="Bağla"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-6 max-h-[82vh] overflow-y-auto bg-slate-100 dark:bg-slate-950">
            {invoiceSheet}
          </div>
        </div>
      </div>

      {printPortalRoot ? createPortal(invoiceSheet, printPortalRoot) : null}
    </>
  );
}
