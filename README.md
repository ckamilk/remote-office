# Remote Office

Read your Claude Code sessions on your phone and send them messages, over your local network. No account, no server of ours, no app store. When it is not running, nothing runs. [Türkçe aşağıda.](#türkçe)

*An independent project. It is not made or endorsed by Anthropic. "Claude" and "Claude Code" are Anthropic's names, used here only to say which tool this works with.*

## What it does
- Lists your open Claude Code sessions (terminal and desktop) with their state (working, waiting for you, idle) and latest messages.
- Sends a message to a session. This is off until you switch it on, and then stays on until you switch it off.
- Mac: a menu bar icon. Windows: an icon by the clock. Linux: a terminal panel.

## What it does not do
- It does not give approvals. A message from the phone reaches the session as coming from *another session*, so it cannot answer a permission prompt or a question dialog.
- Reading stays on your network. Sending needs the internet: each message is passed on by a small `claude -p` run, which counts against your Claude Code usage.

## Requirements
Node 18+ (CI runs Node 22), Claude Code 2.1.295 or later, and a phone on the same network (the phone's own hotspot works). The phone needs no app. It opens a web page.

The interface is available in English, Chinese, Hindi, Spanish, Arabic, French and Turkish. It follows the language of the phone and the computer, and uses English otherwise. Translations other than English and Turkish have not been checked by a native speaker.

## How far it is tested
Daily use only on one Mac (macOS 27) with an Android phone. The code that Windows and Linux share with it has automated tests. The Windows tray and the Linux panel have not been tried on a real computer. iPhone has not been tried. The fingerprint comparison step on the phone has not been walked through yet.

## Install
```bash
git clone https://github.com/ckamilk/remote-office.git
cd remote-office
```

| | Start | Unlock | Also needed |
|---|---|---|---|
| macOS | `sh build-app.sh`, then open `build/Remote Office.app` | Touch ID or password | Xcode command line tools |
| Windows | double-click `start-windows.cmd` | Windows Hello | [Git for Windows](https://git-scm.com/download/win) (for `openssl`); allow Node.js through the firewall on your network |
| Linux | `node server.js` | your `sudo` password | `openssl`; open ports 8443 and 8080 if you run a firewall |

On Windows use `git clone`. If you download a ZIP instead, unblock the two `.ps1` files (Properties > Unblock), or nothing will start.

## Connect the phone
Scan the QR code with the phone. The first time, the phone installs a certificate (once). Compare its SHA-256 fingerprint with the one on the computer's screen, then type the 8-digit code. Type it only on the page whose address starts with `https://`.

A paired phone is remembered for 90 days. "Forget phones" in the menu (`u` on Linux) forgets all of them.

On a Mac, the QR code opens the IP address, and the page then moves to the computer's `.local` name. That name stays the same when the network changes, so a home-screen icon keeps working. The name was found on one home Wi-Fi. It was not found on an Android phone's own hotspot. There, scan the QR code again, because the saved icon will not open. Windows and Linux use the IP address, which changes with the network.

To stop, choose "Quit Remote Office" in the icon's menu (Linux: press `q`).

## Read before using
The phone installs a root certificate whose private key is deleted right away. The key that stays on the computer can only certify private network addresses and, on a Mac, the computer's own `.local` name (and names under it).

If the phone ever shows a certificate warning for this page, do not continue past it. If you installed an earlier version's certificate, delete it from the phone.

Anyone holding your unlocked phone while messaging is on can give work to your sessions. The tool relies on `claude agents --json` and on undocumented transcript files, so a Claude Code update can break it. Details: [SECURITY.md](SECURITY.md) (English summary, full text in Turkish).

Tests: `node --test test.js` · License: [MIT](LICENSE) · QR code library: [vendor/qrcode](vendor/qrcode/NOTICE.md)

## Türkçe

Telefondan Claude Code oturumlarını (terminal ve masaüstü) izle ve onlara mesaj yaz. Bağlantı yalnız yerel ağda kurulur. Uygulama çalışmıyorken hiçbir şey çalışmaz.

*Bağımsız bir projedir. Anthropic tarafından yapılmamıştır ve onaylanmamıştır. "Claude" ve "Claude Code" Anthropic'in adlarıdır; burada yalnız hangi araçla çalıştığını söylemek için geçer.*

**Onay verme yok.** Telefondan yazılan mesaj oturuma "başka oturumdan" diye ulaşır. İzin ya da soru penceresini cevaplamaz.

Arayüz 7 dilde (Türkçe, İngilizce, Çince, Hintçe, İspanyolca, Arapça, Fransızca). Telefonun ve bilgisayarın diline göre seçilir. Türkçe ve İngilizce dışındaki çeviriler anadili olan biri tarafından denetlenmedi.

### Gerekenler
Node 18+ (CI'da Node 22), Claude Code 2.1.295 ya da yenisi, aynı ağda bir telefon (telefonun internet paylaşımı da olur). Telefona uygulama kurulmaz, web sayfası açılır (istersen "Ana ekrana ekle").

Günlük kullanım yalnız bir Mac ve Android telefonda denendi. Windows ve Linux gerçek bir bilgisayarda henüz denenmedi. iPhone da denenmedi. Telefonda parmak izini karşılaştırma adımı henüz baştan sona denenmedi.

### Başlat
- **Mac:** `sh build-app.sh`, sonra `build/Remote Office.app` (istersen Uygulamalar'a sürükle).
- **Windows:** `start-windows.cmd` dosyasına çift tıkla. "Git for Windows" kurulu olmalı. Güvenlik duvarı sorarsa Node.js'e kendi ağında izin ver.
- **Linux:** `node server.js` (`sudo` parolanı sorar). Tuşlar: `m` mesaj aç/kapat, `k` yeni karekod, `i` ilk kez bağlanan telefon, `u` telefonları unut, `q` çık.

### Kullan
1. Açılış kilidini geç (Touch ID, Windows Hello ya da parola).
2. Telefon kamerasıyla karekodu okut. İlk seferde sertifika sayfası açılır (bir kez). Sertifikayı indirip kur, parmak izini bilgisayardakiyle karşılaştır, "Remote Office'i aç" de ve bilgisayardaki 8 haneli kodu yaz. Kodu yalnız adresi `https://` ile başlayan sayfaya yaz.
3. Bağlanınca pencere kapanır. Uygulama menü çubuğunda (Windows'ta saatin yanında) durur.
4. Mesaj yazacaksan o simgeden "Telefondan mesaj gönderme"yi aç. Sen kapatana kadar açık kalır.
5. Bitince simgeden "Çık"ı seç.

Eşleşen telefon 90 gün hatırlanır. Hepsini silmek için simgeden "Telefonları unut"u seç. Bu sayfada sertifika uyarısı çıkarsa devam etme.

- **Mac:** Telefon bilgisayarı adıyla (`.local`) bulabiliyorsa ana ekran simgesi, ağ adresi değişse de çalışır. Ad bir ev Wi-Fi'sinde bulundu. Android telefonun kendi internet paylaşımında bulunmadı. Orada simge açılmaz; menüden "Karekodu göster" deyip yeniden okut.
- **Windows ve Linux:** Adres IP'dir. Ağ değişince karekodu yeniden okut.

Okuma yerelde kalır. Mesaj göndermek internet ister: her mesaj küçük bir `claude -p` çalıştırmasıyla iletilir ve hesabının Claude Code kullanımından düşer.

Dosyalar `~/.remote-office/` altında. Her şeyi sıfırlamak için: `node server.js reset`. Güvenlik: [SECURITY.md](SECURITY.md).
