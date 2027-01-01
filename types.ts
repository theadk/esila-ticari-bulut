export enum OrderStatus {
  PENDING = 'Bekliyor',
  PREPARED = 'Hazır',
  COMPLETED = 'Tamamlandı',
  CANCELLED = 'İptal',
  SHIPPED = 'Kargolandı'
}

export type PurchaseRequestStatus = 'Bekliyor' | 'Onaylandı' | 'Reddedildi' | 'Siparişe Dönüştü';

export interface PurchaseRequestItem {
  productId: string;
  productName: string;
  quantity: number;
  unit?: string;
  estimatedPrice?: number;
  supplierId?: string;
  supplierName?: string;
}

export interface PurchaseRequest {
  id: string;
  date: string;
  requestedBy: string; // Personnel ID or Name
  department?: string;
  items: PurchaseRequestItem[];
  status: PurchaseRequestStatus;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
  approvedBy?: string; // Personnel ID
  approvalDate?: string;
  expectedDeliveryDate?: string;
}

export interface WarehouseStockEntry {
  id: string;
  invoiceId: string;
  documentType?: 'Gelen Fatura' | 'Gelen E-İrsaliye' | 'e-Müstahsil' | 'Satın Alma' | 'Diğer';
  date: string;
  processedAt?: string;
  quantity: number;
  unit?: string;
  unitPrice?: number;
  supplierName?: string;
  warehouseName?: string;
}

export interface Product {
  id: string;
  code: string;
  sku?: string;
  name: string;
  price: number;
  purchasePrice?: number;
  supplierPrice?: number;
  stock: number;
  unit?: string; // Adet, Paket, Kilo, Metre, Koli vb.
  category: string;
  subCategory?: string;
  image?: string;
  warehouse?: string;
  aisle?: string;
  shelf?: string;
  warehouseStocks?: {
    warehouseId: string;
    stock: number;
    aisle?: string;
    shelf?: string;
    stockEntries?: WarehouseStockEntry[];
  }[];
  barcode?: string;
  description?: string;
  brand?: string;
  taxRate?: number;
  variants?: string[];
  serials?: string[];
  showInQuickSale?: boolean;
  minStock?: number;
  hasSerialTracking?: boolean;
  hasLotTracking?: boolean;
  hasExpirationTracking?: boolean;
  lotNumber?: string;
  expiryDate?: string;
  currency?: string;
  status?: 'Aktif' | 'Pasif';
}

export interface Warehouse {
  id: string;
  name: string;
  address?: string;
  capacity?: number;
  branch?: string; // Şube
}

export interface Category {
  id: string;
  name: string;
  subCategories: string[];
}

export interface Brand {
  id: string;
  name: string;
}

export interface StockTransfer {
  id: string;
  productId: string;
  productName: string;
  sourceWarehouse: string;
  targetWarehouse: string;
  quantity: number;
  date: string;
  personnelName: string;
  branch?: string; // Şube
}

export interface CustomerTransaction {
  id: string;
  customerId: string;
  date: string;
  type: 'Satış' | 'Alış' | 'Tahsilat' | 'Ödeme' | 'Borçlandırma' | 'Devir';
  amount: number;
  description: string;
  paymentMethod?: string;
  status?: 'Bekliyor' | 'Onaylandı' | 'Reddedildi';
  orderId?: string;
}

export interface CustomerInstallment {
  id: string;
  orderId?: string;
  amount: number;
  dueDate: string;
  isPaid: boolean;
  paidDate?: string;
  description?: string;
}

