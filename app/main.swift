// Remote Office on the Mac: unlocks with Touch ID or the Mac password, shows the QR code, then lives in the
// menu bar. The server runs only while the app does: it stops when its stdin closes.
import Cocoa
import CoreImage.CIFilterBuiltins
import LocalAuthentication

// The Mac's language if it is one of ours, else English. The texts are the same file the phone page uses.
let (lang, words): (String, [String: String]) = {
    let url = URL(fileURLWithPath: (Bundle.main.resourcePath ?? ".") + "/public/strings.json")
    let all = (try? JSONSerialization.jsonObject(with: Data(contentsOf: url))) as? [String: [String: String]] ?? [:]
    let two = String((Locale.preferredLanguages.first ?? "en").prefix(2))
    return all[two] != nil ? (two, all[two]!) : ("en", all["en"] ?? [:])
}()
func t(_ key: String, _ value: String = "") -> String {
    (words[key] ?? key).replacingOccurrences(of: "{0}", with: value)
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    let server = Process(), input = Pipe(), output = Pipe()
    var buffer = Data(), failed = false, sending = false
    var window: NSWindow?
    var statusItem: NSStatusItem?
    let stack = NSStackView()
    let status = NSTextField(wrappingLabelWithString: t("starting"))
    let picture = NSImageView()
    let address = NSTextField(wrappingLabelWithString: "")
    let note = NSTextField(wrappingLabelWithString: t("trayNote"))
    let state = NSMenuItem(title: t("waitingPhone"), action: nil, keyEquivalent: "")
    lazy var sendBox = NSButton(checkboxWithTitle: t("allowSend"), target: self, action: #selector(toggleSend))
    lazy var sendItem = entry(t("menuSend"), #selector(toggleSend))

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.activate(ignoringOtherApps: true)
        // Touch ID, Apple Watch or the Mac password. No other way in.
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: t("unlockReason")) { ok, _ in
            DispatchQueue.main.async { if ok { self.open() } else { NSApp.terminate(nil) } }
        }
    }

    func open() {
        let again = NSButton(title: t("newCode"), target: self, action: #selector(newCode))
        let first = NSButton(title: t("firstPhone"), target: self, action: #selector(firstCode))
        let buttons = NSStackView(views: [again, first])
        buttons.orientation = .vertical // some languages are too long to sit side by side
        stack.setViews([status, picture, address, buttons, sendBox, note], in: .top)
        stack.orientation = .vertical
        stack.spacing = 14
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        stack.widthAnchor.constraint(equalToConstant: 380).isActive = true
        status.font = .boldSystemFont(ofSize: 15)
        for label in [status, address, note] {
            label.alignment = .center
            label.preferredMaxLayoutWidth = 340
        }
        address.isSelectable = true
        note.textColor = .secondaryLabelColor
        picture.imageScaling = .scaleProportionallyUpOrDown
        picture.widthAnchor.constraint(equalToConstant: 300).isActive = true
        picture.heightAnchor.constraint(equalToConstant: 300).isActive = true
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 380, height: 200),
                              styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Remote Office"
        window.contentView = stack
        window.isReleasedWhenClosed = false
        window.delegate = self
        self.window = window
        buildStatusItem()
        show(t("starting"))
        window.center()
        showWindow()
        startServer()
    }

    func entry(_ title: String, _ action: Selector) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
        item.target = self
        return item
    }

    func buildStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        item.button?.image = NSImage(systemSymbolName: "bubble.left.fill", accessibilityDescription: "Remote Office")
        let menu = NSMenu()
        let quit = NSMenuItem(title: t("quit"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
        for entry in [state, .separator(), sendItem, self.entry(t("showCode"), #selector(newCode)),
                      self.entry(t("firstPhone"), #selector(firstCode)),
                      self.entry(t("forget"), #selector(forgetPhones)), .separator(), quit] {
            menu.addItem(entry)
        }
        item.menu = menu
        statusItem = item
    }

    // The window gives up its place in the Dock while hidden; the menu bar icon stays.
    func showWindow() {
        NSApp.setActivationPolicy(.regular)
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func hideWindow() {
        window?.orderOut(nil)
        NSApp.setActivationPolicy(.accessory)
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        hideWindow()
        return false
    }

    func startServer() {
        let info = Bundle.main.infoDictionary ?? [:]
        server.executableURL = URL(fileURLWithPath: info["RONode"] as? String ?? "/usr/local/bin/node")
        server.arguments = [(Bundle.main.resourcePath ?? ".") + "/server.js", "app"]
        var environment = ProcessInfo.processInfo.environment
        environment["PATH"] = info["ROPath"] as? String ?? "/usr/local/bin:/usr/bin:/bin"
        environment["RO_LANG"] = lang
        server.environment = environment
        server.standardInput = input
        server.standardOutput = output
        output.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            DispatchQueue.main.async { self.receive(data) }
        }
        server.terminationHandler = { _ in
            DispatchQueue.main.async {
                if !self.failed { self.trouble(t("serverStopped")) }
            }
        }
        do { try server.run() } catch { trouble(t("serverFailed", error.localizedDescription)) }
    }

    func trouble(_ text: String) {
        state.title = t("problem")
        show(text)
        showWindow()
    }

    // One JSON object per line from `server.js app`.
    func receive(_ data: Data) {
        buffer.append(data)
        while let end = buffer.firstIndex(of: 10) {
            let line = Data(buffer[buffer.startIndex..<end])
            buffer.removeSubrange(buffer.startIndex...end)
            guard let event = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any] else { continue }
            let text = event["text"] as? String ?? ""
            let warning = (event["warning"] as? String).map { "\n\($0)" } ?? ""
            switch event["type"] as? String {
            case "qr": // a new phone, or one that was never told this address
                failed = false
                let first = event["first"] as? Bool ?? false
                let print = (event["fingerprint"] as? String).map { "\n\(t("fingerprint"))\n\($0)" } ?? ""
                state.title = t("waitingPhone")
                show(t(first ? "scanFirst" : "scan"),
                     code: event["link"] as? String,
                     below: "\(event["address"] as? String ?? "")\n\(t("code", event["code"] as? String ?? ""))\(print)\(warning)")
                showWindow()
            case "ready": // a remembered phone needs no QR code
                failed = false
                state.title = t("ready")
                show(t("readyText", String(event["phones"] as? Int ?? 0)),
                     below: "\(event["address"] as? String ?? "")\n\(t("cannotConnect"))\(warning)")
                hideSoon()
            case "paired":
                state.title = t("connected")
                show(t("inMenuBar"))
                hideSoon()
            case "send":
                sending = event["on"] as? Bool ?? false
                sendBox.state = sending ? .on : .off
                sendItem.state = sending ? .on : .off
                if let why = event["why"] as? String {
                    show(why)
                    showWindow()
                }
            case "expired":
                state.title = t("codeExpired")
                show(t("codeExpiredNew"))
            case "error":
                failed = true
                trouble(text)
            default: break
            }
        }
    }

    // unless something else has happened meanwhile
    func hideSoon() {
        let was = state.title
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            if self.state.title == was { self.hideWindow() }
        }
    }

    // Hidden parts take no room: the window is only as tall as what it shows.
    func show(_ title: String, code: String? = nil, below: String = "") {
        status.stringValue = title
        address.stringValue = below
        address.isHidden = below.isEmpty
        picture.image = code.flatMap(qr)
        picture.isHidden = picture.image == nil
        guard let window = window else { return }
        stack.layoutSubtreeIfNeeded()
        let top = window.frame.maxY
        window.setContentSize(stack.fittingSize)
        window.setFrameTopLeftPoint(NSPoint(x: window.frame.minX, y: top))
    }

    func qr(_ text: String) -> NSImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        guard let code = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)) else { return nil }
        let paper = code.composited(over: CIImage(color: .white).cropped(to: code.extent.insetBy(dx: -30, dy: -30)))
        guard let image = CIContext().createCGImage(paper, from: paper.extent) else { return nil }
        return NSImage(cgImage: image, size: NSSize(width: 300, height: 300))
    }

    func tell(_ command: String) {
        try? input.fileHandleForWriting.write(contentsOf: Data("\(command)\n".utf8))
    }
    @objc func newCode() { tell("qr"); showWindow() }
    @objc func firstCode() { tell("first"); showWindow() }
    @objc func forgetPhones() { tell("forget"); showWindow() }
    @objc func toggleSend() { tell(sending ? "send off" : "send on") } // the server answers with the new state

    // opening the app again while it sits in the menu bar
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if window != nil { showWindow() }
        return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationWillTerminate(_ notification: Notification) { try? input.fileHandleForWriting.close() }
}

signal(SIGPIPE, SIG_IGN) // writing to a server that has stopped must not kill the app
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
let menu = NSMenu(), item = NSMenuItem(), submenu = NSMenu()
submenu.addItem(withTitle: t("quit"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
item.submenu = submenu
menu.addItem(item)
app.mainMenu = menu
app.run()
