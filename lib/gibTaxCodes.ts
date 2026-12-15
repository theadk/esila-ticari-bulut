export type GibInvoiceTypeCode =
  | 'SATIS'
  | 'IADE'
  | 'TEVKIFAT'
  | 'TEVKIFATIADE'
  | 'ISTISNA'
  | 'OZELMATRAH'
  | 'IHRACKAYITLI'
  | 'KONAKLAMAVERGISI'
  | 'SGK'
  | 'KOMISYONCU'
  | 'SARJ'
  | 'SARJANLIK'
  | 'ILAC_TIBBICIHAZ'
  | 'YATIRIMTESVIK';

export type GibScenarioCode =
  | 'TEMELFATURA'
  | 'TICARIFATURA'
  | 'EARSIVFATURA'
  | 'KAMU'
  | 'IHRACAT'
  | 'YOLCUBERABERFATURA'
  | 'HKS'
  | 'ENERJI'
  | 'ILAC_TIBBICIHAZ'
  | 'YATIRIMTESVIK';

export interface GibInvoiceTypeDef {
  code: GibInvoiceTypeCode;
  label: string;
  shortLabel: string;
  description: string;
  channels: ('E-Fatura' | 'E-Arşiv')[];
  recommendedScenario?: GibScenarioCode;
  requiresReturnRef?: boolean;
  requiresWithholding?: boolean;
  requiresException?: boolean;
  requiresSpecialBase?: boolean;
  requiresExportRegistered?: boolean;
  requiresAccommodationTax?: boolean;
  requiresSgk?: boolean;
  requiresHalKunye?: boolean;
  requiresCharging?: boolean;
  requiresPharmaDevice?: boolean;
  requiresInvestmentIncentive?: boolean;
}

export interface GibScenarioDef {
  code: GibScenarioCode;
  label: string;
  description: string;
  channels: ('E-Fatura' | 'E-Arşiv')[];
}

export interface GibCodeItem {
  code: string;
  name: string;
  label: string;
  description: string;
}

export interface GibTevkifatCode {
  code: string;
  name: string;
  description: string;
  numerator: number;
  denominator: number;
  ratioLabel: string;
  percent: number; // e.g. 70 for 7/10
}

export const GIB_SCENARIOS: GibScenarioDef[] = [
  {
    code: 'TICARIFATURA',
    label: 'Ticari Fatura (TICARIFATURA)',
    description: 'Alıcının 8 gün içinde kabul/red uygulama yanıtı verebildiği standart e-Fatura senaryosu.',
    channels: ['E-Fatura'],
  },
  {
    code: 'TEMELFATURA',
    label: 'Temel Fatura (TEMELFATURA)',
    description: 'Kabul/red süreci olmadan doğrudan iletilen temel e-Fatura senaryosu (İade, SGK vb. için önerilir).',
    channels: ['E-Fatura'],
  },
  {
    code: 'EARSIVFATURA',
    label: 'e-Arşiv Fatura (EARSIVFATURA)',
    description: 'e-Fatura mükellefi olmayan kurum veya bireylere düzenlenen elektronik arşiv faturası.',
    channels: ['E-Arşiv'],
  },
  {
    code: 'KAMU',
    label: 'Kamu Faturası (KAMU)',
    description: '5018 sayılı Kanuna tabi kamu kurum ve kuruluşlarına kesilen e-Faturalar (IBAN zorunludur).',
    channels: ['E-Fatura'],
  },
  {
    code: 'IHRACAT',
    label: 'İhracat Faturası (IHRACAT)',
    description: 'Gümrük çıkış beyannamesine konu mal ihracatı e-Faturaları.',
    channels: ['E-Fatura'],
  },
  {
    code: 'YOLCUBERABERFATURA',
    label: 'Yolcu Beraber Fatura (YOLCUBERABERFATURA)',
    description: 'Türkiye’de ikamet etmeyen yolculara yapılan KDV iadeli satışlar.',
    channels: ['E-Fatura'],
  },
  {
    code: 'HKS',
    label: 'Hal Kayıt Sistemi (HKS)',
    description: 'Sebze-meyve hallerinde komisyoncu veya tüccar aracılığıyla düzenlenen hal faturaları.',
    channels: ['E-Fatura'],
  },
  {
    code: 'ENERJI',
    label: 'Enerji / Şarj Senaryosu (ENERJI)',
    description: 'Elektrikli araç şarj ağı işletmecileri için dönem ve istasyon bilgili senaryo.',
    channels: ['E-Fatura'],
  },
  {
    code: 'ILAC_TIBBICIHAZ',
    label: 'İlaç ve Tıbbi Cihaz (ILAC_TIBBICIHAZ)',
    description: 'İTS / ÜTS takip numaralı ilaç ve tıbbi cihaz teslimleri.',
    channels: ['E-Fatura'],
  },
  {
    code: 'YATIRIMTESVIK',
    label: 'Yatırım Teşvik (YATIRIMTESVIK)',
    description: 'Yatırım teşvik belgesi kapsamındaki KDV istisnalı makine ve teçhizat teslimleri.',
    channels: ['E-Fatura'],
  },
];

