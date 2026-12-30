import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  XCircle,
  Package,
  Warehouse as WarehouseIcon,
  Truck,
  AlertTriangle,
  Loader2,
  PlusCircle,
  Send,
  ClipboardCheck,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../lib/store';
import { api } from '../lib/api';
import { getActiveProducts } from '../lib/statusUtils';
import {
  EDespatch,
  EDespatchItem,
  EDespatchWarehouseReceiptLine,
  Product,
  Warehouse,
} from '../types';

export interface IncomingDespatchReceiptModalProps {
  isOpen: boolean;
  despatch: EDespatch | null;
  onClose: () => void;
  onCompleted?: () => void;
  defaultWarehouse?: string;
}

interface EditableReceiptLine {
  lineId: number;
  productName: string;
  code: string;
  unit: string;
  unitPrice: number;
  deliveredQuantity: number;
  receivedQuantity: number;
  rejectedQuantity: number;
  shortQuantity: number;
  oversupplyQuantity: number;
  lotNumber: string;
  expiryDate: string;
  rejectReason: string;
  /** Existing Product ID, '__NEW__' to create a new stock card, or '__SKIP__' to skip stock entry */
  matchedProductId: string;
}

const UBL_UNIT_MAP: Record<string, string> = {
  C62: 'Adet',
  NIU: 'Adet',
  KGM: 'Kg',
  GRM: 'Gr',
  TNE: 'Ton',
  MTR: 'Metre',
  LTR: 'Litre',
  CT: 'Koli',
  BX: 'Kutu',
  PK: 'Paket',
  PA: 'Paket',
  PF: 'Palet',
  SET: 'Takım',
  MTK: 'm2',
  MTQ: 'm3',
};

export function parseDespatchLinesFromXml(xmlText?: string): EDespatchItem[] {
  if (!xmlText || !xmlText.includes('DespatchLine')) return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const nodes = Array.from(doc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'DespatchLine'
    );
    return nodes.map((line, idx) => {
      const findDirectOrDescendant = (parent: Element | null, local: string): Element | undefined => {
        if (!parent) return undefined;
        return Array.from(parent.getElementsByTagName('*')).find((e) => e.localName === local);
      };
      const qtyEl = findDirectOrDescendant(line, 'DeliveredQuantity');
      const qty = Number(qtyEl?.textContent || 1) || 1;
      const unitCode = qtyEl?.getAttribute('unitCode') || 'C62';
      const itemNode = findDirectOrDescendant(line, 'Item') || line;
      const nameEl = findDirectOrDescendant(itemNode, 'Name');
      const sellerIdNode = findDirectOrDescendant(itemNode, 'SellersItemIdentification');
      const buyerIdNode = findDirectOrDescendant(itemNode, 'BuyersItemIdentification');
      const codeEl =
        findDirectOrDescendant(sellerIdNode || null, 'ID') ||
        findDirectOrDescendant(buyerIdNode || null, 'ID');
      const priceEl = findDirectOrDescendant(line, 'PriceAmount');
      return {
        productName: (nameEl?.textContent || '').trim() || `Kalem ${idx + 1}`,
        code: (codeEl?.textContent || '').trim(),
        quantity: qty,
        unit: UBL_UNIT_MAP[unitCode] || 'Adet',
        unitCode,
        unitPrice: Number(priceEl?.textContent || 0) || 0,
      };
    });
  } catch {
    return [];
  }
}

function getTenantHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-tenant-id': localStorage.getItem('esila_tenant_id') || '1111111111',
    'x-user-id': localStorage.getItem('esila_user_id') || '',
  };
}

