'use client';

import { useRef, useState } from 'react';
import { Printer, X, Usb, Check, Loader2, Bluetooth, BluetoothOff } from 'lucide-react';
import {
  printReceipt,
  isWebSerialSupported,
  isWebBluetoothSupported,
  connectPrinter,
  isPrinterConnected,
  disconnectPrinter,
  connectBluetoothPrinter,
  isBluetoothPrinterConnected,
  disconnectBluetoothPrinter,
  type ReceiptData,
} from '@/lib/thermal-printer';
import { formatPrice, cn } from '@/lib/utils';
import { escapeHtml } from '@/lib/sanitize';
import type { Order } from '@/types';
import { useDashboardLocale } from '@/hooks/use-dashboard-locale';

interface OrderReceiptProps {
  order: Order;
  restaurantName: string;
  restaurantPhone?: string;
  restaurantAddress?: string;
  currency: string;
  taxLabel?: string;
  taxIncluded?: boolean;
  onClose: () => void;
}

function buildReceiptData(
  order: Order,
  restaurantName: string,
  restaurantPhone: string | undefined,
  restaurantAddress: string | undefined,
  currency: string,
  taxLabel?: string,
  taxIncluded?: boolean,
): ReceiptData {
  const items = (order.items ?? []).map((item) => {
    const prod = item.product as { name: string } | undefined;
    return {
      name: prod?.name ?? 'Producto',
      qty: item.qty,
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
      notes: item.notes || undefined,
    };
  });

  const taxAmt = order.tax_amount ? Number(order.tax_amount) : undefined;
  const tipAmt = Number(order.tip_amount) || 0;
  const deliveryFeeAmt = Number(order.delivery_fee) || 0;
  const subtotal = Number(order.total) - tipAmt - deliveryFeeAmt - (taxAmt && !taxIncluded ? taxAmt : 0);

  return {
    restaurantName,
    restaurantPhone: restaurantPhone || undefined,
    restaurantAddress: restaurantAddress || undefined,
    orderNumber: order.order_number,
    date: new Date(order.created_at).toLocaleString('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short',
    }),
    customerName: order.customer_name || '',
    customerPhone: order.customer_phone || undefined,
    orderType: order.order_type || undefined,
    tableName: order.table?.name || undefined,
    items,
    subtotal,
    tax: taxAmt,
    taxLabel: taxAmt ? (taxLabel ?? 'Tax') : undefined,
    taxIncluded,
    total: Number(order.total),
    notes: order.notes || undefined,
    currency,
  };
}

