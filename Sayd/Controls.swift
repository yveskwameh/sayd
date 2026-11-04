import SwiftUI
import AppKit

// Sayd's own controls, so nothing in the window uses the stock macOS look:
// dropdowns, switches, text boxes, tooltips and the app picker.
// Dropdowns and tooltips draw in one layer on top of the whole window, so nothing clips them.

enum SaydSpace {
    static let window = "sayd-window"
}

// MARK: Dropdown

struct DropdownOption: Identifiable, Equatable {
    let id: String
    let title: String
    var subtitle: String? = nil
    var icon: String? = nil
}

struct DropdownRequest: Identifiable {
    let id = UUID()
    let anchor: CGRect
    let options: [DropdownOption]
    let selected: String?
    let onPick: (String) -> Void
}

struct TipRequest: Equatable {
    let text: String
    let anchor: CGRect
}

extension EnvironmentValues {
    @Entry var presentDropdown: (DropdownRequest) -> Void = { _ in }
    @Entry var presentTip: (TipRequest?) -> Void = { _ in }
}

/// The button that opens a Sayd dropdown. Shows the current choice and a chevron.
struct SaydDropdown: View {
    let label: String
    var icon: String? = nil
    let options: [DropdownOption]
    let selected: String?
    let onPick: (String) -> Void

    @Environment(\.presentDropdown) private var present
    @State private var frame: CGRect = .zero

    var body: some View {
        Button {
            present(DropdownRequest(anchor: frame, options: options, selected: selected, onPick: onPick))
        } label: {
            HStack(spacing: 7) {
                if let icon { HugeIcon(icon, size: 14).foregroundStyle(Palette.accentText) }
                Text(label).font(.geist(13, .semibold)).lineLimit(1)
                HugeIcon("hi-down", size: 13).foregroundStyle(Palette.muted)
            }
            .padding(.horizontal, 12)
            .frame(height: 32)
            .background(RoundedRectangle(cornerRadius: 9).fill(Palette.surface))
            .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Palette.line))
            .contentShape(Rectangle())
        }
        .buttonStyle(.pointer)
        .fixedSize()
        .onGeometryChange(for: CGRect.self) { proxy in
            proxy.frame(in: .named(SaydSpace.window))
        } action: { new in
            frame = new
        }
    }
}

/// The open list. Springs down from the button, highlights on hover, ticks the current choice.
struct DropdownList: View {
    let request: DropdownRequest
    let close: () -> Void
    @State private var shown = false
    @State private var hovered: String?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(request.options) { option in
                let on = option.id == request.selected
                let hot = option.id == hovered
                Button {
                    close()
                    request.onPick(option.id)
                } label: {
                    HStack(spacing: 10) {
                        if let icon = option.icon {
                            HugeIcon(icon, size: 15)
                                .foregroundStyle(hot ? Palette.onAccent : (on ? Palette.accentText : Palette.muted))
                                .frame(width: 18)
                        }
                        VStack(alignment: .leading, spacing: 1) {
                            Text(option.title).font(.geist(13, on ? .semibold : .medium))
                            if let subtitle = option.subtitle {
                                Text(subtitle)
                                    .font(.geist(11))
                                    .foregroundStyle(hot ? Palette.onAccent.opacity(0.8) : Palette.muted)
                                    .lineLimit(1)
                            }
                        }
                        Spacer(minLength: 8)
                        if on { HugeIcon("hi-check", size: 14).foregroundStyle(hot ? Palette.onAccent : Palette.accentText) }
                    }
                    .foregroundStyle(hot ? Palette.onAccent : Palette.ink)
                    .padding(.horizontal, 10)
                    .frame(minHeight: option.subtitle == nil ? 32 : 42)
                    .background(RoundedRectangle(cornerRadius: 8).fill(hot ? Palette.accent : .clear))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.pointer)
                .onHover { over in
                    withAnimation(.easeOut(duration: 0.1)) { hovered = over ? option.id : (hovered == option.id ? nil : hovered) }
                }
            }
        }
        .padding(6)
        .background(RoundedRectangle(cornerRadius: 12).fill(Palette.surface))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Palette.line))
        .shadow(color: .black.opacity(0.22), radius: 22, y: 12)
        .scaleEffect(shown ? 1 : 0.94, anchor: .top)
        .opacity(shown ? 1 : 0)
        .offset(y: shown ? 0 : -6)
        .focusable()
        .focused($focused)
        .focusEffectDisabled()
        .onKeyPress(.escape) { close(); return .handled }
        .onAppear {
            focused = true
            withAnimation(.spring(duration: 0.3, bounce: 0.3)) { shown = true }
        }
    }

    /// Rough height, to decide whether the list opens below or above its button.
    static func height(for options: [DropdownOption]) -> CGFloat {
        options.reduce(12) { $0 + ($1.subtitle == nil ? 34 : 44) }
    }
}

// MARK: Switch

/// A green switch with a springy knob.
struct SaydSwitch: View {
    @Binding var isOn: Bool
    @State private var pressed = false

