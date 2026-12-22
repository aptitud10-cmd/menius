package com.menius.counter

import android.app.Activity
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import org.json.JSONObject
import java.util.TimeZone
import kotlin.math.roundToInt

/**
 * "Ajustes de la tablet" del Counter (1.0.12+). La web (TabletSettingsSheet) pide el PIN del
 * dueño, muestra el estado que devuelve [status] y abre con [open] la pantalla de Android que
 * toca. Ninguna lectura pide permisos nuevos: todo sale de servicios del sistema que la app ya
 * puede leer. Para volver al Counter: Atrás o Inicio (el Counter es la pantalla de inicio).
 */
object TabletSettings {

    /** Estado para pintar las filas. Un campo que no se pudo leer va como null y la web no avisa. */
    fun status(context: Context): JSONObject {
        val json = JSONObject()
        json.put("appVersion", BuildConfig.VERSION_NAME)

        runCatching {
            val cm = context.getSystemService(ConnectivityManager::class.java)
            val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
            json.put("online", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
            json.put(
                "network",
                when {
                    caps == null -> "none"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                    else -> "other"
                },
            )
        }

        runCatching {
            val am = context.getSystemService(AudioManager::class.java)!!
            json.put("volume", mediaVolumePct(am))
            json.put("volumeMax", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
            json.put(
                "ringer",
                when (am.ringerMode) {
                    AudioManager.RINGER_MODE_SILENT -> "silent"
                    AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                    else -> "normal"
                },
            )
        }

        // isEnabled no pide BLUETOOTH_CONNECT; si algún fabricante lo exige, queda null.
        runCatching {
            val bt = context.getSystemService(BluetoothManager::class.java)?.adapter
            json.put("bluetooth", bt?.isEnabled ?: JSONObject.NULL)
        }

        runCatching {
            val battery = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
            if (level >= 0 && scale > 0) json.put("battery", (level * 100f / scale).roundToInt())
            val plugged = battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
            json.put("charging", plugged != 0)
        }

        runCatching {
            val pm = context.getSystemService(PowerManager::class.java)!!
            json.put("batteryUnrestricted", pm.isIgnoringBatteryOptimizations(context.packageName))
        }

        runCatching {
            json.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
        }

        runCatching {
            json.put("autoTime", Settings.Global.getInt(context.contentResolver, Settings.Global.AUTO_TIME, 1) == 1)
            json.put("timeZone", TimeZone.getDefault().id)
        }

        return json
    }

    /** Sube o baja el volumen multimedia (el del sonido de pedido nuevo). Devuelve el % que quedó. */
    fun setVolume(context: Context, pct: Int): Int {
        val am = context.getSystemService(AudioManager::class.java) ?: return -1
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val index = (pct.coerceIn(0, 100) * max / 100f).roundToInt()
        runCatching { am.setStreamVolume(AudioManager.STREAM_MUSIC, index, 0) }
        return mediaVolumePct(am)
    }

    private fun mediaVolumePct(am: AudioManager): Int {
        val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        return if (max <= 0) 0 else (am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100f / max).roundToInt()
    }

    /** Abre la pantalla de Android de [which]. false si no se reconoce o el sistema no la tiene. */
    fun open(activity: Activity, which: String): Boolean {
        val pkg = activity.packageName
        val intents: List<Intent> = when (which) {
            "wifi" -> listOf(Intent(Settings.ACTION_WIFI_SETTINGS), Intent(Settings.ACTION_WIRELESS_SETTINGS))
            "bluetooth" -> listOf(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
            "sound" -> listOf(Intent(Settings.ACTION_SOUND_SETTINGS))
            "display" -> listOf(Intent(Settings.ACTION_DISPLAY_SETTINGS))
            "datetime" -> listOf(Intent(Settings.ACTION_DATE_SETTINGS))
            "notifications" -> listOf(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
                appDetails(pkg),
            )
            // Batería de la app: en Samsung está dentro de "Información de la aplicación".
            "battery" -> listOf(appDetails(pkg))
            else -> emptyList()
        }
        for (intent in intents) {
            if (runCatching { activity.startActivity(intent) }.isSuccess) return true
        }
        return false
    }

    private fun appDetails(pkg: String) =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:$pkg".toUri())
}
