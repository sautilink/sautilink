package com.sautilink.nativeapp.feature.videos

import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.lazy.LazyListState
import androidx.media3.common.util.UnstableApi
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.*
import com.sautilink.nativeapp.ui.components.*
import kotlinx.coroutines.delay

/** Only the next tab entry: two account-owned reads, no player or decoder.
 * Metadata and immutable cached bytes keep their original authorization deadline. */
internal class NativeShortsTabPreparation {
    private val reads = linkedMapOf<String,NativePlaybackRead>()
    fun forMedia(id: String): NativePlaybackRead {
        require(Regex("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(id))
        val read = reads.remove(id) ?: NativePlaybackRead()
        reads[id] = read
        while (reads.size > 2) reads.remove(reads.keys.first())?.returnBootstrap?.clear()
        return read
    }
    fun snapshot(owner: String?, mediaId: String?, origin: String, now: Long = System.currentTimeMillis()): NativePlaybackRead? {
        if (owner == null || mediaId == null) return null
        return reads[mediaId]?.let { nativePlaybackReturnSnapshot(it,owner,mediaId,origin,now) }
    }
    fun clear() { reads.values.forEach { it.returnBootstrap?.clear(); it.source?.bootstrap?.clear() }; reads.clear() }
}

@Composable
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
internal fun PrepareShortsTabFromHome(auth: StagingAuthClient, target: String?, listState: LazyListState,
    health: FeedVideoLookaheadState, enabled: Boolean, online: Boolean) {
    val session = LocalNativeShortsSession.current ?: return
    val account = auth.account?.id
    val context = LocalContext.current
    val network = rememberNativeVideoNetwork()
    val blocked = LocalNativePlaybackBlocked.current
    val stressed = videoDeviceStressed(context)
    var settled by remember(target,enabled) { mutableStateOf(false) }
    LaunchedEffect(target,enabled) { if (enabled && target != null) { delay(750); settled=true } }
    val permitted = enabled && settled && !blocked && online && !listState.isScrollInProgress &&
        account != null && NativePlaybackPreferences.autoplayEnabled && !network.saveData && !stressed
    val read = remember(auth,account,target) { target?.let(session.tabPreparation::forMedia) }
    val prepared = rememberNativePlaybackSource(auth,target,target?.let { "/api/sauti-media/$it/playback" },
        enabled=permitted,retainedRead=read,keepReturnBootstrap=true)
    val token = prepared.bearer
    val currentBearer by rememberUpdatedState(token)
    val replay = LocalNativeVideoReplayOwner.current
    val resources = remember(auth,account,token,replay) {
        if (account == null || token == null || replay == null) null else nativeVideoPlaybackResources(
            context,auth.mediaOrigin,token,authorizationToken={currentBearer},replay=replay.bindingFor(auth,account,token)) {
                auth.account?.id == account
            }
    }
    val loader = remember(resources) { resources?.let { NativeShortsPreloading(context,it,createPlayer=false) } }
    DisposableEffect(loader,resources) { onDispose { loader?.close();resources?.close() } }
    // An active Home video owns bandwidth first. No second playback engine runs.
    val current = feedVideoHealthAt(health.health,android.os.SystemClock.elapsedRealtime())
    val allowBytes = current != null && (current.bufferedMs >= 8_000L || current.fullyBuffered && current.durationMs in 1L..8_000L) &&
        feedByteWarmupEligible(permitted,online,true,network.saveData,network.isMetered,
        network.measuredMbps,stressed,current.copy(bufferedMs=videoPreloadRunway(current.bufferedMs,false,current.durationMs,current.fullyBuffered)),settled && !listState.isScrollInProgress)
    val source = prepared.source?.takeIf { it.hls && !prepared.denied && !prepared.failure }
    LaunchedEffect(loader,source,permitted,allowBytes) {
        source?.let { resources?.hlsGrants?.authorize(it) }
        loader?.warmWindow(-1,listOfNotNull(source?.let { 0 to it }),allowBytes,retainPrepared=permitted)
    }
}