    var body: some View {
        Button {
            withAnimation(.spring(duration: 0.32, bounce: 0.35)) { isOn.toggle() }
        } label: {
            Capsule()
                .fill(isOn ? Palette.accent : Palette.line)
                .frame(width: 40, height: 24)
                .overlay(alignment: isOn ? .trailing : .leading) {
                    Capsule()
                        .fill(.white)
                        .frame(width: pressed ? 24 : 20, height: 20)
                        .shadow(color: .black.opacity(0.18), radius: 2, y: 1)
                        .padding(2)
                }
                .contentShape(Capsule())
        }
        .buttonStyle(SwitchPress(pressed: $pressed))
        .accessibilityValue(isOn ? "On" : "Off")
    }

    private struct SwitchPress: ButtonStyle {
        @Binding var pressed: Bool
        func makeBody(configuration: Configuration) -> some View {
            configuration.label
                .pointerStyle(.link)
                .onChange(of: configuration.isPressed) { _, new in
                    withAnimation(.spring(duration: 0.25)) { pressed = new }
                }
        }
    }
}

// MARK: Text box

/// Sayd's text box: soft fill, thin border, green ring while you type.
struct SaydFieldStyle: ViewModifier {
    @FocusState private var focused: Bool
    func body(content: Content) -> some View {
        content
            .textFieldStyle(.plain)
            .font(.geist(13))
            .focused($focused)
            .padding(.horizontal, 12)
            .frame(height: 34)
            .background(RoundedRectangle(cornerRadius: 9).fill(Palette.bg))
            .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(focused ? Palette.accent : Palette.line, lineWidth: focused ? 2 : 1))
            .animation(.easeOut(duration: 0.15), value: focused)
    }
}

extension View {
    func saydField() -> some View { modifier(SaydFieldStyle()) }
}

// MARK: Tooltip

/// Shows a Sayd tooltip after the pointer rests on a view for a moment.
struct TipModifier: ViewModifier {
    let text: String
    @Environment(\.presentTip) private var present
    @State private var frame: CGRect = .zero
    @State private var hoverID = 0

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGRect.self) { proxy in
                proxy.frame(in: .named(SaydSpace.window))
            } action: { new in
                frame = new
            }
            .onHover { over in
                hoverID += 1
                let id = hoverID
                if over, !text.isEmpty {
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                        if hoverID == id { present(TipRequest(text: text, anchor: frame)) }
                    }
                } else {
                    present(nil)
                }
            }
            .simultaneousGesture(TapGesture().onEnded { hoverID += 1; present(nil) })
            // A view that goes away while hovered (page switch, sheet) never gets a hover exit,
            // so clear its tip here or it stays on screen.
            .onDisappear { hoverID += 1; present(nil) }
    }
}

extension View {
    func tip(_ text: String) -> some View { modifier(TipModifier(text: text)) }
}

struct TipBubble: View {
    let text: String
    @State private var shown = false
    var body: some View {
        Text(text)
            .font(.geist(12, .medium))
            .foregroundStyle(Palette.bg)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(Capsule().fill(Palette.ink))
            .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
            .fixedSize()
            .scaleEffect(shown ? 1 : 0.85)
            .opacity(shown ? 1 : 0)
            .onAppear { withAnimation(.spring(duration: 0.25, bounce: 0.35)) { shown = true } }
    }
}

// MARK: The window layer

/// Draws dropdowns and tooltips above everything in the window. Put it on the window's root view.
struct FloatingLayer: ViewModifier {
    @State private var dropdown: DropdownRequest?
    @State private var tip: TipRequest?

    func body(content: Content) -> some View {
        content
            .environment(\.presentDropdown, { request in
                tip = nil
                dropdown = request
            })
            .environment(\.presentTip, { request in
                if dropdown == nil { tip = request }
            })
            .coordinateSpace(.named(SaydSpace.window))
            .overlay {
                GeometryReader { geo in
                    ZStack(alignment: .topLeading) {
                        if let dropdown {
                            Color.black.opacity(0.001)
                                .contentShape(Rectangle())
                                .onTapGesture { self.dropdown = nil }
                            let width = max(dropdown.anchor.width, 240)
                            let height = DropdownList.height(for: dropdown.options)
                            let below = dropdown.anchor.maxY + 6 + height < geo.size.height - 12
                            DropdownList(request: dropdown) { self.dropdown = nil }
                                .frame(width: width)
                                .offset(x: min(max(12, dropdown.anchor.minX), geo.size.width - width - 12),
                                        y: below ? dropdown.anchor.maxY + 6 : max(12, dropdown.anchor.minY - height - 6))
                                .id(dropdown.id)
                        }
                        if let tip {
                            let above = tip.anchor.minY > 70
                            TipBubble(text: tip.text)
                                .position(x: min(max(tip.anchor.midX, 90), geo.size.width - 90),
                                          y: above ? tip.anchor.minY - 18 : tip.anchor.maxY + 18)
                                .allowsHitTesting(false)
                                .id(tip.text + "\(tip.anchor.minX)")
                        }
                    }
                }
            }
    }
}