export const GIB_INVOICE_TYPES: GibInvoiceTypeDef[] = [
  {
    code: 'SATIS',
    label: 'Satış (SATIS)',
    shortLabel: 'Satış',
    description: 'Standart mal ve hizmet satış faturası.',
    channels: ['E-Fatura', 'E-Arşiv'],
  },
  {
    code: 'IADE',
    label: 'İade (IADE)',
    shortLabel: 'İade',
    description: 'Önceki bir faturanın tamamının veya bir kısmının iadesi. İade edilen fatura no ve tarihi zorunludur.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'TEMELFATURA',
    requiresReturnRef: true,
  },
  {
    code: 'TEVKIFAT',
    label: 'Tevkifat (TEVKIFAT)',
    shortLabel: 'Tevkifat',
    description: 'KDV tevkifatına tabi işlemler. Seçilen GİB koduna göre KDV kesintisi ödenecek tutardan düşülür.',
    channels: ['E-Fatura', 'E-Arşiv'],
    requiresWithholding: true,
  },
  {
    code: 'TEVKIFATIADE',
    label: 'Tevkifat İade (TEVKIFATIADE)',
    shortLabel: 'Tevkifat İade',
    description: 'Tevkifatlı kesilmiş bir faturanın iadesi. Hem iade fatura bilgisi hem de GİB tevkifat kodu gerektirir.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'TEMELFATURA',
    requiresReturnRef: true,
    requiresWithholding: true,
  },
  {
    code: 'ISTISNA',
    label: 'İstisna (ISTISNA)',
    shortLabel: 'İstisna',
    description: 'KDV Kanunu kapsamında %0 KDV ile düzenlenen istisna faturası. GİB istisna kodu zorunludur.',
    channels: ['E-Fatura', 'E-Arşiv'],
    requiresException: true,
  },
  {
    code: 'OZELMATRAH',
    label: 'Özel Matrah (OZELMATRAH)',
    shortLabel: 'Özel Matrah',
    description: 'İkinci el taşıt/taşınmaz, altın, tütün, müzayede vb. özel matrah şekline tabi işlemler (801–812).',
    channels: ['E-Fatura', 'E-Arşiv'],
    requiresSpecialBase: true,
  },
  {
    code: 'IHRACKAYITLI',
    label: 'İhraç Kayıtlı (IHRACKAYITLI)',
    shortLabel: 'İhraç Kayıtlı',
    description: 'KDV Md. 11/1-c veya DİİB kapsamı ihraç kayıtlı teslim. KDV hesaplanır ancak alıcıdan tahsil edilmez.',
    channels: ['E-Fatura', 'E-Arşiv'],
    requiresExportRegistered: true,
  },
  {
    code: 'KONAKLAMAVERGISI',
    label: 'Konaklama Vergisi (KONAKLAMAVERGISI)',
    shortLabel: 'Konaklama Vergisi',
    description: 'Otel ve konaklama tesislerinde KDV’ye ek olarak %2 Konaklama Vergisi (0059) hesaplanır.',
    channels: ['E-Fatura', 'E-Arşiv'],
    requiresAccommodationTax: true,
  },
  {
    code: 'SGK',
    label: 'SGK Faturası (SGK)',
    shortLabel: 'SGK',
    description: 'Sosyal Güvenlik Kurumu’na kesilen eczane, hastane, optik, medikal veya mal/hizmet faturaları.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'TEMELFATURA',
    requiresSgk: true,
  },
  {
    code: 'KOMISYONCU',
    label: 'Komisyoncu / Hal (KOMISYONCU)',
    shortLabel: 'Komisyoncu',
    description: 'Hal Kayıt Sistemi (HKS) veya komisyoncu aracılığıyla yapılan satışlara ait faturalar.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'HKS',
    requiresHalKunye: true,
  },
  {
    code: 'SARJ',
    label: 'Elektrikli Araç Şarj (SARJ)',
    shortLabel: 'Şarj',
    description: 'Elektrikli araç şarj hizmetleri faturası. GİB kuralı gereği fatura dönemi (InvoicePeriod) zorunludur.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'ENERJI',
    requiresCharging: true,
  },
  {
    code: 'SARJANLIK',
    label: 'Anlık Şarj (SARJANLIK)',
    shortLabel: 'Anlık Şarj',
    description: 'Anlık elektrikli araç şarj işlemi faturası. Dönem bilgisi ve şarj ünitesi seri no (SerialID) eklenir.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'ENERJI',
    requiresCharging: true,
  },
  {
    code: 'ILAC_TIBBICIHAZ',
    label: 'İlaç / Tıbbi Cihaz (ILAC_TIBBICIHAZ)',
    shortLabel: 'İlaç / Tıbbi Cihaz',
    description: 'İTS / ÜTS takip kapsamındaki ilaç ve tıbbi cihaz faturaları (AdditionalItemIdentification).',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'ILAC_TIBBICIHAZ',
    requiresPharmaDevice: true,
  },
  {
    code: 'YATIRIMTESVIK',
    label: 'Yatırım Teşvik (YATIRIMTESVIK)',
    shortLabel: 'Yatırım Teşvik',
    description: 'Yatırım Teşvik Belgesi kapsamında %0 KDV istisnalı makine ve teçhizat teslimleri.',
    channels: ['E-Fatura', 'E-Arşiv'],
    recommendedScenario: 'YATIRIMTESVIK',
    requiresInvestmentIncentive: true,
  },
];

