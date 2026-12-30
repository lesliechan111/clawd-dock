import AppKit
import CoreLocation
import ServiceManagement

// MARK: - 天气

struct Weather { var scene: String; var power: Double; var wind: Double; var temp: Double; var text: String }

final class WeatherService: NSObject, CLLocationManagerDelegate {
    var onUpdate: ((Weather) -> Void)?
    var onStatus: ((String) -> Void)?
    private let loc = CLLocationManager()
    private let d = UserDefaults.standard
    private(set) var city = ""

    override init() { super.init(); loc.delegate = self; loc.desiredAccuracy = kCLLocationAccuracyKilometer }

    func start() {
        if let c = d.string(forKey: "city"), d.object(forKey: "lat") != nil { city = c; refresh() }
        else { // 首次：用系统时区猜城市，不需要任何权限
            let guess = (TimeZone.current.identifier.split(separator: "/").last.map(String.init) ?? "Shanghai").replacingOccurrences(of: "_", with: " ")
            search(guess, save: false) { _ in }
        }
    }
    func useLocation() {
        switch loc.authorizationStatus {
        case .denied, .restricted: onStatus?("定位被关闭，请在系统设置 › 隐私与安全性 › 定位服务里允许")
        default: onStatus?("正在定位…"); loc.requestWhenInUseAuthorization(); loc.requestLocation()
        }
    }
    func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard let c = l.last?.coordinate else { return }
        set("当前位置", c.latitude, c.longitude, save: true)
    }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) { onStatus?("定位失败，可以改为手动输入城市") }

    func search(_ name: String, save: Bool = true, done: @escaping (Bool) -> Void) {
        var u = URLComponents(string: "https://geocoding-api.open-meteo.com/v1/search")!
        u.queryItems = [.init(name: "name", value: name), .init(name: "count", value: "1"), .init(name: "language", value: "zh")]
        get(u.url!) { j in
            guard let r = (j?["results"] as? [[String: Any]])?.first, let la = r["latitude"] as? Double, let lo = r["longitude"] as? Double
            else { if j == nil { self.onStatus?("天气服务连接失败，稍后重试") }; done(false); return }
            self.set(r["name"] as? String ?? name, la, lo, save: save); done(true)
        }
    }
    private var lat = 0.0, lon = 0.0, ready = false
    private func set(_ c: String, _ la: Double, _ lo: Double, save: Bool) {
        city = c; lat = la; lon = lo; ready = true
        if save { d.set(c, forKey: "city"); d.set(la, forKey: "lat"); d.set(lo, forKey: "lon") }
        refresh()
    }
    func refresh() {
        if !ready {
            guard d.object(forKey: "lat") != nil else { start(); return }
            lat = d.double(forKey: "lat"); lon = d.double(forKey: "lon"); ready = true
        }
        var u = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
        // 坐标只保留一位小数（约 10 公里），够看天气，不暴露具体位置
        u.queryItems = [.init(name: "latitude", value: String(format: "%.1f", lat)), .init(name: "longitude", value: String(format: "%.1f", lon)),
                        .init(name: "current", value: "temperature_2m,weather_code,is_day,wind_speed_10m")]
        get(u.url!) { j in
            guard let c = j?["current"] as? [String: Any], let code = (c["weather_code"] as? NSNumber)?.intValue else { self.onStatus?("天气服务连接失败，稍后重试"); return }
            func n(_ k: String) -> Double { (c[k] as? NSNumber)?.doubleValue ?? 0 }
            self.onUpdate?(Self.map(code, day: n("is_day") == 1, wind: n("wind_speed_10m"), temp: n("temperature_2m")))
        }
    }
    static func map(_ code: Int, day: Bool, wind: Double, temp: Double) -> Weather {
        var s = "cloudy", p = 1.0, t = "多云"
        switch code {
        case 0, 1: s = day ? "sunny" : "night"; t = day ? "晴" : "晴夜"
        case 2: t = "多云"
        case 3: t = "阴"
        case 45, 48: s = "fog"; t = "雾"
        case 51, 53, 55, 56, 57: s = "rain"; p = 0.6; t = "毛毛雨"
        case 61, 66, 80: s = "rain"; p = 0.8; t = "小雨"
        case 63, 81: s = "rain"; p = 1.3; t = "中雨"
        case 65, 67, 82: s = "rain"; p = 2; t = "大雨"
        case 71, 77, 85: s = "snow"; p = 0.8; t = "小雪"
        case 73: s = "snow"; p = 1.3; t = "中雪"
        case 75, 86: s = "snow"; p = 2; t = "大雪"
        case 95...99: s = "thunder"; p = 1.4; t = "雷雨"
        default: break
        }
        if wind >= 35, code <= 3 { s = "wind"; t = "大风" }
        return Weather(scene: s, power: p, wind: min(wind, 60), temp: temp, text: t)
    }
    private func get(_ url: URL, _ f: @escaping ([String: Any]?) -> Void) {
        URLSession.shared.dataTask(with: URLRequest(url: url, timeoutInterval: 15)) { data, _, _ in
            let j = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
            DispatchQueue.main.async { f(j) }
        }.resume()
    }
}

