package com.sautilink.nativeapp.feature.home

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.StagingSessionState
import com.sautilink.nativeapp.ui.components.SautiPostGestureSurface
import com.sautilink.nativeapp.ui.components.SautiVideoGestureSurface
import com.sautilink.nativeapp.ui.components.videoSeekTarget
import com.sautilink.nativeapp.ui.components.VideoBufferingOverlay
import com.sautilink.nativeapp.ui.components.VideoPlaybackScope
import com.sautilink.nativeapp.ui.components.logVideoPlaybackFailure
import com.sautilink.nativeapp.ui.components.NativeVideoMetadata
import com.sautilink.nativeapp.ui.components.NativeVideoQualityPolicy
import com.sautilink.nativeapp.ui.components.VideoPlaybackControls
import com.sautilink.nativeapp.ui.components.VideoPlaybackSettingsSheet
import com.sautilink.nativeapp.ui.components.rememberVideoPlaybackQuality
import com.sautilink.nativeapp.ui.components.nativeVideoPlaybackResources
import com.sautilink.nativeapp.ui.components.rememberNativePlaybackSource
import com.sautilink.nativeapp.ui.components.NativeHlsQualitySelection
import com.sautilink.nativeapp.ui.components.rememberNativeHlsQualities
import com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe
import com.sautilink.nativeapp.ui.components.NativeVideoStartupStage
import com.sautilink.nativeapp.ui.components.nativePlaybackNeedsRetry
import com.sautilink.nativeapp.ui.components.nativeVideoHttpStatus
import com.sautilink.nativeapp.ui.components.recoverNativeVideoGatewayFailure
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

/** Metadata frames the poster; decoder display geometry corrects rotated legacy
 * attachments without replacing their source/player. Home retains its 2:3 cap. */
private fun stableFeedAspect(media: FeedMedia, homeVideoFraming: Boolean = false, observedAspect: Float? = null): Float {
    val original = observedAspect ?: displayedVideoAspect(media.width, media.height) ?: .8f
    if (homeVideoFraming && media.kind == "video")
        return homeFeedVideoFrame(original).aspectRatio
    return original.coerceIn(.8f, 3f)
}

/** boundsInWindow is clipped; the denominator must remain the full measured media height. */
internal fun measuredVideoVisibleFraction(coordinates: LayoutCoordinates, windowHeight: Float): Float {
    val rect = coordinates.boundsInWindow()
    val shownTop = rect.top.coerceAtLeast(0f)
    val shownBottom = rect.bottom.coerceAtMost(windowHeight)
    return ((shownBottom - shownTop).coerceAtLeast(0f) /
        coordinates.size.height.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
}

@Composable
internal fun PostMediaGallery(auth: StagingAuthClient, media: List<FeedMedia>,
    onDoubleTapLike: (() -> Unit)? = null,
    mediaPath: ((FeedMedia) -> String)? = null,
    bufferingOverlayEnabled: Boolean = false,
    adaptivePlaybackEnabled: Boolean = true, suppressOriginalAudio: Boolean = false, playbackGroup: String? = null,
    fillPhotoFrame: Boolean = false, originalAudioVolume: Float = 1f,
    homeVideoFraming: Boolean = false,
    onOpenVideo: ((FeedMedia, Long, android.graphics.Bitmap?) -> Unit)? = null,
    photoPreviewEnabled: Boolean = true, hasAttachedMusic: Boolean = false, modifier: Modifier = Modifier) {
    if (media.isEmpty()) return
    var expandedPhoto by remember(auth) { mutableStateOf<FeedMedia?>(null) }
    val pager = androidx.compose.foundation.pager.rememberPagerState(pageCount = { media.size })
    val session = com.sautilink.nativeapp.feature.videos.LocalNativeShortsSession.current
    val geometry = session?.takeIf { it.owner == auth.account?.id }?.displayGeometry
        ?: remember(auth, auth.account?.id) { NativeVideoDisplayGeometry() }
    // One frame across pages, including decoded rotation/SAR where available.
    val carouselAspect = media.minOf { stableFeedAspect(it, homeVideoFraming,
        if (it.kind == "video") geometry.aspect(it.id) else null) }
    Column(modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth()) {
            if (media.size == 1) {
                FeedMediaPage(auth, media.single(), 0, 1, true,
                    Modifier.fillMaxWidth().aspectRatio(carouselAspect), mediaPath,
                    onDoubleTapLike, bufferingOverlayEnabled, adaptivePlaybackEnabled,
                    suppressOriginalAudio, playbackGroup, originalAudioVolume, fillPhotoFrame,
                    onPhoto = if (photoPreviewEnabled) ({ expandedPhoto = it }) else null, onOpenVideo = onOpenVideo,
                    homeVideoFraming = homeVideoFraming, geometry = geometry)
            } else {
                androidx.compose.foundation.pager.HorizontalPager(
                    state = pager, modifier = Modifier.fillMaxWidth().aspectRatio(carouselAspect),
                    key = { index -> media[index].id }
                ) { page ->
                    FeedMediaPage(auth, media[page], page, media.size, pager.currentPage == page,
                        Modifier.fillMaxSize(), mediaPath, onDoubleTapLike, bufferingOverlayEnabled,
                        adaptivePlaybackEnabled, suppressOriginalAudio, playbackGroup,
                        originalAudioVolume, fillPhotoFrame, onPhoto = if (photoPreviewEnabled) ({ expandedPhoto = it }) else null, onOpenVideo = onOpenVideo,
                        homeVideoFraming = homeVideoFraming, geometry = geometry)
                }
            }
            if (media.size > 1) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color.Black.copy(alpha = .55f),
                    modifier = Modifier.align(Alignment.TopEnd).padding(12.dp)
                ) {
                    Text("${pager.currentPage + 1}/${media.size}", color = Color.White,
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                }
            }
            if (hasAttachedMusic || media[pager.currentPage].kind == "video") {
                com.sautilink.nativeapp.feature.music.NativeMediaSoundControl(
                    playbackGroup.orEmpty(), media[pager.currentPage].id, media[pager.currentPage].kind == "video",
                    modifier = Modifier.align(Alignment.BottomEnd).padding(bottom = 10.dp, end = 10.dp))
            }
        }
        if (media.size > 1) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                media.forEachIndexed { index, _ ->
                    Spacer(
                        Modifier.padding(horizontal = 3.dp)
                            .size(if (index == pager.currentPage) 7.dp else 5.dp)
                            .clip(CircleShape)
                            .background(
                                if (index == pager.currentPage) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .35f)
                            )
                    )
                }
            }
        }
    }
    // Images retain the old full-size viewer; videos never open a second player.
    expandedPhoto?.let { photo ->
        androidx.compose.ui.window.Dialog(onDismissRequest = { expandedPhoto = null }) {
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column {
                    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp),
                        verticalAlignment = Alignment.CenterVertically) {
                        Text("Photo", style = MaterialTheme.typography.titleSmall,
                            modifier = Modifier.weight(1f))
                        IconButton(onClick = { expandedPhoto = null }) {
                            Icon(Icons.Rounded.Close, contentDescription = "Close photo")
                        }
                    }
                    AuthorizedImage(auth, "${checkedPostMediaPath(photo.id, mediaPath?.invoke(photo))}?w=1440",
                        "Expanded photo", Modifier.fillMaxWidth()
                            .aspectRatio(stableFeedAspect(photo)), crop = false)
                }
            }
        }
    }
}