export interface Customer {
  id: string;
  customerType: 'Şahıs' | 'Tüzel';
  name: string; // Ad Soyad / Yetkili
  companyName: string; // Firma Adı / Ünvan
  email: string;
  phone: string;
  city?: string;
  district?: string;
  address: string;
  taxOffice?: string;
  taxNumber?: string;
  tcNo?: string;
  tcNumber?: string;
  iban?: string;
  type: 'Alıcı' | 'Satıcı';
  balance: number;
  status: 'Aktif' | 'Pasif';
  isLead?: boolean;
  leadStatus?: 'Yeni' | 'Görüşülüyor' | 'Teklif Verildi' | 'Kazanıldı' | 'Kaybedildi';
  customerGroup?: string; // e.g. 'B2B', 'Perakende', vb.
  efaturaType?: string;
  efaturaScenario?: string;
  installments?: CustomerInstallment[];
  efaturaInvoiceType?: string;
  riskLimit?: number;
  assignedUser?: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unit?: string;
  price: number;
  taxRate?: number;
}

export interface Order {
  id: string;
  customerId: string;
  customerName: string;
  date: string;
  subTotal?: number;
  taxTotal?: number;
  total: number;
  currency?: string;
  exchangeRate?: number;
  expectedDeliveryDate?: string;
  status: OrderStatus;
  items: OrderItem[];
  proposalId?: string;
  serviceTicketId?: string;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
  cargoProvider?: string;
  cargoTrackingNumber?: string;
  cargoBarcodeUrl?: string;
}

export enum ProposalStatus {
  PENDING = 'Bekliyor',
  ACCEPTED = 'Onaylandı',
  REJECTED = 'Reddedildi'
}

export interface ProposalItem {
  productId: string;
  productName: string;
  quantity: number;
  unit?: string;
  price: number;
  discountRate: number; // Yüzde olarak indirim
  taxRate?: number;
}

export interface Proposal {
  id: string;
  customerId: string;
  customerName: string;
  date: string;
  validUntil: string;
  subTotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  status: ProposalStatus;
  items: ProposalItem[];
  currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
  exchangeRate?: number;
  paymentTerms?: string;
  deliveryTerms?: string;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; author?: string; }[];
  isConvertedToOrder?: boolean;
  convertedOrderId?: string;
  updatedAt?: string;
}

export interface CashTransaction {
  id: string;
  date: string;
  type: 'Gelir' | 'Gider';
  accountId?: string; // e.g. bank account ID or "KASA"
  category: 'Cari Tahsilat' | 'Cari Ödeme' | 'Satış' | 'Alış' | 'Diğer Gelir' | 'Diğer Gider' | 'Fatura Ödemesi' | 'Personel Maaşı' | 'Personel Avans' | 'Kira Ödemesi' | 'Vergi Ödemesi';
  amount: number;
  description: string;
  customerId?: string; // If related to a customer
  personnelId?: string; // If related to an employee
  orderId?: string; // If related to an order
}

export interface PersonnelRecord {
  id: string;
  targetId: string; // Document or note ID
  date: string;
  type: 'Belge' | 'Not' | 'İhtar' | 'Ödül' | 'Maaş Değişikliği' | 'İzin' | 'Rapor';
  title: string;
  description: string;
  documentUrl?: string;
  documentName?: string;
}

export interface Payroll {
  id: string;
  date: string; // YYYY-MM
  workedDays: number;
  basicSalary: number;
  overtimeHours: number;
  overtimePay: number;
  bonus: number;
  deductions: number;
  netSalary: number;
  status: 'Ödendi' | 'Bekliyor';
  emailSentAt?: string;
}

export interface JobApplication {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  positionApplied: string;
  applicationDate: string;
  status: 'Yeni' | 'İnceleniyor' | 'Mülakat' | 'Teklif' | 'Kabul Edildi' | 'Reddedildi';
  resumeUrl?: string;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
}

export interface Personnel {
  id: string;
  firstName: string;
  lastName: string;
  tcNo: string;
  birthDate: string;
  gender: 'Erkek' | 'Kadın' | 'Diğer';
  bloodType: string;
  phone: string;
  email: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  
  // Employment Info
  department: string;
  position: string;
  startDate: string;
  endDate?: string;
  employmentStatus: 'Aktif' | 'Ayrıldı' | 'İzinde';
  salary: number;
  advanceLimit?: number;
  iban: string;
  socialSecurityNo: string; // SGK No
  branch?: string; // Şube
  