export const GIB_TEVKIFAT_CODES: GibTevkifatCode[] = [
  {
    code: '601',
    name: 'Yapım İşleri ve Bu İşlerle Birlikte İfa Edilen Mühendislik-Mimarlık',
    description: 'Yapım işleri ile bu işlerle birlikte ifa edilen mühendislik-mimarlık ve etüt-proje hizmetleri.',
    numerator: 4,
    denominator: 10,
    ratioLabel: '4/10',
    percent: 40,
  },
  {
    code: '602',
    name: 'Etüt, Plan-Proje, Danışmanlık, Denetim ve Benzeri Hizmetler',
    description: 'Piyasa etüt-araştırma, ekspertiz, plan-proje, teknik, ekonomik, mali ve hukuki danışmanlık ile denetim hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '603',
    name: 'Makine, Teçhizat, Demirbaş ve Taşıtlara Ait Tadil, Bakım ve Onarım',
    description: 'Makine, teçhizat, demirbaş ve taşıtlara ait tadil, bakım ve onarım hizmetleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '604',
    name: 'Yemek Servis Hizmeti',
    description: 'Personel, öğrenci, hasta vb. kişilere verilen yemek servis ve catering hizmetleri.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '605',
    name: 'Organizasyon Hizmeti',
    description: 'Konser, fuar, kutlama, parti, kokteyl, davet, kongre, seminer, panel, tanıtım ve benzeri organizasyon hizmetleri.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '606',
    name: 'İşgücü Temin Hizmetleri',
    description: 'Gerçek veya tüzel kişilerin faaliyetlerinin yürütülmesine ilişkin olarak ihtiyaç duydukları işgücünün temin edilmesi.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '607',
    name: 'Özel Güvenlik Hizmeti',
    description: '5188 sayılı Kanun kapsamında verilen özel güvenlik ve koruma hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '608',
    name: 'Yapı Denetim Hizmetleri',
    description: '4708 sayılı Kanun kapsamında yapı denetim kuruluşlarınca verilen yapı denetim hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '609',
    name: 'Fason Olarak Yaptırılan Tekstil ve Konfeksiyon İşleri',
    description: 'Fason tekstil, konfeksiyon, çanta ve ayakkabı dikim işleri ile bu işlere aracılık hizmetleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '610',
    name: 'Turistik Mağazalara Verilen Müşteri Bulma / Götürme Hizmeti',
    description: 'Turizm acentesi, rehber ve benzerlerince turist kafilelerini alışveriş etmeleri için belirli dükkanlara götürme hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '611',
    name: 'Spor Kulüplerinin Yayın, Reklam ve İsim Hakkı Gelirlerine Konu İşlemler',
    description: 'Profesyonel spor kulüplerinin yayın, reklam ve isim hakkı gelirlerine konu hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '612',
    name: 'Temizlik Hizmeti',
    description: 'Bina, tesis, işyeri, sokak, park ve benzeri alanların temizlik hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '613',
    name: 'Çevre ve Bahçe Bakım Hizmetleri',
    description: 'Park, bahçe, peyzaj, çim biçme, ağaç budama ve çevre bakım hizmetleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '614',
    name: 'Servis Taşımacılığı Hizmeti',
    description: 'Personel, öğrenci, müşteri ve benzerlerinin belirli bir güzergah dahilinde taşınması amacıyla ihdas edilen servis hizmetleri.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '615',
    name: 'Her Türlü Baskı ve Basım Hizmetleri',
    description: 'Kitap, ansiklopedi, risale, dergi, broşür, gazete, bülten, basılı kağıt, katalog, afiş, takvim, kartvizit baskı ve basım hizmetleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '616',
    name: '5018 Sayılı Kanuna Ekli Cetvellerdeki İdare, Kurum ve Kuruluşlara Yapılan Diğer Hizmetler',
    description: 'Belirlenmiş alıcılara ifa edilen ve özel olarak sayılmayan diğer bütün hizmetler.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '617',
    name: 'Hurda Metalden Elde Edilen Külçe Teslimleri',
    description: 'Hurda metalden elde edilen külçe teslimleri ve metal atık/hurda kaynaklı ürünler.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '618',
    name: 'Hurda Metalden Elde Edilenler Dışındaki Bakır, Çinko, Alüminyum Külçe Teslimleri',
    description: 'Birincil üretim bakır, çinko ve alüminyum külçe teslimleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '619',
    name: 'Bakır, Çinko, Alüminyum ve Kurşun Ürünlerinin Teslimi',
    description: 'Bakır, çinko, alüminyum ve kurşun alaşımlarından mamul profil, levha, tel, boru vb. ürün teslimleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '620',
    name: 'İstisnadan Vazgeçenlerin Hurda ve Atık Teslimi',
    description: 'KDV istisnasından vazgeçen mükelleflerin metal, plastik, lastik, kauçuk, kağıt, cam hurda ve atık teslimleri.',
    numerator: 7,
    denominator: 10,
    ratioLabel: '7/10',
    percent: 70,
  },
  {
    code: '621',
    name: 'Metal, Plastik, Lastik, Kauçuk, Kağıt ve Cam Hurda/Atıklardan Elde Edilen Hammadde Teslimi',
    description: 'Hurda ve atıkların işlenmesi sonucu elde edilen granül, çapak vb. hammadde teslimleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '622',
    name: 'Pamuk, Tiftik, Yün ve Yapağı ile Ham Post ve Deri Teslimleri',
    description: 'Kütlü ve elyaf pamuk, linter pamuk, pamuk lifi döküntüleri, natürel veya tops haldeki tiftik, yün ve yapağı ile ham post ve deri teslimleri.',
    numerator: 9,
    denominator: 10,
    ratioLabel: '9/10',
    percent: 90,
  },
  {
    code: '623',
    name: 'Ağaç ve Orman Ürünleri Teslimi',
    description: 'Ağaç işleme endüstrisinde kullanılan ve ilk madde-malzeme niteliğinde olan her türlü ağaç, tomruk, odun ile kereste, sunta, MDF teslimleri.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '624',
    name: 'Yük Taşımacılığı Hizmeti',
    description: 'Karayolu ile yapılan ticari yük taşımacılığı ve nakliye hizmetleri (kargo hariç).',
    numerator: 2,
    denominator: 10,
    ratioLabel: '2/10',
    percent: 20,
  },
  {
    code: '625',
    name: 'Ticari Reklam Hizmetleri',
    description: 'Mal veya hizmetlerin tanıtım ve pazarlamasına yönelik her türlü ticari reklam, medya planlama ve ajans hizmetleri.',
    numerator: 3,
    denominator: 10,
    ratioLabel: '3/10',
    percent: 30,
  },
  {
    code: '626',
    name: 'Diğer Teslimler (Devlet Malzeme Ofisi vb.)',
    description: 'KDV Genel Uygulama Tebliği kapsamında diğer kısmi tevkifata tabi teslimler.',
    numerator: 2,
    denominator: 10,
    ratioLabel: '2/10',
    percent: 20,
  },
  {
    code: '627',
    name: 'Demir-Çelik Ürünlerinin Teslimi',
    description: 'Cevherden, hurdadan veya diğer hammaddelerden üretilen demir-çelik ve alaşımlarından mamul inşaat demiri, profil, sac, boru vb. teslimler.',
    numerator: 5,
    denominator: 10,
    ratioLabel: '5/10',
    percent: 50,
  },
  {
    code: '650',
    name: 'Diğerleri (Tam Tevkifat / Özel Kapsam)',
    description: 'Özel düzenlemelere tabi diğer tevkifat işlemleri.',
    numerator: 10,
    denominator: 10,
    ratioLabel: '10/10',
    percent: 100,
  },
];

