package com.menius.counter

/**
 * Point to your MENIUS deployment. For Android Emulator → host machine use "http://10.0.2.2:3000".
 * Production: https://menius.app (no trailing slash).
 */
object AppConfig {
    const val BASE_URL: String = "https://menius.app"

    /** The app opens straight into its full-screen screen: /counter (MENIUS Counter) or
     *  /kds (MENIUS Kitchen), set per flavor in build.gradle.kts. With no session the web
     *  middleware sends app clients (User-Agent contains [UA_MARKER]) to [CONNECT_PATH]. */
    const val START_PATH: String = BuildConfig.START_PATH

    /** Device-pairing screen (code + QR). Where a disconnected tablet lands. */
    const val CONNECT_PATH: String = "/connect"

    /** Appended to the WebView User-Agent as "$UA_MARKER/<versionName>". The web keys app mode on it:
     *  MeniusCounterApp or MeniusKitchenApp (per flavor). */
    const val UA_MARKER: String = BuildConfig.UA_MARKER

    fun url(path: String): String = BASE_URL.trimEnd('/') + path
}
