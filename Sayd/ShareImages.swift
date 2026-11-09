import SwiftUI
import AppKit

// Share images (Yves, 9 Nov 2026). One window shares any of Sayd's moments as an image:
// your week, your week in brief, a streak, a level, a word milestone, your year, the founding member card
// and an opened gift. The default design is "the Sayd style": a pattern background (Spoken rings, Rings,
// Said or plain Evergreen) with a light card on top, the line set as word blocks with the filler words
// Sayd took out struck between them, stat cards, and "Made with Sayd · getsayd.xyz" in the card's footer.
// Paper, Big number and Receipt are other designs people can switch to. Four sizes: Square, Portrait,
// Story and Wide. Images show numbers, never what you said (Week in brief shows its summary, and its
// to-dos only when you add them).

// MARK: - Choices

enum SharePlace: String, CaseIterable, Identifiable {
    case week, brief, streak, level, words, year, founder, gift
    var id: String { rawValue }
    var title: String {
        switch self {
        case .week: return "Your week"
        case .brief: return "Week in brief"
        case .streak: return "Streak"
        case .level: return "Level"
        case .words: return "Words"
        case .year: return "Your year"
        case .founder: return "Founding member"
        case .gift: return "Your gift"
        }
    }
    var icon: String {
        switch self {
        case .week: return "hi-calendar"
        case .brief: return "hi-note"
        case .streak: return "hi-fire"
        case .level: return "hi-crown"
        case .words: return "hi-text"
        case .year: return "hi-trend"
        case .founder: return "hi-award"
        case .gift: return "hi-gift"
        }
    }
    /// One line under the name in the What menu: what the image shows.
    var detail: String {
        switch self {
        case .week: return "Words, speed and fillers this week"
        case .brief: return "Your week's summary, in short"
        case .streak: return "Days in a row"
        case .level: return "Your level and XP"
        case .words: return "Every word, all time"
        case .year: return "The year in words"
        case .founder: return "Your founding member card"
        case .gift: return "The gift you opened"
        }
    }
}

enum ShareDesign: String, CaseIterable, Identifiable {
    case sayd, paper, big, receipt
    var id: String { rawValue }
    var title: String {
        switch self {
        case .sayd: return "Sayd"
        case .paper: return "Paper"
        case .big: return "Big number"
        case .receipt: return "Receipt"
        }
    }
    /// The name under its picture in the Look row.
    var short: String { self == .big ? "Big" : title }
    var icon: String {
        switch self {
        case .sayd: return "hi-sparkles"
        case .paper: return "hi-dictionary"
        case .big: return "hi-target"
        case .receipt: return "hi-note"
        }
    }
}

enum ShareBackground: String, CaseIterable, Identifiable {
    case spoken, rings, said, evergreen
    var id: String { rawValue }
    var title: String {
        switch self {
        case .spoken: return "Spoken rings"
        case .rings: return "Rings"
        case .said: return "Said"
        case .evergreen: return "Evergreen"
        }
    }
    /// The name under its swatch in the Style row.
    var short: String {
        switch self {
        case .spoken: return "Spoken"
        case .rings: return "Rings"
        case .said: return "Said"
        case .evergreen: return "Plain"
        }
    }
}

enum ShareSize: String, CaseIterable, Identifiable {
    case square, portrait, story, wide
    var id: String { rawValue }
    var title: String {
        switch self {
        case .square: return "Square"
        case .portrait: return "Portrait"
        case .story: return "Story"
        case .wide: return "Wide"
        }
    }
    var pixels: CGSize {
        switch self {
        case .square: return CGSize(width: 1080, height: 1080)
        case .portrait: return CGSize(width: 1080, height: 1350)
        case .story: return CGSize(width: 1080, height: 1920)
        case .wide: return CGSize(width: 1200, height: 630)
        }
    }
    var hint: String {
        switch self {
        case .square: return "1080 × 1080, feeds and chats"
        case .portrait: return "1080 × 1350, Instagram, LinkedIn, X"
        case .story: return "1080 × 1920, Stories and WhatsApp Status"
        case .wide: return "1200 × 630, LinkedIn and X links"
        }
    }

    /// Sizes for the card layout, in image pixels (from the approved mockups).
    struct Metrics {
        let margin, radius, pad, logo, kicker, type, gap, statGap, statPadV, statPadH, statValue, statLabel, foot, seal: CGFloat
        var cardTop: CGFloat? = nil
    }
    var m: Metrics {
        switch self {
        case .square: return Metrics(margin: 80, radius: 40, pad: 56, logo: 40, kicker: 24, type: 80, gap: 48, statGap: 14, statPadV: 20, statPadH: 24, statValue: 38, statLabel: 22, foot: 22, seal: 250)
        case .portrait: return Metrics(margin: 96, radius: 44, pad: 64, logo: 44, kicker: 26, type: 96, gap: 64, statGap: 16, statPadV: 24, statPadH: 28, statValue: 44, statLabel: 24, foot: 24, seal: 320)
        case .story: return Metrics(margin: 84, radius: 48, pad: 68, logo: 46, kicker: 27, type: 104, gap: 80, statGap: 18, statPadV: 28, statPadH: 30, statValue: 48, statLabel: 26, foot: 25, seal: 360, cardTop: 250)
        case .wide: return Metrics(margin: 36, radius: 32, pad: 40, logo: 32, kicker: 19, type: 50, gap: 24, statGap: 12, statPadV: 14, statPadH: 18, statValue: 28, statLabel: 17, foot: 17, seal: 190)
        }
    }
}

// MARK: - What an image says

@MainActor
struct ShareContent {
    enum Token: Hashable { case word(String), hero(String), filler(String) }

    var kicker: String
    var tokens: [Token]
    var hero: String
    var heroLabel: String
    var stats: [(String, String)] = []
    var body: String? = nil
    var chips: [String] = []
    var todos: [String] = []
    var founder: (seat: Int, total: Int, name: String, since: String)? = nil

    /// The line as Sayd would write it, without the fillers.
    var title: String {
        tokens.compactMap { t -> String? in
            switch t { case .word(let w), .hero(let w): return w; case .filler: return nil }
        }.joined(separator: " ")
    }

    /// "{O} I saved {P} *2h* *40m* this week": {O} opens the sentence ("so"), {P} is a pause before
    /// what matters ("um"). Both come from the person's own most-used fillers when there are any.
    static func line(_ template: String, opener: String, pause: String) -> [Token] {
        template.split(separator: " ").map(String.init).map { w in
            if w == "{O}" { return .filler(opener) }
            if w == "{P}" { return .filler(pause) }
            if w.hasPrefix("*") { return .hero(w.replacingOccurrences(of: "*", with: "")) }
            return .word(w)
        }
    }

