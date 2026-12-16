export interface ContractPdfAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

type PdfBlock = { type: "h1" | "h2" | "p" | "li"; text: string };

const GIZLILIK_BLOCKS: PdfBlock[] = [
  { type: "h2", text: "Esila Ticari ERP Platformu – Veri Gizliliği Taahhütlerimiz" },
  { type: "p", text: "Son Güncelleme: 14 Haziran 2026" },
  { type: "h1", text: "1. GİRİŞ" },
  {
    type: "p",
    text: "Esila Yazılım olarak, kullanıcılarımızın gizliliğine saygı duymakta ve kişisel verilerinin korunmasını öncelikli bir görev olarak kabul etmekteyiz. Bu Gizlilik Politikası, www.esilaticari.com adresi ve Esila Ticari platformu üzerinden toplanan verilerin nasıl işlendiğini açıklamaktadır.",
  },
  { type: "h1", text: "2. TOPLANAN VERİLER" },
  { type: "h2", text: "2.1 Doğrudan Sağlanan Veriler" },
  { type: "li", text: "Kayıt sırasında girilen ad, soyad, e-posta, telefon ve şirket bilgileri" },
  { type: "li", text: "Abonelik ve fatura bilgileri" },
  { type: "li", text: "Platformdaki işlem ve içerik verileri" },
  { type: "li", text: "Destek talepleri ve iletişim içerikleri" },
  { type: "h2", text: "2.2 Otomatik Toplanan Veriler" },
  { type: "li", text: "IP adresi ve konum bilgisi (şehir düzeyinde)" },
  { type: "li", text: "Tarayıcı türü, işletim sistemi, cihaz bilgisi" },
  { type: "li", text: "Kullanılan özellikler, sayfa görüntüleme geçmişi, oturum süresi" },
  { type: "li", text: "Çerezler ve benzeri izleme teknolojileri aracılığıyla elde edilen veriler" },
  { type: "h2", text: "2.3 Üçüncü Taraf Kaynaklardan Alınan Veriler" },
  { type: "li", text: "Entegrasyon sağlanan bankalar veya ödeme sistemlerinden alınan veriler" },
  { type: "li", text: "GİB (Gelir İdaresi Başkanlığı) entegrasyonu kapsamındaki veriler" },
  { type: "h1", text: "3. VERİLERİN KULLANIM AMACI" },
  { type: "li", text: "Yazılım hizmetinin sağlanması, bakımı ve iyileştirilmesi" },
  { type: "li", text: "Kullanıcı kimlik doğrulaması ve hesap güvenliği" },
  { type: "li", text: "Müşteri hizmetleri ve teknik destek" },
  { type: "li", text: "Ödeme ve abonelik yönetimi" },
  { type: "li", text: "Yasal yükümlülüklerin yerine getirilmesi" },
  { type: "li", text: "Hizmet bildirimleri ve sistem güncellemeleri" },
  { type: "li", text: "Kullanıcı deneyiminin kişiselleştirilmesi (rıza alındığı hallerde)" },
  { type: "li", text: "Güvenlik izleme ve dolandırıcılık tespiti" },
  { type: "h1", text: "4. ÇEREZLER VE İZLEME TEKNOLOJİLERİ" },
  { type: "h2", text: "4.1 Zorunlu Çerezler" },
  { type: "p", text: "Platformun çalışması için gerekli olan çerezlerdir. Bu çerezler devre dışı bırakılamaz." },
  { type: "h2", text: "4.2 Analitik Çerezler" },
  {
    type: "p",
    text: "Platformun nasıl kullanıldığını anlamamıza yardımcı olan anonim istatistik toplayan çerezlerdir. Kullanıcı tercihine göre devre dışı bırakılabilir.",
  },
  { type: "h2", text: "4.3 Fonksiyonel Çerezler" },
  {
    type: "p",
    text: "Dil tercihi, oturum bilgileri gibi kullanıcı tercihlerini hatırlayan çerezlerdir. Çerez tercihlerinizi tarayıcı ayarlarınızdan veya platform ayarlar menüsünden yönetebilirsiniz.",
  },
  { type: "h1", text: "5. VERİ GÜVENLİĞİ" },
  { type: "p", text: "Kişisel verilerinizi korumak için aşağıdaki teknik ve idari önlemleri uyguluyoruz:" },
  { type: "li", text: "256-bit SSL/TLS şifreleme ile veri iletimi" },
  { type: "li", text: "Veritabanı şifreleme ve erişim kontrolleri" },
  { type: "li", text: "Düzenli güvenlik testleri ve zafiyet taramaları" },
  { type: "li", text: "Çalışanlar için gizlilik eğitimi ve erişim sınırlandırması" },
  { type: "li", text: "Güvenlik ihlali müdahale planı" },
  { type: "li", text: "Düzenli yedekleme ve felaket kurtarma prosedürleri" },
  { type: "h1", text: "6. ÜÇÜNCÜ TARAF HİZMETLER VE BAĞLANTILAR" },
  {
    type: "p",
    text: "Platformumuz bazı üçüncü taraf hizmetlerle entegre çalışabilir. Bu hizmetlerin kendi gizlilik politikaları mevcuttur:",
  },
  { type: "li", text: "Bulut altyapı sağlayıcıları (sunucu ve depolama hizmetleri)" },
  { type: "li", text: "Ödeme altyapısı (güvenli ödeme işleme)" },
  { type: "li", text: "E-fatura entegrasyon sağlayıcıları" },
  { type: "li", text: "Analitik araçlar" },
  {
    type: "p",
    text: "Bu üçüncü taraflara yalnızca hizmetin sağlanması için gerekli minimum düzeyde veri aktarılmaktadır.",
  },
  { type: "h1", text: "7. VERİ SAKLAMA VE SİLME" },
  {
    type: "p",
    text: "Kişisel verileriniz, hizmet ilişkisinin sona ermesinin ardından yasal zorunluluklar çerçevesinde belirli süreler saklanır. Hesabınızı silmeniz durumunda:",
  },
  { type: "li", text: "Aktif hizmet verileri 30 gün içinde silinir" },
  { type: "li", text: "Yedek sistemlerden tam silme 90 güne kadar sürebilir" },
  { type: "li", text: "Yasal zorunluluk gerektiren veriler ilgili mevzuat süreleri boyunca tutulur" },
  { type: "h1", text: "8. ÇOCUKLARIN GİZLİLİĞİ" },
  {
    type: "p",
    text: "Esila Ticari platformu yalnızca ticari kullanıcılara yöneliktir. 18 yaşın altındaki kişilere hizmet sunulmamaktadır. 18 yaşın altındaki bir kişiye ait veri işlediğimizi fark ettiğimizde ilgili veriler derhal silinir.",
  },
  { type: "h1", text: "9. POLİTİKA DEĞİŞİKLİKLERİ" },
  {
    type: "p",
    text: "Bu Gizlilik Politikası zaman zaman güncellenebilir. Önemli değişiklikler e-posta veya platform bildirimi aracılığıyla kullanıcılara duyurulur. Güncel politikaya her zaman web sitemizden ulaşabilirsiniz.",
  },
  { type: "h1", text: "10. İLETİŞİM" },
  { type: "p", text: "Gizlilik konusundaki soru ve talepleriniz için:" },
  { type: "li", text: "E-posta: bilgi@esilaticari.com" },
  { type: "li", text: "Adres: Yenişehir Mh. Kardeşler Cd. Cumhuriyet Teknokent No:7/2 Ofis 201 Sivas, Türkiye" },
  { type: "p", text: "Esila Yazılım | 14 Haziran 2026" },
];