// MARK: - 程序坞几何

struct DockInfo: Equatable { var screen = NSRect.zero; var x: CGFloat = 0, w: CGFloat = 0, top: CGFloat = 0, tile: CGFloat = 48, large: CGFloat = 48; var bottom = true, mag = false, tucked = false, hidden = false } // tucked：程序坞自动隐藏、正收着；hidden：Clawd 也跟着藏

enum Dock {
    // 系统自带接口，直接给出程序坞的矩形和图标大小，拖动调整时也能随时读，不需要权限
    private static let h = dlopen(nil, RTLD_LAZY)
    private static let sizeFn = dlsym(h, "CoreDockGetTileSize").map { unsafeBitCast($0, to: (@convention(c) () -> Float).self) }
    private static let rectFn = dlsym(h, "CoreDockGetRect").map { unsafeBitCast($0, to: (@convention(c) (UnsafeMutablePointer<CGRect>) -> Void).self) }
    private static let hideFn = dlsym(h, "CoreDockGetAutoHideEnabled").map { unsafeBitCast($0, to: (@convention(c) () -> Bool).self) }
    /// 调试：CLAWD_FAKEHIDE=文件 时模拟自动隐藏，鼠标坐标也从文件读（内容如 900,1；第三个数 1/0 表示程序坞窗口在不在屏幕上，不写就按鼠标推断），不改系统设置、不动真鼠标
    static let fakeHide = ProcessInfo.processInfo.environment["CLAWD_FAKEHIDE"]
    private static func fake() -> [Double] { ((try? String(contentsOfFile: fakeHide ?? "", encoding: .utf8)) ?? "").split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespacesAndNewlines)) } }
    static var mouse: NSPoint {
        guard fakeHide != nil else { return NSEvent.mouseLocation }; let v = fake()
        return v.count >= 2 ? NSPoint(x: v[0], y: v[1]) : NSPoint(x: 600, y: 700)
    }
    private static func raw() -> CGRect? { guard let rectFn else { return nil }; var r = CGRect.zero; rectFn(&r); if fakeHide != nil { r.origin.y += r.height; r.size.height = 0 }; return r }
    /// 开了“自动隐藏程序坞”。这时系统给出的矩形高度一直是 0，鼠标唤出后也不会变，但左右位置和宽度仍然准确
    static func autoHides() -> Bool { fakeHide != nil || (hideFn?() == true && ((raw()?.height ?? 99) <= 8 || onScreen() == false)) }
    static var revealed = false // 自动隐藏的程序坞这会儿是否弹出，由 poll 判断
    private static var win: CGWindowID = 0, looked = Date.distantPast
    /// 程序坞的窗口这会儿在不在屏幕上：弹出时在，收起后不在。读这个不需要权限；找不到窗口时返回 nil
    static func onScreen() -> Bool? {
        if fakeHide != nil { let v = fake(); return v.count > 2 ? v[2] == 1 : nil }
        if win != 0, let w = describe(win) { return w[kCGWindowIsOnscreen as String] as? Bool ?? false }
        win = 0; guard Date().timeIntervalSince(looked) > 1 else { return nil }; looked = Date() // 程序坞重启后窗口会换
        guard let w = windows().first(where: { $0[kCGWindowLayer as String] as? Int == Int(CGWindowLevelForKey(.dockWindow)) }), let id = w[kCGWindowNumber as String] as? CGWindowID else { return nil }
        win = id; return w[kCGWindowIsOnscreen as String] as? Bool ?? false
    }
    private static func describe(_ id: CGWindowID) -> [String: Any]? {
        var v = UnsafeRawPointer(bitPattern: UInt(id)); guard let a = CFArrayCreate(nil, &v, 1, nil) else { return nil } // 这个接口要的是直接装着窗口编号的数组
        return (CGWindowListCreateDescriptionFromArray(a) as? [[String: Any]])?.first
    }
    private static func windows() -> [[String: Any]] {
        guard let p = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.dock").first?.processIdentifier else { return [] }
        return (CGWindowListCopyWindowInfo(.optionAll, kCGNullWindowID) as? [[String: Any]] ?? []).filter { $0[kCGWindowOwnerPID as String] as? pid_t == p }
    }
    /// 图标的右键菜单开着时，鼠标离开了程序坞也不会收起
    static func menuOpen() -> Bool { fakeHide == nil && windows().contains { $0[kCGWindowLayer as String] as? Int == Int(CGWindowLevelForKey(.popUpMenuWindow)) && $0[kCGWindowIsOnscreen as String] as? Bool == true } }
    static var delay: Double { (UserDefaults(suiteName: "com.apple.dock")?.object(forKey: "autohide-delay") as? NSNumber)?.doubleValue ?? 0.2 }
    /// 图标现在的实际大小。设得太大、一排放不下时，系统会自动把图标缩小，但设置里的数值不变，所以不能直接用
    static func liveTile() -> CGFloat? {
        guard let sizeFn else { return nil }; let set = 16 + 112 * CGFloat(sizeFn())
        guard let r = raw(), r.width > 60 else { return set }
        let t = r.height > 8 ? r.height - 20 : squeezed(r, set) // 看得见时高度 = 图标 + 20
        return t < set - 1.5 ? max(16, t) : set
    }
    /// 自动隐藏时拿不到高度，只能从宽度反推：宽度 = 个数 ×（图标 + 2）+ 0.58 × 图标 + 21（量自几种大小的真实程序坞）
    private static var memo = (w: CGFloat(0), set: CGFloat(0), tile: CGFloat(0), at: Date.distantPast)
    private static func squeezed(_ r: CGRect, _ set: CGFloat) -> CGFloat {
        let sw = NSScreen.screens.first { $0.frame.minX <= r.midX && r.midX < $0.frame.maxX }?.frame.width ?? 0
        guard r.width > sw - 160 else { return set } // 没有顶到屏幕两边，就没有被缩小
        if memo.w == r.width, memo.set == set, Date().timeIntervalSince(memo.at) < 5 { return memo.tile }
        let n = items().n; var best = (CGFloat.infinity, set)
        for k in [n, n - 1, n + 1] where k > 1 { // 缩小后的图标是整数大小；个数可能估差一个，选和宽度最吻合的
            let t = ((r.width - 21 - 2 * k) / (k + 0.58)).rounded(), e = abs(k * (t + 2) + 0.58 * t + 21 - r.width) + abs(k - n) * 3
            if e < best.0 { best = (e, t) } }
        memo = (r.width, set, best.1, Date()); return best.1
    }
    /// 按系统设置和正在运行的应用估算程序坞里有几格；extra 是没有固定的那些
    private static func items() -> (n: CGFloat, extra: Int) {
        let p = UserDefaults(suiteName: "com.apple.dock")
        func ids(_ k: String) -> [String] { (p?.array(forKey: k) as? [[String: Any]] ?? []).compactMap { ($0["tile-data"] as? [String: Any])?["bundle-identifier"] as? String } }
        let pinned = p?.array(forKey: "persistent-apps")?.count ?? 0, pin = Set(ids("persistent-apps") + ["com.apple.finder"])
        // 同一个应用开了多个实例时，每个实例各占一格
        let running = Dictionary(grouping: NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.compactMap { $0.bundleIdentifier ?? $0.localizedName }) { $0 }
        var extra = running.reduce(0) { $0 + $1.value.count - (pin.contains($1.key) ? 1 : 0) }
        if p?.object(forKey: "show-recents") as? Bool ?? true { extra += Set(ids("recent-apps")).subtracting(pin).subtracting(running.keys).count }
        return (CGFloat(1 + pinned + extra + (p?.array(forKey: "persistent-others")?.count ?? 0) + 1), extra)
    }
    static func liveRect() -> CGRect? {
        guard var r = raw(), r.width > 60 else { return nil }
        if r.height <= 8, autoHides(), let t = liveTile() { r = CGRect(x: r.minX, y: r.maxY - t - 20, width: r.width, height: t + 20) } // 弹出后的高度 = 图标 + 20
        return r.height > 8 ? r : nil
    }
    static func read() -> DockInfo {
        var i = shown(); guard i.bottom, autoHides(), !revealed else { return i }
        i.tucked = true; i.hidden = UserDefaults.standard.bool(forKey: "hideWithDock")
        if !i.hidden { i.top = 4 } // 程序坞收着时站在屏幕底边
        return i
    }
    private static func shown() -> DockInfo {
        let p = UserDefaults(suiteName: "com.apple.dock"); p?.synchronize()
        var i = DockInfo()
        i.bottom = (p?.string(forKey: "orientation") ?? "bottom") == "bottom"
        i.tile = CGFloat((p?.object(forKey: "tilesize") as? NSNumber)?.doubleValue ?? 48)
        if let t = liveTile() { i.tile = t }
        i.large = CGFloat((p?.object(forKey: "largesize") as? NSNumber)?.doubleValue ?? 128)
        i.mag = (p?.bool(forKey: "magnification") ?? false) && i.large > i.tile
        let h0 = NSScreen.screens.first?.frame.height ?? 0, live = i.bottom ? liveRect().map { CGRect(x: $0.minX, y: h0 - $0.maxY, width: $0.width, height: $0.height) } : nil
        let s = live.flatMap { r in NSScreen.screens.first { $0.frame.contains(CGPoint(x: r.midX, y: r.minY + 2)) } } ?? NSScreen.screens.first { $0.visibleFrame.minY - $0.frame.minY > 8 } ?? NSScreen.screens.first
        guard let s else { return i }
        i.screen = s.frame; i.top = max(4, s.visibleFrame.minY - s.frame.minY - 1.5)
        if let r = live { i.x = r.minX; i.w = r.width; i.top = max(4, r.maxY - s.frame.minY - 1.5); return i }
        // 接口不可用时：按系统设置和正在运行的应用估算宽度
        let (n, extra) = items()
        let seps: CGFloat = extra == 0 ? 1 : 2
        i.w = min(s.frame.width - 12, n * (i.tile + 2) + seps * i.tile * 0.18 + 25); i.x = s.frame.midX - i.w / 2
        return i
    }
}

