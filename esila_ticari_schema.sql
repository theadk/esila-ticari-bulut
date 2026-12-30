-- Esila Ticari Yönetim Sistemi - MySQL Veritabanı Şeması


CREATE TABLE IF NOT EXISTS tenants (
    vkn VARCHAR(50) PRIMARY KEY,
    name VARCHAR(255),
    email VARCHAR(255),
    modules JSON,
    status ENUM('Bekliyor', 'Aktif', 'Pasif') DEFAULT 'Bekliyor',
    activationToken VARCHAR(255),
    isEsilaCustomer BOOLEAN DEFAULT FALSE,
    package ENUM('Aylık', 'Yıllık', 'Sınırsız') DEFAULT 'Yıllık',
    expirationDate DATETIME,
    sector VARCHAR(255),
    smsLimit INT DEFAULT 0,
    emailLimit INT DEFAULT 0,
    smsCount INT DEFAULT 0,
    emailCount INT DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
    vkn VARCHAR(50),

    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    email VARCHAR(255),
    passwordHash VARCHAR(255) NOT NULL,
    role ENUM('Admin', 'Kullanıcı') DEFAULT 'Kullanıcı',
    status ENUM('Aktif', 'Pasif') DEFAULT 'Aktif',
    permissions JSON,
    assignedWarehouse VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS settings (
    vkn VARCHAR(50),
    id INT DEFAULT 1,
    companyName VARCHAR(255),
    address TEXT,
    phone VARCHAR(50),
    email VARCHAR(255),
    taxOffice VARCHAR(255),
    taxNumber VARCHAR(255),
    companyLogo LONGTEXT,
    smtp_host VARCHAR(255),
    smtp_port VARCHAR(50),
    smtp_user VARCHAR(255),
    smtp_pass VARCHAR(255),
    sms_token VARCHAR(255),
    sms_sender_id VARCHAR(100),
    printer_header_text TEXT,
    printer_footer_text TEXT,
    prefix_customer VARCHAR(50),
    next_customer_id INT,
    prefix_order VARCHAR(50),
    next_order_id INT,
    prefix_offer VARCHAR(50),
    next_offer_id INT,
    prefix_product VARCHAR(50),
    next_product_id INT,
    prefix_personnel VARCHAR(50),
    next_personnel_id INT,
    efatura_username VARCHAR(255),
    efatura_password VARCHAR(255),
    efatura_apikey VARCHAR(255),
    plumbingChecklistTemplate JSON,
    PRIMARY KEY (vkn, id)
);

CREATE TABLE IF NOT EXISTS warehouses (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255),
    address TEXT,
    capacity INTEGER
);

CREATE TABLE IF NOT EXISTS categories (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255),
    sub_categories JSON
);