    static func fillers(_ stats: Stats) -> (opener: String, pause: String) {
        let mine = (stats.topFillers(0) + stats.topFillers(1)).map(\.word)
        let opener = mine.first { ["so", "basically", "actually"].contains($0) } ?? "so"
        let pause = mine.first { ["um", "uh", "erm", "like"].contains($0) } ?? "um"
        return (opener, pause)
    }

    static var firstName: String {
        let name = Account.shared.user?.name.split(separator: " ").first.map(String.init) ?? ""
        return name.isEmpty ? "My" : "\(name)’s"
    }

    static func range(_ days: [Date]) -> String {
        guard let first = days.first, let last = days.last else { return "" }
        let f = DateFormatter(); f.dateFormat = "d"
        let m = DateFormatter(); m.dateFormat = "d MMM"
        return "\(f.string(from: first)) to \(m.string(from: last))"
    }

    // MARK: Places

    static func week(_ stats: Stats, weeksAgo: Int) -> ShareContent {
        let w = stats.summary(weeksAgo), before = stats.summary(weeksAgo + 1)
        let (o, p) = fillers(stats)
        let saved = HomeScreen.duration(w.savedMinutes).split(separator: " ").map { "*\($0)*" }.joined(separator: " ")
        var stats4: [(String, String)] = [(shortNumber(w.words), "words spoken"),
                                          ("\(w.pace) wpm", w.pace >= 80 ? "about \(max(2, w.pace / 40))× my typing" : "talking speed"),
                                          ("\(stats.streak) \(stats.streak == 1 ? "day" : "days")", "streak")]
        if before.fillersPerMinute > 0, w.fillersPerMinute < before.fillersPerMinute {
            stats4.append(("\(Int((before.fillersPerMinute - w.fillersPerMinute) / before.fillersPerMinute * 100))%", "fewer fillers"))
        } else {
            stats4.append(("\(w.apps)", w.apps == 1 ? "app" : "apps"))
        }
        return ShareContent(kicker: "\(firstName) week · \(range(stats.week(weeksAgo)))",
                            tokens: line("{O} I saved {P} \(saved) \(weeksAgo == 0 ? "this" : "that") week by talking", opener: o, pause: p),
                            hero: HomeScreen.duration(w.savedMinutes), heroLabel: "saved by talking",
                            stats: stats4)
    }

    static func brief(_ s: WeekSummary, stats: Stats, weeksAgo: Int, todos: Bool) -> ShareContent {
        let (o, p) = fillers(stats)
        return ShareContent(kicker: "\(firstName) week in brief · \(range(stats.week(weeksAgo)))",
                            tokens: line("{O} This was my week, {P} summed up", opener: o, pause: p),
                            hero: "\(s.dictations)", heroLabel: "dictations, summed up by Sayd",
                            body: s.summary, chips: Array(s.topics.prefix(4)), todos: todos ? Array(s.todos.prefix(3)) : [])
    }

    static func streak(_ stats: Stats) -> ShareContent {
        let days = max(stats.streak, 1)
        let (o, p) = fillers(stats)
        let month = stats.history.filter { Calendar.current.isDate($0.date, equalTo: Date(), toGranularity: .month) }
            .reduce(0) { $0 + Stats.words($1.cleaned) }
        return ShareContent(kicker: "\(firstName) streak",
                            tokens: line("{O} *\(days)* \(days == 1 ? "day" : "days") in a row of {P} talking instead of typing", opener: o, pause: p),
                            hero: "\(days)", heroLabel: days == 1 ? "day streak" : "day streak",
                            stats: [("\(stats.bestStreak) days", "best streak"), (shortNumber(month), "words this month"),
                                    ("Level \(stats.level)", stats.levelTitle)])
    }

    static func level(_ stats: Stats) -> ShareContent {
        let (o, p) = fillers(stats)
        let titleWords = stats.levelTitle.split(separator: " ").joined(separator: " ")
        return ShareContent(kicker: "\(firstName) new level",
                            tokens: line("{O} I just hit Level *\(stats.level)*, {P} \(titleWords)", opener: o, pause: p),
                            hero: "\(stats.level)", heroLabel: stats.levelTitle,
                            stats: [(shortNumber(stats.xp), "XP earned"), ("\(stats.badges.filter(\.earned).count)", "badges"),
                                    ("\(stats.summary(0).pace) wpm", "talking speed")])
    }

    /// Hours saved and days talked across everything in `entries`.
    private static func totals(_ entries: [HistoryEntry]) -> (words: Int, savedHours: Int, days: Int, topApp: String?) {
        var words = 0, speak = 0.0
        for e in entries {
            let n = Stats.words(e.cleaned)
            words += n
            speak += (e.speakSeconds ?? Double(n) / 2.5) / 60
        }
        let saved = max(0, Double(words) / 40 - speak) / 60
        let days = Set(entries.map { Calendar.current.startOfDay(for: $0.date) }).count
        let apps = Dictionary(grouping: entries.compactMap(\.appName), by: { $0 }).max { $0.value.count < $1.value.count }?.key
        return (words, Int(saved.rounded()), days, apps)
    }

    /// Big numbers in short (Yves, 9 Nov 2026): 1.2M for millions, 125K from a hundred thousand, otherwise in full.
    static func shortNumber(_ n: Int) -> String {
        if n >= 1_000_000 {
            let m = Double(n) / 1_000_000
            return m >= 10 || n % 1_000_000 == 0 ? "\(Int(m))M" : String(format: "%.1fM", m)
        }
        if n >= 100_000 { return "\(n / 1000)K" }
        return n.formatted()
    }

    static func words(_ stats: Stats) -> ShareContent {
        let t = totals(stats.history)
        let marks = [1_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000]
        let reached = marks.last { $0 <= t.words } ?? t.words
        let (o, p) = fillers(stats)
        var s: [(String, String)] = [("\(t.savedHours)h", "saved"), ("\(t.days) days", "of talking")]
        if let app = t.topApp { s.append((app, "where I talk most")) }
        return ShareContent(kicker: "\(firstName) milestone",
                            tokens: line("{O} That’s *\(shortNumber(reached))* words I said, {P} not typed", opener: o, pause: p),
                            hero: shortNumber(reached), heroLabel: "words spoken with Sayd", stats: s)
    }

