#if os(macOS)
    import AppKit
    import os

    nonisolated private let menuBarLog = Logger(subsystem: "com.rileybarabash.altered-shell", category: "menubar")

    /// Owns the menu bar item. Every controller of the strip ends in `apply`.
    final class MenuBar: NSObject {
        private static let storageKey = "menuBarState"
        private var item: NSStatusItem?
        private var strip: MenuBarStrip?

        /// Shows what was showing when the app last quit; nothing at all until a first `apply`.
        func restore() {
            guard let stored = UserDefaults.standard.data(forKey: Self.storageKey) else { return }
            do throws(MenuBarStateError) {
                show(try MenuBarState(json: stored))
            } catch {
                menuBarLog.error("stored state refused: \(error.description, privacy: .public)")
            }
        }

        func apply(_ state: MenuBarState) {
            do {
                UserDefaults.standard.set(try JSONEncoder().encode(state), forKey: Self.storageKey)
            } catch {
                menuBarLog.error("state not saved: \(error.localizedDescription, privacy: .public)")
            }
            show(state)
        }

        #if DEBUG
            static let debugScheme = "altered-debug"

            /// `altered-debug://menubar?state=<json>`, sent by `pnpm menubar`. Debug only: any local
            /// program, or a web page after the browser asks, can open a URL.
            func apply(url: URL) {
                do throws(MenuBarStateError) {
                    let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
                    guard parts?.scheme == Self.debugScheme, parts?.host == "menubar",
                        let json = parts?.queryItems?.first(where: { $0.name == "state" })?.value
                    else { throw .badURL }
                    apply(try MenuBarState(json: Data(json.utf8)))
                } catch {
                    menuBarLog.error("command refused: \(error.description, privacy: .public)")
                }
            }
        #endif

        private func show(_ state: MenuBarState) {
            menuBarLog.info("showing: enabled \(state.enabled), max \(state.maxChars)")
            guard state.enabled else {
                if let item { NSStatusBar.system.removeStatusItem(item) }
                item = nil
                strip = nil
                return
            }
            let strip = strip ?? makeStrip()
            strip?.render(state)
            if let strip { item?.length = strip.width }
        }

        private func makeStrip() -> MenuBarStrip? {
            let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
            item.autosaveName = "strip"
            guard let button = item.button else {
                menuBarLog.error("the status item has no button")
                NSStatusBar.system.removeStatusItem(item)
                return nil
            }
            let strip = MenuBarStrip(frame: button.bounds)
            strip.autoresizingMask = [.width, .height]
            button.addSubview(strip)
            button.target = self
            button.action = #selector(openWindow)
            self.item = item
            self.strip = strip
            return strip
        }

        /// The same path as clicking the Dock icon, so a closed window comes back on the same page.
        @objc private func openWindow() {
            NSWorkspace.shared.openApplication(
                at: Bundle.main.bundleURL, configuration: NSWorkspace.OpenConfiguration()
            ) { _, error in
                guard let error else { return }
                menuBarLog.error("window not opened: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    /// The square and the text. Core Animation runs the marquee outside this process, so a moving
    /// strip costs the app no timer and no redraw.
    final class MenuBarStrip: NSView {
        private static let iconSide: CGFloat = 16
        private static let gap: CGFloat = 6
        private static let margin: CGFloat = 4
        private static let font = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        /// One character slot, rounded up to whole Retina pixels so every step lands crisp.
        private static let cell =
            (("0" as NSString).size(withAttributes: [.font: font]).width * 2).rounded(.up) / 2
        private static let textX = margin + iconSide + gap

        private let icon = CALayer()
        private let viewport = CALayer()
        private let track = CALayer()
        private var state: MenuBarState?

        override init(frame: NSRect) {
            super.init(frame: frame)
            wantsLayer = true
            viewport.masksToBounds = true
            viewport.addSublayer(track)
            layer?.addSublayer(icon)
            layer?.addSublayer(viewport)
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("not made from a nib") }

        /// How many character slots are showing.
        private var slots: Int {
            guard let state else { return 0 }
            return min(state.content.text.count, state.maxChars)
        }

        var width: CGFloat {
            let text = slots == 0 ? 0 : Self.gap + CGFloat(slots) * Self.cell
            return 2 * Self.margin + Self.iconSide + text
        }

        func render(_ state: MenuBarState) {
            self.state = state
            setAccessibilityLabel(state.content.text)
            rebuild()
        }

        //  Clicks belong to the status item's button underneath.
        override func hitTest(_ point: NSPoint) -> NSView? { nil }

        override func layout() {
            super.layout()
            place()
        }

        //  The menu bar turns light or dark with the wallpaper; follow it.
        override func viewDidChangeEffectiveAppearance() {
            super.viewDidChangeEffectiveAppearance()
            rebuild()
        }

        override func viewDidChangeBackingProperties() {
            super.viewDidChangeBackingProperties()
            rebuild()
        }

        private func place() {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            let y = ((bounds.height - Self.iconSide) / 2).rounded()
            icon.frame = CGRect(x: Self.margin, y: y, width: Self.iconSide, height: Self.iconSide)
            viewport.frame = CGRect(
                x: Self.textX, y: y, width: CGFloat(slots) * Self.cell, height: Self.iconSide)
            CATransaction.commit()
        }

        private func rebuild() {
            guard let state else { return }
            let dark = effectiveAppearance.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            let color = dark ? NSColor.white : NSColor.black

            CATransaction.begin()
            CATransaction.setDisableActions(true)
            icon.backgroundColor = color.cgColor
            track.removeAllAnimations()
            track.sublayers = nil
            switch state.content {
            case .fixed(let text):
                let fits = text.count <= state.maxChars
                addCopy(of: fits ? text : text.prefix(state.maxChars - 1) + "…", at: 0, color: color)
            case .marquee(let marquee):
                let ring = marquee.text + marquee.separator
                //  The text is at least as wide as the slots, so two copies always fill them.
                addCopy(of: ring, at: 0, color: color)
                addCopy(of: ring, at: CGFloat(ring.count) * Self.cell, color: color)
                if !ring.isEmpty { track.add(Self.animation(marquee, steps: ring.count), forKey: "marquee") }
            }
            CATransaction.commit()
            place()
        }

        private func addCopy(of text: String, at x: CGFloat, color: NSColor) {
            let size = CGSize(width: CGFloat(text.count) * Self.cell, height: Self.iconSide)
            let scale = window?.backingScaleFactor ?? 2
            guard size.width > 0 else { return }
            guard
                let context = CGContext(
                    data: nil, width: Int((size.width * scale).rounded(.up)),
                    height: Int(size.height * scale), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else {
                menuBarLog.error("no bitmap for \(text.count) characters")
                return
            }
            context.scaleBy(x: scale, y: scale)
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
            //  Capitals are centred on the square, one character per slot.
            let y = (Self.iconSide - Self.font.capHeight) / 2 + Self.font.descender
            for (index, character) in text.enumerated() {
                (String(character) as NSString).draw(
                    at: CGPoint(x: CGFloat(index) * Self.cell, y: y),
                    withAttributes: [.font: Self.font, .foregroundColor: color])
            }
            NSGraphicsContext.restoreGraphicsState()

            let copy = CALayer()
            copy.frame = CGRect(origin: CGPoint(x: x, y: 0), size: size)
            copy.contentsScale = scale
            copy.contents = context.makeImage()
            track.addSublayer(copy)
        }

        /// One pass: hold for the pause, then move one whole ring left, which looks the same as
        /// the start. Linear throughout; `step` takes the same path one slot at a time.
        private static func animation(_ marquee: Marquee, steps: Int) -> CAAnimation {
            let step = 1 / (MenuBarState.charactersPerSecond * marquee.speed)
            let duration = marquee.pause + Double(steps) * step
            let animation = CAKeyframeAnimation(keyPath: "transform.translation.x")
            switch marquee.motion {
            case .smooth:
                animation.calculationMode = .linear
                animation.values = [0, 0, -CGFloat(steps) * cell]
                animation.keyTimes = [0, NSNumber(value: marquee.pause / duration), 1]
            case .step:
                //  Discrete keyframes: each value holds until the next time, so one more time than
                //  values. The first holds through the pause as well as its own step.
                animation.calculationMode = .discrete
                animation.values = (0..<steps).map { -CGFloat($0) * cell }
                animation.keyTimes =
                    [0] + (1...steps).map { NSNumber(value: (marquee.pause + Double($0) * step) / duration) }
            }
            animation.duration = duration
            animation.repeatCount = .infinity
            animation.isRemovedOnCompletion = false
            return animation
        }
    }

    extension MenuBarContent {
        fileprivate var text: String {
            switch self {
            case .fixed(let text): text
            case .marquee(let marquee): marquee.text
            }
        }
    }
#endif
