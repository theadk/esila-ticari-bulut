import net from "net";

export interface EscPosReceiptItem {
  name: string;
  quantity: number;
  unit?: string;
  price: number;
  total: number;
  taxRate?: number;
  discount?: number;
}

export interface EscPosPrintPayload {
  kind: "earsiv" | "bilgi_fisi" | "test";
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
  items?: EscPosReceiptItem[];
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
  charWidth?: number;
  codepage?: "CP857" | "CP1254" | "UTF8";
  autoCut?: boolean;
  openDrawer?: boolean;
  copies?: number;
}

// Turkish CP857 byte mapping for ESC/POS thermal printers (Codepage 13 / 0x0D or 18)
const CP857_MAP: Record<string, number> = {
  "Ç": 0x80,
  "ü": 0x81,
  "é": 0x82,
  "â": 0x83,
  "ä": 0x84,
  "à": 0x85,
  "ç": 0x87,
  "ê": 0x88,
  "ë": 0x89,
  "è": 0x8a,
  "ï": 0x8b,
  "î": 0x8c,
  "ı": 0x8d,
  "Ä": 0x8e,
  "İ": 0x98,
  "ö": 0x94,
  "Ö": 0x99,
  "Ü": 0x9a,
  "ğ": 0xa7,
  "Ğ": 0xa6,
  "ş": 0x9f,
  "Ş": 0x9e,
  "₺": 0x54, // Fallback 'T' handled via TL replacement before encoding
};

// Turkish Windows-1254 byte mapping (Codepage 35 / 45 on many printers)
const CP1254_MAP: Record<string, number> = {
  "Ğ": 0xd0,
  "ğ": 0xf0,
  "İ": 0xdd,
  "ı": 0xfd,
  "Ş": 0xde,
  "ş": 0xfe,
  "Ç": 0xc7,
  "ç": 0xe7,
  "Ö": 0xd6,
  "ö": 0xf6,
  "Ü": 0xdc,
  "ü": 0xfc,
};

function encodeTextBytes(text: string, codepage: "CP857" | "CP1254" | "UTF8"): Buffer {
  const normalized = String(text ?? "").replace(/₺/g, "TL");
  if (codepage === "UTF8") {
    return Buffer.from(normalized, "utf8");
  }
  const map = codepage === "CP1254" ? CP1254_MAP : CP857_MAP;
  const bytes: number[] = [];
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code);
    } else if (ch === "\n") {
      bytes.push(0x0a);
    } else if (map[ch] !== undefined) {
      bytes.push(map[ch]);
    } else {
      // Safe ASCII transliteration fallback
      const fallback = ch
        .replace("Ğ", "G")
        .replace("ğ", "g")
        .replace("Ü", "U")
        .replace("ü", "u")
        .replace("Ş", "S")
        .replace("ş", "s")
        .replace("İ", "I")
        .replace("ı", "i")
        .replace("Ö", "O")
        .replace("ö", "o")
        .replace("Ç", "C")
        .replace("ç", "c");
      bytes.push(fallback.charCodeAt(0) < 128 ? fallback.charCodeAt(0) : 0x20);
    }
  }
  return Buffer.from(bytes);
}

function formatMoney(val: number): string {
  return (Number(val) || 0).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function padRow(left: string, right: string, width: number): string {
  const l = String(left || "");
  const r = String(right || "");
  const space = width - l.length - r.length;
  if (space >= 1) {
    return l + " ".repeat(space) + r;
  }
  const maxLeft = Math.max(4, width - r.length - 1);
  return l.slice(0, maxLeft) + " " + r;
}

function wrapText(text: string, width: number): string[] {
  const clean = String(text || "").trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= width) {
      current += " " + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Builds native ESC/POS QR Code bytes (GS ( k Model 2).
 */
function buildEscPosQrBytes(data: string): Buffer {
  const payload = Buffer.from(data, "utf8");
  const storeLen = payload.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  return Buffer.concat([
    // Select QR model 2
    Buffer.from([0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]),
    // Set module size (5)
    Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x05]),
    // Error correction level M (49)
    Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]),
    // Store data
    Buffer.from([0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
    payload,
    // Print QR symbol
    Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]),
  ]);
}

