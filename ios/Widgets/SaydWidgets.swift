import ActivityKit
import SwiftUI
import WidgetKit

@main
struct SaydWidgets: WidgetBundle {
    var body: some Widget {
        SessionLiveActivity()
    }
}

/// First build: a plain Live Activity so the session can be tried. The real design comes after the pick.
struct SessionLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SessionActivityAttributes.self) { context in
            HStack {
                Text("Sayd")
                Spacer()
                Text(context.state.phase.capitalized)
            }
            .padding()
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    Text(context.state.phase.capitalized)
                }
            } compactLeading: {
                Text("Sayd")
            } compactTrailing: {
                Text(context.state.phase.prefix(1).uppercased())
            } minimal: {
                Text("S")
            }
        }
    }
}
