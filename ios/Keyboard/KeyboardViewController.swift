import UIKit

/// Sayd Keyboard, first build: only the next keyboard key, so the extension can be added and switched to.
/// Typing keys, the mic, style chips and undo come after the design pick.
final class KeyboardViewController: UIInputViewController {
    private let nextKey = UIButton(type: .system)

    override func viewDidLoad() {
        super.viewDidLoad()
        nextKey.setTitle("Next keyboard", for: .normal)
        nextKey.translatesAutoresizingMaskIntoConstraints = false
        nextKey.addTarget(self, action: #selector(handleInputModeList(from:with:)), for: .allTouchEvents)
        view.addSubview(nextKey)
        NSLayoutConstraint.activate([
            nextKey.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            nextKey.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            view.heightAnchor.constraint(equalToConstant: 216),
        ])
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        // Tells the Sayd app whether Full Access is on, for setup's third card. Only possible with Full Access,
        // because the App Group is shared only then, so "off" is the default the app assumes.
        if hasFullAccess { UserDefaults(suiteName: SaydShared.appGroup)?.set(true, forKey: "keyboardFullAccess") }
    }

    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        nextKey.isHidden = !needsInputModeSwitchKey
    }
}
