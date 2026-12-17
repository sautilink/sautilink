package com.sautilink.nativeapp.feature.videos

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.retireFeedVideo
import com.sautilink.nativeapp.ui.components.NativePlaybackRead
import com.sautilink.nativeapp.ui.components.NativeVideoPlaybackResources
import com.sautilink.nativeapp.ui.components.nativePlaybackReusableDelay
import java.io.Closeable

internal fun homeShortsPlayerState(state:Int):Boolean = state==Player.STATE_READY || state==Player.STATE_BUFFERING

internal fun homeShortsTransferWindow(offeredAt:Long, now:Long):Boolean =
    offeredAt>=0 && now>=offeredAt && now-offeredAt<3_000L

internal fun homeShortsReadReusable(read:NativePlaybackRead,owner:String,mediaId:String,
    origin:String,token:String?,now:Long):Boolean = !token.isNullOrBlank() &&
    !read.failure && !read.denied && read.sourceAttempt==read.attempt && read.bearer==token &&
    nativePlaybackReusableDelay(read,owner,mediaId,origin,"/api/sauti-media/$mediaId/playback",now)!=null

/** One owner at a time, within the same authenticated open journey. The original
 * decoder can return directly to Home. Navigation offers expire after three seconds;
 * the small paused feed pool has a separate bounded lifetime and retires on background.
 */
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
internal class HomeShortsPlayback private constructor(
    private val auth: StagingAuthClient, val owner: String, val mediaId: String,
    val player: ExoPlayer, val resources: NativeVideoPlaybackResources, val read: NativePlaybackRead,
    internal val bearer: java.util.concurrent.atomic.AtomicReference<String?>,
    private val onPosition: (Long)->Unit,
) : Closeable {
    private var offeredAt = SystemClock.elapsedRealtime()
    private var retentionMillis = 3_000L
    private val handler = Handler(Looper.getMainLooper())
    private val expire = Runnable { if (!claimed) close() }
    private var claimed = false
    var closed = false; private set
    var returningHome = false; private set
    var finalPosition = 0L; private set
    init { handler.postDelayed(expire, 3_000L) }

    private fun withinOfferWindow(): Boolean {
        val now = SystemClock.elapsedRealtime()
        return offeredAt >= 0L && now >= offeredAt && now - offeredAt < retentionMillis
    }
    fun offerForFeed(): HomeShortsPlayback? {
        if (closed || auth.account?.id != owner || !healthy()) return null
        player.pause(); returningHome = true; claimed = false
        retentionMillis = 180_000L; offeredAt = SystemClock.elapsedRealtime()
        handler.removeCallbacks(expire); handler.postDelayed(expire, retentionMillis)
        return this
    }
    fun owns(candidate: Player?) = candidate === player
    fun claim(current: StagingAuthClient, account: String?): HomeShortsPlayback? {
        if (claimed || closed) return null
        if (current !== auth || account != owner || auth.account?.id != owner ||
            !withinOfferWindow() || !healthy()) {
            close(); return null
        }
        claimed = true; handler.removeCallbacks(expire)
        com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(mediaId,com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.HANDOFF_CLAIM)
        return this
    }
    private fun healthy() = player.currentMediaItem?.mediaId == mediaId &&
        homeShortsPlayerState(player.playbackState) && player.playerError == null &&
        homeShortsReadReusable(read,owner,mediaId,auth.mediaOrigin,bearer.get(),System.currentTimeMillis())

    fun updateBearer(value: String?) { if (!closed && !value.isNullOrBlank()) bearer.set(value) }
    fun matchesToken(value: String?): Boolean = !closed && !value.isNullOrBlank() && value == read.bearer && value == bearer.get()
    fun forHome(current: StagingAuthClient, account: String?): HomeShortsPlayback? = takeIf {
        returningHome && !claimed && !closed && current === auth && account == owner && auth.account?.id == owner &&
            withinOfferWindow() && healthy()
    }
    fun offerForHome(): HomeShortsPlayback? {
        if (closed || auth.account?.id != owner || !healthy()) return null
        player.pause()
        returningHome = true; claimed = false; retentionMillis = 3_000L; offeredAt = SystemClock.elapsedRealtime()
        handler.removeCallbacks(expire); handler.postDelayed(expire, 3_000L)
        return this
    }
    fun confirmHome() {
        if (closed || !returningHome) return
        claimed = true; handler.removeCallbacks(expire)
        com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(mediaId,
            com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_PLAYER_CLAIM)
    }
    fun offerAgain(): HomeShortsPlayback? {
        if (closed || auth.account?.id != owner || !healthy()) return null
        returningHome = false; claimed = false; retentionMillis = 3_000L; offeredAt = SystemClock.elapsedRealtime()
        handler.removeCallbacks(expire); handler.postDelayed(expire, 3_000L)
        return this
    }
    override fun close() {
        if (closed) return
        closed = true; handler.removeCallbacks(expire)
        finalPosition = player.currentPosition.coerceAtLeast(0L)
        onPosition(finalPosition)
        try {retireFeedVideo(player,resources)} finally {bearer.set(null)}
    }
    companion object {
        fun offer(auth: StagingAuthClient, owner: String?, mediaId: String,
            player: ExoPlayer?, resources: NativeVideoPlaybackResources?, read: NativePlaybackRead,
            bearer: java.util.concurrent.atomic.AtomicReference<String?>, onPosition: (Long)->Unit): HomeShortsPlayback? {
            if (owner == null || auth.account?.id != owner || player == null || resources == null ||
                player.currentMediaItem?.mediaId != mediaId || !homeShortsPlayerState(player.playbackState) || player.playerError != null ||
                !homeShortsReadReusable(read,owner,mediaId,auth.mediaOrigin,bearer.get(),System.currentTimeMillis())) return null
            return HomeShortsPlayback(auth,owner,mediaId,player,resources,read,bearer,onPosition)
        }
    }
}