  records: PersonnelRecord[];
  currency?: string;
  payrollRecords?: any[];
  fixtures?: { id: string; productId: string; productName: string; quantity: number; dateGiven: string; fixtureName?: string; serialNumber?: string; issueDate?: string; returnDate?: string; condition?: string; }[];
  payrolls?: Payroll[];

  // Leave Management
  annualLeaveEntitlement?: number;
  leaveRecords?: {
    id: string;
    startDate: string;
    endDate: string;
    type: 'Yıllık İzin' | 'Mazeret İzni' | 'Ücretsiz İzin' | 'Hastalık İzni' | 'Diğer';
    days: number;
    status: 'Bekliyor' | 'Onaylandı' | 'Reddedildi';
    description?: string;
  }[];
}

export enum ReconciliationStatus {
  PENDING = 'Bekliyor',
  APPROVED = 'Onaylandı',
  REJECTED = 'Reddedildi'
}

export interface Reconciliation {
  id: string;
  customerId: string;
  customerName: string;
  date: string;
  balanceType: 'Borç' | 'Alacak' | 'Yok';
  balance: number;
  status: ReconciliationStatus;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
  emailSentAt?: string;
  respondedAt?: string;
  responseNotes?: string;
}

export interface PermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export interface UserPermissions {
  uretim: PermissionSet;
  satinalma: PermissionSet;
  ceksenet: PermissionSet;
  ariza: PermissionSet;
  personel: PermissionSet;
  hizlisatis: PermissionSet;
  urunler: PermissionSet;
  satislar: PermissionSet;
  siparisler: PermissionSet;
  cariler: PermissionSet;
  kasa: PermissionSet;
  teklifler: PermissionSet;
  ajanda: PermissionSet;
  depo: PermissionSet;
  efatura: PermissionSet;
  eirsaliye?: PermissionSet;
  emustahsil?: PermissionSet;
  mutabakat: PermissionSet;
  stoksayim: PermissionSet;
  raporlar: PermissionSet;
  izin_yonetimi?: PermissionSet;
  crm: PermissionSet;
  whatsapp?: PermissionSet;
  terminal: PermissionSet;
  dokumanlar?: PermissionSet;
  paytr?: PermissionSet;
  ayarlar?: PermissionSet;
}

export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  passwordHash: string;
  role: 'Admin' | 'Kullanıcı';
  status: 'Aktif' | 'Pasif';
  permissions?: UserPermissions;
  assignedWarehouse?: string;
  branch?: string; // Şube
}

export interface Settings {
  companyName: string;
  address: string;
  city?: string;
  district?: string;
  phone: string;
  email: string;
  authorized_person?: string;
  barcode_type?: '1D' | 'QR';
  taxOffice?: string;
  taxNumber?: string;
  companyLogo?: string;
  bankName?: string;
  iban?: string;
  smtp_host: string;
  smtp_port: string;
  smtp_user: string;
  smtp_pass?: string;
  sms_token: string;
  sms_api_key?: string;
  sms_api_hash?: string;
  sms_sender_id?: string;
  sms_iys?: '0' | '1';
  sms_iys_list?: 'BIREYSEL' | 'TACIR';
  printer_header_text: string;
  printer_footer_text: string;
  email_template_service_ticket?: string;
  email_template_maintenance?: string;
  email_template_proposal?: string;
  
  // Fatura Şablon Ayarları
  invoiceTemplate_color?: string;
  invoiceTemplate_showQR?: boolean;
  invoiceTemplate_showLogo?: boolean;
  invoiceTemplate_logoUrl?: string;
  invoiceTemplate_stamp?: string;
  invoiceTemplate_notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
  invoiceTemplate_bankInfo?: string;
  invoiceTemplate_banks?: { id: string; bankName: string; iban: string; accountName: string; currency?: string; }[];
  invoiceTemplate_layoutOrder?: string[]; // e.g. ['info', 'gib', 'logo']
  invoiceTemplate_config?: InvoiceTemplateConfig;
  
