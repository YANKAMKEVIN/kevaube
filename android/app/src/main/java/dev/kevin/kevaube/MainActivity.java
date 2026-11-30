package dev.kevin.kevaube;

import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Le jeu en plein écran : barres système masquées (un glissement depuis le bord les
 * fait réapparaître un instant), écran toujours allumé pendant qu'on joue.
 *
 * Bouton retour et mise en arrière-plan : envoyés au jeu sous forme d'événements du document
 * (« kevretour », « kevpause », « kevreprise »), gérés dans src/native/natif.ts. On ne passe pas
 * par les écouteurs du plugin App : Capacitor les efface au démarrage de la page
 * (BridgeWebViewClient.onPageStarted → bridge.reset()), et sur un téléphone lent cet effacement
 * arrive parfois après que le jeu s'est déjà abonné : le bouton retour ne faisait alors plus rien.
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "KEVAUBE";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        immersive();
        // Ajouté après celui du plugin App : c'est lui qui répond (le dernier ajouté passe devant).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                Log.d(TAG, "retour envoyé au jeu");
                envoyer("kevretour");
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        immersive();
        envoyer("kevreprise");
    }

    @Override
    public void onPause() {
        super.onPause();
        envoyer("kevpause");
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    /**
     * Touche retour (boutons de navigation, manette, adb) : la WebView la garde pour elle si on
     * la laisse passer. On l'envoie au gestionnaire de retour ; le geste de retour, lui, y arrive
     * déjà sans passer par ici.
     */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) {
                Log.d(TAG, "touche retour reçue");
                getOnBackPressedDispatcher().onBackPressed();
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    /** Événement du document pour le jeu ; ignoré tant que la page n'est pas prête (premier onResume). */
    private void envoyer(String nom) {
        if (bridge == null) return;
        bridge.eval("window.Capacitor && window.Capacitor.triggerEvent && window.Capacitor.triggerEvent('" + nom + "', 'document')", (v) -> {});
    }

    private void immersive() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