    static func year(_ stats: Stats) -> ShareContent {
        let cal = Calendar.current
        let yearEntries = stats.history.filter { cal.isDate($0.date, equalTo: Date(), toGranularity: .year) }
        let t = totals(yearEntries)
        let y = cal.component(.year, from: Date())
        let byMonth = Dictionary(grouping: yearEntries, by: { cal.component(.month, from: $0.date) })
            .mapValues { $0.reduce(0) { $0 + Stats.words($1.cleaned) } }
        let best = byMonth.max { $0.value < $1.value }.map { DateFormatter().monthSymbols[$0.key - 1] }
        let (o, p) = fillers(stats)
        var s: [(String, String)] = [("\(t.savedHours)h", "saved"), ("\(stats.bestStreak) days", "longest streak")]
        if let app = t.topApp { s.append((app, "top app")) }
        if let best { s.append((best, "best month")) }
        return ShareContent(kicker: "\(firstName) \(y) in Sayd",
                            tokens: line("{O} *\(shortNumber(t.words))* words this year, {P} said, not typed", opener: o, pause: p),
                            hero: shortNumber(t.words), heroLabel: "words spoken in \(y)", stats: s)
    }

    static func founder(seat: Int, total: Int, name: String, since: Date?) -> ShareContent {
        let f = DateFormatter(); f.dateFormat = "MMMM yyyy"
        let sinceText = f.string(from: since ?? Date())
        var c = ShareContent(kicker: "Founding member card", tokens: [.word("Founding"), .word("member")],
                             hero: "No. \(seat)", heroLabel: "of \(total.formatted()) founding members",
                             stats: [("Pro", "for life"), (sinceText, "member since")])
        c.founder = (seat, total, name, sinceText)
        return c
    }

    static func gift(_ g: Account.GiftOpened, stats: Stats) -> ShareContent {
        let (o, p) = fillers(stats)
        let from = g.fromName.trimmingCharacters(in: .whitespaces).isEmpty ? "Someone" : g.fromName
        return ShareContent(kicker: "A gift for \(firstName == "My" ? "me" : String(firstName.dropLast(2)))",
                            tokens: line("{O} \(from) just gave me {P} *\(g.months)* months of Sayd Pro", opener: o, pause: p),
                            hero: "\(g.months)", heroLabel: "months of Sayd Pro, from \(from)",
                            stats: [("Unlimited", "cloud words"), ("Polish", "and Structure"), ("Summaries", "of my week")])
    }
}

// MARK: - Colours

private extension Color {
    init(_ hex: UInt32, _ alpha: Double = 1) { self.init(nsColor: NSColor(hex: hex, alpha: alpha)) }
}

private enum SC {
    static let evergreen = Color(0x13301F)
    static let green = Color(0x4ADE80)
    static let paper = Color(0xF4F8F5)
    static let ink = Color(0x0B110D)
    static let body = Color(0x1B2A20)
    static let muted = Color(0x5B6760)
    static let mint = Color(0xDDF3E5)
    static let mintInk = Color(0x126B3E)
    static let line = Color(0xDCE5DF)
    static let link = Color(0x14804A)
    static let sage = Color(0x9FB7A7)
    static let light = Color(0xEEF6F0)
}

// MARK: - Patterns (the same maths as web/src/lib/pattern.ts and Branding/patterns)

private struct Seeded {
    var s: UInt32
    mutating func next() -> Double { s = s &* 1664525 &+ 1013904223; return Double(s) / 4294967296 }
}

/// The pattern backgrounds are fixed images (Yves, 9 Nov 2026), made once from the brand pattern code
/// (web/src/lib/pattern.ts) and kept in Assets.xcassets and Branding/patterns, so every image uses exactly
/// the same pattern and nothing is drawn on the fly. 1200 x 1920, big enough for every size; each image
/// shows the top-left part it needs.
struct SharePattern: View {
    let background: ShareBackground
    /// Small swatches show the whole pattern scaled down.
    var thumbnail = false
    /// Style choices show a corner of the pattern at this scale, so the rings and words stay readable.
    var zoom: CGFloat? = nil

    private var asset: String? {
        switch background {
        case .spoken: return "SharePatternSpoken"
        case .rings: return "SharePatternRings"
        case .said: return "SharePatternSaid"
        case .evergreen: return nil
        }
    }

    var body: some View {
        // The colour sets the size; the image sits on top from the top-left corner and is cut to fit.
        (background == .rings ? Color(0x0E1C14) : SC.evergreen)
            .overlay(alignment: .topLeading) {
                if let asset {
                    if let zoom {
                        Image(asset).resizable().interpolation(.high).frame(width: 1200 * zoom, height: 1920 * zoom)
                    } else if thumbnail {
                        Image(asset).resizable().interpolation(.high).scaledToFill()
                    } else {
                        Image(asset).fixedSize()
                    }
                }
            }
            .clipped()
    }
}

// MARK: - Word blocks

/// Lays its children out in rows, wrapping like words in a sentence.
private struct WordFlow: Layout {
    var spacing: CGFloat
    var lineSpacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowH: CGFloat = 0, maxX: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > width { y += rowH + lineSpacing; x = 0; rowH = 0 }
            x += s.width + spacing; rowH = max(rowH, s.height); maxX = max(maxX, x - spacing)
        }
        return CGSize(width: min(maxX, width), height: y + rowH)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var rows: [[(Int, CGSize)]] = [[]]
        var x: CGFloat = 0
        for (i, v) in subviews.enumerated() {
            let s = v.sizeThatFits(.unspecified)
            if x > 0 && x + s.width > bounds.width { rows.append([]); x = 0 }
            rows[rows.count - 1].append((i, s)); x += s.width + spacing
        }
        var y = bounds.minY
        for row in rows {
            let h = row.map(\.1.height).max() ?? 0
            var x = bounds.minX
            for (i, s) in row {
                subviews[i].place(at: CGPoint(x: x, y: y + (h - s.height) / 2), proposal: ProposedViewSize(s))
                x += s.width + spacing
            }
            y += h + lineSpacing
        }
    }
}

private struct Blocks: View {
    let tokens: [ShareContent.Token]
    let t: CGFloat
    var body: some View {
        WordFlow(spacing: t * 0.12, lineSpacing: t * 0.16) {
            ForEach(Array(tokens.enumerated()), id: \.offset) { _, token in
                switch token {
                case .word(let w): block(w, hero: false)
                case .hero(let w): block(w, hero: true)
                case .filler(let w):
                    Text(w)
                        .font(.geist(t * 0.4, .medium))
                        .strikethrough(true, color: Color(0xB9C8BF))
                        .foregroundStyle(Color(0x93A39A))
                        .padding(.vertical, t * 0.4 * 0.35)
                        .padding(.horizontal, t * 0.4 * 0.7)
                        .overlay(Capsule().strokeBorder(Color(0xC6D4CB), style: StrokeStyle(lineWidth: 2, dash: [6, 5])))
                }
            }
        }
    }