export const GIB_EXCEPTION_CODES: GibCodeItem[] = [
  { code: '351', name: 'İstisna Olmayan Diğer', label: '351 - İstisna Olmayan Diğer', description: 'KDV %0 uygulanan ancak özel bir istisna maddesine girmeyen diğer teslim ve hizmetler.' },
  { code: '301', name: '11/1-a Mal İhracatı', label: '301 - 11/1-a Mal İhracatı', description: 'Yurt dışındaki müşterilere yapılan mal ihracatı teslimleri.' },
  { code: '302', name: '11/1-a Hizmet İhracatı', label: '302 - 11/1-a Hizmet İhracatı', description: 'Yurt dışındaki müşteriler için ifa edilen ve yurt dışında faydalanılan hizmetler.' },
  { code: '201', name: '17/1 Kültür ve Eğitim Amacı Taşıyan İşlemler', label: '201 - 17/1 Kültür ve Eğitim Amaçlı İşlemler', description: 'Kültür ve eğitim amacı taşıyan kısmi KDV istisnası.' },
  { code: '202', name: '17/2-a Sağlık, Çevre ve Sosyal Yardım Amaçlı İşlemler', label: '202 - 17/2-a Sağlık ve Sosyal Yardım İşlemleri', description: 'Sağlık, çevre ve sosyal yardım amaçlı işlemler.' },
  { code: '204', name: '17/2-c Yabancı Diplomatik Organlara Yapılan Teslimler', label: '204 - 17/2-c Diplomatik Organlara Teslimler', description: 'Yabancı diplomatik organ ve hayır kurumlarının bağışları.' },
  { code: '212', name: '17/4-ı Serbest Bölgelerde Verilen Hizmetler', label: '212 - 17/4-ı Serbest Bölgelerde Verilen Hizmetler', description: 'Serbest bölgelerde verilen hizmetler ile serbest bölgelere/bölgelerden yapılan ihraç amaçlı yük taşıma işleri.' },
  { code: '223', name: 'Geçici 20/1 Teknoloji Geliştirme Bölgeleri', label: '223 - Geçici 20/1 Teknoloji Geliştirme Bölgeleri', description: 'Teknokentlerde üretilen sistem yönetimi, veri yönetimi, iş uygulamaları, sektörel, internet, oyun, mobil ve askeri komuta kontrol yazılımları.' },
  { code: '304', name: '13/a Deniz, Hava ve Demiryolu Taşıma Araçlarının Teslimi ve Tadil-Bakımı', label: '304 - 13/a Deniz, Hava ve Demiryolu Araçları', description: 'Deniz, hava ve demiryolu taşıma araçlarının teslimi, imal/inşası ile tadil, bakım ve onarım hizmetleri.' },
  { code: '305', name: '13/b Deniz ve Hava Taşıma Araçları İçin Liman ve Hava Meydanlarında Yapılan Hizmetler', label: '305 - 13/b Liman ve Hava Meydanı Hizmetleri', description: 'Liman ve hava meydanlarında deniz ve hava taşıma araçlarına verilen hizmetler.' },
  { code: '306', name: '13/c Petrol Aramaları ve Petrol Boru Hatlarına İlişkin Teslimler', label: '306 - 13/c Petrol Arama ve Boru Hatları', description: 'Petrol arama faaliyetleri ve boru hattı taşımacılığı kapsamındaki teslimler.' },
  { code: '308', name: '13/d Teşvikli Yatırım Mallarının Teslimi', label: '308 - 13/d Teşvikli Yatırım Mallarının Teslimi', description: 'Yatırım Teşvik Belgesi sahibi mükelleflere belge kapsamındaki makine ve teçhizat teslimleri.' },
  { code: '311', name: '14/1 Uluslararası Taşımacılık', label: '311 - 14/1 Uluslararası Taşımacılık', description: 'Transit ve Türkiye ile yabancı ülkeler arasında yapılan taşımacılık işleri.' },
  { code: '312', name: '15/a Diplomatik Organ ve Misyonlara Yapılan Teslim ve Hizmetler', label: '312 - 15/a Diplomatik İstisna', description: 'Karşılıklı olmak kaydıyla yabancı devletlerin diplomatik temsilciliklerine yapılan teslimler.' },
  { code: '314', name: '11/1-b Türkiye’de İkamet Etmeyenlere Yapılan Teslimler (Tax-Free)', label: '314 - 11/1-b Yolcu Beraber Eşya', description: 'Türkiye’de ikamet etmeyen yolculara yapılan mal teslimleri.' },
  { code: '316', name: '11/1-a Serbest Bölgelerdeki Müşteriler İçin Yapılan Fason Hizmetler', label: '316 - 11/1-a Serbest Bölge Fason Hizmetler', description: 'Serbest bölgelerdeki müşteriler için yapılan fason hizmetler.' },
  { code: '317', name: '17/4-s Engellilerin Eğitim, Meslek ve Günlük Yaşam Araç-Gereçleri', label: '317 - 17/4-s Engellilere Özel Araç-Gereçler', description: 'Engellilerin eğitimleri, meslekleri ve günlük yaşamları için özel üretilmiş araç-gereç ve bilgisayar programları.' },
  { code: '323', name: '13/ğ Milli Güvenlik Amaçlı Teslim ve Hizmetler', label: '323 - 13/ğ Milli Güvenlik Amaçlı Teslimler', description: 'Milli Savunma Bakanlığı, Emniyet, Jandarma, MİT vb. kurumlara yapılan milli güvenlik teslimleri.' },
  { code: '330', name: '13/j Organize Sanayi Bölgeleri ve Küçük Sanayi Siteleri İnşası', label: '330 - 13/j OSB ve Sanayi Sitesi Altyapı/İnşa', description: 'OSB ve küçük sanayi sitelerinin su, kanalizasyon, arıtma, doğalgaz, elektrik, haberleşme tesisleri ile iş yeri inşası.' },
  { code: '339', name: 'Geçici 37 İmalat Sanayii ve Turizm Yatırım Teşvik İnşaat İşleri', label: '339 - Geçici 37 İmalat/Turizm Yatırım Teşvik', description: 'Yatırım teşvik belgesi kapsamında imalat sanayii ve turizme yönelik inşaat işlerine ilişkin teslimler.' },
  { code: '350', name: 'Diğer Tam İstisnalar', label: '350 - Diğer Tam İstisnalar', description: 'Diğer tam KDV istisnası kapsamındaki işlemler.' },
];

