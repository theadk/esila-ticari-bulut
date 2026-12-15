export type EntityStatus = 'Aktif' | 'Pasif';

export const PASSIVE_PRODUCT_MESSAGE =
  'Pasif durumdaki ürün ile işlem yapılamaz. Önce ürünü aktif hale getirin.';

export const PASSIVE_CUSTOMER_MESSAGE =
  'Pasif durumdaki cari hesap ile işlem yapılamaz. Önce cariyi aktif hale getirin.';

export function isProductActive(product?: { status?: string | null } | null): boolean {
  if (!product) return false;
  return product.status !== 'Pasif';
}

export function isCustomerActive(customer?: { status?: string | null } | null): boolean {
  if (!customer) return false;
  return customer.status !== 'Pasif';
}

export function getActiveProducts<T = any>(
  products: T[] | undefined | null
): T[] {
  return (products || []).filter((p) => isProductActive(p as { status?: string | null }));
}

export function getActiveCustomers<T = any>(
  customers: T[] | undefined | null
): T[] {
  return (customers || []).filter((c) => isCustomerActive(c as { status?: string | null }));
}

export function findPassiveCustomer<T extends { id: string; status?: string | null; name?: string; companyName?: string }>(
  customerId: string | undefined | null,
  customers: T[] | undefined | null
): T | undefined {
  if (!customerId) return undefined;
  const found = (customers || []).find((c) => String(c.id) === String(customerId));
  return found && !isCustomerActive(found) ? found : undefined;
}

export function findPassiveProducts<T extends { id: string; status?: string | null; name?: string }>(
  productIds: Array<string | undefined | null>,
  products: T[] | undefined | null
): T[] {
  const idSet = new Set(productIds.filter(Boolean).map((id) => String(id)));
  if (idSet.size === 0) return [];
  return (products || []).filter((p) => idSet.has(String(p.id)) && !isProductActive(p));
}
