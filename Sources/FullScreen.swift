import AppKit

/// 判断某块屏幕当前是否处于全屏（不需要任何权限）
enum FullScreen {
    private typealias ConnFn = @convention(c) () -> Int32
    private typealias SpacesFn = @convention(c) (Int32) -> Unmanaged<CFArray>?
    private static let lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
    private static func sym<T>(_ n: String, _ t: T.Type) -> T? { dlsym(lib, n).map { unsafeBitCast($0, to: t) } }
    private static let conn = sym("CGSMainConnectionID", ConnFn.self)
    private static let copySpaces = sym("CGSCopyManagedDisplaySpaces", SpacesFn.self)

    static func displays() -> [[String: Any]] {
        guard let conn, let copySpaces else { return [] }
        return copySpaces(conn())?.takeRetainedValue() as? [[String: Any]] ?? []
    }
    /// 系统全屏和分屏：当前空间类型为 4
    static func space(_ s: NSScreen) -> Bool {
        let all = displays(); guard !all.isEmpty else { return false }
        let id = (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
        let uuid = CGDisplayCreateUUIDFromDisplayID(id).map { CFUUIDCreateString(nil, $0.takeRetainedValue()) as String }
        let d = all.first { $0["Display Identifier"] as? String == uuid } ?? all.first { $0["Display Identifier"] as? String == "Main" }
        return ((d?["Current Space"] as? [String: Any])?["type"] as? NSNumber)?.intValue == 4
    }
    /// 无边框全屏的游戏、播放器：有普通窗口盖住了整块屏幕（连菜单栏一起）
    static func covered(_ s: NSScreen) -> Bool {
        guard let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return false }
        let h = NSScreen.screens.first?.frame.height ?? 0, f = s.frame, r = CGRect(x: f.minX, y: h - f.maxY, width: f.width, height: f.height)
        let me = ProcessInfo.processInfo.processIdentifier
        return l.contains { w in
            guard (w[kCGWindowLayer as String] as? NSNumber)?.intValue == 0, (w[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value != me,
                  (w[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1 > 0.5,
                  let b = w[kCGWindowBounds as String] as? NSDictionary, let c = CGRect(dictionaryRepresentation: b) else { return false }
            return c.insetBy(dx: -1, dy: -1).contains(r)
        }
    }
    private typealias EditFn = @convention(c) (Int32, CFArray, CFArray) -> Void
    private typealias OfFn = @convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?
    private static let addTo = sym("CGSAddWindowsToSpaces", EditFn.self), removeFrom = sym("CGSRemoveWindowsFromSpaces", EditFn.self), spacesOf = sym("CGSCopySpacesForWindows", OfFn.self)
    /// 让窗口出现在所有普通桌面、但不出现在全屏空间。返回是否生效；不生效时退回“全屏就收起”
    static func pinToDesktops(_ w: NSWindow) -> Bool {
        guard let conn, let addTo, let removeFrom, let spacesOf, w.windowNumber > 0, w.isVisible || w.alphaValue == 0 else { return false }
        let all = displays().flatMap { $0["Spaces"] as? [[String: Any]] ?? [] }
        let desk = Set(all.filter { ($0["type"] as? NSNumber)?.intValue == 0 }.compactMap { ($0["id64"] as? NSNumber)?.int64Value }); guard !desk.isEmpty else { return false }
        let id = [NSNumber(value: w.windowNumber)] as CFArray
        func now() -> Set<Int64> { Set((spacesOf(conn(), 7, id)?.takeRetainedValue() as? [NSNumber] ?? []).map(\.int64Value)) }
        let cur = now(); if cur == desk { return true }
        let more = desk.subtracting(cur), less = cur.subtracting(desk)
        if !more.isEmpty { addTo(conn(), id, more.map { NSNumber(value: $0) } as CFArray) }
        if !less.isEmpty { removeFrom(conn(), id, less.map { NSNumber(value: $0) } as CFArray) }
        return now() == desk
    }
    static func active(_ s: NSScreen) -> Bool { space(s) || covered(s) }
}
