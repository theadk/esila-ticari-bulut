import toast from 'react-hot-toast';
import { Settings } from '../types';
import { apiFetch } from './api';
import { printHtml } from './printUtils';

export interface EscPosClientPayload {
  kind: 'earsiv' | 'bilgi_fisi' | 'test';
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  taxOffice?: string;
  taxNumber?: string;
  title?: string;
  subtitle?: string;
  documentID?: string;
  documentUUID?: string;
  orderId?: string;
  date?: string;
  customerName?: string;
  customerTaxNumber?: string;
  customerTaxOffice?: string;
  customerAddress?: string;
  paymentMethod?: string;
  items?: {
    name: string;
    quantity: number;
    unit?: string;
    price: number;
    total: number;
    taxRate?: number;
    discount?: number;
  }[];
  subTotal?: number;
  taxTotal?: number;
  total?: number;
  amountInWords?: string;
  qrPayload?: string;
  showQr?: boolean;
  showEttn?: boolean;
  showKdvBreakdown?: boolean;
  showWordsTotal?: boolean;
  showWaybillNote?: boolean;
  legalNote?: string;
  headerText?: string;
  footerText?: string;
}

const CP857_MAP: Record<string, number> = {
  'Ç': 0x80,
  'ü': 0x81,
  'é': 0x82,
  'ç': 0x87,
  'ı': 0x8d,
  'İ': 0x98,
  'ö': 0x94,
  'Ö': 0x99,
  'Ü': 0x9a,
  'ğ': 0xa7,
  'Ğ': 0xa6,
  'ş': 0x9f,
  'Ş': 0x9e,
};

const CP1254_MAP: Record<string, number> = {
  'Ğ': 0xd0,
  'ğ': 0xf0,
  'İ': 0xdd,
  'ı': 0xfd,
  'Ş': 0xde,
  'ş': 0xfe,
  'Ç': 0xc7,
  'ç': 0xe7,
  'Ö': 0xd6,
  'ö': 0xf6,
  'Ü': 0xdc,
  'ü': 0xfc,
};

function encodeClientText(text: string, codepage: 'CP857' | 'CP1254' | 'UTF8'): Uint8Array {
  const normalized = String(text ?? '').replace(/₺/g, 'TL');
  if (codepage === 'UTF8') {
    return new TextEncoder().encode(normalized);
  }
  const map = codepage === 'CP1254' ? CP1254_MAP : CP857_MAP;
  const out: number[] = [];
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      out.push(code);
    } else if (ch === '\n') {
      out.push(0x0a);
    } else if (map[ch] !== undefined) {
      out.push(map[ch]);
    } else {
      const ascii = ch
        .replace('Ğ', 'G')
        .replace('ğ', 'g')
        .replace('Ü', 'U')
        .replace('ü', 'u')
        .replace('Ş', 'S')
        .replace('ş', 's')
        .replace('İ', 'I')
        .replace('ı', 'i')
        .replace('Ö', 'O')
        .replace('ö', 'o')
        .replace('Ç', 'C')
        .replace('ç', 'c');
      out.push(ascii.charCodeAt(0) < 128 ? ascii.charCodeAt(0) : 0x20);
    }
  }
  return new Uint8Array(out);
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const res = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    res.set(c, offset);
    offset += c.length;
  }
  return res;
}

function formatMoney(val: number): string {
  return (Number(val) || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function padRow(left: string, right: string, width: number): string {
  const l = String(left || '');
  const r = String(right || '');
  const space = width - l.length - r.length;
  if (space >= 1) return l + ' '.repeat(space) + r;
  const maxLeft = Math.max(4, width - r.length - 1);
  return l.slice(0, maxLeft) + ' ' + r;
}

function buildClientEscPosQr(data: string): Uint8Array {
  const payload = new TextEncoder().encode(data);
  const storeLen = payload.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;
  return concatUint8([
    new Uint8Array([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]),
    new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05]),
    new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]),
    new Uint8Array([0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
    payload,
    new Uint8Array([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]),
  ]);
}