extension View {
    func floatingLayer() -> some View { modifier(FloatingLayer()) }
}

// MARK: App picker

/// Installed apps with their icons and a search box, for "Add an app" in Writing styles.
struct AppPicker: View {
    @ObservedObject var state: AppState
    let close: () -> Void

    struct InstalledApp: Identifiable, Hashable {
        let id: String
        let name: String
    }

    @State private var apps: [InstalledApp] = []
    @State private var query = ""
    @State private var shown = false
    @FocusState private var searchFocused: Bool

    private var shownApps: [InstalledApp] {
        query.isEmpty ? apps : apps.filter { $0.name.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        ZStack {
            Color.black.opacity(shown ? 0.38 : 0)
                .ignoresSafeArea()
                .contentShape(Rectangle())
                .onTapGesture { dismiss() }

            VStack(spacing: 0) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Add an app").font(.serif(26)).tracking(-0.5)
                        Text("Pick an app to give it its own writing style.").font(.geist(12)).foregroundStyle(Palette.muted)
                    }
                    Spacer()
                    Button { dismiss() } label: {
                        HugeIcon("hi-close", size: 16)
                            .foregroundStyle(Palette.muted)
                            .frame(width: 30, height: 30)
                            .background(Circle().fill(Palette.sunken))
                    }
                    .buttonStyle(.pointer)
                }
                .padding(20)

                HStack(spacing: 8) {
                    HugeIcon("hi-search", size: 15).foregroundStyle(Palette.muted)
                    TextField("Search apps", text: $query)
                        .textFieldStyle(.plain)
                        .font(.geist(14))
                        .focused($searchFocused)
                }
                .padding(.horizontal, 12)
                .frame(height: 38)
                .background(RoundedRectangle(cornerRadius: 10).fill(Palette.bg))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(searchFocused ? Palette.accent : Palette.line, lineWidth: searchFocused ? 2 : 1))
                .padding(.horizontal, 20)
                .padding(.bottom, 12)

                Divider().overlay(Palette.line)

                SaydScroll {
                    LazyVStack(spacing: 2) {
                        ForEach(shownApps) { app in
                            let added = state.appStyles[app.id] != nil
                            Button {
                                if !added { state.appStyles[app.id] = state.writingMode }
                                state.flash(added ? "\(app.name) already has a style" : "\(app.name) added")
                                dismiss()
                            } label: {
                                HStack(spacing: 12) {
                                    AppIconView(bundleID: app.id, name: app.name, size: 30)
                                    Text(app.name).font(.geist(13, .medium))
                                    Spacer()
                                    if added {
                                        StatusTag(text: "Added")
                                    } else {
                                        HugeIcon("hi-plus", size: 15).foregroundStyle(Palette.accentText)
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .hoverRow(cornerRadius: 10)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.pointer)
                        }
                        if shownApps.isEmpty {
                            Text(apps.isEmpty ? "Finding your apps…" : "No app called \"\(query)\"")
                                .font(.geist(13))
                                .foregroundStyle(Palette.muted)
                                .padding(30)
                        }
                    }
                    .padding(10)
                }
            }
            .frame(width: 460, height: 520)
            .background(RoundedRectangle(cornerRadius: 24).fill(Palette.surface))
            .clipShape(RoundedRectangle(cornerRadius: 24))
            .overlay(RoundedRectangle(cornerRadius: 24).strokeBorder(Palette.line))
            .shadow(color: .black.opacity(0.3), radius: 40, y: 24)
            .scaleEffect(shown ? 1 : 0.9)
            .offset(y: shown ? 0 : 24)
            .opacity(shown ? 1 : 0)
        }
        .onKeyPress(.escape) { dismiss(); return .handled }
        .onAppear {
            searchFocused = true
            withAnimation(.spring(duration: 0.42, bounce: 0.3)) { shown = true }
            Task.detached {
                let found = Self.installedApps()
                await MainActor.run { apps = found }
            }
        }
    }

    private func dismiss() {
        withAnimation(.easeIn(duration: 0.14)) { shown = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.14) { close() }
    }

    nonisolated static func installedApps() -> [InstalledApp] {
        let folders = ["/Applications", "/System/Applications", "/System/Applications/Utilities",
                       NSHomeDirectory() + "/Applications"]
        var seen = Set<String>()
        var result: [InstalledApp] = []
        for folder in folders {
            guard let names = try? FileManager.default.contentsOfDirectory(atPath: folder) else { continue }
            for item in names where item.hasSuffix(".app") {
                let url = URL(fileURLWithPath: folder).appendingPathComponent(item)
                guard let bundle = Bundle(url: url), let id = bundle.bundleIdentifier,
                      id != Bundle.main.bundleIdentifier, !seen.contains(id) else { continue }
                seen.insert(id)
                let name = FileManager.default.displayName(atPath: url.path).replacingOccurrences(of: ".app", with: "")
                result.append(InstalledApp(id: id, name: name))
            }
        }
        return result.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }
}
