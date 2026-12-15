#if os(macOS)
    import AppKit
    import Carbon.HIToolbox
    import os

    nonisolated private let summonLog = Logger(subsystem: "com.rileybarabash.altered-shell", category: "summon")

    /// Option-Space from anywhere: brings the editor to the front ready to type, and pressed again
    /// hides it, which gives the keyboard back to the app that had it.
    ///
    /// Carbon's hot keys are the only public way to take a system-wide shortcut without the
    /// Accessibility permission, and they work inside the App Sandbox.
    final class Summon {
        private var hotKey: EventHotKeyRef?

        func start() {
            var pressed = EventTypeSpec(
                eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            let handled = InstallEventHandler(
                GetApplicationEventTarget(),
                { _, _, _ in
                    //  Carbon delivers application events on the main thread.
                    MainActor.assumeIsolated { Summon.toggle() }
                    return noErr
                }, 1, &pressed, nil, nil)
            guard handled == noErr else {
                summonLog.error("no hot key handler: \(handled)")
                return
            }

            let id = EventHotKeyID(signature: OSType(0x414C_5452), id: 1)  //  "ALTR"
            let registered = RegisterEventHotKey(
                UInt32(kVK_Space), UInt32(optionKey), id, GetApplicationEventTarget(), 0, &hotKey)
            if registered == noErr {
                summonLog.info("Option-Space registered")
            } else {
                summonLog.error("Option-Space refused: \(registered)")
            }
        }

        private static func toggle() {
            let inFront = NSApp.isActive && NSApp.keyWindow?.isVisible == true
            summonLog.info("\(inFront ? "hiding" : "showing", privacy: .public)")
            if inFront { hide() } else { show() }
        }

        static func hide() { NSApp.hide(nil) }

        /// The same path as clicking the Dock icon, so a closed window comes back on the same page.
        static func show() {
            NSWorkspace.shared.openApplication(
                at: Bundle.main.bundleURL, configuration: NSWorkspace.OpenConfiguration()
            ) { _, error in
                guard let error else { return }
                summonLog.error("window not opened: \(error.localizedDescription, privacy: .public)")
            }
        }
    }
#endif