const KOSULLAR_BLOCKS: PdfBlock[] = [
  { type: "h2", text: "Esila Ticari ERP Platformu" },
  { type: "p", text: "Son Güncelleme: 14 Haziran 2026" },
  { type: "h1", text: "1. TARAFLAR VE KAPSAM" },
  {
    type: "p",
    text: 'Bu Kullanım Koşulları ve Hizmet Sözleşmesi ("Sözleşme"), Esila Yazılım ("Esila") ile platforma kaydolan veya hizmetleri kullanan bireysel ya da kurumsal kullanıcı ("Kullanıcı") arasında akdedilmektedir.',
  },
  {
    type: "p",
    text: "Platformu kullanmaya başlamakla bu Sözleşme'nin tüm hükümlerini okuduğunuzu, anladığınızı ve kabul ettiğinizi beyan edersiniz.",
  },
  { type: "h1", text: "2. HİZMETLERİN TANIMI" },
  { type: "p", text: "Esila Ticari, aşağıdaki hizmetleri içeren bulut tabanlı bir ERP platformudur:" },
  { type: "li", text: "E-Fatura, E-Arşiv, E-İrsaliye düzenleme ve yönetimi" },
  { type: "li", text: "Hızlı satış / POS işlemleri" },
  { type: "li", text: "Cari hesap ve stok yönetimi" },
  { type: "li", text: "Depo ve kasa takibi" },
  { type: "li", text: "Personel yönetimi" },
  { type: "li", text: "Sipariş ve teklif yönetimi" },
  { type: "li", text: "Mutabakat ve arıza formu takibi" },
  { type: "li", text: "Raporlama ve analiz araçları" },
  { type: "h1", text: "3. HESAP OLUŞTURMA VE GÜVENLİK" },
  { type: "p", text: "3.1 Platforma erişim için gerçek ve doğru bilgilerle kayıt yaptırmanız zorunludur." },
  {
    type: "p",
    text: "3.2 Hesap güvenliğinden kullanıcı sorumludur. Şifrenizin gizliliğini korumak ve yetkisiz kullanımı derhal bildirmek sizin yükümlülüğünüzdür.",
  },
  { type: "p", text: "3.3 Hesabınızın yetkisiz kullanımından doğabilecek zararlardan Esila sorumlu tutulamaz." },
  {
    type: "p",
    text: "3.4 Bir kurumsal hesap altında birden fazla kullanıcı tanımlanabilir; yönetici kullanıcı tüm alt kullanıcıların eylemlerinden sorumludur.",
  },
  { type: "h1", text: "4. KULLANIM KURALLARI" },
  { type: "p", text: "Aşağıdaki eylemler kesinlikle yasaktır:" },
  { type: "li", text: "Platformu yasa dışı amaçlarla kullanmak" },
  { type: "li", text: "Üçüncü şahısların verilerine yetkisiz erişim sağlamaya çalışmak" },
  { type: "li", text: "Platformun altyapısına zarar verebilecek kötü amaçlı yazılım yüklemek veya yaymak" },
  { type: "li", text: "Platformu tersine mühendislik, kaynak kodu çıkarma veya izinsiz kopyalama amacıyla kullanmak" },
  { type: "li", text: "Başka kullanıcıların hesaplarına erişmeye çalışmak" },
  { type: "li", text: "Platformu spam, dolandırıcılık veya yanıltıcı içerik için kullanmak" },
  { type: "li", text: "Esila'nın önceden yazılı onayı olmaksızın API'ye otomatik erişim sağlamak" },
  { type: "h1", text: "5. FİKRİ MÜLKİYET" },
  {
    type: "p",
    text: "Platform, yazılım, logo, tasarım, içerik ve belgeler dahil tüm materyaller Esila'ya aittir ve Türk Fikir ve Sanat Eserleri Kanunu ile uluslararası telif hukuku kapsamında korunmaktadır.",
  },
  {
    type: "p",
    text: "Kullanıcıya tanınan lisans; kişisel ve ticari kullanım için, münhasır olmayan, devredilemez ve sınırlı bir kullanım hakkıdır.",
  },
  { type: "h1", text: "6. KULLANICININ VERİ SAHİPLİĞİ" },
  {
    type: "p",
    text: "Kullanıcı, platforma yüklediği tüm verilerin münhasır sahibidir. Esila, bu verileri yalnızca hizmetin sağlanması amacıyla kullanır; üçüncü taraflarla paylaşmaz.",
  },
  {
    type: "p",
    text: "Abonelik sona erdiğinde, kullanıcı verilerini dışa aktarma hakkına sahiptir. Veriler, hesap kapandıktan 30 gün sonra sistemden silinir.",
  },
  { type: "h1", text: "7. ÖDEME VE ABONELİK" },
  { type: "p", text: "7.1 Ücretlendirme modelleri: Aylık veya yıllık abonelik planları mevcuttur." },
  { type: "p", text: "7.2 Ödeme zamanında yapılmadığı takdirde hizmet askıya alınabilir." },
  {
    type: "p",
    text: "7.3 Yıllık planlarda, iptaller bir sonraki yenileme tarihinden önce yapılmalıdır; kalan süre için iade yapılmaz.",
  },
  { type: "p", text: "7.4 Esila, fiyatları önceden 30 gün bildirimde bulunarak değiştirme hakkını saklı tutar." },
  { type: "h1", text: "8. HİZMET KESİNTİLERİ VE SORUMLULUK SINIRI" },
  {
    type: "p",
    text: "8.1 Esila, %99,5 hizmet erişilebilirliğini hedeflemekle birlikte planlı bakımlar ve teknik nedenlerle hizmet kesintileri yaşanabilir.",
  },
  {
    type: "p",
    text: "8.2 Esila'nın sorumluluğu, herhangi bir takvim yılı içinde kullanıcının ödediği abonelik bedeliyle sınırlıdır.",
  },
  { type: "p", text: "8.3 Esila; dolaylı, özel, arızi, cezai veya sonuçsal zararlardan sorumlu tutulamaz." },
  { type: "h1", text: "9. SÖZLEŞMENİN FESHİ" },
  {
    type: "p",
    text: "Her iki taraf da Sözleşme'yi 30 günlük yazılı bildirimle feshedebilir. Kullanım Koşulları'na aykırı davranış hâlinde Esila, hesabı derhal askıya alma veya kapatma hakkına sahiptir.",
  },
  { type: "h1", text: "10. GİZLİLİK" },
  {
    type: "p",
    text: 'Kişisel verilerin işlenmesi, ayrı bir "Gizlilik Politikası" ve "KVKK Aydınlatma Metni" ile düzenlenmiştir. Bu belgeler Sözleşme\'nin ayrılmaz bir parçasını oluşturur.',
  },
  { type: "h1", text: "11. UYGULANACAK HUKUK VE YETKİLİ MAHKEME" },
  {
    type: "p",
    text: "Bu Sözleşme, Türkiye Cumhuriyeti hukukuna tabi olup Türk hukukunun emredici hükümleri saklıdır.",
  },
  { type: "p", text: "Uyuşmazlıkların çözümünde Sivas Mahkemeleri ve İcra Daireleri yetkilidir." },
  { type: "h1", text: "12. DEĞİŞİKLİKLER" },
  {
    type: "p",
    text: "Esila, bu Sözleşme'yi dilediği zaman güncelleme hakkını saklı tutar. Önemli değişiklikler, e-posta veya platform bildirimi ile en az 15 gün önceden duyurulur. Değişiklik sonrası platformu kullanmaya devam etmeniz kabul anlamına gelir.",
  },
  { type: "h1", text: "13. İLETİŞİM" },
  { type: "p", text: "Sözleşme veya hizmetlerimize ilişkin sorularınız için:" },
  { type: "li", text: "E-posta: bilgi@esilaticari.com" },
  { type: "li", text: "Adres: Yenişehir Mh. Kardeşler Cd. Cumhuriyet Teknokent No:7/2 Ofis 201 Sivas" },
  { type: "li", text: "Web: www.esilaticari.com" },
  { type: "p", text: "Esila Yazılım | 14 Haziran 2026" },
];

