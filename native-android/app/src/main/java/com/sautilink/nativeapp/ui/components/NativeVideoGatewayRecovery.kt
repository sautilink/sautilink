package com.sautilink.nativeapp.ui.components

import androidx.media3.datasource.HttpDataSource

/** Inspect bounded causes only; a revoked/private/not-found clip is never a gateway fallback. */
@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
internal fun nativeVideoHttpStatus(error: Throwable): Int? {
    val seen = java.util.Collections.newSetFromMap(java.util.IdentityHashMap<Throwable, Boolean>())
    var cause: Throwable? = error
    repeat(8) {
        val current = cause ?: return null
        if (!seen.add(current)) return null
        if (current is HttpDataSource.InvalidResponseCodeException) return current.responseCode
        cause = current.cause
    }
    return null
}

/** One authorized file fallback per mounted read. Its endpoint rechecks the same post/Room access.
 * No provider URL, signed capability, rendition or bytes are treated as an authorization grant.
 */
internal fun recoverNativeVideoGatewayFailure(read: NativePlaybackRead, owner: String?, origin: String,
    mediaId: String, fallbackPath: String, status: Int?, now: Long = System.currentTimeMillis()): Boolean {
    val source = read.source ?: return false
    if (status !in setOf(500, 502, 503, 504) || owner == null || read.ownerId != owner || read.denied ||
        read.gatewayFallbackPath != null || read.sourceAttempt != read.attempt || !source.hls ||
        source.mediaId != mediaId || !authenticatedHlsUrl(origin, source.url) ||
        !authenticatedVideoUrl(origin, origin + fallbackPath) ||
        java.net.URI(origin + fallbackPath).rawPath.substringAfterLast('/') != mediaId) return false
    read.gatewayFallbackPath = fallbackPath
    read.source = NativeVideoSource(mediaId, origin + fallbackPath, false)
    read.resolvedAtMillis = now
    read.failure = false
    read.loading = false
    return true
}