/** A single attachment is a plain frame, not a one-page nested lazy layout. */
@Composable
private fun FeedMediaPage(auth: StagingAuthClient, item: FeedMedia, page: Int, count: Int,
    current: Boolean, modifier: Modifier, mediaPath: ((FeedMedia) -> String)?,
    onLike: (() -> Unit)?, bufferingOverlayEnabled: Boolean, adaptivePlaybackEnabled: Boolean,
    suppressOriginalAudio: Boolean, playbackGroup: String?, originalAudioVolume: Float,
    fillPhotoFrame: Boolean, onPhoto: ((FeedMedia) -> Unit)?,
    onOpenVideo: ((FeedMedia, Long, android.graphics.Bitmap?) -> Unit)? = null,
    homeVideoFraming: Boolean = false, geometry: NativeVideoDisplayGeometry) {
    val path = checkedPostMediaPath(item.id, mediaPath?.invoke(item))
    Box(modifier.background(if (item.kind == "video") Color.Black else MaterialTheme.colorScheme.surfaceVariant)
        .then(Modifier.testTag("post-media:${item.id}")), contentAlignment = Alignment.Center) {
        if (item.kind == "video") {
            InlineFeedVideo(auth, item, Modifier.fillMaxSize(), isCurrent = current,
                onDoubleTapLike = onLike, mediaPath = path,
                bufferingOverlayEnabled = bufferingOverlayEnabled,
                adaptivePlaybackEnabled = adaptivePlaybackEnabled, suppressOriginalAudio = suppressOriginalAudio,
                playbackGroup = playbackGroup, originalAudioVolume = originalAudioVolume, onOpenVideo = onOpenVideo,
                cropTallVideo = homeVideoFraming && homeFeedVideoFrame(
                    geometry.aspect(item.id) ?: displayedVideoAspect(item.width, item.height) ?: .8f).crop,
                onDisplaySize = { geometry.observe(item.id, it) })
        } else {
            SautiPostGestureSurface(Modifier.fillMaxSize(), onLike = onLike,
                onTap = onPhoto?.let { open -> { open(item) } }) {
                AuthorizedImage(auth, "$path?w=1440", "Photo ${page + 1} of $count",
                    modifier = Modifier.fillMaxSize(), crop = fillPhotoFrame)
            }
        }
    }
}

/** Same-player inline video, no popup/Dialog and no route transition.
 * Poster is kept visible until the first decoded frame, removing sudden video flashes.
 */