// MARK: - 窗口

final class HitView: NSView {
    var on: ((String, NSPoint) -> Void)?
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseDown(with e: NSEvent) { on?("down", NSEvent.mouseLocation) }
    override func mouseUp(with e: NSEvent) { on?("up", NSEvent.mouseLocation) }
}
final class Panel: NSPanel { override var canBecomeKey: Bool { false }; override var canBecomeMain: Bool { false }
    override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r } }

final class App: NSObject, NSApplicationDelegate, NSMenuDelegate {
    static let scenes: [(String, String)] = [("sunny", "☀️ 晴 · 沙滩"), ("night", "🌙 晴夜 · 露营"), ("cloudy", "⛅️ 多云 · 草地"), ("rain", "🌧️ 雨 · 水洼"), ("thunder", "⛈️ 雷雨 · 避雷针"), ("snow", "❄️ 雪 · 圣诞"), ("wind", "🍂 大风 · 秋叶"), ("fog", "🌫️ 雾 · 路灯")]
    let d = UserDefaults.standard, H: CGFloat = 300
    var panel: Panel!, stage: Stage!, item: NSStatusItem!, dock = DockInfo(), ready = false
    let weather = WeatherService(); var now: Weather?, status = "正在获取天气…"
    var lastMouse = NSPoint(x: -1, y: -1), inDock = false, tick = 0, paused = false, asleep = false, dragging = false, full = false, pinned = false, shown = false
    var resizing = false

