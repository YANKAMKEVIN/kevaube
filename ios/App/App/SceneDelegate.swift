import UIKit
import Capacitor

/// Contrôleur de l'appli KEVAUBE : plein écran de jeu selon les usages d'iOS.
/// - barre d'état masquée, indicateur d'accueil discret et geste du bas différé (un premier glisser
///   ne quitte pas la partie par mégarde, comme dans les jeux iOS) ;
/// - glisser depuis le bord gauche = « retour » (le geste de retour d'iOS), envoyé au jeu comme
///   le bouton retour d'Android (événement « kevretour ») ;
/// - arrière-plan et retour au premier plan envoyés au jeu (« kevpause », « kevreprise »).
class KevViewController: CAPBridgeViewController {
    override var prefersStatusBarHidden: Bool { true }
    // Indicateur d'accueil discret : réglé par le module SystemBars de Capacitor (« hidden » dans capacitor.config.json).
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .bottom }

    override func viewDidLoad() {
        // Journal ligne par ligne (sinon la console de Capacitor n'arrive qu'en fin de mémoire tampon).
        setvbuf(stdout, nil, _IOLBF, 0)
        super.viewDidLoad()
        let bord = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(bordGauche(_:)))
        bord.edges = .left
        view.addGestureRecognizer(bord)
        webView?.scrollView.bounces = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        let centre = NotificationCenter.default
        centre.addObserver(self, selector: #selector(versArrierePlan), name: UIApplication.willResignActiveNotification, object: nil)
        centre.addObserver(self, selector: #selector(versPremierPlan), name: UIApplication.didBecomeActiveNotification, object: nil)
        NSLog("%@", "KEVAUBE iOS : contrôleur prêt")
    }

    @objc private func bordGauche(_ g: UIScreenEdgePanGestureRecognizer) {
        guard g.state == .ended else { return }
        // un vrai glisser vers la droite, pas un simple toucher du bord
        if g.translation(in: view).x > 60 { envoyer("kevretour") }
    }
    @objc private func versArrierePlan() { envoyer("kevpause") }
    @objc private func versPremierPlan() { envoyer("kevreprise") }

    private func envoyer(_ nom: String) {
        NSLog("%@", "KEVAUBE iOS : \(nom)")
        bridge?.eval(js: "window.Capacitor && window.Capacitor.triggerEvent && window.Capacitor.triggerEvent('\(nom)', 'document')")
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = KevViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
