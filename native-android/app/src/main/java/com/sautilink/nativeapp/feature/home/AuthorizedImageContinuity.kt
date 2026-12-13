package com.sautilink.nativeapp.feature.home

import android.app.ActivityManager
import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import java.lang.ref.WeakReference
import java.net.URI
import java.util.WeakHashMap
import kotlin.math.roundToInt

/** Published immutable media only. Pending reviews, messages and arbitrary endpoints
 * keep their existing authorization path; this is never a general private URL cache. */
internal fun imageContinuityRoute(route: String): Boolean {
    if (!route.startsWith("/api/")) return false
    val uri = runCatching { URI(route) }.getOrNull() ?: return false
    if (uri.rawAuthority != null || uri.scheme != null || uri.rawFragment != null) return false
    return Regex("/api/sauti-media/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
        .matches(uri.rawPath.orEmpty())
}

internal data class ImageDecodeSize(val width: Int, val height: Int, val sample: Int)
internal fun imageDecodeSize(width: Int, height: Int, maximumWidth: Int, maximumEdge: Int): ImageDecodeSize {
    require(width > 0 && height > 0 && maximumWidth > 0 && maximumEdge > 0)
    val scale = minOf(1.0, maximumWidth.toDouble() / width, maximumEdge.toDouble() / maxOf(width, height))
    val targetWidth = (width * scale).roundToInt().coerceAtLeast(1)
    val targetHeight = (height * scale).roundToInt().coerceAtLeast(1)
    var sample = 1
    // The previous ceiling power-of-two reduction decoded 960px portraits at
    // only 480px wide. Never sample BELOW the pixels needed by the display.
    while (sample <= 4096 && width / (sample * 2) >= targetWidth && height / (sample * 2) >= targetHeight) sample *= 2
    return ImageDecodeSize(targetWidth, targetHeight, sample)
}

internal object AuthorizedImageContinuity {
    private val sessions = WeakHashMap<StagingAuthClient, SessionImagePreviewCache<Bitmap>>()
    @Synchronized fun forAuth(context: Context, auth: StagingAuthClient): SessionImagePreviewCache<Bitmap> =
        sessions.getOrPut(auth) {
            val memory = context.getSystemService(ActivityManager::class.java)?.memoryClass ?: 128
            val budget = (memory * 1024L * 1024L / 4).coerceIn(24L * 1024 * 1024, 64L * 1024 * 1024).toInt()
            SessionImagePreviewCache<Bitmap>(budget, { it.byteCount }, 300_000L, maxEntries = 96).also { cache ->
                val reference = WeakReference(cache)
                context.applicationContext.registerComponentCallbacks(object : ComponentCallbacks2 {
                    override fun onConfigurationChanged(newConfig: Configuration) = Unit
                    override fun onLowMemory() { reference.get()?.activate(null) }
                    override fun onTrimMemory(level: Int) {
                        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && level != ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN)
                            reference.get()?.activate(null)
                    }
                })
            }
        }
    @Synchronized fun clear(auth: StagingAuthClient) { sessions[auth]?.activate(null) }
}
