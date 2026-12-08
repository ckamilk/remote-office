# Security design

## In English (summary)

The full text below is in Turkish; this is what it says about the current version.

- **Runs only while the app runs.** It opens behind Touch ID or the Mac password, Windows Hello, or the Linux `sudo` password, and does not start by itself. Quit from the icon's menu.
- **Local network only, over HTTPS.** It listens on the computer's private address (on a Mac also on its `.local` name). Requests with a wrong `Host` or from another website are refused. Known VPN adapters are skipped; an unknown VPN adapter may not be.
- **Certificate.** The phone installs a root whose private key is deleted at once. The signing key left on the computer can only certify private IPv4 addresses and, on a Mac, the computer's own `.local` name, and only for servers (checked with `openssl`, not tested on a phone). First-time setup goes over plain HTTP: compare the SHA-256 fingerprint on the phone with the one on the computer, and type the 8-digit code only on the `https://` page. If the phone ever shows a certificate warning for this page, do not continue.
- **Pairing.** 8-digit code, 10 minutes, single use, 5 tries per address (40 in all). A paired phone is remembered for 90 days (only a hash is stored) until you choose "Forget phones".
- **What the phone sees:** session names, folder names, state, and the last 40 messages of open sessions. Tool commands and their output are not sent separately; anything written inside a message is visible.
- **Sending** is off until switched on, then stays on until switched off. Each message is passed on by a small `claude -p` run that has only `SendMessage` and `ListAgents`, in `default` permission mode, with a hook that blocks any send other than the exact text to the exact session (and blocks if the hook cannot run). Sending stays off if Claude Code is older than 2.1.295, its version cannot be read, or `disableAllHooks` is on. Managed (organization) Claude Code settings are not checked.
- **No approvals.** The session receives the message as coming from *another session*, so it cannot answer a permission prompt. Approving from the phone was not built.
- **Main risk:** while the app runs and sending is on, someone holding your paired, unlocked phone on the same network can give work to sessions running in auto mode. A lost phone: "Forget phones", switch sending off, and `node server.js reset` for a new certificate.
- **Linux:** if `sudo` asks no password there is no lock: watching only, sending stays off.
- **Out of scope:** a program already running as you on the computer can start the server without the lock or change its files; this tool does not protect a compromised computer.

Windows, Linux and iPhone have not been tried on a real device.

---

# Güvenlik tasarımı

## Bugünkü sürüm (yerel ağ; izleme, isteğe bağlı mesaj)

