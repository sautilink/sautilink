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

private val publishedImagePath = Regex("/api/sauti-media/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
private val profileImagePath = Regex("/api/profile-media/[a-z0-9][a-z0-9._]{2,29}/(avatar|header)")
internal fun profileImageSlot(route: String): String? {
    val uri = runCatching { URI(route) }.getOrNull() ?: return null
    if (uri.rawAuthority != null || uri.scheme != null || uri.rawFragment != null) return null
    if (uri.rawQuery != null && !Regex("v=[a-zA-Z0-9._-]{0,96}").matches(uri.rawQuery)) return null
    return profileImagePath.matchEntire(uri.rawPath.orEmpty())?.groupValues?.get(1)
}
internal fun imageContinuityDecodeWidth(route: String, displayWidth: Int): Int =
    if (profileImageSlot(route) == "avatar") 384 else displayWidth

/** Published media and exact profile-image endpoints only. Pending reviews, messages
 * and arbitrary private URLs retain their existing authorization path. */
internal fun imageContinuityRoute(route: String): Boolean {
    if (!route.startsWith("/api/")) return false
    val uri = runCatching { URI(route) }.getOrNull() ?: return false
    if (uri.rawAuthority != null || uri.scheme != null || uri.rawFragment != null) return false
    return publishedImagePath.matches(uri.rawPath.orEmpty()) || profileImageSlot(route) != null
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
    private val profiles = WeakHashMap<StagingAuthClient, SessionImagePreviewCache<Bitmap>>()
    @Synchronized fun forProfileAuth(context: Context, auth: StagingAuthClient): SessionImagePreviewCache<Bitmap> =
        profiles.getOrPut(auth) {
            val memory = context.getSystemService(ActivityManager::class.java)?.memoryClass ?: 128
            SessionImagePreviewCache<Bitmap>((memory * 1024L * 1024L / 32).coerceIn(4L * 1024 * 1024, 8L * 1024 * 1024).toInt(),
                { it.byteCount }, Long.MAX_VALUE, maxEntries = 128).also { cache ->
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
    @Synchronized fun forAuth(context: Context, auth: StagingAuthClient): SessionImagePreviewCache<Bitmap> =
        sessions.getOrPut(auth) {
            val memory = context.getSystemService(ActivityManager::class.java)?.memoryClass ?: 128
            val budget = (memory * 1024L * 1024L / 4).coerceIn(24L * 1024 * 1024, 64L * 1024 * 1024).toInt()
            SessionImagePreviewCache<Bitmap>(budget, { it.byteCount }, Long.MAX_VALUE, maxEntries = 96).also { cache ->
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
    @Synchronized fun clear(auth: StagingAuthClient) { sessions[auth]?.activate(null); profiles[auth]?.activate(null) }
    @Synchronized fun clearProfiles(auth: StagingAuthClient) { profiles[auth]?.activate(null) }
}
