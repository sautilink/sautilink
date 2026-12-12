package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.mutableStateMapOf
import androidx.media3.common.VideoSize
import kotlin.math.abs

/** Display geometry from the decoder, which already applies MP4 rotation.
 * Stored attachment dimensions can describe the encoded, unrotated track. */
internal fun displayedVideoAspect(width: Int, height: Int, pixelRatio: Float = 1f): Float? {
    if (width <= 0 || height <= 0 || !pixelRatio.isFinite() || pixelRatio <= 0f) return null
    return (width.toFloat() * pixelRatio / height).takeIf { it.isFinite() && it > 0f }
}

/** Account-session presentation only: no media bytes, grants or network reads.
 * Retaining an aspect avoids a wrong metadata frame on the return from Shorts. */
internal class NativeVideoDisplayGeometry(private val capacity: Int = 128) {
    private val aspects = mutableStateMapOf<String, Float>()
    fun aspect(mediaId: String): Float? = aspects[mediaId]
    fun observe(mediaId: String, size: VideoSize) = observe(mediaId, size.width, size.height, size.pixelWidthHeightRatio)
    fun observe(mediaId: String, width: Int, height: Int, pixelRatio: Float = 1f) {
        val aspect = displayedVideoAspect(width, height, pixelRatio) ?: return
        if (mediaId.isBlank() || capacity <= 0) return
        // Rendition switches retain the same layout and do not trigger recomposition.
        if (aspects[mediaId]?.let { abs(it - aspect) < .001f } == true) return
        if (mediaId !in aspects && aspects.size >= capacity) aspects.remove(aspects.keys.first())
        aspects[mediaId] = aspect
    }
    fun clear() = aspects.clear()
}