export function buildEscPosBuffer(payload: EscPosPrintPayload): Buffer {
  const width = payload.charWidth === 32 ? 32 : 48;
  const codepage: "CP857" | "CP1254" | "UTF8" = payload.codepage || "CP857";
  const copies = Math.max(1, Math.min(3, Number(payload.copies) || 1));
  const sep = "-".repeat(width);
  const dblSep = "=".repeat(width);

  const buildSingleCopy = (): Buffer => {
    const chunks: Buffer[] = [];
    const pushRaw = (arr: number[]) => chunks.push(Buffer.from(arr));
    const pushLine = (text: string) => {
      chunks.push(encodeTextBytes(text + "\n", codepage));
    };

    // Initialize printer (ESC @)
    pushRaw([0x1b, 0x40]);
    // Select character code table: ESC t n (CP857=18 on Epson/Xprinter, CP1254=45)
    if (codepage === "CP857") {
      pushRaw([0x1b, 0x74, 0x12]);
    } else if (codepage === "CP1254") {
      pushRaw([0x1b, 0x74, 0x2d]);
    }

    const alignCenter = () => pushRaw([0x1b, 0x61, 0x01]);
    const alignLeft = () => pushRaw([0x1b, 0x61, 0x00]);
    const boldOn = () => pushRaw([0x1b, 0x45, 0x01]);
    const boldOff = () => pushRaw([0x1b, 0x45, 0x00]);
    const doubleOn = () => pushRaw([0x1d, 0x21, 0x11]);
    const doubleOff = () => pushRaw([0x1d, 0x21, 0x00]);

    alignCenter();

    if (payload.kind === "test") {
      boldOn();
      doubleOn();
      pushLine("ESILA TICARI");
      doubleOff();
      pushLine("80MM TERMAL YAZICI TESTI");
      boldOff();
      pushLine(dblSep);
      alignLeft();
      pushLine(padRow("Tarih:", new Date().toLocaleString("tr-TR"), width));
      pushLine(padRow("Satir Genisligi:", `${width} Karakter`, width));
      pushLine(padRow("Kodlama:", codepage, width));
      pushLine(sep);
      pushLine("Turkce Karakter Testi:");
      pushLine("ÇĞİÖŞÜ çğıöşü 1234567890");
      pushLine(sep);
      alignCenter();
      pushLine("E-Arsiv & Bilgi Fisi yazdirma hazir.");
      pushLine("");
    } else {
      const isEArsiv = payload.kind === "earsiv";

      if (isEArsiv) {
        boldOn();
        pushLine(dblSep);
        doubleOn();
        pushLine(payload.title || "E-ARSIV FATURA");
        doubleOff();
        if (payload.subtitle) pushLine(payload.subtitle);
        pushLine(dblSep);
        boldOff();
      } else if (payload.headerText) {
        boldOn();
        pushLine(payload.headerText);
        boldOff();
      }

      boldOn();
      pushLine((payload.storeName || "ESILA TICARI").toUpperCase());
      boldOff();
      if (payload.storeAddress) {
        for (const l of wrapText(payload.storeAddress, width)) pushLine(l);
      }
      if (payload.storePhone) pushLine(`Tel: ${payload.storePhone}`);
      if (payload.taxOffice || payload.taxNumber) {
        pushLine(
          [
            payload.taxOffice ? `V.D: ${payload.taxOffice}` : "",
            payload.taxNumber ? `VKN: ${payload.taxNumber}` : "",
          ]
            .filter(Boolean)
            .join(" - ")
        );
      }
      pushLine(sep);

      alignLeft();
      const dateText = payload.date
        ? new Date(payload.date).toLocaleString("tr-TR")
        : new Date().toLocaleString("tr-TR");

      if (isEArsiv) {
        if (payload.documentID) pushLine(padRow("Fatura No:", payload.documentID, width));
        pushLine(padRow("Tarih:", dateText, width));
        pushLine(padRow("Senaryo/Tip:", "EARSIVFATURA / SATIS", width));
        if (payload.paymentMethod) pushLine(padRow("Odeme:", payload.paymentMethod, width));
        if (payload.showEttn !== false && payload.documentUUID) {
          pushLine(`ETTN: ${payload.documentUUID}`);
        }
        pushLine(sep);
        boldOn();
        pushLine("ALICI BILGILERI");
        boldOff();
        pushLine(padRow("Sayin:", payload.customerName || "Perakende Musteri", width));
        pushLine(padRow("TCKN/VKN:", payload.customerTaxNumber || "11111111111", width));
        if (payload.customerTaxOffice) pushLine(padRow("V. Dairesi:", payload.customerTaxOffice, width));
      } else {
        pushLine(padRow("Tarih:", dateText, width));
        if (payload.documentID) pushLine(padRow("Fis No:", payload.documentID, width));
        if (payload.customerName) pushLine(padRow("Musteri:", payload.customerName, width));
        if (payload.paymentMethod) pushLine(padRow("Odeme:", payload.paymentMethod, width));
      }

      pushLine(sep);
      boldOn();
      pushLine(padRow("Urun / Hizmet", "Tutar", width));
      boldOff();
      pushLine(sep);

      const items = payload.items || [];
      for (const item of items) {
        boldOn();
        pushLine(padRow(item.name, `${formatMoney(item.total)} TL`, width));
        boldOff();
        const detailLeft = `${item.quantity} ${item.unit || "Ad"} x ${formatMoney(item.price)} TL${
          item.discount && item.discount > 0 ? ` (-%${item.discount})` : ""
        }`;
        const detailRight = isEArsiv ? `KDV %${item.taxRate ?? 20}` : "";
        pushLine(padRow(detailLeft, detailRight, width));
      }

      pushLine(sep);
      if (typeof payload.subTotal === "number") {
        pushLine(padRow("Ara Toplam (Matrah):", `${formatMoney(payload.subTotal)} TL`, width));
      }
      if (typeof payload.taxTotal === "number") {
        pushLine(padRow("KDV Toplami:", `${formatMoney(payload.taxTotal)} TL`, width));
      }

      pushLine(dblSep);
      boldOn();
      pushLine(
        padRow(isEArsiv ? "ODENECEK TUTAR:" : "TOPLAM:", `${formatMoney(payload.total || 0)} TL`, width)
      );
      boldOff();
      pushLine(dblSep);

      if (isEArsiv && payload.showWordsTotal !== false && payload.amountInWords) {
        for (const l of wrapText(`Yalniz: ${payload.amountInWords}`, width)) {
          pushLine(l);
        }
      }

      if (isEArsiv && payload.showQr !== false && payload.qrPayload) {
        pushLine("");
        alignCenter();
        chunks.push(buildEscPosQrBytes(payload.qrPayload));
        pushLine("GIB E-Arsiv Dogrulama Karekodu");
      }

      alignCenter();
      if (isEArsiv) {
        pushLine(sep);
        if (payload.showWaybillNote !== false) {
          boldOn();
          pushLine("Irsaliye yerine gecer.");
          boldOff();
        }
        if (payload.legalNote) {
          for (const l of wrapText(payload.legalNote, width)) pushLine(l);
        }
      }
      if (payload.footerText) {
        pushLine(sep);
        for (const l of wrapText(payload.footerText, width)) pushLine(l);
      }
    }

    // Feed lines before cut
    pushLine("\n\n");

    if (payload.openDrawer) {
      // ESC p 0 25 250 — standard cash drawer pulse
      pushRaw([0x1b, 0x70, 0x00, 0x19, 0xfa]);
    }
    if (payload.autoCut !== false) {
      // GS V 66 3 — partial paper cut with feed
      pushRaw([0x1d, 0x56, 0x42, 0x03]);
    }

    return Buffer.concat(chunks);
  };

  const buffers: Buffer[] = [];
  for (let i = 0; i < copies; i++) {
    buffers.push(buildSingleCopy());
  }
  return Buffer.concat(buffers);
}

