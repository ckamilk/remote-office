# Remote Office

Read your Claude Code sessions on your phone and send them messages, **over your local network**. No account, no server of ours, no app store. While it is not running, nothing runs. [Türkçe aşağıda.](#türkçe)

*An independent project, not made or endorsed by Anthropic.*

**What it does**
- Lists open sessions (terminal and desktop): working, waiting for you, idle, and their latest messages.
- Sends a message to a session. Off until you switch it on; then it stays on until you switch it off.
- Mac: menu bar icon. Windows: icon by the clock. Linux: a terminal panel.

**What it does not do**
- No approvals. A phone message reaches the session as coming from *another session*, so it cannot answer a permission prompt or a question dialog.
- Reading stays on your network. **Sending needs the internet:** each message is passed on by a small `claude -p` run, which counts against your Claude usage.

**Requirements:** Node 18+, Claude Code **2.1.295 or later**, and a phone on the same network (its own hotspot works). The phone needs no app: it opens a web page. **The interface speaks English, Chinese, Hindi, Spanish, Arabic, French and Turkish**, following the phone's and the computer's own language (English otherwise). Translations other than English and Turkish have not been checked by a native speaker.

**How far it is tested:** daily use only on one Mac (macOS 27) with an Android phone. The code Windows and Linux share with it has automated tests, but the Windows tray and the Linux panel **have not been tried on a real computer**; iPhone has not been tried.

```bash
git clone https://github.com/ckamilk/remote-office.git
cd remote-office
```

| | Start | Unlock | Also needed |
|---|---|---|---|
| macOS | `sh build-app.sh`, then open `build/Remote Office.app` | Touch ID or password | Xcode command line tools |
| Windows | double-click `start-windows.cmd` | Windows Hello | [Git for Windows](https://git-scm.com/download/win) (for `openssl`); allow Node.js through the firewall on your network |
| Linux | `node server.js` | your `sudo` password | `openssl`; open ports 8443 and 8080 if you run a firewall |

On Windows use `git clone`; if you download a ZIP instead, unblock the two `.ps1` files (Properties > Unblock) or nothing will start.

Then scan the QR code with the phone. The first time, the phone installs a certificate (once): compare its SHA-256 fingerprint with the one on the computer's screen, then type the 8-digit code, only on the page whose address starts with `https://`. A paired phone is remembered for 90 days ("Forget phones" in the menu, `u` on Linux, forgets all). On a Mac the QR code opens the IP address and the page then moves to the computer's `.local` name, which stays when the network changes, so a home-screen icon keeps working. The name has been found on one home Wi-Fi; on an Android phone's own hotspot it was **not** found: there, scan the QR code again (the saved icon will not open). Windows and Linux use the IP address, which changes with the network. To stop, choose "Quit Remote Office" in the icon's menu (Linux: press `q`).

**Read before using:** the phone installs a root certificate whose private key is deleted right away; the key that stays on the computer can only certify private network addresses and, on a Mac, the computer's own `.local` name (and names under it). **If the phone ever shows a certificate warning for this page, do not continue past it.** If you installed an earlier version's certificate, delete it from the phone. Anyone holding your unlocked phone while messaging is on can give work to your sessions. It relies on `claude agents --json` and on the undocumented transcript files, so a Claude Code update can break it. Details (in Turkish): [SECURITY.md](SECURITY.md).

Tests: `node --test test.js` · License: [MIT](LICENSE) · QR code library: [vendor/qrcode](vendor/qrcode/NOTICE.md)

## Türkçe

Telefondan Claude Code oturumlarını (terminal ve masaüstü) izle ve onlara mesaj yaz; bağlantı **yalnız yerel ağda**. Uygulama çalışmıyorken hiçbir şey çalışmaz. Anthropic'in ürünü değildir.

**Onay verme yok.** Telefondan yazılan mesaj oturuma "başka oturumdan" diye ulaşır; izin ya da soru penceresini cevaplamaz.

Arayüz 7 dilde (Türkçe, İngilizce, Çince, Hintçe, İspanyolca, Arapça, Fransızca); telefonun ve bilgisayarın diline göre seçilir.

### Gerekenler
Node 18+, Claude Code 2.1.295 ya da yenisi, aynı ağda bir telefon (telefonun internet paylaşımı da olur). Telefona uygulama kurulmaz; web sayfası açılır (istersen "Ana ekrana ekle").
Günlük kullanım yalnız bir Mac ve Android telefonda denendi. **Windows ve Linux gerçek bir bilgisayarda henüz denenmedi**; iPhone da denenmedi.

### Başlat
- **Mac:** `sh build-app.sh`, sonra `build/Remote Office.app` (istersen Uygulamalar'a sürükle).
- **Windows:** `start-windows.cmd` dosyasına çift tıkla. "Git for Windows" kurulu olmalı; güvenlik duvarı sorarsa Node.js'e kendi ağında izin ver.
- **Linux:** `node server.js` (`sudo` parolanı sorar). Tuşlar: `m` mesaj aç/kapat, `k` yeni karekod, `i` ilk kez bağlanan telefon, `u` telefonları unut, `q` çık.

### Kullan
1. Açılış kilidini geç (Touch ID, Windows Hello ya da parola).
2. Telefon kamerasıyla karekodu okut. İlk seferde sertifika sayfası açılır (**bir kez**): sertifikayı indirip kur, parmak izini bilgisayardakiyle karşılaştır, "Remote Office'i aç" deyip bilgisayardaki 8 haneli kodu yaz (yalnız adresi `https://` ile başlayan sayfaya).
3. Bağlanınca pencere kapanır; uygulama menü çubuğunda (Windows'ta saatin yanında) durur.
4. Mesaj yazacaksan o simgeden **"Telefondan mesaj gönderme"**yi aç. Sen kapatana kadar açık kalır.
5. Bitince simgeden **"Çık"**.

Eşleşen telefon 90 gün hatırlanır; hepsini silmek için simgeden **"Telefonları unut"**. Bu sayfada **sertifika uyarısı çıkarsa devam etme.**
- **Mac:** telefon bilgisayarı adıyla (`.local`) bulabiliyorsa ana ekran simgesi ağ adresi değişse de çalışır. Bir ev Wi-Fi'sinde bulundu; **Android telefonun kendi internet paylaşımında bulunmadı**: orada simge açılmaz, menüden "Karekodu göster" deyip yeniden okut.
- **Windows ve Linux:** adres IP'dir; ağ değişince karekod yeniden okutulur.

Okuma yerelde kalır. **Mesaj göndermek internet ister:** her mesaj küçük bir Claude çağrısıyla iletilir (hesabının kullanımından düşer).

Dosyalar `~/.remote-office/` altında. Her şeyi sıfırlamak: `node server.js reset`. Güvenlik: [SECURITY.md](SECURITY.md).
