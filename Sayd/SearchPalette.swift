import SwiftUI

/// ⌘K: search everything you said, or run a quick action. Arrow keys move, Return opens, Esc closes.
struct SearchPalette: View {
    @ObservedObject var state: AppState
    let close: () -> Void
    let go: (MainWindow.Page) -> Void
    @State private var query = ""
    @State private var selection = 0
    @FocusState private var focused: Bool

    private struct Item: Identifiable {
        let id: String
        let title: String
        let meta: String
        let icon: String?
        let entry: HistoryEntry?
        let keys: [String]
        let run: () -> Void
    }

    private var said: [Item] {
        let matches = query.isEmpty
            ? Array(state.history.prefix(2))
            : Array(state.history.filter { $0.cleaned.localizedCaseInsensitiveContains(query) || $0.raw.localizedCaseInsensitiveContains(query) }.prefix(4))
        return matches.map { entry in
            Item(id: entry.id.uuidString, title: entry.cleaned.replacingOccurrences(of: "\n", with: " "),
                 meta: [entry.appName, entry.date.formatted(date: .abbreviated, time: .shortened)].compactMap { $0 }.joined(separator: ", "),
                 icon: nil, entry: entry, keys: []) {
                state.copy(entry.cleaned)
                close()
            }
        }
    }

    private var actions: [Item] {
        var list: [Item] = WritingMode.allCases.map { mode in
            Item(id: "mode-\(mode.rawValue)", title: "Switch style to \(mode.title)", meta: "Writing style", icon: mode.icon, entry: nil, keys: []) {
                state.writingMode = mode
                close()
            }
        }
        list.append(Item(id: "paste", title: "Copy last dictation", meta: "Puts it on your clipboard", icon: "hi-copy", entry: nil, keys: []) {
            state.copyLast(); close()
        })
        list.append(Item(id: "word", title: "Add a word to Dictionary", meta: "Dictionary", icon: "hi-dictionary", entry: nil, keys: []) {
            go(.dictionary); close()
        })
        list.append(Item(id: "progress", title: "See your progress", meta: "Weekly recap and speaking coach", icon: "hi-chart", entry: nil, keys: []) {
            go(.progress); close()
        })
        list.append(Item(id: "settings", title: "Open Settings", meta: "Settings", icon: "hi-settings", entry: nil, keys: ["⌘", ","]) {
            go(.settings); close()
        })
        guard !query.isEmpty else { return Array(list.prefix(4)) }
        return list.filter { $0.title.localizedCaseInsensitiveContains(query) }
    }

    private var all: [Item] { said + actions }

    var body: some View {
        ZStack(alignment: .top) {
            Color.black.opacity(0.35)
                .ignoresSafeArea()
                .onTapGesture(perform: close)
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    HugeIcon("hi-search", size: 18).foregroundStyle(Palette.muted)
                    TextField("Search what you said, or type a command", text: $query)
                        .textFieldStyle(.plain)
                        .font(.geist(17))
                        .focused($focused)
                        .onSubmit { run(selection) }
                    Text("Esc")
                        .font(.geist(11, .semibold))
                        .foregroundStyle(Palette.muted)
                        .padding(.horizontal, 7).padding(.vertical, 3)
                        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Palette.line))
                }
                .padding(.horizontal, 18)
                .frame(height: 56)
                Divider().overlay(Palette.line)

                VStack(alignment: .leading, spacing: 2) {
                    if !said.isEmpty { group(query.isEmpty ? "Recent" : "What you said", said, offset: 0) }
                    if !actions.isEmpty { group("Actions", actions, offset: said.count) }
                    if all.isEmpty {
                        Text("Nothing found. Try another word.")
                            .font(.geist(13)).foregroundStyle(Palette.muted)
                            .padding(18)
                    }
                }
                .padding(8)

                HStack(spacing: 16) {
                    HStack(spacing: 4) { HugeIcon("hi-up", size: 12); HugeIcon("hi-down", size: 12); Text("Move") }
                    Text("Return to open")
                    Spacer()
                    HStack(spacing: 5) { HugeIcon("hi-mic", size: 12); Text("Results copy to your clipboard") }
                }
                .font(.geist(11))
                .foregroundStyle(Palette.muted)
                .padding(.horizontal, 18)
                .frame(height: 38)
                .background(Palette.bg)
            }
            .frame(width: 640)
            .background(RoundedRectangle(cornerRadius: 18).fill(Palette.surface))
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(Palette.line))
            .shadow(color: .black.opacity(0.25), radius: 40, y: 20)
            .padding(.top, 96)
        }
        .onAppear { focused = true }
        .onChange(of: query) { _, _ in selection = 0 }
        .onKeyPress(.escape) { close(); return .handled }
        .onKeyPress(.downArrow) { selection = min(selection + 1, max(all.count - 1, 0)); return .handled }
        .onKeyPress(.upArrow) { selection = max(selection - 1, 0); return .handled }
    }

    private func group(_ title: String, _ items: [Item], offset: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            SectionLabel(text: title).padding(.horizontal, 10).padding(.top, 8).padding(.bottom, 4)
            ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
                let on = offset + i == selection
                Button { run(offset + i) } label: {
                    HStack(spacing: 12) {
                        if let entry = item.entry {
                            AppIconView(bundleID: entry.bundleID, name: entry.appName, size: 28)
                        } else if let icon = item.icon {
                            HugeIcon(icon, size: 16)
                                .foregroundStyle(on ? Palette.onAccent : Palette.ink)
                                .frame(width: 30, height: 30)
                                .background(RoundedRectangle(cornerRadius: 8).fill(on ? Palette.accent : Palette.sunken))
                        }
                        VStack(alignment: .leading, spacing: 1) {
                            Text(item.title).font(.geist(13)).lineLimit(1)
                            Text(item.meta).font(.geist(11)).foregroundStyle(Palette.muted)
                        }
                        Spacer()
                        ForEach(item.keys, id: \.self) { key in
                            Text(key).font(.geist(11, .semibold)).foregroundStyle(Palette.muted)
                                .frame(minWidth: 22, minHeight: 22)
                                .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Palette.line))
                        }
                    }
                    .padding(.horizontal, 10).padding(.vertical, 8)
                    .background(RoundedRectangle(cornerRadius: 10).fill(on ? Palette.accentSoft : .clear))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .onHover { if $0 { selection = offset + i } }
            }
        }
    }

    private func run(_ index: Int) {
        guard all.indices.contains(index) else { return }
        all[index].run()
    }
}
