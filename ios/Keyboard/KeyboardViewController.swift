import SwiftUI
import UIKit

/// The Sayd keyboard (keyboard H, live words, Yves 20 Nov 2026): a slim pill that shows your words as you talk,
/// the style picker, a punctuation row, and ABC, space, delete and return. It has no letter keys on purpose:
/// people keep their own keyboard and its autocorrect, and switch to Sayd only to talk (ABC switches back).
final class KeyboardViewController: UIInputViewController {
    private let model = KeyboardModel()
    private var host: UIHostingController<KeyboardView>?

    override func viewDidLoad() {
        super.viewDidLoad()
        KeyboardFonts.register()
        model.controller = self
        let h = UIHostingController(rootView: KeyboardView(model: model))
        h.view.backgroundColor = .clear
        h.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(h)
        view.addSubview(h.view)
        NSLayoutConstraint.activate([
            h.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            h.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            h.view.topAnchor.constraint(equalTo: view.topAnchor),
            h.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            view.heightAnchor.constraint(equalToConstant: 216),
        ])
        h.didMove(toParent: self)
        host = h
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        // Tells the Sayd app whether Full Access is on, for setup's third card. Only possible with Full Access,
        // because the App Group is shared only then, so "off" is what the app assumes until this runs.
        if hasFullAccess { UserDefaults(suiteName: SaydShared.appGroup)?.set(true, forKey: "keyboardFullAccess") }
        model.fullAccess = hasFullAccess
        model.dark = textDocumentProxy.keyboardAppearance == .dark || traitCollection.userInterfaceStyle == .dark
        model.readField(textDocumentProxy.keyboardType)
        model.refresh()
    }

    /// A new text field can ask for numbers (a code, an amount, a phone number): the digit row comes up first there.
    override func textDidChange(_ textInput: UITextInput?) {
        super.textDidChange(textInput)
        model.readField(textDocumentProxy.keyboardType)
    }

    /// Opens the Sayd app (sayd://session) to start a session. Keyboards can't call UIApplication.open directly,
    /// so this walks the responder chain to the app, as Apple's forum answer (thread 812091) describes.
    func openURL(_ url: URL) {
        var r: UIResponder? = self
        let sel = NSSelectorFromString("openURL:options:completionHandler:")
        while let x = r {
            if x.responds(to: sel), NSStringFromClass(type(of: x)).contains("Application") {
                typealias Open = @convention(c) (AnyObject, Selector, URL, NSDictionary, ((Bool) -> Void)?) -> Void
                let f = unsafeBitCast(x.method(for: sel), to: Open.self)
                f(x, sel, url, NSDictionary(), nil)
                return
            }
            r = x.next
        }
    }
}

enum KeyboardFonts {
    static func register() {
        for name in ["geist_regular", "geist_medium", "geist_semibold", "geist_serif_regular"] {
            guard let url = Bundle.main.url(forResource: name, withExtension: "ttf") else { continue }
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }
}