const replaceTR = (t: string) =>
  t
    .replace(/ğ/g, "g")
    .replace(/Ğ/g, "G")
    .replace(/ş/g, "s")
    .replace(/Ş/g, "S")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/ö/g, "o")
    .replace(/Ö/g, "O")
    .replace(/ç/g, "c")
    .replace(/Ç/g, "C")
    .replace(/ü/g, "u")
    .replace(/Ü/g, "U");

async function generateCustomPdfBuffer(
  title: string,
  contentArray: PdfBlock[],
  customerMeta?: { companyName?: string; vkn?: string; email?: string }
): Promise<Buffer> {
  const PDFDocument = (await import("pdfkit")).default;

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50 });
      const chunks: Buffer[] = [];

      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", (err: Error) => reject(err));

      const regularFont = "Helvetica";
      const boldFont = "Helvetica-Bold";

      doc
        .font(boldFont)
        .fontSize(14)
        .text(replaceTR("Esila Yazılım Teknolojileri Limited Şirketi"), { align: "center" });
      doc.font(regularFont).fontSize(10).text("www.esilaticari.com", { align: "center" });
      doc.moveDown(1.5);

      doc.font(boldFont).fontSize(17).text(replaceTR(title), { align: "center" });
      doc.moveDown(1);

      if (customerMeta?.companyName || customerMeta?.vkn) {
        const metaLine = [
          customerMeta.companyName ? `Firma: ${customerMeta.companyName}` : "",
          customerMeta.vkn ? `VKN/TCKN: ${customerMeta.vkn}` : "",
          `Tarih: ${new Date().toLocaleDateString("tr-TR")}`,
        ]
          .filter(Boolean)
          .join("  |  ");
        doc
          .font(regularFont)
          .fontSize(9)
          .fillColor("#475569")
          .text(replaceTR(metaLine), { align: "center" });
        doc.fillColor("#000000");
        doc.moveDown(1.5);
      } else {
        doc.moveDown(1);
      }

      contentArray.forEach((item) => {
        if (item.type === "h1") {
          doc.font(boldFont).fontSize(13).text(replaceTR(item.text));
          doc.moveDown(0.4);
        } else if (item.type === "h2") {
          doc.font(boldFont).fontSize(11).text(replaceTR(item.text), { align: "left" });
          doc.moveDown(0.35);
        } else if (item.type === "p") {
          doc.font(regularFont).fontSize(10.5).text(replaceTR(item.text), {
            align:
              item.text.startsWith("Son Günce") || item.text.startsWith("Esila Yazılım |")
                ? "right"
                : "left",
          });
          doc.moveDown(0.45);
        } else if (item.type === "li") {
          doc.font(regularFont).fontSize(10.5).text(replaceTR(`- ${item.text}`), { indent: 18 });
          doc.moveDown(0.2);
        }
      });

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

export async function generateRegistrationContractAttachments(customerMeta?: {
  companyName?: string;
  vkn?: string;
  email?: string;
}): Promise<ContractPdfAttachment[]> {
  const [termsPdf, privacyPdf] = await Promise.all([
    generateCustomPdfBuffer(
      "KULLANIM KOŞULLARI VE HİZMET SÖZLEŞMESİ",
      KOSULLAR_BLOCKS,
      customerMeta
    ),
    generateCustomPdfBuffer("GİZLİLİK POLİTİKASI", GIZLILIK_BLOCKS, customerMeta),
  ]);

  return [
    {
      filename: "Esila_Ticari_Kullanim_Kosullari.pdf",
      content: termsPdf,
      contentType: "application/pdf",
    },
    {
      filename: "Esila_Ticari_Gizlilik_Politikasi.pdf",
      content: privacyPdf,
      contentType: "application/pdf",
    },
  ];
}