  // Fiş Şablon Ayarları
  receiptTemplate_logoPosition?: 'left' | 'center' | 'right' | 'hidden';
  receiptTemplate_logoSize?: number;
  receiptTemplate_showTaxInfo?: boolean;
  customerDisplay_sliderInterval?: number;
  receiptTemplate_showAddress?: boolean;
  receiptTemplate_showPhone?: boolean;
  receiptTemplate_fontSize?: string;
  receiptTemplate_paperWidth?: string;

  // 80mm E-Arşiv Termal Şablon Ayarları
  earsiv80_title?: string;
  earsiv80_subtitle?: string;
  earsiv80_show_qr?: boolean;
  earsiv80_show_ettn?: boolean;
  earsiv80_show_kdv_breakdown?: boolean;
  earsiv80_show_words_total?: boolean;
  earsiv80_show_waybill_note?: boolean;
  earsiv80_legal_note?: string;
  earsiv80_footer_text?: string;

  // Termal Yazıcı Portu & Donanım Entegrasyonu (USB / Network / Tarayıcı)
  printer_connection_type?: 'browser' | 'usb' | 'network';
  printer_usb_device_name?: string;
  printer_usb_vendor_id?: string;
  printer_usb_product_id?: string;
  printer_network_ip?: string;
  printer_network_port?: number;
  printer_char_width?: number;
  printer_codepage?: 'CP857' | 'CP1254' | 'UTF8';
  printer_auto_cut?: boolean;
  printer_open_drawer?: boolean;
  printer_copies?: number;
  printer_auto_print_pos?: boolean;
  
  // Numaralandırma / Ön Ekler
  prefix_customer?: string;
  next_customer_id?: number;
  prefix_order?: string;
  next_order_id?: number;
  prefix_offer?: string;
  next_offer_id?: number;
  prefix_product?: string;
  next_product_id?: number;
  prefix_personnel?: string;
  next_personnel_id?: number;
  prefix_efatura?: string;
  next_efatura_id?: number;
  prefix_earsiv?: string;
  next_earsiv_id?: number;
  prefix_eirsaliye?: string;
  next_eirsaliye_id?: number;
  prefix_emustahsil?: string;
  next_emustahsil_id?: number;
  prefix_service?: string;
  next_service_id?: number;
  
  // Mail Şablonları
  email_template_customer?: string;
  email_template_reconciliation?: string;
  email_template_personnel?: string;
  
  // E-Fatura & E-İrsaliye Entegrasyon (KolayEntegrasyon)
  efatura_username?: string;
  efatura_password?: string;
  efatura_apikey?: string;
  efatura_gb_alias?: string;
  efatura_pk_alias?: string;
  eirsaliye_gb_alias?: string;
  eirsaliye_pk_alias?: string;
  eirsaliye_receipt_prefix?: string;
  efatura_auto_number?: boolean;
  efatura_auto_queue?: boolean;

  // Hızlı Satış & Sipariş Belge Tercihi (Bilgi Fişi / E-Arşiv Fatura)
  sales_document_mode?: 'bilgi_fisi' | 'earsiv';
  sales_earsiv_confirmed_at?: string;
  
  // Arıza/Bakım Formu Tesisat Kontrol Listesi Şablonu
  plumbingChecklistTemplate?: string[];
  reminder_3_days_before?: boolean;
  reminder_1_day_before?: boolean;
  reminder_overdue?: boolean;
}

export interface EDespatchItem {
  productId?: string;
  productName: string;
  code?: string;
  quantity: number;
  unit: string;
  unitPrice?: number;
  note?: string;
}