    func applicationDidFinishLaunching(_ n: Notification) {
        d.register(defaults: ["u": 3.0, "fx": 1.0, "clicks": true, "quiet": true, "mode": "auto"])
        panel = Panel(contentRect: NSRect(x: 0, y: 0, width: 900, height: H), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = false; panel.ignoresMouseEvents = true
        panel.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.dockWindow)) + 1)
        panel.animationBehavior = .none; panel.collectionBehavior = [.stationary, .ignoresCycle]; panel.hidesOnDeactivate = false; panel.isReleasedWhenClosed = false
        stage = Stage(Bundle.main.resourceURL!.appendingPathComponent("web"))
        let root = NSView(), hit = HitView(); root.addSubview(stage.view); root.addSubview(hit); panel.contentView = root
        for v in [stage.view, hit] as [NSView] { v.autoresizingMask = [.width, .height]; v.frame = root.bounds }
        hit.on = { [weak self] k, p in self?.dragging = k == "down"; self?.sendMouse(k, p) }
        stage.onMessage = { [weak self] in self?.message($0) }

        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength); item.button?.image = Self.icon()
        let m = NSMenu(); m.delegate = self; m.autoenablesItems = false; item.menu = m

        weather.onUpdate = { [weak self] w in self?.now = w; self?.status = ""; self?.push() }
        weather.onStatus = { [weak self] s in self?.status = s }
        weather.start()
        Timer.scheduledTimer(withTimeInterval: 900, repeats: true) { [weak self] _ in self?.weather.refresh() }
        // 首次联网失败时尽快重试
        Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { [weak self] _ in if self?.now == nil { self?.weather.refresh() } }
        add(Timer(timeInterval: 2, repeats: true) { [weak self] _ in guard let self else { return }
            if self.locked, (CGSessionCopyCurrentDictionary() as? [String: Any])?["CGSSessionScreenIsLocked"] == nil { self.locked = false; self.sleep(false) } // 万一没收到解锁通知
            self.layout() })
        pollRate(fast: false)
        add(Timer(timeInterval: 1, repeats: true) { [weak self] _ in self?.checkFull() })
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.pinSpaces(); self?.checkFull() }
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in self?.stage.screenChanged(); self?.layout() }
        NSEvent.addGlobalMonitorForEvents(matching: .leftMouseDown) { [weak self] _ in self?.clickThrough() }
        let w = NSWorkspace.shared.notificationCenter
        // 只锁屏、屏幕没熄灭时，上面那些通知不会来
        for (nm, z) in [("com.apple.screenIsLocked", true), ("com.apple.screenIsUnlocked", false)] {
            DistributedNotificationCenter.default().addObserver(forName: Notification.Name(nm), object: nil, queue: .main) { [weak self] _ in self?.locked = z; self?.sleep(z) }
        }
        for (nm, z) in [(NSWorkspace.screensDidSleepNotification, true), (NSWorkspace.screensDidWakeNotification, false), (NSWorkspace.sessionDidResignActiveNotification, true), (NSWorkspace.sessionDidBecomeActiveNotification, false)] {
            w.addObserver(forName: nm, object: nil, queue: .main) { [weak self] _ in self?.sleep(z) }
        }
    }
    func add(_ t: Timer) { RunLoop.main.add(t, forMode: .common) }
    func js(_ s: String) { if ready { stage.js(s + ";0") } }
    func message(_ b: [String: Any]) {
        if b["ready"] != nil { ready = true; checkFull(); layout(force: true); applyPause(); snapshotIfAsked() }
        if let h = b["hit"] as? Bool { panel.ignoresMouseEvents = !h } // 只有碰到 Clawd 或道具时才接住鼠标，其余全部穿透
    }

    // 位置
    func layout(force: Bool = false) {
        guard ready, !inDock || resizing else { return }
        let i = Dock.read(); if i == dock, !force { pinSpaces(); return }; let was = dock; dock = i
        guard i.bottom, i.screen.width > 0 else { applyPause(); return }
        // 窗口固定和屏幕同宽：调整程序坞大小时窗口不动，只有里面的画面在动
        let f = NSRect(x: i.screen.minX, y: i.screen.minY, width: i.screen.width, height: H)
        if panel.frame != f { panel.setFrame(f, display: true) }
        if !was.bottom || was.screen != i.screen || was.hidden != i.hidden { applyPause() }
        push()
    }
    /// 只待在普通桌面上，不进全屏空间：切换时不会有残影，回来时已经在原位
    func pinSpaces() { guard shown else { return }; pinned = FullScreen.pinToDesktops(panel) }
    func push() {
        let mode = d.string(forKey: "mode") ?? "auto", w = now, auto = mode == "auto"
        let o: [String: Any] = ["W": panel.frame.width, "H": H, "dockX": dock.x - panel.frame.minX, "dockW": dock.w, "top": dock.top, "tile": dock.tile, "large": dock.large, "mag": dock.mag,
            "u": d.double(forKey: "u"), "fx": d.double(forKey: "fx"), "quiet": d.bool(forKey: "quiet"), "scene": auto ? (w?.scene ?? "cloudy") : mode, "power": auto ? (w?.power ?? 1) : 1.2, "wind": auto ? (w?.wind ?? 0) : (mode == "wind" ? 40 : 6)]
        if let b = try? JSONSerialization.data(withJSONObject: o), let s = String(data: b, encoding: .utf8) { js("Clawd.config(\(s))") }
    }

    // 鼠标
    func sendMouse(_ k: String, _ p: NSPoint) {
        let f = panel.frame, x = p.x - f.minX, y = f.maxY - p.y
        js(String(format: "Clawd.mouse(%.1f,%.1f,%@)", x, y, inDock ? "true" : "false") + (k == "down" ? String(format: ";Clawd.down(%.1f,%.1f)", x, y) : k == "up" ? ";Clawd.up()" : ""))
    }
    /// 鼠标靠近程序坞时按 120Hz 采样，平时 20Hz 省电
    var fast: Bool?, pollTimer: Timer?
    func pollRate(fast f: Bool) {
        if fast == f { return }; fast = f; pollTimer?.invalidate()
        let t = Timer(timeInterval: f ? 1 / 120 : 1 / 20, repeats: true) { [weak self] _ in self?.poll() }; t.tolerance = f ? 0 : 0.02; pollTimer = t; add(t)
    }
    func poll() {
        guard ready, !paused, !asleep, !full else { return }; tick += 1
        trackReveal(); if dock.hidden { pollRate(fast: false); return }
        let p = Dock.mouse, s = dock.screen
        let reach = inDock ? max(dock.top, dock.mag ? dock.large + 12 : 0) : dock.top - 2, pad: CGFloat = inDock ? 8 : 0
        let was = inDock; inDock = !dragging && !resizing && !dock.tucked && p.y >= s.minY - 1 && p.y < s.minY + reach && p.x > dock.x - pad && p.x < dock.x + dock.w + pad
        let near = p.x > dock.x - 260 && p.x < dock.x + dock.w + 260 && p.y >= s.minY - 1 && p.y < s.minY + dock.top + 170; pollRate(fast: near || dragging)
        // 正在拖分隔线调大小：每次采样都跟上，期间系统也不放大图标
        let pressed = NSEvent.pressedMouseButtons & 1 == 1
        if near, let t = Dock.liveTile(), abs(t - dock.tile) > 0.01 || (pressed && Dock.liveRect().map { abs($0.width - dock.w) > 0.5 } == true && !inDock) { resizing = pressed; let k = inDock; inDock = false; layout(); inDock = k && !resizing }
        if !pressed, resizing { resizing = false; layout() }
        if p == lastMouse, was == inDock { return }
        if !near, !was, tick % 2 != 0 { return } // 鼠标在远处时只需要让眼睛跟着转
        lastMouse = p; sendMouse("move", p)
    }
    /// 自动隐藏的程序坞弹出了没有：以它的窗口在不在屏幕上为准；读不到时才按鼠标位置推断
    var locked = false, edgeSince: Date?, awaySince: Date?, seen: Bool?, seenAt = Date.distantPast
    func trackReveal() {
        guard dock.bottom else { return }
        let auto = Dock.autoHides(), p = Dock.mouse, s = dock.screen, now = Date()
        if !auto { forgetReveal() }
        else {
            if now.timeIntervalSince(seenAt) > 0.03 { seen = Dock.onScreen(); seenAt = now }
            let playing = d.bool(forKey: "hideWithDock") && (dragging || panel.frame.contains(p) && !panel.ignoresMouseEvents) // 正在和 Clawd 玩时先不收
            let on = p.y < s.minY + (inDock && dock.mag ? max(dock.top, dock.large + 12) : dock.top + 4) && p.x >= s.minX && p.x <= s.maxX
            if !Dock.revealed {
                if let v = seen { // 刚预判它要收起时，窗口还会在屏幕上留一小会儿；过了这阵还在，就是真的没收
                    if v, on || now.timeIntervalSince(leftAt) > 0.8 { Dock.revealed = true; awaySince = nil; stays = !on }
                } else if p.x >= s.minX, p.x <= s.maxX, p.y <= s.minY + 2, p.y >= s.minY - 1 {
                    if edgeSince == nil { edgeSince = now }
                    if now.timeIntervalSince(edgeSince!) >= Dock.delay { Dock.revealed = true; awaySince = nil }
                } else { edgeSince = nil }
            } else if seen == false, !playing { forgetReveal() } // 它已经收了，不管鼠标在哪
            else if on || playing { awaySince = nil; stays = false }
            else if awaySince == nil { awaySince = now }
            else if !stays, now.timeIntervalSince(awaySince!) > 0.15 { // 鼠标离开就跟着一起收，不等它收完
                if seen == true, Dock.menuOpen() { stays = true } else { forgetReveal(); leftAt = now }
            }
        }
        if (auto && !Dock.revealed) != dock.tucked { inDock = false; layout() }
    }
    var leftAt = Date.distantPast, stays = false
    func forgetReveal() { Dock.revealed = false; edgeSince = nil; awaySince = nil; stays = false }
    /// 锁屏、休眠时系统会收走程序坞，醒来后从头判断
    func sleep(_ z: Bool) {
        asleep = z || locked; forgetReveal(); seenAt = .distantPast; inDock = false
        if dragging { dragging = false; js("Clawd.up()") }
        js("Clawd.mouse(-999,-999,false)"); applyPause(); if !asleep { layout(force: true); weather.refresh() }
    }
    func clickThrough() {
        guard d.bool(forKey: "clicks"), ready, !paused, !full, !dock.hidden, !inDock else { return }
        let p = Dock.mouse, y = p.y - dock.screen.minY
        guard y > dock.top - 4, y < dock.top + d.double(forKey: "u") * 22 + 30, // 和 engine.js 的 reach 一致，再高就是在用别的窗口
              p.x > dock.x - 40, p.x < dock.x + dock.w + 40 else { return }
        sendMouse("down", p); js("Clawd.up()")
    }
    /// 全屏时躲起来，退出全屏再回来
    func checkFull() {
        guard !asleep, ready, let sc = NSScreen.screens.first(where: { $0.frame == dock.screen }) ?? NSScreen.screens.first else { return }
        let f = Dock.fakeHide == nil && FullScreen.active(sc); if f == full { return }; full = f
        if f { if dragging { dragging = false; js("Clawd.up()") }; inDock = false; js("Clawd.mouse(-999,-999,false)") }
        applyPause(); if !f { layout() }
    }
    func applyPause() {
        js("Clawd.pause(\(paused || asleep || full || dock.hidden))")
        if full { panel.ignoresMouseEvents = true }
        // 系统全屏时窗口本来就不在那个空间里，留在桌面上即可；只有无边框全屏才需要真的藏起来
        let native = full && NSScreen.screens.first { $0.frame == dock.screen }.map(FullScreen.space) == true
        if paused || !dock.bottom || (full && !native) { panel.ignoresMouseEvents = true; panel.orderOut(nil); shown = false; return }
        let fresh = !shown || panel.alphaValue == 0 && !dock.hidden
        if !shown { panel.alphaValue = 0; panel.orderFrontRegardless(); shown = true; pinSpaces() }
        if full, !pinned { panel.orderOut(nil); shown = false } // 挂不上桌面空间时退回收起
        // 随程序坞藏起时只变透明、不收窗口，再弹出时可以立刻接上
        if dock.hidden { panel.ignoresMouseEvents = true; panel.alphaValue = 0; return }
        if fresh { NSAnimationContext.runAnimationGroup { $0.duration = 0.22; panel.animator().alphaValue = 1 } } else if panel.alphaValue == 0 { panel.alphaValue = 1 } // 跟着程序坞一起淡入
    }

    // MARK: 菜单
    func menuNeedsUpdate(_ m: NSMenu) {
        m.removeAllItems(); let mode = d.string(forKey: "mode") ?? "auto"
        func it(_ t: String, _ a: Selector?, _ r: Any? = nil, on: Bool = false, to: NSMenu? = nil) { let i = NSMenuItem(title: t, action: a, keyEquivalent: ""); i.target = self; i.representedObject = r; i.state = on ? .on : .off; i.isEnabled = a != nil; (to ?? m).addItem(i) }
        func subm(_ t: String) -> NSMenu { let i = NSMenuItem(title: t, action: nil, keyEquivalent: ""), s = NSMenu(); s.autoenablesItems = false; i.submenu = s; m.addItem(i); return s }
        if let w = now { it("\(weather.city)  \(w.text)  \(Int(w.temp.rounded()))°C", nil) }
        if !status.isEmpty { it(status, nil) }
        if !dock.bottom { it("程序坞不在屏幕底部，Clawd 暂时躲起来了", nil) }
        m.addItem(.separator())
        it("跟随真实天气", #selector(setMode), "auto", on: mode == "auto")
        let s = subm("手动选天气"); for (k, t) in Self.scenes { it(t, #selector(setMode), k, on: mode == k, to: s) }
        it("设置城市…", #selector(askCity)); it("使用当前位置", #selector(locate)); it("刷新天气", #selector(refresh))
        m.addItem(.separator())
        let z = subm("Clawd 大小"); for (t, v) in [("小", 2.0), ("中", 3.0), ("大", 4.0)] { it(t, #selector(setU), v, on: d.double(forKey: "u") == v, to: z) }
        let f = subm("特效数量"); for (t, v) in [("少", 0.5), ("标准", 1.0), ("多", 1.8)] { it(t, #selector(setFx), v, on: d.double(forKey: "fx") == v, to: f) }
        it("平时淡化天气", #selector(toggleQuiet), on: d.bool(forKey: "quiet"))
        it("点击程序坞上方时放特效", #selector(toggleClicks), on: d.bool(forKey: "clicks"))
        it("随 Dock 隐藏", #selector(toggleHide), on: d.bool(forKey: "hideWithDock"))
        it("召唤小 Clawd", #selector(mini))
        m.addItem(.separator())
        it("登录时启动", #selector(toggleLogin), on: SMAppService.mainApp.status == .enabled)
        it(paused ? "显示 Clawd" : "隐藏 Clawd", #selector(togglePause)); it("退出", #selector(quit))
    }
    @objc func setMode(_ i: NSMenuItem) { d.set(i.representedObject, forKey: "mode"); push() }
    @objc func setU(_ i: NSMenuItem) { d.set(i.representedObject, forKey: "u"); push() }
    @objc func setFx(_ i: NSMenuItem) { d.set(i.representedObject, forKey: "fx"); push() }
    @objc func toggleClicks() { d.set(!d.bool(forKey: "clicks"), forKey: "clicks") }
    @objc func toggleQuiet() { d.set(!d.bool(forKey: "quiet"), forKey: "quiet"); push() }
    @objc func toggleHide() { d.set(!d.bool(forKey: "hideWithDock"), forKey: "hideWithDock"); layout(force: true) }
    @objc func refresh() { weather.refresh() }
    @objc func locate() { NSApp.activate(ignoringOtherApps: true); weather.useLocation() }
    @objc func mini() { js("Clawd.mini()") }
    @objc func togglePause() { paused.toggle(); applyPause() }
    @objc func quit() { NSApp.terminate(nil) }
    @objc func toggleLogin() {
        do { if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() } }
        catch { let a = NSAlert(); a.messageText = "没能修改登录项"; a.informativeText = error.localizedDescription; NSApp.activate(ignoringOtherApps: true); a.runModal() }
    }
    @objc func askCity() {
        let a = NSAlert(), t = NSTextField(frame: NSRect(x: 0, y: 0, width: 240, height: 24)); a.messageText = "Clawd 该看哪里的天气？"; a.informativeText = "输入城市名，例如 上海、Chicago"
        t.stringValue = d.string(forKey: "city") ?? weather.city; a.accessoryView = t; a.addButton(withTitle: "确定"); a.addButton(withTitle: "取消"); a.window.initialFirstResponder = t
        NSApp.activate(ignoringOtherApps: true); guard a.runModal() == .alertFirstButtonReturn, !t.stringValue.isEmpty else { return }
        let q = t.stringValue
        weather.search(q) { ok in if !ok { let e = NSAlert(); e.messageText = "没找到「\(q)」"; e.informativeText = "换个写法试试，或检查网络。"; NSApp.activate(ignoringOtherApps: true); e.runModal() } }
    }
    static func icon() -> NSImage {
        let i = NSImage(size: NSSize(width: 18, height: 12), flipped: true) { _ in
            NSColor.black.setFill()
            for r in [NSRect(x: 3, y: 1, width: 12, height: 8), NSRect(x: 1, y: 5, width: 16, height: 2), NSRect(x: 4, y: 9, width: 1, height: 2), NSRect(x: 6, y: 9, width: 1, height: 2), NSRect(x: 11, y: 9, width: 1, height: 2), NSRect(x: 13, y: 9, width: 1, height: 2)] { r.fill() }
            NSGraphicsContext.current?.compositingOperation = .clear
            NSRect(x: 5, y: 3, width: 1, height: 2).fill(); NSRect(x: 12, y: 3, width: 1, height: 2).fill(); return true }
        i.isTemplate = true; return i
    }
    /// 调试：CLAWD_SNAPSHOT=路径 时每 2 秒导出一帧画面和位置信息；CLAWD_LOG 只导出文字，每 0.25 秒一次
    func snapshotIfAsked() {
        let env = ProcessInfo.processInfo.environment; guard let p = env["CLAWD_SNAPSHOT"] ?? env["CLAWD_LOG"] else { return }
        add(Timer(timeInterval: env["CLAWD_SNAPSHOT"] == nil ? 0.25 : 2, repeats: true) { _ in
            let r = self.stage.js("JSON.stringify(Clawd.state())")
            let s = "hidden=\(self.dock.hidden) full=\(self.full) pinned=\(self.pinned) visible=\(self.panel.isVisible) alpha=\(self.panel.alphaValue) inDock=\(self.inDock) panel=\(self.panel.frame) dock=\(self.dock) weather=\(String(describing: self.now)) city=\(self.weather.city) status=\(self.status) js=\(r ?? "nil") layer=\(self.stage.layer.status.rawValue) error=\(self.stage.lastError)"
            try? s.write(toFile: p + ".txt", atomically: true, encoding: .utf8)
            if env["CLAWD_SNAPSHOT"] != nil, let i = self.stage.snapshot() { try? NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: p + ".png")) }
        })
    }
}
let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(.accessory); app.delegate = delegate; app.run()