export const GIB_SPECIAL_BASE_CODES: GibCodeItem[] = [
  { code: '801', name: 'Milli Piyango, Spor Toto vb. Oyunlar', label: '801 - Milli Piyango, Spor Toto vb. Oyunlar', description: 'KDV Kanunu Md. 23/a kapsamındaki şans oyunları teslimleri.' },
  { code: '802', name: 'At Yarışları ve Diğer Müşterek Bahis ve Talih Oyunları', label: '802 - At Yarışları ve Müşterek Bahisler', description: 'KDV Kanunu Md. 23/b kapsamındaki bahis ve talih oyunları.' },
  { code: '803', name: 'Profesyonel Sanatçıların Yer Aldığı Gösteriler ve Konserler', label: '803 - Profesyonel Sanatçı Gösteri ve Konserler', description: 'KDV Kanunu Md. 23/c kapsamındaki gösteri ve sportif faaliyetler.' },
  { code: '804', name: 'Gümrük Depolarında ve Müzayede Mahallerinde Yapılan Satışlar', label: '804 - Gümrük Depoları ve Müzayede Satışları', description: 'KDV Kanunu Md. 23/d kapsamındaki müzayede ve gümrük deposu satışları.' },
  { code: '805', name: 'Altından Mamul veya Altın İhtiva Eden Ziynet Eşyaları ile Sikke Altınlar', label: '805 - Altın Ziynet Eşyası ve Sikke Altınlar', description: 'KDV Kanunu Md. 23/e kapsamında külçe altın bedeli düşüldükten sonra kalan işçilik tutarı üzerinden KDV hesaplanır.' },
  { code: '806', name: 'Tütün Mamulleri', label: '806 - Tütün Mamulleri', description: 'Perakendeci bayiler tarafından yapılan tütün mamulü satışları.' },
  { code: '807', name: 'Muzır Neşriyat Kapsamındaki Gazete, Dergi vb. Basılı Yayınlar', label: '807 - Basılı Yayın Özel Matrah', description: 'Özel matrah şekline tabi gazete, dergi ve benzeri basılı yayınlar.' },
  { code: '808', name: 'Gümüşten Mamul veya Gümüş İhtiva Eden Eşyalar', label: '808 - Gümüş Eşyalar', description: 'Külçe gümüş bedeli hariç işçilik tutarı üzerinden KDV hesaplanan teslimler.' },
  { code: '809', name: 'Belediyeler Tarafından Yapılan Şehir İçi Yolcu Taşımacılığında Kullanılan Bilet ve Kartlar', label: '809 - Şehir İçi Yolcu Taşıma Bilet/Kart', description: 'Belediyelerce şehir içi yolcu taşımacılığında kullanılan bilet ve kartların bayilerce satışı.' },
  { code: '810', name: 'Ön Ödemeli Elektronik Haberleşme Hizmetleri (Kontör/Paket)', label: '810 - Ön Ödemeli Haberleşme (Kontör/Paket)', description: 'GSM operatörleri tarafından bayilere satılan ön ödemeli kart ve paket teslimleri.' },
  { code: '811', name: 'TŞOF Tarafından Araç Plakaları ile Sürücü Kurslarında Kullanılan Basılı Kağıtlar', label: '811 - TŞOF Plaka ve Basılı Evrak', description: 'TŞOF tarafından sağlanan araç plakaları ve basılı evrak teslimleri.' },
  { code: '812', name: 'İkinci El Motorlu Kara Taşıtı veya Taşınmaz Ticareti', label: '812 - İkinci El Motorlu Kara Taşıtı / Taşınmaz', description: 'KDV Kanunu Md. 23/f gereği alış bedeli düşüldükten sonra kalan kâr marjı (özel matrah) üzerinden KDV hesaplanır.' },
];