@Composable
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
private fun InlineFeedVideo(
    auth: StagingAuthClient, media: FeedMedia, modifier: Modifier = Modifier,
    isCurrent: Boolean,
    onDoubleTapLike: (() -> Unit)?,
    mediaPath: String = "/api/sauti-media/${media.id}",
    bufferingOverlayEnabled: Boolean = false,
    adaptivePlaybackEnabled: Boolean = true, suppressOriginalAudio: Boolean = false, playbackGroup: String? = null, originalAudioVolume: Float = 1f,
    onOpenVideo: ((FeedMedia, Long, android.graphics.Bitmap?) -> Unit)? = null,
    cropTallVideo: Boolean = false,
    onDisplaySize: (androidx.media3.common.VideoSize) -> Unit
) {
    val shortsSession = com.sautilink.nativeapp.feature.videos.LocalNativeShortsSession.current
    val playbackDestination = com.sautilink.nativeapp.feature.videos.LocalInlinePlaybackDestination.current
    val videoView = remember(media.id) { arrayOfNulls<androidx.media3.ui.PlayerView>(1) }
    val handedPlayback = remember(media.id) { arrayOfNulls<com.sautilink.nativeapp.feature.videos.HomeShortsPlayback>(1) }
    val returnPosition = remember(media.id) { shortsSession?.positions?.get(media.id) ?: 0L }
    var returnPositionApplied by remember(media.id) { mutableStateOf(false) }
    val context = LocalContext.current
    val lookahead = LocalFeedVideoLookahead.current
    val overlayBlocked = com.sautilink.nativeapp.ui.components.LocalNativePlaybackBlocked.current
    val owner = LocalLifecycleOwner.current
    val lifecycleState by owner.lifecycle.currentStateAsState()
    val accountId = auth.account?.id
    val coordinator = LocalNativeFeedPlayback.current
    val candidateKey = remember(media.id) { "video:${media.id}:${java.util.UUID.randomUUID()}" }
    val group = playbackGroup ?: media.id
    val selected = coordinator == null || coordinator.activeGroup == group
    val viewport = remember(auth, accountId, media.id) { NativeFeedVideoViewport() }
    var quality by remember(auth, accountId, media.id) { mutableStateOf("auto") }
    var speed by remember(auth, accountId, media.id) { mutableFloatStateOf(1f) }
    var settingsOpen by remember(auth, accountId, media.id) { mutableStateOf(false) }
    // Published Home/Profile/Room media share the same rendition API. Protected
    // pending Room submissions remain original-only and never gain a rendition URL.
    val adaptive = publishedVideoAdaptivePlayback(media.id, mediaPath, adaptivePlaybackEnabled)
    val recoveryOnline = rememberNetworkAvailable()
    val metadata = NativeVideoMetadata(media.width, media.height, media.durationMs)
    val network = if (adaptive) com.sautilink.nativeapp.ui.components.rememberNativeVideoNetwork()
        else com.sautilink.nativeapp.ui.components.NativeVideoNetwork()
    val configuration = LocalConfiguration.current
    val density = LocalDensity.current
    val windowHeight = with(density) { configuration.screenHeightDp.dp.toPx() }
    val visibleFraction = viewport.visibility.fraction
    SideEffect { coordinator?.update(candidateKey, NativeFeedPlaybackCoordinator.Candidate(group,
        if (isCurrent) viewport.fraction else 0f, viewport.distance)) }
    DisposableEffect(coordinator, candidateKey) { onDispose { coordinator?.remove(candidateKey); coordinator?.release(candidateKey) } }
    val autoplayReady by LocalFeedAutoplayReady.current
    var started by remember(auth, accountId, media.id) { mutableStateOf(false) }
    var wantsToPlay by remember(auth, accountId, media.id) { mutableStateOf(false) }
    var manualPaused by remember(auth, accountId, media.id) { mutableStateOf(false) }
    var userInitiatedPlayback by remember(auth, accountId, media.id) { mutableStateOf(false) }
    var tokenRetryAttempt by remember(auth, accountId, media.id) { mutableIntStateOf(0) }
    var tokenSawOffline by remember(auth, accountId, media.id) { mutableStateOf(false) }
    var requestError by remember(auth, accountId, media.id) { mutableStateOf<String?>(null) }
    val muted = NativePlaybackPreferences.sessionMuted
    val sessionReady = auth.sessionState == StagingSessionState.SIGNED_IN
    val tokenRead = rememberFeedVideoTokenRead(auth, accountId, media.id, started, sessionReady, tokenRetryAttempt,
        stillAccount = { auth.account?.id == accountId }, fetchToken = {
            NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.TOKEN_BEGIN)
            auth.accessTokenForStagingRead().also { NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.TOKEN_READY) }
        })
    LaunchedEffect(tokenRead.failure) {
        if (tokenRead.failure != null) requestError = if (tokenRead.canRecover)
            "Video could not load. Check your connection and retry."
        else "Video unavailable. Sign in and try again."
    }
    val recoverFailedToken: () -> Unit = {
        if (auth.account?.id == accountId && sessionReady && started && tokenRead.token == null &&
            wantsToPlay && !manualPaused && !tokenRead.loading && tokenRead.canRecover && recoveryOnline && isCurrent && visibleFraction >= .58f) {
            requestError = null
            tokenRetryAttempt++
        }
    }
    val currentTokenRecovery by rememberUpdatedState(recoverFailedToken)
    DisposableEffect(owner, auth, accountId, media.id) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) currentTokenRecovery()
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(recoveryOnline, tokenRead.canRecover, lifecycleState) {
        if (!recoveryOnline) tokenSawOffline = true
        else if (tokenSawOffline && lifecycleState.isAtLeast(Lifecycle.State.STARTED) && tokenRead.canRecover) {
            tokenSawOffline = false
            currentTokenRecovery()
        }
    }
    val token = tokenRead.token
    val incomingPlayback = remember(auth, accountId, media.id, mediaPath, token) {
        if (adaptive && token != null) shortsSession?.takeHomePlayback(auth, media.id, token) else null
    }
    val feedPlayback = remember(auth, accountId, media.id, token, mediaPath) {
        if (adaptive && token != null && incomingPlayback == null) shortsSession?.takeFeedPlayback(auth, media.id, token) else null
    }
    val adoptedPlayback = incomingPlayback ?: feedPlayback
    val returnedRead = remember(auth, accountId, media.id, mediaPath) {
        if (adaptive) shortsSession?.readForReturn(media.id, auth.mediaOrigin) ?: shortsSession?.feedRead(media.id, auth.mediaOrigin) else null
    }
    val playbackRead = rememberNativePlaybackSource(auth, media.id,
        if (adaptive) "$mediaPath/playback" else null,
        // One partly visible current page may obtain metadata before playback.
        // The token/resource/player path above remains strictly started-only.
        enabled = feedVideoMetadataEligible(adaptive, sessionReady && accountId != null,
            lifecycleState.isAtLeast(Lifecycle.State.STARTED), isCurrent, visibleFraction,
            NativePlaybackPreferences.autoplayEnabled, started, userInitiatedPlayback, manualPaused), fallbackPath = mediaPath,
        retainedRead = adoptedPlayback?.takeUnless { it.closed }?.read ?: returnedRead, keepReturnBootstrap = adaptive)
    val warmupHandoff = remember(auth, accountId, media.id, mediaPath) { FeedVideoWarmupHandoff() }
    LaunchedEffect(accountId, visibleFraction, isCurrent, selected, NativePlaybackPreferences.autoplayEnabled, autoplayReady) {
        val visible = visibleFraction >= .58f && isCurrent && selected
        if ((NativePlaybackPreferences.autoplayEnabled || userInitiatedPlayback) && visible && !manualPaused) {
            if (!started && !autoplayReady && !userInitiatedPlayback) {
                wantsToPlay = false
                return@LaunchedEffect
            }
            if (!started) {
                NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.VIEWPORT_INTENT)
                warmupHandoff.onAutoplayIntent(playbackRead, accountId, media.id,
                    auth.mediaOrigin, "$mediaPath/playback", System.currentTimeMillis(), allowed = adaptive && sessionReady)
            }
            started = true
            wantsToPlay = true
        } else if (!visible) {
            wantsToPlay = false
        } else if (!NativePlaybackPreferences.autoplayEnabled && !userInitiatedPlayback) {
            wantsToPlay = false
        }
    }
    val streamSource = playbackRead.source
    val hls = streamSource?.hls == true
    LaunchedEffect(playbackRead.denied) {
        if (playbackRead.denied) requestError = "This video is no longer available."
    }
    // Snapshot the latest real-network observation at first authorized playback,
    // not at precomposition. A healthy MP4 keeps that representation mid-view.
    val autoQuality = remember(auth, accountId, media.id, quality, token != null) {
        NativeVideoQualityPolicy.selectQuality(quality, metadata, network)
    }
    val baseQuality = if (adaptive) autoQuality else "original"
    val latestBearer by rememberUpdatedState(playbackRead.bearer ?: token)
    val liveBearer = remember(auth,accountId,media.id,token) {
        adoptedPlayback?.takeIf { it.matchesToken(token) }?.bearer ?: java.util.concurrent.atomic.AtomicReference<String?>(latestBearer)
    }
    SideEffect {if(handedPlayback[0]==null) liveBearer.set(latestBearer)}
    val replayOwner = com.sautilink.nativeapp.ui.components.LocalNativeVideoReplayOwner.current
    val resources = remember(auth, accountId, media.id, token, mediaPath, replayOwner) {
        if (token == null) null else adoptedPlayback?.takeIf { it.matchesToken(token) }?.resources ?: run {
            NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.RESOURCES_BEGIN)
            nativeVideoPlaybackResources(context, auth.mediaOrigin, token, authorizationToken = { liveBearer.get() },
                replay = accountId?.let { replayOwner?.bindingFor(auth, it, token) }) {
                accountId != null && auth.account?.id == accountId
            }.also { NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.RESOURCES_READY) }
        }
    }
    val player = remember(resources) {
        resources?.let {
            if (it === adoptedPlayback?.resources && !adoptedPlayback.closed) return@let adoptedPlayback.player
            NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.PLAYER_BEGIN)
            ExoPlayer.Builder(context)
                .setBandwidthMeter(androidx.media3.exoplayer.upstream.DefaultBandwidthMeter.getSingletonInstance(context))
                .setMediaSourceFactory(DefaultMediaSourceFactory(it.dataSourceFactory))
                .setLoadControl(com.sautilink.nativeapp.ui.components.NativeVisibleVideoLoadControl(
                    androidx.media3.exoplayer.DefaultLoadControl.Builder()
                        .setBufferDurationsMs(3_000, 15_000, 350, 1_500).setBackBuffer(5_000, true).build()))
                .build().apply {
                    repeatMode = Player.REPEAT_MODE_ONE
                    volume = if (muted || suppressOriginalAudio) 0f else originalAudioVolume.coerceIn(0f, 1f)
                    // Published videos first ask the authorized backend which source is
                    // ready. Protected pending submissions remain MP4-only.
                    if (!adaptive) {
                        setMediaItem(MediaItem.Builder().setMediaId(media.id).setUri(auth.mediaOrigin + mediaPath).build())
                        prepare()
                    }
                    playWhenReady = false
                }.also { NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.PLAYER_READY) }
        }
    }
    var firstFrame by remember(player) { mutableStateOf(false) }
    SideEffect {
        if (firstFrame && isCurrent && selected && visibleFraction >= .58f && auth.account?.id == accountId)
            shortsSession?.recordFeedAnchor(playbackDestination, media.id)
    }
    var stoppedOffscreen by remember(player) { mutableStateOf(false) }
    var stoppedPosition by remember(player) { mutableLongStateOf(0L) }
    val playbackOwner = remember(player) { accountId }
    val actualQuality = rememberVideoPlaybackQuality(player)
    val streamQualities = rememberNativeHlsQualities(player)
    NativeHlsQualitySelection(player, hls, quality,
        startupDimensions = returnedRead?.returnDimensions, startupMediaId = media.id)
    var playing by remember(player) { mutableStateOf(false) }
    LaunchedEffect(lookahead, player, isCurrent, visibleFraction, lifecycleState, manualPaused, quality, overlayBlocked) {
        if (lookahead == null) return@LaunchedEffect
        try {
            while (isCurrent && visibleFraction >= .58f && lifecycleState.isAtLeast(Lifecycle.State.STARTED)) {
                lookahead.report(FeedVideoHealth(media.id,
                    player?.isPlaying == true && !manualPaused && !overlayBlocked,
                    player?.totalBufferedDuration ?: 0L, quality == "auto", android.os.SystemClock.elapsedRealtime(), manualPaused,
                    player?.duration ?: 0L, player?.bufferedPercentage == 100))
                kotlinx.coroutines.delay(500L)
            }
        } finally { lookahead.clear(media.id) }
    }
    var playbackState by remember(player) { mutableIntStateOf(player?.playbackState ?: Player.STATE_IDLE) }
    var playbackRequested by remember(player) { mutableStateOf(player?.playWhenReady == true) }
    var playbackSuppressed by remember(player) {
        mutableStateOf((player?.playbackSuppressionReason ?: Player.PLAYBACK_SUPPRESSION_REASON_NONE) != Player.PLAYBACK_SUPPRESSION_REASON_NONE)
    }
    val currentDisplaySize by rememberUpdatedState(onDisplaySize)
    DisposableEffect(player, owner) {
        if (player == null) return@DisposableEffect onDispose { }
        if (adoptedPlayback?.owns(player) == true) {
            adoptedPlayback.confirmHome(); shortsSession?.confirmHomePlayback(adoptedPlayback)
        }
        fun observeSize(size: androidx.media3.common.VideoSize) {
            if (auth.account?.id == playbackOwner && player.currentMediaItem?.mediaId == media.id)
                currentDisplaySize(size)
        }
        observeSize(player.videoSize)
        val listener = object : androidx.media3.common.Player.Listener {
            override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) { observeSize(videoSize) }
            // Pausing can change only playWhenReady while the player remains BUFFERING.
            override fun onEvents(player: Player, events: Player.Events) {
                playbackState = player.playbackState
                playbackRequested = player.playWhenReady
                playbackSuppressed = player.playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_NONE
                // Let Media3 drain the final samples and repeat. Playback may briefly
                // pass the rounded timeline end; only explicit seek commands are clamped.
            }
            override fun onRenderedFirstFrame() {
                firstFrame = true
                NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.FIRST_FRAME)
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) { playing = isPlaying }
            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                if (adaptive) logVideoPlaybackFailure(VideoPlaybackScope.HOME, error, player)
                if (auth.account?.id == playbackOwner && handedPlayback[0]?.owns(player) != true &&
                    recoverNativeVideoGatewayFailure(playbackRead, playbackOwner, auth.mediaOrigin,
                        media.id, mediaPath, nativeVideoHttpStatus(error))) {
                    firstFrame = false
                    requestError = null
                } else requestError = "Video could not play. Tap retry."
            }
        }
        player.addListener(listener)
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) player.pause()
        }
        owner.lifecycle.addObserver(observer)
        onDispose {
            owner.lifecycle.removeObserver(observer)
            player.removeListener(listener)
            android.os.Trace.beginSection("Sauti:retire-feed-video")
            try {
                if(handedPlayback[0]?.owns(player)!=true) {
                    if (auth.account?.id == playbackOwner) shortsSession?.positions?.set(media.id, player.currentPosition.coerceAtLeast(0L))
                    val retained = if (adaptive && firstFrame && shortsSession != null && auth.account?.id == playbackOwner)
                        (adoptedPlayback?.takeIf { it.owns(player) } ?: com.sautilink.nativeapp.feature.videos.HomeShortsPlayback.offer(
                            auth, playbackOwner, media.id, player, resources, playbackRead, liveBearer) { position ->
                            if (auth.account?.id == playbackOwner) shortsSession.positions[media.id] = position
                        })?.offerForFeed() else null
                    if (retained != null) {
                        handedPlayback[0] = retained
                        val device = context.getSystemService(android.app.ActivityManager::class.java)
                        shortsSession?.retainFeedPlayback(retained, if (device?.isLowRamDevice == true || (device?.memoryClass ?: 128) <= 192) 1 else 2)
                    } else if (adoptedPlayback?.owns(player) == true) adoptedPlayback.close() else retireFeedVideo(player, resources)
                }
            } finally { android.os.Trace.endSection() }
        }
    }
    com.sautilink.nativeapp.feature.music.BindNativePostVideoClock(player, group, media.id,
        current = isCurrent, frameReady = firstFrame, playing = playing, durationMs = media.durationMs)
    val selectedQuality = rememberVideoRecoveryQuality(player, playbackOwner, media.id, metadata, quality, baseQuality,
        enabled = adaptive && !hls && quality == "auto", online = recoveryOnline, eligible = isCurrent && visibleFraction >= .58f &&
            lifecycleState.isAtLeast(Lifecycle.State.STARTED) && wantsToPlay && !manualPaused,
        requested = playbackRequested, playing = playing, playbackState = playbackState,
        suppressed = playbackSuppressed, hasError = requestError != null) {
        auth.account?.id == playbackOwner && isCurrent && visibleFraction >= .58f && wantsToPlay && !manualPaused &&
            owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    }
    val playbackUri = if (hls) streamSource?.url else if (!adaptive || streamSource != null)
        auth.mediaOrigin + videoPlaybackPath(mediaPath, selectedQuality) else null
    LaunchedEffect(player, playbackUri, hls, playbackRead.denied) {
        if (player == null || auth.account?.id != playbackOwner || handedPlayback[0]?.owns(player)==true) return@LaunchedEffect
        if (playbackRead.denied) { player.stop(); return@LaunchedEffect }
        val uri = playbackUri ?: return@LaunchedEffect
        streamSource?.let { resources?.hlsGrants?.authorize(
            com.sautilink.nativeapp.ui.components.nativePlaybackBootstrapSource(playbackRead, it,
                playbackOwner.orEmpty(), media.id, auth.mediaOrigin, "$mediaPath/playback", System.currentTimeMillis())) }
        if (player.currentMediaItem?.localConfiguration?.uri?.toString() != uri) {
            requestError = null
            NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.SOURCE_PREPARE)
            replaceVideoPlaybackSource(player, MediaItem.Builder().setMediaId(media.id).setUri(uri)
                .setMimeType(if (hls) androidx.media3.common.MimeTypes.APPLICATION_M3U8 else androidx.media3.common.MimeTypes.VIDEO_MP4).build(),
                keepPosition = true, requested = false)
            if (!returnPositionApplied && returnPosition > 0) player.seekTo(returnPosition)
            returnPositionApplied = true
            if (!overlayBlocked && selected && wantsToPlay && !manualPaused && isCurrent &&
                owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                if (coordinator != null) coordinator.play(candidateKey, group, {if(handedPlayback[0]?.owns(player)!=true) player.pause()}) { player.play() } else player.play()
            }
        }
    }
    com.sautilink.nativeapp.feature.music.BindNativePostVolume(player,originalAudioVolume,suppressOriginalAudio)
    LaunchedEffect(player, speed) { player?.setPlaybackSpeed(speed) }
    LaunchedEffect(player, isCurrent, selected, visibleFraction, wantsToPlay, manualPaused, requestError, lifecycleState, streamSource, overlayBlocked) {
        if (player != null && handedPlayback[0]?.owns(player)!=true) {
            if (overlayBlocked) {
                player.pause() // Retain the prepared source and its samples while composing.
            } else if (!isCurrent || visibleFraction < .1f || !lifecycleState.isAtLeast(Lifecycle.State.STARTED)) {
                // A paused prepared player retains its current samples. Surface
                // detachment handles lazy-list recycling without stopping playback state.
                player.pause()
            } else if (!selected || manualPaused) {
                player.pause()
            } else if (wantsToPlay && requestError == null && (!adaptive || streamSource != null)) {
                if (stoppedOffscreen) {
                    player.seekTo(stoppedPosition)
                    player.prepare()
                    stoppedOffscreen = false
                }
                if (coordinator != null) coordinator.play(candidateKey, group, {if(handedPlayback[0]?.owns(player)!=true) player.pause()}) { player.play() } else player.play()
            }
            else player.pause()
        }
    }
    var capturedDeparture by remember(player) { mutableStateOf(false) }
    LaunchedEffect(player, firstFrame, visibleFraction >= .4f) {
        if (visibleFraction >= .58f) capturedDeparture = false
        else if (firstFrame && !capturedDeparture && auth.account?.id == playbackOwner) {
            capturedDeparture = true
            captureFeedVideoFrame(videoView[0], 480) { bitmap ->
                if (bitmap != null && auth.account?.id == playbackOwner) shortsSession?.rememberFrame(media.id, bitmap)
            }
        }
    }
    val overlayEligible = bufferingOverlayEnabled && isCurrent && visibleFraction > 0f &&
        lifecycleState.isAtLeast(Lifecycle.State.STARTED) && started && wantsToPlay &&
        !manualPaused && requestError == null && !playbackSuppressed
    val showBufferingOverlay = overlayEligible &&
        (token == null || adaptive && streamSource == null && !playbackRead.denied || playbackRequested && playbackState == Player.STATE_BUFFERING)
    Box(modifier.background(Color.Black).onGloballyPositioned { coordinates ->
        val fraction = measuredVideoVisibleFraction(coordinates, windowHeight)
        val frame = coordinates.boundsInWindow()
        viewport.update(fraction, kotlin.math.abs((frame.top + frame.bottom) / 2f - windowHeight / 2f))
        coordinator?.update(candidateKey, NativeFeedPlaybackCoordinator.Candidate(group,
            if (isCurrent) viewport.fraction else 0f, viewport.distance))
    }, contentAlignment = Alignment.Center) {
        if (player != null) {
            AndroidView(
                factory = { ctx -> createNativeFeedPlayerView(ctx).apply {
                    videoView[0] = this
                    useController = false
                    clipChildren = true
                    this.player = player
                    resizeMode = if (cropTallVideo) androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        else androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT
                } },
                update = {
                    videoView[0] = it
                    it.player = player
                    it.resizeMode = if (cropTallVideo) androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        else androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT
                },
                onReset = { detachNativeFeedPlayerView(it, adaptive || handedPlayback[0]?.owns(it.player)==true) },
                onRelease = { detachNativeFeedPlayerView(it, adaptive || handedPlayback[0]?.owns(it.player)==true) },
                modifier = Modifier.fillMaxSize()
                    .graphicsLayer {
                        alpha = if (firstFrame) 1f else 0f
                        clip = true
                    }
            )
        }
        // A recent exact frame covers surface rebinding; videos never use a blur.
        val recentFrame = shortsSession?.recentFrame(media.id)
        if (!firstFrame && recentFrame != null) androidx.compose.foundation.Image(recentFrame.asImageBitmap(), null,
            Modifier.fillMaxSize(), contentScale = if (cropTallVideo) ContentScale.Crop else ContentScale.Fit)
        if (!firstFrame && recentFrame == null) {
            if (mediaPath == "/api/sauti-media/${media.id}") {
                // Video covers share the same black matte/loading state as playback.
                // A photo placeholder here used to flash white (and white letterbox bars).
                com.sautilink.nativeapp.feature.videos.ShortVideoCover(auth,media.id,Modifier.fillMaxSize(), crop = cropTallVideo)
            } else if (!bufferingOverlayEnabled && started && wantsToPlay && requestError == null) {
                // Protected submissions expose original bytes, not a generated poster.
                CircularProgressIndicator(Modifier.size(24.dp), color = Color.White, strokeWidth = 2.dp)
            }
        }
        val playPrompt = !playing && (firstFrame || manualPaused ||
            !NativePlaybackPreferences.autoplayEnabled || requestError != null || !started)
        val startPlayback = {
            coordinator?.resumeGroup(group)
            coordinator?.selectManually(candidateKey)
            warmupHandoff.consumeManualIntent()
            requestError = null
            if (tokenRead.token == null && !tokenRead.loading) tokenRetryAttempt++
            if (adaptive && nativePlaybackNeedsRetry(playbackRead, System.currentTimeMillis(), player?.playerError != null)) playbackRead.retry()
            if (!started) NativeVideoStartupProbe.mark(media.id, NativeVideoStartupStage.VIEWPORT_INTENT)
            started = true
            manualPaused = false
            userInitiatedPlayback = true
            wantsToPlay = true
            if (player?.playerError != null) {
                if (adaptive && playbackUri != null) replaceVideoPlaybackSource(player, MediaItem.Builder().setMediaId(media.id)
                    .setUri(playbackUri).setMimeType(if (hls) androidx.media3.common.MimeTypes.APPLICATION_M3U8 else androidx.media3.common.MimeTypes.VIDEO_MP4).build(),
                    keepPosition = true, requested = false)
                else player.prepare()
            }
            if (player?.playbackState == androidx.media3.common.Player.STATE_ENDED) player.seekToDefaultPosition()
            player?.let { current ->
                if (!overlayBlocked && owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) {
                    if (coordinator != null) coordinator.play(candidateKey, group, current::pause) { current.play() } else current.play()
                }
            }
        }
        val pausePlayback = {
            coordinator?.pauseGroup(group)
            wantsToPlay = false
            manualPaused = true
            userInitiatedPlayback = false
            player?.pause()
        }
        val openViewer = {
            NativeVideoStartupProbe.mark(media.id,NativeVideoStartupStage.HANDOFF_TAP)
            player?.videoFormat?.takeIf { it.width > 0 && it.height > 0 }?.let {
                playbackRead.returnDimensions = com.sautilink.nativeapp.ui.components.NativeVideoDimensions(it.width, it.height)
            }
            if (onOpenVideo != null && handedPlayback[0]==null && shortsSession!=null) {
                val lease = if (adoptedPlayback?.owns(player) == true) adoptedPlayback.offerAgain()
                else com.sautilink.nativeapp.feature.videos.HomeShortsPlayback.offer(auth,accountId,media.id,player,resources,playbackRead,liveBearer) {position ->
                    if(auth.account?.id==accountId) shortsSession.positions[media.id]=position
                }
                lease?.let {handedPlayback[0]=it;shortsSession.offerPlayback(it)}
            }
            val position = player?.currentPosition?.coerceAtLeast(0L) ?: 0L
            if(handedPlayback[0]?.owns(player)!=true) player?.pause()
            val deliver:(android.graphics.Bitmap?)->Unit = {poster ->
                NativeVideoStartupProbe.mark(media.id,NativeVideoStartupStage.HANDOFF_READY)
                // Clear the old target while its Surface is still valid. Letting Compose
                // destroy that Surface first can stall Samsung's decoder for two seconds.
                videoView[0]?.takeIf {handedPlayback[0]?.owns(it.player)==true}?.let {
                    detachNativeFeedPlayerView(it,preservePlayback=true)
                }
                onOpenVideo?.invoke(media,position,poster)
            }
            if(firstFrame) captureFeedVideoFrame(videoView[0],deliver) else deliver(null)
        }

        val playRadius = with(density) { 30.dp.toPx() }
        val pauseRequested = playing || playbackState != Player.STATE_ENDED && requestError == null &&
            (playbackRequested || started && wantsToPlay && !manualPaused)
        SautiVideoGestureSurface(Modifier.fillMaxSize().then(if(onOpenVideo!=null) Modifier.testTag("open-shorts:${media.id}") else Modifier),
            playbackLabel = if (onOpenVideo != null) "Open video in Shorts" else if (pauseRequested) "Pause video in post" else if (playPrompt) "Play video in post" else null,
            onPlayback = { if (onOpenVideo != null) openViewer() else if (pauseRequested) pausePlayback() else if (playPrompt) startPlayback() },
            onTap = { position, frame ->
                if (onOpenVideo != null) openViewer()
                else if (pauseRequested) pausePlayback()
                else if (playPrompt && (position - androidx.compose.ui.geometry.Offset(frame.width / 2f, frame.height / 2f))
                        .getDistance() <= playRadius) startPlayback()
            },
            onSeek = { delta ->
                if (player?.isCurrentMediaItemSeekable == true) {
                    player.seekTo(videoSeekTarget(player.currentPosition, delta, player.duration))
                    true
                } else false
            }, onLike = onDoubleTapLike) {
            if (onOpenVideo == null && playPrompt && !showBufferingOverlay) Surface(shape = CircleShape,
                color = Color.Black.copy(alpha = .58f), modifier = Modifier.size(60.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.PlayArrow, "Play video in post",
                        tint = Color.White, modifier = Modifier.size(32.dp))
                }
            }
        }
        if (bufferingOverlayEnabled) VideoBufferingOverlay(showBufferingOverlay, Modifier.align(Alignment.Center))
        if (!bufferingOverlayEnabled && started && token == null && requestError == null) {
            CircularProgressIndicator(Modifier.size(30.dp),
                color = Color.White, strokeWidth = 2.dp)
        }
        if (requestError != null) {
            Surface(
                color = Color.Black.copy(alpha = .72f),
                modifier = Modifier.align(Alignment.BottomCenter)
            ) {
                Text(requestError.orEmpty(), color = Color.White,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(10.dp))
            }
        }
        // Home/Profile video taps hand the prepared player to Shorts, which owns
        // the transport controls. Other inline-only surfaces retain their HUD.
        if (onOpenVideo == null && player != null && started && requestError == null) {
            VideoPlaybackControls(player, playbackRequested && !manualPaused, muted,
                onTogglePlayback = { if (pauseRequested) pausePlayback() else startPlayback() },
                onToggleSound = NativePlaybackPreferences::toggleSessionSound,
                onOpenSettings = { settingsOpen = true },
                modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    if (settingsOpen) VideoPlaybackSettingsSheet(
        preference = quality, currentQuality = actualQuality,
        availableQualities = if (hls) streamQualities.ifEmpty { streamSource?.qualities.orEmpty() }
            else NativeVideoQualityPolicy.availableQualities(metadata), speed = speed,
        onQuality = { quality = it }, onSpeed = { speed = it }, onDismiss = { settingsOpen = false },
        qualityEnabled = adaptive, adaptiveStream = hls)
}

/** Only callers that already validated a published media path may append a rendition. */
internal fun videoPlaybackPath(path: String, quality: String): String =
    if (quality in setOf("240", "360", "480", "720", "1080")) "$path?quality=$quality" else path

/** Published canonical video adaptation is independent of the surface's loading
 * chrome. Pending Room submissions and drafts never enter the Stream endpoint.
 */
internal fun publishedVideoAdaptivePlayback(mediaId: String, path: String, enabled: Boolean = true): Boolean =
    enabled && path == "/api/sauti-media/$mediaId"

/** Explicit pause wins over autoplay; connectivity and lifecycle always gate a resume. */
internal fun videoPlaybackRequested(manualIntent: Boolean?, autoplay: Boolean, online: Boolean,
    foreground: Boolean, currentMedia: Boolean, hasError: Boolean): Boolean =
    (manualIntent ?: autoplay) && online && foreground && currentMedia && !hasError

@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal fun replaceVideoPlaybackSource(player: Player, item: MediaItem, keepPosition: Boolean, requested: Boolean) {
    val position = if (keepPosition) player.currentPosition.coerceAtLeast(0L) else 0L
    val parameters = player.playbackParameters
    player.setMediaItem(item, position)
    player.prepare()
    player.playbackParameters = parameters
    player.playWhenReady = requested
}

/** A bounded, in-memory quality recovery budget; real player errors always remain user-visible. */
@Composable
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal fun rememberVideoRecoveryQuality(
    player: Player?, ownerId: String?, mediaId: String?, metadata: NativeVideoMetadata,
    preference: String, baseQuality: String, enabled: Boolean, online: Boolean, eligible: Boolean,
    requested: Boolean, playing: Boolean, playbackState: Int, suppressed: Boolean, hasError: Boolean,
    isStillEligible: () -> Boolean
): String {
    val context = LocalContext.current.applicationContext
    val freshEligibility by rememberUpdatedState(isStillEligible)
    var recoveredQuality by remember(player, ownerId, mediaId, preference) { mutableStateOf<String?>(null) }
    var recoveries by remember(player, ownerId, mediaId) { mutableIntStateOf(0) }
    val available = NativeVideoQualityPolicy.availableQualities(metadata)
    val ceiling = baseQuality.toIntOrNull() ?: minOf(metadata.width, metadata.height)
    val selected = recoveredQuality?.takeIf { quality ->
        quality.toIntOrNull()?.let { it in available && it < ceiling } == true
    } ?: baseQuality
    LaunchedEffect(player, ownerId, mediaId, metadata, selected, enabled, online, eligible, requested, playing,
        playbackState, suppressed, hasError) {
        val current = player ?: return@LaunchedEffect
        if (!enabled || !online || ownerId == null || mediaId == null || !eligible || !requested || suppressed || hasError) return@LaunchedEffect
        fun valid() = freshEligibility() && current.currentMediaItem?.mediaId == mediaId &&
            current.playWhenReady && current.playerError == null &&
            current.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE && videoRecoveryOnline(context)
        if (!valid()) return@LaunchedEffect
        if (playing) {
            delay(10_000)
            if (valid() && current.isPlaying) { recoveries = 0 }
            return@LaunchedEffect
        }
        if (playbackState != Player.STATE_BUFFERING || recoveries >= 2) { return@LaunchedEffect }
        var position = current.currentPosition
        var buffered = current.bufferedPosition
        while (valid() && current.playbackState == Player.STATE_BUFFERING) {
            delay(4_000)
            if (!valid() || current.playbackState != Player.STATE_BUFFERING) return@LaunchedEffect
            val nextPosition = current.currentPosition
            val nextBuffered = current.bufferedPosition
            if (nextPosition != position || nextBuffered > buffered) {
                position = nextPosition
                buffered = nextBuffered
                continue
            }
            val rank = selected.toIntOrNull() ?: minOf(metadata.width, metadata.height)
            recoveries++
            // Web's first stall targets 360, the second 240. A no-op target does not reload bytes.
            val lower = NativeVideoQualityPolicy.selectQuality("auto", metadata,
                stallCount = recoveries).toIntOrNull()?.takeIf { it < rank }
            if (lower != null) {
                recoveredQuality = lower.toString()
                return@LaunchedEffect
            }
            if (recoveries >= 2) return@LaunchedEffect
            position = nextPosition
            buffered = nextBuffered
        }
    }
    return if (enabled) selected else baseQuality
}

private fun videoRecoveryOnline(context: Context): Boolean = try {
    val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    manager.getNetworkCapabilities(manager.activeNetwork)?.let {
        it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } == true
} catch (_: SecurityException) { false }