    private func block(_ w: String, hero: Bool) -> some View {
        Text(w)
            .font(.serif(t))
            .tracking(-t * 0.025)
            .foregroundStyle(hero ? SC.green : SC.ink)
            .padding(.top, t * 0.1)
            .padding(.bottom, t * 0.15)
            .padding(.horizontal, t * 0.24)
            .background(RoundedRectangle(cornerRadius: t * 0.2).fill(hero ? SC.evergreen : .white))
            .overlay(RoundedRectangle(cornerRadius: t * 0.2).strokeBorder(hero ? .clear : Color(0xE1EAE4), lineWidth: 2))
    }
}

// MARK: - The image

struct ShareSpec: Equatable {
    var design: ShareDesign
    var background: ShareBackground
    var size: ShareSize
}

/// One share image at its exact pixel size. Render it with ShareImage.render.
struct ShareImage: View {
    /// The footer line on every share image (Yves picked it, 9 Nov 2026). Windows uses the same words (ShareImage.Slogan).
    static let slogan = "Easier Sayd than typed"

    let content: ShareContent
    let spec: ShareSpec

    var body: some View {
        let px = spec.size.pixels
        Group {
            switch spec.design {
            case .sayd: SaydCard(c: content, size: spec.size, background: spec.background)
            case .paper: PaperDesign(c: content, size: spec.size)
            case .big: BigDesign(c: content, size: spec.size)
            case .receipt: ReceiptDesign(c: content, size: spec.size)
            }
        }
        .frame(width: px.width, height: px.height)
        .clipped()
        .environment(\.colorScheme, .light)
    }

    /// A PNG of the image at full size.
    @MainActor
    static func render(_ content: ShareContent, _ spec: ShareSpec) -> (image: NSImage, png: Data)? {
        let renderer = ImageRenderer(content: ShareImage(content: content, spec: spec))
        renderer.scale = 1
        renderer.proposedSize = ProposedViewSize(spec.size.pixels)
        guard let cg = renderer.cgImage else { return nil }
        let rep = NSBitmapImageRep(cgImage: cg)
        guard let png = rep.representation(using: .png, properties: [:]) else { return nil }
        return (NSImage(cgImage: cg, size: spec.size.pixels), png)
    }

    /// A small square picture of the image, for the Look choices (drawn at a fraction of full size, so it's quick).
    @MainActor
    static func thumbnail(_ content: ShareContent, _ spec: ShareSpec, side: CGFloat = 150) -> NSImage? {
        let px = spec.size.pixels
        let renderer = ImageRenderer(content: ShareImage(content: content, spec: spec))
        renderer.scale = side / px.width
        renderer.proposedSize = ProposedViewSize(px)
        guard let cg = renderer.cgImage else { return nil }
        return NSImage(cgImage: cg, size: CGSize(width: side, height: side * px.height / px.width))
    }
}

private struct Footer: View {
    let m: ShareSize.Metrics
    var body: some View {
        VStack(spacing: 0) {
            Rectangle().fill(SC.line).frame(height: 1.5)
            HStack {
                Text(ShareImage.slogan)
                Spacer()
                Text("Made with Sayd · \(Text("getsayd.xyz").font(.geist(m.foot, .semibold)).foregroundColor(SC.link))")
            }
            .font(.geist(m.foot, .medium))
            .foregroundStyle(SC.muted)
            .padding(.top, m.pad * 0.4)
        }
        .padding(.top, m.pad * 0.55)
    }
}

private struct StatGrid: View {
    let stats: [(String, String)]
    let m: ShareSize.Metrics
    var body: some View {
        let rows = stride(from: 0, to: stats.count, by: 2).map { Array(stats[$0..<min($0 + 2, stats.count)]) }
        VStack(spacing: m.statGap) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(spacing: m.statGap) {
                    ForEach(Array(row.enumerated()), id: \.offset) { _, s in tile(s) }
                }
            }
        }
    }
    private func tile(_ s: (String, String)) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(s.0).font(.geist(m.statValue, .semibold)).foregroundStyle(SC.ink).lineLimit(1).minimumScaleFactor(0.6)
            Text(s.1).font(.geist(m.statLabel)).foregroundStyle(SC.mintInk).lineLimit(1).minimumScaleFactor(0.7)
        }
        .padding(.vertical, m.statPadV)
        .padding(.horizontal, m.statPadH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: m.radius * 0.5).fill(SC.mint))
    }
}

private struct Brief: View {
    let c: ShareContent
    let m: ShareSize.Metrics
    var showTodos = true
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let body = c.body {
                Text(body).font(.serif(m.type * 0.34)).lineSpacing(m.type * 0.1).foregroundStyle(SC.body)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !c.chips.isEmpty {
                WordFlow(spacing: 10, lineSpacing: 10) {
                    ForEach(c.chips, id: \.self) { chip in
                        Text(chip).font(.geist(m.statLabel, .semibold)).foregroundStyle(SC.mintInk)
                            .padding(.vertical, m.statLabel * 0.55).padding(.horizontal, m.statLabel * 0.9)
                            .background(Capsule().fill(SC.mint))
                    }
                }
                .padding(.top, 20)
            }
            if showTodos && !c.todos.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("I SAID I’D").font(.geist(m.statLabel * 0.85, .semibold)).tracking(1.5).foregroundStyle(SC.muted)
                    ForEach(c.todos, id: \.self) { todo in
                        HStack(spacing: 14) {
                            RoundedRectangle(cornerRadius: 5).strokeBorder(SC.sage, lineWidth: 2).frame(width: m.statLabel * 0.9, height: m.statLabel * 0.9)
                            Text(todo).font(.geist(m.statLabel * 1.1)).foregroundStyle(SC.ink).lineLimit(1)
                        }
                    }
                }
                .padding(.top, m.gap * 0.5)
            }
        }
    }
}

private struct Seal: View {
    let seat: Int
    let total: Int
    let d: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(SC.evergreen)
            Circle().strokeBorder(SC.green.opacity(0.55), lineWidth: 2).padding(d * 0.056)
            Circle().strokeBorder(SC.green.opacity(0.3), lineWidth: 2).padding(d * 0.118)
            VStack(spacing: d * 0.02) {
                Text("NO.").font(.geist(d * 0.07, .semibold)).tracking(d * 0.008).foregroundStyle(SC.green)
                Text("\(seat)").font(.serif(d * 0.26)).foregroundStyle(SC.light)
                Text("OF \(total.formatted())").font(.geist(d * 0.07, .semibold)).tracking(d * 0.008).foregroundStyle(SC.sage)
            }
        }
        .frame(width: d, height: d)
    }
}

