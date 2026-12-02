#if os(macOS)
    import Foundation

    /// Everything the menu bar strip shows, as one whole document: whoever controls the strip (the
    /// pnpm command now; the web app or a server later) sends all of it, so applying the latest one
    /// is always enough.
    struct MenuBarState: Codable, Equatable {
        var enabled: Bool
        /// The widest the strip gets, in characters; shorter text makes it narrower.
        var maxChars: Int
        var content: MenuBarContent
    }

    /// `{ "type": "static", ... }` or `{ "type": "marquee", ... }`.
    enum MenuBarContent: Equatable {
        case fixed(text: String)
        case marquee(Marquee)
    }

    struct Marquee: Codable, Equatable {
        enum Motion: String, Codable {
            /// A continuous scroll.
            case smooth
            /// The character slots stay put and their contents shift by one, with no in-between.
            case step
        }

        var text: String
        var motion: Motion
        /// Multiplies the base rate of `MenuBarState.charactersPerSecond`.
        var speed: Double
        /// Seconds at the original position before each pass; 0 scrolls without stopping.
        var pause: Double
        /// Sits between the end of the text and its next copy.
        var separator: String
    }

    enum MenuBarStateError: Error, CustomStringConvertible {
        case badURL
        case malformed(String)
        case outOfRange(String)

        var description: String {
            switch self {
            case .badURL: "the URL is not <scheme>://menubar?state=<json>"
            case .malformed(let reason): "the state is not valid: \(reason)"
            case .outOfRange(let reason): "the state is out of range: \(reason)"
            }
        }
    }

    extension MenuBarState {
        static let charactersPerSecond = 4.0

        /// Decodes and checks a document from outside; nothing that fails here reaches the strip.
        init(json: Data) throws(MenuBarStateError) {
            do {
                self = try JSONDecoder().decode(MenuBarState.self, from: json)
            } catch {
                throw .malformed(String(describing: error))
            }
            try check()
        }

        private func check() throws(MenuBarStateError) {
            guard (1...64).contains(maxChars) else { throw .outOfRange("maxChars must be 1 to 64") }
            switch content {
            case .fixed(let text):
                try Self.check(text, named: "text", limit: 500)
            case .marquee(let marquee):
                try Self.check(marquee.text, named: "text", limit: 500)
                try Self.check(marquee.separator, named: "separator", limit: 64)
                guard (0.1...20).contains(marquee.speed) else {
                    throw .outOfRange("speed must be 0.1 to 20")
                }
                guard (0...3600).contains(marquee.pause) else {
                    throw .outOfRange("pause must be 0 to 3600")
                }
            }
        }

        /// The byte cap bounds a single "character" piled high with combining marks.
        private static func check(
            _ value: String, named name: String, limit: Int
        ) throws(MenuBarStateError) {
            guard value.count <= limit, value.utf8.count <= limit * 8 else {
                throw .outOfRange("\(name) must be at most \(limit) characters")
            }
            guard !value.unicodeScalars.contains(where: { $0.properties.generalCategory == .control })
            else { throw .outOfRange("\(name) must not contain control characters") }
        }
    }

    extension MenuBarContent: Codable {
        private enum Kind: String, Codable {
            case `static`
            case marquee
        }

        private enum Keys: String, CodingKey {
            case type
            case text
        }

        init(from decoder: any Decoder) throws {
            let container = try decoder.container(keyedBy: Keys.self)
            switch try container.decode(Kind.self, forKey: .type) {
            case .static: self = .fixed(text: try container.decode(String.self, forKey: .text))
            case .marquee: self = .marquee(try Marquee(from: decoder))
            }
        }

        func encode(to encoder: any Encoder) throws {
            var container = encoder.container(keyedBy: Keys.self)
            switch self {
            case .fixed(let text):
                try container.encode(Kind.static, forKey: .type)
                try container.encode(text, forKey: .text)
            case .marquee(let marquee):
                try container.encode(Kind.marquee, forKey: .type)
                try marquee.encode(to: encoder)
            }
        }
    }
#endif