export const GIB_EXPORT_REGISTERED_CODES: GibCodeItem[] = [
  {
    code: '701',
    name: '3065 s. KDV Kanununun 11/1-c Maddesi Kapsamındaki İhraç Kayıtlı Satışlar',
    label: '701 - KDV Md. 11/1-c İhraç Kayıtlı Satış',
    description: 'İmalatçılar tarafından ihracatçılara ihraç edilmek şartıyla yapılan teslimlerde KDV hesaplanır, alıcıdan tahsil edilmez (tecil-terkin).',
  },
  {
    code: '702',
    name: 'DİİB ve Geçici Kabul Rejimi Kapsamındaki Satışlar (Geçici 17. Md.)',
    label: '702 - DİİB / Geçici Kabul Rejimi Satışı',
    description: 'Dahilde İşleme İzin Belgesi (DİİB) ve geçici kabul rejimi kapsamında ihraç edilecek malların üretiminde kullanılacak maddelerin teslimi.',
  },
  {
    code: '703',
    name: '4760 s. ÖTV Kanununun 8/2 Maddesi Kapsamındaki İhraç Kayıtlı Satışlar',
    label: '703 - ÖTV Md. 8/2 İhraç Kayıtlı Satış',
    description: 'ÖTV Kanunu 8/2 maddesi kapsamında ihraç edilmek üzere yapılan teslimler.',
  },
];