/**
 * Validates that host is a clean IPv4 address or local LAN printer hostname and port is 1-65535.
 */
export function validatePrinterEndpoint(ipRaw: unknown, portRaw: unknown): {
  valid: boolean;
  host: string;
  port: number;
  error?: string;
} {
  const host = String(ipRaw || "").trim();
  const port = Number(portRaw) || 9100;

  if (!host) {
    return { valid: false, host: "", port, error: "Yazıcı IP adresi boş olamaz." };
  }

  const ipv4Regex = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  const localHostRegex = /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,120}$/;

  if (!ipv4Regex.test(host) && !localHostRegex.test(host)) {
    return { valid: false, host, port, error: "Geçerli bir IPv4 adresi veya yerel yazıcı adı girin (Örn: 192.168.1.100)." };
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { valid: false, host, port, error: "Port numarası 1 ile 65535 arasında olmalıdır (Standart: 9100)." };
  }

  return { valid: true, host, port };
}

/**
 * Opens a short TCP connection to test reachability of a Network ESC/POS printer (default port 9100).
 */
export function testNetworkPrinterConnection(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{ success: boolean; latencyMs?: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (result: { success: boolean; latencyMs?: number; error?: string }) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      finish({ success: true, latencyMs: Date.now() - start });
    });
    socket.once("timeout", () => {
      finish({
        success: false,
        error: `${host}:${port} adresine zaman aşımı (${timeoutMs}ms). Yazıcının açık ve aynı ağda olduğunu kontrol edin.`,
      });
    });
    socket.once("error", (err: any) => {
      finish({
        success: false,
        error: `Ağ yazıcısına bağlanılamadı (${host}:${port}): ${err?.code || err?.message || "Bağlantı hatası"}`,
      });
    });

    socket.connect(port, host);
  });
}

/**
 * Streams a raw ESC/POS buffer directly over TCP to a network thermal printer (port 9100).
 */
export function sendEscPosToNetworkPrinter(
  host: string,
  port: number,
  buffer: Buffer,
  timeoutMs = 5000
): Promise<{ success: boolean; bytesWritten?: number; latencyMs?: number; error?: string }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (result: {
      success: boolean;
      bytesWritten?: number;
      latencyMs?: number;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      socket.write(buffer, (writeErr) => {
        if (writeErr) {
          finish({ success: false, error: `Yazıcıya veri gönderilemedi: ${writeErr.message}` });
          return;
        }
        socket.end(() => {
          finish({
            success: true,
            bytesWritten: buffer.length,
            latencyMs: Date.now() - start,
          });
        });
      });
    });
    socket.once("timeout", () => {
      finish({
        success: false,
        error: `Yazıcı yanıt vermedi (${host}:${port} zaman aşımı).`,
      });
    });
    socket.once("error", (err: any) => {
      finish({
        success: false,
        error: `Ağ yazıcısı hatası (${host}:${port}): ${err?.code || err?.message || "Bağlantı kurulamadı"}`,
      });
    });

    socket.connect(port, host);
  });
}