function buildClientEscPosBytes(payload: EscPosClientPayload, settings: Settings): Uint8Array {
  const width = settings.printer_char_width === 32 ? 32 : 48;
  const codepage = settings.printer_codepage || 'CP857';
  const copies = Math.max(1, Math.min(3, Number(settings.printer_copies) || 1));
  const sep = '-'.repeat(width);
  const dblSep = '='.repeat(width);

  const singleCopy = (): Uint8Array => {
    const chunks: Uint8Array[] = [];
    const raw = (bytes: number[]) => chunks.push(new Uint8Array(bytes));
    const line = (text: string) => chunks.push(encodeClientText(text + '\n', codepage));

    raw([0x1b, 0x40]); // ESC @ init
    if (codepage === 'CP857') raw([0x1b, 0x74, 0x12]);
    else if (codepage === 'CP1254') raw([0x1b, 0x74, 0x2d]);

    const center = () => raw([0x1b, 0x61, 0x01]);
    const left = () => raw([0x1b, 0x61, 0x00]);
    const boldOn = () => raw([0x1b, 0x45, 0x01]);
    const boldOff = () => raw([0x1b, 0x45, 0x00]);
    const dblOn = () => raw([0x1d, 0x21, 0x11]);
    const dblOff = () => raw([0x1d, 0x21, 0x00]);

    center();
    if (payload.kind === 'test') {
      boldOn();
      dblOn();
      line('ESILA TICARI');
      dblOff();
      line('USB 80MM YAZICI TESTI');
      boldOff();
      line(dblSep);
      left();
      line(padRow('Tarih:', new Date().toLocaleString('tr-TR'), width));
      line(padRow('Port:', 'USB ESC/POS (WebUSB)', width));
      line(padRow('Genislik:', `${width} Karakter`, width));
      line(padRow('Kodlama:', codepage, width));
      line(sep);
      line('Turkce: ÇĞİÖŞÜ çğıöşü');
      line(sep);
      center();
      line('80mm E-Arsiv & Bilgi Fisi hazir.');
    } else {
      const isEArsiv = payload.kind === 'earsiv';
      if (isEArsiv) {
        boldOn();
        line(dblSep);
        dblOn();
        line(payload.title || 'E-ARSIV FATURA');
        dblOff();
        if (payload.subtitle) line(payload.subtitle);
        line(dblSep);
        boldOff();
      } else if (payload.headerText) {
        boldOn();
        line(payload.headerText);
        boldOff();
      }

      boldOn();
      line((payload.storeName || 'ESILA TICARI').toUpperCase());
      boldOff();
      if (payload.storeAddress) line(payload.storeAddress);
      if (payload.storePhone) line(`Tel: ${payload.storePhone}`);
      if (payload.taxOffice || payload.taxNumber) {
        line(
          [
            payload.taxOffice ? `V.D: ${payload.taxOffice}` : '',
            payload.taxNumber ? `VKN: ${payload.taxNumber}` : '',
          ]
            .filter(Boolean)
            .join(' - ')
        );
      }
      line(sep);

      left();
      const dateStr = payload.date
        ? new Date(payload.date).toLocaleString('tr-TR')
        : new Date().toLocaleString('tr-TR');
      if (payload.documentID) {
        line(padRow(isEArsiv ? 'Fatura No:' : 'Fis No:', payload.documentID, width));
      }
      line(padRow('Tarih:', dateStr, width));
      if (isEArsiv) {
        line(padRow('Senaryo/Tip:', 'EARSIVFATURA / SATIS', width));
      }
      if (payload.paymentMethod) line(padRow('Odeme:', payload.paymentMethod, width));
      if (isEArsiv && payload.showEttn !== false && payload.documentUUID) {
        line(`ETTN: ${payload.documentUUID}`);
      }
      if (payload.customerName) {
        line(padRow(isEArsiv ? 'Alici:' : 'Musteri:', payload.customerName, width));
      }
      if (isEArsiv) {
        line(padRow('TCKN/VKN:', payload.customerTaxNumber || '11111111111', width));
      }

      line(sep);
      boldOn();
      line(padRow('Urun / Hizmet', 'Tutar', width));
      boldOff();
      line(sep);

      for (const item of payload.items || []) {
        boldOn();
        line(padRow(item.name, `${formatMoney(item.total)} TL`, width));
        boldOff();
        line(
          padRow(
            `${item.quantity} ${item.unit || 'Ad'} x ${formatMoney(item.price)} TL`,
            isEArsiv ? `KDV %${item.taxRate ?? 20}` : '',
            width
          )
        );
      }

      line(sep);
      if (typeof payload.subTotal === 'number') {
        line(padRow('Ara Toplam:', `${formatMoney(payload.subTotal)} TL`, width));
      }
      if (typeof payload.taxTotal === 'number') {
        line(padRow('KDV Toplami:', `${formatMoney(payload.taxTotal)} TL`, width));
      }
      line(dblSep);
      boldOn();
      line(padRow(isEArsiv ? 'ODENECEK TUTAR:' : 'TOPLAM:', `${formatMoney(payload.total || 0)} TL`, width));
      boldOff();
      line(dblSep);

      if (isEArsiv && payload.showWordsTotal !== false && payload.amountInWords) {
        line(`Yalniz: ${payload.amountInWords}`);
      }
      if (isEArsiv && payload.showQr !== false && payload.qrPayload) {
        line('');
        center();
        chunks.push(buildClientEscPosQr(payload.qrPayload));
        line('GIB E-Arsiv Dogrulama Karekodu');
      }
      center();
      if (isEArsiv && payload.showWaybillNote !== false) {
        line(sep);
        boldOn();
        line('Irsaliye yerine gecer.');
        boldOff();
      }
      if (isEArsiv && payload.legalNote) {
        line(payload.legalNote);
      }
      if (payload.footerText) {
        line(sep);
        line(payload.footerText);
      }
    }

    line('\n\n');
    if (settings.printer_open_drawer) raw([0x1b, 0x70, 0x00, 0x19, 0xfa]);
    if (settings.printer_auto_cut !== false) raw([0x1d, 0x56, 0x42, 0x03]);
    return concatUint8(chunks);
  };

  const allCopies: Uint8Array[] = [];
  for (let i = 0; i < copies; i++) allCopies.push(singleCopy());
  return concatUint8(allCopies);
}