CREATE TABLE IF NOT EXISTS brands (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS products (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    code VARCHAR(255),
    name VARCHAR(255),
    price DECIMAL(15,2),
    purchasePrice DECIMAL(15,2),
    stock INTEGER,
    category VARCHAR(255),
    warehouse VARCHAR(255),
    barcode VARCHAR(255),
    description TEXT,
    brand VARCHAR(255),
    taxRate DECIMAL(5,2),
    warehouseStocks JSON,
    showInQuickSale BOOLEAN DEFAULT FALSE,
    unit VARCHAR(50) DEFAULT 'Adet',
    supplierPrice DECIMAL(15,2),
    image LONGTEXT,
    status VARCHAR(20) DEFAULT 'Aktif',
    subCategory VARCHAR(255),
    aisle VARCHAR(100),
    shelf VARCHAR(100),
    variants JSON,
    serials JSON,
    minStock DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(15) DEFAULT 'TRY',
    hasSerialTracking BOOLEAN DEFAULT FALSE,
    hasLotTracking BOOLEAN DEFAULT FALSE,
    hasExpirationTracking BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS customers (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    type ENUM('Bireysel', 'Kurumsal'),
    name VARCHAR(255),
    companyName VARCHAR(255),
    taxOffice VARCHAR(255),
    taxNumber VARCHAR(255),
    tcNo VARCHAR(11),
    email VARCHAR(255),
    phone VARCHAR(50),
    address TEXT,
    groupName VARCHAR(255),
    riskLimit DECIMAL(15,2)
);

CREATE TABLE IF NOT EXISTS customer_transactions (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    date DATETIME,
    type VARCHAR(50),
    amount DECIMAL(15,2),
    description TEXT,
    documentNo VARCHAR(255),
    FOREIGN KEY (customerId) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cash_transactions (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    date DATETIME,
    type ENUM('Gelir', 'Gider'),
    amount DECIMAL(15,2),
    category VARCHAR(255),
    description TEXT,
    documentNo VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS personnel (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    firstName VARCHAR(255),
    lastName VARCHAR(255),
    tcNo VARCHAR(11),
    birthDate DATE,
    gender VARCHAR(20),
    bloodType VARCHAR(10),
    phone VARCHAR(50),
    email VARCHAR(255),
    address TEXT,
    emergencyContactName VARCHAR(255),
    emergencyContactPhone VARCHAR(50),
    department VARCHAR(255),
    position VARCHAR(255),
    startDate DATE,
    endDate DATE,
    employmentStatus ENUM('Aktif', 'Ayrıldı', 'İzinde'),
    salary DECIMAL(15,2),
    iban VARCHAR(50),
    socialSecurityNo VARCHAR(50),
    currency VARCHAR(10),
    records JSON,
    payrollRecords JSON,
    fixtures JSON,
    payrolls JSON,
    leaveRecords JSON
);

CREATE TABLE IF NOT EXISTS personnel_records (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    personnelId VARCHAR(255),
    date DATETIME,
    type ENUM('Maaş', 'Avans', 'Prim', 'Kesinti', 'Diğer'),
    description TEXT,
    amount DECIMAL(15,2),
    FOREIGN KEY (personnelId) REFERENCES personnel(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS orders (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    date DATETIME,
    status VARCHAR(50) DEFAULT 'Bekliyor',
    totalVolume DECIMAL(15,2),
    totalWeight DECIMAL(15,2),
    totalAmount DECIMAL(15,2),
    subTotal DECIMAL(15,2),
    taxTotal DECIMAL(15,2),
    total DECIMAL(15,2),
    currency VARCHAR(50),
    exchangeRate DECIMAL(15,4),
    proposalId VARCHAR(255),
    notes TEXT,
    cargoProvider VARCHAR(255),
    cargoTrackingNumber VARCHAR(255),
    cargoBarcodeUrl VARCHAR(1000),
    items JSON,
    FOREIGN KEY (customerId) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS proposals (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    date DATE,
    validUntil DATE,
    subTotal DECIMAL(15,2),
    taxTotal DECIMAL(15,2),
    total DECIMAL(15,2),
    status ENUM('Taslak', 'Gönderildi', 'Kabul Edildi', 'Reddedildi'),
    items JSON,
    FOREIGN KEY (customerId) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reconciliations (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    customerEmail VARCHAR(255),
    date VARCHAR(255),
    balanceType VARCHAR(50),
    balance DECIMAL(15,2),
    status VARCHAR(50),
    notes TEXT,
    emailSentAt VARCHAR(255),
    respondedAt VARCHAR(255),
    responseNotes TEXT
);

CREATE TABLE IF NOT EXISTS service_tickets (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    personnelId VARCHAR(255),
    personnelName VARCHAR(255),
    deviceType VARCHAR(255),
    serialNumber VARCHAR(255),
    issueDescription TEXT,
    status VARCHAR(50),
    dateCreated DATETIME,
    dateCompleted DATETIME,
    materialsUsed JSON,
    laborFee DECIMAL(15,2),
    taxRate DECIMAL(5,2),
    totalCost DECIMAL(15,2),
    resolutionNotes TEXT,
    plumbingChecklist JSON,
    nextMaintenanceDate DATETIME,
    maintenancePeriodMonths INT,
    maintenanceReminderSent BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS stock_transfers (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    productId VARCHAR(255),
    productName VARCHAR(255),
    sourceWarehouse VARCHAR(255),
    targetWarehouse VARCHAR(255),
    quantity DECIMAL(15,2),
    date DATETIME,
    personnelName VARCHAR(255)
);

-- Örnek Veriler (Opsiyonel)

INSERT IGNORE INTO tenants (vkn, name, email, modules, status) VALUES ('1111111111', 'Esila Master', 'admin@firma.com', '["all"]', 'Aktif');

INSERT IGNORE INTO users (id, vkn, name, username, email, passwordHash, role, status)
VALUES ('admin-1', '1111111111', 'Sistem Yöneticisi', 'admin', 'admin@firma.com', 'admin123', 'Admin', 'Aktif');

INSERT IGNORE INTO settings (vkn, id, companyName, email)
VALUES ('1111111111', 1, 'Esila Master', 'admin@firma.com');

CREATE TABLE IF NOT EXISTS e_invoices (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    orderId VARCHAR(255),
    customerName VARCHAR(255),
    amount DECIMAL(15,2),
    type VARCHAR(255),
    invoiceType VARCHAR(50),
    scenario VARCHAR(255),
    date VARCHAR(100),
    dueDate VARCHAR(50),
    status VARCHAR(50) DEFAULT 'Taslak',
    currency VARCHAR(20),
    exchangeRate DECIMAL(15,4),
    exceptionCode VARCHAR(50),
    items LONGTEXT,
    xmlContent LONGTEXT,
    isProcessed BOOLEAN DEFAULT FALSE,
    supplierTaxNumber VARCHAR(50),
    supplierTaxOffice VARCHAR(255),
    subTotal DECIMAL(15,2),
    taxTotal DECIMAL(15,2),
    total DECIMAL(15,2),
    uuid VARCHAR(255),
    note TEXT,
    notes TEXT,
    warehouseName VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS email_logs (
    id VARCHAR(255) PRIMARY KEY,
    vkn VARCHAR(50),
    recipient VARCHAR(255),
    subject VARCHAR(255),
    status ENUM('Başarılı', 'Başarısız'),
    errorMessage TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activation_logs (
    id VARCHAR(255) PRIMARY KEY,
    vkn VARCHAR(50),
    tenantName VARCHAR(255),
    action VARCHAR(50),
    status VARCHAR(50),
    details TEXT,
    date DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS session_logs (
    id VARCHAR(255) PRIMARY KEY,
    vkn VARCHAR(50),
    tenantName VARCHAR(255),
    userId VARCHAR(255),
    username VARCHAR(255),
    action VARCHAR(50),
    date DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reminder_notes (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    title VARCHAR(255),
    description TEXT,
    date DATETIME,
    type VARCHAR(50),
    isCompleted BOOLEAN DEFAULT FALSE,
    relatedId VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS purchase_requests (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    date DATETIME,
    requestedBy VARCHAR(255),
    department VARCHAR(255),
    items JSON,
    status VARCHAR(50),
    notes TEXT,
    approvedBy VARCHAR(255),
    approvalDate DATETIME,
    expectedDeliveryDate DATETIME
);

CREATE TABLE IF NOT EXISTS cheque_notes (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    type VARCHAR(50),
    isGiven BOOLEAN,
    documentNumber VARCHAR(255),
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    amount DECIMAL(15,2),
    issueDate DATETIME,
    dueDate DATETIME,
    bankName VARCHAR(255),
    branchName VARCHAR(255),
    accountNumber VARCHAR(255),
    drawer VARCHAR(255),
    endorser VARCHAR(255),
    status VARCHAR(50),
    notes TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    userId VARCHAR(255),
    title VARCHAR(255),
    message TEXT,
    isRead BOOLEAN DEFAULT FALSE,
    createdAt DATETIME,
    type VARCHAR(50),
    link VARCHAR(1000)
);

CREATE TABLE IF NOT EXISTS campaigns (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255),
    description TEXT,
    customerGroup VARCHAR(255),
    discountPercentage DECIMAL(15,2),
    startDate DATETIME,
    endDate DATETIME,
    isActive BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS attendance (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    personnelId VARCHAR(255),
    date DATE,
    status VARCHAR(50),
    entryTime VARCHAR(50),
    exitTime VARCHAR(50),
    overtimeHours DECIMAL(15,2)
);

CREATE TABLE IF NOT EXISTS salary_adjustments (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    personnelId VARCHAR(255),
    date DATE,
    type VARCHAR(50),
    amount DECIMAL(15,2),
    description TEXT
);

CREATE TABLE IF NOT EXISTS meeting_notes (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    customerId VARCHAR(255),
    date DATETIME,
    notes TEXT,
    nextContactDate DATETIME,
    personnelId VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS personnel_kpis (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    personnelId VARCHAR(255),
    month VARCHAR(50),
    targetSalesAmount DECIMAL(15,2),
    actualSalesAmount DECIMAL(15,2),
    targetNewLeads INT,
    actualNewLeads INT
);

CREATE TABLE IF NOT EXISTS suspended_carts (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255),
    date VARCHAR(255),
    items JSON,
    customerId VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS job_applications (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    firstName VARCHAR(255),
    lastName VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    positionApplied VARCHAR(255),
    applicationDate DATETIME,
    status VARCHAR(50) DEFAULT 'Yeni',
    resumeUrl VARCHAR(1000),
    notes TEXT
);

CREATE TABLE IF NOT EXISTS bank_accounts (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    bankName VARCHAR(255),
    accountName VARCHAR(255),
    iban VARCHAR(255),
    balance DECIMAL(15,2)
);

CREATE TABLE IF NOT EXISTS boms (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    targetProductId VARCHAR(255),
    name VARCHAR(255),
    items JSON,
    estimatedTimeMinutes INTEGER,
    isActive BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS work_orders (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    bomId VARCHAR(255),
    plannedQuantity INTEGER,
    producedQuantity INTEGER DEFAULT 0,
    status VARCHAR(50) DEFAULT 'Planlandı',
    targetProductId VARCHAR(255),
    priority VARCHAR(50) DEFAULT 'Normal'
);

CREATE TABLE IF NOT EXISTS personnel_tasks (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    personnelId VARCHAR(255),
    title VARCHAR(255),
    description TEXT,
    status VARCHAR(50),
    dueDate VARCHAR(50),
    createdAt VARCHAR(50),
    priority VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS documents (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255),
    category VARCHAR(100),
    tags JSON,
    uploadDate VARCHAR(50),
    size INTEGER,
    type VARCHAR(100),
    url TEXT,
    uploadedBy VARCHAR(255),
    relatedEntityId VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS waybills (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    supplierId VARCHAR(255),
    documentNo VARCHAR(255),
    date DATETIME,
    items JSON,
    totalAmount DECIMAL(15,2)
);

CREATE TABLE IF NOT EXISTS payment_notifications (
    id VARCHAR(255) PRIMARY KEY,
    vkn VARCHAR(50),
    tenantName VARCHAR(255),
    senderName VARCHAR(255),
    senderBank VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    package VARCHAR(100),
    amount DECIMAL(15,2),
    transferDate VARCHAR(100),
    notes TEXT,
    status VARCHAR(50) DEFAULT 'Bekliyor',
    date DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS e_despatches (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    uuid VARCHAR(100),
    direction VARCHAR(20) DEFAULT 'outbox',
    profileId VARCHAR(50) DEFAULT 'TEMELIRSALIYE',
    despatchType VARCHAR(50) DEFAULT 'SEVK',
    customerId VARCHAR(255),
    customerName VARCHAR(255),
    customerTaxNumber VARCHAR(50),
    customerTaxOffice VARCHAR(150),
    customerAddress TEXT,
    customerCity VARCHAR(100),
    customerDistrict VARCHAR(100),
    sourceUrn VARCHAR(255),
    destinationUrn VARCHAR(255),
    isGibVirtualPk BOOLEAN DEFAULT FALSE,
    date VARCHAR(50),
    issueTime VARCHAR(20),
    actualDespatchDate VARCHAR(50),
    actualDespatchTime VARCHAR(20),
    transportMode VARCHAR(30) DEFAULT 'own',
    licensePlate VARCHAR(50),
    trailerPlate VARCHAR(50),
    drivers JSON,
    carrier JSON,
    deliveryAddress JSON,
    items JSON,
    totalQuantity DECIMAL(15,4) DEFAULT 0,
    totalAmount DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(10) DEFAULT 'TRY',
    status VARCHAR(50) DEFAULT 'Taslak',
    gibStatusCode VARCHAR(50),
    gibStatusDescription TEXT,
    envelopeUuid VARCHAR(100),
    responseCode VARCHAR(30),
    responseNote TEXT,
    responseDate VARCHAR(50),
    receiptAdviceUuid VARCHAR(100),
    receiptAdviceId VARCHAR(100),
    orderId VARCHAR(255),
    linkedInvoiceId VARCHAR(255),
    notes TEXT,
    xmlContent LONGTEXT,
    warehouseReceiptLines JSON,
    isStockProcessed BOOLEAN DEFAULT FALSE,
    createdAt VARCHAR(50),
    updatedAt VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS payroll_approvals (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    month VARCHAR(20),
    status VARCHAR(50) DEFAULT 'Taslak',
    approvedAt VARCHAR(50),
    approvedBy VARCHAR(255),
    INDEX idx_payroll_approvals_vkn (vkn)
);

CREATE TABLE IF NOT EXISTS e_producer_receipts (
    vkn VARCHAR(50),
    id VARCHAR(255) PRIMARY KEY,
    uuid VARCHAR(100),
    customerId VARCHAR(255),
    producerName VARCHAR(255),
    producerTaxNumber VARCHAR(50),
    producerTaxOffice VARCHAR(150),
    producerAddress TEXT,
    producerCity VARCHAR(100),
    producerDistrict VARCHAR(100),
    producerPostalZone VARCHAR(20),
    producerPhone VARCHAR(50),
    producerEmail VARCHAR(150),
    date VARCHAR(50),
    issueTime VARCHAR(20),
    deliveryDate VARCHAR(50),
    sendingType VARCHAR(20) DEFAULT 'ELEKTRONIK',
    currency VARCHAR(10) DEFAULT 'TRY',
    exchangeRate DECIMAL(15,6) DEFAULT 1,
    items JSON,
    grossTotal DECIMAL(15,2) DEFAULT 0,
    gvStopajTotal DECIMAL(15,2) DEFAULT 0,
    sgkTotal DECIMAL(15,2) DEFAULT 0,
    borsaTotal DECIMAL(15,2) DEFAULT 0,
    meraTotal DECIMAL(15,2) DEFAULT 0,
    deductionTotal DECIMAL(15,2) DEFAULT 0,
    netPayable DECIMAL(15,2) DEFAULT 0,
    status VARCHAR(50) DEFAULT 'Taslak',
    gibStatusCode VARCHAR(50),
    gibStatusDescription TEXT,
    cancelReason TEXT,
    warehouseName VARCHAR(150),
    isStockProcessed BOOLEAN DEFAULT FALSE,
    purchaseRefNo VARCHAR(100),
    paymentMethod VARCHAR(50),
    paymentAccountId VARCHAR(100),
    isPurchaseRecorded BOOLEAN DEFAULT FALSE,
    isCariProcessed BOOLEAN DEFAULT FALSE,
    isPaymentProcessed BOOLEAN DEFAULT FALSE,
    importBatchId VARCHAR(100),
    notes TEXT,
    xmlContent LONGTEXT,
    createdAt VARCHAR(50),
    updatedAt VARCHAR(50),
    INDEX idx_e_producer_receipts_vkn (vkn)
);

CREATE TABLE IF NOT EXISTS e_invoice_queue (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    invoiceId VARCHAR(120) NOT NULL,
    orderId VARCHAR(120),
    customerName VARCHAR(255),
    channel VARCHAR(30) DEFAULT 'AUTO',
    amount DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(15) DEFAULT 'TRY',
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    attempts INT NOT NULL DEFAULT 0,
    maxAttempts INT NOT NULL DEFAULT 3,
    lastError TEXT,
    officialDocumentId VARCHAR(120),
    officialUuid VARCHAR(120),
    payloadJson LONGTEXT,
    nextRetryAt DATETIME NULL,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_eiq_vkn_status (vkn, status),
    INDEX idx_eiq_status_retry (status, nextRetryAt)
);

CREATE TABLE IF NOT EXISTS whatsapp_config (
    vkn VARCHAR(50) PRIMARY KEY,
    enabled BOOLEAN DEFAULT FALSE,
    phoneNumberId VARCHAR(100),
    businessAccountId VARCHAR(100),
    displayPhone VARCHAR(50),
    businessName VARCHAR(255),
    accessToken TEXT,
    verifyToken VARCHAR(255),
    appSecret VARCHAR(255),
    apiVersion VARCHAR(20) DEFAULT 'v21.0',
    defaultCountryCode VARCHAR(10) DEFAULT '90',
    autoSendMutabakat BOOLEAN DEFAULT FALSE,
    autoSendTeklif BOOLEAN DEFAULT FALSE,
    autoSendAriza BOOLEAN DEFAULT FALSE,
    autoSendCari BOOLEAN DEFAULT FALSE,
    autoSendPersonel BOOLEAN DEFAULT FALSE,
    templatesJson LONGTEXT,
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    direction VARCHAR(20) NOT NULL DEFAULT 'outbound',
    module VARCHAR(40) NOT NULL DEFAULT 'genel',
    entityId VARCHAR(120),
    recipientName VARCHAR(255),
    phone VARCHAR(40) NOT NULL,
    messageType VARCHAR(30) NOT NULL DEFAULT 'text',
    templateName VARCHAR(120),
    body TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'queued',
    waMessageId VARCHAR(180),
    errorMessage TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_wa_msg_vkn_created (vkn, createdAt),
    INDEX idx_wa_msg_wamid (waMessageId),
    INDEX idx_wa_msg_module (vkn, module)
);

CREATE TABLE IF NOT EXISTS paytr_configs (
    vkn VARCHAR(50) PRIMARY KEY,
    enabled TINYINT(1) DEFAULT 0,
    merchantId VARCHAR(100),
    merchantKey VARCHAR(255),
    merchantSalt VARCHAR(255),
    testMode TINYINT(1) DEFAULT 1,
    noInstallment TINYINT(1) DEFAULT 0,
    maxInstallment INT DEFAULT 0,
    currency VARCHAR(10) DEFAULT 'TL',
    defaultCashAccountId VARCHAR(100),
    usePaytrLinkApi TINYINT(1) DEFAULT 1,
    callbackUrlOverride VARCHAR(500),
    updatedAt VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS paytr_payments (
    id VARCHAR(120) PRIMARY KEY,
    vkn VARCHAR(50),
    linkId VARCHAR(64),
    merchantOid VARCHAR(100),
    module VARCHAR(32),
    entityId VARCHAR(120),
    customerId VARCHAR(120),
    customerName VARCHAR(255),
    customerEmail VARCHAR(255),
    customerPhone VARCHAR(50),
    customerAddress TEXT,
    title VARCHAR(255),
    description TEXT,
    amount DECIMAL(15,2) DEFAULT 0,
    paidAmount DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(10) DEFAULT 'TL',
    status VARCHAR(32) DEFAULT 'pending',
    paymentType VARCHAR(50),
    installmentCount INT DEFAULT 0,
    paytrToken VARCHAR(255),
    paytrLinkId VARCHAR(120),
    paytrLinkUrl VARCHAR(500),
    hostedLinkUrl VARCHAR(500),
    basketJson LONGTEXT,
    failedReason TEXT,
    testMode TINYINT(1) DEFAULT 1,
    createdAt VARCHAR(50),
    paidAt VARCHAR(50),
    updatedAt VARCHAR(50),
    INDEX idx_paytr_vkn (vkn),
    INDEX idx_paytr_oid (merchantOid),
    INDEX idx_paytr_link (linkId)
);

CREATE TABLE IF NOT EXISTS license_packages (
    id VARCHAR(120) PRIMARY KEY,
    code VARCHAR(64),
    name VARCHAR(120) NOT NULL,
    description TEXT,
    price DECIMAL(15,2) DEFAULT 0,
    currency VARCHAR(10) DEFAULT 'TRY',
    billingPeriod VARCHAR(32) DEFAULT 'monthly',
    durationMonths INT DEFAULT 1,
    modules LONGTEXT,
    smsLimit INT DEFAULT 0,
    emailLimit INT DEFAULT 0,
    maxUsers INT DEFAULT 0,
    badgeText VARCHAR(64) DEFAULT '',
    isFeatured TINYINT(1) DEFAULT 0,
    isActive TINYINT(1) DEFAULT 1,
    sortOrder INT DEFAULT 0,
    createdAt VARCHAR(50),
    updatedAt VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS superadmin_auth (
    id VARCHAR(64) PRIMARY KEY,
    username VARCHAR(120) NOT NULL,
    passwordHash VARCHAR(255) NOT NULL,
    updatedAt VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS verification_logs (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50),
    tenantName VARCHAR(255),
    email VARCHAR(255) NOT NULL,
    code VARCHAR(20),
    action VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,
    ipAddress VARCHAR(100),
    details TEXT,
    date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registration_otps (
    email VARCHAR(255) PRIMARY KEY,
    vkn VARCHAR(50),
    codeSalt VARCHAR(64) NOT NULL,
    codeHash VARCHAR(128) NOT NULL,
    expiresAt BIGINT NOT NULL,
    createdAt BIGINT NOT NULL,
    lastSentAt BIGINT NOT NULL,
    attempts INT DEFAULT 0,
    maxAttempts INT DEFAULT 5,
    consumedAt BIGINT NULL,
    INDEX idx_reg_otp_expires (expiresAt)
);

CREATE TABLE IF NOT EXISTS bank_excel_imports (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    fileName VARCHAR(255) NOT NULL,
    bankName VARCHAR(120),
    iban VARCHAR(40),
    bankAccountId VARCHAR(100),
    currency VARCHAR(12) DEFAULT 'TRY',
    totalRows INT DEFAULT 0,
    importedCount INT DEFAULT 0,
    matchedCount INT DEFAULT 0,
    matchedCariCount INT DEFAULT 0,
    totalInflow DECIMAL(15,2) DEFAULT 0,
    totalOutflow DECIMAL(15,2) DEFAULT 0,
    openingBalance DECIMAL(15,2) NULL,
    closingBalance DECIMAL(15,2) NULL,
    balanceVariance DECIMAL(15,2) NULL,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bx_imp_vkn_created (vkn, createdAt)
);

CREATE TABLE IF NOT EXISTS bank_excel_transactions (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    importId VARCHAR(100) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    bankAccountId VARCHAR(100),
    cashTransactionId VARCHAR(100),
    customerId VARCHAR(100),
    txDate VARCHAR(20),
    direction VARCHAR(20),
    amount DECIMAL(15,2) DEFAULT 0,
    category VARCHAR(80),
    reference VARCHAR(120),
    description TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_bx_tx_vkn_fp (vkn, fingerprint),
    INDEX idx_bx_tx_vkn_date (vkn, txDate)
);

CREATE TABLE IF NOT EXISTS ziraat_mt940_config (
    vkn VARCHAR(50) PRIMARY KEY,
    enabled BOOLEAN DEFAULT FALSE,
    customerNo VARCHAR(100),
    institutionCode VARCHAR(100),
    username VARCHAR(150),
    password TEXT,
    defaultIban VARCHAR(40),
    defaultBankAccountId VARCHAR(100),
    endpointUrl VARCHAR(500),
    autoSyncBalance BOOLEAN DEFAULT TRUE,
    autoMatchCustomers BOOLEAN DEFAULT TRUE,
    lastSyncAt VARCHAR(50),
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ziraat_mt940_imports (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    source VARCHAR(30) NOT NULL DEFAULT 'file',
    fileName VARCHAR(255),
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    statementNo VARCHAR(80),
    openingBalance DECIMAL(15,2) NULL,
    closingBalance DECIMAL(15,2) NULL,
    totalRows INT DEFAULT 0,
    importedCount INT DEFAULT 0,
    skippedCount INT DEFAULT 0,
    totalInflow DECIMAL(15,2) DEFAULT 0,
    totalOutflow DECIMAL(15,2) DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ziraat_imp_vkn_created (vkn, createdAt)
);

CREATE TABLE IF NOT EXISTS ziraat_mt940_transactions (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    importId VARCHAR(100) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    cashTransactionId VARCHAR(100),
    customerId VARCHAR(100),
    valueDate VARCHAR(20),
    direction VARCHAR(20),
    amount DECIMAL(15,2) DEFAULT 0,
    category VARCHAR(80),
    channel VARCHAR(40),
    bankRef VARCHAR(120),
    narrative TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_ziraat_tx_vkn_fp (vkn, fingerprint),
    INDEX idx_ziraat_tx_vkn_date (vkn, valueDate)
);

CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_config (
    vkn VARCHAR(50) PRIMARY KEY,
    enabled BOOLEAN DEFAULT FALSE,
    customerNo VARCHAR(100),
    institutionCode VARCHAR(100),
    username VARCHAR(150),
    password TEXT,
    defaultIban VARCHAR(40),
    defaultBankAccountId VARCHAR(100),
    endpointUrl VARCHAR(500),
    autoSyncBalance BOOLEAN DEFAULT TRUE,
    autoMatchCustomers BOOLEAN DEFAULT TRUE,
    lastSyncAt VARCHAR(50),
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_imports (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    source VARCHAR(30) NOT NULL DEFAULT 'file',
    fileName VARCHAR(255),
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    statementNo VARCHAR(80),
    openingBalance DECIMAL(15,2) NULL,
    closingBalance DECIMAL(15,2) NULL,
    totalRows INT DEFAULT 0,
    importedCount INT DEFAULT 0,
    skippedCount INT DEFAULT 0,
    totalInflow DECIMAL(15,2) DEFAULT 0,
    totalOutflow DECIMAL(15,2) DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_vk_imp_vkn_created (vkn, createdAt)
);

CREATE TABLE IF NOT EXISTS vakif_katilim_mt940_transactions (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    importId VARCHAR(100) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    cashTransactionId VARCHAR(100),
    customerId VARCHAR(100),
    valueDate VARCHAR(20),
    direction VARCHAR(20),
    amount DECIMAL(15,2) DEFAULT 0,
    category VARCHAR(80),
    channel VARCHAR(40),
    bankRef VARCHAR(120),
    narrative TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_vk_tx_vkn_fp (vkn, fingerprint),
    INDEX idx_vk_tx_vkn_date (vkn, valueDate)
);

CREATE TABLE IF NOT EXISTS enpara_mt940_config (
    vkn VARCHAR(50) PRIMARY KEY,
    enabled BOOLEAN DEFAULT FALSE,
    customerNo VARCHAR(100),
    institutionCode VARCHAR(100),
    username VARCHAR(150),
    password TEXT,
    defaultIban VARCHAR(40),
    defaultBankAccountId VARCHAR(100),
    endpointUrl VARCHAR(500),
    autoSyncBalance BOOLEAN DEFAULT TRUE,
    autoMatchCustomers BOOLEAN DEFAULT TRUE,
    lastSyncAt VARCHAR(50),
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enpara_mt940_imports (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    source VARCHAR(30) NOT NULL DEFAULT 'file',
    fileName VARCHAR(255),
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    statementNo VARCHAR(80),
    openingBalance DECIMAL(15,2) NULL,
    closingBalance DECIMAL(15,2) NULL,
    totalRows INT DEFAULT 0,
    importedCount INT DEFAULT 0,
    skippedCount INT DEFAULT 0,
    totalInflow DECIMAL(15,2) DEFAULT 0,
    totalOutflow DECIMAL(15,2) DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_enp_imp_vkn_created (vkn, createdAt)
);

CREATE TABLE IF NOT EXISTS enpara_mt940_transactions (
    id VARCHAR(100) PRIMARY KEY,
    vkn VARCHAR(50) NOT NULL,
    importId VARCHAR(100) NOT NULL,
    fingerprint VARCHAR(64) NOT NULL,
    accountIban VARCHAR(40),
    bankAccountId VARCHAR(100),
    cashTransactionId VARCHAR(100),
    customerId VARCHAR(100),
    valueDate VARCHAR(20),
    direction VARCHAR(20),
    amount DECIMAL(15,2) DEFAULT 0,
    category VARCHAR(80),
    channel VARCHAR(40),
    bankRef VARCHAR(120),
    narrative TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_enp_tx_vkn_fp (vkn, fingerprint),
    INDEX idx_enp_tx_vkn_date (vkn, valueDate)
);