**Yalnız uygulama çalışırken.** Açılış kilidi: Mac'te Touch ID ya da parola, Windows'ta Windows Hello, Linux'ta `sudo` parolası. Telefon bağlanınca pencere gizlenir; uygulama menü çubuğunda (Windows'ta saatin yanında) kalır. **Kapatma anahtarı o simgedeki "Çık"** (Linux'ta `q`); pencereyi kapatmak durdurmaz. Açılışta kendiliğinden başlama yoktur. Eşleşen telefon **90 gün hatırlanır** (`~/.remote-office/devices.json` içinde yalnız anahtarın özeti durur): telefon aynı adresi açtığı sürece (Mac'te `.local` adı) uygulama yeniden açılınca karekodsuz bağlanır. Adres değişirse (Windows/Linux'ta yeni IP, internet paylaşımı) karekod yeniden okutulur.

**Telefona giden:** oturum adı, klasör adı, durum ve açık oturumların son 40 mesajı (mesaj başına en çok 4000 karakter). Araç komutları ve çıktıları ayrıca gönderilmez; mesajların içine yazılmış her şey görünür.

**Mesaj gönderme** (ilk kurulumda kapalıdır; **bir kez açılınca sen kapatana kadar açık kalır**, yeniden açılışta da)
- Metin, yalnız mesajlaşma araçları (`SendMessage`, `ListAgents`) olan küçük bir `claude -p` oturumuyla iletilir; her oturum tek mesaj için kullanılır. Bu iki araç ona önceden izinlidir: her mesajda ayrıca onay sorulmaz.
- Alıcı bunu **başka oturumdan gelen mesaj** olarak görür: izin penceresini cevaplayamaz, izin sayılmaz. Metne "kullanıcıdan" gibi bir ek konmaz.
- Mesaj izni açıkken bir sonraki aktarıcı hazır bekler (hız için). Ona eklediğimiz bir hook, o anda telefondan yazılan metin ve alıcı dışındaki her gönderimi engeller. Hook çalışamazsa gönderim yine engellenir (`onFailure: block`). Claude Code 2.1.295'ten eskiyse, sürümü okunamıyorsa ya da ayarlarında `disableAllHooks` açıksa mesaj gönderme **açılmaz**. Kurum yönetimli ayarlar kontrol edilmez.
- Karşılaştırma için metin, gönderim süresince `~/.remote-office/message-*.json` dosyasında durur, sonra silinir (çökme olursa bir sonraki açılışta).
- Senin Claude Code ayarların (yasak kuralları, hook'lar) bu aktarıcıya da uygulanır; atlanmaz. İzin modu her zaman `default`'tur, kendi varsayılanın bypass olsa bile.
- **Asıl risk:** uygulama çalışırken ve mesaj izni açıkken, eşleşmiş ve kilidi açık telefonu ele geçiren (haftalar önce eşleşmiş olsa da) aynı ağdan auto modda çalışan oturumlara iş yaptırabilir.
- Bilgisayarda senin adına çalışan bir süreç (bir Claude oturumu da) bu araçla yeni yetki kazanmaz; `claude` zaten elindedir.
- Telefondan **onay verme yoktur**: bunun güvenli yolu sabit bir ad ister.

**Bağlantı**
- Yalnız bilgisayarın özel ağ adresinde dinler (Mac'te `.local` adıyla da çağrılır; adresle açılan sayfa, ada TLS ile ulaşabiliyorsa oraya geçer); HTTPS; yanlış `Host` ve başka siteden gelen istek reddedilir. Bilinen VPN bağdaştırıcıları atlanır; tanınmayan bir VPN adı elenmeyebilir.
- **Bu sayfada sertifika uyarısı çıkarsa devam etme:** aynı ağdaki biri `.local` adını taklit edebilir; uyarıyı geçersen telefonun anahtarı ona gidebilir.
- Eşleştirme kodu: 8 haneli, 10 dakika, tek kullanım, adres başına 5 (toplam 40) deneme; yalnız ekranda, diske yazılmaz.
- Sertifika: telefona bir kök kurulur, kökün anahtarı hemen silinir. Hem kök hem bilgisayarda kalan imza anahtarı yalnız özel ağ (IPv4) adresleri ve Mac'te bilgisayarın kendi `.local` adıyla (ve alt adlarıyla) sınırlıdır; imza anahtarı yalnız sunucu sertifikası verebilir, başka web adı veremez (`openssl` doğrulamasıyla sınandı, telefonda sınanmadı). Bilgisayardaki herhangi bir süreç imza anahtarını okuyup yerel adresleri taklit edebilir.
- **İlk kurulum düz HTTP ile olur:** ağa müdahale edebilen biri sayfayı ve sertifikayı değiştirebilir. Bizim sayfamız eşleştirme kodu istemez; **kodu yalnız adresi `https://` ile başlayan sayfaya yaz** (değiştirilmiş bir sayfa isteyebilir). Bilgisayar ekranı sertifikanın parmak izini gösterir: **karşılaştır**, farklıysa sertifikayı sil. İlk kurulumu güvendiğin ağda yap.
- Açılış kilidi bir "başında mısın" kontrolüdür; bilgisayarda senin adına çalışan bir süreç sunucuyu kilitsiz de başlatabilir, sertifikaları ya da kodu değiştirebilir. Bilgisayarın zaten ele geçirilmişse bu araç seni korumaz.
- Linux'ta `sudo` parola sormuyorsa kilit yoktur: yalnız izlenir, mesaj gönderme açılmaz.
- **Çalınan telefon:** simgeden **"Telefonları unut"** (Linux'ta `u`), mesaj iznini kapat; sertifikayı da yenilemek için `node server.js reset`.

Windows ve Linux tarafı gerçek bir bilgisayarda henüz denenmedi.

Aşağıdaki kurallar yalnız **onay** özelliği içindir; yazılmadı.

## Tehdit
1. Aynı ağdaki yabancı.
2. Çalınan telefon.
3. **Mac'teki Claude oturumu ya da ajanı.** Servisle aynı kullanıcıyla çalışır: dosyalarını okur, değiştirir, yerel adrese istek atar.

## Kesin kural: Claude kendini onaylayamaz
Komut ve onay ancak üç şart birlikte sağlanırsa yapılır:

1. **İmza anahtarı yalnız telefonda, iki imza birlikte.** (a) Tarayıcıda dışarı alınamayan, eşitlenmeyen cihaz anahtarı; parmak izi sormaz. (b) Parmak izi ya da yüz isteyen passkey; iPhone'da iCloud ile eşitlenir, o yüzden tek başına yetmez. Mac'te yalnız açık anahtarlar durur. İmza; istek kimliği, komutun tamamının özeti ve son kullanma anını kapsar; bir kez geçer.
2. **Doğrulayan Claude'un dokunamayacağı yerde.** Doğrulayıcı, açık anahtar ve hook kaydı root'a ait (managed settings, senin `sudo` parolanla bir kez kurulur). Hook yine senin kullanıcınla çalışır, ama dosyalarını o kullanıcı değiştiremez: kabuk açılmaz, tam yollar, temiz ortam (`env -i`), çalıştırıcı ve tüm üst klasörler root'a ait.
3. **Telefondaki ekranı yalnız root servisi sunabilir.** HTTPS özel anahtarını Claude'un kullanıcısı okuyamaz. Yoksa ajan sahte sayfa sunup "ls" gösterirken başka komutu imzalatabilir. Araya kullanıcının değiştirebileceği bir vekil (proxy) konmaz.

Biri sağlanamazsa **komut ve onay özelliği yapılmaz**, araç salt izleme kalır. `sudo` parolasız çalışıyorsa da yapılmaz.

**Sınır:** izin sormadan çalışan (bypass) ya da root yetkisi olan bir oturumu hiçbir şey durduramaz; onun zaten onaya ihtiyacı yok. Verdiğimiz söz: bu araç ona yeni bir yol açmaz.

## Önlemler
| Konu | Önlem |
|---|---|
| Eşleştirme | Mac'te senin çalıştırdığın `sudo` komutu; 10 dakikalık tek kullanımlık kod; iki ekranda aynı parmak izi. |
| Şifreleme | Yalnız HTTPS, izleme dahil. Eşleşmemiş cihaz hiçbir veri alamaz. |
| İnternet | Varsayılan kapalı: yalnız yerel ağ; yönlendirme ve tünel yok. |
| İkinci doğrulama | Her komut ve onayda parmak izi ya da yüz. |
| Onay ekranı | Komutun tamamı görünür; sığmıyorsa telefondan onaylanamaz. "Hep izin ver" yok. |
| Cevap yoksa | Karar verilmez; Mac'teki normal pencere kalır. Hata, asla "izin" sayılmaz. Terminalde hook pencereyi bekletiyorsa süre sınırı kısa tutulur. |
| Kayıt | Kim, ne zaman, hangi komut, ne karar. Root'a ait, yalnız eklenir. |
| Kapatma anahtarı | Telefonda "hepsini kapat"; Mac'te tek komut. Geri açmak `sudo` ister. |
| Çalınan telefon | Mac'te tek komutla cihaz silinir; ekran kilidi ve parmak izi ayrıca korur. |
| Yabancı | Anahtarsız istek reddedilir, deneme sayısı sınırlanır. |
| Bildirim | Komut, dosya adı, konuşma içeriği taşımaz. |
