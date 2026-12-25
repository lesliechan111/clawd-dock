import AppKit
import AVFoundation
import JavaScriptCore

/// 舞台：在 JavaScriptCore 里跑动画脚本，自己画好每一帧，再交给视频层显示。
/// 为什么不用网页或普通图层：台前调度移动窗口的那半秒里，系统会扣住它们的画面不更新，只有视频层照常刷新（实测 Metal、IOSurface、WebGL 等都会冻住）
final class Stage {
    let view = NSView(), layer = AVSampleBufferDisplayLayer()
    var onMessage: (([String: Any]) -> Void)?
    private var ctx: JSContext!, tickFn: JSValue!, fireFn: JSValue!, leftFn: JSValue!
    private static let capacity = 1 << 16
    private let cmd = UnsafeMutablePointer<Double>.allocate(capacity: capacity)
    static let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
    static let info = CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue

    init(_ dir: URL) {
        view.wantsLayer = true; view.layer!.addSublayer(layer)
        layer.videoGravity = .resize; layer.isOpaque = false; layer.backgroundColor = nil
        layer.preventsDisplaySleepDuringVideoPlayback = false // 它不是真的在放视频，不能拦着屏幕休眠
        layer.actions = ["bounds": NSNull(), "position": NSNull(), "contents": NSNull()]
        ctx = JSContext(); ctx.exceptionHandler = { [weak self] _, e in self?.failed(e?.toString() ?? "?", e?.objectForKeyedSubscript("stack")?.toString() ?? "") }
        let mem = JSObjectMakeTypedArrayWithBytesNoCopy(ctx.jsGlobalContextRef, kJSTypedArrayTypeFloat64Array, cmd, Self.capacity * 8, { _, _ in }, nil, nil)
        ctx.setObject(JSValue(jsValueRef: mem, in: ctx), forKeyedSubscript: "CMD" as NSString)
        let exec: @convention(block) (Int) -> Void = { [weak self] n in self?.exec(n) }
        let post: @convention(block) (JSValue) -> Void = { [weak self] v in let o = v.toDictionary() as? [String: Any] ?? [:]; DispatchQueue.main.async { self?.onMessage?(o) } }
        let raf: @convention(block) () -> Void = { [weak self] in self?.start() }
        let timer: @convention(block) (Int, Double) -> Void = { [weak self] id, ms in
            let t = Timer(timeInterval: ms / 1000, repeats: false) { _ in _ = self?.fireFn.call(withArguments: [id]) }; t.tolerance = 0.004; RunLoop.main.add(t, forMode: .common) }
        for (k, f) in [("__exec", exec as Any), ("__post", post as Any), ("__raf", raf as Any), ("__timer", timer as Any)] { ctx.setObject(f, forKeyedSubscript: k as NSString) }
        for f in ["canvas.js", "art.js", "engine.js"] {
            let u = dir.appendingPathComponent(f); guard let s = try? String(contentsOf: u, encoding: .utf8) else { NSLog("Clawd: 读不到 %@", f); continue }
            ctx.evaluateScript(s, withSourceURL: u)
            if f == "canvas.js" { tickFn = ctx.objectForKeyedSubscript("__tick"); fireFn = ctx.objectForKeyedSubscript("__fire"); leftFn = ctx.objectForKeyedSubscript("__left") }
        }
    }
    @discardableResult func js(_ s: String) -> String? { ctx.evaluateScript(s)?.toString() }

    private(set) var lastError = ""
    /// 一帧出错不该让它从此不动：记下来，稍后接着跑
    private func failed(_ m: String, _ stack: String) {
        let first = lastError.isEmpty; lastError = m + " " + stack; if first { NSLog("Clawd: %@", lastError) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in _ = self?.ctx.evaluateScript("globalThis.Clawd?.wake?.()") }
    }