/// The default design: pattern background, light card on top.
private struct SaydCard: View {
    let c: ShareContent
    let size: ShareSize
    let background: ShareBackground

    var body: some View {
        let m = size.m
        let px = size.pixels
        // The pattern is a background, so its big image can never push the card around.
        card(m)
            .padding(.horizontal, m.margin)
            .padding(.vertical, m.cardTop ?? m.margin)
            .frame(width: px.width, height: px.height)
            .background(SharePattern(background: background))
    }

    private func card(_ m: ShareSize.Metrics) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Image("Wordmark").resizable().scaledToFit().frame(height: m.logo)
                Spacer()
                Text(c.kicker).font(.geist(m.kicker, .medium)).foregroundStyle(SC.muted).lineLimit(1)
            }
            if let f = c.founder {
                founder(f, m)
            } else if size == .wide {
                HStack(alignment: .bottom, spacing: 40) {
                    Blocks(tokens: c.tokens, t: m.type).frame(maxWidth: .infinity, alignment: .leading)
                    Group {
                        if c.body != nil { Brief(c: c, m: m, showTodos: false) } else { StatGrid(stats: c.stats, m: m) }
                    }
                    .frame(maxWidth: .infinity)
                }
                .frame(maxHeight: .infinity, alignment: .bottom)
                .padding(.top, m.gap)
            } else {
                Blocks(tokens: c.tokens, t: m.type).padding(.top, m.gap)
                if c.body != nil {
                    Brief(c: c, m: m).padding(.top, m.gap * 0.6)
                    Spacer(minLength: 0)
                } else {
                    Spacer(minLength: m.gap * 0.5)
                    StatGrid(stats: c.stats, m: m)
                }
            }
            Footer(m: m)
        }
        .padding(.top, m.pad)
        .padding(.horizontal, m.pad)
        .padding(.bottom, m.pad * 0.6)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(RoundedRectangle(cornerRadius: m.radius).fill(SC.paper).shadow(color: .black.opacity(0.4), radius: 40, y: 24))
    }

    @ViewBuilder
    private func founder(_ f: (seat: Int, total: Int, name: String, since: String), _ m: ShareSize.Metrics) -> some View {
        let text = VStack(alignment: size == .wide ? .leading : .center, spacing: 0) {
            Text("Founding member").font(.serif(m.type * 1.15)).tracking(-m.type * 0.03).foregroundStyle(SC.ink)
                .multilineTextAlignment(size == .wide ? .leading : .center)
            Text("\(f.seat) of \(f.total.formatted()) founding members")
                .font(.geist(m.statValue * 0.8, .semibold)).foregroundStyle(SC.mintInk)
                .padding(.vertical, m.statValue * 0.4).padding(.horizontal, m.statValue * 0.8)
                .background(Capsule().fill(SC.mint))
                .padding(.top, 22)
            Text("\(Text(f.name).font(.geist(m.kicker, .semibold)).foregroundColor(SC.ink)) · Pro for life · since \(f.since)")
                .font(.geist(m.kicker, .medium)).foregroundStyle(SC.muted)
                .padding(.top, 24)
        }
        Group {
            if size == .wide {
                HStack(spacing: 48) { Seal(seat: f.seat, total: f.total, d: m.seal); text; Spacer(minLength: 0) }
            } else {
                VStack(spacing: m.gap) { Seal(seat: f.seat, total: f.total, d: m.seal); text }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Other designs

/// Paper: light and editorial, a big serif line and numbers on hairlines.
private struct PaperDesign: View {
    let c: ShareContent
    let size: ShareSize
    var body: some View {
        let m = size.m
        let wide = size == .wide
        let title = c.founder != nil ? "Founding member, \(c.hero)" : c.title
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Image("Wordmark").resizable().scaledToFit().frame(height: m.logo)
                Spacer()
                Text(c.kicker).font(.geist(m.kicker, .medium)).foregroundStyle(SC.muted)
            }
            .padding(.bottom, 22)
            Rectangle().fill(SC.ink).frame(height: 2)
            let heading = Text(title).font(.serif(m.type * (wide ? 1.2 : 1.3))).tracking(-m.type * 0.035).foregroundStyle(SC.ink)
            if wide {
                HStack(alignment: .bottom, spacing: 56) { heading.frame(maxWidth: .infinity, alignment: .leading); rows(m).frame(maxWidth: .infinity) }
                    .frame(maxHeight: .infinity, alignment: .bottom)
            } else {
                heading.padding(.top, m.gap)
                Spacer(minLength: m.gap * 0.5)
                rows(m)
            }
            HStack { Text(ShareImage.slogan); Spacer(); Text("getsayd.xyz").font(.geist(m.foot, .semibold)).foregroundStyle(SC.link) }
                .font(.geist(m.foot, .medium)).foregroundStyle(SC.muted).padding(.top, 26)
        }
        .padding(size == .wide ? 52 : (size == .square ? 76 : 84))
        .padding(.vertical, size == .story ? 170 : 0)
        .background(SC.paper)
    }

    @ViewBuilder private func rows(_ m: ShareSize.Metrics) -> some View {
        if let body = c.body {
            VStack(alignment: .leading, spacing: 16) {
                Text(body).font(.geist(m.statLabel * 1.3)).foregroundStyle(SC.body).fixedSize(horizontal: false, vertical: true)
                Text(c.chips.joined(separator: "  ·  ")).font(.geist(m.statLabel, .semibold)).foregroundStyle(SC.link)
            }
        } else {
            VStack(spacing: 0) {
                ForEach(Array(c.stats.enumerated()), id: \.offset) { _, s in
                    VStack(spacing: 0) {
                        Rectangle().fill(Color(0xCFDAD3)).frame(height: 1.5)
                        HStack(alignment: .firstTextBaseline) {
                            Text(s.0).font(.serif(m.statValue * 1.25)).foregroundStyle(SC.ink)
                            Spacer()
                            Text(s.1).font(.geist(m.statLabel, .medium)).foregroundStyle(SC.muted)
                        }
                        .padding(.vertical, size == .wide ? 10 : 18)
                    }
                }
            }
        }
    }
}

/// Big number: one number fills the frame, evergreen on Sayd green.
private struct BigDesign: View {
    let c: ShareContent
    let size: ShareSize
    var body: some View {
        let m = size.m
        let base: CGFloat = { switch size { case .square: return 420; case .portrait: return 520; case .story: return 560; case .wide: return 300 } }()
        let n = c.hero.count
        let numberSize = base * (n <= 2 ? 1 : n <= 4 ? 0.72 : n <= 6 ? 0.5 : 0.4)
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                // One colour, so the green "d" doesn't vanish on the green ground.
                Image("Wordmark").renderingMode(.template).resizable().scaledToFit().frame(height: m.logo).foregroundStyle(SC.evergreen)
                Spacer()
                Text(c.kicker).font(.geist(m.kicker, .semibold)).foregroundStyle(Color(0x0B2416))
            }
            Spacer(minLength: 0)
            let number = Text(c.hero).font(.serif(numberSize)).tracking(-numberSize * 0.06).foregroundStyle(SC.evergreen)
                .lineLimit(1).minimumScaleFactor(0.4)
            let detail = VStack(alignment: .leading, spacing: 0) {
                Text(c.heroLabel).font(.geist(m.kicker * 1.6, .medium)).foregroundStyle(Color(0x0B2416))
                HStack(spacing: 12) {
                    ForEach(Array(c.stats.prefix(4).enumerated()), id: \.offset) { _, s in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.0).font(.geist(m.statValue * 0.75, .semibold)).foregroundStyle(SC.light).lineLimit(1).minimumScaleFactor(0.6)
                            Text(s.1).font(.geist(m.statLabel * 0.85)).foregroundStyle(SC.sage).lineLimit(1).minimumScaleFactor(0.6)
                        }
                        .padding(.vertical, 14).padding(.horizontal, 18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 18).fill(SC.evergreen))
                    }
                }
                .padding(.top, size == .wide ? 18 : 30)
            }
            if size == .wide {
                HStack(alignment: .bottom, spacing: 44) { number; detail }
            } else {
                number
                detail.padding(.top, 14)
            }
            HStack { Text(ShareImage.slogan); Spacer(); Text("getsayd.xyz") }
                .font(.geist(m.foot, .semibold)).foregroundStyle(Color(0x0B2416)).padding(.top, 26)
        }
        .padding(size == .wide ? 46 : (size == .square ? 70 : 80))
        .padding(.vertical, size == .story ? 170 : 0)
        .background(SC.green)
    }
}

