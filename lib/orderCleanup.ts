import {
  CashTransaction,
  CustomerTransaction,
  Order,
  OrderStatus,
} from '../types';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

const toIsoDay = (val?: string): string => {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const isNearDay = (dateA?: string, dateB?: string): boolean => {
  const dayA = toIsoDay(dateA);
  const dayB = toIsoDay(dateB);
  if (!dayA || !dayB) return false;
  if (dayA === dayB) return true;
  const tA = Date.parse(`${dayA}T00:00:00Z`);
  const tB = Date.parse(`${dayB}T00:00:00Z`);
  if (Number.isNaN(tA) || Number.isNaN(tB)) return false;
  return Math.abs(tA - tB) <= 24 * 60 * 60 * 1000;
};

const extractTimestampFromId = (id?: string): number | null => {
  if (!id) return null;
  const m = String(id).match(/(\d{13})/);
  if (!m) return null;
  const ts = Number(m[1]);
  return Number.isFinite(ts) ? ts : null;
};

export function getTransactionBalanceEffect(tx: any): number {
  const amt = Number(tx?.amount) || 0;
  const typeLower = String(tx?.type || '').trim().toLowerCase();
  // Tahsilat / Alacak always reduce the customer's receivable balance
  if (typeLower === 'tahsilat' || typeLower === 'alacak') {
    return -Math.abs(amt);
  }
  // Borç / Satış / Borçlandırma increase the customer's receivable balance
  if (
    typeLower === 'borç' ||
    typeLower === 'satış' ||
    typeLower === 'borçlandırma'
  ) {
    return Math.abs(amt);
  }
  return amt;
}

export interface LinkedOrderRecords {
  customerTransactionIds: Set<string>;
  cashTransactionIds: Set<string>;
  customerTransactions: any[];
  cashTransactions: any[];
}

export function findOrderLinkedRecords(
  order: Order,
  allCustomerTransactions: any[],
  allCashTransactions: any[],
  alreadyClaimedCustomerTxIds?: Set<string>,
  alreadyClaimedCashTxIds?: Set<string>
): LinkedOrderRecords {
  const orderId = String(order.id || '').trim();
  const orderIdLower = orderId.toLowerCase();
  const orderShort8 = orderId.substring(0, 8).toUpperCase();
  const customerId = String(order.customerId || '').trim();
  const customerNameLower = String(order.customerName || '').trim().toLowerCase();
  const orderTs =
    extractTimestampFromId(orderId) ??
    (order.date ? new Date(order.date).getTime() : NaN);
  const rate =
    order.currency && order.currency !== 'TRY' && Number(order.exchangeRate) > 0
      ? Number(order.exchangeRate)
      : 1;
  const orderTotalRaw = round2(Number(order.total) || 0);
  const orderTotalTry = round2(orderTotalRaw * rate);
  const isPosOrder = orderId.includes('-SIP-HS-');
  const serviceTicketId = String(order.serviceTicketId || '').trim();

  const matchesAmount = (val: any) => {
    const absVal = Math.abs(Number(val) || 0);
    return (
      Math.abs(absVal - orderTotalRaw) <= 0.05 ||
      Math.abs(absVal - orderTotalTry) <= 0.05
    );
  };

  const matchedCustomerTxs: any[] = [];
  const matchedCustomerTxIds = new Set<string>();
  const addCustomerTx = (tx: any) => {
    const tid = String(tx?.id || '');
    if (!tid || matchedCustomerTxIds.has(tid)) return;
    if (alreadyClaimedCustomerTxIds?.has(tid)) return;
    matchedCustomerTxIds.add(tid);
    matchedCustomerTxs.push(tx);
  };

  const matchedCashTxs: any[] = [];
  const matchedCashTxIds = new Set<string>();
  const addCashTx = (ct: any) => {
    const cid = String(ct?.id || '');
    if (!cid || matchedCashTxIds.has(cid)) return;
    if (alreadyClaimedCashTxIds?.has(cid)) return;
    matchedCashTxIds.add(cid);
    matchedCashTxs.push(ct);
  };

  // --- 1. Direct & Exact-ID Matches on Customer Transactions ---
  for (const tx of allCustomerTransactions || []) {
    const tid = String(tx?.id || '');
    if (!tid || alreadyClaimedCustomerTxIds?.has(tid)) continue;
    const txOrderId = String(tx?.orderId || '').trim();
    const desc = String(tx?.description || '');
    const descLower = desc.toLowerCase();

    if (txOrderId && txOrderId === orderId) {
      addCustomerTx(tx);
      continue;
    }

    if (orderId.length >= 6 && descLower.includes(orderIdLower)) {
      addCustomerTx(tx);
      continue;
    }

    // Legacy Siparisler.tsx truncated ID (`Sipariş #ORD-1767`)
    if (
      customerId &&
      String(tx?.customerId || '') === customerId &&
      orderShort8.length >= 6 &&
      desc.toUpperCase().includes(orderShort8) &&
      (tid.startsWith('CTX-ORD-') || tid.startsWith('CTX-REF-') || descLower.includes('sipariş'))
    ) {
      const txTs = extractTimestampFromId(tid);
      const exactTsMatch =
        txTs !== null && Number.isFinite(orderTs) && Math.abs(txTs - orderTs) <= 10_000;
      if (exactTsMatch || (matchesAmount(tx.amount) && (isNearDay(tx.date, order.date) || tid.startsWith('CTX-REF-')))) {
        addCustomerTx(tx);
        continue;
      }
    }

    // Legacy Ariza.tsx ticket match
    if (
      serviceTicketId &&
      customerId &&
      String(tx?.customerId || '') === customerId &&
      descLower.includes(serviceTicketId.toLowerCase()) &&
      matchesAmount(tx.amount)
    ) {
      addCustomerTx(tx);
      continue;
    }
  }

  // --- 2. Legacy HizliSatis.tsx Customer Transactions (no orderId in legacy records) ---
  if (isPosOrder && customerId) {
    const posCandidates = (allCustomerTransactions || []).filter((tx) => {
      const tid = String(tx?.id || '');
      if (!tid || matchedCustomerTxIds.has(tid) || alreadyClaimedCustomerTxIds?.has(tid)) {
        return false;
      }
      if (String(tx?.customerId || '') !== customerId) return false;
      if (!matchesAmount(tx.amount)) return false;
      const descLower = String(tx?.description || '').toLowerCase();
      return (
        descLower.includes('hızlı satış') ||
        tid.startsWith('CTX-INV-') ||
        tid.startsWith('PAYTR-CTX-')
      );
    });

    // Prefer exact timestamp proximity within 15 seconds of order creation
    const nearTsCandidates = Number.isFinite(orderTs)
      ? posCandidates.filter((tx) => {
          const txTs = extractTimestampFromId(tx.id);
          return txTs !== null && Math.abs(txTs - orderTs) <= 15_000;
        })
      : [];

    if (nearTsCandidates.length > 0) {
      nearTsCandidates.forEach(addCustomerTx);
    } else {
      // Fallback: at most 1 debit and 1 payment on the same day
      const sameDayCandidates = posCandidates.filter((tx) => isNearDay(tx.date, order.date));
      const debit = sameDayCandidates.find((tx) => getTransactionBalanceEffect(tx) > 0);
      const payment = sameDayCandidates.find((tx) => getTransactionBalanceEffect(tx) < 0);
      if (debit) addCustomerTx(debit);
      if (payment) addCustomerTx(payment);
    }
  }

  // --- 3. Direct & Exact-ID Matches on Cash Transactions ---
  for (const ct of allCashTransactions || []) {
    const cid = String(ct?.id || '');
    if (!cid || alreadyClaimedCashTxIds?.has(cid)) continue;
    const ctOrderId = String(ct?.orderId || '').trim();
    const desc = String(ct?.description || '');
    const descLower = desc.toLowerCase();

    if (ctOrderId && ctOrderId === orderId) {
      addCashTx(ct);
      continue;
    }

    if (orderId.length >= 6 && descLower.includes(orderIdLower)) {
      addCashTx(ct);
      continue;
    }

    // Legacy Siparisler 8-char prefix in Kasa
    if (
      orderShort8.length >= 6 &&
      desc.toUpperCase().includes(orderShort8) &&
      (!ct.customerId || !customerId || String(ct.customerId) === customerId) &&
      matchesAmount(ct.amount)
    ) {
      addCashTx(ct);
      continue;
    }

    // Legacy Ariza cash match
    if (
      serviceTicketId &&
      customerId &&
      String(ct?.customerId || '') === customerId &&
      descLower.includes(serviceTicketId.toLowerCase()) &&
      matchesAmount(ct.amount)
    ) {
      addCashTx(ct);
      continue;
    }
  }

  // --- 4. Legacy HizliSatis.tsx Cash Transaction (stored without orderId or customerId) ---
  if (isPosOrder) {
    const cashCandidates = (allCashTransactions || []).filter((ct) => {
      const cid = String(ct?.id || '');
      if (!cid || matchedCashTxIds.has(cid) || alreadyClaimedCashTxIds?.has(cid)) {
        return false;
      }
      if (ct?.type !== 'Gelir') return false;
      if (!matchesAmount(ct.amount)) return false;
      const descLower = String(ct?.description || '').toLowerCase();
      if (!descLower.includes('hızlı satış')) return false;
      const customerMatch =
        (customerId && String(ct?.customerId || '') === customerId) ||
        (customerNameLower && descLower.includes(customerNameLower));
      return Boolean(customerMatch);
    });

    const nearTsCash = Number.isFinite(orderTs)
      ? cashCandidates.filter((ct) => {
          const ctTs = extractTimestampFromId(ct.id);
          return ctTs !== null && Math.abs(ctTs - orderTs) <= 15_000;
        })
      : [];

    if (nearTsCash.length > 0) {
      addCashTx(nearTsCash[0]);
    } else {
      const sameDayCash = cashCandidates.find((ct) => isNearDay(ct.date, order.date));
      if (sameDayCash) addCashTx(sameDayCash);
    }
  }

  // --- 5. Cross-match Cash Transactions linked to matched Cari Tahsilat/Ödeme rows ---
  for (const tx of matchedCustomerTxs) {
    const tLower = String(tx?.type || '').toLowerCase();
    if (tLower !== 'tahsilat' && tLower !== 'ödeme') continue;
    const txDescPrefix = String(tx?.description || '').trim().toLowerCase();
    const txAbsAmount = Math.abs(Number(tx?.amount) || 0);
    const hit = (allCashTransactions || []).find((ct) => {
      const cid = String(ct?.id || '');
      if (!cid || matchedCashTxIds.has(cid) || alreadyClaimedCashTxIds?.has(cid)) {
        return false;
      }
      if (Math.abs((Number(ct.amount) || 0) - txAbsAmount) > 0.05) return false;
      if (!isNearDay(ct.date, tx.date)) return false;
      const sameCustomer =
        customerId && String(ct.customerId || '') === customerId;
      const descLower = String(ct.description || '').toLowerCase();
      return (
        (sameCustomer && txDescPrefix && descLower.startsWith(txDescPrefix)) ||
        (sameCustomer && descLower.includes(orderIdLower))
      );
    });
    if (hit) addCashTx(hit);
  }

  return {
    customerTransactionIds: matchedCustomerTxIds,
    cashTransactionIds: matchedCashTxIds,
    customerTransactions: matchedCustomerTxs,
    cashTransactions: matchedCashTxs,
  };
}

export interface OrderCleanupPreview {
  customerTxCount: number;
  cashTxCount: number;
  customerTxIds: Set<string>;
  cashTxIds: Set<string>;
  customerTransactions: any[];
  cashTransactions: any[];
}

export function previewOrdersCleanup(
  orders: Order[],
  store: {
    transactions?: any[];
    cashTransactions?: any[];
  }
): OrderCleanupPreview {
  const claimedCustomerTxIds = new Set<string>();
  const claimedCashTxIds = new Set<string>();
  const allMatchedCustomerTxs: any[] = [];
  const allMatchedCashTxs: any[] = [];

  for (const order of orders) {
    const linked = findOrderLinkedRecords(
      order,
      store.transactions || [],
      store.cashTransactions || [],
      claimedCustomerTxIds,
      claimedCashTxIds
    );
    linked.customerTransactions.forEach((tx) => {
      claimedCustomerTxIds.add(String(tx.id));
      allMatchedCustomerTxs.push(tx);
    });
    linked.cashTransactions.forEach((ct) => {
      claimedCashTxIds.add(String(ct.id));
      allMatchedCashTxs.push(ct);
    });
  }

  return {
    customerTxCount: allMatchedCustomerTxs.length,
    cashTxCount: allMatchedCashTxs.length,
    customerTxIds: claimedCustomerTxIds,
    cashTxIds: claimedCashTxIds,
    customerTransactions: allMatchedCustomerTxs,
    cashTransactions: allMatchedCashTxs,
  };
}

export function buildOrderDeleteConfirmMessage(
  orders: Order[],
  store: {
    transactions?: any[];
    cashTransactions?: any[];
  }
): string {
  const preview = previewOrdersCleanup(orders, store);
  const totalAmount = orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const formattedTotal = totalAmount.toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const impacts: string[] = [];
  if (preview.customerTxCount > 0) {
    impacts.push(`• Cari hareketleri (${preview.customerTxCount} kayıt) silinecek ve cari bakiye güncellenecektir.`);
  } else {
    impacts.push('• Cari hareketleri ve bakiye kontrol edilip temizlenecektir.');
  }
  if (preview.cashTxCount > 0) {
    impacts.push(`• Kasa / banka hareketleri (${preview.cashTxCount} kayıt) silinecek ve kasa/banka bakiyesi geri alınacaktır.`);
  } else {
    impacts.push('• Bağlı kasa / banka kaydı varsa otomatik silinecektir.');
  }

  if (orders.length === 1) {
    const o = orders[0];
    return `${o.id} numaralı siparişi (${o.customerName || 'Müşteri'} · ${formattedTotal} ₺) kalıcı olarak silmek istediğinize emin misiniz?\n\n${impacts.join('\n')}\n\nBu işlem geri alınamaz.`;
  }

  return `Seçili ${orders.length} siparişi (Toplam ${formattedTotal} ₺) kalıcı olarak silmek istediğinize emin misiniz?\n\n${impacts.join('\n')}\n\nBu işlem geri alınamaz.`;
}

export interface OrderCleanupResult {
  deletedOrderCount: number;
  deletedCustomerTxCount: number;
  deletedCashTxCount: number;
  restoredStockUnits: number;
}

export function deleteOrdersWithFinancialCleanup(
  ordersToDelete: Order[],
  store: any,
  options?: {
    restoreStockForPosOrders?: boolean;
  }
): OrderCleanupResult {
  if (!ordersToDelete || ordersToDelete.length === 0) {
    return {
      deletedOrderCount: 0,
      deletedCustomerTxCount: 0,
      deletedCashTxCount: 0,
      restoredStockUnits: 0,
    };
  }

  const orderIdSet = new Set(ordersToDelete.map((o) => String(o.id)));
  const preview = previewOrdersCleanup(ordersToDelete, store);

  // 1. Delete matched Cari transactions
  if (preview.customerTxIds.size > 0 && store.setTransactions) {
    store.setTransactions((prev: CustomerTransaction[]) =>
      (prev || []).filter((t: any) => !preview.customerTxIds.has(String(t.id)))
    );
  }

  // 2. Reverse customer balances accurately based on removed Cari transactions & clean up installments
  const balanceDeltaByCustomer = new Map<string, number>();
  for (const tx of preview.customerTransactions) {
    const cid = String(tx.customerId || '');
    if (!cid) continue;
    const effect = getTransactionBalanceEffect(tx);
    // Reversing a transaction means subtracting its balance effect
    balanceDeltaByCustomer.set(
      cid,
      round2((balanceDeltaByCustomer.get(cid) || 0) - effect)
    );
  }

  if (store.setCustomers) {
    store.setCustomers((prev: any[]) =>
      (prev || []).map((c: any) => {
        const cid = String(c.id);
        const delta = balanceDeltaByCustomer.get(cid) || 0;
        const hadOrderInstallment = Array.isArray(c.installments)
          ? c.installments.some((inst: any) => orderIdSet.has(String(inst?.orderId || '')))
          : false;
        if (delta === 0 && !hadOrderInstallment) return c;
        const nextBalance = round2((Number(c.balance) || 0) + delta);
        const nextInstallments = hadOrderInstallment
          ? (c.installments || []).filter((inst: any) => !orderIdSet.has(String(inst?.orderId || '')))
          : c.installments;
        return {
          ...c,
          balance: nextBalance,
          ...(hadOrderInstallment ? { installments: nextInstallments } : {}),
        };
      })
    );
  }

  // 3. Delete matched Cash transactions & reverse bank account balances if any
  if (preview.cashTxIds.size > 0 && store.setCashTransactions) {
    store.setCashTransactions((prev: CashTransaction[]) =>
      (prev || []).filter((ct: any) => !preview.cashTxIds.has(String(ct.id)))
    );
  }

  const bankDeltaByAccount = new Map<string, number>();
  for (const ct of preview.cashTransactions) {
    const accId = String(ct.accountId || '').trim();
    if (!accId || accId === 'KASA') continue;
    const amt = Math.abs(Number(ct.amount) || 0);
    const delta = ct.type === 'Gelir' ? -amt : amt;
    bankDeltaByAccount.set(accId, round2((bankDeltaByAccount.get(accId) || 0) + delta));
  }

  if (bankDeltaByAccount.size > 0 && store.setBankAccounts) {
    store.setBankAccounts((prev: any[]) =>
      (prev || []).map((acc: any) => {
        const delta = bankDeltaByAccount.get(String(acc.id));
        if (!delta) return acc;
        return { ...acc, balance: round2((Number(acc.balance) || 0) + delta) };
      })
    );
  }

  // 4. Restore stock for active POS (Hızlı Satış) orders that deducted inventory on creation
  let restoredStockUnits = 0;
  const shouldRestorePos = options?.restoreStockForPosOrders !== false;
  if (shouldRestorePos && store.setProducts) {
    const stockRestoreMap = new Map<string, number>();
    for (const o of ordersToDelete) {
      if (o.status === OrderStatus.CANCELLED) continue;
      if (!String(o.id || '').includes('-SIP-HS-')) continue;
      for (const item of o.items || []) {
        const pid = String(item.productId || '');
        const qty = Number(item.quantity) || 0;
        if (pid && qty > 0) {
          stockRestoreMap.set(pid, (stockRestoreMap.get(pid) || 0) + qty);
          restoredStockUnits += qty;
        }
      }
    }
    if (stockRestoreMap.size > 0) {
      store.setProducts((prev: any[]) =>
        (prev || []).map((p: any) => {
          const addQty = stockRestoreMap.get(String(p.id));
          if (!addQty) return p;
          const nextWarehouseStocks = Array.isArray(p.warehouseStocks) && p.warehouseStocks.length > 0
            ? p.warehouseStocks.map((ws: any, idx: number) =>
                idx === 0 ? { ...ws, stock: (Number(ws.stock) || 0) + addQty } : ws
              )
            : p.warehouseStocks;
          return {
            ...p,
            stock: (Number(p.stock) || 0) + addQty,
            ...(nextWarehouseStocks ? { warehouseStocks: nextWarehouseStocks } : {}),
          };
        })
      );
    }
  }

  // 5. Clean up linked installment reminder notes
  if (store.setReminderNotes && Array.isArray(store.reminderNotes)) {
    const hasLinkedReminder = store.reminderNotes.some((r: any) =>
      ordersToDelete.some((o) => String(r?.description || '').includes(String(o.id)))
    );
    if (hasLinkedReminder) {
      store.setReminderNotes((prev: any[]) =>
        (prev || []).filter(
          (r: any) => !ordersToDelete.some((o) => String(r?.description || '').includes(String(o.id)))
        )
      );
    }
  }

  // 6. Unlink linked service tickets & proposals
  const ticketIds = new Set(
    ordersToDelete.map((o) => String(o.serviceTicketId || '')).filter(Boolean)
  );
  if (ticketIds.size > 0 && store.setServiceTickets) {
    store.setServiceTickets((prev: any[]) =>
      (prev || []).map((t: any) =>
        ticketIds.has(String(t.id)) || orderIdSet.has(String(t.convertedOrderId || ''))
          ? { ...t, isConvertedToOrder: false, convertedOrderId: undefined }
          : t
      )
    );
  }

  const proposalIds = new Set(
    ordersToDelete.map((o) => String(o.proposalId || '')).filter(Boolean)
  );
  if (proposalIds.size > 0 && store.setProposals) {
    store.setProposals((prev: any[]) =>
      (prev || []).map((p: any) =>
        proposalIds.has(String(p.id)) || orderIdSet.has(String(p.convertedOrderId || ''))
          ? { ...p, isConvertedToOrder: false, convertedOrderId: undefined }
          : p
      )
    );
  }

  // 7. Finally, delete the orders themselves
  if (store.setOrders) {
    store.setOrders((prev: Order[]) =>
      (prev || []).filter((o: Order) => !orderIdSet.has(String(o.id)))
    );
  }

  return {
    deletedOrderCount: ordersToDelete.length,
    deletedCustomerTxCount: preview.customerTxCount,
    deletedCashTxCount: preview.cashTxCount,
    restoredStockUnits,
  };
}

export function cancelOrderWithFinancialCleanup(
  order: Order,
  store: any,
  options?: {
    restoreStock?: boolean;
  }
): OrderCleanupResult {
  const preview = previewOrdersCleanup([order], store);

  // Remove linked Cari transactions & reverse their exact balance effect
  if (preview.customerTxIds.size > 0 && store.setTransactions) {
    store.setTransactions((prev: CustomerTransaction[]) =>
      (prev || []).filter((t: any) => !preview.customerTxIds.has(String(t.id)))
    );
  }

  const balanceDeltaByCustomer = new Map<string, number>();
  for (const tx of preview.customerTransactions) {
    const cid = String(tx.customerId || '');
    if (!cid) continue;
    balanceDeltaByCustomer.set(
      cid,
      round2((balanceDeltaByCustomer.get(cid) || 0) - getTransactionBalanceEffect(tx))
    );
  }

  if (balanceDeltaByCustomer.size > 0 && store.setCustomers) {
    store.setCustomers((prev: any[]) =>
      (prev || []).map((c: any) => {
        const delta = balanceDeltaByCustomer.get(String(c.id)) || 0;
        if (delta === 0) return c;
        return { ...c, balance: round2((Number(c.balance) || 0) + delta) };
      })
    );
  }

  // Remove linked Cash transactions & reverse bank account balance if any
  if (preview.cashTxIds.size > 0 && store.setCashTransactions) {
    store.setCashTransactions((prev: CashTransaction[]) =>
      (prev || []).filter((ct: any) => !preview.cashTxIds.has(String(ct.id)))
    );
  }

  const bankDeltaByAccount = new Map<string, number>();
  for (const ct of preview.cashTransactions) {
    const accId = String(ct.accountId || '').trim();
    if (!accId || accId === 'KASA') continue;
    const amt = Math.abs(Number(ct.amount) || 0);
    const delta = ct.type === 'Gelir' ? -amt : amt;
    bankDeltaByAccount.set(accId, round2((bankDeltaByAccount.get(accId) || 0) + delta));
  }

  if (bankDeltaByAccount.size > 0 && store.setBankAccounts) {
    store.setBankAccounts((prev: any[]) =>
      (prev || []).map((acc: any) => {
        const delta = bankDeltaByAccount.get(String(acc.id));
        if (!delta) return acc;
        return { ...acc, balance: round2((Number(acc.balance) || 0) + delta) };
      })
    );
  }

  // Optionally restore stock (used by Satislar / POS cancellations)
  let restoredStockUnits = 0;
  if (options?.restoreStock && store.setProducts && order.status !== OrderStatus.CANCELLED) {
    const stockRestoreMap = new Map<string, number>();
    for (const item of order.items || []) {
      const pid = String(item.productId || '');
      const qty = Number(item.quantity) || 0;
      if (pid && qty > 0) {
        stockRestoreMap.set(pid, (stockRestoreMap.get(pid) || 0) + qty);
        restoredStockUnits += qty;
      }
    }
    if (stockRestoreMap.size > 0) {
      store.setProducts((prev: any[]) =>
        (prev || []).map((p: any) => {
          const addQty = stockRestoreMap.get(String(p.id));
          if (!addQty) return p;
          return { ...p, stock: (Number(p.stock) || 0) + addQty };
        })
      );
    }
  }

  // Mark order cancelled
  if (store.setOrders) {
    store.setOrders((prev: Order[]) =>
      (prev || []).map((o: Order) =>
        o.id === order.id ? { ...o, status: OrderStatus.CANCELLED } : o
      )
    );
  }

  return {
    deletedOrderCount: 0,
    deletedCustomerTxCount: preview.customerTxCount,
    deletedCashTxCount: preview.cashTxCount,
    restoredStockUnits,
  };
}
