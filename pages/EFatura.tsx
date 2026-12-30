import React, { useState, useEffect, useMemo } from "react";
import {  
ThermalEArsiv } from "./ThermalEArsiv";
import { QRCodeSVG } from "qrcode.react";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import { 
  Palette, FileText,
  FileJson,
  Download,
  Send,
  MoreHorizontal,
  CheckCircle,
  Clock,
  Printer,
  Eye,
  X,
  Edit,
  Trash2,
  Upload,
  Check,
  Warehouse as WarehouseIcon,
  RefreshCw,
  Search,
  Ban,
  ThumbsUp,
  ThumbsDown,
  ShieldCheck,
  CloudDownload,
  AlertTriangle,
  Activity,
  Layers,
  Play,
  RotateCcw,
  Plus,
  BarChart3,
  ShoppingCart,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { XMLParser } from "fast-xml-parser";
import { useAppStore } from "../lib/store";
import { api, apiFetch, invalidateApiCache } from "../lib/api";
import { InvoiceTemplateEditor } from "../components/InvoiceTemplateEditor";
import { EFaturaDocument, resolveInvoiceTemplate } from "../components/EFaturaDocument";
import { ManualEFaturaModal, ManualEFaturaInitialSeed } from "../components/ManualEFaturaModal";
import { BulkOrderToInvoiceModal } from "../components/BulkOrderToInvoiceModal";
import { EFaturaTaxReportView } from "../components/EFaturaTaxReportView";
import { getTevkifatByCode, getInvoiceTypeDef } from "../lib/gibTaxCodes";
import { Pagination } from "../components/Pagination";
import { hasPermission } from '../lib/permissions';
import { OrderStatus } from '../types';
import { isCustomerActive, findPassiveProducts, PASSIVE_CUSTOMER_MESSAGE } from '../lib/statusUtils';
import * as XLSX from "xlsx";
import toast from "react-hot-toast";

const toArray = <T,>(val: T | T[] | undefined | null): T[] => {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
};

const getXmlNode = (obj: any, localName: string): any => {
  if (!obj || typeof obj !== 'object') return undefined;
  if (obj[localName] !== undefined) return obj[localName];
  if (obj[`cbc:${localName}`] !== undefined) return obj[`cbc:${localName}`];
  if (obj[`cac:${localName}`] !== undefined) return obj[`cac:${localName}`];
  const suffix = `:${localName}`;
  const matchedKey = Object.keys(obj).find((k) => k === localName || k.endsWith(suffix));
  return matchedKey ? obj[matchedKey] : undefined;
};

const getXmlVal = (obj: any): string => {
  if (obj === undefined || obj === null) return '';
  if (Array.isArray(obj)) {
    return obj.map(getXmlVal).filter(Boolean).join(' ').trim();
  }
  if (typeof obj === 'object') {
    if (obj['#text'] !== undefined && obj['#text'] !== null) {
      return String(obj['#text']).trim();
    }
    return '';
  }
  return String(obj).trim();
};

const parseXmlNumber = (val: any, fallback = 0): number => {
  const raw = getXmlVal(val);
  if (!raw) return fallback;
  const cleaned = raw.includes(',') && !raw.includes('.') ? raw.replace(',', '.') : raw.replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
};

const mapUblUnit = (unitCode?: string): string => {
  const code = String(unitCode || '').trim().toUpperCase();
  if (!code || code === 'C62' || code === 'NIU' || code === 'EA' || code === 'PCE' || code === 'ADET') return 'Adet';
  if (code === 'KGM' || code === 'KG') return 'Kg';
  if (code === 'GRM' || code === 'GR') return 'Gr';
  if (code === 'MTR' || code === 'M') return 'Metre';
  if (code === 'LTR' || code === 'LT') return 'Litre';
  if (code === 'BX' || code === 'CT') return 'Kutu';
  if (code === 'PK' || code === 'PA') return 'Paket';
  if (code === 'SET') return 'Takım';
  if (code === 'MTK') return 'm²';
  if (code === 'MTQ') return 'm³';
  return unitCode || 'Adet';
};

const extractUblPartyInfo = (partyWrapper: any, fallbackName: string) => {
  const partyNode = getXmlNode(partyWrapper, 'Party') || partyWrapper;

  let name = getXmlVal(getXmlNode(getXmlNode(partyNode, 'PartyName'), 'Name'));
  if (!name) {
    name = getXmlVal(getXmlNode(getXmlNode(partyNode, 'PartyLegalEntity'), 'RegistrationName'));
  }
  if (!name) {
    const person = getXmlNode(partyNode, 'Person');
    if (person) {
      const firstName = getXmlVal(getXmlNode(person, 'FirstName'));
      const middleName = getXmlVal(getXmlNode(person, 'MiddleName'));
      const familyName = getXmlVal(getXmlNode(person, 'FamilyName'));
      name = [firstName, middleName, familyName].filter(Boolean).join(' ').trim();
    }
  }
  if (!name) name = fallbackName;

  let taxNumber = '';
  let mersisNo = '';
  let ticaretSicilNo = '';
  const partyIdentifications = toArray(getXmlNode(partyNode, 'PartyIdentification'));
  for (const pid of partyIdentifications) {
    const idNode = getXmlNode(pid, 'ID');
    const scheme = String(idNode?.['@_schemeID'] || '').toUpperCase();
    const idVal = getXmlVal(idNode);
    if (!idVal) continue;
    if (scheme === 'VKN' || scheme === 'TCKN') {
      if (!taxNumber) taxNumber = idVal;
    } else if (scheme === 'MERSISNO') {
      mersisNo = idVal;
    } else if (scheme === 'TICARETSICILNO') {
      ticaretSicilNo = idVal;
    } else if (!taxNumber && /^\d{10,11}$/.test(idVal)) {
      taxNumber = idVal;
    }
  }
  if (!taxNumber) {
    const partyTaxSchemes = toArray(getXmlNode(partyNode, 'PartyTaxScheme'));
    for (const pts of partyTaxSchemes) {
      const cmpId = getXmlVal(getXmlNode(pts, 'CompanyID'));
      if (cmpId) {
        taxNumber = cmpId;
        break;
      }
    }
  }

  let taxOffice = '';
  const taxSchemesInfo = toArray(getXmlNode(partyNode, 'PartyTaxScheme'));
  for (const pts of taxSchemesInfo) {
    const tOffice = getXmlVal(getXmlNode(getXmlNode(pts, 'TaxScheme'), 'Name'));
    if (tOffice) {
      taxOffice = tOffice;
      break;
    }
  }

  const postalAddress = getXmlNode(partyNode, 'PostalAddress');
  const city = getXmlVal(getXmlNode(postalAddress, 'CityName'));
  const district = getXmlVal(getXmlNode(postalAddress, 'CitySubdivisionName'));
  const postalZone = getXmlVal(getXmlNode(postalAddress, 'PostalZone'));
  const region = getXmlVal(getXmlNode(postalAddress, 'Region'));
  const streetParts = [
    getXmlVal(getXmlNode(postalAddress, 'StreetName')),
    getXmlVal(getXmlNode(postalAddress, 'AdditionalStreetName')),
    getXmlVal(getXmlNode(postalAddress, 'BlockName')),
    getXmlVal(getXmlNode(postalAddress, 'BuildingName')),
    getXmlVal(getXmlNode(postalAddress, 'BuildingNumber')),
    getXmlVal(getXmlNode(postalAddress, 'Room')),
  ].filter(Boolean);
  const addressLines = toArray(getXmlNode(postalAddress, 'AddressLine'))
    .map((al: any) => getXmlVal(getXmlNode(al, 'Line') || al))
    .filter(Boolean);
  const address =
    streetParts.join(' ').trim() ||
    addressLines.join(' ').trim() ||
    [district, region, city].filter(Boolean).join(' / ').trim();

  const contactNode = getXmlNode(partyNode, 'Contact');
  const phone = getXmlVal(getXmlNode(contactNode, 'Telephone'));
  const fax = getXmlVal(getXmlNode(contactNode, 'Telefax'));
  const email = getXmlVal(getXmlNode(contactNode, 'ElectronicMail'));
  const website = getXmlVal(getXmlNode(partyNode, 'WebsiteURI'));

  return {
    name,
    taxNumber,
    taxOffice,
    city,
    district,
    postalZone,
    address,
    phone,
    fax,
    email,
    website,
    mersisNo,
    ticaretSicilNo,
  };
};

const parseUblXmlToInvoice = (
  xmlText: string,
  existingProducts: any[] = [],
  direction: 'incoming' | 'outgoing' = 'incoming'
): any | null => {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    trimValues: true,
  });
  const jsonObj = parser.parse(xmlText);

  let invoiceData: any = null;
  const rootKey = Object.keys(jsonObj || {}).find((k) => k === 'Invoice' || k.endsWith(':Invoice') || k.includes('Invoice'));
  if (rootKey) {
    invoiceData = jsonObj[rootKey];
  }
  if (!invoiceData || typeof invoiceData !== 'object') return null;

  const defaultPrefix = direction === 'outgoing' ? 'GIDEN' : 'GELEN';
  const invId = getXmlVal(getXmlNode(invoiceData, 'ID')) || `${defaultPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const issueDate = getXmlVal(getXmlNode(invoiceData, 'IssueDate')) || new Date().toISOString().split('T')[0];

  let dueDate = getXmlVal(getXmlNode(invoiceData, 'DueDate'));
  if (!dueDate) {
    const paymentMeansList = toArray(getXmlNode(invoiceData, 'PaymentMeans'));
    for (const pm of paymentMeansList) {
      const pDate = getXmlVal(getXmlNode(pm, 'PaymentDueDate'));
      if (pDate) {
        dueDate = pDate;
        break;
      }
    }
  }

  const uuid = getXmlVal(getXmlNode(invoiceData, 'UUID'));
  const orderId = getXmlVal(getXmlNode(getXmlNode(invoiceData, 'OrderReference'), 'ID'));
  const note = getXmlVal(getXmlNode(invoiceData, 'Note'));
  const currency = getXmlVal(getXmlNode(invoiceData, 'DocumentCurrencyCode')) || 'TRY';
  const exchangeRate = parseXmlNumber(getXmlNode(getXmlNode(invoiceData, 'PricingExchangeRate'), 'CalculationRate'), 1) || 1;

  const supplierInfo = extractUblPartyInfo(getXmlNode(invoiceData, 'AccountingSupplierParty'), 'Bilinmeyen Satıcı');
  const customerInfo = extractUblPartyInfo(getXmlNode(invoiceData, 'AccountingCustomerParty'), 'Bilinmeyen Alıcı');
  const counterparty = direction === 'outgoing' ? customerInfo : supplierInfo;

  const rawProfileId = (getXmlVal(getXmlNode(invoiceData, 'ProfileID')) || '').trim().toUpperCase();
  const rawInvoiceType = (getXmlVal(getXmlNode(invoiceData, 'InvoiceTypeCode')) || 'SATIS').trim().toUpperCase();

  const isEArsivOutgoing =
    direction === 'outgoing' &&
    (rawProfileId.includes('ARSIV') || /^EA[RP]/i.test(invId));

  const resolvedChannelType =
    direction === 'incoming'
      ? 'Gelen Fatura'
      : isEArsivOutgoing
      ? 'E-Arşiv Fatura'
      : 'E-Fatura';

  const resolvedScenario =
    rawProfileId || (isEArsivOutgoing ? 'EARSIVFATURA' : direction === 'outgoing' ? 'TICARIFATURA' : 'TEMELFATURA');

  const legalTotalNode = getXmlNode(invoiceData, 'LegalMonetaryTotal');
  const payableAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'PayableAmount'), 0);
  const taxExclusiveAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'TaxExclusiveAmount'), 0);
  const taxInclusiveAmount = parseXmlNumber(getXmlNode(legalTotalNode, 'TaxInclusiveAmount'), payableAmount);

  // Separate KDV (0015) and Konaklama Vergisi (0059), plus extract exemption codes
  let taxTotal = 0;
  let kdvTaxTotal = 0;
  let accommodationTaxAmount = 0;
  let accommodationTaxRate = 0;
  let exemptionCode = '';
  let exemptionReason = '';

  const taxTotals = toArray(getXmlNode(invoiceData, 'TaxTotal'));
  for (const tt of taxTotals) {
    const subs = toArray(getXmlNode(tt, 'TaxSubtotal'));
    if (subs.length === 0) {
      const amt = parseXmlNumber(getXmlNode(tt, 'TaxAmount'), 0);
      if (amt > 0 && !taxTotal) taxTotal = amt;
      continue;
    }
    for (const sub of subs) {
      const cat = getXmlNode(sub, 'TaxCategory');
      const scheme = getXmlNode(cat, 'TaxScheme');
      const taxCode = getXmlVal(getXmlNode(scheme, 'TaxTypeCode')).trim();
      const subAmt = parseXmlNumber(getXmlNode(sub, 'TaxAmount'), 0);
      const subPercent = parseXmlNumber(getXmlNode(sub, 'Percent'), parseXmlNumber(getXmlNode(cat, 'Percent'), 0));
      const exCode = getXmlVal(getXmlNode(cat, 'TaxExemptionReasonCode'));
      const exReason = getXmlVal(getXmlNode(cat, 'TaxExemptionReason'));
      if (exCode && !exemptionCode) exemptionCode = exCode;
      if (exReason && !exemptionReason) exemptionReason = exReason;

      if (taxCode === '0059') {
        accommodationTaxAmount += subAmt;
        if (subPercent > 0) accommodationTaxRate = subPercent;
      } else if (taxCode === '0015' || !taxCode) {
        kdvTaxTotal += subAmt;
      }
    }
  }
  if (kdvTaxTotal > 0) {
    taxTotal = Number(kdvTaxTotal.toFixed(2));
  } else if (!taxTotal && taxTotals.length > 0) {
    const firstAmt = parseXmlNumber(getXmlNode(taxTotals[0], 'TaxAmount'), 0);
    taxTotal = Math.max(0, Number((firstAmt - accommodationTaxAmount).toFixed(2)));
  }
  if (!taxTotal && rawInvoiceType !== 'ISTISNA' && rawInvoiceType !== 'YATIRIMTESVIK' && taxInclusiveAmount && taxExclusiveAmount) {
    taxTotal = Math.max(0, Number((taxInclusiveAmount - taxExclusiveAmount - accommodationTaxAmount).toFixed(2)));
  }

  // Withholding Tax (Tevkifat)
  let withholdingAmount = 0;
  let withholdingCode = '';
  let withholdingRate = 0;
  const withholdingNodes = toArray(getXmlNode(invoiceData, 'WithholdingTaxTotal'));
  for (const wn of withholdingNodes) {
    withholdingAmount += parseXmlNumber(getXmlNode(wn, 'TaxAmount'), 0);
    const wSubs = toArray(getXmlNode(wn, 'TaxSubtotal'));
    for (const ws of wSubs) {
      const wCat = getXmlNode(ws, 'TaxCategory');
      const wScheme = getXmlNode(wCat, 'TaxScheme');
      const wCode =
        getXmlVal(getXmlNode(wScheme, 'TaxTypeCode')) ||
        getXmlVal(getXmlNode(wCat, 'TaxExemptionReasonCode'));
      const wPercent = parseXmlNumber(getXmlNode(ws, 'Percent'), parseXmlNumber(getXmlNode(wCat, 'Percent'), 0));
      if (wCode && !withholdingCode) withholdingCode = wCode;
      if (wPercent > 0 && !withholdingRate) withholdingRate = wPercent;
    }
  }
  withholdingAmount = Number(withholdingAmount.toFixed(2));

  // Return Invoice Reference (İade / Tevkifat İade)
  let returnInvoiceNumber = '';
  let returnInvoiceDate = '';
  const billingRefs = toArray(getXmlNode(invoiceData, 'BillingReference'));
  for (const br of billingRefs) {
    const docRef = getXmlNode(br, 'InvoiceDocumentReference');
    const refId = getXmlVal(getXmlNode(docRef, 'ID'));
    const refDate = getXmlVal(getXmlNode(docRef, 'IssueDate'));
    if (refId) {
      returnInvoiceNumber = refId;
      returnInvoiceDate = refDate;
      break;
    }
  }

  const invoiceLines = toArray(getXmlNode(invoiceData, 'InvoiceLine'));
  const parsedItems = invoiceLines.map((line: any) => {
    const item = getXmlNode(line, 'Item');
    const name =
      getXmlVal(getXmlNode(item, 'Name')) ||
      getXmlVal(getXmlNode(item, 'Description')) ||
      'Bilinmeyen Ürün';
    const sellersId = getXmlVal(getXmlNode(getXmlNode(item, 'SellersItemIdentification'), 'ID'));
    const buyersId = getXmlVal(getXmlNode(getXmlNode(item, 'BuyersItemIdentification'), 'ID'));
    const standardId = getXmlVal(getXmlNode(getXmlNode(item, 'StandardItemIdentification'), 'ID'));
    const itemCode = sellersId || buyersId || standardId || '';
    const itemBarcode = standardId || sellersId || buyersId || '';

    const unitObj = getXmlNode(line, 'InvoicedQuantity');
    const qty = parseXmlNumber(unitObj, 1) || 1;
    const unit = mapUblUnit(unitObj?.['@_unitCode']);

    let netPrice = parseXmlNumber(getXmlNode(getXmlNode(line, 'Price'), 'PriceAmount'), 0);
    if (!netPrice && qty > 0) {
      const lineExtAmt = parseXmlNumber(getXmlNode(line, 'LineExtensionAmount'), 0);
      if (lineExtAmt > 0) {
        netPrice = lineExtAmt / qty;
      }
    }

    let taxRate = 0;
    const lineTaxTotals = toArray(getXmlNode(line, 'TaxTotal'));
    for (const ltt of lineTaxTotals) {
      const taxSubtotals = toArray(getXmlNode(ltt, 'TaxSubtotal'));
      for (const sub of taxSubtotals) {
        const cat = getXmlNode(sub, 'TaxCategory');
        const scheme = getXmlNode(cat, 'TaxScheme');
        const tCode = getXmlVal(getXmlNode(scheme, 'TaxTypeCode')).trim();
        if (tCode === '0059') continue;
        const exCode = getXmlVal(getXmlNode(cat, 'TaxExemptionReasonCode'));
        const exReason = getXmlVal(getXmlNode(cat, 'TaxExemptionReason'));
        if (exCode && !exemptionCode) exemptionCode = exCode;
        if (exReason && !exemptionReason) exemptionReason = exReason;

        const percent = parseXmlNumber(getXmlNode(cat, 'Percent'), NaN);
        const directPercent = parseXmlNumber(getXmlNode(sub, 'Percent'), NaN);
        const resolved = Number.isFinite(percent) ? percent : directPercent;
        if (Number.isFinite(resolved) && resolved >= 0) {
          taxRate = resolved;
          if (resolved > 0) break;
        }
      }
      if (taxRate > 0) break;
    }

    let discountAmount = 0;
    let discountRate = 0;
    const allowances = toArray(getXmlNode(line, 'AllowanceCharge'));
    for (const ac of allowances) {
      const chargeInd = getXmlVal(getXmlNode(ac, 'ChargeIndicator')).toLowerCase();
      if (chargeInd === 'false' || chargeInd === '0') {
        const amt = parseXmlNumber(getXmlNode(ac, 'Amount'), 0);
        if (amt > 0) discountAmount += amt;
        const mult = parseXmlNumber(getXmlNode(ac, 'MultiplierFactorNumeric'), 0);
        if (mult > 0) {
          discountRate = mult <= 1 ? Number((mult * 100).toFixed(4)) : Number(mult.toFixed(4));
        }
      }
    }
    if (!discountRate && discountAmount > 0 && netPrice > 0 && qty > 0) {
      discountRate = Number(((discountAmount / (netPrice * qty)) * 100).toFixed(4));
    }

    const matchedProduct = (existingProducts || []).find((p: any) =>
      (sellersId && (String(p.code || '') === sellersId || String(p.barcode || '') === sellersId)) ||
      (buyersId && (String(p.code || '') === buyersId || String(p.barcode || '') === buyersId)) ||
      (standardId && (String(p.code || '') === standardId || String(p.barcode || '') === standardId)) ||
      (name && p.name && String(p.name).trim().toLowerCase() === name.trim().toLowerCase())
    );

    const taxInclusivePrice = Number((netPrice * (1 + taxRate / 100)).toFixed(4));

    return {
      productId: matchedProduct?.id,
      code: itemCode,
      barcode: itemBarcode,
      productName: name,
      name,
      quantity: qty,
      unit,
      unitPrice: Number(netPrice.toFixed(4)),
      netPrice: Number(netPrice.toFixed(4)),
      price: Number.isFinite(taxInclusivePrice) ? taxInclusivePrice : 0,
      taxRate,
      discountRate: Number(discountRate.toFixed(2)),
      discountAmount: Number(discountAmount.toFixed(2)),
    };
  });

  const finalAmount = payableAmount || taxInclusiveAmount || 0;
  const payableTaxTotal = Math.max(0, Number((taxTotal - withholdingAmount).toFixed(2)));

  return {
    id: invId,
    uuid,
    orderId,
    note,
    currency,
    exchangeRate,
    customerName: counterparty.name,
    customerTaxNumber: direction === 'outgoing' ? counterparty.taxNumber : undefined,
    customerTaxOffice: direction === 'outgoing' ? counterparty.taxOffice : undefined,
    customerAddress: direction === 'outgoing' ? counterparty.address : undefined,
    customerCity: direction === 'outgoing' ? counterparty.city : undefined,
    customerDistrict: direction === 'outgoing' ? counterparty.district : undefined,
    customerPostalZone: direction === 'outgoing' ? counterparty.postalZone : undefined,
    customerPhone: direction === 'outgoing' ? counterparty.phone : undefined,
    customerEmail: direction === 'outgoing' ? counterparty.email : undefined,
    supplierName: supplierInfo.name,
    supplierTaxNumber: supplierInfo.taxNumber,
    supplierTaxOffice: supplierInfo.taxOffice,
    supplierAddress: supplierInfo.address,
    supplierCity: supplierInfo.city,
    supplierDistrict: supplierInfo.district,
    supplierPostalZone: supplierInfo.postalZone,
    supplierPhone: supplierInfo.phone,
    supplierEmail: supplierInfo.email,
    supplierFax: supplierInfo.fax,
    supplierWebsite: supplierInfo.website,
    supplierMersisNo: supplierInfo.mersisNo,
    supplierTicaretSicilNo: supplierInfo.ticaretSicilNo,
    amount: finalAmount,
    type: resolvedChannelType,
    scenario: resolvedScenario,
    invoiceType: rawInvoiceType,
    date: issueDate,
    dueDate,
    status: 'Onaylandı',
    isProcessed: false,
    xmlContent: xmlText,
    items: parsedItems,
    subTotal: taxExclusiveAmount,
    taxTotal,
    payableTaxTotal,
    withholdingAmount: withholdingAmount > 0 ? withholdingAmount : undefined,
    withholdingCode: withholdingCode || undefined,
    withholdingRate: withholdingRate > 0 ? withholdingRate : undefined,
    accommodationTaxAmount: accommodationTaxAmount > 0 ? Number(accommodationTaxAmount.toFixed(2)) : undefined,
    accommodationTaxRate: accommodationTaxRate > 0 ? accommodationTaxRate : undefined,
    returnInvoiceNumber: returnInvoiceNumber || undefined,
    returnInvoiceDate: returnInvoiceDate || undefined,
    exceptionCode: (rawInvoiceType === 'ISTISNA' || rawInvoiceType === 'YATIRIMTESVIK') ? (exemptionCode || undefined) : undefined,
    exceptionReason: (rawInvoiceType === 'ISTISNA' || rawInvoiceType === 'YATIRIMTESVIK') ? (exemptionReason || undefined) : undefined,
    exportRegisteredCode: rawInvoiceType === 'IHRACKAYITLI' ? (exemptionCode || undefined) : undefined,
    specialBaseCode: rawInvoiceType === 'OZELMATRAH' ? (exemptionCode || undefined) : undefined,
    total: finalAmount,
  };
};

export const EFatura: React.FC = () => {
  const store = useAppStore();
  const currentUser = store.users.find(u => String(u.id) === String(localStorage.getItem('esila_user_id'))) || store.users[0];
  const canView = hasPermission(currentUser, 'efatura', 'view');
  const canCreate = hasPermission(currentUser, 'efatura', 'create');
  const canEdit = hasPermission(currentUser, 'efatura', 'edit');
  const canDelete = hasPermission(currentUser, 'efatura', 'delete');

  const [activeTab, setActiveTab] = useState<"Taslak" | "Giden" | "Gelen" | "Kuyruk" | "Rapor" | "Şablon">(
    "Taslak",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewInvoice, setPreviewInvoice] = useState<any>(null);
  const [isLoadingPreviewLines, setIsLoadingPreviewLines] = useState(false);
  const [editInvoice, setEditInvoice] = useState<any>(null);
  const [printType, setPrintType] = useState<'A4' | '80mm' | 'XML'>('A4');

  const invoices = store.eInvoices || [];

  const [isQuerying, setIsQuerying] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);

  const defaultEndDate = new Date().toISOString().slice(0, 10);
  const defaultStartDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [syncStartDate, setSyncStartDate] = useState(defaultStartDate);
  const [syncEndDate, setSyncEndDate] = useState(defaultEndDate);
  const [isSyncingInbox, setIsSyncingInbox] = useState(false);
  const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
  const [isSendingId, setIsSendingId] = useState<string | null>(null);
  const [isBulkSending, setIsBulkSending] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [creditInfo, setCreditInfo] = useState<{ remainCredit: number; totalCredit: number } | null>(null);
  const [isLoadingCredit, setIsLoadingCredit] = useState(false);

  const [isTaxpayerModalOpen, setIsTaxpayerModalOpen] = useState(false);
  const [taxpayerVknInput, setTaxpayerVknInput] = useState("");
  const [isCheckingTaxpayer, setIsCheckingTaxpayer] = useState(false);
  const [taxpayerResult, setTaxpayerResult] = useState<any>(null);

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualModalSeed, setManualModalSeed] = useState<ManualEFaturaInitialSeed | null>(null);
  const [isBulkOrderModalOpen, setIsBulkOrderModalOpen] = useState(false);

  const uninvoicedOrdersCount = useMemo(() => {
    const invoicedOrderIds = new Set<string>();
    for (const inv of invoices) {
      if (!inv || inv.type === "Gelen Fatura") continue;
      const st = String(inv.status || "").toLowerCase();
      if (st.includes("iptal") || st.includes("cancel")) continue;
      if (inv.orderId) invoicedOrderIds.add(String(inv.orderId));
    }
    return (store.orders || []).filter(
      (o) => o && o.status !== OrderStatus.CANCELLED && !invoicedOrderIds.has(String(o.id)),
    ).length;
  }, [store.orders, invoices]);

  const [cancelModalInvoice, setCancelModalInvoice] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState("Müşteri talebi ile iptal");
  const [isCancelling, setIsCancelling] = useState(false);

  const [deleteModalInvoice, setDeleteModalInvoice] = useState<any>(null);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);

  const [appResponseModal, setAppResponseModal] = useState<{ invoice: any; responseCode: 'KABUL' | 'RED' } | null>(null);
  const [appResponseReason, setAppResponseReason] = useState("");
  const [isSendingAppResponse, setIsSendingAppResponse] = useState(false);

  const persistInvoiceRecord = async (updatedInv: any, oldId?: string) => {
    try {
      await apiFetch("/api/e_invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedInv),
      });
      if (oldId && String(oldId) !== String(updatedInv.id)) {
        await apiFetch(`/api/e_invoices/${encodeURIComponent(String(oldId))}`, {
          method: "DELETE",
        }).catch(() => {});
      }
      invalidateApiCache();
    } catch (err) {
      console.error("Fatura DB kayıt hatası:", err);
    }
  };

  const [aliasInfo, setAliasInfo] = useState<{
    gbAliases: string[];
    pkAliases: string[];
    defaultGbAlias: string;
    defaultPkAlias: string;
  }>({
    gbAliases: store.settings.efatura_gb_alias ? [store.settings.efatura_gb_alias] : [],
    pkAliases: store.settings.efatura_pk_alias ? [store.settings.efatura_pk_alias] : [],
    defaultGbAlias: store.settings.efatura_gb_alias || "",
    defaultPkAlias: store.settings.efatura_pk_alias || "",
  });
  const [isSyncingAliases, setIsSyncingAliases] = useState(false);

  const syncAliasesIntoStore = (data: any, overwrite = false) => {
    const gbList: string[] = Array.isArray(data.gbAliases) ? data.gbAliases : [];
    const pkList: string[] = Array.isArray(data.pkAliases) ? data.pkAliases : [];
    const resolvedGb = overwrite
      ? (data.defaultGbAlias || gbList[0] || store.settings.efatura_gb_alias || "")
      : (store.settings.efatura_gb_alias || data.savedGbAlias || data.defaultGbAlias || gbList[0] || "");
    const resolvedPk = overwrite
      ? (data.defaultPkAlias || pkList[0] || store.settings.efatura_pk_alias || "")
      : (store.settings.efatura_pk_alias || data.savedPkAlias || data.defaultPkAlias || pkList[0] || "");

    if (gbList.length > 0 || pkList.length > 0 || resolvedGb || resolvedPk) {
      setAliasInfo((prev) => ({
        gbAliases: gbList.length > 0 ? gbList : (resolvedGb ? [resolvedGb] : prev.gbAliases),
        pkAliases: pkList.length > 0 ? pkList : (resolvedPk ? [resolvedPk] : prev.pkAliases),
        defaultGbAlias: resolvedGb || prev.defaultGbAlias,
        defaultPkAlias: resolvedPk || prev.defaultPkAlias,
      }));
    }

    const curEf = String(store.settings.prefix_efatura || "").trim().toUpperCase();
    const curEa = String(store.settings.prefix_earsiv || "").trim().toUpperCase();
    const isPlaceholderEf = !curEf || curEf === "ESL" || curEf === "FAT";
    const isPlaceholderEa = !curEa || curEa === "EAR" || curEa === "ARS";
    const portalEf = String(data.defaultEfaturaPrefix || data.savedEfaturaPrefix || "").trim().toUpperCase();
    const portalEa = String(data.defaultEarsivPrefix || data.savedEarsivPrefix || "").trim().toUpperCase();

    const nextEf = overwrite ? (portalEf || curEf) : (isPlaceholderEf && portalEf ? portalEf : curEf || portalEf);
    const nextEa = overwrite ? (portalEa || curEa) : (isPlaceholderEa && portalEa ? portalEa : curEa || portalEa);

    const patch: Record<string, any> = {};
    if (resolvedGb && resolvedGb !== (store.settings.efatura_gb_alias || "")) patch.efatura_gb_alias = resolvedGb;
    if (resolvedPk && resolvedPk !== (store.settings.efatura_pk_alias || "")) patch.efatura_pk_alias = resolvedPk;
    if (nextEf && nextEf !== curEf) patch.prefix_efatura = nextEf;
    if (nextEa && nextEa !== curEa) patch.prefix_earsiv = nextEa;
    if (Number.isFinite(Number(data.defaultEfaturaNextSeq)) && Number(data.defaultEfaturaNextSeq) > 0) {
      patch.next_efatura_id = Number(data.defaultEfaturaNextSeq);
    }
    if (Number.isFinite(Number(data.defaultEarsivNextSeq)) && Number(data.defaultEarsivNextSeq) > 0) {
      patch.next_earsiv_id = Number(data.defaultEarsivNextSeq);
    }

    if (store.setSettings && Object.keys(patch).length > 0) {
      store.setSettings((prev) => ({
        ...prev,
        ...patch,
      }));
    }
  };

  const getKolayCredsBody = () => ({
    username: store.settings.efatura_username || "",
    password: store.settings.efatura_password || "",
    apiKey: store.settings.efatura_apikey || "",
  });

  const handleSyncOwnAliases = async (silent = false) => {
    if (!store.settings.efatura_username) {
      if (!silent) toast.error("Esila Efatura bilgileri eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.");
      return;
    }
    setIsSyncingAliases(true);
    try {
      const credsBody = getKolayCredsBody();
      const [aliasRes, prefixRes] = await Promise.all([
        apiFetch("/api/kolayentegrasyon/aliases", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...credsBody, autoSave: true, overwrite: !silent }),
        }),
        apiFetch("/api/kolayentegrasyon/prefixes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...credsBody, autoSave: true, overwrite: !silent }),
        }),
      ]);
      const [aliasData, prefixData] = await Promise.all([aliasRes.json(), prefixRes.json()]);
      if (aliasData.success || prefixData.success) {
        syncAliasesIntoStore({ ...aliasData, ...prefixData }, !silent);
        if (!silent) {
          toast.success(
            `Web servisten güncellendi (GB: ${(aliasData.gbAliases || []).length}, PK: ${(aliasData.pkAliases || []).length}, Seri: ${prefixData.defaultEfaturaPrefix || "-"}/${prefixData.defaultEarsivPrefix || "-"})`
          );
        }
      } else if (!silent) {
        toast.error(aliasData.error || prefixData.error || "GB / PK ve seri bilgileri çekilemedi.");
      }
    } catch (err: any) {
      if (!silent) toast.error("Web servis sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsSyncingAliases(false);
    }
  };

  const handleLoadCredit = async (silent = false) => {
    if (!store.settings.efatura_username) {
      if (!silent) toast.error("Esila Efatura bilgileri eksik. Ayarlar > E-Fatura sekmesinden tanımlayınız.");
      return;
    }
    setIsLoadingCredit(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(getKolayCredsBody()),
      });
      const data = await res.json();
      if (data.success) {
        setCreditInfo({
          remainCredit: Number(data.remainCredit) || 0,
          totalCredit: Number(data.totalCredit) || 0,
        });
        syncAliasesIntoStore(data, false);
        if (!silent) toast.success(`Kalan Kontör: ${Number(data.remainCredit || 0).toLocaleString("tr-TR")}`);
      } else if (!silent) {
        toast.error(data.error || "Kontör bilgisi alınamadı.");
      }
    } catch (err: any) {
      if (!silent) toast.error("Esila Efatura bağlantı hatası: " + (err?.message || ""));
    } finally {
      setIsLoadingCredit(false);
    }
  };

  useEffect(() => {
    if (store.settings.efatura_username && creditInfo === null && !isLoadingCredit) {
      handleLoadCredit(true);
    }
  }, [store.settings.efatura_username]);

  const handleCheckTaxpayer = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanVkn = taxpayerVknInput.replace(/\D/g, "");
    if (cleanVkn.length !== 10 && cleanVkn.length !== 11) {
      toast.error("Lütfen 10 haneli VKN veya 11 haneli TCKN giriniz.");
      return;
    }
    setIsCheckingTaxpayer(true);
    setTaxpayerResult(null);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/check-taxpayer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...getKolayCredsBody(), vkn: cleanVkn }),
      });
      const data = await res.json();
      if (data.success) {
        setTaxpayerResult(data);
      } else {
        toast.error(data.error || "Mükellef sorgulanamadı.");
      }
    } catch (err: any) {
      toast.error("Sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsCheckingTaxpayer(false);
    }
  };

  const [outboxStatusFilter, setOutboxStatusFilter] = useState<'Tümü' | 'Bekleyen' | 'Onaylandı' | 'Reddedildi' | 'Hatalı'>('Tümü');
  const [singleQueryInput, setSingleQueryInput] = useState("");
  const [singleQueryChannel, setSingleQueryChannel] = useState<"E-Fatura" | "E-Arşiv">("E-Fatura");
  const [isSingleQuerying, setIsSingleQuerying] = useState(false);
  const [singleQueryResult, setSingleQueryResult] = useState<any>(null);
  const [queryingInvoiceId, setQueryingInvoiceId] = useState<string | null>(null);
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [lastQuerySummary, setLastQuerySummary] = useState<{
    checkedAt: string;
    totalQueried: number;
    updatedCount: number;
    approvedCount: number;
    pendingCount: number;
    rejectedCount: number;
    errorCount: number;
    notFoundCount: number;
    issues: Array<{ id: string; message: string }>;
  } | null>(null);

  const [queueJobs, setQueueJobs] = useState<any[]>([]);
  const [queueStats, setQueueStats] = useState({
    total: 0,
    pending: 0,
    processing: 0,
    retryWait: 0,
    completed: 0,
    failed: 0,
  });
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);
  const [isEnqueuing, setIsEnqueuing] = useState(false);
  const [isProcessingQueue, setIsProcessingQueue] = useState(false);
  const prevCompletedRef = React.useRef<number>(0);

  const refreshEInvoicesFromDb = async () => {
    try {
      invalidateApiCache();
      const res = await apiFetch("/api/e_invoices");
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          store.hydrateEInvoices(list);
        }
      }
    } catch {
      // ignore refresh error
    }
  };

  const loadQueue = async (silent = true) => {
    if (!silent) setIsLoadingQueue(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue");
      const data = await res.json();
      if (data.success) {
        setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
        const nextStats = data.stats || {
          total: 0,
          pending: 0,
          processing: 0,
          retryWait: 0,
          completed: 0,
          failed: 0,
        };
        setQueueStats(nextStats);
        if (nextStats.completed > prevCompletedRef.current) {
          refreshEInvoicesFromDb();
        }
        prevCompletedRef.current = nextStats.completed;
      }
    } catch {
      // ignore polling error
    } finally {
      if (!silent) setIsLoadingQueue(false);
    }
  };

  useEffect(() => {
    loadQueue(true);
  }, []);

  useEffect(() => {
    const hasActive = queueStats.pending > 0 || queueStats.processing > 0 || queueStats.retryWait > 0;
    if (!hasActive && activeTab !== "Kuyruk") return;
    const timer = window.setInterval(() => {
      loadQueue(true);
    }, hasActive ? 4000 : 12000);
    return () => window.clearInterval(timer);
  }, [activeTab, queueStats.pending, queueStats.processing, queueStats.retryWait]);

  const handleToggleAutoQueue = (enabled: boolean) => {
    if (store.setSettings) {
      store.setSettings({
        ...store.settings,
        efatura_auto_queue: enabled,
      });
    }
    toast.success(
      enabled
        ? "Otomatik kuyruğa alma açıldı. Bekleyen taslak faturalar arka planda otomatik gönderilecektir."
        : "Otomatik kuyruğa alma kapatıldı."
    );
    if (enabled) {
      handleEnqueueAllDrafts(true);
    }
  };

  const resolveInvoiceCustomerPayload = (inv: any, order?: any) => {
    const matched = store.customers?.find(
      (c) =>
        (inv.customerId && String(c.id) === String(inv.customerId)) ||
        (order?.customerId && String(c.id) === String(order.customerId)) ||
        c.name === inv.customerName ||
        c.companyName === inv.customerName
    );
    if (matched) {
      return {
        ...matched,
        taxNumber: matched.taxNumber || inv.customerTaxNumber || "",
        taxOffice: matched.taxOffice || inv.customerTaxOffice || "",
        pkAlias: inv.destinationUrn || (matched as any).pkAlias || "",
      };
    }
    return {
      name: inv.customerName,
      companyName: inv.customerName,
      taxNumber: inv.customerTaxNumber || "",
      taxOffice: inv.customerTaxOffice || "",
      address: inv.customerAddress || "Merkez",
      city: inv.customerCity || "İstanbul",
      district: inv.customerDistrict || "Merkez",
      email: inv.customerEmail || "",
      phone: inv.customerPhone || "",
      pkAlias: inv.destinationUrn || "",
    };
  };

  const buildQueueEntryForInvoice = (inv: any) => {
    const order = store.orders?.find((o) => o.id === inv.orderId);
    const customer = resolveInvoiceCustomerPayload(inv, order);
    const invoiceItems =
      Array.isArray(inv.items) && inv.items.length > 0 ? inv.items : order?.items || [];
    return {
      invoice: inv,
      customer,
      items: invoiceItems,
      autoDetectChannel: true,
      maxAttempts: 3,
    };
  };

  const getInvoicePassiveBlockReason = (inv: any): string | null => {
    const order = store.orders?.find((o) => o.id === inv.orderId);
    const customer = store.customers?.find(
      (c) => c.id === inv.customerId || c.id === order?.customerId || c.name === inv.customerName || c.companyName === inv.customerName
    );
    if (customer && !isCustomerActive(customer)) {
      return `${customer.companyName || customer.name}: ${PASSIVE_CUSTOMER_MESSAGE}`;
    }
    const invoiceItems =
      Array.isArray(inv.items) && inv.items.length > 0 ? inv.items : order?.items || [];
    const passiveProducts = findPassiveProducts(
      invoiceItems.map((it: any) => it?.productId),
      store.products || []
    );
    if (passiveProducts.length > 0) {
      return `Pasif ürünler faturalandırılamaz: ${passiveProducts.map((p) => p.name).join(", ")}`;
    }
    return null;
  };

  const handleEnqueueInvoices = async (targetInvoices: any[], switchToQueue = false) => {
    const allDrafts = targetInvoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (allDrafts.length === 0) {
      toast.error("Kuyruğa alınacak bekleyen taslak fatura bulunamadı.");
      return;
    }
    const blockedReasons: string[] = [];
    const drafts = allDrafts.filter((inv) => {
      const reason = getInvoicePassiveBlockReason(inv);
      if (reason) {
        blockedReasons.push(reason);
        return false;
      }
      return true;
    });
    if (drafts.length === 0) {
      toast.error(blockedReasons[0] || "Pasif cari veya pasif ürün içeren faturalar gönderilemez.");
      return;
    }
    if (blockedReasons.length > 0) {
      toast.error(`${blockedReasons.length} adet fatura pasif cari/ürün içerdiği için atlandı.`);
    }
    if (!store.settings.efatura_username) {
      toast.error("Esila Efatura bilgileri eksik. Lütfen Ayarlar > E-Fatura sekmesinden tanımlayınız.");
      return;
    }
    setIsEnqueuing(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/enqueue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          items: drafts.map(buildQueueEntryForInvoice),
          processNow: true,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Faturalar kuyruğa alınamadı.");
        return;
      }
      setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
      if (data.stats) setQueueStats(data.stats);
      toast.success(
        `${data.enqueuedCount} adet fatura gönderim kuyruğuna alındı.${data.skippedCount > 0 ? ` (${data.skippedCount} zaten sırada)` : ""}`
      );
      setSelectedIds([]);
      if (switchToQueue) setActiveTab("Kuyruk");
    } catch (err: any) {
      toast.error("Kuyruğa alma hatası: " + (err?.message || ""));
    } finally {
      setIsEnqueuing(false);
    }
  };

  const handleEnqueueAllDrafts = async (silentIfEmpty = false) => {
    const allDrafts = invoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (allDrafts.length === 0) {
      if (!silentIfEmpty) toast.error("Kuyruğa alınacak taslak fatura bulunmuyor.");
      return;
    }
    await handleEnqueueInvoices(allDrafts, !silentIfEmpty);
  };

  const handleProcessQueueNow = async () => {
    setIsProcessingQueue(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Kuyruk çalıştırılamadı.");
        return;
      }
      setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
      if (data.stats) setQueueStats(data.stats);
      await refreshEInvoicesFromDb();
      toast.success(
        data.processed > 0
          ? `Kuyruk işlendi: ${data.succeeded} gönderildi, ${data.failed} tekrar/hatalı.`
          : "Şu an gönderime hazır bekleyen kayıt bulunmuyor."
      );
      if (data.succeeded > 0) handleLoadCredit(true);
    } catch (err: any) {
      toast.error("Kuyruk işleme hatası: " + (err?.message || ""));
    } finally {
      setIsProcessingQueue(false);
    }
  };

  const handleRetryQueue = async (jobId?: string) => {
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(jobId ? { jobId } : {}),
      });
      const data = await res.json();
      if (data.success) {
        setQueueJobs(Array.isArray(data.jobs) ? data.jobs : []);
        if (data.stats) setQueueStats(data.stats);
        toast.success(`${data.retriedCount || 0} kayıt yeniden gönderim sırasına alındı.`);
      } else {
        toast.error(data.error || "Yeniden deneme başlatılamadı.");
      }
    } catch (err: any) {
      toast.error("Yeniden deneme hatası: " + (err?.message || ""));
    }
  };

  const handleRemoveQueueJob = async (jobId: string) => {
    try {
      const res = await apiFetch(`/api/kolayentegrasyon/queue/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.jobs) setQueueJobs(data.jobs);
      if (data.stats) setQueueStats(data.stats);
      toast.success("Kayıt kuyruktan kaldırıldı.");
    } catch {
      toast.error("Kayıt kaldırılamadı.");
    }
  };

  const handleClearCompletedQueue = async () => {
    try {
      const res = await apiFetch("/api/kolayentegrasyon/queue/clear-completed", {
        method: "POST",
      });
      const data = await res.json();
      if (data.jobs) setQueueJobs(data.jobs);
      if (data.stats) setQueueStats(data.stats);
      toast.success(`${data.clearedCount || 0} tamamlanan kayıt temizlendi.`);
    } catch {
      toast.error("Tamamlananlar temizlenemedi.");
    }
  };

  const activeQueueCount = queueStats.pending + queueStats.processing + queueStats.retryWait;
  const draftCount = invoices.filter((inv) => inv.status === "Taslak" && inv.type !== "Gelen Fatura").length;

  useEffect(() => {
    setSelectedIds([]);
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "Giden" && !hasQueried && store.settings.efatura_username) {
      setHasQueried(true);
      const needsQuery = invoices.filter((inv) => inv.type !== "Gelen Fatura" && ["Gönderildi", "Bekliyor"].includes(inv.status));
      if (needsQuery.length > 0) {
        handleQueryStatus(true, "pending");
      }
    }
  }, [activeTab, invoices, hasQueried, store.settings.efatura_username]);

  useEffect(() => {
    if (!autoPollEnabled || activeTab !== "Giden" || !store.settings.efatura_username) return;
    const timer = window.setInterval(() => {
      handleQueryStatus(true, "pending");
    }, 60000);
    return () => window.clearInterval(timer);
  }, [autoPollEnabled, activeTab, store.settings.efatura_username, invoices]);

  const handleQueryStatus = async (silent = false, mode: "pending" | "all" | "selected" = "pending") => {
    let targetList: any[] = [];
    if (mode === "selected" || (mode === "pending" && selectedIds.length > 0 && activeTab === "Giden")) {
      targetList = invoices.filter((inv) => selectedIds.includes(inv.id) && inv.type !== "Gelen Fatura" && inv.status !== "Taslak");
    } else if (mode === "all") {
      targetList = invoices.filter((inv) => inv.type !== "Gelen Fatura" && inv.status !== "Taslak");
    } else {
      targetList = invoices.filter((inv) => inv.type !== "Gelen Fatura" && ["Gönderildi", "Bekliyor"].includes(inv.status));
    }

    if (targetList.length === 0) {
      if (!silent) {
        toast.error(
          mode === "all"
            ? "Sorgulanacak giden fatura bulunmamaktadır."
            : "GİB'de bekleyen giden fatura bulunmamaktadır. Tümünü kontrol etmek için 'Tümünü Sorgula' butonunu kullanabilirsiniz."
        );
      }
      return;
    }

    setIsQuerying(true);
    try {
      const allResults: any[] = [];
      for (let i = 0; i < targetList.length; i += 50) {
        const chunk = targetList.slice(i, i + 50);
        const res = await apiFetch("/api/kolayentegrasyon/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...getKolayCredsBody(),
            invoices: chunk.map((inv: any) => ({
              id: inv.id,
              documentId: inv.id,
              uuid: inv.uuid,
              type: inv.type,
              scenario: inv.scenario,
              direction: "outbox",
            })),
          }),
        });
        const data = await res.json();
        if (!data.success) {
          if (!silent) toast.error(data.error || "GİB durum sorgulaması başarısız oldu.");
          return;
        }
        if (Array.isArray(data.results)) {
          allResults.push(...data.results);
        }
      }

      const resultMap = new Map<string, any>();
      for (const r of allResults) {
        if (r.id) resultMap.set(String(r.id), r);
        if (r.uuid) resultMap.set(String(r.uuid), r);
      }

      let updatedCount = 0;
      let approvedCount = 0;
      let pendingCount = 0;
      let rejectedCount = 0;
      let errorCount = 0;
      let notFoundCount = 0;
      const issues: Array<{ id: string; message: string }> = [];

      const updatedInvoices = await Promise.all(
        invoices.map(async (inv: any) => {
          const matched = resultMap.get(String(inv.id)) || (inv.uuid ? resultMap.get(String(inv.uuid)) : null);
          if (!matched) return inv;

          if (!matched.success) {
            notFoundCount++;
            if (matched.error) {
              issues.push({ id: inv.id, message: matched.error });
            }
            return inv;
          }

          updatedCount++;
          const resolvedStatus = matched.status || inv.status;
          if (resolvedStatus === "Onaylandı") approvedCount++;
          else if (resolvedStatus === "Reddedildi") {
            rejectedCount++;
            issues.push({ id: inv.id, message: matched.stateExplanation || matched.cause || "Reddedildi / İptal" });
          } else if (resolvedStatus === "Hatalı") {
            errorCount++;
            issues.push({ id: inv.id, message: matched.stateExplanation || matched.cause || "GİB Hatalı" });
          } else {
            pendingCount++;
          }

          const nextInv = {
            ...inv,
            status: resolvedStatus,
            uuid: matched.documentUUID || inv.uuid,
            gibStatusCode: matched.stateCode || inv.gibStatusCode,
            gibStatusExplanation: matched.stateExplanation || matched.cause || inv.gibStatusExplanation,
            envelopeUUID: matched.envelopeUUID || inv.envelopeUUID,
            responseCode: matched.responseCode || inv.responseCode,
          };
          await persistInvoiceRecord(nextInv);
          return nextInv;
        })
      );

      store.hydrateEInvoices(updatedInvoices);
      setLastQuerySummary({
        checkedAt: new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        totalQueried: targetList.length,
        updatedCount,
        approvedCount,
        pendingCount,
        rejectedCount,
        errorCount,
        notFoundCount,
        issues: issues.slice(0, 6),
      });

      if (!silent) {
        toast.success(`${updatedCount} / ${targetList.length} faturanın güncel GİB durumu güncellendi.`);
      }
    } catch (err: any) {
      if (!silent) toast.error("GİB durum sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsQuerying(false);
    }
  };

  const handleQuerySingleInvoice = async (inv: any) => {
    setQueryingInvoiceId(inv.id);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          invoices: [
            {
              id: inv.id,
              documentId: inv.id,
              uuid: inv.uuid,
              type: inv.type,
              scenario: inv.scenario,
              direction: "outbox",
            },
          ],
        }),
      });
      const data = await res.json();
      const matched = data?.results?.[0];
      if (!data.success || !matched || !matched.success) {
        toast.error(matched?.error || data?.error || "Belge durumu Esila Efatura'da bulunamadı.");
        return;
      }

      const nextInv = {
        ...inv,
        status: matched.status || inv.status,
        uuid: matched.documentUUID || inv.uuid,
        gibStatusCode: matched.stateCode || inv.gibStatusCode,
        gibStatusExplanation: matched.stateExplanation || matched.cause || inv.gibStatusExplanation,
        envelopeUUID: matched.envelopeUUID || inv.envelopeUUID,
        responseCode: matched.responseCode || inv.responseCode,
      };
      await persistInvoiceRecord(nextInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === inv.id ? nextInv : i)));
      toast.success(
        `${inv.id} güncellendi: ${nextInv.status}${nextInv.gibStatusCode ? ` [${nextInv.gibStatusCode}]` : ""}`
      );
    } catch (err: any) {
      toast.error("Durum sorgulama hatası: " + (err?.message || ""));
    } finally {
      setQueryingInvoiceId(null);
    }
  };

  const handleManualStatusLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = singleQueryInput.trim();
    if (!raw) {
      toast.error("Lütfen sorgulanacak Belge No veya UUID (ETTN) giriniz.");
      return;
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
    const localMatch: any = invoices.find(
      (i: any) => String(i.id).toLowerCase() === raw.toLowerCase() || (i.uuid && String(i.uuid).toLowerCase() === raw.toLowerCase())
    );
    const resolvedChannel =
      localMatch
        ? String(localMatch.type || "").toLowerCase().includes("arşiv") ||
          String(localMatch.type || "").toLowerCase().includes("arsiv") ||
          localMatch.scenario === "EARSIVFATURA"
          ? "E-Arşiv"
          : "E-Fatura"
        : singleQueryChannel;

    setIsSingleQuerying(true);
    setSingleQueryResult(null);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          invoices: [
            {
              id: isUuid ? localMatch?.id : raw,
              documentId: isUuid ? localMatch?.id : raw,
              uuid: isUuid ? raw : localMatch?.uuid,
              channel: resolvedChannel,
              direction: "outbox",
            },
          ],
        }),
      });
      const data = await res.json();
      const matched = data?.results?.[0];
      if (!data.success || !matched) {
        toast.error(data?.error || "Sorgulama başarısız oldu.");
        return;
      }

      setSingleQueryResult({ ...matched, channel: resolvedChannel, localMatched: Boolean(localMatch) });

      if (matched.success && localMatch) {
        const nextInv = {
          ...localMatch,
          status: matched.status || localMatch.status,
          uuid: matched.documentUUID || localMatch.uuid,
          gibStatusCode: matched.stateCode || localMatch.gibStatusCode,
          gibStatusExplanation: matched.stateExplanation || matched.cause || localMatch.gibStatusExplanation,
          envelopeUUID: matched.envelopeUUID || localMatch.envelopeUUID,
          responseCode: matched.responseCode || localMatch.responseCode,
        };
        await persistInvoiceRecord(nextInv);
        store.hydrateEInvoices(invoices.map((i: any) => (i.id === localMatch.id ? nextInv : i)));
        toast.success(`Kayıtlı fatura (${localMatch.id}) güncel GİB durumuyla güncellendi.`);
      } else if (!matched.success) {
        toast.error(matched.error || "Belge Esila Efatura üzerinde bulunamadı.");
      }
    } catch (err: any) {
      toast.error("Belge sorgulama hatası: " + (err?.message || ""));
    } finally {
      setIsSingleQuerying(false);
    }
  };

  const handleSyncInboxFromKolay = async () => {
    setIsSyncingInbox(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          startDate: syncStartDate,
          endDate: syncEndDate,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Gelen e-faturalar çekilemedi.");
        return;
      }

      const docs = Array.isArray(data.documents) ? data.documents : [];
      if (docs.length === 0) {
        toast.success("Seçilen tarih aralığında gelen e-fatura bulunamadı.");
        return;
      }

      const existingById = new Map<string, any>();
      const existingByUuid = new Map<string, any>();
      for (const inv of invoices) {
        if (inv.id) existingById.set(String(inv.id), inv);
        if ((inv as any).uuid) existingByUuid.set(String((inv as any).uuid), inv);
      }

      const newlyParsed: any[] = [];
      const enrichedExisting: any[] = [];
      let skippedCount = 0;

      for (const doc of docs) {
        const docId = String(doc.documentID || "");
        const docUuid = String(doc.documentUUID || "");
        const existingInv = (docId && existingById.get(docId)) || (docUuid && existingByUuid.get(docUuid));

        let parsed: any = null;
        if (doc.xmlContent && String(doc.xmlContent).includes("Invoice")) {
          try {
            parsed = parseUblXmlToInvoice(doc.xmlContent, store.products || [], 'incoming');
          } catch (e) {
            console.error("KolayEntegrasyon gelen XML parse hatası:", e);
          }
        }

        const resolvedSupplierName =
          (parsed?.supplierName && parsed.supplierName !== "Bilinmeyen Satıcı" ? parsed.supplierName : "") ||
          doc.supplierName ||
          doc.sourceTitle ||
          parsed?.customerName ||
          "Bilinmeyen Satıcı";
        const resolvedSupplierTaxNumber = parsed?.supplierTaxNumber || doc.supplierTaxNumber || doc.sourceId || "";
        const resolvedSupplierTaxOffice = parsed?.supplierTaxOffice || doc.supplierTaxOffice || "";
        const resolvedSupplierAddress = parsed?.supplierAddress || doc.supplierAddress || "";
        const resolvedSupplierCity = parsed?.supplierCity || doc.supplierCity || "";
        const resolvedSupplierDistrict = parsed?.supplierDistrict || doc.supplierDistrict || "";
        const resolvedSupplierPostalZone = parsed?.supplierPostalZone || doc.supplierPostalZone || "";
        const resolvedSupplierPhone = parsed?.supplierPhone || doc.supplierPhone || "";
        const resolvedSupplierEmail = parsed?.supplierEmail || doc.supplierEmail || "";
        const resolvedSupplierFax = parsed?.supplierFax || doc.supplierFax || "";
        const resolvedSupplierWebsite = parsed?.supplierWebsite || doc.supplierWebsite || "";
        const resolvedSupplierMersisNo = parsed?.supplierMersisNo || doc.supplierMersisNo || "";
        const resolvedSupplierTicaretSicilNo = parsed?.supplierTicaretSicilNo || doc.supplierTicaretSicilNo || "";
        const resolvedItems =
          Array.isArray(parsed?.items) && parsed.items.length > 0
            ? parsed.items
            : Array.isArray(doc.items) && doc.items.length > 0
              ? doc.items
              : [];

        if (existingInv) {
          const needsEnrich =
            (!existingInv.supplierTaxNumber && resolvedSupplierTaxNumber) ||
            (!existingInv.supplierTaxOffice && resolvedSupplierTaxOffice) ||
            (!existingInv.supplierAddress && resolvedSupplierAddress) ||
            (!existingInv.supplierCity && resolvedSupplierCity) ||
            (!existingInv.supplierDistrict && resolvedSupplierDistrict) ||
            (!existingInv.supplierPhone && resolvedSupplierPhone) ||
            (!existingInv.supplierEmail && resolvedSupplierEmail) ||
            (!existingInv.xmlContent && doc.xmlContent) ||
            ((!Array.isArray(existingInv.items) || existingInv.items.length === 0) && resolvedItems.length > 0);
          if (needsEnrich) {
            const updatedExisting = {
              ...existingInv,
              customerName:
                existingInv.customerName && existingInv.customerName !== "Bilinmeyen Satıcı"
                  ? existingInv.customerName
                  : resolvedSupplierName,
              supplierName: existingInv.supplierName || resolvedSupplierName,
              supplierTaxNumber: existingInv.supplierTaxNumber || resolvedSupplierTaxNumber,
              supplierTaxOffice: existingInv.supplierTaxOffice || resolvedSupplierTaxOffice,
              supplierAddress: existingInv.supplierAddress || resolvedSupplierAddress,
              supplierCity: existingInv.supplierCity || resolvedSupplierCity,
              supplierDistrict: existingInv.supplierDistrict || resolvedSupplierDistrict,
              supplierPostalZone: existingInv.supplierPostalZone || resolvedSupplierPostalZone,
              supplierPhone: existingInv.supplierPhone || resolvedSupplierPhone,
              supplierEmail: existingInv.supplierEmail || resolvedSupplierEmail,
              supplierFax: existingInv.supplierFax || resolvedSupplierFax,
              supplierWebsite: existingInv.supplierWebsite || resolvedSupplierWebsite,
              supplierMersisNo: existingInv.supplierMersisNo || resolvedSupplierMersisNo,
              supplierTicaretSicilNo: existingInv.supplierTicaretSicilNo || resolvedSupplierTicaretSicilNo,
              sourceUrn: existingInv.sourceUrn || doc.sourceUrn || "",
              xmlContent: existingInv.xmlContent || doc.xmlContent || "",
              items:
                Array.isArray(existingInv.items) && existingInv.items.length > 0
                  ? existingInv.items
                  : resolvedItems,
            };
            enrichedExisting.push(updatedExisting);
          } else {
            skippedCount++;
          }
          continue;
        }

        if (parsed) {
          parsed.id = docId || parsed.id;
          parsed.uuid = docUuid || parsed.uuid;
          parsed.envelopeUUID = doc.envelopeUUID || "";
          parsed.sourceUrn = doc.sourceUrn || "";
          parsed.customerName = resolvedSupplierName;
          parsed.supplierName = resolvedSupplierName;
          parsed.supplierTaxNumber = resolvedSupplierTaxNumber;
          parsed.supplierTaxOffice = resolvedSupplierTaxOffice;
          parsed.supplierAddress = resolvedSupplierAddress;
          parsed.supplierCity = resolvedSupplierCity;
          parsed.supplierDistrict = resolvedSupplierDistrict;
          parsed.supplierPostalZone = resolvedSupplierPostalZone;
          parsed.supplierPhone = resolvedSupplierPhone;
          parsed.supplierEmail = resolvedSupplierEmail;
          parsed.supplierFax = resolvedSupplierFax;
          parsed.supplierWebsite = resolvedSupplierWebsite;
          parsed.supplierMersisNo = resolvedSupplierMersisNo;
          parsed.supplierTicaretSicilNo = resolvedSupplierTicaretSicilNo;
          if (resolvedItems.length > 0) parsed.items = resolvedItems;
          parsed.gibStatusCode = doc.stateCode || "";
          parsed.gibStatusExplanation = doc.stateExplanation || "";
          parsed.responseCode = doc.responseCode || "";
          parsed.status = doc.status || "Onaylandı";
          newlyParsed.push(parsed);
        } else {
          newlyParsed.push({
            id: docId || `GELEN-${Date.now()}`,
            uuid: docUuid,
            envelopeUUID: doc.envelopeUUID || "",
            sourceUrn: doc.sourceUrn || "",
            customerName: resolvedSupplierName,
            supplierName: resolvedSupplierName,
            supplierTaxNumber: resolvedSupplierTaxNumber,
            supplierTaxOffice: resolvedSupplierTaxOffice,
            supplierAddress: resolvedSupplierAddress,
            supplierCity: resolvedSupplierCity,
            supplierDistrict: resolvedSupplierDistrict,
            supplierPostalZone: resolvedSupplierPostalZone,
            supplierPhone: resolvedSupplierPhone,
            supplierEmail: resolvedSupplierEmail,
            supplierFax: resolvedSupplierFax,
            supplierWebsite: resolvedSupplierWebsite,
            supplierMersisNo: resolvedSupplierMersisNo,
            supplierTicaretSicilNo: resolvedSupplierTicaretSicilNo,
            amount: Number(doc.amount) || 0,
            subTotal: Number(doc.subTotal) || 0,
            taxTotal: Number(doc.taxTotal) || 0,
            total: Number(doc.amount) || 0,
            currency: doc.currency || "TRY",
            exchangeRate: Number(doc.exchangeRate) || 1,
            type: "Gelen Fatura",
            scenario: doc.profile || "TEMELFATURA",
            invoiceType: doc.invoiceType || "SATIS",
            date: doc.issueDate || new Date().toISOString().slice(0, 10),
            note: doc.notes || "",
            notes: doc.notes || "",
            status: doc.status || "Onaylandı",
            gibStatusCode: doc.stateCode || "",
            gibStatusExplanation: doc.stateExplanation || "",
            responseCode: doc.responseCode || "",
            isProcessed: false,
            xmlContent: doc.xmlContent || "",
            items: resolvedItems,
          });
        }
      }

      if (enrichedExisting.length > 0) {
        const enrichedMap = new Map(enrichedExisting.map((x) => [String(x.id), x]));
        store.hydrateEInvoices(
          (store.eInvoices || []).map((x: any) => enrichedMap.get(String(x.id)) || x)
        );
        for (const item of enrichedExisting) {
          void persistInvoiceRecord(item);
        }
      }

      if (newlyParsed.length > 0) {
        setPendingIncomingInvoices(newlyParsed);
        toast.success(
          `${newlyParsed.length} yeni gelen fatura çekildi.${
            enrichedExisting.length > 0 ? ` (${enrichedExisting.length} mevcut faturanın cari bilgileri tamamlandı)` : ""
          }${skippedCount > 0 ? ` (${skippedCount} mevcut fatura atlandı)` : ""}`
        );
      } else if (enrichedExisting.length > 0) {
        toast.success(`${enrichedExisting.length} mevcut gelen faturanın ünvan, VKN/TC, e-posta ve adres bilgileri güncellendi.`);
      } else {
        toast.success(`Tüm faturalar (${skippedCount} adet) sistemde zaten güncel.`);
      }
    } catch (err: any) {
      toast.error("Gelen fatura senkronizasyon hatası: " + (err?.message || ""));
    } finally {
      setIsSyncingInbox(false);
    }
  };

  const handleSyncOutboxFromKolay = async () => {
    setIsSyncingOutbox(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/outbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          startDate: syncStartDate,
          endDate: syncEndDate,
          channel: "ALL",
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Giden faturalar portaldaki kayıtlardan çekilemedi.");
        return;
      }

      const docs = Array.isArray(data.documents) ? data.documents : [];
      if (docs.length === 0) {
        toast.success("Seçilen tarih aralığında giden e-fatura / e-arşiv bulunamadı.");
        return;
      }

      let addedCount = 0;
      let updatedCount = 0;
      const mergedList = [...invoices];

      for (const doc of docs) {
        const docId = String(doc.documentID || "");
        const docUuid = String(doc.documentUUID || "");
        const existingIdx = mergedList.findIndex(
          (i: any) =>
            (docId && String(i.id) === docId) ||
            (docUuid && String(i.uuid || "") === docUuid)
        );

        const invoiceTypeLabel = doc.channel === "E-Arşiv" ? "E-Arşiv Fatura" : "E-Fatura";

        let parsed: any = null;
        if (doc.xmlContent && doc.xmlContent.includes("Invoice")) {
          try {
            parsed = parseUblXmlToInvoice(doc.xmlContent, store.products || [], 'outgoing');
          } catch (e) {
            console.error("KolayEntegrasyon giden XML parse hatası:", e);
          }
        }

        const resolvedItems =
          Array.isArray(parsed?.items) && parsed.items.length > 0
            ? parsed.items
            : Array.isArray(doc.items) && doc.items.length > 0
              ? doc.items
              : [];

        const resolvedScenario =
          parsed?.scenario ||
          doc.profile ||
          (doc.channel === "E-Arşiv" ? "EARSIVFATURA" : "TICARIFATURA");

        if (existingIdx >= 0) {
          const prev: any = mergedList[existingIdx];
          const prevHasItems = Array.isArray(prev.items) && prev.items.length > 0;
          const updated = {
            ...prev,
            uuid: docUuid || prev.uuid,
            status: doc.status || prev.status,
            gibStatusCode: doc.stateCode || prev.gibStatusCode,
            gibStatusExplanation: doc.stateExplanation || prev.gibStatusExplanation,
            envelopeUUID: doc.envelopeUUID || prev.envelopeUUID,
            responseCode: doc.responseCode || prev.responseCode,
            destinationUrn: doc.destinationUrn || prev.destinationUrn,
            scenario: prev.scenario || resolvedScenario,
            invoiceType: prev.invoiceType || parsed?.invoiceType || doc.invoiceType || "SATIS",
            subTotal: Number(prev.subTotal) > 0 ? prev.subTotal : (Number(parsed?.subTotal) || Number(doc.subTotal) || 0),
            taxTotal: Number(prev.taxTotal) > 0 ? prev.taxTotal : (Number(parsed?.taxTotal) || Number(doc.taxTotal) || 0),
            currency: prev.currency || parsed?.currency || doc.currency || "TRY",
            exchangeRate: Number(prev.exchangeRate) > 0 ? prev.exchangeRate : (Number(parsed?.exchangeRate) || Number(doc.exchangeRate) || 1),
            xmlContent: prev.xmlContent || doc.xmlContent || "",
            items: prevHasItems ? prev.items : resolvedItems,
            note: prev.note || parsed?.note || doc.notes || "",
            notes: prev.notes || parsed?.note || doc.notes || "",
            customerTaxNumber: prev.customerTaxNumber || parsed?.customerTaxNumber || doc.destinationId || "",
            customerTaxOffice: prev.customerTaxOffice || parsed?.customerTaxOffice || doc.customerTaxOffice || "",
            customerAddress: prev.customerAddress || parsed?.customerAddress || doc.customerAddress || "",
            customerCity: prev.customerCity || parsed?.customerCity || doc.customerCity || "",
            customerDistrict: prev.customerDistrict || parsed?.customerDistrict || doc.customerDistrict || "",
            customerPhone: prev.customerPhone || parsed?.customerPhone || doc.customerPhone || "",
            customerEmail: prev.customerEmail || parsed?.customerEmail || doc.customerEmail || "",
            exceptionCode: prev.exceptionCode || parsed?.exceptionCode || doc.exemptionCode || "",
            exceptionReason: prev.exceptionReason || parsed?.exceptionReason || doc.exemptionReason || "",
          };
          mergedList[existingIdx] = updated;
          await persistInvoiceRecord(updated);
          updatedCount++;
        } else {
          const resolvedAmount = Number(doc.amount) || Number(parsed?.amount) || 0;
          const created: any = {
            id: docId || docUuid || `GIDEN-${Date.now()}`,
            uuid: docUuid,
            orderId: parsed?.orderId || "",
            customerName: doc.destinationTitle || parsed?.customerName || doc.destinationId || "Müşteri",
            customerTaxNumber: parsed?.customerTaxNumber || doc.destinationId || "",
            customerTaxOffice: parsed?.customerTaxOffice || doc.customerTaxOffice || "",
            customerAddress: parsed?.customerAddress || doc.customerAddress || "",
            customerCity: parsed?.customerCity || doc.customerCity || "",
            customerDistrict: parsed?.customerDistrict || doc.customerDistrict || "",
            customerPhone: parsed?.customerPhone || doc.customerPhone || "",
            customerEmail: parsed?.customerEmail || doc.customerEmail || "",
            amount: resolvedAmount,
            subTotal: Number(parsed?.subTotal) || Number(doc.subTotal) || 0,
            taxTotal: Number(parsed?.taxTotal) || Number(doc.taxTotal) || 0,
            total: resolvedAmount,
            currency: parsed?.currency || doc.currency || "TRY",
            exchangeRate: Number(parsed?.exchangeRate) || Number(doc.exchangeRate) || 1,
            type: invoiceTypeLabel,
            scenario: resolvedScenario,
            invoiceType: parsed?.invoiceType || doc.invoiceType || "SATIS",
            exceptionCode: parsed?.exceptionCode || doc.exemptionCode || "",
            exceptionReason: parsed?.exceptionReason || doc.exemptionReason || "",
            withholdingCode: parsed?.withholdingCode || "",
            withholdingRate: parsed?.withholdingRate || "",
            withholdingAmount: parsed?.withholdingAmount || 0,
            date: doc.issueDate || parsed?.date || new Date().toISOString().slice(0, 10),
            status: doc.status || "Gönderildi",
            gibStatusCode: doc.stateCode || "",
            gibStatusExplanation: doc.stateExplanation || "",
            envelopeUUID: doc.envelopeUUID || "",
            destinationUrn: doc.destinationUrn || "",
            responseCode: doc.responseCode || "",
            note: parsed?.note || doc.notes || "",
            notes: parsed?.note || doc.notes || "",
            xmlContent: doc.xmlContent || "",
            items: resolvedItems,
          };
          mergedList.unshift(created);
          await persistInvoiceRecord(created);
          addedCount++;
        }
      }

      store.hydrateEInvoices(mergedList);
      toast.success(`Portal senkronizasyonu tamamlandı: ${addedCount} yeni, ${updatedCount} güncellenen fatura.`);
    } catch (err: any) {
      toast.error("Giden fatura senkronizasyon hatası: " + (err?.message || ""));
    } finally {
      setIsSyncingOutbox(false);
    }
  };

  const openInvoicePreview = async (inv: any) => {
    setPreviewInvoice(inv);
    if (!inv) return;

    const direction: 'incoming' | 'outgoing' = inv.type === 'Gelen Fatura' ? 'incoming' : 'outgoing';
    const hasItems = Array.isArray(inv.items) && inv.items.length > 0;
    const linkedOrder = inv.orderId
      ? store.orders?.find((o) => String(o.id) === String(inv.orderId))
      : undefined;
    const hasOrderItems = Array.isArray(linkedOrder?.items) && linkedOrder.items.length > 0;
    const missingIncomingSupplierMeta =
      direction === 'incoming' &&
      (!inv.supplierTaxNumber || !inv.supplierTaxOffice || !inv.supplierAddress || !inv.supplierEmail || !inv.supplierPhone);

    if ((hasItems || hasOrderItems) && !missingIncomingSupplierMeta) return;

    const buildEnrichedFromParsed = (baseInv: any, parsed: any, remoteParsed: any, xmlText: string, hydratedItems: any[]) => ({
      ...baseInv,
      xmlContent: xmlText || baseInv.xmlContent || '',
      items: hydratedItems.length > 0 ? hydratedItems : baseInv.items || [],
      subTotal: Number(baseInv.subTotal) > 0 ? baseInv.subTotal : (parsed?.subTotal || remoteParsed?.subTotal || 0),
      taxTotal: Number(baseInv.taxTotal) > 0 ? baseInv.taxTotal : (parsed?.taxTotal || remoteParsed?.taxTotal || 0),
      scenario: baseInv.scenario || parsed?.scenario || remoteParsed?.profile || baseInv.scenario,
      invoiceType: baseInv.invoiceType || parsed?.invoiceType || remoteParsed?.invoiceType || baseInv.invoiceType,
      note: baseInv.note || parsed?.note || remoteParsed?.notes || '',
      notes: baseInv.notes || parsed?.note || remoteParsed?.notes || '',
      customerName:
        baseInv.customerName && baseInv.customerName !== 'Bilinmeyen Satıcı' && baseInv.customerName !== 'Bilinmeyen Alıcı'
          ? baseInv.customerName
          : direction === 'incoming'
            ? (parsed?.supplierName || remoteParsed?.supplierName || baseInv.customerName || '')
            : (parsed?.customerName || remoteParsed?.customerName || baseInv.customerName || ''),
      customerTaxNumber: baseInv.customerTaxNumber || parsed?.customerTaxNumber || remoteParsed?.customerTaxNumber || '',
      customerTaxOffice: baseInv.customerTaxOffice || parsed?.customerTaxOffice || remoteParsed?.customerTaxOffice || '',
      customerAddress: baseInv.customerAddress || parsed?.customerAddress || remoteParsed?.customerAddress || '',
      customerCity: baseInv.customerCity || parsed?.customerCity || remoteParsed?.customerCity || '',
      customerDistrict: baseInv.customerDistrict || parsed?.customerDistrict || remoteParsed?.customerDistrict || '',
      customerPhone: baseInv.customerPhone || parsed?.customerPhone || remoteParsed?.customerPhone || '',
      customerEmail: baseInv.customerEmail || parsed?.customerEmail || remoteParsed?.customerEmail || '',
      supplierName: baseInv.supplierName || parsed?.supplierName || remoteParsed?.supplierName || (direction === 'incoming' ? baseInv.customerName : '') || '',
      supplierTaxNumber: baseInv.supplierTaxNumber || parsed?.supplierTaxNumber || remoteParsed?.supplierTaxNumber || '',
      supplierTaxOffice: baseInv.supplierTaxOffice || parsed?.supplierTaxOffice || remoteParsed?.supplierTaxOffice || '',
      supplierAddress: baseInv.supplierAddress || parsed?.supplierAddress || remoteParsed?.supplierAddress || '',
      supplierCity: baseInv.supplierCity || parsed?.supplierCity || remoteParsed?.supplierCity || '',
      supplierDistrict: baseInv.supplierDistrict || parsed?.supplierDistrict || remoteParsed?.supplierDistrict || '',
      supplierPostalZone: baseInv.supplierPostalZone || parsed?.supplierPostalZone || remoteParsed?.supplierPostalZone || '',
      supplierPhone: baseInv.supplierPhone || parsed?.supplierPhone || remoteParsed?.supplierPhone || '',
      supplierEmail: baseInv.supplierEmail || parsed?.supplierEmail || remoteParsed?.supplierEmail || '',
      supplierFax: baseInv.supplierFax || parsed?.supplierFax || remoteParsed?.supplierFax || '',
      supplierWebsite: baseInv.supplierWebsite || parsed?.supplierWebsite || remoteParsed?.supplierWebsite || '',
      supplierMersisNo: baseInv.supplierMersisNo || parsed?.supplierMersisNo || remoteParsed?.supplierMersisNo || '',
      supplierTicaretSicilNo: baseInv.supplierTicaretSicilNo || parsed?.supplierTicaretSicilNo || remoteParsed?.supplierTicaretSicilNo || '',
    });

    // 1. If XML is already saved on the invoice, parse its lines & supplier details right away
    if (inv.xmlContent && String(inv.xmlContent).includes('Invoice')) {
      try {
        const parsed = parseUblXmlToInvoice(inv.xmlContent, store.products || [], direction);
        if (parsed && ((parsed.items && parsed.items.length > 0) || parsed.supplierAddress || parsed.supplierEmail || parsed.supplierTaxNumber)) {
          const enriched = buildEnrichedFromParsed(inv, parsed, null, inv.xmlContent, parsed.items || []);
          setPreviewInvoice((curr: any) => (curr && String(curr.id) === String(inv.id) ? enriched : curr));
          store.hydrateEInvoices((store.eInvoices || []).map((x: any) => (String(x.id) === String(inv.id) ? enriched : x)));
          void persistInvoiceRecord(enriched);
          return;
        }
      } catch {}
    }

    // 2. Otherwise, auto-fetch official UBL XML from KolayEntegrasyon for non-draft synced invoices
    if (
      inv.status === 'Taslak' ||
      (!inv.uuid && !inv.id) ||
      !store.settings.efatura_username ||
      !store.settings.efatura_password
    ) {
      return;
    }

    setIsLoadingPreviewLines(true);
    try {
      const isIncoming = inv.type === 'Gelen Fatura';
      const isEArchive =
        !isIncoming &&
        (String(inv.type || '').toLowerCase().includes('arşiv') ||
          String(inv.type || '').toLowerCase().includes('arsiv') ||
          inv.scenario === 'EARSIVFATURA');

      const res = await apiFetch('/api/kolayentegrasyon/document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          channel: isEArchive ? 'E-Arşiv' : 'E-Fatura',
          direction: isIncoming ? 'inbox' : 'outbox',
          uuid: inv.uuid || undefined,
          documentId: inv.id || undefined,
          format: 'XML',
        }),
      });
      const data = await res.json();
      const xmlText = data?.content?.xmlText || '';
      let parsed: any = null;
      if (xmlText && xmlText.includes('Invoice')) {
        try {
          parsed = parseUblXmlToInvoice(xmlText, store.products || [], direction);
        } catch {}
      }
      const hydratedItems =
        Array.isArray(parsed?.items) && parsed.items.length > 0
          ? parsed.items
          : Array.isArray(data?.items) && data.items.length > 0
            ? data.items
            : [];

      if (hydratedItems.length > 0 || xmlText || data?.parsed) {
        const enriched = buildEnrichedFromParsed(inv, parsed, data?.parsed, xmlText, hydratedItems);
        setPreviewInvoice((curr: any) => (curr && String(curr.id) === String(inv.id) ? enriched : curr));
        store.hydrateEInvoices((store.eInvoices || []).map((x: any) => (String(x.id) === String(inv.id) ? enriched : x)));
        void persistInvoiceRecord(enriched);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setIsLoadingPreviewLines(false);
    }
  };

  const handleSyncAllFromKolay = async () => {
    await handleSyncOutboxFromKolay();
    await handleSyncInboxFromKolay();
  };

  const handleDownloadOfficialDoc = async (inv: any, format: "PDF" | "XML") => {
    setDownloadingId(`${inv.id}-${format}`);
    try {
      const isIncoming = inv.type === "Gelen Fatura";
      const isEArchive =
        !isIncoming &&
        (String(inv.type || "").toLowerCase().includes("arşiv") ||
          String(inv.type || "").toLowerCase().includes("arsiv") ||
          inv.scenario === "EARSIVFATURA");

      const res = await apiFetch("/api/kolayentegrasyon/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          channel: isEArchive ? "E-Arşiv" : "E-Fatura",
          direction: isIncoming ? "inbox" : "outbox",
          uuid: inv.uuid || "",
          documentId: inv.id,
          format,
        }),
      });
      const data = await res.json();
      if (!data.success || !data.content) {
        toast.error(data.error || `Resmi ${format} belgesi entegratörden alınamadı.`);
        return;
      }

      let blob: Blob;
      const ext = format === "PDF" ? "pdf" : "xml";
      if (format === "PDF" && data.content.base64) {
        const binaryStr = window.atob(String(data.content.base64).replace(/\s+/g, ""));
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: "application/pdf" });
      } else if (data.content.xmlText) {
        blob = new Blob([data.content.xmlText], { type: "application/xml;charset=utf-8" });
      } else if (data.content.base64) {
        const binaryStr = window.atob(String(data.content.base64).replace(/\s+/g, ""));
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        blob = new Blob([bytes], { type: "application/octet-stream" });
      } else {
        toast.error("Belge içeriği boş döndü.");
        return;
      }

      const safeFileBase = String(inv.id || "fatura").replace(/[^a-zA-Z0-9._-]/g, "_");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeFileBase}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Resmi GİB ${format} belgesi indirildi.`);
    } catch (err: any) {
      toast.error(`Belge indirme hatası: ${err?.message || ""}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmCancelInvoice = async () => {
    if (!cancelModalInvoice) return;
    if (!cancelModalInvoice.uuid) {
      toast.error("Bu faturanın GİB UUID (ETTN) bilgisi bulunmadığı için portal üzerinden iptal edilemez.");
      return;
    }
    setIsCancelling(true);
    try {
      const isEArchive =
        String(cancelModalInvoice.type || "").toLowerCase().includes("arşiv") ||
        String(cancelModalInvoice.type || "").toLowerCase().includes("arsiv") ||
        cancelModalInvoice.scenario === "EARSIVFATURA";

      const res = await apiFetch("/api/kolayentegrasyon/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          channel: isEArchive ? "E-Arşiv" : "E-Fatura",
          uuid: cancelModalInvoice.uuid,
          cancelReason: cancelReason.trim() || "Müşteri talebi ile iptal",
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Fatura iptal edilemedi.");
        return;
      }

      const updatedInv = {
        ...cancelModalInvoice,
        status: "Reddedildi",
        gibStatusExplanation: data.explanation || `İptal edildi: ${cancelReason}`,
      };
      await persistInvoiceRecord(updatedInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === cancelModalInvoice.id ? updatedInv : i)));
      toast.success(data.explanation || "Fatura Esila Efatura üzerinde iptal edildi.");
      setCancelModalInvoice(null);
      setCancelReason("Müşteri talebi ile iptal");
    } catch (err: any) {
      toast.error("İptal işlemi hatası: " + (err?.message || ""));
    } finally {
      setIsCancelling(false);
    }
  };

  const handleConfirmAppResponse = async () => {
    if (!appResponseModal) return;
    const { invoice, responseCode } = appResponseModal;
    if (!invoice.uuid) {
      toast.error("Bu gelen faturanın GİB UUID (ETTN) bilgisi eksik.");
      return;
    }
    setIsSendingAppResponse(true);
    try {
      const res = await apiFetch("/api/kolayentegrasyon/app-response", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...getKolayCredsBody(),
          uuid: invoice.uuid,
          responseCode,
          responseExplanation:
            appResponseReason.trim() ||
            (responseCode === "KABUL" ? "Fatura kabul edildi." : "Fatura reddedildi."),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Uygulama yanıtı gönderilemedi.");
        return;
      }

      const updatedInv = {
        ...invoice,
        responseCode,
        status: responseCode === "RED" ? "Reddedildi" : "Onaylandı",
        gibStatusExplanation: data.explanation || `Ticari yanıt: ${responseCode}`,
      };
      await persistInvoiceRecord(updatedInv);
      store.hydrateEInvoices(invoices.map((i: any) => (i.id === invoice.id ? updatedInv : i)));
      toast.success(data.explanation || `Ticari fatura yanıtı (${responseCode}) GİB'e iletildi.`);
      setAppResponseModal(null);
      setAppResponseReason("");
    } catch (err: any) {
      toast.error("Uygulama yanıtı hatası: " + (err?.message || ""));
    } finally {
      setIsSendingAppResponse(false);
    }
  };


  const handleDeleteInvoice = (inv: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteModalInvoice(inv);
  };

  const handleConfirmDeleteInvoice = async () => {
    const inv = deleteModalInvoice;
    if (!inv || isDeletingInvoice) return;

    setIsDeletingInvoice(true);
    try {
      const res = await apiFetch(`/api/e_invoices/${encodeURIComponent(String(inv.id))}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Fatura veritabanından silinemedi.");
      }

      const isIncomingProcessed = inv.type === "Gelen Fatura" && inv.isProcessed;
      if (isIncomingProcessed) {
        const transactionToRemove = store.transactions?.find((t) =>
          t.description?.includes(`(${inv.id})`),
        );
        const amountToRevert = Number(inv.total) || Number(inv.amount) || 0;

        if (store.transactions && store.setTransactions) {
          store.setTransactions((prev: any) =>
            (prev || []).filter((t: any) => !t.description?.includes(`(${inv.id})`)),
          );

          if (transactionToRemove && store.customers && store.setCustomers) {
            store.setCustomers((prev: any) =>
              (prev || []).map((c: any) =>
                c.id === transactionToRemove.customerId
                  ? { ...c, balance: (Number(c.balance) || 0) + amountToRevert }
                  : c,
              ),
            );
          }
        }

        if (store.reminderNotes && store.setReminderNotes) {
          store.setReminderNotes(
            store.reminderNotes.filter((r) => r.relatedId !== inv.id),
          );
        }

        const invItems = Array.isArray(inv.items) ? inv.items : [];
        const invWhName = inv.warehouseName || "Gelen Fatura";
        if (store.products && store.setProducts && invItems.length > 0) {
          const currentProducts = [...store.products];
          invItems.forEach((item: any) => {
            const qty = Number(item.quantity) || 1;
            const existingProductIndex = currentProducts.findIndex(
              (p) =>
                (item.productId && p.id === item.productId) ||
                (item.code && (p.code === item.code || p.barcode === item.code)) ||
                (p.name &&
                  item.productName &&
                  p.name.trim().toLowerCase() === item.productName.trim().toLowerCase()),
            );
            if (existingProductIndex >= 0) {
              const p = currentProducts[existingProductIndex];
              const whStocks = Array.isArray(p.warehouseStocks)
                ? p.warehouseStocks.map((ws: any) =>
                    ws.warehouseId === invWhName
                      ? { ...ws, stock: Math.max(0, (Number(ws.stock) || 0) - qty) }
                      : ws,
                  )
                : [];
              const newTotalStock =
                whStocks.length > 0
                  ? whStocks.reduce((sum: number, ws: any) => sum + (Number(ws.stock) || 0), 0)
                  : Math.max(0, (Number(p.stock) || 0) - qty);
              currentProducts[existingProductIndex] = {
                ...p,
                stock: newTotalStock,
                warehouseStocks: whStocks,
              };
            }
          });
          store.setProducts(currentProducts);
        }
      }

      invalidateApiCache();
      setSelectedIds((prev) => prev.filter((id) => String(id) !== String(inv.id)));
      if (previewInvoice && String(previewInvoice.id) === String(inv.id)) {
        setPreviewInvoice(null);
      }
      if (editInvoice && String(editInvoice.id) === String(inv.id)) {
        setEditInvoice(null);
      }
      store.hydrateEInvoices(
        (store.eInvoices || []).filter((i) => String(i.id) !== String(inv.id)),
      );
      setDeleteModalInvoice(null);
      toast.success(`${inv.id} numaralı fatura silindi.`);
    } catch (err: any) {
      toast.error(err?.message || "Fatura silinirken bir hata oluştu.");
    } finally {
      setIsDeletingInvoice(false);
    }
  };

  const [pendingIncomingInvoices, setPendingIncomingInvoices] = useState<any[]>([]);
  const [incomingFilter, setIncomingFilter] = useState<'Tümü' | 'İşlendi' | 'İşlenmedi'>('Tümü');
  const [targetWarehouseName, setTargetWarehouseName] = useState<string>('Gelen Fatura');
  const [isProcessingIncoming, setIsProcessingIncoming] = useState<boolean>(false);

  const [pendingOutgoingInvoices, setPendingOutgoingInvoices] = useState<any[]>([]);
  const [isProcessingOutgoingXml, setIsProcessingOutgoingXml] = useState<boolean>(false);
  const [outgoingImportStatus, setOutgoingImportStatus] = useState<'Onaylandı' | 'Gönderildi' | 'Taslak'>('Onaylandı');
  const [outgoingImportCreateCustomers, setOutgoingImportCreateCustomers] = useState<boolean>(true);
  const [outgoingImportPostBalance, setOutgoingImportPostBalance] = useState<boolean>(false);

  const outboxInvoices = invoices.filter((inv) => inv.status !== "Taslak" && inv.type !== "Gelen Fatura");
  const outboxStats = {
    total: outboxInvoices.length,
    pending: outboxInvoices.filter((i) => i.status === "Gönderildi" || i.status === "Bekliyor").length,
    approved: outboxInvoices.filter((i) => i.status === "Onaylandı").length,
    rejected: outboxInvoices.filter((i) => i.status === "Reddedildi").length,
    error: outboxInvoices.filter((i) => i.status === "Hatalı").length,
  };

  const [dateSortOrder, setDateSortOrder] = useState<"desc" | "asc">("desc");

  const getInvoiceSortTimestamp = (inv: any): number => {
    const raw = inv?.date || inv?.issueDate || inv?.createdAt || inv?.updatedAt;
    if (!raw) return 0;
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
    const str = String(raw).trim();
    if (!str) return 0;
    // Handle Turkish DD.MM.YYYY or DD/MM/YYYY format
    const trMatch = str.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (trMatch) {
      const day = Number(trMatch[1]);
      const month = Number(trMatch[2]) - 1;
      const year = Number(trMatch[3]);
      const hour = Number(trMatch[4] || 0);
      const min = Number(trMatch[5] || 0);
      const sec = Number(trMatch[6] || 0);
      const ts = new Date(year, month, day, hour, min, sec).getTime();
      if (Number.isFinite(ts)) return ts;
    }
    const parsed = Date.parse(str);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const filtered = invoices
    .filter((inv) => {
      if (activeTab === "Taslak") return inv.status === "Taslak" && inv.type !== "Gelen Fatura";
      if (activeTab === "Giden") {
        if (inv.status === "Taslak" || inv.type === "Gelen Fatura") return false;
        if (outboxStatusFilter === "Bekleyen") return inv.status === "Gönderildi" || inv.status === "Bekliyor";
        if (outboxStatusFilter === "Onaylandı") return inv.status === "Onaylandı";
        if (outboxStatusFilter === "Reddedildi") return inv.status === "Reddedildi";
        if (outboxStatusFilter === "Hatalı") return inv.status === "Hatalı";
        return true;
      }
      if (activeTab === "Gelen") {
        if (inv.type !== "Gelen Fatura") return false;
        if (incomingFilter === 'İşlendi') return !!inv.isProcessed;
        if (incomingFilter === 'İşlenmedi') return !inv.isProcessed;
        return true;
      }
      return true;
    })
    .sort((a, b) => {
      const dir = dateSortOrder === "desc" ? -1 : 1;
      const diff = getInvoiceSortTimestamp(a) - getInvoiceSortTimestamp(b);
      if (diff !== 0) return diff * dir;
      const metaA = Date.parse(String((a as any).updatedAt || (a as any).createdAt || "")) || 0;
      const metaB = Date.parse(String((b as any).updatedAt || (b as any).createdAt || "")) || 0;
      if (metaA !== metaB) return (metaA - metaB) * dir;
      return String(a.id || "").localeCompare(String(b.id || ""), "tr", { numeric: true }) * dir;
    });

  const handleXmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files: File[] = Array.from(e.target.files || []);
    if (!files.length) return;

    const parsedInvoices: any[] = [];

    for (const file of files) {
      try {
        const xmlText = await file.text();
        const parsed = parseUblXmlToInvoice(xmlText, store.products || []);
        if (parsed) {
          parsedInvoices.push(parsed);
        }
      } catch (err) {
        console.error('XML ayrıştırma hatası:', err);
      }
    }

    if (parsedInvoices.length > 0) {
      setPendingIncomingInvoices(parsedInvoices);
    } else {
      toast.error('Geçerli bir e-Fatura formatında XML dosyası bulunamadı.');
    }
    e.target.value = '';
  };

  const handleOutgoingXmlUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (!files.length) return;

    const parsedInvoices: any[] = [];
    for (const file of files) {
      try {
        const xmlText = await file.text();
        const parsed = parseUblXmlToInvoice(xmlText, store.products || [], 'outgoing');
        if (parsed) {
          parsedInvoices.push(parsed);
        }
      } catch (err) {
        console.error('Giden XML ayrıştırma hatası:', err);
      }
    }

    if (parsedInvoices.length > 0) {
      setOutgoingImportStatus('Onaylandı');
      setPendingOutgoingInvoices(parsedInvoices);
    } else {
      toast.error('Geçerli bir UBL-TR e-Fatura / e-Arşiv XML dosyası bulunamadı.');
    }
    e.target.value = '';
  };

  const handleConfirmOutgoingXmlImport = async () => {
    if (pendingOutgoingInvoices.length === 0) return;

    setIsProcessingOutgoingXml(true);
    const loadingToast = toast.loading('Giden XML faturaları içe aktarılıyor...');

    try {
      const existingInvoices = [...(store.eInvoices || [])];
      const existingIds = new Set(existingInvoices.map((i: any) => String(i.id)));
      const existingUuids = new Set(
        existingInvoices.map((i: any) => String(i.uuid || '').trim()).filter(Boolean)
      );

      const toAdd = pendingOutgoingInvoices.filter((inv) => {
        const idExists = existingIds.has(String(inv.id));
        const uuidExists = inv.uuid && existingUuids.has(String(inv.uuid).trim());
        return !idExists && !uuidExists;
      });

      const skippedCount = pendingOutgoingInvoices.length - toAdd.length;
      if (toAdd.length === 0) {
        toast.dismiss(loadingToast);
        toast.error('Seçili XML faturalarının tamamı sistemde zaten kayıtlı.');
        setPendingOutgoingInvoices([]);
        return;
      }

      let workingCustomers: any[] = [...(store.customers || [])];
      let workingTransactions: any[] = [...(store.transactions || [])];
      let customersMutated = false;
      let transactionsMutated = false;
      let createdCustomersCount = 0;

      if (outgoingImportCreateCustomers || outgoingImportPostBalance) {
        try {
          invalidateApiCache('/api/customers');
          const custRes = await apiFetch('/api/customers');
          if (custRes.ok) {
            const freshCust = await custRes.json();
            if (Array.isArray(freshCust)) {
              workingCustomers = freshCust.map((c: any) => ({ ...c, balance: Number(c.balance) || 0 }));
            }
          }
        } catch {
          // fallback to current store customers
        }
      }

      const savedInvoices: any[] = [];

      for (let idx = 0; idx < toAdd.length; idx++) {
        const rawInv = toAdd[idx];
        const isEArsiv = rawInv.type === 'E-Arşiv Fatura';
        const invToSave: any = {
          ...rawInv,
          type: isEArsiv ? 'E-Arşiv Fatura' : 'E-Fatura',
          scenario: isEArsiv ? 'EARSIVFATURA' : (rawInv.scenario || 'TICARIFATURA'),
          status: outgoingImportStatus,
          gibStatusExplanation:
            outgoingImportStatus === 'Onaylandı'
              ? 'XML ile Giden Kutusuna içe aktarıldı.'
              : outgoingImportStatus === 'Gönderildi'
              ? 'XML ile içe aktarıldı (Gönderildi).'
              : 'XML ile taslak olarak içe aktarıldı.',
        };

        const rawAmount = Number(invToSave.total) || Number(invToSave.amount) || 0;
        const rate =
          invToSave.currency && invToSave.currency !== 'TRY' && Number(invToSave.exchangeRate) > 0
            ? Number(invToSave.exchangeRate)
            : 1;
        const invoiceAmountTry = Number((rawAmount * rate).toFixed(2));
        const isReturn =
          invToSave.invoiceType === 'IADE' || invToSave.invoiceType === 'TEVKIFATIADE';
        const balanceDelta = isReturn ? -invoiceAmountTry : invoiceAmountTry;
        const invDate = invToSave.date
          ? String(invToSave.date).slice(0, 10)
          : new Date().toISOString().split('T')[0];

        if (outgoingImportCreateCustomers || outgoingImportPostBalance) {
          const normTax = String(invToSave.customerTaxNumber || '').replace(/\D/g, '');
          const normName = String(invToSave.customerName || '').trim().toLowerCase();

          const existingCustIdx = workingCustomers.findIndex((c: any) => {
            const cTax = String(c.taxNumber || c.tcNo || '').replace(/\D/g, '');
            const cName = String(c.name || '').trim().toLowerCase();
            const cComp = String(c.companyName || '').trim().toLowerCase();
            if (normTax && cTax && normTax === cTax) return true;
            if (normName && (cName === normName || cComp === normName)) return true;
            return false;
          });

          let customerId = '';
          if (existingCustIdx >= 0) {
            const existingCust = workingCustomers[existingCustIdx];
            customerId = existingCust.id;
            if (outgoingImportPostBalance) {
              const updatedCustomer = {
                ...existingCust,
                balance: Number(((Number(existingCust.balance) || 0) + balanceDelta).toFixed(2)),
                taxNumber: existingCust.taxNumber || invToSave.customerTaxNumber || '',
                taxOffice: existingCust.taxOffice || invToSave.customerTaxOffice || '',
                address: existingCust.address || invToSave.customerAddress || '',
                city: existingCust.city || invToSave.customerCity || '',
                district: existingCust.district || invToSave.customerDistrict || '',
                phone: existingCust.phone || invToSave.customerPhone || '',
                email: existingCust.email || invToSave.customerEmail || '',
              };
              const custPutRes = await apiFetch(`/api/customers/${encodeURIComponent(customerId)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updatedCustomer),
              });
              if (custPutRes.ok) {
                workingCustomers[existingCustIdx] = updatedCustomer;
                customersMutated = true;
              }
            }
          } else if (outgoingImportCreateCustomers) {
            customerId = `CUS-${Date.now()}-${idx}`;
            const newCustomer = {
              id: customerId,
              customerType: normTax.length === 11 ? ('Şahıs' as const) : ('Tüzel' as const),
              name: invToSave.customerName || 'Bilinmeyen Alıcı',
              companyName: invToSave.customerName || 'Bilinmeyen Alıcı',
              email: invToSave.customerEmail || '',
              phone: invToSave.customerPhone || '',
              address: invToSave.customerAddress || '',
              city: invToSave.customerCity || '',
              district: invToSave.customerDistrict || '',
              taxNumber: invToSave.customerTaxNumber || '',
              taxOffice: invToSave.customerTaxOffice || '',
              balance: outgoingImportPostBalance ? balanceDelta : 0,
              type: 'Alıcı' as const,
              status: 'Aktif' as const,
            };
            const custPostRes = await apiFetch('/api/customers', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(newCustomer),
            });
            if (custPostRes.ok) {
              workingCustomers.push(newCustomer);
              customersMutated = true;
              createdCustomersCount++;
            }
          }

          if (customerId && outgoingImportPostBalance) {
            const existingTx = workingTransactions.find(
              (t: any) =>
                String(t.customerId) === String(customerId) &&
                (t.documentNo === invToSave.id || t.description?.includes(`(${invToSave.id})`))
            );
            if (!existingTx) {
              const newTransaction = {
                id: `TR-${Date.now()}-${idx}`,
                customerId,
                date: invDate,
                type: 'Satış' as const,
                amount: balanceDelta,
                documentNo: invToSave.id,
                description: isReturn
                  ? `Giden İade Faturası XML İçe Aktarım (${invToSave.id})`
                  : `Giden ${invToSave.type} XML İçe Aktarım (${invToSave.id})`,
              };
              const txRes = await apiFetch('/api/customer_transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newTransaction),
              });
              if (txRes.ok) {
                workingTransactions.push(newTransaction);
                transactionsMutated = true;
              }
            }
          }
        }

        await persistInvoiceRecord(invToSave);
        savedInvoices.push(invToSave);
      }

      if (customersMutated) {
        store.hydrateCustomers(workingCustomers);
      }
      if (transactionsMutated) {
        store.hydrateTransactions(workingTransactions);
      }

      store.hydrateEInvoices([...savedInvoices, ...existingInvoices]);
      invalidateApiCache();
      setPendingOutgoingInvoices([]);
      toast.dismiss(loadingToast);

      const extras: string[] = [];
      if (createdCustomersCount > 0) extras.push(`${createdCustomersCount} yeni cari oluşturuldu`);
      if (outgoingImportPostBalance) extras.push('cari bakiyelerine işlendi');
      if (skippedCount > 0) extras.push(`${skippedCount} mevcut fatura atlandı`);

      toast.success(
        `${savedInvoices.length} adet giden fatura XML ile içe aktarıldı.${extras.length > 0 ? ` (${extras.join(', ')})` : ''}`
      );

      if (outgoingImportStatus === 'Taslak') {
        setActiveTab('Taslak');
      } else {
        setActiveTab('Giden');
      }
    } catch (err: any) {
      toast.dismiss(loadingToast);
      toast.error(`Giden XML içe aktarma hatası: ${err?.message || 'Bilinmeyen hata'}`);
    } finally {
      setIsProcessingOutgoingXml(false);
    }
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  
  const totalPages = itemsPerPage === -1 ? 1 : Math.ceil(filtered.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginated = itemsPerPage === -1 ? filtered : filtered.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, dateSortOrder]);

  const handleSendToPortal = async (invId: string) => {
    const invToP: any = invoices.find((i) => i.id === invId);
    if (!invToP) return;

    const blockReason = getInvoicePassiveBlockReason(invToP);
    if (blockReason) {
      toast.error(blockReason);
      return;
    }

    setIsSendingId(invId);
    try {
      const order = store.orders?.find((o) => o.id === invToP.orderId);
      const linkedTicket = !order
        ? store.serviceTickets?.find((t) => String(t.id) === String(invToP.orderId))
        : undefined;
      const ticketFallbackItems = linkedTicket
        ? [
            ...(linkedTicket.materialsUsed || []).map((m) => ({
              productId: m.productId,
              productName: m.productName || `${linkedTicket.deviceType || "Teknik Servis"} Yedek Parça`,
              quantity: Number(m.quantity) || 1,
              unit: m.unit || "Adet",
              netPrice: Number(m.unitPrice) || 0,
              price: Math.round((Number(m.unitPrice) || 0) * (1 + (Number(linkedTicket.taxRate ?? 20) / 100)) * 100) / 100,
              taxRate: Number(linkedTicket.taxRate ?? 20),
            })),
            ...(Number(linkedTicket.laborFee) > 0
              ? [{
                  productId: `LABOR-${linkedTicket.id}`,
                  productName: linkedTicket.deviceType ? `${linkedTicket.deviceType} - Servis / İşçilik Hizmeti` : "Teknik Servis / İşçilik Hizmeti",
                  quantity: 1,
                  unit: "Hizmet",
                  netPrice: Number(linkedTicket.laborFee),
                  price: Math.round(Number(linkedTicket.laborFee) * (1 + (Number(linkedTicket.taxRate ?? 20) / 100)) * 100) / 100,
                  taxRate: Number(linkedTicket.taxRate ?? 20),
                }]
              : []),
          ]
        : [];
      const customer = resolveInvoiceCustomerPayload(invToP, order);
      const invoiceItems =
        Array.isArray(invToP.items) && invToP.items.length > 0
          ? invToP.items
          : (order?.items && order.items.length > 0 ? order.items : ticketFallbackItems);

      const res = await apiFetch("/api/kolayentegrasyon/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice: invToP,
          customer,
          items: invoiceItems,
          autoDetectChannel: true,
          username: store.settings.efatura_username || "",
          password: store.settings.efatura_password || "",
          apiKey: store.settings.efatura_apikey || "",
        }),
      });

      const data = await res.json();
      if (data.success) {
        const officialId = data.documentID || invToP.id;
        const resolvedType = data.channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";
        const updatedRecord = {
          ...invToP,
          id: officialId,
          uuid: data.documentUUID || invToP.uuid,
          type: resolvedType,
          scenario:
            data.scenario ||
            (data.channel === "E-Arşiv"
              ? "EARSIVFATURA"
              : (invToP.scenario && invToP.scenario !== "EARSIVFATURA" ? invToP.scenario : "TICARIFATURA")),
          invoiceType: data.invoiceType || invToP.invoiceType,
          exceptionCode:
            (data.invoiceType === "ISTISNA" && !invToP.exceptionCode)
              ? "351"
              : invToP.exceptionCode,
          currency: data.currency || invToP.currency,
          exchangeRate: data.exchangeRate || invToP.exchangeRate,
          ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
          ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
          ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
          ...(data.convertedToTry && data.total !== undefined
            ? {
                amount: data.total,
                total: data.total,
                ...(data.subTotal !== undefined ? { subTotal: data.subTotal } : {}),
                ...(data.taxTotal !== undefined ? { taxTotal: data.taxTotal } : {}),
                ...(Array.isArray(data.items) && data.items.length > 0 ? { items: data.items } : {}),
              }
            : {}),
          ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
          status: "Gönderildi" as const,
          xmlContent: data.xmlContent || invToP.xmlContent,
          destinationUrn: data.destinationUrn || invToP.destinationUrn || "",
          gibStatusCode: data.code || "0",
          gibStatusExplanation: data.explanation || "Esila Efatura servisine iletildi.",
        };

        await persistInvoiceRecord(updatedRecord, invToP.id);
        const updatedList = invoices.map((i) => (i.id === invId ? updatedRecord : i));
        store.hydrateEInvoices(updatedList);
        toast.success(`${resolvedType} başarıyla gönderildi. Belge No: ${officialId}`);
        handleLoadCredit(true);
      } else {
        toast.error("Gönderim Hatası: " + (data.error || data.explanation || "Bilinmeyen hata"));
      }
    } catch (error: any) {
      toast.error("Sunucuya bağlanılamadı: " + (error?.message || ""));
    } finally {
      setIsSendingId(null);
    }
  };

  const handleBulkSend = async () => {
    if (selectedIds.length === 0) return;

    setIsBulkSending(true);
    let successCount = 0;
    let failCount = 0;
    let lastError = "";
    let newInvoices = [...invoices];

    for (const invId of selectedIds) {
      const invToP: any = newInvoices.find((i) => i.id === invId);
      if (!invToP || invToP.status !== "Taslak") continue;

      const blockReason = getInvoicePassiveBlockReason(invToP);
      if (blockReason) {
        failCount++;
        lastError = blockReason;
        continue;
      }

      try {
        const order = store.orders?.find((o) => o.id === invToP.orderId);
        const linkedTicket = !order
          ? store.serviceTickets?.find((t) => String(t.id) === String(invToP.orderId))
          : undefined;
        const ticketFallbackItems = linkedTicket
          ? [
              ...(linkedTicket.materialsUsed || []).map((m) => ({
                productId: m.productId,
                productName: m.productName || `${linkedTicket.deviceType || "Teknik Servis"} Yedek Parça`,
                quantity: Number(m.quantity) || 1,
                unit: m.unit || "Adet",
                netPrice: Number(m.unitPrice) || 0,
                price: Math.round((Number(m.unitPrice) || 0) * (1 + (Number(linkedTicket.taxRate ?? 20) / 100)) * 100) / 100,
                taxRate: Number(linkedTicket.taxRate ?? 20),
              })),
              ...(Number(linkedTicket.laborFee) > 0
                ? [{
                    productId: `LABOR-${linkedTicket.id}`,
                    productName: linkedTicket.deviceType ? `${linkedTicket.deviceType} - Servis / İşçilik Hizmeti` : "Teknik Servis / İşçilik Hizmeti",
                    quantity: 1,
                    unit: "Hizmet",
                    netPrice: Number(linkedTicket.laborFee),
                    price: Math.round(Number(linkedTicket.laborFee) * (1 + (Number(linkedTicket.taxRate ?? 20) / 100)) * 100) / 100,
                    taxRate: Number(linkedTicket.taxRate ?? 20),
                  }]
                : []),
            ]
          : [];
        const customer = store.customers?.find(
          (c) => c.name === invToP.customerName || c.companyName === invToP.customerName || c.id === order?.customerId,
        );
        const invoiceItems =
          Array.isArray(invToP.items) && invToP.items.length > 0
            ? invToP.items
            : (order?.items && order.items.length > 0 ? order.items : ticketFallbackItems);

        const res = await apiFetch("/api/kolayentegrasyon/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoice: invToP,
            customer: customer || { name: invToP.customerName },
            items: invoiceItems,
            autoDetectChannel: true,
            username: store.settings.efatura_username || "",
            password: store.settings.efatura_password || "",
            apiKey: store.settings.efatura_apikey || "",
          }),
        });
        const data = await res.json();
        if (data.success) {
          successCount++;
          const officialId = data.documentID || invToP.id;
          const resolvedType = data.channel === "E-Fatura" ? "E-Fatura" : "E-Arşiv Fatura";
          const updatedRecord = {
            ...invToP,
            id: officialId,
            uuid: data.documentUUID || invToP.uuid,
            type: resolvedType,
            scenario:
              data.scenario ||
              (data.channel === "E-Arşiv"
                ? "EARSIVFATURA"
                : (invToP.scenario && invToP.scenario !== "EARSIVFATURA" ? invToP.scenario : "TICARIFATURA")),
            invoiceType: data.invoiceType || invToP.invoiceType,
            exceptionCode:
              (data.invoiceType === "ISTISNA" && !invToP.exceptionCode)
                ? "351"
                : invToP.exceptionCode,
            currency: data.currency || invToP.currency,
            exchangeRate: data.exchangeRate || invToP.exchangeRate,
            ...(data.originalCurrency ? { originalCurrency: data.originalCurrency } : {}),
            ...(data.originalTotal ? { originalTotal: data.originalTotal } : {}),
            ...(data.exchangeRateDate ? { exchangeRateDate: data.exchangeRateDate } : {}),
            ...(data.convertedToTry && data.total !== undefined
              ? {
                  amount: data.total,
                  total: data.total,
                  ...(data.subTotal !== undefined ? { subTotal: data.subTotal } : {}),
                  ...(data.taxTotal !== undefined ? { taxTotal: data.taxTotal } : {}),
                  ...(Array.isArray(data.items) && data.items.length > 0 ? { items: data.items } : {}),
                }
              : {}),
            ...(data.notes ? { note: data.notes, notes: data.notes } : {}),
            status: "Gönderildi" as const,
            xmlContent: data.xmlContent || invToP.xmlContent,
            destinationUrn: data.destinationUrn || invToP.destinationUrn || "",
            gibStatusCode: data.code || "0",
            gibStatusExplanation: data.explanation || "Esila Efatura servisine iletildi.",
          };
          await persistInvoiceRecord(updatedRecord, invToP.id);
          newInvoices = newInvoices.map((i) => (i.id === invId ? updatedRecord : i));
        } else {
          failCount++;
          lastError = data.error || data.explanation || "Gönderim başarısız";
        }
      } catch (e: any) {
        failCount++;
        lastError = e?.message || "Bağlantı hatası";
      }
    }

    store.hydrateEInvoices(newInvoices);
    setSelectedIds([]);
    setIsBulkSending(false);
    if (successCount > 0) {
      toast.success(`${successCount} adet fatura Esila Efatura'ya başarıyla iletildi.${failCount > 0 ? ` (${failCount} hatalı)` : ""}`);
      handleLoadCredit(true);
    } else if (failCount > 0) {
      toast.error(`${failCount} fatura gönderilemedi: ${lastError}`);
    }
  };

  
    const handleExportExcel = () => {
    let invoicesToExport = invoices.filter(inv => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
    if (selectedIds.length > 0) {
      invoicesToExport = invoicesToExport.filter(inv => selectedIds.includes(inv.id));
    }
    if (invoicesToExport.length === 0) {
      toast.error("Dışa aktarılacak taslak fatura bulunamadı.");
      return;
    }

    const rows: any[] = [];
    invoicesToExport.forEach(inv => {
      const order = store.orders?.find((o) => o.id === inv.orderId);
      const customer = store.customers?.find((c) => c.name === inv.customerName || c.id === order?.customerId);
      const items = (inv as any).items && (inv as any).items.length > 0 ? (inv as any).items : (order?.items || [{ name: 'Hizmet / Ürün', quantity: 1, price: inv.amount || 0, code: 'URUN-01' }]);

      items.forEach((item: any) => {
        rows.push({
          "PARA_BIRI": inv.currency || "TRY",
          "KUR_DEGERI": inv.exchangeRate && inv.exchangeRate !== 1 ? inv.exchangeRate : "",
          "ALICI_VKN": customer?.taxNumber || "1111111111",
          "ALICI_UNVAN": customer?.companyName || customer?.name || inv.customerName || "Esila Test",
          "ALICI_ADI": customer?.name || "Arşiv Fatura",
          "ALICI_SOYAD": "",
          "ILCE": customer?.district || "Çankaya",
          "IL": customer?.city || "Ankara",
          "ULKE": "Türkiye",
          "ADRES": customer?.address || "HÜSAMETTİN...",
          "VERGI_DAIRESI": customer?.taxOffice || "",
          "IADE_FATURA_NO": "",
          "IADE_FATURA_TARIHI": "",
          "IADE_FATURA_DURUMU": "",
          "URUN_ADI": item.name || "Genel Ürün",
          "ALICI_URUN_KODU": item.code || "00123456789",
          "SATICI_URUN_KODU": item.code || "SATICI-001",
          "MIKTAR": item.quantity || 1,
          "BIRIM_FIYATI": item.price || 0,
          "BIRIM": item.unit || "ADET",
          "ISKONTO(%)": item.discount || 0,
          "KDV(%)": item.taxRate || 20,
          "ISTISNA_KODU": "",
          "FATURA_ACIKLAMASI": inv.notes || "AÇIKLAMA",
          "IRSALIYE_NO": "",
          "IRSALIYE_TARIHI": "",
          "GTIP_NUMARASI": "",
          "KDV_TEVKIFATI": "",
          "BUNDAN_SONRAKİ": "DOLDURMASI_GEREKEN_ALAN",
          "WEB_SITESI": "www.esilaticari.com",
          "ODEME_SEKLI": "ODEME_SEKLI",
          "ODEME_DURUMU": "ODEME_DURUMU",
          "ODEME_TARIHI": new Date(inv.date).toLocaleDateString("tr-TR"),
          "TASIYICI_ADI": "",
          "TASIYICI_SOYADI": "",
          "TASIYICI_UNVANI": "",
          "TASIYICI_VKN": "",
          "GONDEREN": "",
          "ALICI_TELEFON_NO": customer?.phone || "905555555555"
        });
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Taslak Faturalar");
    XLSX.writeFile(workbook, `Taslak_Faturalar_Format_${new Date().getTime()}.xlsx`);
  };

const handleBulkPrint = () => {
    if (selectedIds.length === 0) return;
    toast.success(`${selectedIds.length} adet faturanın PDF çıktıları hazırlanıyor...`);
    // Simulated PDF print delay
    setTimeout(() => {
      window.print();
    }, 500);
  };
  
  const processIncomingInvoices = async (
    targetInvoices: any[],
    selectedWhName?: string
  ): Promise<any[]> => {
    const toProcess = (targetInvoices || []).filter(
      (inv) => inv && inv.type === 'Gelen Fatura' && !inv.isProcessed
    );
    if (toProcess.length === 0) return [];

    setIsProcessingIncoming(true);
    const loadingToast = toast.loading(
      `${toProcess.length} gelen fatura cari, ürün ve depo kayıtlarına işleniyor...`
    );

    try {
      // 1. Ensure target warehouse exists in DB & store
      const desiredWhName = (selectedWhName || targetWarehouseName || 'Gelen Fatura').trim() || 'Gelen Fatura';
      let workingWarehouses: any[] = [];
      try {
        invalidateApiCache('/api/warehouses');
        workingWarehouses = [...(await api.getWarehouses())];
      } catch {
        workingWarehouses = [...(store.warehouses || [])];
      }

      let targetWh = workingWarehouses.find(
        (w: any) =>
          String(w.name || '').trim().toLowerCase() === desiredWhName.toLowerCase() ||
          String(w.id || '') === desiredWhName
      );
      if (!targetWh) {
        const createdWh = await api.addWarehouse({
          id: `WH-${Date.now()}`,
          name: desiredWhName,
          address: '',
          capacity: 0,
        });
        targetWh = createdWh || { id: `WH-${Date.now()}`, name: desiredWhName, address: '', capacity: 0 };
        workingWarehouses.push(targetWh);
      }
      const resolvedWarehouseName = targetWh.name || desiredWhName;

      // 2. Fetch fresh customers & products so we never overwrite or miss existing records
      let workingCustomers: any[] = [...(store.customers || [])];
      try {
        const custRes = await apiFetch('/api/customers');
        if (custRes.ok) {
          const freshCust = await custRes.json();
          if (Array.isArray(freshCust)) {
            workingCustomers = freshCust.map((c: any) => ({ ...c, balance: Number(c.balance) || 0 }));
          }
        }
      } catch {}

      let workingProducts: any[] = [...(store.products || [])];
      try {
        invalidateApiCache('/api/products');
        const freshPrds = await api.getProducts();
        if (Array.isArray(freshPrds)) {
          workingProducts = freshPrds;
        }
      } catch {}

      let workingTransactions: any[] = [...(store.transactions || [])];
      let workingInvoices: any[] = [...(store.eInvoices || [])];
      let workingReminders: any[] = [...(store.reminderNotes || [])];

      let addedProductsCount = 0;
      let updatedProductsCount = 0;
      let processedCount = 0;
      const processedResults: any[] = [];

      for (let invIdx = 0; invIdx < toProcess.length; invIdx++) {
        let inv = { ...toProcess[invIdx] };

        // Recover items / supplier metadata from xmlContent if missing (e.g., older DB rows)
        let invItems: any[] = [];
        if (Array.isArray(inv.items)) {
          invItems = inv.items;
        } else if (typeof inv.items === 'string' && inv.items.trim()) {
          try { invItems = JSON.parse(inv.items); } catch { invItems = []; }
        }
        if (
          (invItems.length === 0 ||
            !inv.supplierTaxNumber ||
            !inv.supplierTaxOffice ||
            !inv.supplierAddress ||
            !inv.supplierCity ||
            !inv.supplierDistrict ||
            !inv.supplierPhone ||
            !inv.supplierEmail) &&
          inv.xmlContent
        ) {
          const reparsed = parseUblXmlToInvoice(inv.xmlContent, workingProducts, 'incoming');
          if (reparsed) {
            if (invItems.length === 0 && Array.isArray(reparsed.items)) {
              invItems = reparsed.items;
            }
            inv = {
              ...reparsed,
              ...inv,
              customerName:
                inv.customerName && inv.customerName !== 'Bilinmeyen Satıcı'
                  ? inv.customerName
                  : reparsed.supplierName || reparsed.customerName,
              supplierName: inv.supplierName || reparsed.supplierName || reparsed.customerName,
              supplierTaxNumber: inv.supplierTaxNumber || reparsed.supplierTaxNumber,
              supplierTaxOffice: inv.supplierTaxOffice || reparsed.supplierTaxOffice,
              supplierAddress: inv.supplierAddress || reparsed.supplierAddress,
              supplierCity: inv.supplierCity || reparsed.supplierCity,
              supplierDistrict: inv.supplierDistrict || reparsed.supplierDistrict,
              supplierPostalZone: inv.supplierPostalZone || reparsed.supplierPostalZone,
              supplierPhone: inv.supplierPhone || reparsed.supplierPhone,
              supplierEmail: inv.supplierEmail || reparsed.supplierEmail,
              supplierFax: inv.supplierFax || reparsed.supplierFax,
              supplierWebsite: inv.supplierWebsite || reparsed.supplierWebsite,
              supplierMersisNo: inv.supplierMersisNo || reparsed.supplierMersisNo,
              supplierTicaretSicilNo: inv.supplierTicaretSicilNo || reparsed.supplierTicaretSicilNo,
              items: invItems,
            };
          }
        }

        const rawAmount = Number(inv.total) || Number(inv.amount) || 0;
        const rate = inv.currency && inv.currency !== 'TRY' && Number(inv.exchangeRate) > 0
          ? Number(inv.exchangeRate)
          : 1;
        const invoiceAmount = Number((rawAmount * rate).toFixed(2));
        const invDate = inv.date
          ? String(inv.date).slice(0, 10)
          : new Date().toISOString().split('T')[0];

        // --- STEP A: CUSTOMER (CARİ) & TRANSACTION (CARİ HAREKET) ---
        const normTax = String(inv.supplierTaxNumber || '').replace(/\D/g, '');
        const normName = String(inv.customerName || '').trim().toLowerCase();

        const existingCustIdx = workingCustomers.findIndex((c: any) => {
          const cTax = String(c.taxNumber || c.tcNo || '').replace(/\D/g, '');
          const cName = String(c.name || '').trim().toLowerCase();
          const cComp = String(c.companyName || '').trim().toLowerCase();
          if (normTax && cTax && normTax === cTax) return true;
          if (normName && (cName === normName || cComp === normName)) return true;
          return false;
        });

        let customerId = '';
        if (existingCustIdx >= 0) {
          const existingCust = workingCustomers[existingCustIdx];
          customerId = existingCust.id;
          const updatedCustomer = {
            ...existingCust,
            balance: Number(((Number(existingCust.balance) || 0) - invoiceAmount).toFixed(2)),
            taxNumber: existingCust.taxNumber || inv.supplierTaxNumber || '',
            taxOffice: existingCust.taxOffice || inv.supplierTaxOffice || '',
            address: existingCust.address || inv.supplierAddress || '',
            city: existingCust.city || inv.supplierCity || '',
            district: existingCust.district || inv.supplierDistrict || '',
            phone: existingCust.phone || inv.supplierPhone || '',
            email: existingCust.email || inv.supplierEmail || '',
          };
          const custPutRes = await apiFetch(`/api/customers/${encodeURIComponent(customerId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedCustomer),
          });
          if (!custPutRes.ok) {
            throw new Error(`Cari güncellenemedi (${inv.customerName})`);
          }
          workingCustomers[existingCustIdx] = updatedCustomer;
        } else {
          customerId = `CUS-${Date.now()}-${invIdx}`;
          const newCustomer = {
            id: customerId,
            customerType: normTax.length === 11 ? ('Şahıs' as const) : ('Tüzel' as const),
            name: inv.customerName || 'Bilinmeyen Satıcı',
            companyName: inv.customerName || 'Bilinmeyen Satıcı',
            email: inv.supplierEmail || '',
            phone: inv.supplierPhone || '',
            address: inv.supplierAddress || '',
            city: inv.supplierCity || '',
            district: inv.supplierDistrict || '',
            taxNumber: inv.supplierTaxNumber || '',
            taxOffice: inv.supplierTaxOffice || '',
            balance: -invoiceAmount,
            type: 'Satıcı' as const,
            status: 'Aktif' as const,
          };
          const custPostRes = await apiFetch('/api/customers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newCustomer),
          });
          if (!custPostRes.ok) {
            throw new Error(`Yeni cari oluşturulamadı (${inv.customerName})`);
          }
          workingCustomers.push(newCustomer);
        }

        // Insert customer transaction AFTER customer is guaranteed persisted in DB
        const existingTx = workingTransactions.find(
          (t: any) =>
            String(t.customerId) === String(customerId) &&
            (t.documentNo === inv.id || t.description?.includes(`(${inv.id})`))
        );
        if (!existingTx) {
          const newTransaction = {
            id: `TR-${Date.now()}-${invIdx}`,
            customerId,
            date: invDate,
            type: 'Alış' as const,
            amount: -invoiceAmount,
            documentNo: inv.id,
            description: `Gelen e-Fatura İşlemi (${inv.id})`,
          };
          const txRes = await apiFetch('/api/customer_transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newTransaction),
          });
          if (!txRes.ok) {
            throw new Error(`Cari hareket işlenemedi (${inv.id})`);
          }
          workingTransactions.push(newTransaction);
        }

        // --- STEP B: PRODUCTS (ÜRÜNLER) & WAREHOUSE STOCKS (DEPO) ---
        const updatedItems: any[] = [];
        for (let itemIdx = 0; itemIdx < invItems.length; itemIdx++) {
          const item = { ...invItems[itemIdx] };
          const qty = Number(item.quantity) || 1;
          const unitPrice = Number(item.price) || 0;
          const itemTaxRate = Number.isFinite(Number(item.taxRate)) ? Number(item.taxRate) : 20;
          const itemName = String(item.productName || 'Gelen Fatura Ürünü').trim();
          const itemCode = String(item.code || '').trim();
          const itemBarcode = String(item.barcode || '').trim();

          const existingProductIndex = workingProducts.findIndex((p: any) =>
            (item.productId && String(p.id) === String(item.productId)) ||
            (itemCode && (String(p.code || '').trim() === itemCode || String(p.barcode || '').trim() === itemCode)) ||
            (itemBarcode && (String(p.barcode || '').trim() === itemBarcode || String(p.code || '').trim() === itemBarcode)) ||
            (itemName && p.name && String(p.name).trim().toLowerCase() === itemName.toLowerCase())
          );

          const entryRecord = {
            id: `ENT-INV-${String(inv.id)}-${itemIdx}`,
            invoiceId: String(inv.id),
            documentType: 'Gelen Fatura' as const,
            date: invDate,
            processedAt: new Date().toISOString(),
            quantity: qty,
            unit: item.unit || 'Adet',
            unitPrice: Number(unitPrice.toFixed(2)),
            supplierName: inv.supplierName || inv.customerName || '',
            warehouseName: resolvedWarehouseName,
          };

          if (existingProductIndex >= 0) {
            const p = workingProducts[existingProductIndex];
            const whStocks: any[] = Array.isArray(p.warehouseStocks)
              ? p.warehouseStocks
                  .map((ws: any) => ({
                    ...ws,
                    warehouseId: String(ws.warehouseId || ''),
                    stock: Number(ws.stock) || 0,
                    stockEntries: Array.isArray(ws.stockEntries) ? [...ws.stockEntries] : [],
                  }))
                  .filter((ws: any) => ws.warehouseId)
              : [];

            // Preserve existing legacy stock on original warehouse before appending new warehouse
            if (whStocks.length === 0 && Number(p.stock || 0) > 0 && p.warehouse && p.warehouse !== resolvedWarehouseName) {
              whStocks.push({ warehouseId: p.warehouse, stock: Number(p.stock), stockEntries: [] });
            }

            const whIndex = whStocks.findIndex((ws) => ws.warehouseId === resolvedWarehouseName);
            if (whIndex >= 0) {
              const prevEntries = Array.isArray(whStocks[whIndex].stockEntries) ? [...whStocks[whIndex].stockEntries] : [];
              const alreadyLogged = prevEntries.some(
                (e: any) => String(e.id) === entryRecord.id || (String(e.invoiceId) === entryRecord.invoiceId && String(e.date) === entryRecord.date && Number(e.quantity) === entryRecord.quantity)
              );
              whStocks[whIndex] = {
                ...whStocks[whIndex],
                stock: Number(whStocks[whIndex].stock || 0) + qty,
                stockEntries: alreadyLogged ? prevEntries : [entryRecord, ...prevEntries],
              };
            } else {
              whStocks.push({
                warehouseId: resolvedWarehouseName,
                stock: qty,
                stockEntries: [entryRecord],
              });
            }

            const newTotalStock = whStocks.reduce((sum, ws) => sum + (Number(ws.stock) || 0), 0);
            const updatedProduct = {
              ...p,
              stock: newTotalStock,
              purchasePrice: unitPrice > 0 ? Number(unitPrice.toFixed(2)) : (Number(p.purchasePrice) || 0),
              warehouse: p.warehouse || resolvedWarehouseName,
              warehouseStocks: whStocks,
              unit: p.unit || item.unit || 'Adet',
              taxRate: Number.isFinite(Number(p.taxRate)) ? Number(p.taxRate) : itemTaxRate,
            };

            await api.updateProduct(p.id, updatedProduct);
            workingProducts[existingProductIndex] = updatedProduct;
            item.productId = p.id;
            updatedProductsCount++;
          } else {
            const newProdId = `PRD-${Date.now()}-${invIdx}-${itemIdx}-${Math.random().toString(36).slice(2, 6)}`;
            const generatedCode = itemCode || `GF-${Date.now().toString().slice(-5)}-${itemIdx + 1}`;
            const safeSalePrice = unitPrice > 0 ? Number((unitPrice * 1.35).toFixed(2)) : 0;
            const newProduct: any = {
              id: newProdId,
              code: generatedCode,
              barcode: itemBarcode || itemCode || '',
              name: itemName,
              unit: item.unit || 'Adet',
              price: safeSalePrice,
              purchasePrice: Number(unitPrice.toFixed(2)),
              stock: qty,
              category: 'Gelen Fatura',
              brand: '',
              description: `Gelen e-Fatura (${inv.id}) - ${inv.customerName || ''}`,
              warehouse: resolvedWarehouseName,
              warehouseStocks: [
                {
                  warehouseId: resolvedWarehouseName,
                  stock: qty,
                  stockEntries: [entryRecord],
                },
              ],
              taxRate: itemTaxRate,
              showInQuickSale: false,
            };

            await api.addProduct(newProduct);
            workingProducts.push(newProduct);
            item.productId = newProdId;
            addedProductsCount++;
          }
          updatedItems.push(item);
        }

        // --- STEP C: PERSIST E-INVOICE AS PROCESSED ---
        const processedInvoice = {
          ...inv,
          items: updatedItems,
          isProcessed: true,
          warehouseName: resolvedWarehouseName,
          customerId,
        };
        const invRes = await apiFetch('/api/e_invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(processedInvoice),
        });
        if (!invRes.ok) {
          throw new Error(`Fatura durumu kaydedilemedi (${inv.id})`);
        }

        const existingInvIdx = workingInvoices.findIndex((i: any) => String(i.id) === String(processedInvoice.id));
        if (existingInvIdx >= 0) {
          workingInvoices[existingInvIdx] = processedInvoice;
        } else {
          workingInvoices.push(processedInvoice);
        }
        processedResults.push(processedInvoice);
        processedCount++;

        // --- STEP D: PAYMENT REMINDER NOTE ---
        let paymentDueDate = inv.dueDate;
        if (!paymentDueDate || paymentDueDate === inv.date) {
          const d = new Date(invDate);
          if (!isNaN(d.getTime())) {
            d.setDate(d.getDate() + 7);
            paymentDueDate = d.toISOString().split('T')[0];
          }
        }
        if (paymentDueDate) {
          const existingRem = workingReminders.find((r: any) => r.relatedId === inv.id);
          if (!existingRem) {
            const newReminder: any = {
              id: `NOTE-${Date.now()}-${invIdx}`,
              title: `Fatura Ödemesi: ${inv.customerName || inv.supplierTaxNumber || inv.id}`,
              description: `İşlenen Gelen Fatura (No: ${inv.id}) için ödeme hatırlatması. Vade Tarihi: ${new Date(paymentDueDate).toLocaleDateString('tr-TR')}`,
              date: paymentDueDate,
              notificationTime: '09:00',
              type: 'Ödeme',
              amount: invoiceAmount,
              isCompleted: false,
              relatedId: inv.id,
            };
            await apiFetch('/api/reminder_notes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(newReminder),
            }).catch(console.error);
            workingReminders.push(newReminder);
          }
        }
      }

      // 3. Hydrate all client stores & invalidate API caches cleanly
      store.hydrateWarehouses(workingWarehouses);
      store.hydrateCustomers(workingCustomers);
      store.hydrateTransactions(workingTransactions);
      store.hydrateProducts(workingProducts);
      store.hydrateEInvoices(workingInvoices);
      store.hydrateReminderNotes(workingReminders);
      invalidateApiCache('/api/products');
      invalidateApiCache('/api/warehouses');

      toast.dismiss(loadingToast);
      toast.success(
        `${processedCount} fatura işlendi! Cari güncellendi, ${addedProductsCount} yeni ürün eklendi, ${updatedProductsCount} ürünün "${resolvedWarehouseName}" deposundaki stoğu artırıldı.`,
        { duration: 5500 }
      );
      return processedResults;
    } catch (error: any) {
      toast.dismiss(loadingToast);
      console.error('Gelen fatura işleme hatası:', error);
      toast.error(`Fatura işlenirken hata oluştu: ${error?.message || 'Bilinmeyen hata'}`);
      return [];
    } finally {
      setIsProcessingIncoming(false);
    }
  };

  const handleProcessIncomingInvoice = async (invoiceOverride?: any) => {
    const targetInv = invoiceOverride || previewInvoice;
    if (!targetInv || targetInv.type !== 'Gelen Fatura' || targetInv.isProcessed || isProcessingIncoming) return;

    const results = await processIncomingInvoices([targetInv], targetWarehouseName);
    if (results.length > 0 && previewInvoice && String(previewInvoice.id) === String(targetInv.id)) {
      setPreviewInvoice(results[0]);
    }
  };

  const handleDownloadModalPDF = async () => {
    if (!previewInvoice) return;
    const element = document.getElementById(printType === 'A4' ? 'invoice-preview' : 'invoice-preview-80mm');
    if (!element) return;
    try {
      const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false });
      const imgData = canvas.toDataURL('image/jpeg', 1.0);
      let pdf;
      if (printType === 'A4') {
        pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      } else {
        const pdfWidth = 80;
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        pdf = new jsPDF('p', 'mm', [pdfWidth, pdfHeight]);
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
      }
      pdf.save(`Fatura_${previewInvoice.id}.pdf`);
    } catch (e) {
      console.error(e);
      toast.error('PDF oluşturulurken bir hata oluştu');
    }
  };

  const handleBulkJSONDownload = () => {
    if (selectedIds.length === 0) return;
    const selectedInvoices = invoices.filter((i) => selectedIds.includes(i.id));

    const gibJson = selectedInvoices.map((inv) => {
        const order = store.orders?.find((o) => o.id === inv.orderId);
        const customer = store.customers?.find((c) => c.name === inv.customerName || c.id === order?.customerId);
        
        return {
            "GIB_UBL_TR": {
                "Invoice": {
                    "ID": inv.id,
                    "IssueDate": new Date(inv.date).toISOString().split('T')[0],
                    "InvoiceTypeCode": inv.invoiceType || "SATIS",
                    "ProfileID": inv.scenario,
                    "DocumentCurrencyCode": inv.currency || order?.currency || "TRY",
                    ...((inv.currency || order?.currency) && (inv.currency || order?.currency) !== 'TRY' ? {
                        "PricingExchangeRate": {
                            "SourceCurrencyCode": inv.currency || order?.currency,
                            "TargetCurrencyCode": "TRY",
                            "CalculationRate": inv.exchangeRate || order?.exchangeRate || 1
                        }
                    } : {}),
                    "AccountingSupplierParty": {
                        "Party": {
                            "PartyName": { "Name": store.settings.companyName || "Şirket Adı" },
                            "PartyTaxScheme": { "TaxScheme": { "Name": "VD" }, "CompanyID": store.settings.taxNumber || "1111111111" }
                        }
                    },
                    "AccountingCustomerParty": {
                        "Party": {
                            "PartyName": { "Name": inv.customerName },
                            "PartyTaxScheme": { "TaxScheme": { "Name": customer?.taxOffice || "Müşteri VD" }, "CompanyID": customer?.taxNumber || "2222222222" }
                        }
                    },
                    "LegalMonetaryTotal": {
                        "LineExtensionAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                        "TaxExclusiveAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                        "TaxInclusiveAmount": Number((inv as any).total || inv.amount).toFixed(2),
                        "PayableAmount": Number((inv as any).total || inv.amount).toFixed(2)
                    },
                    "TaxTotal": {
                        "TaxAmount": Number((inv as any).taxTotal || 0).toFixed(2),
                        "TaxSubtotal": {
                            "TaxableAmount": Number((inv as any).subTotal || inv.amount).toFixed(2),
                            "TaxAmount": Number((inv as any).taxTotal || 0).toFixed(2),
                            "TaxCategory": {
                                "TaxScheme": {
                                    "Name": "KDV",
                                    "TaxTypeCode": "0015"
                                },
                                ...((inv as any).exceptionCode ? {
                                    "TaxExemptionReasonCode": (inv as any).exceptionCode,
                                    "TaxExemptionReason": "Sistem tarafından tanımlanmış istisna"
                                } : {})
                            }
                        }
                    },
                    "InvoiceLine": order?.items.map((item, idx) => ({
                        "ID": (idx + 1).toString(),
                        "InvoicedQuantity": item.quantity,
                        "LineExtensionAmount": item.price * item.quantity,
                        "Item": { "Name": item.productName }
                    })) || []
                }
            }
        };
    });

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(gibJson, null, 2));
    const downloadAnchorNode = document.createElement("a");
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `gib_efatura_export_${new Date().getTime()}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const invoiceOrder = previewInvoice
    ? store.orders?.find((o) => o.id === previewInvoice.orderId)
    : null;
  const invoiceCustomer = previewInvoice
    ? store.customers?.find(
        (c) =>
          (previewInvoice.supplierTaxNumber && c.taxNumber === previewInvoice.supplierTaxNumber) ||
          c.name === previewInvoice.customerName ||
          c.companyName === previewInvoice.customerName ||
          (invoiceOrder && c.id === invoiceOrder.customerId),
      )
    : null;

  if (!canView) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-gray-500">
        <h2 className="text-xl font-semibold mb-2">Yetkisiz Erişim</h2>
        <p>E-Fatura modülünü görüntüleme yetkiniz bulunmamaktadır.</p>
      </div>
    );
  }

  return (
    <div className="shrink-0 lg:shrink min-h-full lg:h-full flex flex-col space-y-4 min-w-0 w-full pb-6 lg:pb-0">
      <div className="flex justify-between items-start lg:items-center lg:flex-row flex-col gap-3 shrink-0 min-w-0">
        <div>
          <div className="flex items-center flex-wrap gap-2">
            <h2 className="text-2xl font-bold text-gray-800">
              E-Fatura & E-Arşiv
            </h2>
            <button
              type="button"
              onClick={() => handleLoadCredit(false)}
              disabled={isLoadingCredit}
              title="Esila Efatura kalan kontör bilgisini yenile"
              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={12} className={isLoadingCredit ? "animate-spin" : ""} />
              {creditInfo !== null
                ? `Kontör: ${creditInfo.remainCredit.toLocaleString("tr-TR")}`
                : "Kontör Sorgula"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTaxpayerResult(null);
                setIsTaxpayerModalOpen(true);
              }}
              className="px-2.5 py-1 bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Search size={12} /> Mükellef Sorgula
            </button>
            <button
              type="button"
              onClick={handleSyncAllFromKolay}
              disabled={isSyncingInbox || isSyncingOutbox}
              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 text-white rounded-md text-xs font-medium inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <CloudDownload size={13} className={isSyncingInbox || isSyncingOutbox ? "animate-pulse" : ""} />
              {isSyncingInbox || isSyncingOutbox ? "Portaldan Çekiliyor..." : "Portaldan Gelen & Giden Çek"}
            </button>
            {canCreate && (
              <>
                <button
                  type="button"
                  onClick={() => setIsBulkOrderModalOpen(true)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                  title="Seçilen siparişleri toplu olarak e-Fatura veya e-Arşiv faturaya dönüştür"
                >
                  <ShoppingCart size={14} />
                  <span>Siparişten Toplu Fatura</span>
                  {uninvoicedOrdersCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-white/20 text-white rounded-full">
                      {uninvoicedOrdersCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditInvoice(null);
                    setManualModalSeed(null);
                    setIsManualModalOpen(true);
                  }}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus size={14} /> Manuel Fatura Oluştur
                </button>
              </>
            )}
          </div>
          <p className="text-gray-500 text-sm">
            Esila Efatura üzerinden e-Fatura / e-Arşiv gönderim, durum sorgulama ve gelen kutusu yönetimi
          </p>
          {store.settings.efatura_username && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 max-w-full">
                <span className="font-semibold text-slate-500 shrink-0">GB:</span>
                <span className="font-mono truncate max-w-[220px] sm:max-w-[280px]" title={store.settings.efatura_gb_alias || aliasInfo.defaultGbAlias || "Tanımlı değil"}>
                  {store.settings.efatura_gb_alias || aliasInfo.defaultGbAlias || "Çekiliyor..."}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 max-w-full">
                <span className="font-semibold text-slate-500 shrink-0">PK:</span>
                <span className="font-mono truncate max-w-[220px] sm:max-w-[280px]" title={store.settings.efatura_pk_alias || aliasInfo.defaultPkAlias || "Tanımlı değil"}>
                  {store.settings.efatura_pk_alias || aliasInfo.defaultPkAlias || "Çekiliyor..."}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">
                <span className="font-semibold text-emerald-700 shrink-0">Seri:</span>
                <span className="font-mono">
                  EF:{store.settings.prefix_efatura || "ESL"} / EA:{store.settings.prefix_earsiv || "EAR"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleSyncOwnAliases(false)}
                disabled={isSyncingAliases}
                title="Gönderici Birimi (GB), Posta Kutusu (PK) ve Fatura Serilerini web servisten yeniden çek"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={11} className={isSyncingAliases ? "animate-spin" : ""} />
                <span>{isSyncingAliases ? "Çekiliyor..." : "GB/PK & Seri Yenile"}</span>
              </button>
            </div>
          )}
        </div>
        <div className="flex bg-gray-100 p-1 rounded-lg flex-wrap">
          <button
            onClick={() => setActiveTab("Taslak")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Taslak" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Taslaklar
          </button>
          <button
            onClick={() => setActiveTab("Giden")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Giden" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Giden Kutusu
          </button>
          <button
            onClick={() => setActiveTab("Gelen")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Gelen" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            Gelen Faturalar
          </button>
          <button
            onClick={() => {
              setActiveTab("Kuyruk");
              loadQueue(false);
            }}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors inline-flex items-center gap-1.5 ${activeTab === "Kuyruk" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            <Layers size={15} />
            <span>Kuyruk</span>
            {activeQueueCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-600 text-white rounded-full">
                {activeQueueCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("Rapor")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors inline-flex items-center gap-1.5 ${activeTab === "Rapor" ? "bg-white shadow text-emerald-700" : "text-gray-600"}`}
          >
            <BarChart3 size={15} />
            <span>KDV &amp; Tutar Raporu</span>
          </button>
          <button
            onClick={() => setActiveTab("Şablon")}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === "Şablon" ? "bg-white shadow text-blue-600" : "text-gray-600"}`}
          >
            <><Palette size={16} className="inline mr-1 mb-0.5" />Tasarım Editörü</>
          </button>
        </div>
      </div>

      {activeTab !== "Şablon" && activeTab !== "Kuyruk" && activeTab !== "Rapor" && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-sm shrink-0 min-w-0 w-full">
          {activeTab === "Taslak" && (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-gray-500 flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                <span>Gönderim sırasında alıcının GİB e-Fatura mükellefiyeti otomatik tespit edilip e-Fatura / e-Arşiv kanalı belirlenir.</span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-indigo-50/70 border border-indigo-200 rounded-md text-xs font-medium text-indigo-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(store.settings.efatura_auto_queue)}
                    onChange={(e) => handleToggleAutoQueue(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Otomatik Kuyruğa Al</span>
                </label>
                {canCreate && (
                  <button
                    type="button"
                    onClick={() => setIsBulkOrderModalOpen(true)}
                    className="px-3.5 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <ShoppingCart size={14} />
                    <span>
                      Siparişten Toplu Fatura
                      {uninvoicedOrdersCount > 0 ? ` (${uninvoicedOrdersCount})` : ""}
                    </span>
                  </button>
                )}
                <button
                  onClick={() => handleEnqueueAllDrafts(false)}
                  disabled={isEnqueuing || draftCount === 0}
                  className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Layers size={14} />
                  {isEnqueuing ? "Kuyruğa Alınıyor..." : `Tüm Taslakları Kuyruğa Al & Gönder (${draftCount})`}
                </button>
                <button
                  onClick={() => {
                    let invoicesToExport = invoices.filter(inv => inv.status === "Taslak" && inv.type !== "Gelen Fatura");
                    if (invoicesToExport.length === 0) {
                      toast.error("Dışa aktarılacak taslak fatura bulunamadı.");
                      return;
                    }
                
                    const data = invoicesToExport.map(inv => ({
                      "Fatura Numarası": inv.id,
                      "Fatura Tarihi": new Date(inv.date).toLocaleDateString("tr-TR"),
                      "Müşteri Adı": inv.customerName,
                      "Fatura Tipi": inv.type,
                      "Senaryo": inv.scenario,
                      "Fatura Türü": inv.invoiceType || 'SATIS',
                      "Durum": inv.status,
                      "Tutar": Number(inv.amount || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 }),
                      "Para Birimi": inv.currency || 'TRY',
                      "Döviz Kuru": inv.exchangeRate || 1
                    }));
                
                    const worksheet = XLSX.utils.json_to_sheet(data);
                    const workbook = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(workbook, worksheet, "Taslak Faturalar");
                    XLSX.writeFile(workbook, `Taslak_Faturalar_${new Date().getTime()}.xlsx`);
                  }}
                  className="px-3 py-2 bg-green-600 text-white hover:bg-green-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Download size={14} /> Excel İndir
                </button>
              </div>
            </div>
          )}

          {activeTab === "Giden" && (
            <div className="w-full space-y-3">
              {/* Üst Kontrol Başlığı & Tarih / Senkronizasyon */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 mr-2">
                    <Activity size={16} className="text-indigo-600" />
                    <span>Giden E-Fatura Durum Kontrol Paneli</span>
                  </div>
                  <span className="text-xs font-medium text-gray-500">Tarih:</span>
                  <input
                    type="date"
                    value={syncStartDate}
                    onChange={(e) => setSyncStartDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                  />
                  <span className="text-xs text-gray-400">-</span>
                  <input
                    type="date"
                    value={syncEndDate}
                    onChange={(e) => setSyncEndDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                  />
                  <button
                    type="button"
                    onClick={() => setDateSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
                    className="px-2.5 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-md text-xs font-medium text-gray-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    title="Tarihe göre sıralama yönünü değiştir"
                  >
                    {dateSortOrder === "desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                    <span>{dateSortOrder === "desc" ? "Yeniden Eskiye" : "Eskiden Yeniye"}</span>
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-xs text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoPollEnabled}
                      onChange={(e) => setAutoPollEnabled(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Otomatik Kontrol (60 sn)</span>
                  </label>
                  <label className="px-3 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer">
                    <Upload size={14} />
                    <span>XML İçe Aktar</span>
                    <input
                      type="file"
                      accept=".xml"
                      multiple
                      className="hidden"
                      onChange={handleOutgoingXmlUpload}
                    />
                  </label>
                  <button
                    onClick={handleSyncOutboxFromKolay}
                    disabled={isSyncingOutbox}
                    className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <CloudDownload size={14} className={isSyncingOutbox ? "animate-pulse" : ""} />
                    {isSyncingOutbox ? "Çekiliyor..." : "Portaldan Gidenleri Çek"}
                  </button>
                  <button
                    onClick={() => handleQueryStatus(false, "pending")}
                    disabled={isQuerying}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <RefreshCw size={14} className={isQuerying ? "animate-spin" : ""} />
                    {isQuerying ? "Sorgulanıyor..." : `Bekleyenleri Sorgula (${outboxStats.pending})`}
                  </button>
                  <button
                    onClick={() => handleQueryStatus(false, "all")}
                    disabled={isQuerying || outboxStats.total === 0}
                    className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5"
                  >
                    <RefreshCw size={13} className={isQuerying ? "animate-spin" : ""} />
                    Tümünü Yeniden Sorgula
                  </button>
                </div>
              </div>

              {/* Tıklanabilir GİB Durum Özet Kartları */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Tümü")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Tümü"
                      ? "bg-slate-800 text-white border-slate-800 shadow-sm"
                      : "bg-gray-50 hover:bg-gray-100 text-gray-800 border-gray-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium ${outboxStatusFilter === "Tümü" ? "text-slate-300" : "text-gray-500"}`}>
                    Toplam Giden
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.total}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Bekleyen")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Bekleyen"
                      ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                      : "bg-orange-50/70 hover:bg-orange-50 text-orange-900 border-orange-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Bekleyen" ? "text-orange-100" : "text-orange-700"}`}>
                    <Clock size={12} /> GİB'de Bekleyen
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.pending}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Onaylandı")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Onaylandı"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-emerald-50/70 hover:bg-emerald-50 text-emerald-900 border-emerald-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Onaylandı" ? "text-emerald-100" : "text-emerald-700"}`}>
                    <CheckCircle size={12} /> GİB Onaylı
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.approved}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Reddedildi")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Reddedildi"
                      ? "bg-red-600 text-white border-red-600 shadow-sm"
                      : "bg-red-50/70 hover:bg-red-50 text-red-900 border-red-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Reddedildi" ? "text-red-100" : "text-red-700"}`}>
                    <Ban size={12} /> Red / İptal
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.rejected}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOutboxStatusFilter("Hatalı")}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    outboxStatusFilter === "Hatalı"
                      ? "bg-rose-700 text-white border-rose-700 shadow-sm"
                      : "bg-rose-50/70 hover:bg-rose-50 text-rose-900 border-rose-200"
                  }`}
                >
                  <div className={`text-[11px] font-medium flex items-center gap-1 ${outboxStatusFilter === "Hatalı" ? "text-rose-100" : "text-rose-700"}`}>
                    <AlertTriangle size={12} /> Hatalı
                  </div>
                  <div className="text-lg font-bold mt-0.5">{outboxStats.error}</div>
                </button>
              </div>

              {/* Hızlı Belge No / UUID Durum Sorgulama Çubuğu */}
              <form onSubmit={handleManualStatusLookup} className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                <div className="relative flex-1 min-w-[220px]">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={singleQueryInput}
                    onChange={(e) => setSingleQueryInput(e.target.value)}
                    placeholder="Belge No (Örn: ESL2026...) veya GİB UUID (ETTN) ile tekil durum sorgula..."
                    className="w-full pl-8 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-xs text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <select
                  value={singleQueryChannel}
                  onChange={(e) => setSingleQueryChannel(e.target.value as "E-Fatura" | "E-Arşiv")}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                >
                  <option value="E-Fatura">E-Fatura Kanalı</option>
                  <option value="E-Arşiv">E-Arşiv Kanalı</option>
                </select>
                <button
                  type="submit"
                  disabled={isSingleQuerying}
                  className="px-3.5 py-1.5 bg-slate-800 text-white hover:bg-slate-900 disabled:bg-gray-400 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5"
                >
                  <Search size={13} />
                  {isSingleQuerying ? "Sorgulanıyor..." : "Tekil Sorgula & Güncelle"}
                </button>
              </form>

              {/* Tekil Sorgulama Sonuç Kartı */}
              {singleQueryResult && (
                <div className={`p-3 rounded-lg border text-xs flex flex-wrap items-start justify-between gap-2 ${
                  singleQueryResult.success
                    ? "bg-indigo-50/70 border-indigo-200 text-indigo-950"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}>
                  <div className="space-y-0.5">
                    {singleQueryResult.success ? (
                      <>
                        <div className="font-semibold flex items-center gap-2 flex-wrap">
                          <span>Belge: {singleQueryResult.documentID || "-"}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-700 font-bold">
                            {singleQueryResult.status}
                            {singleQueryResult.stateCode ? ` (GİB Kod: ${singleQueryResult.stateCode})` : ""}
                          </span>
                          {singleQueryResult.responseCode && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                              Yanıt: {singleQueryResult.responseCode}
                            </span>
                          )}
                        </div>
                        <div className="text-gray-700">
                          {singleQueryResult.stateExplanation || singleQueryResult.cause || "Durum alındı."}
                        </div>
                        <div className="text-[11px] text-gray-500 font-mono">
                          UUID: {singleQueryResult.documentUUID || "-"}
                          {singleQueryResult.envelopeUUID ? ` • Zarf: ${singleQueryResult.envelopeUUID}` : ""}
                        </div>
                      </>
                    ) : (
                      <div className="font-medium">{singleQueryResult.error || "Belge bulunamadı."}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSingleQueryResult(null)}
                    className="p-1 hover:bg-white/70 rounded text-gray-500"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Son Toplu Sorgulama Özeti */}
              {lastQuerySummary && (
                <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-gray-700">
                    <span className="font-semibold text-gray-900">Son Kontrol ({lastQuerySummary.checkedAt}):</span>
                    <span>{lastQuerySummary.updatedCount}/{lastQuerySummary.totalQueried} güncellendi</span>
                    {lastQuerySummary.approvedCount > 0 && (
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-medium">
                        {lastQuerySummary.approvedCount} Onaylı
                      </span>
                    )}
                    {lastQuerySummary.pendingCount > 0 && (
                      <span className="px-2 py-0.5 bg-orange-100 text-orange-800 rounded-full font-medium">
                        {lastQuerySummary.pendingCount} Bekliyor
                      </span>
                    )}
                    {lastQuerySummary.rejectedCount > 0 && (
                      <span className="px-2 py-0.5 bg-red-100 text-red-800 rounded-full font-medium">
                        {lastQuerySummary.rejectedCount} Red/İptal
                      </span>
                    )}
                    {lastQuerySummary.errorCount > 0 && (
                      <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-full font-medium">
                        {lastQuerySummary.errorCount} Hatalı
                      </span>
                    )}
                    {lastQuerySummary.notFoundCount > 0 && (
                      <span className="text-gray-500">({lastQuerySummary.notFoundCount} kayıt entegratörde eşleşmedi)</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastQuerySummary(null)}
                    className="p-1 hover:bg-gray-200 rounded text-gray-500"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "Gelen" && (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-gray-600">Tarih Aralığı:</span>
                <input
                  type="date"
                  value={syncStartDate}
                  onChange={(e) => setSyncStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                />
                <span className="text-xs text-gray-400">-</span>
                <input
                  type="date"
                  value={syncEndDate}
                  onChange={(e) => setSyncEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-700"
                />
                <select 
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded-md text-xs font-medium text-gray-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={incomingFilter}
                  onChange={(e) => setIncomingFilter(e.target.value as any)}
                >
                  <option value="Tümü">Tümü</option>
                  <option value="İşlenmedi">İşlenmeyenler</option>
                  <option value="İşlendi">İşlenenler</option>
                </select>
                <button
                  type="button"
                  onClick={() => setDateSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
                  className="px-2.5 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-md text-xs font-medium text-gray-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  title="Tarihe göre sıralama yönünü değiştir"
                >
                  {dateSortOrder === "desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                  <span>{dateSortOrder === "desc" ? "Yeniden Eskiye" : "Eskiden Yeniye"}</span>
                </button>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleSyncInboxFromKolay}
                  disabled={isSyncingInbox}
                  className="px-3.5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
                >
                  <CloudDownload size={15} className={isSyncingInbox ? "animate-pulse" : ""} />
                  {isSyncingInbox ? "Gelenler Çekiliyor..." : "Esila Efatura'dan Çek"}
                </button>
                <label className="px-3.5 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md text-sm font-medium transition-colors flex items-center gap-2 shadow-sm cursor-pointer border border-blue-600">
                  <Upload size={15} /> Toplu XML Yükle
                  <input type="file" accept=".xml" multiple className="hidden" onChange={handleXmlUpload} />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "Şablon" ? (
        <InvoiceTemplateEditor />
      ) : activeTab === "Rapor" ? (
        <EFaturaTaxReportView
          invoices={invoices}
          orders={store.orders || []}
          companyName={store.settings?.companyName}
        />
      ) : activeTab === "Kuyruk" ? (
        <div className="space-y-3 flex-1 lg:min-h-0 flex flex-col min-w-0">
          {/* Kuyruk Kontrol Paneli */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                  <Layers size={18} className="text-indigo-600" />
                  Otomatik Gönderim Kuyruğu
                </h3>
                <p className="text-xs text-gray-500">
                  Kuyruktaki faturalar arka planda Esila Efatura'ya sırayla gönderilir; geçici bağlantı hatalarında otomatik olarak tekrar denenir (en fazla 3 deneme).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-md text-xs font-medium text-indigo-900 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(store.settings.efatura_auto_queue)}
                    onChange={(e) => handleToggleAutoQueue(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Taslakları Otomatik Kuyruğa Al</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleEnqueueAllDrafts(false)}
                  disabled={isEnqueuing || draftCount === 0}
                  className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  <Layers size={14} /> Taslakları Kuyruğa Ekle ({draftCount})
                </button>
                <button
                  type="button"
                  onClick={handleProcessQueueNow}
                  disabled={isProcessingQueue || activeQueueCount === 0}
                  className="px-3 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  <Play size={14} /> {isProcessingQueue ? "Gönderiliyor..." : "Şimdi Çalıştır"}
                </button>
                {(queueStats.failed > 0 || queueStats.retryWait > 0) && (
                  <button
                    type="button"
                    onClick={() => handleRetryQueue()}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 rounded-md text-xs font-medium flex items-center gap-1.5 shadow-sm"
                  >
                    <RotateCcw size={14} /> Başarısızları Yeniden Dene
                  </button>
                )}
                {queueStats.completed > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCompletedQueue}
                    className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-md text-xs font-medium"
                  >
                    Tamamlananları Temizle
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadQueue(false)}
                  disabled={isLoadingQueue}
                  className="p-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-md"
                  title="Kuyruğu Yenile"
                >
                  <RefreshCw size={14} className={isLoadingQueue ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            {/* Özet Kartları */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[11px] font-medium text-amber-800">Sırada Bekleyen</div>
                <div className="text-lg font-bold text-amber-900">{queueStats.pending}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                <div className="text-[11px] font-medium text-blue-800">Gönderiliyor</div>
                <div className="text-lg font-bold text-blue-900">{queueStats.processing}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-orange-50 border border-orange-200">
                <div className="text-[11px] font-medium text-orange-800">Tekrar Deneme</div>
                <div className="text-lg font-bold text-orange-900">{queueStats.retryWait}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-medium text-emerald-800">Tamamlandı</div>
                <div className="text-lg font-bold text-emerald-900">{queueStats.completed}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
                <div className="text-[11px] font-medium text-red-800">Başarısız</div>
                <div className="text-lg font-bold text-red-900">{queueStats.failed}</div>
              </div>
            </div>
          </div>

          {/* Kuyruk Tablosu */}
          <div className="bg-white rounded-xl shadow border border-gray-200 shrink-0 lg:shrink lg:flex-1 lg:min-h-0 overflow-hidden flex flex-col min-w-0 w-full">
            <div className="w-full overflow-x-auto lg:flex-1 lg:overflow-y-auto [-webkit-overflow-scrolling:touch]">
              <table className="w-full min-w-[780px] text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                    <th className="p-3.5 font-medium">Fatura / Resmi No</th>
                    <th className="p-3.5 font-medium">Müşteri</th>
                    <th className="p-3.5 font-medium">Kanal</th>
                    <th className="p-3.5 font-medium text-right">Tutar</th>
                    <th className="p-3.5 font-medium text-center">Deneme</th>
                    <th className="p-3.5 font-medium text-center">Durum</th>
                    <th className="p-3.5 font-medium">Sonuç / Açıklama</th>
                    <th className="p-3.5 font-medium text-center">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {queueJobs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-gray-500 text-sm">
                        Gönderim kuyruğunda kayıt bulunmuyor. Taslaklar sekmesinden toplu olarak veya tekil faturaları kuyruğa ekleyebilirsiniz.
                      </td>
                    </tr>
                  ) : (
                    queueJobs.map((job) => (
                      <tr key={job.id} className="border-b border-gray-100 hover:bg-gray-50/50 text-sm">
                        <td className="p-3.5">
                          <div className="font-mono font-semibold text-gray-900">
                            {job.officialDocumentId || job.invoiceId}
                          </div>
                          {job.officialDocumentId && job.officialDocumentId !== job.invoiceId && (
                            <div className="text-[11px] text-gray-400">Taslak: {job.invoiceId}</div>
                          )}
                        </td>
                        <td className="p-3.5 text-gray-800">{job.customerName}</td>
                        <td className="p-3.5 text-xs text-gray-600">{job.channel === "AUTO" ? "Otomatik" : job.channel}</td>
                        <td className="p-3.5 text-right font-semibold text-gray-800">
                          {Number(job.amount || 0).toLocaleString("tr-TR", {
                            style: "currency",
                            currency: job.currency || "TRY",
                          })}
                        </td>
                        <td className="p-3.5 text-center text-xs font-mono text-gray-600">
                          {job.attempts} / {job.maxAttempts}
                        </td>
                        <td className="p-3.5 text-center">
                          {job.status === "pending" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock size={12} /> Sırada
                            </span>
                          )}
                          {job.status === "processing" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                              <RefreshCw size={12} className="animate-spin" /> Gönderiliyor
                            </span>
                          )}
                          {job.status === "retry_wait" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700 border border-orange-200">
                              <Clock size={12} /> Tekrar Bekliyor
                            </span>
                          )}
                          {job.status === "completed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle size={12} /> Gönderildi
                            </span>
                          )}
                          {job.status === "failed" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                              <AlertTriangle size={12} /> Başarısız
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-xs text-gray-600 max-w-xs">
                          {job.lastError ? (
                            <div className="text-red-600 truncate" title={job.lastError}>
                              {job.lastError}
                            </div>
                          ) : job.status === "completed" ? (
                            <span className="text-emerald-700">Esila Efatura'ya başarıyla iletildi</span>
                          ) : (
                            <span className="text-gray-400">Gönderim sırası bekleniyor</span>
                          )}
                          {job.status === "retry_wait" && job.nextRetryAt && (
                            <div className="text-[11px] text-orange-600">
                              Sonraki deneme: {new Date(job.nextRetryAt).toLocaleTimeString("tr-TR")}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          <div className="flex items-center justify-center gap-1">
                            {(job.status === "failed" || job.status === "retry_wait") && (
                              <button
                                type="button"
                                onClick={() => handleRetryQueue(job.id)}
                                className="p-1.5 text-orange-600 hover:bg-orange-50 rounded"
                                title="Şimdi Yeniden Dene"
                              >
                                <RotateCcw size={15} />
                              </button>
                            )}
                            {job.status !== "processing" && (
                              <button
                                type="button"
                                onClick={() => handleRemoveQueueJob(job.id)}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                title="Kuyruktan Kaldır"
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow border border-gray-200 shrink-0 lg:shrink lg:flex-1 lg:min-h-0 overflow-hidden flex flex-col min-w-0 w-full">
          {selectedIds.length > 0 && (
            <div className="bg-blue-50/50 border-b border-blue-100 p-3 flex justify-between items-center px-4 animate-fade-in no-print flex-wrap gap-2">
              <div className="text-sm font-medium text-blue-800">
                <span className="font-bold">{selectedIds.length}</span> fatura
                seçildi
              </div>
              <div className="flex gap-2 flex-wrap">
                {activeTab === "Taslak" && (
                  <>
                    <button
                      onClick={() => handleEnqueueInvoices(invoices.filter((i) => selectedIds.includes(i.id)), true)}
                      disabled={isEnqueuing}
                      className="px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                    >
                      <Layers size={14} /> {isEnqueuing ? "Ekleniyor..." : "Seçilileri Kuyruğa Al"}
                    </button>
                    <button
                      onClick={handleBulkSend}
                      disabled={isBulkSending}
                      className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                    >
                      <Send size={14} /> {isBulkSending ? "Gönderiliyor..." : "Toplu GİB'e Gönder"}
                    </button>
                  </>
                )}

                {activeTab === "Taslak" && (
                  <button
                    onClick={handleExportExcel}
                    className="px-3 py-1.5 bg-green-600 text-white hover:bg-green-700 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <Download size={14} /> Excel'e Aktar
                  </button>
                )}

                {activeTab === "Giden" && (
                  <button
                    onClick={() => handleQueryStatus(false, "selected")}
                    disabled={isQuerying}
                    className="px-3 py-1.5 bg-orange-600 text-white hover:bg-orange-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                  >
                    <RefreshCw size={14} className={isQuerying ? "animate-spin" : ""} />
                    Seçililerin Durumunu Sorgula
                  </button>
                )}

                <button
                  onClick={handleBulkPrint}
                  className="px-3 py-1.5 bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                >
                  <Printer size={14} /> Toplu PDF İndir
                </button>
                <button
                  onClick={handleBulkJSONDownload}
                  className="px-3 py-1.5 bg-white border border-teal-300 text-teal-700 hover:bg-teal-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-1 shadow-sm"
                >
                  <FileJson size={14} /> GİB JSON İndir
                </button>
              </div>
            </div>
          )}
          <div className="w-full overflow-x-auto lg:flex-1 lg:overflow-y-auto [-webkit-overflow-scrolling:touch]">
            <table className="w-full min-w-[880px] text-left border-collapse">
              <thead className="lg:sticky lg:top-0 lg:z-10">
                <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                  <th className="p-4 w-12 text-center">
                    <input
                      type="checkbox"
                      className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                      checked={
                        selectedIds.length === filtered.length &&
                        filtered.length > 0
                      }
                      onChange={(e) =>
                        setSelectedIds(
                          e.target.checked ? filtered.map((i) => i.id) : [],
                        )
                      }
                    />
                  </th>
                  <th className="p-4 font-medium">
                    <button
                      type="button"
                      onClick={() => setDateSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
                      className="inline-flex items-center gap-1 hover:text-blue-600 transition-colors cursor-pointer uppercase"
                      title={dateSortOrder === "desc" ? "Yeniden eskiye sıralı (değiştirmek için tıklayın)" : "Eskiden yeniye sıralı (değiştirmek için tıklayın)"}
                    >
                      <span>Tarih</span>
                      {dateSortOrder === "desc" ? <ArrowDown size={13} className="text-blue-600" /> : <ArrowUp size={13} className="text-blue-600" />}
                    </button>
                  </th>
                  <th className="p-4 font-medium">Belge No / Ref</th>
                  <th className="p-4 font-medium">Müşteri / Satıcı</th>
                  <th className="p-4 font-medium">Senaryo / Tür</th>
                  <th className="p-4 font-medium text-right">Tutar</th>
                  <th className="p-4 font-medium text-center">Durum</th>
                  <th className="p-4 font-medium text-center">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {paginated.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-gray-500">
                      Bu sekmede gösterilecek bir fatura bulunamadı.
                    </td>
                  </tr>
                ) : (
                  paginated.map((inv, idx) => (
                    <tr
                      key={`${inv.id}-${idx}`}
                      className="border-b border-gray-100 hover:bg-gray-50/50"
                    >
                      <td className="p-4 text-center">
                        <input
                          type="checkbox"
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                          checked={selectedIds.includes(inv.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, inv.id]
                                : prev.filter((id) => id !== inv.id),
                            )
                          }
                        />
                      </td>
                      <td className="p-4 text-sm text-gray-600">
                        {new Date(inv.date).toLocaleDateString("tr-TR")}
                      </td>
                      <td className="p-4 text-sm font-medium text-gray-900">
                        {inv.id}
                        <div className="text-xs font-normal text-gray-500">
                          Sipariş: {inv.orderId}
                        </div>
                      </td>
                      <td className="p-4 text-sm text-gray-700">
                        <div className="font-medium text-gray-900">{inv.customerName}</div>
                        {inv.type === 'Gelen Fatura' ? (
                          <div className="mt-0.5 space-y-0.5 text-[11px] text-gray-500">
                            {((inv as any).supplierTaxNumber || (inv as any).supplierTaxOffice) && (
                              <div>
                                {(inv as any).supplierTaxNumber && (
                                  <span className="font-mono text-gray-700">VKN/TC: {(inv as any).supplierTaxNumber}</span>
                                )}
                                {(inv as any).supplierTaxOffice && (
                                  <span>{(inv as any).supplierTaxNumber ? ' · ' : ''}{(inv as any).supplierTaxOffice}</span>
                                )}
                              </div>
                            )}
                            {((inv as any).supplierEmail || (inv as any).supplierPhone) && (
                              <div className="truncate max-w-[260px]" title={[ (inv as any).supplierEmail, (inv as any).supplierPhone ].filter(Boolean).join(' · ')}>
                                {[(inv as any).supplierEmail, (inv as any).supplierPhone].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            {((inv as any).supplierAddress || (inv as any).supplierDistrict || (inv as any).supplierCity) && (
                              <div
                                className="truncate max-w-[260px] text-gray-400"
                                title={[
                                  (inv as any).supplierAddress,
                                  [(inv as any).supplierDistrict, (inv as any).supplierCity].filter(Boolean).join('/'),
                                ].filter(Boolean).join(', ')}
                              >
                                {[
                                  (inv as any).supplierAddress,
                                  [(inv as any).supplierDistrict, (inv as any).supplierCity].filter(Boolean).join('/'),
                                ].filter(Boolean).join(', ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          (inv as any).customerTaxNumber && (
                            <div className="text-[11px] font-mono text-gray-500 mt-0.5">
                              VKN/TC: {(inv as any).customerTaxNumber}
                            </div>
                          )
                        )}
                      </td>
                      <td className="p-4 text-sm">
                        <span className="font-medium text-gray-700">
                          {inv.type}
                        </span>
                        <div className="text-xs text-gray-500">
                          {inv.scenario} - {getInvoiceTypeDef(inv.invoiceType).shortLabel} ({inv.invoiceType || 'SATIS'})
                        </div>
                        {(inv.invoiceType === 'IADE' || inv.invoiceType === 'TEVKIFATIADE') && (inv as any).returnInvoiceNumber && (
                          <div className="text-[11px] font-mono text-rose-700 mt-0.5">
                            İade Ref: {(inv as any).returnInvoiceNumber}
                            {(inv as any).returnInvoiceDate
                              ? ` (${new Date((inv as any).returnInvoiceDate).toLocaleDateString("tr-TR")})`
                              : ""}
                          </div>
                        )}
                        {(inv.invoiceType === 'TEVKIFAT' || inv.invoiceType === 'TEVKIFATIADE') && (inv as any).withholdingCode && (
                          <div className="text-[11px] font-mono text-amber-700 mt-0.5">
                            Tevkifat {(inv as any).withholdingCode}
                            {(inv as any).withholdingRate ? ` (${(inv as any).withholdingRate})` : ""}
                          </div>
                        )}
                        {inv.invoiceType === 'ISTISNA' && (inv as any).exceptionCode && (
                          <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                            İstisna Kodu: {(inv as any).exceptionCode}
                          </div>
                        )}
                        {inv.invoiceType === 'OZELMATRAH' && (inv as any).specialBaseCode && (
                          <div className="text-[11px] font-mono text-teal-700 mt-0.5">
                            Özel Matrah: {(inv as any).specialBaseCode}
                          </div>
                        )}
                        {inv.invoiceType === 'IHRACKAYITLI' && (inv as any).exportRegisteredCode && (
                          <div className="text-[11px] font-mono text-sky-700 mt-0.5">
                            İhraç Kayıtlı: {(inv as any).exportRegisteredCode}
                          </div>
                        )}
                        {inv.invoiceType === 'KONAKLAMAVERGISI' && (
                          <div className="text-[11px] font-mono text-violet-700 mt-0.5">
                            Konaklama Vergisi (0059 · %{(inv as any).accommodationTaxRate ?? 2})
                          </div>
                        )}
                        {inv.invoiceType === 'SGK' && (
                          <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                            SGK {(inv as any).sgkInvoiceType || ''}{(inv as any).sgkDocumentNo ? ` · ${(inv as any).sgkDocumentNo}` : ''}
                          </div>
                        )}
                        {inv.invoiceType === 'KOMISYONCU' && (inv as any).halKunyeNo && (
                          <div className="text-[11px] font-mono text-lime-700 mt-0.5">
                            Künye: {(inv as any).halKunyeNo}
                          </div>
                        )}
                        {(inv.invoiceType === 'SARJ' || inv.invoiceType === 'SARJANLIK') && (
                          <div className="text-[11px] font-mono text-cyan-700 mt-0.5">
                            Şarj{(inv as any).vehiclePlate ? ` · ${(inv as any).vehiclePlate}` : ''}{(inv as any).chargingStationId ? ` (${(inv as any).chargingStationId})` : ''}
                          </div>
                        )}
                        {inv.invoiceType === 'YATIRIMTESVIK' && (inv as any).investmentIncentiveNo && (
                          <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
                            Teşvik Belge: {(inv as any).investmentIncentiveNo}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-sm font-bold text-right text-gray-800 tabular-nums">
                        {Number(inv.amount || 0).toLocaleString("tr-TR", {
                          style: "currency",
                          currency: inv.currency || store.orders?.find(o => o.id === inv.orderId)?.currency || "TRY",
                        })}
                        {(inv.invoiceType === 'TEVKIFAT' || inv.invoiceType === 'TEVKIFATIADE') && Number((inv as any).withholdingAmount || 0) > 0 && (
                          <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                            Tevkifat: -
                            {Number((inv as any).withholdingAmount).toLocaleString("tr-TR", {
                              style: "currency",
                              currency: inv.currency || "TRY",
                            })}
                          </div>
                        )}
                        {inv.invoiceType === 'KONAKLAMAVERGISI' && Number((inv as any).accommodationTaxAmount || 0) > 0 && (
                          <div className="text-[11px] font-medium text-violet-700 mt-0.5">
                            Konaklama: +
                            {Number((inv as any).accommodationTaxAmount).toLocaleString("tr-TR", {
                              style: "currency",
                              currency: inv.currency || "TRY",
                            })}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        {inv.status === "Taslak" && (
                          <span className="inline-flex items-center gap-1 bg-yellow-50 text-yellow-700 px-2.5 py-1 rounded-full text-xs font-medium border border-yellow-200">
                            <Clock size={12} /> Taslak
                          </span>
                        )}
                        {(inv.status === "Gönderildi" || inv.status === "Bekliyor") && (
                          <span className="inline-flex items-center gap-1 bg-orange-50 text-orange-700 px-2.5 py-1 rounded-full text-xs font-medium border border-orange-200">
                            <Clock size={12} /> GİB'de Bekliyor
                          </span>
                        )}
                        {inv.status === "Onaylandı" && (
                          <div className="flex flex-col gap-1 items-center">
                            <span className="inline-flex items-center gap-1 bg-green-50 text-green-700 px-2.5 py-1 rounded-full text-xs font-medium border border-green-200">
                              <CheckCircle size={12} /> GİB Onaylı
                            </span>
                            {(inv as any).isProcessed && (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full text-xs font-medium border border-emerald-200">
                                İşlendi
                              </span>
                            )}
                          </div>
                        )}
                        {inv.status === "Reddedildi" && (
                          <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 px-2.5 py-1 rounded-full text-xs font-medium border border-red-200">
                            <X size={12} /> Reddedildi
                          </span>
                        )}
                        {inv.status === "Hatalı" && (
                          <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 px-2.5 py-1 rounded-full text-xs font-medium border border-red-200">
                            <X size={12} /> Hatalı
                          </span>
                        )}
                        {(inv as any).gibStatusCode && (
                          <div className="mt-1 text-[10px] font-mono text-gray-500">
                            GİB Kod: {(inv as any).gibStatusCode}
                          </div>
                        )}
                        {(inv as any).responseCode && (
                          <div className="mt-0.5 text-[10px] font-semibold text-indigo-700">
                            Yanıt: {(inv as any).responseCode}
                          </div>
                        )}
                        {(inv as any).gibStatusExplanation && (
                          <div
                            className="mt-0.5 text-[11px] text-gray-500 max-w-[180px] truncate mx-auto"
                            title={(inv as any).gibStatusExplanation}
                          >
                            {(inv as any).gibStatusExplanation}
                          </div>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <div className="flex justify-center items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => void openInvoicePreview(inv)}
                            className="px-2 py-1.5 bg-gray-50 text-gray-600 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                            title="Önizleme"
                          >
                            <Eye size={16} />
                          </button>
                          {inv.status === "Taslak" ? (
                            <>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setManualModalSeed(null);
                                    setEditInvoice(inv);
                                  }}
                                  className="px-2 py-1.5 bg-gray-50 text-emerald-600 hover:bg-emerald-50 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                                  title="Faturayı Düzenle"
                                >
                                  <Edit size={16} />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  onClick={(e) => handleDeleteInvoice(inv, e)}
                                  className="px-2 py-1.5 bg-gray-50 text-red-600 hover:bg-red-50 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1"
                                  title="Sil"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                              <button
                                onClick={() => handleEnqueueInvoices([inv], false)}
                                disabled={isEnqueuing}
                                className="px-2 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1"
                                title="Otomatik Gönderim Kuyruğuna Ekle"
                              >
                                <Layers size={14} />
                              </button>
                              <button
                                onClick={() => handleSendToPortal(inv.id)}
                                disabled={isSendingId === inv.id}
                                className="px-3 py-1.5 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1 shadow-sm"
                              >
                                <Send size={13} /> {isSendingId === inv.id ? "Gönderiliyor..." : "GİB'e Gönder"}
                              </button>
                            </>
                          ) : (
                            <div className="flex gap-1 items-center flex-wrap justify-center">
                              {inv.type === 'Gelen Fatura' && !(inv as any).isProcessed && (
                                <button
                                  onClick={() => handleProcessIncomingInvoice(inv)}
                                  disabled={isProcessingIncoming}
                                  className="px-2.5 py-1.5 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1 shadow-sm"
                                  title="Cari, Ürün ve Depoya İşle"
                                >
                                  <Check size={14} /> İşle
                                </button>
                              )}
                              {inv.type === 'Gelen Fatura' &&
                                String(inv.scenario || '').toUpperCase().includes('TICARI') &&
                                !(inv as any).responseCode &&
                                (inv as any).uuid && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setAppResponseReason("Fatura kabul edildi.");
                                        setAppResponseModal({ invoice: inv, responseCode: "KABUL" });
                                      }}
                                      className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded"
                                      title="Ticari Faturayı Kabul Et"
                                    >
                                      <ThumbsUp size={15} />
                                    </button>
                                    <button
                                      onClick={() => {
                                        setAppResponseReason("");
                                        setAppResponseModal({ invoice: inv, responseCode: "RED" });
                                      }}
                                      className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 rounded"
                                      title="Ticari Faturayı Reddet"
                                    >
                                      <ThumbsDown size={15} />
                                    </button>
                                  </>
                                )}
                              {inv.type !== 'Gelen Fatura' && (
                                <button
                                  onClick={() => handleQuerySingleInvoice(inv)}
                                  disabled={queryingInvoiceId === inv.id}
                                  className="p-1.5 text-orange-600 hover:bg-orange-50 rounded disabled:opacity-50"
                                  title="Esila Efatura'dan GİB Durumunu Sorgula"
                                >
                                  <RefreshCw size={15} className={queryingInvoiceId === inv.id ? "animate-spin" : ""} />
                                </button>
                              )}
                              <button
                                onClick={() => handleDownloadOfficialDoc(inv, "PDF")}
                                disabled={downloadingId === `${inv.id}-PDF`}
                                className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded disabled:opacity-50"
                                title="Resmi GİB PDF İndir"
                              >
                                <Download size={16} />
                              </button>
                              <button 
                                onClick={() => {
                                  if ((inv as any).xmlContent) {
                                    const element = document.createElement("a");
                                    const file = new Blob([(inv as any).xmlContent], { type: "application/xml" });
                                    const url = URL.createObjectURL(file);
                                    element.href = url;
                                    element.download = `${inv.id}.xml`;
                                    document.body.appendChild(element);
                                    element.click();
                                    document.body.removeChild(element);
                                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                                  } else {
                                    handleDownloadOfficialDoc(inv, "XML");
                                  }
                                }}
                                disabled={downloadingId === `${inv.id}-XML`}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded disabled:opacity-50"
                                title="UBL-TR XML İndir"
                              >
                                <FileText size={16} />
                              </button>
                              <button 
                                onClick={() => {
                                  setSelectedIds([inv.id]);
                                  setTimeout(handleBulkJSONDownload, 50);
                                }}
                                className="p-1.5 text-teal-600 hover:bg-teal-50 rounded" title="GİB JSON İndir">
                                <FileJson size={16} />
                              </button>
                              {inv.type !== 'Gelen Fatura' && inv.status !== 'Reddedildi' && (inv as any).uuid && (
                                <button
                                  onClick={() => {
                                    setCancelReason("Müşteri talebi ile iptal");
                                    setCancelModalInvoice(inv);
                                  }}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                  title="Esila Efatura Üzerinden İptal Et"
                                >
                                  <Ban size={15} />
                                </button>
                              )}
                              {canDelete && (inv.type === 'Gelen Fatura' || inv.status === 'Hatalı') && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteInvoice(inv, e)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded inline-flex items-center gap-1"
                                  title="Sil"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pagination 
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            itemsPerPage={itemsPerPage}
            onItemsPerPageChange={setItemsPerPage}
            totalItems={filtered.length}
          />
        </div>
      )}

      {/* Önizleme Modalı */}
      {previewInvoice && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 print:hidden">
              <div>
                <h3 className="text-xl font-bold text-gray-800">
                  E-Fatura Önizlemesi
                </h3>
                <p className="text-sm text-gray-500">
                  Belge No: {previewInvoice.id}
                </p>
              </div>
              
              {/* Optional: Layout Type Toggle if you want to switch between A4 and 80mm */}
              <div className="flex bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => setPrintType('A4')}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === 'A4' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  A4
                </button>
                <button
                  onClick={() => setPrintType('80mm')}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === '80mm' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                >
                  80mm
                </button>
                {previewInvoice?.xmlContent && (
                  <button
                    onClick={() => setPrintType('XML')}
                    className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${printType === 'XML' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}
                  >
                    Orijinal Görünüm
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {previewInvoice.type === 'Gelen Fatura' && !previewInvoice.isProcessed && (
                  <div className="flex items-center gap-2">
                    <select
                      value={targetWarehouseName}
                      onChange={(e) => setTargetWarehouseName(e.target.value)}
                      className="px-2.5 py-2 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-700"
                      title="Ürünlerin ekleneceği depo"
                    >
                      <option value="Gelen Fatura">Depo: Gelen Fatura</option>
                      {(store.warehouses || [])
                        .filter((w: any) => w.name && w.name !== 'Gelen Fatura')
                        .map((w: any) => (
                          <option key={w.id} value={w.name}>
                            Depo: {w.name}
                          </option>
                        ))}
                    </select>
                    <button
                      onClick={() => handleProcessIncomingInvoice(previewInvoice)}
                      disabled={isProcessingIncoming}
                      className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                    >
                      <Check size={16} /> {isProcessingIncoming ? 'İşleniyor...' : 'Faturalaştır & İşle'}
                    </button>
                  </div>
                )}
                {previewInvoice.type === 'Gelen Fatura' && previewInvoice.isProcessed && (
                  <span className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-sm font-medium flex items-center gap-2">
                    <CheckCircle size={15} /> İşlendi {previewInvoice.warehouseName ? `(${previewInvoice.warehouseName})` : ''}
                  </span>
                )}
                <button
                  onClick={handleDownloadModalPDF}
                  className="px-4 py-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                >
                  <Download size={16} /> PDF İndir
                </button>
                <button
                  onClick={() => {
                    setTimeout(() => window.print(), 100);
                  }}
                  className="px-4 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-medium transition-colors flex items-center gap-2"
                >
                  <Printer size={16} /> Yazdır
                </button>
                <button
                  onClick={() => setPreviewInvoice(null)}
                  className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {previewInvoice.type === 'Gelen Fatura' && !invoiceCustomer && (
              <div className="mx-4 mt-4 p-4 bg-orange-50 border border-orange-200 rounded-lg flex items-center justify-between no-print shadow-sm">
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold text-orange-800">Cari Eşleşmesi Bulunamadı</h3>
                  <p className="text-xs text-orange-700"> Sisteminizde VKN/TCKN ({previewInvoice.supplierTaxNumber || 'Belirtilmemiş'}) veya ünvan ({previewInvoice.customerName}) ile eşleşen bir cari kart bulunmuyor. </p>
                </div>
                <button
                  onClick={() => {
                    const newCustomer = {
                       id: `CUS-${Date.now()}`,
                       customerType: previewInvoice.supplierTaxNumber?.length === 11 ? 'Şahıs' as const : 'Tüzel' as const,
                       type: 'Satıcı' as const,
                       name: previewInvoice.supplierName || previewInvoice.customerName,
                       companyName: previewInvoice.supplierName || previewInvoice.customerName,
                       email: previewInvoice.supplierEmail || '',
                       phone: previewInvoice.supplierPhone || '',
                       address: previewInvoice.supplierAddress || '',
                       city: previewInvoice.supplierCity || '',
                       district: previewInvoice.supplierDistrict || '',
                       taxNumber: previewInvoice.supplierTaxNumber || '',
                       taxOffice: previewInvoice.supplierTaxOffice || '',
                       balance: 0,
                       status: 'Aktif' as const,
                    };
                    if (store.setCustomers) {
                       store.setCustomers((prev: any) => [...(prev || []), newCustomer]);
                    }
                    toast.success("Cari kart tüm fatura bilgileriyle oluşturuldu ve eşleştirildi.");
                  }}
                  className="px-4 py-2 bg-orange-600 text-white hover:bg-orange-700 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shadow-sm"
                >
                  Hızlı Cari Kart Oluştur
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-gray-50 print:p-0 print:bg-white flex justify-center">
              {printType === 'XML' && previewInvoice?.xmlContent ? (
                  <iframe 
                      src={URL.createObjectURL(new Blob([previewInvoice.xmlContent], { type: 'application/xml' }))} 
                      className="w-full bg-white border border-gray-200 shadow-sm mx-auto min-h-[297mm] max-w-5xl" 
                      title="XML Preview"
                  />
              ) : printType === 'A4' ? (
                <div className="print-target">
                  {(() => {
                    const resolvedTemplate = resolveInvoiceTemplate(store.settings);
                    let rawItems: any[] =
                      (previewInvoice as any).items && (previewInvoice as any).items.length > 0
                        ? (previewInvoice as any).items
                        : invoiceOrder && invoiceOrder.items && invoiceOrder.items.length > 0
                        ? invoiceOrder.items
                        : [];

                    if (rawItems.length === 0 && previewInvoice?.orderId) {
                      const linkedTicket = store.serviceTickets?.find(
                        (t) => String(t.id) === String(previewInvoice.orderId)
                      );
                      if (linkedTicket) {
                        const tRate = Number(linkedTicket.taxRate ?? 20);
                        rawItems = [
                          ...(linkedTicket.materialsUsed || []).map((m) => ({
                            productId: m.productId,
                            productName: m.productName || `${linkedTicket.deviceType || 'Teknik Servis'} Yedek Parça`,
                            quantity: Number(m.quantity) || 1,
                            unit: m.unit || 'Adet',
                            netPrice: Number(m.unitPrice) || 0,
                            taxRate: tRate,
                          })),
                          ...(Number(linkedTicket.laborFee) > 0
                            ? [{
                                productId: `LABOR-${linkedTicket.id}`,
                                productName: linkedTicket.deviceType
                                  ? `${linkedTicket.deviceType} - Servis / İşçilik Hizmeti`
                                  : 'Teknik Servis / İşçilik Hizmeti',
                                quantity: 1,
                                unit: 'Hizmet',
                                netPrice: Number(linkedTicket.laborFee),
                                taxRate: tRate,
                              }]
                            : []),
                        ];
                      }
                    }

                    if (rawItems.length === 0 && previewInvoice?.xmlContent && String(previewInvoice.xmlContent).includes('Invoice')) {
                      try {
                        const fallbackParsed = parseUblXmlToInvoice(
                          previewInvoice.xmlContent,
                          store.products || [],
                          previewInvoice.type === 'Gelen Fatura' ? 'incoming' : 'outgoing'
                        );
                        if (fallbackParsed?.items && fallbackParsed.items.length > 0) {
                          rawItems = fallbackParsed.items;
                        }
                      } catch {}
                    }

                    const docItems =
                      rawItems.length > 0
                        ? rawItems.map((item: any) => {
                            const taxRate = Number(item.taxRate ?? 20);
                            const hasDirectNet =
                              item.netPrice !== undefined && item.netPrice !== null && Number(item.netPrice) > 0;
                            const hasOnlyUnitPrice =
                              !hasDirectNet &&
                              item.unitPrice !== undefined &&
                              item.unitPrice !== null &&
                              (item.price === undefined || item.price === null);
                            const unitPriceExclTax = hasDirectNet
                              ? Number(item.netPrice)
                              : hasOnlyUnitPrice
                              ? Number(item.unitPrice)
                              : Number(item.price || item.unitPrice || 0) / (1 + taxRate / 100);
                            return {
                              code:
                                store.products?.find((p) => p.id === item.productId)?.code ||
                                item.code ||
                                '',
                              name: item.productName || item.name || 'Mal / Hizmet',
                              quantity: Number(item.quantity || 1),
                              unit: item.unit || 'Adet',
                              unitPriceExclTax,
                              discountRate: Number(item.discountRate ?? item.discount ?? 0),
                              taxRate,
                            };
                          })
                        : [
                            {
                              code: '1K',
                              name: isLoadingPreviewLines
                                ? 'Fatura satırları web servisten yükleniyor...'
                                : 'Muhtelif Ürün / Hizmet Satışı',
                              quantity: 1,
                              unit: 'Adet',
                              unitPriceExclTax: Number(previewInvoice.amount || 0) / 1.2,
                              taxRate: 20,
                            },
                          ];

                    const previewTevkifat = getTevkifatByCode((previewInvoice as any).withholdingCode);
                    const previewIsWithholding =
                      previewInvoice.invoiceType === 'TEVKIFAT' || previewInvoice.invoiceType === 'TEVKIFATIADE';
                    const previewWithholdingFraction = (() => {
                      if (!previewIsWithholding) return undefined;
                      if (previewTevkifat) return previewTevkifat.numerator / previewTevkifat.denominator;
                      const rawRate = String((previewInvoice as any).withholdingRate || '');
                      const match = rawRate.match(/^(\d+)\s*\/\s*(\d+)$/);
                      if (match && Number(match[2]) > 0) {
                        return Number(match[1]) / Number(match[2]);
                      }
                      const numeric = Number(rawRate);
                      if (Number.isFinite(numeric) && numeric > 0 && numeric <= 1) return numeric;
                      return undefined;
                    })();

                    const extraDocNotes: string[] = [];
                    if (
                      (previewInvoice.invoiceType === 'IADE' || previewInvoice.invoiceType === 'TEVKIFATIADE') &&
                      (previewInvoice as any).returnInvoiceNumber
                    ) {
                      const retDate = (previewInvoice as any).returnInvoiceDate
                        ? ` (${new Date((previewInvoice as any).returnInvoiceDate).toLocaleDateString('tr-TR')})`
                        : '';
                      extraDocNotes.push(`İade Edilen Fatura: ${(previewInvoice as any).returnInvoiceNumber}${retDate}`);
                    }
                    if (previewIsWithholding && (previewInvoice as any).withholdingCode) {
                      const codeLabel = previewTevkifat
                        ? `${previewTevkifat.code} - ${previewTevkifat.name} (${previewTevkifat.ratioLabel})`
                        : `${(previewInvoice as any).withholdingCode}${
                            (previewInvoice as any).withholdingReason
                              ? ` - ${(previewInvoice as any).withholdingReason}`
                              : ''
                          }`;
                      extraDocNotes.push(`Tevkifat Kodu: ${codeLabel}`);
                    }
                    if (previewInvoice.invoiceType === 'OZELMATRAH' && (previewInvoice as any).specialBaseCode) {
                      extraDocNotes.push(
                        `Özel Matrah Kodu: ${(previewInvoice as any).specialBaseCode}${
                          (previewInvoice as any).specialBaseReason ? ` - ${(previewInvoice as any).specialBaseReason}` : ''
                        }`
                      );
                    }
                    if (previewInvoice.invoiceType === 'IHRACKAYITLI') {
                      extraDocNotes.push(
                        `3065 sayılı KDV Kanununun 11/1-c maddesi hükümlerine göre, ihraç edilmek şartıyla teslim edildiğinden KDV tahsil edilmemiştir. (${(previewInvoice as any).exportRegisteredCode || '701'})`
                      );
                    }
                    if (previewInvoice.invoiceType === 'SGK' && (previewInvoice as any).sgkDocumentNo) {
                      extraDocNotes.push(
                        `SGK ${(previewInvoice as any).sgkInvoiceType || ''} · Döküm No: ${(previewInvoice as any).sgkDocumentNo}`
                      );
                    }
                    if (previewInvoice.invoiceType === 'KOMISYONCU' && (previewInvoice as any).halKunyeNo) {
                      extraDocNotes.push(`Hal Künye No: ${(previewInvoice as any).halKunyeNo}`);
                    }
                    if (
                      (previewInvoice.invoiceType === 'SARJ' || previewInvoice.invoiceType === 'SARJANLIK') &&
                      ((previewInvoice as any).chargingStationId || (previewInvoice as any).vehiclePlate)
                    ) {
                      extraDocNotes.push(
                        `Elektrikli Araç Şarj${(previewInvoice as any).chargingStationId ? ` · İstasyon: ${(previewInvoice as any).chargingStationId}` : ''}${
                          (previewInvoice as any).vehiclePlate ? ` · Plaka: ${(previewInvoice as any).vehiclePlate}` : ''
                        }`
                      );
                    }
                    if (previewInvoice.invoiceType === 'YATIRIMTESVIK' && (previewInvoice as any).investmentIncentiveNo) {
                      extraDocNotes.push(
                        `Yatırım Teşvik Belge No: ${(previewInvoice as any).investmentIncentiveNo}`
                      );
                    }
                    const previewNoteStr = String((previewInvoice as any).notes || (previewInvoice as any).note || '').trim();
                    if (previewNoteStr) {
                      extraDocNotes.push(previewNoteStr);
                    }

                    const isIncomingPreview = previewInvoice.type === 'Gelen Fatura';
                    const previewSellerInfo = isIncomingPreview
                      ? {
                          companyName:
                            (previewInvoice as any).supplierName ||
                            previewInvoice.customerName ||
                            invoiceCustomer?.companyName ||
                            invoiceCustomer?.name ||
                            'Satıcı Firma',
                          address:
                            (previewInvoice as any).supplierAddress ||
                            invoiceCustomer?.address ||
                            '',
                          city:
                            (previewInvoice as any).supplierCity ||
                            invoiceCustomer?.city ||
                            '',
                          district:
                            (previewInvoice as any).supplierDistrict ||
                            invoiceCustomer?.district ||
                            '',
                          phone:
                            (previewInvoice as any).supplierPhone ||
                            invoiceCustomer?.phone ||
                            '',
                          email:
                            (previewInvoice as any).supplierEmail ||
                            invoiceCustomer?.email ||
                            '',
                          taxOffice:
                            (previewInvoice as any).supplierTaxOffice ||
                            invoiceCustomer?.taxOffice ||
                            '',
                          taxNumber:
                            (previewInvoice as any).supplierTaxNumber ||
                            invoiceCustomer?.taxNumber ||
                            (invoiceCustomer as any)?.tcNo ||
                            '',
                        }
                      : {
                          companyName: store.settings?.companyName,
                          address: store.settings?.address,
                          city: (store.settings as any)?.city,
                          district: (store.settings as any)?.district,
                          phone: store.settings?.phone,
                          email: store.settings?.email,
                          taxOffice: store.settings?.taxOffice,
                          taxNumber: store.settings?.taxNumber,
                        };

                    const previewCustomerInfo = isIncomingPreview
                      ? {
                          name: store.settings?.companyName || 'Alıcı Firma',
                          address: store.settings?.address || '',
                          district: (store.settings as any)?.district || '',
                          city: (store.settings as any)?.city || '',
                          country: 'Türkiye',
                          taxOffice: store.settings?.taxOffice || '',
                          taxNumber: store.settings?.taxNumber || '',
                          phone: store.settings?.phone || '',
                          email: store.settings?.email || '',
                        }
                      : {
                          name: previewInvoice.customerName || invoiceCustomer?.name || 'Müşteri',
                          address: invoiceCustomer?.address || (previewInvoice as any).customerAddress || '',
                          district: invoiceCustomer?.district || (previewInvoice as any).customerDistrict || '',
                          city: invoiceCustomer?.city || (previewInvoice as any).customerCity || '',
                          country: 'Türkiye',
                          taxOffice: invoiceCustomer?.taxOffice || (previewInvoice as any).customerTaxOffice || '',
                          taxNumber:
                            invoiceCustomer?.taxNumber ||
                            (invoiceCustomer as any)?.tcNo ||
                            (previewInvoice as any).customerTaxNumber ||
                            '',
                          phone: invoiceCustomer?.phone || (previewInvoice as any).customerPhone || '',
                          email: invoiceCustomer?.email || (previewInvoice as any).customerEmail || '',
                        };

                    const previewExchangeRate = Number((previewInvoice as any).exchangeRate || (invoiceOrder as any)?.exchangeRate || 0);
                    const previewOriginalCurrency =
                      (previewInvoice as any).originalCurrency ||
                      (previewInvoice.currency === 'TRY' &&
                      (invoiceOrder as any)?.currency &&
                      String((invoiceOrder as any).currency).toUpperCase() !== 'TRY'
                        ? String((invoiceOrder as any).currency).toUpperCase()
                        : undefined);
                    const previewOriginalTotal =
                      Number((previewInvoice as any).originalTotal || 0) ||
                      (previewOriginalCurrency && invoiceOrder ? Number(invoiceOrder.total || 0) : undefined);
                    const previewOrderDiscount = Number((invoiceOrder as any)?.discountTotal || 0);
                    const adjustedExtraDiscount =
                      previewOriginalCurrency && previewInvoice.currency === 'TRY' && previewExchangeRate > 0
                        ? Math.round((previewOrderDiscount * previewExchangeRate + Number.EPSILON) * 100) / 100
                        : previewOrderDiscount;

                    return (
                      <EFaturaDocument
                        id="invoice-preview"
                        template={resolvedTemplate}
                        seller={previewSellerInfo}
                        invoice={{
                          invoiceNo: previewInvoice.id,
                          ettn:
                            (previewInvoice as any).uuid ||
                            `${previewInvoice.id.toLowerCase()}-e-fatura-ettn`,
                          date: previewInvoice.date,
                          scenario: previewInvoice.scenario || 'TICARIFATURA',
                          invoiceType: previewInvoice.invoiceType || 'SATIS',
                          currency: previewInvoice.currency || (invoiceOrder as any)?.currency || 'TRY',
                          exchangeRate: previewExchangeRate > 0 ? previewExchangeRate : undefined,
                          originalCurrency: previewOriginalCurrency,
                          originalTotal: previewOriginalTotal,
                          exchangeRateDate: (previewInvoice as any).exchangeRateDate || previewInvoice.date,
                          orderNo: previewInvoice.orderId || invoiceOrder?.id,
                          proposalNo:
                            (previewInvoice as any).proposalId || (invoiceOrder as any)?.proposalId,
                          extraDiscountTotal: adjustedExtraDiscount,
                          withholdingRate: previewWithholdingFraction,
                          accommodationTaxRate:
                            previewInvoice.invoiceType === 'KONAKLAMAVERGISI'
                              ? Number((previewInvoice as any).accommodationTaxRate ?? 2)
                              : undefined,
                          notesOverride: extraDocNotes.length > 0 ? extraDocNotes.join('\n') : undefined,
                          customer: previewCustomerInfo,
                          items: docItems,
                        }}
                      />
                    );
                  })()}
                </div>
              ) : (
                <ThermalEArsiv previewInvoice={previewInvoice} invoiceOrder={invoiceOrder} store={store} invoiceCustomer={invoiceCustomer} />
              )}
            </div>
          </div>
        </div>
      )}

      {pendingIncomingInvoices.length > 0 && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b">
              <div>
                <h2 className="text-xl font-bold text-gray-800">Toplu XML Yükleme Onayı</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Onayladığınızda faturalar carilere, ürünlere ve seçilen depoya otomatik işlenir.
                </p>
              </div>
              <button
                onClick={() => setPendingIncomingInvoices([])}
                disabled={isProcessingIncoming}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="px-4 py-3 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-blue-900 font-medium">
                <WarehouseIcon size={16} className="text-blue-600" />
                <span>Ürünlerin Ekleneceği Hedef Depo:</span>
              </div>
              <select
                value={targetWarehouseName}
                onChange={(e) => setTargetWarehouseName(e.target.value)}
                disabled={isProcessingIncoming}
                className="px-3 py-1.5 bg-white border border-blue-200 rounded-lg text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Gelen Fatura">Gelen Fatura (Varsayılan)</option>
                {(store.warehouses || [])
                  .filter((w: any) => w.name && w.name !== 'Gelen Fatura')
                  .map((w: any) => (
                    <option key={w.id} value={w.name}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="p-4 flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                    <th className="p-3">Fatura No</th>
                    <th className="p-3">Tarih</th>
                    <th className="p-3">VKN / TCKN & V.D.</th>
                    <th className="p-3">Ünvan / İletişim / Adres</th>
                    <th className="p-3 text-center">Kalem</th>
                    <th className="p-3">KDV</th>
                    <th className="p-3 text-right">Tutar</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingIncomingInvoices.map((inv, idx) => (
                    <tr key={idx} className="border-b last:border-0 hover:bg-gray-50 border-gray-100">
                      <td className="p-3 font-medium text-gray-900 align-top">{inv.id}</td>
                      <td className="p-3 text-gray-600 align-top whitespace-nowrap">{new Date(inv.date).toLocaleDateString('tr-TR')}</td>
                      <td className="p-3 text-gray-600 align-top">
                        <div className="font-mono text-gray-800">{inv.supplierTaxNumber || '-'}</div>
                        {inv.supplierTaxOffice && (
                          <div className="text-[11px] text-gray-500">{inv.supplierTaxOffice}</div>
                        )}
                      </td>
                      <td className="p-3 text-gray-700 align-top">
                        <div className="font-medium text-gray-900">{inv.supplierName || inv.customerName}</div>
                        {(inv.supplierEmail || inv.supplierPhone) && (
                          <div className="text-[11px] text-gray-600 mt-0.5">
                            {[inv.supplierEmail, inv.supplierPhone].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        {(inv.supplierAddress || inv.supplierDistrict || inv.supplierCity) && (
                          <div className="text-[11px] text-gray-500 mt-0.5">
                            {[
                              inv.supplierAddress,
                              [inv.supplierDistrict, inv.supplierCity].filter(Boolean).join(' / '),
                              inv.supplierPostalZone,
                            ].filter(Boolean).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center text-gray-600 align-top whitespace-nowrap">{inv.items?.length || 0} ürün</td>
                      <td className="p-3 text-gray-600 align-top whitespace-nowrap">{Number(inv.taxTotal || 0).toLocaleString("tr-TR", { style: "currency", currency: inv.currency || "TRY" })}</td>
                      <td className="p-3 text-right font-medium text-emerald-600 align-top whitespace-nowrap">
                        {Number(inv.total || 0).toLocaleString("tr-TR", { style: "currency", currency: inv.currency || "TRY" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2 p-4 border-t bg-gray-50">
               <button
                 onClick={() => setPendingIncomingInvoices([])}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors"
               >
                 İptal
               </button>
               <button
                 onClick={async () => {
                    setIsProcessingIncoming(true);
                    try {
                      const existingIds = new Set((store.eInvoices || []).map((i: any) => String(i.id)));
                      const toAdd = pendingIncomingInvoices.filter((inv) => !existingIds.has(String(inv.id)));
                      for (const inv of toAdd) {
                        await apiFetch('/api/e_invoices', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(inv),
                        });
                      }
                      store.hydrateEInvoices([...(store.eInvoices || []), ...toAdd]);
                      setPendingIncomingInvoices([]);
                      toast.success(`${toAdd.length} adet fatura listeye eklendi (henüz işlenmedi).`);
                    } catch (err: any) {
                      toast.error(`Faturalar kaydedilirken hata oluştu: ${err?.message || ''}`);
                    } finally {
                      setIsProcessingIncoming(false);
                    }
                 }}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-sm font-medium transition-colors"
               >
                 Sadece Listeye Ekle
               </button>
               <button
                 onClick={async () => {
                    const results = await processIncomingInvoices(pendingIncomingInvoices, targetWarehouseName);
                    if (results.length > 0) {
                      setPendingIncomingInvoices([]);
                    }
                 }}
                 disabled={isProcessingIncoming}
                 className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
               >
                 <Check size={16} /> {isProcessingIncoming ? 'İşleniyor...' : 'Onayla ve Cari / Stoklara İşle'}
               </button>
            </div>
          </div>
        </div>
      )}

      {/* Giden Faturalar Toplu XML İçe Aktarma Onay Modalı */}
      {pendingOutgoingInvoices.length > 0 && (() => {
        const existingIdSet = new Set((store.eInvoices || []).map((i: any) => String(i.id)));
        const existingUuidSet = new Set(
          (store.eInvoices || []).map((i: any) => String(i.uuid || '').trim()).filter(Boolean)
        );
        const newOnly = pendingOutgoingInvoices.filter(
          (inv) =>
            !existingIdSet.has(String(inv.id)) &&
            !(inv.uuid && existingUuidSet.has(String(inv.uuid).trim()))
        );
        const totalKdvSum = newOnly.reduce((s, inv) => s + (Number(inv.taxTotal) || 0), 0);
        const totalGrandSum = newOnly.reduce((s, inv) => s + (Number(inv.total || inv.amount) || 0), 0);

        return (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between p-4 border-b border-gray-200">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">
                    Giden Fatura XML İçe Aktarma Onayı
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    UBL-TR e-Fatura ve e-Arşiv XML dosyalarından alıcı, kalem, KDV ve GİB vergi detayları otomatik ayrıştırıldı.
                  </p>
                </div>
                <button
                  onClick={() => setPendingOutgoingInvoices([])}
                  disabled={isProcessingOutgoingXml}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950">
                    <span>Kayıt Durumu:</span>
                    <select
                      value={outgoingImportStatus}
                      onChange={(e) =>
                        setOutgoingImportStatus(e.target.value as 'Onaylandı' | 'Gönderildi' | 'Taslak')
                      }
                      disabled={isProcessingOutgoingXml}
                      className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="Onaylandı">GİB Onaylı (Onaylandı)</option>
                      <option value="Gönderildi">Gönderildi (Bekliyor)</option>
                      <option value="Taslak">Taslak Olarak Kaydet</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={outgoingImportCreateCustomers}
                      onChange={(e) => setOutgoingImportCreateCustomers(e.target.checked)}
                      disabled={isProcessingOutgoingXml}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Olmayan Alıcı Carileri Otomatik Oluştur</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={outgoingImportPostBalance}
                      onChange={(e) => setOutgoingImportPostBalance(e.target.checked)}
                      disabled={isProcessingOutgoingXml}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Cari Bakiyesine Satış Olarak İşle</span>
                  </label>
                </div>

                <div className="text-xs font-semibold text-emerald-800 tabular-nums">
                  {newOnly.length} yeni fatura · Toplam:{' '}
                  {totalGrandSum.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}
                </div>
              </div>

              <div className="p-4 flex-1 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 uppercase text-gray-500">
                      <th className="p-2.5">Fatura No</th>
                      <th className="p-2.5">Tarih</th>
                      <th className="p-2.5">Kanal</th>
                      <th className="p-2.5">GİB Tip</th>
                      <th className="p-2.5">Alıcı VKN/TCKN</th>
                      <th className="p-2.5">Alıcı Ünvan</th>
                      <th className="p-2.5 text-center">Kalem</th>
                      <th className="p-2.5 text-right">KDV</th>
                      <th className="p-2.5 text-right">Genel Toplam</th>
                      <th className="p-2.5 text-center">İşlem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingOutgoingInvoices.map((inv, idx) => {
                      const isDuplicate =
                        existingIdSet.has(String(inv.id)) ||
                        Boolean(inv.uuid && existingUuidSet.has(String(inv.uuid).trim()));
                      return (
                        <tr
                          key={`${inv.id}-${idx}`}
                          className={`border-b last:border-0 border-gray-100 ${
                            isDuplicate ? 'bg-amber-50/60 opacity-75' : 'hover:bg-gray-50'
                          }`}
                        >
                          <td className="p-2.5 font-mono font-semibold text-gray-900 whitespace-nowrap">
                            {inv.id}
                            {isDuplicate && (
                              <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-sans font-semibold bg-amber-100 text-amber-800 rounded">
                                Mevcut
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-gray-600 whitespace-nowrap tabular-nums">
                            {inv.date ? new Date(inv.date).toLocaleDateString('tr-TR') : '-'}
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <select
                              value={inv.type}
                              disabled={isDuplicate || isProcessingOutgoingXml}
                              onChange={(e) => {
                                const nextChannel = e.target.value;
                                setPendingOutgoingInvoices((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          type: nextChannel,
                                          scenario:
                                            nextChannel === 'E-Arşiv Fatura'
                                              ? 'EARSIVFATURA'
                                              : item.scenario === 'EARSIVFATURA'
                                              ? 'TICARIFATURA'
                                              : item.scenario,
                                        }
                                      : item
                                  )
                                );
                              }}
                              className="px-2 py-1 border border-gray-200 rounded bg-white text-xs font-medium text-gray-800"
                            >
                              <option value="E-Fatura">E-Fatura</option>
                              <option value="E-Arşiv Fatura">E-Arşiv Fatura</option>
                            </select>
                          </td>
                          <td className="p-2.5 text-gray-700 whitespace-nowrap font-medium">
                            {getInvoiceTypeDef(inv.invoiceType).shortLabel}
                            {inv.withholdingAmount > 0 && (
                              <span className="block text-[10px] text-amber-700">
                                Tevkifat: {Number(inv.withholdingAmount).toLocaleString('tr-TR', { minimumFractionDigits: 2 })}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-gray-600 font-mono whitespace-nowrap">
                            {inv.customerTaxNumber || '-'}
                          </td>
                          <td className="p-2.5 text-gray-800 font-medium max-w-[200px] truncate">
                            {inv.customerName}
                          </td>
                          <td className="p-2.5 text-center text-gray-600 tabular-nums">
                            {inv.items?.length || 0}
                          </td>
                          <td className="p-2.5 text-right text-gray-700 tabular-nums whitespace-nowrap">
                            {Number(inv.taxTotal || 0).toLocaleString('tr-TR', {
                              style: 'currency',
                              currency: inv.currency || 'TRY',
                            })}
                          </td>
                          <td className="p-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                            {Number(inv.total || inv.amount || 0).toLocaleString('tr-TR', {
                              style: 'currency',
                              currency: inv.currency || 'TRY',
                            })}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              disabled={isProcessingOutgoingXml}
                              onClick={() =>
                                setPendingOutgoingInvoices((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-gray-400 hover:text-red-600 rounded transition-colors"
                              title="Listeden çıkar"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-t border-gray-200 bg-gray-50">
                <div className="text-xs text-gray-600 tabular-nums">
                  Toplam KDV: <strong className="text-gray-900">{totalKdvSum.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</strong>
                  {' · '}
                  Genel Toplam: <strong className="text-emerald-700">{totalGrandSum.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPendingOutgoingInvoices([])}
                    disabled={isProcessingOutgoingXml}
                    className="px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-100 rounded-lg text-sm font-medium transition-colors"
                  >
                    İptal
                  </button>
                  <button
                    onClick={handleConfirmOutgoingXmlImport}
                    disabled={isProcessingOutgoingXml || newOnly.length === 0}
                    className="px-4 py-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
                  >
                    <Check size={16} />
                    {isProcessingOutgoingXml
                      ? 'İçe Aktarılıyor...'
                      : `${newOnly.length} Giden Faturayı İçe Aktar`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* GİB Mükellef & PK Etiket Sorgulama Modalı */}
      {isTaxpayerModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-bold text-gray-900">GİB E-Fatura Mükellef Sorgulama</h3>
                <p className="text-xs text-gray-500">VKN veya TCKN ile alıcının e-Fatura mükellefiyeti ve PK etiketlerini sorgulayın.</p>
              </div>
              <button
                onClick={() => setIsTaxpayerModalOpen(false)}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCheckTaxpayer} className="flex gap-2 mb-4">
              <input
                type="text"
                maxLength={11}
                value={taxpayerVknInput}
                onChange={(e) => setTaxpayerVknInput(e.target.value.replace(/\D/g, ""))}
                placeholder="10 haneli VKN veya 11 haneli TCKN"
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={isCheckingTaxpayer}
                className="px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5"
              >
                <Search size={15} /> {isCheckingTaxpayer ? "Sorgulanıyor..." : "Sorgula"}
              </button>
            </form>
            {taxpayerResult && (
              <div className={`p-4 rounded-xl border ${taxpayerResult.isEFaturaUser ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-bold text-gray-900">
                    {taxpayerResult.isEFaturaUser ? "E-Fatura Mükellefi" : "E-Fatura Mükellefi Değil (E-Arşiv)"}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${taxpayerResult.isEFaturaUser ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"}`}>
                    Önerilen: {taxpayerResult.recommendedChannel}
                  </span>
                </div>
                {taxpayerResult.title && (
                  <p className="text-xs text-gray-700 mb-2">
                    <span className="font-semibold">Unvan:</span> {taxpayerResult.title}
                  </p>
                )}
                {Array.isArray(taxpayerResult.aliases) && taxpayerResult.aliases.length > 0 && (
                  <div className="mt-2">
                    <div className="text-xs font-semibold text-gray-700 mb-1">Posta Kutusu (PK) Etiketleri:</div>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {taxpayerResult.aliases.map((a: any, i: number) => (
                        <div key={i} className="text-xs bg-white px-2.5 py-1.5 rounded border border-emerald-200 font-mono text-gray-800 break-all">
                          {a.alias}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {Array.isArray(taxpayerResult.gbAliases) && taxpayerResult.gbAliases.length > 0 && (
                  <div className="mt-2">
                    <div className="text-xs font-semibold text-gray-700 mb-1">Gönderici Birimi (GB) Etiketleri:</div>
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {taxpayerResult.gbAliases.map((gb: string, i: number) => (
                        <div key={i} className="text-xs bg-white px-2.5 py-1.5 rounded border border-blue-200 font-mono text-gray-800 break-all">
                          {gb}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {canCreate && (
                  <div className="mt-3 pt-3 border-t border-black/10 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEditInvoice(null);
                        setManualModalSeed({
                          taxNumber: taxpayerResult.vknTckn || taxpayerVknInput,
                          customerName: taxpayerResult.title || "",
                          taxpayerResult,
                        });
                        setIsTaxpayerModalOpen(false);
                        setIsManualModalOpen(true);
                      }}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>
                        Bu Mükellefe {taxpayerResult.isEFaturaUser ? "E-Fatura" : "E-Arşiv"} Oluştur
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* KolayEntegrasyon Fatura İptal Modalı */}
      {cancelModalInvoice && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-900">Fatura İptal Onayı</h3>
              <button
                onClick={() => setCancelModalInvoice(null)}
                disabled={isCancelling}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-3">
              <span className="font-semibold text-gray-900">{cancelModalInvoice.id}</span> numaralı{" "}
              <span className="font-semibold">{cancelModalInvoice.type}</span> belgesini Esila Efatura üzerinden iptal etmek üzeresiniz.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-700 mb-1">İptal Nedeni</label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-red-500"
                placeholder="Örn: Müşteri talebi ile iptal"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCancelModalInvoice(null)}
                disabled={isCancelling}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                Vazgeç
              </button>
              <button
                onClick={handleConfirmCancelInvoice}
                disabled={isCancelling}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 disabled:bg-gray-400 rounded-lg text-sm font-medium flex items-center gap-1.5"
              >
                <Ban size={15} /> {isCancelling ? "İptal Ediliyor..." : "Faturayı İptal Et"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ticari Fatura Uygulama Yanıtı (KABUL / RED) Modalı */}
      {appResponseModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-lg font-bold text-gray-900">
                Ticari Fatura {appResponseModal.responseCode === "KABUL" ? "Kabul" : "Red"} Yanıtı
              </h3>
              <button
                onClick={() => setAppResponseModal(null)}
                disabled={isSendingAppResponse}
                className="p-2 hover:bg-gray-100 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-3">
              <span className="font-semibold text-gray-900">{appResponseModal.invoice.id}</span> ({appResponseModal.invoice.customerName}) için GİB'e{" "}
              <span className={`font-bold ${appResponseModal.responseCode === "KABUL" ? "text-emerald-700" : "text-red-700"}`}>
                {appResponseModal.responseCode}
              </span>{" "}
              uygulama yanıtı gönderilecektir.
            </p>
            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-700 mb-1">Yanıt Açıklaması</label>
              <input
                type="text"
                value={appResponseReason}
                onChange={(e) => setAppResponseReason(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={appResponseModal.responseCode === "KABUL" ? "Fatura kabul edildi." : "Red gerekçesini yazınız..."}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setAppResponseModal(null)}
                disabled={isSendingAppResponse}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                Vazgeç
              </button>
              <button
                onClick={handleConfirmAppResponse}
                disabled={isSendingAppResponse}
                className={`px-4 py-2 text-white rounded-lg text-sm font-medium disabled:bg-gray-400 ${
                  appResponseModal.responseCode === "KABUL"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {isSendingAppResponse ? "Gönderiliyor..." : `${appResponseModal.responseCode} Yanıtı Gönder`}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteModalInvoice && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center z-50 p-4"
          onClick={() => {
            if (!isDeletingInvoice) setDeleteModalInvoice(null);
          }}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Faturayı Sil</h3>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {deleteModalInvoice.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalInvoice(null)}
                disabled={isDeletingInvoice}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="text-sm text-slate-600 space-y-2.5 mb-5">
              <p>
                <span className="font-semibold text-slate-900">
                  {deleteModalInvoice.customerName || "Seçili Cari"}
                </span>{" "}
                adına kayıtlı{" "}
                <span className="font-mono font-semibold text-slate-900">
                  {Number(deleteModalInvoice.amount || 0).toLocaleString("tr-TR", {
                    style: "currency",
                    currency: deleteModalInvoice.currency || "TRY",
                  })}
                </span>{" "}
                tutarındaki faturayı kalıcı olarak silmek istiyor musunuz?
              </p>
              {deleteModalInvoice.type === "Gelen Fatura" && deleteModalInvoice.isProcessed && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  Bu gelen fatura daha önce işlenmiş. Silme işlemi onaylandığında ilgili cari hareket,
                  ajanda hatırlatması ve depo stok girişleri otomatik olarak geri alınacaktır.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalInvoice(null)}
                disabled={isDeletingInvoice}
                className="px-4 py-2 border border-slate-200 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteInvoice}
                disabled={isDeletingInvoice}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white rounded-lg text-sm font-semibold transition-colors inline-flex items-center gap-1.5"
              >
                <Trash2 size={15} />
                {isDeletingInvoice ? "Siliniyor..." : "Faturayı Sil"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ManualEFaturaModal
        isOpen={isManualModalOpen || Boolean(editInvoice)}
        onClose={() => {
          setIsManualModalOpen(false);
          setEditInvoice(null);
        }}
        customers={store.customers || []}
        products={store.products || []}
        orders={store.orders || []}
        existingInvoices={invoices}
        settings={store.settings}
        initialSeed={manualModalSeed}
        editingInvoice={editInvoice}
        onInvoiceSaved={(savedRecord, mode, oldId) => {
          const removeIds = new Set(
            [String(savedRecord.id), oldId ? String(oldId) : ""].filter(Boolean),
          );
          const remaining = invoices.filter((inv) => !removeIds.has(String(inv.id)));
          store.hydrateEInvoices([savedRecord, ...remaining]);
          setEditInvoice(null);
          setIsManualModalOpen(false);
          if (mode === "sent") {
            setActiveTab("Giden");
            handleLoadCredit(true);
          } else {
            setActiveTab("Taslak");
          }
        }}
      />
      <BulkOrderToInvoiceModal
        isOpen={isBulkOrderModalOpen}
        onClose={() => setIsBulkOrderModalOpen(false)}
        orders={store.orders || []}
        customers={store.customers || []}
        products={store.products || []}
        existingInvoices={invoices}
        settings={store.settings}
        onCompleted={({ newInvoices, mode, queueJobs: nextJobs, queueStats: nextStats }) => {
          if (Array.isArray(newInvoices) && newInvoices.length > 0) {
            const newIdSet = new Set(newInvoices.map((inv) => String(inv.id)));
            const remaining = invoices.filter((inv) => !newIdSet.has(String(inv.id)));
            store.hydrateEInvoices([...newInvoices, ...remaining]);
          }
          if (Array.isArray(nextJobs)) {
            setQueueJobs(nextJobs);
          }
          if (nextStats) {
            setQueueStats(nextStats);
          }
          if (mode === "send") {
            setActiveTab("Giden");
            handleLoadCredit(true);
          } else if (mode === "queue") {
            setActiveTab("Kuyruk");
            if (!Array.isArray(nextJobs)) {
              loadQueue(true);
            }
          } else {
            setActiveTab("Taslak");
          }
        }}
      />
    </div>
  );
};