/// Receipt: a paper receipt on mint, with a sound wave where the barcode would be.
private struct ReceiptDesign: View {
    let c: ShareContent
    let size: ShareSize
    var body: some View {
        let wide = size == .wide
        let w: CGFloat = { switch size { case .square: return 740; case .portrait: return 760; case .story: return 800; case .wide: return 980 } }()
        let s: CGFloat = wide ? 0.75 : 1
        let lines: [(String, String)] = c.body != nil ? c.chips.map { ($0, "✓") } : c.stats.map { ($0.1, $0.0) }
        let paper = VStack(spacing: 0) {
            Image("Wordmark").resizable().scaledToFit().frame(height: 34 * s)
            Text(c.kicker.components(separatedBy: " · ").first?.uppercased() ?? "").font(.geist(19 * s, .semibold)).tracking(2.5).padding(.top, 16)
            Text(c.kicker.components(separatedBy: " · ").dropFirst().first ?? "getsayd.xyz").font(.geist(18 * s)).foregroundStyle(SC.muted).padding(.top, 6)
            dashes.padding(.vertical, 22 * s)
            ForEach(Array(lines.enumerated()), id: \.offset) { _, l in
                HStack { Text(l.0.uppercased()).font(.geist(24 * s, .medium)).tracking(1); Spacer(); Text(l.1.uppercased()).font(.geist(24 * s, .bold)) }
                    .padding(.vertical, 8 * s)
            }
            dashes.padding(.vertical, 22 * s)
            HStack(alignment: .firstTextBaseline) {
                Text(c.body != nil ? "DICTATIONS" : "TOTAL").font(.geist(22 * s, .bold)).tracking(2)
                Spacer()
                Text(c.hero).font(.serif(68 * s))
            }
            Text(c.heroLabel).font(.geist(18 * s)).foregroundStyle(SC.muted).frame(maxWidth: .infinity, alignment: .trailing)
            dashes.padding(.vertical, 22 * s)
            wave(s)
            Text("THANK YOU FOR TALKING · GETSAYD.XYZ").font(.geist(17 * s, .semibold)).tracking(2).foregroundStyle(SC.muted).padding(.top, 16)
        }
        .foregroundStyle(SC.ink)
        .padding(56 * s)
        .frame(width: w)
        .background(Rectangle().fill(.white).shadow(color: SC.evergreen.opacity(0.35), radius: 30, y: 24))
        .rotationEffect(.degrees(wide ? -1 : -1.5))
        ZStack { Color(0xDDF3E5); paper.scaleEffect(wide ? 0.62 : 1) }
    }

    private var dashes: some View {
        Rectangle().fill(.clear).frame(height: 2)
            .overlay(Line().stroke(Color(0xCFDAD3), style: StrokeStyle(lineWidth: 2, dash: [8, 6])))
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path { var p = Path(); p.move(to: CGPoint(x: 0, y: rect.midY)); p.addLine(to: CGPoint(x: rect.maxX, y: rect.midY)); return p }
    }

    private func wave(_ s: CGFloat) -> some View {
        var r = Seeded(s: 7)
        let heights = (0..<46).map { i in 14 + abs(sin(Double(i) * 0.45)) * 40 + r.next() * 16 }
        return HStack(spacing: 4 * s) {
            ForEach(Array(heights.enumerated()), id: \.offset) { _, h in
                RoundedRectangle(cornerRadius: 3).fill(SC.evergreen).frame(width: 6 * s, height: h * s * 1.4)
            }
        }
        .frame(height: 90 * s)
    }
}

// MARK: - The share window

struct ShareRequest: Equatable, Identifiable {
    let id = UUID()
    var place: SharePlace
    var weeksAgo = 0
    var gift: Account.GiftOpened? = nil
}

/// Pick what to share, the design, background and size, see it, then copy or save it.
struct ShareStudio: View {
    @ObservedObject var state: AppState
    let request: ShareRequest
    let close: () -> Void

    @ObservedObject private var account = Account.shared
    @State private var place: SharePlace = .week
    @AppStorage("share.design") private var design: ShareDesign = .sayd
    @AppStorage("share.background") private var background: ShareBackground = .spoken
    @AppStorage("share.size") private var size: ShareSize = .portrait
    @State private var todos = false
    @State private var menuOpen = false
    @State private var looks: [ShareDesign: NSImage] = [:]
    @State private var shown = false
    @State private var founding: (seat: Int, total: Int)?
    @FocusState private var focused: Bool

    private var stats: Stats { state.stats }

    private var places: [SharePlace] {
        var list: [SharePlace] = [.week]
        if briefSummary != nil { list.append(.brief) }
        if stats.streak > 0 || stats.bestStreak > 0 { list.append(.streak) }
        list += [.level, .words, .year]
        if account.plan == .founder, account.founderSeat != nil { list.append(.founder) }
        if request.gift != nil { list.append(.gift) }
        return list
    }