export interface EDespatchDriver {
  firstName: string;
  familyName: string;
  nationalityId: string;
}

export interface EDespatchCarrier {
  name: string;
  taxNumber: string;
  taxOffice?: string;
  address?: string;
  city?: string;
  district?: string;
  country?: string;
}

export interface EDespatchDeliveryAddress {
  street?: string;
  streetName?: string;
  district?: string;
  citySubdivisionName?: string;
  city?: string;
  cityName?: string;
  postalZone?: string;
  country?: string;
}

export interface EDespatchWarehouseReceiptLine {
  lineId: number;
  productId?: string;
  productName: string;
  code?: string;
  unit?: string;
  deliveredQuantity: number;
  receivedQuantity: number;
  rejectedQuantity: number;
  shortQuantity: number;
  oversupplyQuantity: number;
  lotNumber?: string;
  expiryDate?: string;
  rejectReason?: string;
  createdNewProduct?: boolean;
}

export interface EDespatch {
  id: string;
  uuid?: string;
  direction: 'outbox' | 'inbox';
  profileId?: string; // TEMELIRSALIYE
  despatchType?: 'SEVK' | 'MATBUDAN';
  customerId?: string;
  customerName: string;
  customerTaxNumber?: string;
  customerTaxOffice?: string;
  customerAddress?: string;
  customerCity?: string;
  customerDistrict?: string;
  sourceUrn?: string;
  destinationUrn?: string;
  isGibVirtualPk?: boolean;
  date: string;
  issueTime?: string;
  actualDespatchDate?: string;
  actualDespatchTime?: string;
  transportMode?: 'own' | 'carrier';
  licensePlate?: string;
  trailerPlate?: string;
  drivers?: EDespatchDriver[];
  carrier?: EDespatchCarrier | null;
  deliveryAddress?: EDespatchDeliveryAddress;
  items: EDespatchItem[];
  totalQuantity?: number;
  totalAmount?: number;
  currency?: string;
  status: string;
  gibStatusCode?: string;
  gibStatusDescription?: string;
  envelopeUuid?: string;
  responseCode?: 'KABUL' | 'RED' | 'KISMIKABUL' | string;
  responseNote?: string;
  responseDate?: string;
  receiptAdviceUuid?: string;
  receiptAdviceId?: string;
  warehouseReceiptStatus?: 'Bekliyor' | 'Onaylandı' | 'Kısmi Onaylandı' | 'Reddedildi' | string;
  warehouseReceiptWarehouse?: string;
  warehouseReceiptDate?: string;
  warehouseReceiptBy?: string;
  warehouseReceiptNote?: string;
  warehouseReceiptLines?: EDespatchWarehouseReceiptLine[];
  orderId?: string;
  linkedInvoiceId?: string;
  notes?: string;
  xmlContent?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EProducerReceiptItem {
  productId?: string;
  code?: string;
  productName: string;
  quantity: number;
  unit: string;
  unitCode?: string;
  unitPrice: number;
  grossAmount?: number;
  gvStopajRate: number; // 0003 Gelir Vergisi Stopajı (%)
  gvStopajAmount?: number;
  sgkRate: number;      // SGK_PRIM Bağ-Kur / SGK Prim Kesintisi (%)
  sgkAmount?: number;
  borsaRate: number;    // 8001 Borsa Tescil Ücreti (%)
  borsaAmount?: number;
  meraRate: number;     // 9040 Mera Fonu (%)
  meraAmount?: number;
  totalDeduction?: number;
  netAmount?: number;
}

export interface EProducerReceipt {
  id: string;
  uuid?: string;
  customerId?: string;
  producerName: string;
  producerTaxNumber: string; // 11-digit TCKN
  producerTaxOffice?: string;
  producerAddress?: string;
  producerCity?: string;
  producerDistrict?: string;
  producerPostalZone?: string;
  producerPhone?: string;
  producerEmail?: string;
  date: string;
  issueTime?: string;
  deliveryDate?: string;
  sendingType?: 'ELEKTRONIK' | 'KAGIT';
  currency?: string;
  exchangeRate?: number;
  items: EProducerReceiptItem[];
  grossTotal: number;
  gvStopajTotal: number;
  sgkTotal: number;
  borsaTotal: number;
  meraTotal: number;
  deductionTotal: number;
  netPayable: number;
  status: string;
  gibStatusCode?: string;
  gibStatusDescription?: string;
  cancelReason?: string;
  warehouseName?: string;
  isStockProcessed?: boolean;
  purchaseRefNo?: string;
  paymentMethod?: 'Cari Hesap' | 'Nakit' | 'Havale / EFT';
  paymentAccountId?: string;
  isPurchaseRecorded?: boolean;
  isCariProcessed?: boolean;
  isPaymentProcessed?: boolean;
  importBatchId?: string;
  notes?: string;
  xmlContent?: string;
  createdAt?: string;
  updatedAt?: string;
}

export enum ServiceTicketStatus {
  PENDING = 'Bekliyor',
  IN_PROGRESS = 'İşlemde',
  COMPLETED = 'Tamamlandı',
  CANCELLED = 'İptal'
}

export interface ServiceMaterial {
  productId: string;
  productName: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  source?: 'Zimmet' | 'Depo';
  fixtureId?: string;
}

export interface ServiceTicket {
  id: string;
  customerId: string;
  customerName: string;
  personnelId?: string;
  personnelName?: string;
  deviceType: string;
  deviceInfo?: string;
  serialNumber?: string;
  issueDescription: string;
  status: ServiceTicketStatus;
  priority?: string;
  date?: string;
  dateCreated: string;
  dateCompleted?: string;
  materialsUsed: ServiceMaterial[];
  laborFee: number;
  taxRate: number;
  totalCost: number;
  resolutionNotes?: string;
  nextMaintenanceDate?: string;
  maintenancePeriodMonths?: number;
  maintenanceReminderSent?: boolean;
  plumbingChecklist?: { itemName: string; isChecked: boolean }[];
  isConvertedToOrder?: boolean;
  convertedOrderId?: string;
}

export type ReminderNoteType = 'Teklif' | 'Ödeme' | 'Tahsilat' | 'Personel' | 'Sipariş' | 'Satış' | 'Banka' | 'Genel';

export interface BankAccount {
  id: string;
  bankName: string;
  accountName: string;
  iban: string;
  balance: number;
  currency?: string;
}

export interface BOMItem {
  productId: string;
  quantity: number;
  unit: string;
}

export interface BOM {
  id: string;
  targetProductId: string;
  name: string;
  items: BOMItem[];
  instructions?: string;
  estimatedTimeMinutes?: number;
  isActive: boolean;
}

export type WorkOrderStatus = 'Planlandı' | 'Üretimde' | 'Kalite Kontrol' | 'Tamamlandı' | 'İptal';

export interface WorkOrder {
  id: string;
  bomId: string;
  targetProductId: string;
  plannedQuantity: number;
  producedQuantity: number;
  status: WorkOrderStatus;
  startDate?: string;
  endDate?: string;
  assignedTo?: string; // Personnel or Station
  lotNumber?: string;
  priority: 'Düşük' | 'Normal' | 'Yüksek' | 'Acil' | 'Kritik (Savunma/Havacılık)';
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  type: 'info' | 'success' | 'warning' | 'error';
  link?: string;
}

export interface ReminderNote {
  id: string;
  title: string;
  description: string;
  date: string;
  notificationTime?: string;
  notificationSent?: boolean;
  type: ReminderNoteType;
  isCompleted: boolean;
  relatedId?: string; // ID referencing a proposal, customer, personnel, etc.
  amount?: number;
}

export interface AttendanceRecord {
  id: string;
  personnelId: string;
  date: string;
  status: 'Geldi' | 'Gelmedi' | 'İzinli' | 'Raporlu';
  entryTime?: string;
  exitTime?: string;
  overtimeHours?: number;
}

export interface SalaryAdjustment {
  id: string;
  personnelId: string;
  date: string;
  type: 'Avans' | 'Kesinti' | 'Prim';
  amount: number;
  description: string;
  status?: 'Bekliyor' | 'Onaylandı' | 'Reddedildi' | string;
}

export interface PersonnelTask {
  id: string;
  personnelId: string;
  title: string;
  description: string;
  status: 'Bekliyor' | 'Devam Ediyor' | 'Tamamlandı' | 'İptal';
  dueDate: string;
  createdAt: string;
  priority: 'Düşük' | 'Normal' | 'Yüksek';
}

export interface PersonnelKPI {
  id: string;
  personnelId: string;
  month: string; // 'YYYY-MM'
  targetSalesAmount: number;
  actualSalesAmount: number;
  targetNewLeads: number;
  actualNewLeads: number;
}

export interface MeetingNote {
  id: string;
  customerId: string;
  date: string;
  notes: string;
  nextContactDate?: string;
  personnelId?: string;
}

export type ChequeNoteStatus = 'Portföyde' | 'Tahsilde' | 'Ciro Edildi' | 'Tahsil Edildi' | 'Ödendi' | 'Karşılıksız/Ödenmedi' | 'İade Edildi';

export interface ChequeNote {
  id: string;
  type: 'Çek' | 'Senet';
  isGiven: boolean; // false = Alınan (Müşteriden), true = Verilen (Tedarikçiye)
  documentNumber: string;
  customerId?: string;
  customerName?: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  bankName?: string;
  branchName?: string;
  accountNumber?: string;
  drawer?: string;
  endorser?: string;
  status: ChequeNoteStatus;
  notes?: string;
  internalNotes?: { id: string; text: string; date: string; }[];
}

export interface Campaign {
  id: string;
  name: string;
  description?: string;
  customerGroup?: string;
  discountPercentage: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface Document {
  id: string;
  name: string;
  category: 'Fatura' | 'Teklif' | 'İrsaliye' | 'Sözleşme' | 'Diğer';
  tags: string[];
  uploadDate: string;
  size: number; // in bytes
  type: string; // mime type
  url?: string;
  uploadedBy?: string;
  relatedEntityId?: string;
}


export interface PayrollApproval {
  id: string;
  month: string; // YYYY-MM
  status: 'Onaylandı' | 'Taslak';
  approvedAt?: string;
  approvedBy?: string;
}

export interface PerformanceScore {
  id: string;
  personnelId: string;
  month: string; // YYYY-MM
  score: number; // 0-100
  notes?: string;
  createdAt: string;
}

export type InvoiceTemplateTheme =
  | 'kurumsal-zumrut'
  | 'klasik-gib'
  | 'modern-minimal'
  | 'finansal-antrasit'
  | 'kompakt-ticari';

export interface InvoiceTemplateConfig {
  theme: InvoiceTemplateTheme;
  fontFamily: 'manrope' | 'serif' | 'system';
  fontSize: 'compact' | 'normal' | 'large';
  borderStyle: 'solid' | 'subtle' | 'minimal';
  zebraRows: boolean;
  showGibLogo: boolean;
  showEttn: boolean;
  showProductCode: boolean;
  showDiscountColumn: boolean;
  showOtherTaxesColumn: boolean;
  showKdvBreakdown: boolean;
  showAmountInWords: boolean;
  showWaybillNotice: boolean;
  showOrderMeta: boolean;
  showSignatureBoxes: boolean;
  showStamp: boolean;
  showBankSection: boolean;
  showFooter: boolean;
  logoHeight: number;
  stampSize: number;
  sellerWebsite: string;
  sellerMersis: string;
  sellerTicaretSicil: string;
  brandSlogan: string;
  supportLine: string;
  footerText: string;
}