/**
 * Checks whether browser supports WebUSB API.
 */
export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && 'usb' in navigator;
}

/**
 * Prompts the user to pick and pair a USB ESC/POS thermal printer via WebUSB.
 */
export async function pairUsbThermalPrinter(): Promise<{
  success: boolean;
  deviceName?: string;
  vendorId?: string;
  productId?: string;
  error?: string;
}> {
  if (!isWebUsbSupported()) {
    return {
      success: false,
      error: 'Tarayıcınız WebUSB desteklemiyor. USB doğrudan yazdırma için Chrome veya Edge kullanın ya da Ağ/Tarayıcı Yazıcısı modunu seçin.',
    };
  }
  try {
    const usb = (navigator as any).usb;
    // Empty filter list allows selecting any connected USB thermal printer (Epson, Star, Xprinter, Bixolon, Rongta, etc.)
    const device = await usb.requestDevice({ filters: [] });
    if (!device) {
      return { success: false, error: 'USB yazıcı seçilmedi.' };
    }
    const vendorHex = '0x' + Number(device.vendorId).toString(16).padStart(4, '0');
    const productHex = '0x' + Number(device.productId).toString(16).padStart(4, '0');
    const name =
      [device.manufacturerName, device.productName].filter(Boolean).join(' ').trim() ||
      `USB Termal Yazıcı (${vendorHex}:${productHex})`;

    return {
      success: true,
      deviceName: name,
      vendorId: vendorHex,
      productId: productHex,
    };
  } catch (err: any) {
    if (err?.name === 'NotFoundError') {
      return { success: false, error: 'USB cihaz seçimi iptal edildi.' };
    }
    return { success: false, error: err?.message || 'USB yazıcı eşleştirilemedi.' };
  }
}

/**
 * Sends raw ESC/POS bytes to a paired WebUSB thermal printer.
 */
export async function printViaWebUsb(
  payload: EscPosClientPayload,
  settings: Settings
): Promise<{ success: boolean; error?: string }> {
  if (!isWebUsbSupported()) {
    return { success: false, error: 'Tarayıcı WebUSB desteklemiyor.' };
  }
  try {
    const usb = (navigator as any).usb;
    const devices: any[] = await usb.getDevices();
    const targetVid = settings.printer_usb_vendor_id
      ? parseInt(settings.printer_usb_vendor_id, 16)
      : null;
    const targetPid = settings.printer_usb_product_id
      ? parseInt(settings.printer_usb_product_id, 16)
      : null;

    let device = devices.find(
      (d) =>
        (targetVid === null || d.vendorId === targetVid) &&
        (targetPid === null || d.productId === targetPid)
    );
    if (!device && devices.length > 0) {
      device = devices[0];
    }
    if (!device) {
      return {
        success: false,
        error: 'Eşleştirilmiş USB yazıcı bulunamadı. Ayarlar > Yazıcı & Çıktı bölümünden USB yazıcınızı seçin.',
      };
    }

    if (!device.opened) {
      await device.open();
    }
    if (device.configuration === null) {
      await device.selectConfiguration(1);
    }

    // Locate first interface with a bulk OUT endpoint
    let interfaceNumber = 0;
    let endpointNumber = 1;
    let foundEndpoint = false;
    for (const iface of device.configuration.interfaces || []) {
      for (const alt of iface.alternates || []) {
        const outEp = (alt.endpoints || []).find(
          (ep: any) => ep.direction === 'out' && ep.type === 'bulk'
        );
        if (outEp) {
          interfaceNumber = iface.interfaceNumber;
          endpointNumber = outEp.endpointNumber;
          foundEndpoint = true;
          break;
        }
      }
      if (foundEndpoint) break;
    }

    await device.claimInterface(interfaceNumber);
    const escPosBytes = buildClientEscPosBytes(payload, settings);
    await device.transferOut(endpointNumber, escPosBytes);
    try {
      await device.releaseInterface(interfaceNumber);
    } catch {}
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'USB yazıcıya veri gönderilemedi.',
    };
  }
}

