package com.menius.counter

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Pantalla de inicio de la tablet (ver src/counter/AndroidManifest.xml). Trae al frente la
 * tarea normal del Counter — la misma que abren el ícono, la notificación y Play al
 * actualizar — o la crea si no existe. Nunca hay dos Counter abiertos.
 */
class HomeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(
            Intent(this, MainActivity::class.java)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        )
        finish()
    }
}