    // MARK: 节拍
    private var link: CADisplayLink?, guardTimer: Timer?, lastTick = 0.0
    private func start() {
        if link == nil, let s = view.window?.screen ?? NSScreen.screens.first { // 跟着屏幕而不是窗口：窗口透明或不在当前空间时也不会停摆
            let l = s.displayLink(target: self, selector: #selector(beat)); l.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 120, preferred: 120); l.add(to: .main, forMode: .common); link = l }
        link?.isPaused = false
        if guardTimer == nil { // 系统忙着做窗口动画时节拍可能迟到，由定时器补上
            let t = Timer(timeInterval: 1 / 30, repeats: true) { [weak self] _ in if let s = self, CACurrentMediaTime() - s.lastTick > 0.03 { s.beat() } }; guardTimer = t; RunLoop.main.add(t, forMode: .common) }
    }
    func screenChanged() { link?.invalidate(); link = nil; if guardTimer != nil { start() } }
    @objc private func beat() {
        lastTick = CACurrentMediaTime()
        let more = tickFn.call(withArguments: [lastTick * 1000])?.toBool() ?? false; present()
        if !more { link?.isPaused = true; guardTimer?.invalidate(); guardTimer = nil }
    }

    // MARK: 画布
    private final class Surface { var c: CGContext?, w = 0, h = 0, image: CGImage? }
    private var surfaces: [Int: Surface] = [:], pool: CVPixelBufferPool?, buffer: CVPixelBuffer?, poolSize = (0, 0), format: CMVideoFormatDescription?
    private(set) var shown: CVPixelBuffer?

    /// 屏幕那块画布每帧换一张新的缓冲，画完直接上屏，不用再拷贝
    private func begin(_ s: Surface) {
        guard buffer == nil, s.w > 0, s.h > 0 else { return }
        if pool == nil || poolSize != (s.w, s.h) {
            let a: [CFString: Any] = [kCVPixelBufferWidthKey: s.w, kCVPixelBufferHeightKey: s.h, kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA, kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary, kCVPixelBufferCGBitmapContextCompatibilityKey: true]
            pool = nil; CVPixelBufferPoolCreate(nil, nil, a as CFDictionary, &pool); poolSize = (s.w, s.h); format = nil }
        var b: CVPixelBuffer?; guard let pool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &b) == 0, let b else { return }
        for (k, v) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2 as CFTypeRef), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_sRGB), (kCVImageBufferCGColorSpaceKey, Self.srgb), (kCVImageBufferAlphaChannelModeKey, kCVImageBufferAlphaChannelMode_PremultipliedAlpha)] { CVBufferSetAttachment(b, k, v, .shouldPropagate) }
        CVPixelBufferLockBaseAddress(b, [])
        s.c = CGContext(data: CVPixelBufferGetBaseAddress(b), width: s.w, height: s.h, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: Self.srgb, bitmapInfo: Self.info); prepare(s); buffer = b
    }
    private func prepare(_ s: Surface) { guard let c = s.c else { return }; c.translateBy(x: 0, y: CGFloat(s.h)); c.scaleBy(x: 1, y: -1); c.setLineJoin(.miter); c.setMiterLimit(10); c.saveGState() }
    private func present() {
        guard let b = buffer, let s = surfaces[0] else { return }
        s.c = nil; buffer = nil; CVPixelBufferUnlockBaseAddress(b, []); shown = b
        let k: CGFloat = max(2, view.window?.backingScaleFactor ?? 2), f = CGRect(x: leftFn.call(withArguments: [])?.toDouble() ?? 0, y: 0, width: CGFloat(s.w) / k, height: CGFloat(s.h) / k)
        if layer.frame != f { CATransaction.begin(); CATransaction.setDisableActions(true); layer.frame = f; CATransaction.commit() }
        if format == nil { CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: b, formatDescriptionOut: &format) }
        var t = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()), decodeTimeStamp: .invalid), sb: CMSampleBuffer?
        guard let format, CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: b, formatDescription: format, sampleTiming: &t, sampleBufferOut: &sb) == 0, let sb else { return }
        if let a = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: true) as? [NSMutableDictionary] { a.first?[kCMSampleAttachmentKey_DisplayImmediately] = true }
        if layer.status == .failed || layer.requiresFlushToResumeDecoding { layer.flush() } // 睡眠唤醒后要先清一次
        layer.enqueue(sb)
    }
    /// 最近一帧，调试导出用
    func snapshot() -> CGImage? {
        guard let b = shown else { return nil }; CVPixelBufferLockBaseAddress(b, .readOnly); defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
        return CGContext(data: CVPixelBufferGetBaseAddress(b), width: CVPixelBufferGetWidth(b), height: CVPixelBufferGetHeight(b), bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: Self.srgb, bitmapInfo: Self.info)?.makeImage()
    }

    /// 圆形渐变，只画在 1:1 的离屏小画布上。系统自带的渐变会掺抖动噪点，雾放大 8 倍后就花了
    private func glow(_ s: Surface, _ r: CGRect, _ cx: CGFloat, _ cy: CGFloat, _ rad: CGFloat, _ rgb: Int, _ a0: CGFloat, _ a1: CGFloat, _ out: Bool) {
        guard let c = s.c, let base = c.data?.assumingMemoryBound(to: UInt8.self), rad > 0 else { return }
        let x0 = max(0, Int(r.minX.rounded())), x1 = min(s.w, Int(r.maxX.rounded())), y0 = max(0, Int(r.minY.rounded())), y1 = min(s.h, Int(r.maxY.rounded())); guard x0 < x1, y0 < y1 else { return }
        let col = [Float(rgb & 255), Float(rgb >> 8 & 255), Float(rgb >> 16 & 255), 255], X = Float(cx), Y = Float(cy), R = Float(rad), A = Float(a0), B = Float(a1)
        for y in y0..<y1 { var p = base + y * c.bytesPerRow + x0 * 4; let dy = Float(y) + 0.5 - Y
            for x in x0..<x1 { let dx = Float(x) + 0.5 - X, a = A + (B - A) * min(1, (dx * dx + dy * dy).squareRoot() / R)
                for k in 0..<4 { p[k] = UInt8(min(255, max(0, Float(p[k]) * (1 - a) + (out ? 0 : col[k] * a) + 0.5))) }; p += 4 } }
    }
    private var cur: Surface?
    private func exec(_ n: Int) {
        var i = 0; func next() -> CGFloat { i += 1; return CGFloat(cmd[i - 1]) }
        func rect() -> CGRect { let x = next(), y = next(), w = next(), h = next(); return CGRect(x: x, y: y, width: w, height: h) }
        func paint(_ v: CGFloat, _ a: CGFloat) -> CGColor { let c = Int(v); return CGColor(colorSpace: Self.srgb, components: [CGFloat(c >> 16 & 255) / 255, CGFloat(c >> 8 & 255) / 255, CGFloat(c & 255) / 255, a])! }
        while i < n {
            let op = Int(next()); let s = cur, c = s?.c; if op >= 3, op <= 7 { s?.image = nil }
            switch op {
            case 1: let id = Int(next()); cur = surfaces[id]; if id == 0, let s = cur { begin(s) }
            case 2: let m = CGAffineTransform(a: next(), b: next(), c: next(), d: next(), tx: next(), ty: next()); c?.restoreGState(); c?.saveGState(); c?.concatenate(m)
            case 3: let r = rect(); c?.clear(r)
            case 4: let r = rect(), v = next(), a = next(), out = next() == 1; c?.setBlendMode(out ? .destinationOut : .normal); c?.setAlpha(1); c?.setFillColor(paint(v, a)); c?.fill(r)
            case 5: let r = rect(), a = next(), out = next() == 1, x = next(), y = next(), rad = next(), k = Int(next()); var st: [(CGFloat, Int, CGFloat)] = []
                for _ in 0..<k { let o = next(), v = Int(next()); st.append((o, v, next())) }
                if let s, st.count == 2 { glow(s, r, x, y, rad, st[0].1, st[0].2 * a, st[1].2 * a, out) }
            case 6: let src = surfaces[Int(next())], r = rect(), a = next(), smooth = next() == 1, out = next() == 1
                guard let c, let src else { break }; if src.image == nil { src.image = src.c?.makeImage() }; guard let im = src.image else { break }
                c.saveGState(); c.setBlendMode(out ? .destinationOut : .normal); c.setAlpha(a); c.interpolationQuality = smooth ? .low : .none
                c.translateBy(x: r.minX, y: r.maxY); c.scaleBy(x: 1, y: -1); c.draw(im, in: CGRect(origin: .zero, size: r.size)); c.restoreGState()
            case 7: let v = next(), a = next(), w = next(), k = Int(next()); var ps: [CGPoint] = []; for _ in 0..<k { let x = next(); ps.append(CGPoint(x: x, y: next())) }
                c?.setBlendMode(.normal); c?.setAlpha(1); c?.setStrokeColor(paint(v, a)); c?.setLineWidth(w); c?.beginPath(); c?.addLines(between: ps); c?.strokePath()
            case 8: let id = Int(next()), w = Int(next()), h = Int(next()), s = surfaces[id] ?? Surface(); surfaces[id] = s; s.w = w; s.h = h; s.image = nil; s.c = nil; cur = nil
                if id == 0 { if let b = buffer { CVPixelBufferUnlockBaseAddress(b, []); buffer = nil } }
                else if w > 0, h > 0 { s.c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: Self.srgb, bitmapInfo: Self.info); prepare(s) }
            default: NSLog("Clawd: 未知绘图指令 %d", op); return
            }
        }
    }
}
