import SwiftUI

@main
struct SaydApp: App {
    var body: some Scene {
        WindowGroup {
            PlaceholderView()
        }
    }
}

/// Stand-in until the designs are picked. Sits in the vertical middle, like every screen with little content.
struct PlaceholderView: View {
    var body: some View {
        VStack(spacing: 8) {
            Text("Sayd")
                .font(.system(size: 34, weight: .semibold, design: .serif))
            Text("iPhone app, first build.")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