/**
 * Tests reachability of a Network ESC/POS printer via backend TCP socket and optionally prints a test slip.
 */
export async function testNetworkThermalPrinter(params: {
  ip: string;
  port: number;
  printTestPage?: boolean;
  charWidth?: number;
  codepage?: 'CP857' | 'CP1254' | 'UTF8';
  autoCut?: boolean;
  openDrawer?: boolean;
}): Promise<{ success: boolean; latencyMs?: number; message?: string; error?: string }> {
  try {
    const res = await apiFetch('/api/printer/network/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'Ağ yazıcı testi başarısız.' };
    }
    return {
      success: true,
      latencyMs: data.latencyMs,
      message: data.message,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Sunucuya ulaşılamadı.' };
  }
}

/**
 * Sends a structured receipt / 80mm E-Arşiv payload directly to a Network TCP thermal printer.
 */
export async function printViaNetworkPrinter(
  payload: EscPosClientPayload,
  settings: Settings
): Promise<{ success: boolean; error?: string }> {
  const ip = String(settings.printer_network_ip || '').trim();
  const port = Number(settings.printer_network_port) || 9100;
  if (!ip) {
    return {
      success: false,
      error: 'Ağ yazıcı IP adresi tanımlı değil. Ayarlar > Yazıcı & Çıktı bölümünden IP adresini girin.',
    };
  }
  try {
    const res = await apiFetch('/api/printer/network/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ip,
        port,
        payload: {
          ...payload,
          charWidth: settings.printer_char_width || 48,
          codepage: settings.printer_codepage || 'CP857',
          autoCut: settings.printer_auto_cut !== false,
          openDrawer: Boolean(settings.printer_open_drawer),
          copies: Number(settings.printer_copies) || 1,
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return { success: false, error: data.error || 'Ağ yazıcısına gönderilemedi.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Ağ yazıcı servisine ulaşılamadı.' };
  }
}

/**
 * Unified 80mm thermal print dispatcher respecting Settings printer port:
 * - 'network': Raw TCP ESC/POS (port 9100) with automatic browser fallback on error
 * - 'usb': WebUSB direct ESC/POS with automatic browser fallback on error
 * - 'browser': Standard 80mm iframe HTML print (respecting copies count)
 */
export async function dispatchThermalPrint(
  htmlDocument: string,
  escPosPayload: EscPosClientPayload,
  settings: Settings
): Promise<void> {
  const mode = settings.printer_connection_type || 'browser';

  if (mode === 'network') {
    const res = await printViaNetworkPrinter(escPosPayload, settings);
    if (res.success) {
      return;
    }
    toast.error(`${res.error || 'Ağ yazıcıya ulaşılamadı'} · Tarayıcı yazdırmasına geçiliyor.`, {
      duration: 5000,
    });
    await printHtml(htmlDocument);
    return;
  }

  if (mode === 'usb') {
    const res = await printViaWebUsb(escPosPayload, settings);
    if (res.success) {
      return;
    }
    toast.error(`${res.error || 'USB yazıcıya ulaşılamadı'} · Tarayıcı yazdırmasına geçiliyor.`, {
      duration: 5000,
    });
    await printHtml(htmlDocument);
    return;
  }

  // Standard browser/OS driver 80mm thermal print
  const copies = Math.max(1, Math.min(3, Number(settings.printer_copies) || 1));
  for (let i = 0; i < copies; i++) {
    await printHtml(htmlDocument);
  }
}