export function OrderReceipt({
  order,
  restaurantName,
  restaurantPhone,
  restaurantAddress,
  currency,
  taxLabel,
  taxIncluded,
  onClose,
}: OrderReceiptProps) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const [printResult, setPrintResult] = useState<string | null>(null);
  const [printerConnected, setPrinterConnected] = useState(isPrinterConnected());
  const [btConnected, setBtConnected] = useState(isBluetoothPrinterConnected());

  const fmtPrice = (n: number) => formatPrice(n, currency);
  const { locale } = useDashboardLocale();
  const en = locale === 'en';

  const orderTypeLabels: Record<string, string> = {
    dine_in: en ? 'Dine-in' : 'En local',
    pickup: en ? 'Pickup' : 'Para recoger',
    delivery: 'Delivery',
  };

  const handleThermalPrint = async () => {
    setPrinting(true);
    setPrintResult(null);
    const data = buildReceiptData(order, restaurantName, restaurantPhone, restaurantAddress, currency, taxLabel, taxIncluded);
    const result = await printReceipt(data);

    if (result.success) {
      setPrintResult(result.method);
      if (result.method === 'serial') setPrinterConnected(true);
      if (result.method === 'bluetooth') setBtConnected(true);
    } else {
      handleBrowserPrint();
    }
    setPrinting(false);
  };

  const handleBtConnect = async () => {
    const char = await connectBluetoothPrinter();
    setBtConnected(!!char);
  };

  const handleBtDisconnect = async () => {
    await disconnectBluetoothPrinter();
    setBtConnected(false);
  };

  const handleBrowserPrint = () => {
    const content = receiptRef.current;
    if (!content) return;

    const printWindow = window.open('', '_blank', 'width=320,height=600');
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Orden #${order.order_number}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Courier New', monospace; font-size: 12px; width: 80mm; padding: 4mm; }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .big { font-size: 16px; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          .row { display: flex; justify-content: space-between; }
          .item-note { font-size: 10px; color: #666; padding-left: 16px; }
          .mt { margin-top: 4px; }
          .mb { margin-bottom: 4px; }
          @media print {
            body { width: 80mm; margin: 0; padding: 2mm; }
            @page { size: 80mm auto; margin: 0; }
          }
        </style>
      </head>
      <body>
        ${content.innerHTML}
        <script>
          window.onload = function() { window.print(); window.onafterprint = function() { window.close(); }; };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleConnect = async () => {
    const port = await connectPrinter();
    setPrinterConnected(!!port);
  };

  const handleDisconnect = async () => {
    await disconnectPrinter();
    setPrinterConnected(false);
  };

  return (
    <>
      <div
        className="fixed inset-0 bg-black/20 z-50"
        onClick={onClose}
      />

      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-gray-500" />
            <h3 className="font-semibold text-sm text-gray-900">{en ? 'Print ticket' : 'Imprimir ticket'}</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receipt preview */}
        <div className="max-h-[50vh] overflow-y-auto p-5">
          <div
            ref={receiptRef}
            className="font-mono text-[11px] leading-relaxed bg-white border border-gray-100 rounded-lg p-4 shadow-inner"
          >
            <div className="center bold big mb">{restaurantName}</div>
            {restaurantAddress && <div className="center">{restaurantAddress}</div>}
            {restaurantPhone && <div className="center">Tel: {restaurantPhone}</div>}

            <div className="line" />

            <div className="center bold big">{en ? 'ORDER' : 'ORDEN'} #{order.order_number}</div>
            <div className="center mt">
              {new Date(order.created_at).toLocaleString(en ? 'en-US' : 'es-MX', { dateStyle: 'short', timeStyle: 'short' })}
            </div>

            <div className="line" />

            {order.customer_name && (
              <div className="row"><span>{en ? 'Customer' : 'Cliente'}:</span><span>{order.customer_name}</span></div>
            )}
            {order.customer_phone && (
              <div className="row"><span>{en ? 'Phone' : 'Tel'}:</span><span>{order.customer_phone}</span></div>
            )}
            {order.order_type && (
              <div className="row"><span>{en ? 'Type' : 'Tipo'}:</span><span>{orderTypeLabels[order.order_type] || order.order_type}</span></div>
            )}

            <div className="line" />

            {(order.items ?? []).map((item, i) => {
              const prod = item.product as { name: string } | undefined;
              return (
                <div key={i} className="mb">
                  <div className="bold">{item.qty}x {prod?.name ?? (en ? 'Product' : 'Producto')}</div>
                  <div className="row">
                    <span>&nbsp;&nbsp;{fmtPrice(Number(item.unit_price))} {en ? 'ea.' : 'c/u'}</span>
                    <span>{fmtPrice(Number(item.line_total))}</span>
                  </div>
                  {item.notes && <div className="item-note">&gt; {item.notes}</div>}
                </div>
              );
            })}

            <div className="line" />

            {order.tip_amount && Number(order.tip_amount) > 0 && (
              <div className="row">
                <span>{order.order_type === 'delivery' ? (en ? 'Driver tip' : 'Propina repartidor') : order.order_type === 'pickup' ? (en ? 'Staff tip' : 'Propina equipo') : (en ? 'Tip' : 'Propina')}</span>
                <span>{fmtPrice(Number(order.tip_amount))}</span>
              </div>
            )}
            {order.tax_amount && Number(order.tax_amount) > 0 && (
              <div className="row">
                <span>{taxLabel ?? 'Tax'}</span>
                <span>{fmtPrice(Number(order.tax_amount))}</span>
              </div>
            )}
            <div className="row bold big">
              <span>TOTAL</span>
              <span>{fmtPrice(Number(order.total))}</span>
            </div>

            {order.notes && (
              <>
                <div className="line" />
                <div>{en ? 'Notes' : 'Notas'}: {order.notes}</div>
              </>
            )}

            <div className="line" />
            <div className="center mt">{en ? 'Thank you for your order!' : '¡Gracias por tu compra!'}</div>
            <div className="center" style={{ fontSize: '9px', color: '#999' }}>Powered by MENIUS</div>
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-3 border-t border-gray-200 space-y-2">
          {/* USB connection row */}
          {isWebSerialSupported() && (
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <Usb className="w-3 h-3 text-gray-400" />
                <span className={printerConnected ? 'text-emerald-600 font-medium' : 'text-gray-500'}>
                  {printerConnected ? (en ? 'USB printer connected' : 'Impresora USB conectada') : (en ? 'No USB printer' : 'Sin impresora USB')}
                </span>
              </div>
              <button
                onClick={printerConnected ? handleDisconnect : handleConnect}
                className={cn(
                  'px-2 py-1 rounded-sm text-xs font-medium transition-colors',
                  printerConnected
                    ? 'text-red-500 hover:bg-red-50'
                    : 'text-indigo-600 hover:bg-indigo-50',
                )}
              >
                {printerConnected ? (en ? 'Disconnect' : 'Desconectar') : (en ? 'Connect' : 'Conectar')}
              </button>
            </div>
          )}

          {/* Bluetooth connection row */}
          {isWebBluetoothSupported() && (
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                {btConnected
                  ? <Bluetooth className="w-3 h-3 text-emerald-500" />
                  : <BluetoothOff className="w-3 h-3 text-gray-400" />}
                <span className={btConnected ? 'text-emerald-600 font-medium' : 'text-gray-500'}>
                  {btConnected ? (en ? 'BT printer connected' : 'Impresora BT conectada') : (en ? 'No Bluetooth printer' : 'Sin impresora Bluetooth')}
                </span>
              </div>
              <button
                onClick={btConnected ? handleBtDisconnect : handleBtConnect}
                className={cn(
                  'px-2 py-1 rounded-sm text-xs font-medium transition-colors',
                  btConnected
                    ? 'text-red-500 hover:bg-red-50'
                    : 'text-indigo-600 hover:bg-indigo-50',
                )}
              >
                {btConnected ? (en ? 'Disconnect' : 'Desconectar') : (en ? 'Connect' : 'Conectar')}
              </button>
            </div>
          )}

          {(printResult === 'serial' || printResult === 'bluetooth') && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
              <Check className="w-3.5 h-3.5" /> {en ? 'Sent to printer' : 'Enviado a impresora'}
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={handleBrowserPrint}
              className="flex-1 dash-btn-secondary justify-center"
            >
              <Printer className="w-4 h-4" /> {en ? 'Print (browser)' : 'Imprimir (navegador)'}
            </button>
            {(isWebSerialSupported() || isWebBluetoothSupported()) && (
              <button
                onClick={handleThermalPrint}
                disabled={printing}
                className="flex-1 dash-btn-primary justify-center"
              >
                {printing ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> {en ? 'Sending...' : 'Enviando...'}</>
                ) : btConnected ? (
                  <><Bluetooth className="w-4 h-4" /> {en ? 'Thermal printer' : 'Impresora térmica'}</>
                ) : (
                  <><Usb className="w-4 h-4" /> {en ? 'Thermal printer' : 'Impresora térmica'}</>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** Standalone function to quick-print without modal */
export async function quickPrintOrder(
  order: Order,
  restaurantName: string,
  restaurantPhone: string | undefined,
  restaurantAddress: string | undefined,
  currency: string,
  taxLabel?: string,
  taxIncluded?: boolean,
  locale?: string,
): Promise<void> {
  const data = buildReceiptData(order, restaurantName, restaurantPhone, restaurantAddress, currency, taxLabel, taxIncluded);
  const result = await printReceipt(data);
  if (!result.success) {
    const receiptHtml = buildBrowserReceiptHtml(data, locale?.startsWith('en') ?? false);
    const printWindow = window.open('', '_blank', 'width=320,height=600');
    if (printWindow) {
      printWindow.document.write(receiptHtml);
      printWindow.document.close();
    }
  }
}

function buildBrowserReceiptHtml(data: ReceiptData, isEn = false): string {
  // Everything typed by a customer or a restaurant goes into this HTML as text,
  // never as markup.
  const e = (v: unknown) => escapeHtml(String(v ?? ''));
  const fmt = (n: number) => {
    try { return new Intl.NumberFormat(isEn ? 'en-US' : 'es-MX', { style: 'currency', currency: data.currency }).format(n); }
    catch { return `$${n.toFixed(2)}`; }
  };

  const orderTypeLabels: Record<string, string> = {
    dine_in: isEn ? 'Dine-in' : 'En local',
    pickup: isEn ? 'Pickup' : 'Para recoger',
    delivery: 'Delivery',
  };

  const itemsHtml = data.items.map(item => `
    <div style="margin-bottom:4px">
      <b>${item.qty}x ${e(item.name)}</b>
      <div style="display:flex;justify-content:space-between">
        <span>&nbsp;&nbsp;${fmt(item.unitPrice)} ${isEn ? 'ea.' : 'c/u'}</span>
        <span>${fmt(item.lineTotal)}</span>
      </div>
      ${item.notes ? `<div style="font-size:10px;color:#666;padding-left:16px">&gt; ${e(item.notes)}</div>` : ''}
    </div>
  `).join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${isEn ? 'Order' : 'Orden'} #${e(data.orderNumber)}</title>
    <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Courier New',monospace;font-size:12px;width:80mm;padding:4mm}
    .c{text-align:center}.b{font-weight:bold}.bg{font-size:16px}.ln{border-top:1px dashed #000;margin:6px 0}
    .r{display:flex;justify-content:space-between}.mt{margin-top:4px}
    @media print{body{width:80mm;margin:0;padding:2mm}@page{size:80mm auto;margin:0}}</style></head>
    <body>
    <div class="c b bg">${e(data.restaurantName)}</div>
    ${data.restaurantAddress ? `<div class="c">${e(data.restaurantAddress)}</div>` : ''}
    ${data.restaurantPhone ? `<div class="c">Tel: ${e(data.restaurantPhone)}</div>` : ''}
    <div class="ln"></div>
    <div class="c b bg">${isEn ? 'ORDER' : 'ORDEN'} #${e(data.orderNumber)}</div>
    <div class="c mt">${e(data.date)}</div>
    <div class="ln"></div>
    ${data.customerName ? `<div class="r"><span>${isEn ? 'Customer' : 'Cliente'}:</span><span>${e(data.customerName)}</span></div>` : ''}
    ${data.customerPhone ? `<div class="r"><span>${isEn ? 'Phone' : 'Tel'}:</span><span>${e(data.customerPhone)}</span></div>` : ''}
    ${data.orderType ? `<div class="r"><span>${isEn ? 'Type' : 'Tipo'}:</span><span>${e(orderTypeLabels[data.orderType] || data.orderType)}</span></div>` : ''}
    ${data.tableName ? `<div class="r"><span>${isEn ? 'Table' : 'Mesa'}:</span><span>${e(data.tableName)}</span></div>` : ''}
    <div class="ln"></div>
    ${itemsHtml}
    <div class="ln"></div>
    ${data.tip && data.tip > 0 ? `<div class="r"><span>${data.orderType === 'delivery' ? (isEn ? 'Driver tip' : 'Propina repartidor') : data.orderType === 'pickup' ? (isEn ? 'Staff tip' : 'Propina equipo') : (isEn ? 'Tip' : 'Propina')}</span><span>${fmt(data.tip)}</span></div>` : ''}
    ${data.tax && data.tax > 0 ? `<div class="r"><span>${e(data.taxLabel ?? 'Tax')}${data.taxIncluded ? ' (inc.)' : ''}</span><span>${fmt(data.tax)}</span></div>` : ''}
    <div class="r b bg"><span>TOTAL</span><span>${fmt(data.total)}</span></div>
    ${data.notes ? `<div class="ln"></div><div>${isEn ? 'Notes' : 'Notas'}: ${e(data.notes)}</div>` : ''}
    <div class="ln"></div>
    <div class="c mt">${isEn ? 'Thank you for your order!' : '¡Gracias por tu compra!'}</div>
    <div class="c" style="font-size:9px;color:#999">Powered by MENIUS</div>
    <script>window.onload=function(){window.print();window.onafterprint=function(){window.close()}}</script>
    </body></html>`;
}