    private var briefSummary: WeekSummary? {
        Summaries.load(Summaries.key(for: stats.week(request.weeksAgo).first ?? Date()))
    }

    private var content: ShareContent {
        switch place {
        case .week: return .week(stats, weeksAgo: request.weeksAgo)
        case .brief:
            if let s = briefSummary { return .brief(s, stats: stats, weeksAgo: request.weeksAgo, todos: todos) }
            return .week(stats, weeksAgo: request.weeksAgo)
        case .streak: return .streak(stats)
        case .level: return .level(stats)
        case .words: return .words(stats)
        case .year: return .year(stats)
        case .founder:
            let seat = founding?.seat ?? account.founderSeat ?? 0
            return .founder(seat: seat, total: founding?.total ?? Pricing.foundingPlaces,
                            name: account.user?.name ?? "", since: account.proSince)
        case .gift:
            if let g = request.gift { return .gift(g, stats: stats) }
            return .week(stats, weeksAgo: request.weeksAgo)
        }
    }

    private var spec: ShareSpec { ShareSpec(design: design, background: background, size: size) }

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.45 : 0).ignoresSafeArea().contentShape(Rectangle()).onTapGesture { dismiss() }
            HStack(spacing: 0) {
                preview
                controls
                    .overlayPreferenceValue(WhatAnchor.self) { anchor in
                        GeometryReader { geo in
                            if menuOpen, let anchor {
                                let r = geo[anchor]
                                Color.black.opacity(0.001)
                                    .onTapGesture { menuOpen = false }
                                PlaceMenu(items: places, selected: place) { place = $0; menuOpen = false }
                                    .frame(width: r.width)
                                    .offset(x: r.minX, y: r.maxY + 6)
                            }
                        }
                    }
            }
            .frame(width: 980, height: 660)
            .background(RoundedRectangle(cornerRadius: 26).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 26).strokeBorder(Palette.line))
            .clipShape(RoundedRectangle(cornerRadius: 26))
            .compositingGroup()
            .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
            .scaleEffect(shown ? 1 : 0.94)
            .opacity(shown ? 1 : 0)
        }
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) {
            if menuOpen { menuOpen = false } else { dismiss() }
            return .handled
        }
        .onAppear {
            place = request.place
            focused = true
            withAnimation(.spring(duration: 0.4, bounce: 0.2)) { shown = true }
            if request.place == .founder { refreshFounding() }
        }
        .onChange(of: place) { _, new in if new == .founder { refreshFounding() } }
    }

    /// The seat and the number of founding places, fresh from the server, right before the image is made.
    private func refreshFounding() {
        Task {
            await account.refresh()
            _ = await Pricing.refresh()
            if let seat = account.founderSeat { founding = (seat, Pricing.foundingPlaces) }
        }
    }

    /// The preview is the exact picture that will be saved, made once each time a choice changes, so the
    /// window stays quick (drawing the full-size image live made it lag).
    private var preview: some View {
        GeometryReader { geo in
            let px = size.pixels
            let scale = min((geo.size.width - 64) / px.width, (geo.size.height - 64) / px.height)
            Group {
                if let shot {
                    Image(nsImage: shot).resizable().interpolation(.high)
                } else {
                    Palette.surface
                }
            }
            .frame(width: px.width * scale, height: px.height * scale)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface).shadow(color: .black.opacity(0.18), radius: 16, y: 8))
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .background(Palette.sunken)
        .task(id: renderKey) { redraw() }
        .task(id: lookKey) { await drawLooks() }
    }

    @State private var shot: NSImage?

    /// Everything that changes the picture.
    private var renderKey: String {
        "\(place.rawValue)|\(design.rawValue)|\(background.rawValue)|\(size.rawValue)|\(todos)|\(founding?.seat ?? -1)|\(founding?.total ?? -1)"
    }

    private func redraw() {
        shot = ShareImage.render(content, spec)?.image
    }

    /// The Look pictures change only with what is shared and its background, never with the size.
    private var lookKey: String {
        "\(place.rawValue)|\(background.rawValue)|\(todos)|\(founding?.seat ?? -1)|\(founding?.total ?? -1)"
    }

    /// One small square picture per design, drawn one at a time so the window never stalls.
    private func drawLooks() async {
        let c = content
        for d in ShareDesign.allCases {
            await Task.yield()
            if Task.isCancelled { return }
            if let img = ShareImage.thumbnail(c, ShareSpec(design: d, background: background, size: .square)) {
                looks[d] = img
            }
        }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack {
                Text("Share").font(.serif(26))
                Spacer()
                Button { dismiss() } label: {
                    HugeIcon("hi-close", size: 16).foregroundStyle(Palette.muted).frame(width: 30, height: 30)
                }
                .buttonStyle(.pointer)
            }
            group("What") {
                WhatCard(place: place, open: menuOpen) { menuOpen.toggle() }
                    .anchorPreference(key: WhatAnchor.self, value: .bounds) { $0 }
            }
            group("Look") {
                HStack(alignment: .top, spacing: 8) {
                    ForEach(ShareDesign.allCases) { d in
                        LookTile(title: d.short, image: looks[d], on: design == d) { design = d }
                    }
                }
            }
            if design == .sayd {
                group("Style") {
                    HStack(alignment: .top, spacing: 8) {
                        ForEach(ShareBackground.allCases) { bg in
                            StyleTile(background: bg, on: background == bg) { background = bg }
                        }
                    }
                }
            }
            group("Size") {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 4) {
                        ForEach(ShareSize.allCases) { option in
                            let on = size == option
                            Button { size = option } label: {
                                VStack(spacing: 5) {
                                    let px = option.pixels
                                    let k = 16 / max(px.width, px.height)
                                    RoundedRectangle(cornerRadius: 2.5)
                                        .strokeBorder(on ? Palette.ink : Palette.muted, lineWidth: 1.5)
                                        .frame(width: px.width * k, height: px.height * k)
                                        .frame(height: 18)
                                    Text(option.title).font(.geist(12, .semibold))
                                }
                                .foregroundStyle(on ? Palette.ink : Palette.muted)
                                .frame(maxWidth: .infinity)
                                .frame(height: 50)
                                .background(RoundedRectangle(cornerRadius: 9).fill(on ? Palette.surface : .clear)
                                    .shadow(color: .black.opacity(on ? 0.1 : 0), radius: 1, y: 1))
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.pointer)
                        }
                    }
                    .padding(3)
                    .background(RoundedRectangle(cornerRadius: 12).fill(Palette.sunken))
                    Text(size.hint).font(.geist(11.5)).foregroundStyle(Palette.muted)
                }
            }
            if place == .brief, !(briefSummary?.todos.isEmpty ?? true) {
                Button { todos.toggle() } label: {
                    HStack(spacing: 10) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 5).strokeBorder(todos ? Palette.accent : Palette.line, lineWidth: 1.5)
                                .background(RoundedRectangle(cornerRadius: 5).fill(todos ? Palette.accent : .clear))
                            if todos { HugeIcon("hi-check", size: 11).foregroundStyle(Palette.onAccent) }
                        }
                        .frame(width: 18, height: 18)
                        Text("Add my to-dos").font(.geist(13))
                    }
                }
                .buttonStyle(.pointer)
            }
            Spacer(minLength: 0)
            HStack(spacing: 8) {
                HugeIcon("hi-lock", size: 13)
                Text(place == .brief ? "Shares your summary and topics. Your to-dos only if you add them."
                                     : "Only your numbers are shared, never what you said.")
                    .fixedSize(horizontal: false, vertical: true)
            }
            .font(.geist(11.5)).foregroundStyle(Palette.muted)
            HStack(spacing: 10) {
                Button { copy() } label: {
                    HStack(spacing: 6) { HugeIcon("hi-copy", size: 14); Text("Copy image") }.frame(maxWidth: .infinity)
                }
                .buttonStyle(SecondaryButton())
                Button { save() } label: {
                    HStack(spacing: 6) { HugeIcon("hi-download", size: 14); Text("Save image") }.frame(maxWidth: .infinity)
                }
                .buttonStyle(PrimaryButton())
            }
        }
        .padding(24)
        .frame(width: 340)
    }

    private func group<Content: View>(_ title: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.geist(12, .semibold)).foregroundStyle(Palette.muted)
            content()
        }
    }

    private var fileName: String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        return "Sayd \(place.title.lowercased()) \(f.string(from: Date())) \(size.title.lowercased()).png"
    }

    private func copy() {
        guard let out = ShareImage.render(content, spec) else { state.flash("Couldn't make the image. Try again."); return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.writeObjects([out.image])
        state.flash("Copied. Paste it anywhere.")
    }

    private func save() {
        guard let out = ShareImage.render(content, spec) else { state.flash("Couldn't make the image. Try again."); return }
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let url = folder.appendingPathComponent(fileName)
        do {
            try out.png.write(to: url)
            NSWorkspace.shared.activateFileViewerSelecting([url])
            state.flash("Saved to Downloads")
        } catch {
            state.flash("Couldn't save to Downloads.")
        }
    }

    private func dismiss() {
        withAnimation(.easeOut(duration: 0.15)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { close() }
    }
}

/// Where the What card sits, so its menu can open just under it, above the rest of the panel.
private struct WhatAnchor: PreferenceKey {
    static var defaultValue: Anchor<CGRect>? = nil
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) { value = value ?? nextValue() }
}