export const GIB_SGK_TYPES: GibCodeItem[] = [
  { code: 'SAGLIK_ECZ', name: 'Eczane', label: 'SAGLIK_ECZ - Eczane Faturası', description: 'SGK Medula Eczane reçete faturaları.' },
  { code: 'SAGLIK_HAS', name: 'Hastane', label: 'SAGLIK_HAS - Hastane Faturası', description: 'SGK Medula Hastane sağlık hizmet faturaları.' },
  { code: 'SAGLIK_OPT', name: 'Optik', label: 'SAGLIK_OPT - Optik Faturası', description: 'SGK Medula Optik gözlük/lens faturaları.' },
  { code: 'SAGLIK_MED', name: 'Medikal', label: 'SAGLIK_MED - Medikal Malzeme Faturası', description: 'SGK Medikal tıbbi malzeme faturaları.' },
  { code: 'ABONELIK', name: 'Abonelik', label: 'ABONELIK - Abonelik Faturası', description: 'SGK abonelik hizmet faturaları.' },
  { code: 'MAL_HIZMET', name: 'Mal / Hizmet', label: 'MAL_HIZMET - Mal / Hizmet Faturası', description: 'SGK’ya yapılan standart mal ve hizmet teslimleri.' },
  { code: 'DIGER', name: 'Diğer', label: 'DIGER - Diğer SGK Faturaları', description: 'Diğer SGK fatura türleri.' },
];

export const GIB_PHARMA_TRACKING_TYPES: GibCodeItem[] = [
  { code: 'ILAC', name: 'İlaç (İTS)', label: 'ILAC - İlaç (İTS GTIN / Karekod)', description: 'İlaç Takip Sistemi kapsamındaki ürünler.' },
  { code: 'TIBBICIHAZ', name: 'Tıbbi Cihaz (ÜTS)', label: 'TIBBICIHAZ - Tıbbi Cihaz (ÜTS Barkod / Lot)', description: 'Ürün Takip Sistemi kapsamındaki tıbbi cihazlar.' },
  { code: 'DIGER', name: 'Diğer Ürün / Hizmet', label: 'DIGER - İTS/ÜTS Dışı Yan Ürün/Hizmet', description: 'İlaç/Tıbbi cihaz faturasındaki takip dışı diğer kalemler.' },
];