function normalizeMatchKey(val?: string): string {
  return String(val || '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/\s+/g, ' ');
}

function formatDateTimeTR(val?: string): string {
  if (!val) return '-';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val).slice(0, 16);
  return d.toLocaleString('tr-TR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const IncomingDespatchReceiptModal: React.FC<IncomingDespatchReceiptModalProps> = ({
  isOpen,
  despatch,
  onClose,
  onCompleted,
  defaultWarehouse,
}) => {
  const store = useAppStore();
  const settings = store.settings || ({} as any);
  const currentUser =
    store.users.find((u) => String(u.id) === String(localStorage.getItem('esila_user_id'))) ||
    store.users[0];

  const activeProducts = useMemo(() => getActiveProducts(store.products || []), [store.products]);

  const [warehouses, setWarehouses] = useState<Warehouse[]>(store.warehouses || []);
  const [targetWarehouse, setTargetWarehouse] = useState<string>('');
  const [lines, setLines] = useState<EditableReceiptLine[]>([]);
  const [receiptNote, setReceiptNote] = useState<string>('');
  const [sendGibResponse, setSendGibResponse] = useState<boolean>(true);
  const [isHydratingXml, setIsHydratingXml] = useState<boolean>(false);
  const [hydratedXml, setHydratedXml] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [rejectReasonInput, setRejectReasonInput] = useState<string>('');

  const hasKolayCredentials = Boolean(settings?.efatura_username && settings?.efatura_password);

  const isAlreadyProcessed = Boolean(
    despatch?.warehouseReceiptStatus &&
      ['Onaylandı', 'Kısmi Onaylandı', 'Reddedildi'].includes(despatch.warehouseReceiptStatus)
  );

  // Load warehouses when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const whs = await api.getWarehouses();
        if (!cancelled && Array.isArray(whs) && whs.length > 0) {
          setWarehouses(whs);
        }
      } catch {
        if (!cancelled && store.warehouses?.length) {
          setWarehouses(store.warehouses);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, store.warehouses]);

  const availableWarehouseNames = useMemo(() => {
    let list = warehouses.length > 0 ? warehouses : store.warehouses || [];
    if (currentUser?.assignedWarehouse) {
      const assigned = list.filter((w) => String(w.id) === String(currentUser.assignedWarehouse));
      if (assigned.length > 0) list = assigned;
    }
    const names = list.map((w) => w.name).filter(Boolean);
    if (names.length === 0) return ['Merkez Depo'];
    return Array.from(new Set(names));
  }, [warehouses, store.warehouses, currentUser?.assignedWarehouse]);

  const autoMatchProduct = (item: EDespatchItem): string => {
    const codeKey = normalizeMatchKey(item.code);
    const nameKey = normalizeMatchKey(item.productName);
    if (item.productId) {
      const byId = activeProducts.find((p) => String(p.id) === String(item.productId));
      if (byId) return String(byId.id);
    }
    if (codeKey) {
      const byCode = activeProducts.find(
        (p) =>
          normalizeMatchKey(p.code) === codeKey ||
          normalizeMatchKey(p.sku) === codeKey ||
          normalizeMatchKey(p.barcode) === codeKey
      );
      if (byCode) return String(byCode.id);
    }
    if (nameKey) {
      const exactName = activeProducts.find((p) => normalizeMatchKey(p.name) === nameKey);
      if (exactName) return String(exactName.id);
    }
    return '__NEW__';
  };

  const buildEditableLinesFromItems = (items: EDespatchItem[]): EditableReceiptLine[] =>
    items.map((it, idx) => {
      const qty = Number(it.quantity) > 0 ? Number(it.quantity) : 1;
      return {
        lineId: idx + 1,
        productName: String(it.productName || `Kalem ${idx + 1}`).trim(),
        code: String(it.code || '').trim(),
        unit: String(it.unit || 'Adet').trim() || 'Adet',
        unitPrice: Number(it.unitPrice) || 0,
        deliveredQuantity: qty,
        receivedQuantity: qty,
        rejectedQuantity: 0,
        shortQuantity: 0,
        oversupplyQuantity: 0,
        lotNumber: '',
        expiryDate: '',
        rejectReason: '',
        matchedProductId: autoMatchProduct(it),
      };
    });

  // Initialize state whenever despatch opens
  useEffect(() => {
    if (!isOpen || !despatch) return;

    const initialWh =
      despatch.warehouseReceiptWarehouse ||
      (defaultWarehouse && defaultWarehouse !== 'ALL' ? defaultWarehouse : '') ||
      availableWarehouseNames[0] ||
      'Merkez Depo';
    setTargetWarehouse(initialWh);
    setReceiptNote(despatch.warehouseReceiptNote || '');
    setShowRejectBox(false);
    setRejectReasonInput('');
    setHydratedXml(despatch.xmlContent || '');
    setSendGibResponse(Boolean(hasKolayCredentials && !despatch.responseCode));

    if (Array.isArray(despatch.warehouseReceiptLines) && despatch.warehouseReceiptLines.length > 0) {
      setLines(
        despatch.warehouseReceiptLines.map((rl, idx) => ({
          lineId: rl.lineId || idx + 1,
          productName: rl.productName,
          code: rl.code || '',
          unit: rl.unit || 'Adet',
          unitPrice: 0,
          deliveredQuantity: Number(rl.deliveredQuantity) || 0,
          receivedQuantity: Number(rl.receivedQuantity) || 0,
          rejectedQuantity: Number(rl.rejectedQuantity) || 0,
          shortQuantity: Number(rl.shortQuantity) || 0,
          oversupplyQuantity: Number(rl.oversupplyQuantity) || 0,
          lotNumber: rl.lotNumber || '',
          expiryDate: rl.expiryDate || '',
          rejectReason: rl.rejectReason || '',
          matchedProductId: rl.productId || '__NEW__',
        }))
      );
      return;
    }

    const existingItems =
      Array.isArray(despatch.items) && despatch.items.length > 0
        ? despatch.items
        : parseDespatchLinesFromXml(despatch.xmlContent);

    if (existingItems.length > 0) {
      setLines(buildEditableLinesFromItems(existingItems));
      return;
    }

    setLines([]);

    // Automatically fetch XML from webservice if missing lines & credentials exist
    if (hasKolayCredentials && (despatch.uuid || despatch.id)) {
      let cancelled = false;
      setIsHydratingXml(true);
      fetch('/api/kolayentegrasyon/despatch/document', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify({
          username: settings.efatura_username || '',
          password: settings.efatura_password || '',
          apiKey: settings.efatura_apikey || '',
          uuid: despatch.uuid,
          documentId: despatch.id,
          direction: 'inbox',
          format: 'XML',
        }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (cancelled) return;
          let xmlText = '';
          if (data?.success) {
            if (typeof data.content?.xmlText === 'string' && data.content.xmlText.trim()) {
              xmlText = data.content.xmlText;
            } else {
              const b64 = data.content?.base64 || data.contentBase64;
              if (typeof b64 === 'string' && b64.trim()) {
                const binary = atob(b64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                xmlText = new TextDecoder('utf-8').decode(bytes);
              }
            }
          }
          if (xmlText) {
            setHydratedXml(xmlText);
            const parsed = parseDespatchLinesFromXml(xmlText);
            if (parsed.length > 0) {
              setLines(buildEditableLinesFromItems(parsed));
              store.setEDespatches((prev: EDespatch[]) =>
                prev.map((x) =>
                  x.id === despatch.id
                    ? {
                        ...x,
                        items: parsed,
                        totalQuantity: parsed.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
                        xmlContent: xmlText,
                      }
                    : x
                )
              );
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsHydratingXml(false);
        });
      return () => {
        cancelled = true;
      };
    }
  }, [isOpen, despatch?.id]);

  // Keep target warehouse valid once warehouses finish loading
  useEffect(() => {
    if (!targetWarehouse && availableWarehouseNames.length > 0) {
      setTargetWarehouse(availableWarehouseNames[0]);
    }
  }, [availableWarehouseNames, targetWarehouse]);

  const updateLineQuantities = (
    idx: number,
    patch: Partial<Pick<EditableReceiptLine, 'receivedQuantity' | 'rejectedQuantity' | 'shortQuantity' | 'oversupplyQuantity'>>
  ) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, ...patch };
        if ('receivedQuantity' in patch) {
          const rec = Math.max(0, Number(patch.receivedQuantity) || 0);
          next.receivedQuantity = rec;
          const diff = Number((line.deliveredQuantity - rec).toFixed(4));
          if (diff >= 0) {
            next.oversupplyQuantity = 0;
            const rej = Math.min(next.rejectedQuantity, diff);
            next.rejectedQuantity = rej;
            next.shortQuantity = Number(Math.max(0, diff - rej).toFixed(4));
          } else {
            next.shortQuantity = 0;
            next.rejectedQuantity = 0;
            next.oversupplyQuantity = Number(Math.abs(diff).toFixed(4));
          }
        } else if ('rejectedQuantity' in patch) {
          const rej = Math.max(0, Number(patch.rejectedQuantity) || 0);
          next.rejectedQuantity = rej;
          const remaining = Number(Math.max(0, line.deliveredQuantity - rej).toFixed(4));
          if (next.receivedQuantity > remaining) {
            next.receivedQuantity = remaining;
          }
          next.shortQuantity = Number(
            Math.max(0, line.deliveredQuantity - next.receivedQuantity - rej).toFixed(4)
          );
          next.oversupplyQuantity = Number(
            Math.max(0, next.receivedQuantity - line.deliveredQuantity).toFixed(4)
          );
        }
        return next;
      })
    );
  };

  const summary = useMemo(() => {
    const delivered = lines.reduce((s, l) => s + (Number(l.deliveredQuantity) || 0), 0);
    const received = lines.reduce((s, l) => s + (Number(l.receivedQuantity) || 0), 0);
    const rejected = lines.reduce((s, l) => s + (Number(l.rejectedQuantity) || 0), 0);
    const short = lines.reduce((s, l) => s + (Number(l.shortQuantity) || 0), 0);
    const oversupply = lines.reduce((s, l) => s + (Number(l.oversupplyQuantity) || 0), 0);
    const isPartial = rejected > 0 || short > 0 || oversupply > 0;
    const computedResponseCode: 'KABUL' | 'KISMIKABUL' | 'RED' =
      received <= 0 && (rejected > 0 || short > 0)
        ? 'RED'
        : isPartial
          ? 'KISMIKABUL'
          : 'KABUL';
    return { delivered, received, rejected, short, oversupply, isPartial, computedResponseCode };
  }, [lines]);

  const sendOptionalGibReceiptAdvice = async (
    target: EDespatch,
    responseCode: 'KABUL' | 'KISMIKABUL' | 'RED',
    note: string,
    receiptLinesPayload: EditableReceiptLine[]
  ): Promise<{ sent: boolean; documentID?: string; documentUUID?: string; error?: string }> => {
    if (!sendGibResponse || !hasKolayCredentials || target.responseCode) {
      return { sent: false };
    }
    try {
      const useDetailedLines =
        receiptLinesPayload.length > 0 && (responseCode === 'KISMIKABUL' || Boolean(target.sourceUrn));
      const payload: Record<string, any> = {
        username: settings.efatura_username || '',
        password: settings.efatura_password || '',
        apiKey: settings.efatura_apikey || '',
        uuid: target.uuid,
        despatchId: target.id,
        despatchDate: target.date,
        responseCode,
        receiptAdviceNote: note,
        selectedPrefix: settings.eirsaliye_receipt_prefix || '',
      };
      if (useDetailedLines) {
        payload.lines = receiptLinesPayload.map((l) => ({
          lineId: l.lineId,
          itemName: l.productName,
          unit: l.unit,
          receivedQuantity: l.receivedQuantity,
          rejectedQuantity: l.rejectedQuantity,
          shortQuantity: l.shortQuantity,
          oversupplyQuantity: l.oversupplyQuantity,
          rejectReason: l.rejectReason || (responseCode === 'RED' ? note : ''),
        }));
        payload.destinationUrn = target.sourceUrn || '';
        payload.receiverParty = {
          name: target.customerName || 'Gönderici Firma',
          taxNumber: target.customerTaxNumber || '1111111111',
        };
      }
      const res = await fetch('/api/kolayentegrasyon/despatch/app-response', {
        method: 'POST',
        headers: getTenantHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.success) {
        return {
          sent: true,
          documentID: data.documentID,
          documentUUID: data.documentUUID,
        };
      }
      return { sent: false, error: data?.error || data?.explanation || 'GİB yanıtı iletilemedi.' };
    } catch (err: any) {
      return { sent: false, error: err?.message || 'GİB bağlantısı kurulamadı.' };
    }
  };

  const handleApproveReceipt = async () => {
    if (!despatch || isAlreadyProcessed) return;
    if (!targetWarehouse) {
      toast.error('Lütfen mal kabul yapılacak hedef depoyu seçiniz.');
      return;
    }

    const linesToReceive = lines.filter((l) => Number(l.receivedQuantity) > 0);
    if (lines.length > 0 && linesToReceive.length === 0) {
      toast.error('Onaylamak için en az bir kalemde teslim alınan miktar 0\'dan büyük olmalıdır.');
      return;
    }

    setIsSubmitting(true);
    try {
      const updatedProductsMap = new Map<string, Product>();
      for (const p of store.products || []) {
        updatedProductsMap.set(String(p.id), {
          ...p,
          warehouseStocks: Array.isArray(p.warehouseStocks)
            ? p.warehouseStocks.map((ws) => ({ ...ws }))
            : [],
        });
      }

      const persistedProductIds = new Set<string>();
      const newlyCreatedProducts: Product[] = [];
      const finalReceiptLines: EDespatchWarehouseReceiptLine[] = [];

      for (const line of lines) {
        const qty = Number(line.receivedQuantity) || 0;
        let resolvedProductId: string | undefined = undefined;
        let createdNew = false;

        if (qty > 0 && line.matchedProductId !== '__SKIP__') {
          const entryRecord = {
            id: `ENT-IRS-${String(despatch.id)}-${line.lineId}`,
            invoiceId: String(despatch.id),
            documentType: 'Gelen E-İrsaliye' as const,
            date: despatch.date ? String(despatch.date).slice(0, 10) : new Date().toISOString().slice(0, 10),
            processedAt: new Date().toISOString(),
            quantity: qty,
            unit: line.unit || 'Adet',
            unitPrice: line.unitPrice > 0 ? line.unitPrice : 0,
            supplierName: despatch.customerName || '',
            warehouseName: targetWarehouse,
          };
          if (line.matchedProductId === '__NEW__') {
            const newId = `PRD-MK-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
            const generatedCode =
              line.code || `MK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
            const newProd: Product = {
              id: newId,
              name: line.productName,
              code: generatedCode,
              sku: generatedCode,
              barcode: line.code || '',
              category: 'Genel',
              brand: '',
              unit: line.unit || 'Adet',
              price: line.unitPrice > 0 ? line.unitPrice : 0,
              purchasePrice: line.unitPrice > 0 ? line.unitPrice : 0,
              taxRate: 20,
              stock: qty,
              minStock: 0,
              warehouse: targetWarehouse,
              warehouseStocks: [{ warehouseId: targetWarehouse, stock: qty, stockEntries: [entryRecord] }],
              lotNumber: line.lotNumber || undefined,
              expiryDate: line.expiryDate || undefined,
              status: 'Aktif',
            };
            await api.addProduct(newProd);
            updatedProductsMap.set(newId, newProd);
            newlyCreatedProducts.push(newProd);
            resolvedProductId = newId;
            createdNew = true;
          } else {
            const existing = updatedProductsMap.get(String(line.matchedProductId));
            if (existing) {
              const wsList = Array.isArray(existing.warehouseStocks)
                ? existing.warehouseStocks.map((w) => ({
                    ...w,
                    stockEntries: Array.isArray(w.stockEntries) ? [...w.stockEntries] : [],
                  }))
                : [];
              if (wsList.length === 0 && Number(existing.stock) > 0 && existing.warehouse) {
                wsList.push({ warehouseId: existing.warehouse, stock: Number(existing.stock), stockEntries: [] });
              }
              const whIdx = wsList.findIndex((w) => w.warehouseId === targetWarehouse);
              if (whIdx >= 0) {
                const prevEntries = Array.isArray(wsList[whIdx].stockEntries) ? [...wsList[whIdx].stockEntries!] : [];
                const alreadyLogged = prevEntries.some((e) => e.id === entryRecord.id);
                wsList[whIdx] = {
                  ...wsList[whIdx],
                  stock: Number((Number(wsList[whIdx].stock || 0) + qty).toFixed(4)),
                  stockEntries: alreadyLogged ? prevEntries : [entryRecord, ...prevEntries],
                };
              } else {
                wsList.push({ warehouseId: targetWarehouse, stock: qty, stockEntries: [entryRecord] });
              }
              const nextTotalStock = Number(
                wsList.reduce((s, w) => s + (Number(w.stock) || 0), 0).toFixed(4)
              );
              const nextProd: Product = {
                ...existing,
                stock: nextTotalStock,
                warehouse: existing.warehouse || targetWarehouse,
                warehouseStocks: wsList,
                lotNumber: line.lotNumber || existing.lotNumber,
                expiryDate: line.expiryDate || existing.expiryDate,
              };
              updatedProductsMap.set(String(existing.id), nextProd);
              persistedProductIds.add(String(existing.id));
              resolvedProductId = String(existing.id);
            }
          }
        }

        finalReceiptLines.push({
          lineId: line.lineId,
          productId: resolvedProductId,
          productName: line.productName,
          code: line.code || undefined,
          unit: line.unit || 'Adet',
          deliveredQuantity: line.deliveredQuantity,
          receivedQuantity: qty,
          rejectedQuantity: line.rejectedQuantity,
          shortQuantity: line.shortQuantity,
          oversupplyQuantity: line.oversupplyQuantity,
          lotNumber: line.lotNumber || undefined,
          expiryDate: line.expiryDate || undefined,
          rejectReason: line.rejectReason || undefined,
          createdNewProduct: createdNew || undefined,
        });
      }

      // Persist all updated existing products to backend
      for (const prodId of persistedProductIds) {
        const prodToSave = updatedProductsMap.get(prodId);
        if (prodToSave) {
          await api.updateProduct(prodId, prodToSave);
        }
      }

      // Sync client store products
      store.setProducts(Array.from(updatedProductsMap.values()));

      const nowIso = new Date().toISOString();
      const approverName = currentUser?.name || currentUser?.username || 'Depo Yetkilisi';
      const warehouseStatus: 'Onaylandı' | 'Kısmi Onaylandı' = summary.isPartial
        ? 'Kısmi Onaylandı'
        : 'Onaylandı';

      const gibResult = await sendOptionalGibReceiptAdvice(
        despatch,
        summary.computedResponseCode,
        receiptNote.trim() || `Depo Mal Kabul Onayı (${targetWarehouse})`,
        lines
      );

      const nextDespatchPatch: Partial<EDespatch> = {
        warehouseReceiptStatus: warehouseStatus,
        warehouseReceiptWarehouse: targetWarehouse,
        warehouseReceiptDate: nowIso,
        warehouseReceiptBy: approverName,
        warehouseReceiptNote: receiptNote.trim(),
        warehouseReceiptLines: finalReceiptLines,
        xmlContent: hydratedXml || despatch.xmlContent,
        updatedAt: nowIso,
      };

      if (gibResult.sent) {
        nextDespatchPatch.status =
          summary.computedResponseCode === 'KISMIKABUL' ? 'Kısmi Kabul' : 'Kabul Edildi';
        nextDespatchPatch.responseCode = summary.computedResponseCode;
        nextDespatchPatch.responseNote =
          receiptNote.trim() || `Depo Mal Kabul Onayı (${targetWarehouse})`;
        nextDespatchPatch.responseDate = nowIso;
        if (gibResult.documentID) nextDespatchPatch.receiptAdviceId = gibResult.documentID;
        if (gibResult.documentUUID) nextDespatchPatch.receiptAdviceUuid = gibResult.documentUUID;
      }

      store.setEDespatches((prev: EDespatch[]) =>
        prev.map((x) => (x.id === despatch.id ? { ...x, ...nextDespatchPatch } : x))
      );

      const stockSummaryText = `${linesToReceive.length} kalem (${summary.received.toLocaleString('tr-TR')} birim) "${targetWarehouse}" deposuna işlendi${
        newlyCreatedProducts.length > 0 ? `, ${newlyCreatedProducts.length} yeni stok kartı açıldı` : ''
      }.`;

      if (sendGibResponse && hasKolayCredentials && !despatch.responseCode) {
        if (gibResult.sent) {
          toast.success(`Mal kabul onaylandı ve GİB İrsaliye Yanıtı (${summary.computedResponseCode}) gönderildi. ${stockSummaryText}`);
        } else {
          toast.success(`Mal kabul onaylandı (${stockSummaryText}) ancak GİB yanıtı iletilemedi: ${gibResult.error || 'Kontrol ediniz.'}`, {
            duration: 6000,
          });
        }
      } else {
        toast.success(`Depo mal kabul onaylandı! ${stockSummaryText}`);
      }

      onCompleted?.();
      onClose();
    } catch (err: any) {
      toast.error(`Mal kabul sırasında hata oluştu: ${err?.message || 'Bilinmeyen hata'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectReceipt = async () => {
    if (!despatch || isAlreadyProcessed) return;
    if (!rejectReasonInput.trim()) {
      toast.error('Lütfen red gerekçesini yazınız.');
      return;
    }
    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const approverName = currentUser?.name || currentUser?.username || 'Depo Yetkilisi';
      const rejectedLines: EDespatchWarehouseReceiptLine[] = lines.map((l) => ({
        lineId: l.lineId,
        productName: l.productName,
        code: l.code || undefined,
        unit: l.unit || 'Adet',
        deliveredQuantity: l.deliveredQuantity,
        receivedQuantity: 0,
        rejectedQuantity: l.deliveredQuantity,
        shortQuantity: 0,
        oversupplyQuantity: 0,
        rejectReason: rejectReasonInput.trim(),
      }));

      const gibResult = await sendOptionalGibReceiptAdvice(
        despatch,
        'RED',
        rejectReasonInput.trim(),
        lines.map((l) => ({
          ...l,
          receivedQuantity: 0,
          rejectedQuantity: l.deliveredQuantity,
          shortQuantity: 0,
          oversupplyQuantity: 0,
          rejectReason: rejectReasonInput.trim(),
        }))
      );

      const patch: Partial<EDespatch> = {
        warehouseReceiptStatus: 'Reddedildi',
        warehouseReceiptWarehouse: targetWarehouse || availableWarehouseNames[0] || 'Merkez Depo',
        warehouseReceiptDate: nowIso,
        warehouseReceiptBy: approverName,
        warehouseReceiptNote: rejectReasonInput.trim(),
        warehouseReceiptLines: rejectedLines,
        updatedAt: nowIso,
      };
      if (gibResult.sent) {
        patch.status = 'Reddedildi';
        patch.responseCode = 'RED';
        patch.responseNote = rejectReasonInput.trim();
        patch.responseDate = nowIso;
        if (gibResult.documentID) patch.receiptAdviceId = gibResult.documentID;
        if (gibResult.documentUUID) patch.receiptAdviceUuid = gibResult.documentUUID;
      }

      store.setEDespatches((prev: EDespatch[]) =>
        prev.map((x) => (x.id === despatch.id ? { ...x, ...patch } : x))
      );

      toast.success(
        gibResult.sent
          ? 'Gelen irsaliye Depo Mal Kabul tarafından reddedildi ve GİB RED yanıtı iletildi.'
          : 'Gelen irsaliye Depo Mal Kabul tarafından reddedildi (stok girişi yapılmadı).'
      );
      onCompleted?.();
      onClose();
    } catch (err: any) {
      toast.error(`Red işlemi sırasında hata oluştu: ${err?.message || 'Bilinmeyen hata'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !despatch) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center text-white ${
                despatch.warehouseReceiptStatus === 'Reddedildi'
                  ? 'bg-rose-600'
                  : isAlreadyProcessed
                    ? 'bg-emerald-600'
                    : 'bg-indigo-600'
              }`}
            >
              <ClipboardCheck size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                <span>Depo Mal Kabul Onayı</span>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-200/80 text-slate-700">
                  {despatch.id}
                </span>
                {isAlreadyProcessed && (
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                      despatch.warehouseReceiptStatus === 'Reddedildi'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {despatch.warehouseReceiptStatus}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Gönderici: <strong className="text-slate-700">{despatch.customerName}</strong>
                {despatch.customerTaxNumber ? ` (VKN: ${despatch.customerTaxNumber})` : ''} · Tarih:{' '}
                {despatch.date?.slice(0, 10) || '-'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Processed Audit Banner */}
          {isAlreadyProcessed && (
            <div
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                despatch.warehouseReceiptStatus === 'Reddedildi'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="space-y-1 text-xs">
                <div className="font-bold text-sm flex items-center gap-1.5">
                  {despatch.warehouseReceiptStatus === 'Reddedildi' ? (
                    <XCircle size={16} />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  Depo Mal Kabul Durumu: {despatch.warehouseReceiptStatus}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 opacity-90">
                  <span>
                    <strong>Depo:</strong> {despatch.warehouseReceiptWarehouse || '-'}
                  </span>
                  <span>
                    <strong>Onaylayan:</strong> {despatch.warehouseReceiptBy || '-'}
                  </span>
                  <span>
                    <strong>Tarih:</strong> {formatDateTimeTR(despatch.warehouseReceiptDate)}
                  </span>
                  {despatch.responseCode && (
                    <span>
                      <strong>GİB Yanıtı:</strong> {despatch.responseCode}
                      {despatch.receiptAdviceId ? ` (${despatch.receiptAdviceId})` : ''}
                    </span>
                  )}
                </div>
                {despatch.warehouseReceiptNote && (
                  <div className="pt-1">
                    <strong>Not:</strong> {despatch.warehouseReceiptNote}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Target Warehouse & Summary Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
                <WarehouseIcon size={14} className="text-emerald-600" />
                Mal Kabul Yapılacak Hedef Depo *
              </label>
              <select
                value={targetWarehouse}
                disabled={isAlreadyProcessed}
                onChange={(e) => setTargetWarehouse(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-slate-100"
              >
                {availableWarehouseNames.map((wName) => (
                  <option key={wName} value={wName}>
                    {wName}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-white rounded-lg border border-slate-200 p-2">
                <div className="text-[11px] text-slate-500">Gelen Miktar</div>
                <div className="text-base font-bold text-slate-900 tabular-nums">
                  {summary.delivered.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="bg-white rounded-lg border border-emerald-200 p-2">
                <div className="text-[11px] text-emerald-700">Teslim Alınan</div>
                <div className="text-base font-bold text-emerald-700 tabular-nums">
                  {summary.received.toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="bg-white rounded-lg border border-amber-200 p-2">
                <div className="text-[11px] text-amber-700">Eksik / Red</div>
                <div className="text-base font-bold text-amber-700 tabular-nums">
                  {(summary.short + summary.rejected).toLocaleString('tr-TR')}
                </div>
              </div>
              <div className="bg-white rounded-lg border border-indigo-200 p-2">
                <div className="text-[11px] text-indigo-700">Yanıt Türü</div>
                <div className="text-sm font-bold text-indigo-700 mt-0.5">
                  {summary.computedResponseCode === 'KABUL'
                    ? 'Tam Kabul'
                    : summary.computedResponseCode === 'KISMIKABUL'
                      ? 'Kısmi Kabul'
                      : 'Red'}
                </div>
              </div>
            </div>
          </div>

          {/* Lines Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Package size={16} className="text-indigo-600" />
                İrsaliye Mal Kabul Kalemleri ({lines.length} Kalem)
              </h3>
              {isHydratingXml && (
                <span className="text-xs text-indigo-600 flex items-center gap-1.5 font-medium">
                  <Loader2 size={13} className="animate-spin" />
                  İrsaliye kalemleri XML'den yükleniyor...
                </span>
              )}
            </div>

            {lines.length === 0 ? (
              <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-slate-500 text-sm">
                {isHydratingXml ? (
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw size={16} className="animate-spin text-indigo-600" />
                    Gelen irsaliye satırları çekiliyor...
                  </div>
                ) : (
                  <div className="space-y-2">
                    <AlertTriangle size={24} className="mx-auto text-amber-500" />
                    <p>Bu irsaliyede okunabilir satır detayı bulunamadı.</p>
                    {!isAlreadyProcessed && (
                      <button
                        type="button"
                        onClick={() =>
                          setLines([
                            {
                              lineId: 1,
                              productName: `${despatch.customerName} Mal Kabul Kalemi`,
                              code: '',
                              unit: 'Adet',
                              unitPrice: 0,
                              deliveredQuantity: Number(despatch.totalQuantity) || 1,
                              receivedQuantity: Number(despatch.totalQuantity) || 1,
                              rejectedQuantity: 0,
                              shortQuantity: 0,
                              oversupplyQuantity: 0,
                              lotNumber: '',
                              expiryDate: '',
                              rejectReason: '',
                              matchedProductId: '__NEW__',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                      >
                        <PlusCircle size={14} />
                        Manuel Mal Kabul Kalemi Ekle
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[820px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">#</th>
                      <th className="py-2.5 px-3 font-semibold">İrsaliye Ürünü</th>
                      <th className="py-2.5 px-3 font-semibold min-w-[210px]">Stok Kartı Eşleştirme</th>
                      <th className="py-2.5 px-2.5 text-center font-semibold">Sevk</th>
                      <th className="py-2.5 px-2.5 text-center font-semibold">Kabul Edilen</th>
                      <th className="py-2.5 px-2.5 text-center font-semibold">Red/Hasar</th>
                      <th className="py-2.5 px-2.5 text-center font-semibold">Eksik</th>
                      <th className="py-2.5 px-2.5 font-semibold">Lot / SKT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.map((line, idx) => (
                      <tr key={line.lineId} className="hover:bg-slate-50/70 align-top">
                        <td className="py-2.5 px-3 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{line.productName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex gap-2">
                            {line.code && <span className="font-mono">Kod: {line.code}</span>}
                            <span>Birim: {line.unit}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={line.matchedProductId}
                            disabled={isAlreadyProcessed}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, matchedProductId: e.target.value } : l
                                )
                              )
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-slate-100"
                          >
                            <option value="__NEW__">➕ Yeni Stok Kartı Oluştur</option>
                            <option value="__SKIP__">⏭ Stoğa İşleme (Sadece Onayla)</option>
                            <optgroup label="Mevcut Stok Kartları">
                              {activeProducts.map((p) => (
                                <option key={p.id} value={String(p.id)}>
                                  {p.name} {p.code ? `(${p.code})` : ''} [Stok: {p.stock}]
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </td>
                        <td className="py-2.5 px-2.5 text-center font-semibold text-slate-700 tabular-nums">
                          {line.deliveredQuantity} {line.unit}
                        </td>
                        <td className="py-2.5 px-2.5 text-center">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            disabled={isAlreadyProcessed}
                            value={line.receivedQuantity}
                            onChange={(e) =>
                              updateLineQuantities(idx, {
                                receivedQuantity: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-20 px-2 py-1 text-center font-semibold text-emerald-800 bg-emerald-50/50 border border-emerald-300 rounded-lg focus:outline-none focus:border-emerald-600 disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 text-center">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            disabled={isAlreadyProcessed}
                            value={line.rejectedQuantity}
                            onChange={(e) =>
                              updateLineQuantities(idx, {
                                rejectedQuantity: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-16 px-2 py-1 text-center text-rose-700 border border-slate-300 rounded-lg focus:outline-none focus:border-rose-500 disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 text-center font-semibold tabular-nums text-amber-700">
                          {line.shortQuantity > 0 ? line.shortQuantity : '-'}
                          {line.oversupplyQuantity > 0 && (
                            <div className="text-[10px] text-indigo-600">
                              +{line.oversupplyQuantity} fazla
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="flex flex-col gap-1">
                            <input
                              type="text"
                              disabled={isAlreadyProcessed}
                              placeholder="Lot / Parti No"
                              value={line.lotNumber}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, lotNumber: e.target.value } : l
                                  )
                                )
                              }
                              className="w-28 px-2 py-1 text-[11px] border border-slate-200 rounded focus:outline-none focus:border-emerald-500 disabled:bg-slate-100"
                            />
                            <input
                              type="date"
                              disabled={isAlreadyProcessed}
                              value={line.expiryDate}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l, i) =>
                                    i === idx ? { ...l, expiryDate: e.target.value } : l
                                  )
                                )
                              }
                              title="Son Kullanma Tarihi (SKT)"
                              className="w-28 px-1.5 py-0.5 text-[11px] border border-slate-200 rounded focus:outline-none focus:border-emerald-500 disabled:bg-slate-100"
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Note & GİB Option */}
          {!isAlreadyProcessed && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mal Kabul Notu / Açıklama
                </label>
                <textarea
                  rows={2}
                  value={receiptNote}
                  onChange={(e) => setReceiptNote(e.target.value)}
                  placeholder="Teslimat kontrolü, eksik/hasar detayı veya depo notu..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div className="flex flex-col justify-center gap-2 bg-indigo-50/60 border border-indigo-200/80 rounded-xl p-3.5">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-indigo-950">
                  <input
                    type="checkbox"
                    checked={sendGibResponse}
                    disabled={!hasKolayCredentials || Boolean(despatch.responseCode)}
                    onChange={(e) => setSendGibResponse(e.target.checked)}
                    className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                  />
                  <span>
                    <strong>GİB'e Resmi İrsaliye Yanıtı (ReceiptAdvice) Gönder</strong>
                    <span className="block text-[11px] text-indigo-700 mt-0.5">
                      {despatch.responseCode
                        ? `Bu irsaliye için GİB yanıtı zaten gönderilmiş (${despatch.responseCode}).`
                        : hasKolayCredentials
                          ? `Onay sırasında teslim alınan / eksik / red miktarlarıyla "${summary.computedResponseCode}" yanıtı otomatik iletilir.`
                          : 'Esila Efatura bilgileri tanımlı olmadığı için sadece yerel depo mal kabulü işlenir.'}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Optional Reject Box */}
          {!isAlreadyProcessed && showRejectBox && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 space-y-2">
              <label className="block text-xs font-bold text-rose-800">
                İrsaliye Red Gerekçesi *
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="Örn: Ürünler hasarlı / sipariş dışı sevk edildi..."
                  className="flex-1 px-3 py-2 text-xs bg-white border border-rose-300 rounded-lg focus:outline-none focus:border-rose-600"
                />
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleRejectReceipt}
                  className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
                >
                  {isSubmitting ? 'İşleniyor...' : 'Reddi Onayla'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Truck size={14} className="text-slate-400" />
            <span>
              {isAlreadyProcessed
                ? 'Bu gelen irsaliyenin depo mal kabul işlemi tamamlanmıştır.'
                : 'Onaylandığında kabul edilen miktarlar seçili deponun stoklarına eklenir.'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!isAlreadyProcessed && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowRejectBox((v) => !v)}
                className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition-colors"
              >
                Reddet
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors"
            >
              Kapat
            </button>
            {!isAlreadyProcessed && (
              <button
                type="button"
                disabled={isSubmitting || isHydratingXml}
                onClick={handleApproveReceipt}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Onaylanıyor...
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    Mal Kabulü Onayla & Stoğa Al
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