/// A round tinted badge with the place's icon.
private struct PlaceBadge: View {
    let icon: String
    var on = false
    var body: some View {
        HugeIcon(icon, size: 15)
            .foregroundStyle(on ? Palette.onAccent : Palette.accentText)
            .frame(width: 32, height: 32)
            .background(Circle().fill(on ? Palette.accent : Palette.accentSoft))
    }
}

/// What is shared: one card that names the place and says what is on it. A click opens the menu.
private struct WhatCard: View {
    let place: SharePlace
    let open: Bool
    let toggle: () -> Void
    @State private var hover = false
    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 11) {
                PlaceBadge(icon: place.icon)
                VStack(alignment: .leading, spacing: 2) {
                    Text(place.title).font(.geist(13.5, .semibold)).foregroundStyle(Palette.ink)
                    Text(place.detail).font(.geist(11.5)).foregroundStyle(Palette.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                HugeIcon("hi-updown", size: 15).foregroundStyle(Palette.muted)
            }
            .padding(.leading, 10).padding(.trailing, 12)
            .frame(height: 54)
            .background(RoundedRectangle(cornerRadius: 14).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(open || hover ? Palette.accent.opacity(0.6) : Palette.line, lineWidth: open ? 1.5 : 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .onHover { hover = $0 }
    }
}

/// The places to share, each with its icon and a line on what it shows. The pick is tinted with a tick.
private struct PlaceMenu: View {
    let items: [SharePlace]
    let selected: SharePlace
    let pick: (SharePlace) -> Void
    @State private var hovered: SharePlace?
    var body: some View {
        VStack(spacing: 2) {
            ForEach(items) { item in
                let on = item == selected
                Button { pick(item) } label: {
                    HStack(spacing: 11) {
                        PlaceBadge(icon: item.icon)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(item.title).font(.geist(13, .semibold)).foregroundStyle(on ? Palette.accentText : Palette.ink)
                            Text(item.detail).font(.geist(11.5)).foregroundStyle(Palette.muted).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        if on { HugeIcon("hi-check", size: 14).foregroundStyle(Palette.accent) }
                    }
                    .padding(.horizontal, 8)
                    .frame(height: 46)
                    .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : hovered == item ? Palette.sunken : .clear))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .onHover { hovered = $0 ? item : (hovered == item ? nil : hovered) }
            }
        }
        .padding(5)
        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.surface)
            .shadow(color: .black.opacity(0.16), radius: 18, y: 10))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(Palette.line))
    }
}

/// One design shown as a small picture of the real image, its name under it. The pick gets a green ring.
private struct LookTile: View {
    let title: String
    let image: NSImage?
    let on: Bool
    let pick: () -> Void
    var body: some View {
        Button(action: pick) {
            VStack(spacing: 6) {
                Group {
                    if let image {
                        Image(nsImage: image).resizable().interpolation(.high).scaledToFill()
                    } else {
                        Palette.sunken
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(height: 62)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 9))
                .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Palette.line))
                .padding(3)
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? Palette.accent : .clear, lineWidth: 2))
                Text(title).font(.geist(11.5, .semibold)).foregroundStyle(on ? Palette.ink : Palette.muted)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
    }
}

/// One background pattern, shown big enough to read, its name under it. The pick gets a green ring.
private struct StyleTile: View {
    let background: ShareBackground
    let on: Bool
    let pick: () -> Void
    var body: some View {
        Button(action: pick) {
            VStack(spacing: 6) {
                SharePattern(background: background, zoom: 0.16)
                    .frame(height: 36)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 9))
                    .padding(3)
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? Palette.accent : .clear, lineWidth: 2))
                Text(background.short).font(.geist(11.5, .semibold)).foregroundStyle(on ? Palette.ink : Palette.muted)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .tip(background.title)
    }
}