export const GIB_INVESTMENT_INCENTIVE_CODES: GibCodeItem[] = [
  { code: '308', name: '13/d Teşvikli Yatırım Mallarının Teslimi', label: '308 - 13/d Yatırım Teşvik Makine ve Teçhizat', description: 'Yatırım Teşvik Belgesi kapsamındaki makine ve teçhizat teslimleri (KDV %0).' },
  { code: '339', name: 'Geçici 37 İmalat Sanayii ve Turizm Yatırım Teşvik', label: '339 - Geçici 37 İmalat/Turizm İnşaat Teşviki', description: 'İmalat sanayii ve turizme yönelik yatırım teşvik belgesi kapsamındaki inşaat işleri (KDV %0).' },
];

export function isValidGibInvoiceType(code?: string | null): code is GibInvoiceTypeCode {
  if (!code) return false;
  const clean = String(code).trim().toUpperCase();
  return GIB_INVOICE_TYPES.some((t) => t.code === clean);
}

export function getInvoiceTypeDef(code?: string | null): GibInvoiceTypeDef {
  const clean = String(code || 'SATIS').trim().toUpperCase();
  return GIB_INVOICE_TYPES.find((t) => t.code === clean) || GIB_INVOICE_TYPES[0];
}

export function getInvoiceTypesForChannel(channel: 'E-Fatura' | 'E-Arşiv'): GibInvoiceTypeDef[] {
  return GIB_INVOICE_TYPES.filter((t) => t.channels.includes(channel));
}

export function getScenariosForChannel(channel: 'E-Fatura' | 'E-Arşiv'): GibScenarioDef[] {
  return GIB_SCENARIOS.filter((s) => s.channels.includes(channel));
}

export function normalizeGibScenario(scenario?: string | null, isEArchive = false): GibScenarioCode {
  if (isEArchive) return 'EARSIVFATURA';
  const clean = String(scenario || '').trim().toUpperCase();
  if (clean === 'TICARI FATURA' || clean === 'TİCARİ FATURA' || clean === 'TICARIFATURA') return 'TICARIFATURA';
  if (clean === 'TEMEL FATURA' || clean === 'TEMELFATURA') return 'TEMELFATURA';
  if (clean === 'KAMU') return 'KAMU';
  if (clean === 'IHRACAT' || clean === 'İHRACAT') return 'IHRACAT';
  if (clean === 'YOLCUBERABERFATURA') return 'YOLCUBERABERFATURA';
  if (clean === 'HKS') return 'HKS';
  if (clean === 'ENERJI' || clean === 'ENERJİ') return 'ENERJI';
  if (clean === 'ILAC_TIBBICIHAZ') return 'ILAC_TIBBICIHAZ';
  if (clean === 'YATIRIMTESVIK') return 'YATIRIMTESVIK';
  return 'TEMELFATURA';
}

export function getTevkifatByCode(code?: string | null): GibTevkifatCode | undefined {
  if (!code) return undefined;
  const clean = String(code).trim();
  return GIB_TEVKIFAT_CODES.find((item) => item.code === clean);
}

export function getExceptionByCode(code?: string | null): GibCodeItem | undefined {
  if (!code) return undefined;
  const clean = String(code).trim();
  return GIB_EXCEPTION_CODES.find((item) => item.code === clean);
}

export function getSpecialBaseByCode(code?: string | null): GibCodeItem | undefined {
  if (!code) return undefined;
  const clean = String(code).trim();
  return GIB_SPECIAL_BASE_CODES.find((item) => item.code === clean);
}

export function getExportRegisteredByCode(code?: string | null): GibCodeItem | undefined {
  if (!code) return undefined;
  const clean = String(code).trim();
  return GIB_EXPORT_REGISTERED_CODES.find((item) => item.code === clean);
}

export function calculateWithholdingFromTax(
  taxTotal: number,
  tevkifatCode?: string | null
): {
  code?: GibTevkifatCode;
  withholdingAmount: number;
  payableTaxAmount: number;
} {
  const safeTax = Math.max(0, Number(taxTotal) || 0);
  const found = getTevkifatByCode(tevkifatCode);
  if (!found || safeTax <= 0) {
    return {
      code: found,
      withholdingAmount: 0,
      payableTaxAmount: Math.round((safeTax + Number.EPSILON) * 100) / 100,
    };
  }
  const withholdingAmount =
    Math.round(((safeTax * found.numerator) / found.denominator + Number.EPSILON) * 100) / 100;
  const payableTaxAmount =
    Math.round((Math.max(0, safeTax - withholdingAmount) + Number.EPSILON) * 100) / 100;
  return {
    code: found,
    withholdingAmount,
    payableTaxAmount,
  };
}
