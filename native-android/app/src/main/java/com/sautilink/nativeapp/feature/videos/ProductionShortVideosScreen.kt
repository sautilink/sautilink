package com.sautilink.nativeapp.feature.videos

import android.content.Context
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import com.sautilink.nativeapp.feature.home.PostCommentsSheet
import com.sautilink.nativeapp.ui.components.SautiPostIcons
import androidx.compose.ui.Alignment
import com.sautilink.nativeapp.ui.components.sautiActionFeedback
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.components.LocalFloatingNavigationPadding
import com.sautilink.nativeapp.ui.components.SautiPostHeart
import com.sautilink.nativeapp.ui.theme.SautiHeaderFont
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import com.sautilink.nativeapp.ui.components.VideoBufferingOverlay
import com.sautilink.nativeapp.ui.components.VideoPlaybackScope
import com.sautilink.nativeapp.ui.components.logVideoPlaybackFailure
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.home.PostInteractionsClient
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences
import com.sautilink.nativeapp.feature.home.StagingFeedPost
import com.sautilink.nativeapp.feature.home.rememberNetworkAvailable
import com.sautilink.nativeapp.feature.home.rememberVideoRecoveryQuality
import com.sautilink.nativeapp.feature.home.replaceVideoPlaybackSource
import com.sautilink.nativeapp.feature.home.videoPlaybackPath
import com.sautilink.nativeapp.feature.home.videoPlaybackRequested
import com.sautilink.nativeapp.ui.components.NativeVideoMetadata
import com.sautilink.nativeapp.ui.components.NativeVideoQualityPolicy
import com.sautilink.nativeapp.ui.components.VideoPlaybackSettingsSheet
import com.sautilink.nativeapp.ui.components.rememberVideoPlaybackQuality
import com.sautilink.nativeapp.ui.components.rememberNativePlaybackSource
import com.sautilink.nativeapp.ui.components.NativeShortsPreloading
import com.sautilink.nativeapp.ui.components.NativePlaybackRead
import com.sautilink.nativeapp.ui.components.nativeVideoHttpStatus
import com.sautilink.nativeapp.ui.components.recoverNativeVideoGatewayFailure
import com.sautilink.nativeapp.ui.components.shortsPreloadEligible
import com.sautilink.nativeapp.ui.components.videoDeviceStressed
import com.sautilink.nativeapp.ui.components.NativeHlsQualitySelection
import com.sautilink.nativeapp.ui.components.rememberNativeHlsQualities
import com.sautilink.nativeapp.ui.components.NativeVideoPlaybackResources
import com.sautilink.nativeapp.ui.state.rememberSessionScreenPresentationAccess
import com.sautilink.nativeapp.ui.components.ShortVideoProgressControls
import com.sautilink.nativeapp.ui.components.VideoSettingsButton
import com.sautilink.nativeapp.ui.components.SautiSkeletonBlock
import com.sautilink.nativeapp.ui.components.SautiVideoGestureSurface
import com.sautilink.nativeapp.ui.components.videoSeekTarget
import com.sautilink.nativeapp.ui.theme.SautiShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout

private data class LiveClip(val post: StagingFeedPost, val mediaId: String)
private data class ShortsReturnPresentation(val clips: List<LiveClip>, val nextOffset: Int,
    val hasMore: Boolean, val page: Int, val entryId:String? = null) : com.sautilink.nativeapp.ui.state.SessionMediaFeedPresentation
private data class ShortsInitialPresentation(val clips: List<LiveClip>, val nextOffset: Int,
    val hasMore: Boolean, val page: Int, val revision: Long)

@Composable
private fun rememberShortsInitialPresentation(auth: StagingAuthClient, client: StagingFeedClient,
    presentations: com.sautilink.nativeapp.ui.state.SessionScreenPresentationStore?, entry:NativeShortsEntry?): ShortsInitialPresentation =
    remember(presentations, auth, auth.account?.id, entry?.id) {
        val read = presentations?.read<ShortsReturnPresentation>("short-videos")
        val value = read?.value
        val revision = read?.revision ?: -1L
        if (entry != null && value?.entryId != entry.id) {
            val clips=entry.posts.toLiveClips().sortedBy { if(it.mediaId==entry.mediaId) 0 else 1 }
            ShortsInitialPresentation(clips,0,true,0,revision)
        } else if (value != null) ShortsInitialPresentation(value.clips, value.nextOffset, value.hasMore, value.page, revision)
        else {
            val first = client.cached("short_videos")
            ShortsInitialPresentation(first?.posts?.toLiveClips().orEmpty(), first?.nextOffset ?: 0,
                first?.hasMore ?: false, 0, revision)
        }
    }

@Composable
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
private fun PrepareNextShort(auth: StagingAuthClient, candidates: List<Pair<Int, String>>,
    retained: Map<String, NativePlaybackRead>, token: String?, player: ExoPlayer?,
    resources: NativeVideoPlaybackResources?, preloading: NativeShortsPreloading?, index: Int, currentId: String?,
    network: com.sautilink.nativeapp.ui.components.NativeVideoNetwork, foreground: Boolean,
    online: Boolean, playbackAllowed: Boolean, quality: String, denied: Boolean, viewerStarted: Boolean) {
    val context = LocalContext.current
    var mayPreload by remember(player, currentId, quality) { mutableStateOf(false) }
    var stressed by remember(context) { mutableStateOf(videoDeviceStressed(context)) }
    LaunchedEffect(player, currentId, foreground, online, playbackAllowed, network, quality, preloading) {
        preloading?.setQualityPreference(quality)
        while (player != null && currentId != null && foreground) {
            stressed = videoDeviceStressed(context)
            mayPreload = shortsPreloadEligible(true, online, playbackAllowed,
                player.isPlaying && player.currentMediaItem?.mediaId == currentId,
                com.sautilink.nativeapp.ui.components.videoPreloadRunway(player.totalBufferedDuration,mayPreload,
                    player.duration,player.bufferedPercentage == 100),
                network.saveData, network.isMetered, network.measuredMbps,
                stressed, preloading?.qualityAligned(quality) == true)
            if (com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.observer != null)
                com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(currentId,
                    com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.PRELOAD_POLICY,
                    preload = com.sautilink.nativeapp.ui.components.NativeVideoPreloadObservation(
                        player.isPlaying, player.totalBufferedDuration, network.isMetered, network.measuredMbps,
                        network.saveData, stressed, preloading?.qualityAligned(quality) == true, mayPreload))
            kotlinx.coroutines.delay(500L)
        }
        mayPreload = false
    }
    // A transferred player can still report isPlaying while its new Surface has
    // not rendered. Do not compete with that first frame for metadata/CPU work.
    // Keep this latched after startup: swipes must retain their incoming samples.
    val metadataAllowed = viewerStarted && token != null && com.sautilink.nativeapp.ui.components.videoMetadataWarmupEligible(
        foreground, online, playbackAllowed, network.saveData, stressed, denied)
    var metadataLimit by remember(preloading,index) { mutableIntStateOf(com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_LOOKAHEAD) }
    val unavailable = candidates.count { (_,id) -> retained[id]?.let { it.failure || it.denied || it.source?.hls == false } == true }
    val requested = ((preloading?.metadataReadLimit(index) ?: com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_LOOKAHEAD) + unavailable)
        .coerceAtMost(com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_READY_AHEAD)
    SideEffect { if (requested > metadataLimit) metadataLimit=requested }
    val reads = com.sautilink.nativeapp.ui.components.rememberVideoLookaheadReads(auth,
        candidates.map { it.second }, retained, metadataAllowed, maximum=metadataLimit)
    val sources = reads.mapNotNull { (id, read) ->
        read.source?.takeIf { it.hls && !read.denied }?.let { source ->
            candidates.first { it.second == id }.first to source
        }
    }
    LaunchedEffect(preloading, index, sources, mayPreload, foreground, online, playbackAllowed, denied,
        metadataAllowed, quality) {
        preloading?.setQualityPreference(quality)
        sources.forEach { (_, source) ->
            // The sequential startup queue may reach this VOD after several seconds.
            // Keep its already downloaded manifests/init within the same live
            // grant instead of dropping them before the queued clip is opened.
            if (metadataAllowed) source.bootstrap?.retainForLookahead(System.currentTimeMillis())
            resources?.hlsGrants?.authorize(source)
        }
        preloading?.updateWindow(index, sources, mayPreload && preloading.qualityAligned(quality) && online && foreground,
            retainIncoming = metadataAllowed && online && playbackAllowed && foreground && !denied)
    }
}

/** RLS-backed short-video feed. One authorized decoder is shared by all visible pages. */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ProductionShortVideosScreen(auth:StagingAuthClient,onBack:()->Unit,onSignIn:()->Unit,
    onOpenProfile:(String)->Unit,onOpenPost:(String)->Unit = {}) {
    val entry=LocalNativeShortsSession.current?.entry
    key(auth,auth.account?.id,entry?.id) { ProductionShortVideosBody(auth,onBack,onSignIn,onOpenProfile,onOpenPost) }
}

@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun ProductionShortVideosBody(
    auth: StagingAuthClient,
    onBack: () -> Unit,
    onSignIn: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit = {}
) {
    val context = LocalContext.current
    val online = rememberNetworkAvailable()
    val accountId = auth.account?.id
    val owner = LocalLifecycleOwner.current
    val lifecycleState by owner.lifecycle.currentStateAsState()
    val client = remember(auth) { StagingFeedClient(auth) }
    val actions = remember(auth) { PostInteractionsClient(auth) }
    val scope = rememberCoroutineScope()
    val feedback = remember { SnackbarHostState() }
    val viewerSession = LocalNativeShortsSession.current
    val entry = viewerSession?.entry?.takeIf {it.owner == accountId}
    val explicitEntryPosts = remember(entry?.id) {
        entry?.takeIf { !it.recommendations }?.posts?.map { it.id }?.toSet().orEmpty()
    }
    val donated = remember(auth,accountId,entry?.id) {entry?.playback?.claim(auth,accountId)}
    var donationActive by remember(donated) {mutableStateOf(donated!=null)}
    var engineAllowed by remember(donated) {mutableStateOf(donated==null)}
    val reactionController = viewerSession?.actions ?: remember(auth,accountId) {
        ShortsReactionController(scope,{accountId!=null && auth.account?.id==accountId},
            read={ post,kind -> when(kind) {
                "like" -> actions.getLikeStates(listOf(post))[post]==true
                "save" -> actions.getSavedStates(listOf(post))[post]==true
                else -> actions.getRepostStates(listOf(post))[post]==true
            } },write={post,kind,active -> when(kind) {
                "like" -> actions.setLike(post,active)
                "save" -> actions.setSaved(post,active)
                else -> actions.setRepost(post,active)
            } })
    }
    LaunchedEffect(reactionController.error) {
        reactionController.error?.let { reactionController.error=null;feedback.showSnackbar(it) }
    }

    val preferences = remember(context) { context.getSharedPreferences("sautilink_live_video", Context.MODE_PRIVATE) }
    val presentations = rememberSessionScreenPresentationAccess()
    val hiddenPreferences = remember(context) { context.getSharedPreferences("sautilink_short_interests", Context.MODE_PRIVATE) }
    var hiddenPosts by remember(auth, accountId) { mutableStateOf(hiddenPreferences.getStringSet("hidden_$accountId", emptySet()).orEmpty().toSet()) }
    var offlineOpen by remember(auth, accountId) { mutableStateOf(false) }
    var reportPost by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var reportBusy by remember { mutableStateOf(false) }
    var reportError by remember { mutableStateOf<String?>(null) }
    var offlineSaved by remember { mutableStateOf(false) }
    val initial = rememberShortsInitialPresentation(auth, client, presentations.store, entry)
    val tabWarmRead = remember(auth,accountId,entry?.id,initial.clips.firstOrNull()?.mediaId) {
        if (entry == null) viewerSession?.tabPreparation?.snapshot(accountId,initial.clips.firstOrNull()?.mediaId,auth.mediaOrigin) else null
    }
    var clips by remember(auth, auth.account?.id) { mutableStateOf(initial.clips.filterNot { it.post.id in hiddenPosts }) }
    val collaborationRevisions by com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.revisions.collectAsState()
    LaunchedEffect(auth.account?.id,collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]) {
        if((collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]?:0L)==0L)return@LaunchedEffect
        val ids=clips.map{it.post}.filter{it.hasCollaboration||it.creators.isNotEmpty()}.map{it.id}.distinct()
        try {
            val fresh=client.collaborationMetadata(ids).associateBy{it.id}
            clips=clips.mapNotNull{clip->if(clip.post.id in ids)fresh[clip.post.id]?.let{clip.copy(post=it)} else clip}
        }catch(e:CancellationException){throw e}catch(_:Exception){}
    }

    var nextOffset by remember(auth, auth.account?.id) { mutableIntStateOf(initial.nextOffset) }
    var hasMore by remember(auth, auth.account?.id) { mutableStateOf(initial.hasMore) }
    var loading by remember(auth, auth.account?.id) { mutableStateOf(auth.account != null && clips.isEmpty()) }
    var error by remember(auth, auth.account?.id) { mutableStateOf<String?>(null) }
    var feedGeneration by remember(auth) { mutableIntStateOf(0) }
    var paginationError by remember(auth, auth.account?.id) { mutableStateOf<String?>(null) }
    var paginationLoading by remember(auth, auth.account?.id) { mutableStateOf(false) }
    var paginationGeneration by remember(auth) { mutableIntStateOf(0) }
    var reload by remember(auth) { mutableIntStateOf(0) }
    var pageRetry by remember(auth) { mutableIntStateOf(0) }
    var failedPageRetry by remember(auth, auth.account?.id) { mutableIntStateOf(-1) }
    var token by remember(auth, auth.account?.id) { mutableStateOf<String?>(donated?.read?.bearer ?: tabWarmRead?.bearer) }
    val muted = NativePlaybackPreferences.sessionMuted
    var autoplay by remember { mutableStateOf(preferences.getBoolean("autoplay", true)) }
    var quality by remember { mutableStateOf(preferences.getString("quality", "auto") ?: "auto") }
    var qualityOpen by remember { mutableStateOf(false) }
    var captionsEnabled by remember { mutableStateOf(preferences.getBoolean("captions", false)) }
    var captionsAvailable by remember { mutableStateOf(false) }
    val viewerActivity = remember(context) { generateSequence(context) { (it as? android.content.ContextWrapper)?.baseContext }
        .filterIsInstance<android.app.Activity>().firstOrNull() }
    var fullscreen by remember { mutableStateOf(false) }
    val originalOrientation = remember(viewerActivity) { viewerActivity?.requestedOrientation }
    androidx.activity.compose.BackHandler(fullscreen) {
        viewerActivity?.requestedOrientation = originalOrientation ?: android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        fullscreen = false
    }
    DisposableEffect(viewerActivity) { onDispose {
        if (fullscreen) viewerActivity?.requestedOrientation = originalOrientation ?: android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    } }
    var playbackSpeed by remember { mutableFloatStateOf(preferences.getFloat("playback_speed", 1f)
        .takeIf { it in ShortsPlaybackSpeeds } ?: 1f) }
    // All interaction state is server-confirmed. Unknown state never implies an Unlike/Undo.
    var likeStates by remember(auth, auth.account?.id) { mutableStateOf<Map<String, Boolean>>(emptyMap()) }
    var saveStates by remember(auth, auth.account?.id) { mutableStateOf<Map<String, Boolean>>(emptyMap()) }
    var repostStates by remember(auth, auth.account?.id) { mutableStateOf<Map<String, Boolean>>(emptyMap()) }
    var busyActions by remember(auth, auth.account?.id) { mutableStateOf<Set<String>>(emptySet()) }
    var commentsFor by remember(auth, auth.account?.id) { mutableStateOf<StagingFeedPost?>(null) }
    var commentCountSyncVersion by remember(auth, auth.account?.id) { mutableIntStateOf(0) }
    val commentStateHolder = key(auth.backend.id, auth.account?.id) { rememberSaveableStateHolder() }
    val canInteract = auth.backend == SautiBackend.PRODUCTION && auth.account != null && online

    fun togglePostAction(post: StagingFeedPost, kind:String) {
        if (!canInteract) { scope.launch {feedback.showSnackbar("Reconnect to interact with this video.")};return }
        val known=when(kind) {"like"->likeStates[post.id];"save"->saveStates[post.id];else->repostStates[post.id]}
        reactionController.toggle(post.id,kind,if(kind=="like") post.likes else if(kind=="repost") post.reposts else 0,known)
    }
    SideEffect {
        clips.take(6).forEach { row ->
            reactionController.seed(row.post.id,"like",likeStates[row.post.id],row.post.likes)
            reactionController.seed(row.post.id,"save",saveStates[row.post.id],0)
            reactionController.seed(row.post.id,"repost",repostStates[row.post.id],row.post.reposts)
        }
    }

    fun shareClip(post: StagingFeedPost, copyOnly: Boolean) {
        try {
            val url = actions.postShareUrl(post.id)
            if (copyOnly) {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(ClipData.newPlainText("SautiLink video", url))
                scope.launch { feedback.showSnackbar("Link copied") }
            } else {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, url)
                }
                context.startActivity(Intent.createChooser(intent, "Share SautiLink video"))
            }
        } catch (_: Exception) {
            scope.launch { feedback.showSnackbar("Could not share this video.") }
        }
    }

    LaunchedEffect(auth, auth.account?.id, reload, online) {
        val generation = ++feedGeneration
        if (auth.account == null) { clips = emptyList(); token = null; error = null; loading = false; return@LaunchedEffect }
        paginationError = null
        if (!online) { error = "Offline. Reconnect to play Short Videos."; loading = false; return@LaunchedEffect }
        loading = clips.isEmpty()
        try {
            val refreshedToken = auth.accessTokenForStagingRead()
            if (generation != feedGeneration) return@LaunchedEffect
            token = refreshedToken
            // A quick return keeps loaded pagination and the current page. The
            // credential is still read normally; no credential lives in UI state.
            if (reload == 0 && clips.isNotEmpty() && (client.cacheAgeMs("short_videos") ?: Long.MAX_VALUE) in 0L..44_999L) {
                error = null
                return@LaunchedEffect
            }
            if (reload > 0) client.beginRefresh("short_videos")
            val page = client.load("short_videos", 0)
            if (generation != feedGeneration) return@LaunchedEffect
            if (reload == 0 && clips.isNotEmpty()) {
                clips = com.sautilink.nativeapp.feature.home.mergeReturningFeedRows(
                    clips.map { it.post }.distinctBy { it.id }, page.posts).toLiveClips().filterNot { it.post.id in hiddenPosts }
                nextOffset = maxOf(nextOffset, page.nextOffset)
            } else {
                clips = page.posts.toLiveClips().filterNot { it.post.id in hiddenPosts }
                nextOffset = page.nextOffset
                hasMore = page.hasMore
            }
            error = null
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            if (generation == feedGeneration) error = e.message ?: "Could not load short videos."
        } finally {
            if (generation == feedGeneration) loading = false
        }
    }

    // Load failures own a separate page, never a label over a loaded video.
    // Retain it during pagination Retry so its index becomes the first new clip on success.
    val pager = rememberPagerState(initialPage = initial.page.coerceIn(0, clips.lastIndex.coerceAtLeast(0)), pageCount = {
        clips.size + if (clips.isNotEmpty() && (error != null || paginationError != null)) 1 else 0
    })
    // Activate the page nearest the viewport as soon as it crosses the snap
    // midpoint. Waiting for settledPage adds the rest of the fling animation
    // before a warmed source/decoder can even start on the incoming video.
    val playbackPage = pager.currentPage
    if (com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.observer != null) {
        LaunchedEffect(playbackPage) {
            clips.getOrNull(playbackPage)?.mediaId?.let { com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(it,
                com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.PAGE_CHANGED) }
        }
    }
    DisposableEffect(presentations, auth, accountId) {
        onDispose {
            if (accountId != null && auth.account?.id == accountId && clips.isNotEmpty()) {
                val start = (pager.settledPage - 12).coerceAtLeast(0)
                val tail = clips.drop(start)
                if (tail.size <= 120) presentations.save("short-videos", initial.revision,
                    ShortsReturnPresentation(tail, nextOffset, hasMore, pager.settledPage - start, entry?.id))
                else presentations.invalidate("short-videos") // Never truncate ahead then skip its raw pagination offsets.
            }
        }
    }
    LaunchedEffect(clips.getOrNull(playbackPage)?.mediaId) {
        if (clips.getOrNull(playbackPage) != null) {
            com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(
                clips[playbackPage].mediaId,
                com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.VIEWPORT_INTENT)
            try { token = auth.accessTokenForStagingRead() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (e: Exception) { error = e.message ?: "Sign in again to watch videos." }
        }
    }
    LaunchedEffect(auth, auth.account?.id, playbackPage, clips.size, nextOffset, hasMore, pageRetry, online, loading, error) {
        val generation = ++paginationGeneration
        paginationLoading = false
        if (!online || clips.isEmpty() || !hasMore || loading || error != null || (paginationError != null && pageRetry == failedPageRetry) ||
            clips.lastIndex.toLong() - playbackPage > com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_READY_AHEAD) return@LaunchedEffect
        paginationLoading = true
        try {
            val page = client.load("short_videos", nextOffset)
            if (generation != paginationGeneration) return@LaunchedEffect
            clips = (clips + page.posts.toLiveClips().filterNot { it.post.id in hiddenPosts }).distinctBy { it.mediaId }
            hasMore = page.hasMore && page.nextOffset > nextOffset
            nextOffset = page.nextOffset
            paginationError = null
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            if (generation == paginationGeneration) {
                failedPageRetry = pageRetry
                paginationError = e.message ?: "Could not load more videos."
            }
        } finally {
            if (generation == paginationGeneration) paginationLoading = false
        }
    }

    val clip = clips.getOrNull(playbackPage)
    val useDonated = donationActive && donated!=null && !donated.closed && clip?.mediaId==donated.mediaId
    LaunchedEffect(clip?.mediaId,donated) {
        if(donated!=null && clip?.mediaId!=donated.mediaId) {
            donationActive=false
            engineAllowed=true // A fast swipe must not wait for the previous clip's frame.
        }
    }
    var playbackIntent by remember(auth, accountId, clip?.mediaId) { mutableStateOf<Boolean?>(if(useDonated) true else null) }
    val musicSession = com.sautilink.nativeapp.feature.music.LocalNativeMusicComposer.current
    val audioCoordinator = com.sautilink.nativeapp.feature.home.LocalNativeFeedPlayback.current
    val overlayBlocked = com.sautilink.nativeapp.ui.components.LocalNativePlaybackBlocked.current
    val wantsPlayback = commentsFor == null && !overlayBlocked && !qualityOpen && !offlineOpen && reportPost == null && (playbackIntent ?: autoplay)
    SideEffect { musicSession?.commentsOpen = commentsFor != null }
    DisposableEffect(musicSession) { onDispose { musicSession?.commentsOpen = false } }
    DisposableEffect(clip?.post?.id, musicSession, audioCoordinator) {
        val current = clip?.post
        val audioKey = "shorts-audio:${current?.id}"
        if (current != null) {
            musicSession?.visiblePosts?.set(audioKey, com.sautilink.nativeapp.feature.music.VisiblePostAudio(current.id, current.audio, 100, 0))
            audioCoordinator?.update(audioKey, com.sautilink.nativeapp.feature.home.NativeFeedPlaybackCoordinator.Candidate(current.id, 1f, 0f))
        }
        onDispose { musicSession?.visiblePosts?.remove(audioKey); audioCoordinator?.remove(audioKey) }
    }
    SideEffect {
        clip?.post?.id?.let { id ->
            if (wantsPlayback) { audioCoordinator?.resumeGroup(id); musicSession?.manualPost = id }
            else audioCoordinator?.pauseGroup(id)
        }
    }
    val accessToken = token
    // Current + fifty upcoming grants, with recent entries retained only
    // within this open viewer and their original owner/credential/deadline.
    // Immutable bytes remain separately bounded by the session replay pool.
    val originRead = remember(auth, accountId, entry?.id) { donated?.read ?: tabWarmRead ?: NativePlaybackRead() }
    val handoff = remember(auth, accountId) { linkedMapOf<String, NativePlaybackRead>().apply {
        entry?.let {put(it.mediaId, originRead)} ?: tabWarmRead?.source?.mediaId?.let { put(it,originRead) }
    } }
    val upcoming = com.sautilink.nativeapp.ui.components.videoReadyIndices(playbackPage, clips.size)
        .map { it to clips[it].mediaId }
    val retainedIds = ((playbackPage - 12).coerceAtLeast(0)..minOf(clips.lastIndex, playbackPage + com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_READY_AHEAD))
        .mapNotNull { clips.getOrNull(it)?.mediaId }.toSet()
    handoff.keys.toList().filterNot(retainedIds::contains).forEach(handoff::remove)
    val currentRead = clip?.let { handoff.getOrPut(it.mediaId) { NativePlaybackRead() } }
    val playbackRead = rememberNativePlaybackSource(auth, clip?.mediaId,
        clip?.let { "/api/sauti-media/${it.mediaId}/playback" },
        enabled = accessToken != null && clip != null && online && lifecycleState.isAtLeast(Lifecycle.State.STARTED),
        fallbackPath = clip?.let { "/api/sauti-media/${it.mediaId}" }, retainedRead = currentRead,
        keepReturnBootstrap = true)
    com.sautilink.nativeapp.feature.home.RecordNativePostView(
        clip?.post?.id, clip?.post?.authorId,
        wantsPlayback && lifecycleState.isAtLeast(Lifecycle.State.RESUMED) && online &&
            musicSession?.currentVideo(clip?.post?.id)?.let { it.playing && it.frameReady } == true)
    val streamSource = playbackRead.source
    val hls = streamSource?.hls == true
    val latestBearerState: State<String?> = rememberUpdatedState(playbackRead.bearer ?: accessToken)
    val replayOwner = com.sautilink.nativeapp.ui.components.LocalNativeVideoReplayOwner.current
    val engine: ShortsPlaybackEngine? = remember(auth, accountId, accessToken, replayOwner,engineAllowed) {
        if(!engineAllowed) null else createShortsPlaybackEngine(context, auth, accountId, accessToken, replayOwner,
            authorizationToken = { latestBearerState.value }, muted = muted, quality = quality)
    }
    val resources: NativeVideoPlaybackResources? = if(useDonated) donated?.resources else engine?.resources
    val preloading: NativeShortsPreloading? = engine?.preloading
    val player: ExoPlayer? = if(useDonated) donated?.player else engine?.player
    SideEffect {
        if (clip?.mediaId == entry?.mediaId && entry != null) player?.videoFormat?.takeIf { it.width > 0 && it.height > 0 }?.let {
            originRead.returnDimensions = com.sautilink.nativeapp.ui.components.NativeVideoDimensions(it.width, it.height)
        }
    }
    SideEffect {if(useDonated) donated?.updateBearer(latestBearerState.value)}
    val playbackOwner = remember(player) { accountId }
    val currentVideoView=remember(player) {arrayOfNulls<PlayerView>(1)}
    var returnCaptured by remember(auth, accountId, entry?.id) { mutableStateOf(false) }
    val cacheReturn = {
        if (accountId != null && auth.account?.id == accountId) {
            player?.currentMediaItem?.mediaId?.let { id ->
                viewerSession?.positions?.set(id, player.currentPosition.coerceAtLeast(0L))
            }
            entry?.let {
                viewerSession?.offerReturnRead(it.mediaId,
                    com.sautilink.nativeapp.ui.components.nativePlaybackReturnSnapshot(originRead, accountId,
                        it.mediaId, auth.mediaOrigin, System.currentTimeMillis()))
            }
        }
    }
    val latestCacheReturn by rememberUpdatedState(cacheReturn)
    DisposableEffect(viewerSession, entry?.id) { onDispose { if (!returnCaptured) latestCacheReturn() } }
    val returnToFeed = {
        entry?.mediaId?.let { com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(it,
            com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_TAP) }
        cacheReturn(); returnCaptured = true
        val liveReturn = donated?.takeIf {
            useDonated && entry != null && entry.posts.count { post -> post.media.any { media -> media.id == entry.mediaId } } == 1
        }?.offerForHome()
        liveReturn?.let { viewerSession?.offerHomePlayback(it) }
        // Stop the decoder while its Surface is valid. Releasing it only after
        // Android destroys that Surface can stall the Home navigation frame.
        currentVideoView[0]?.let { com.sautilink.nativeapp.feature.home.detachNativeFeedPlayerView(it, preservePlayback = liveReturn != null) }
        onBack()
    }
    androidx.activity.compose.BackHandler(!fullscreen && commentsFor == null && !qualityOpen &&
        !offlineOpen && reportPost == null && !overlayBlocked) { returnToFeed() }
    val recentFrames=remember(auth,accountId) {mutableStateMapOf<String,android.graphics.Bitmap>()}
    val actualQuality = rememberVideoPlaybackQuality(player)
    val streamQualities = rememberNativeHlsQualities(player)
    // Error ownership follows this decoder, including Media3's error-clear event after Retry.
    var playbackError by remember(player) {
        mutableStateOf(player?.playerError?.let { "This video could not be played." })
    }
    var recoveringGateway by remember(player) { mutableStateOf(false) }
    val latestPlaybackRead by rememberUpdatedState(playbackRead)
    val latestClipMediaId by rememberUpdatedState(clip?.mediaId)
    val latestPreloading by rememberUpdatedState(preloading)
    LaunchedEffect(player, clip?.mediaId, playbackRead.denied) {
        if (player?.currentMediaItem?.mediaId != clip?.mediaId) {
            // A cancelled/failed previous loader cannot own the incoming page's HUD.
            playbackError = if (playbackRead.denied) "This video is no longer available." else null
            recoveringGateway = false
        }
    }
    var playing by remember(player) { mutableStateOf(player?.isPlaying == true) }
    var playbackState by remember(player) { mutableIntStateOf(player?.playbackState ?: Player.STATE_IDLE) }
    var playbackRequested by remember(player) { mutableStateOf(player?.playWhenReady == true) }
    var playbackSuppressed by remember(player) {
        mutableStateOf((player?.playbackSuppressionReason ?: Player.PLAYBACK_SUPPRESSION_REASON_NONE) != Player.PLAYBACK_SUPPRESSION_REASON_NONE)
    }
    var currentMediaId by remember(player) { mutableStateOf(player?.currentMediaItem?.mediaId) }
    var renderedMediaId by remember(player) { mutableStateOf<String?>(null) }
    NativeHlsQualitySelection(player, hls, NativeVideoQualityPolicy.normalizePreference(quality),
        startupDimensions = playbackRead.returnDimensions, startupMediaId = clip?.mediaId)
    var viewerStarted by remember(auth, accountId, entry?.id) { mutableStateOf(false) }
    LaunchedEffect(donated,renderedMediaId) {
        if(donated!=null && renderedMediaId==donated.mediaId) {
            // Wait for the transferred Surface's real frame, not just a scheduled
            // Compose frame. Building lookahead earlier can delay that first layout.
            kotlinx.coroutines.delay(400L);engineAllowed=true
        }
    }
    LaunchedEffect(pager.isScrollInProgress,player) {
        if(pager.isScrollInProgress && player!=null && auth.account?.id==playbackOwner) {
            val id=player.currentMediaItem?.mediaId
            if(id!=null && renderedMediaId==id) com.sautilink.nativeapp.feature.home.captureFeedVideoFrame(currentVideoView[0], 480) { bitmap ->
                if(bitmap!=null && auth.account?.id==playbackOwner) {
                    recentFrames.remove(id);recentFrames[id]=bitmap
                    viewerSession?.rememberFrame(id, bitmap)
                    while(recentFrames.size>3) recentFrames.remove(recentFrames.keys.first())
                }
            }
        }
    }


    DisposableEffect(player) {
        if (player == null) onDispose { } else {
            fun observeDisplaySize() {
                if (auth.account?.id == playbackOwner) player.currentMediaItem?.mediaId?.let {
                    viewerSession?.displayGeometry?.observe(it, player.videoSize)
                }
            }
            observeDisplaySize()
            val listener = object : Player.Listener {
                override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) { observeDisplaySize() }
                // Include playWhenReady-only pause events and media switches, not just buffering changes.
                override fun onEvents(player: Player, events: Player.Events) {
                    playbackState = player.playbackState
                    playbackRequested = player.playWhenReady
                    playbackSuppressed = player.playbackSuppressionReason != Player.PLAYBACK_SUPPRESSION_REASON_NONE
                    currentMediaId = player.currentMediaItem?.mediaId
                    captionsAvailable = player.currentTracks.groups.any { group ->
                        group.type == androidx.media3.common.C.TRACK_TYPE_TEXT && (0 until group.length).any { group.isTrackSupported(it) }
                    }
                    val ownsPage = latestClipMediaId != null && currentMediaId == latestClipMediaId
                    if (player.playerError == null || !ownsPage) recoveringGateway = false
                    playbackError = when {
                        latestPlaybackRead.denied -> "This video is no longer available."
                        !ownsPage || recoveringGateway -> null
                        else -> player.playerError?.let { "This video could not be played." }
                    }
                    // Let Media3 drain the final samples and repeat. Playback may briefly
                    // pass the rounded timeline end; only explicit seek commands are clamped.
                }
                override fun onIsPlayingChanged(isPlaying: Boolean) { playing = isPlaying }
                override fun onRenderedFirstFrame() {
                    viewerStarted = true
                    renderedMediaId = player.currentMediaItem?.mediaId
                    renderedMediaId?.let { com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(it,
                        com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.FIRST_FRAME) }
                }
                override fun onPlayerError(e: PlaybackException) {
                    logVideoPlaybackFailure(VideoPlaybackScope.SHORTS, e, player)
                    val failedId = player.currentMediaItem?.mediaId
                    if (failedId != null && failedId == latestClipMediaId && auth.account?.id == playbackOwner) {
                        latestPreloading?.discardFailed(failedId)
                        recoveringGateway = recoverNativeVideoGatewayFailure(latestPlaybackRead, playbackOwner,
                            auth.mediaOrigin, failedId, "/api/sauti-media/$failedId", nativeVideoHttpStatus(e))
                        if (recoveringGateway) renderedMediaId = null
                    } else {
                        recoveringGateway = false
                        playbackError = if (latestPlaybackRead.denied) "This video is no longer available." else null
                        return
                    }
                    playbackError = if (recoveringGateway) null else "This video could not be played."
                }
            }
            player.addListener(listener)
            onDispose {
                if(auth.account?.id==playbackOwner) player.currentMediaItem?.mediaId?.let {
                    viewerSession?.positions?.set(it,if(donated?.owns(player)==true && donated.closed) donated.finalPosition else player.currentPosition.coerceAtLeast(0L))
                }
                player.removeListener(listener)
            }
        }
    }
    DisposableEffect(engine) {onDispose {
        if (engine != null) {
            val originId = entry?.mediaId ?: ""
            com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(originId,
                com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.ENGINE_RETIRE_BEGIN)
            engine.close()
            com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(originId,
                com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.ENGINE_RETIRE_END)
        }
    }}
    DisposableEffect(donated,useDonated) {onDispose {if(useDonated && donated?.returningHome != true) donated?.close()}}
    DisposableEffect(owner, player) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) player?.pause()
        }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    com.sautilink.nativeapp.feature.music.BindNativePostVolume(player,clip?.post?.audio?.originalVolume ?: 1f)
    LaunchedEffect(player, playbackSpeed) { player?.setPlaybackSpeed(playbackSpeed) }
    LaunchedEffect(player, captionsEnabled) {
        player?.let { it.trackSelectionParameters = it.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, !captionsEnabled).build() }
    }
    // Shorts loop in place. Only the viewer's swipe changes the pager page.
    LaunchedEffect(player) { player?.repeatMode = Player.REPEAT_MODE_ONE }
    LaunchedEffect(qualityOpen, offlineOpen, clip?.mediaId, accountId) {
        offlineSaved = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            clip?.let { NativeOfflineShorts.contains(context, accountId, it.mediaId) } ?: false
        }
    }
    clip?.let { selectedClip ->
        com.sautilink.nativeapp.feature.music.BindNativePostVideoClock(player, selectedClip.post.id, selectedClip.mediaId,
            current = true, frameReady = renderedMediaId == selectedClip.mediaId, playing = playing,
            durationMs = selectedClip.post.media.firstOrNull { it.id == selectedClip.mediaId }?.durationMs ?: 0L)
    }
    val authorMetadata = rememberShortsAuthorMetadata(auth, actions, reload, player,
        lifecycleState.isAtLeast(Lifecycle.State.STARTED), online, clip?.post,
        currentFrameReady = clip != null && renderedMediaId == clip.mediaId,
        wantsPlayback = wantsPlayback,
        nearbyPosts = clips.drop(playbackPage).take(6).map { it.post },initialFollows=entry?.follows.orEmpty())
    val statusWindow = clips.drop(playbackPage).take(6).map { it.post.id }.distinct()
    val readingStatuses = remember(auth, auth.account?.id) { mutableStateListOf<String>() }
    LaunchedEffect(auth.account?.id, statusWindow, online) {
        val accountId = auth.account?.id ?: return@LaunchedEffect
        if (!canInteract) return@LaunchedEffect
        // Keep batches alive across a page handoff. Only loaded feed IDs are
        // read and the current account must still own the response.
        listOf("like", "save", "repost").forEach { kind ->
            val known = when (kind) { "like" -> likeStates; "save" -> saveStates; else -> repostStates }
            val ids = statusWindow.filter { it !in known && "$kind:$it" !in readingStatuses }
            if (ids.isNotEmpty()) {
                val keys = ids.map { "$kind:$it" }
                val readRevisions = ids.associateWith { reactionController.state(it,kind)?.revision }
                readingStatuses += keys
                scope.launch {
                    try {
                        val states = withTimeout(18_000L) { when (kind) {
                            "like" -> actions.getLikeStates(ids)
                            "save" -> actions.getSavedStates(ids)
                            else -> actions.getRepostStates(ids)
                        } }
                        if (auth.account?.id == accountId) states.forEach { (id,active) ->
                            val post=clips.firstOrNull {it.post.id==id}?.post
                            reactionController.acceptRead(id,kind,active,if(kind=="like") post?.likes ?: 0 else if(kind=="repost") post?.reposts ?: 0 else 0,readRevisions[id])
                        }
                        if (auth.account?.id == accountId) when (kind) {
                            "like" -> likeStates = states + likeStates
                            "save" -> saveStates = states + saveStates
                            else -> repostStates = states + repostStates
                        }
                    } catch (_: TimeoutCancellationException) { /* Tap to retry the read. */ }
                    catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { /* Unknown stays distinct from unselected. */ }
                    finally { readingStatuses -= keys }
                }
            }
        }
    }
    val selectedMedia = clip?.let { selected -> selected.post.media.firstOrNull { it.id == selected.mediaId } }
    val metadata = NativeVideoMetadata(selectedMedia?.width ?: 0, selectedMedia?.height ?: 0,
        selectedMedia?.durationMs ?: 0L)
    val preference = NativeVideoQualityPolicy.normalizePreference(quality)
    var appliedPreference by remember(player, clip?.mediaId) { mutableStateOf<String?>(null) }
    val network = com.sautilink.nativeapp.ui.components.rememberNativeVideoNetwork()
    upcoming.forEach { (_, id) -> handoff.getOrPut(id) { NativePlaybackRead() } }
    PrepareNextShort(auth, upcoming, handoff, accessToken, player, engine?.resources, preloading,
        playbackPage, clip?.mediaId, network, lifecycleState.isAtLeast(Lifecycle.State.STARTED),
        online, autoplay && wantsPlayback, preference, playbackRead.denied, viewerStarted)
    val baseQuality = remember(clip?.mediaId, preference) {
        NativeVideoQualityPolicy.selectQuality(preference, metadata, network)
    }
    val selectedQuality = rememberVideoRecoveryQuality(player, playbackOwner, clip?.mediaId, metadata, preference, baseQuality,
        enabled = !hls && preference == "auto", online = online, eligible = online && wantsPlayback &&
            lifecycleState.isAtLeast(Lifecycle.State.STARTED), requested = playbackRequested,
        playing = playing, playbackState = playbackState, suppressed = playbackSuppressed,
        hasError = playbackError != null) {
        auth.account?.id == playbackOwner && online && wantsPlayback &&
            clips.getOrNull(playbackPage)?.mediaId == clip?.mediaId &&
            owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
    }
    val inheritedPreference = remember(donated) {preference}
    val inheritedSource = remember(donated) {donated?.read?.source}
    val inheritedUri = remember(donated) {donated?.player?.currentMediaItem?.localConfiguration?.uri?.toString()}
    val sourceUri = if(useDonated && preference==inheritedPreference && streamSource===inheritedSource) inheritedUri
        else if (hls) streamSource?.url else clip?.takeIf { streamSource != null }?.let {
        auth.mediaOrigin + videoPlaybackPath("/api/sauti-media/${it.mediaId}", selectedQuality) }
    LaunchedEffect(player, clip?.mediaId, sourceUri, preference, online, playbackRead.denied) {
        if (player == null || clip == null || !online || auth.account?.id != playbackOwner) {
            player?.pause(); return@LaunchedEffect
        }
        val sameClip = player.currentMediaItem?.mediaId == clip.mediaId
        if (playbackRead.denied) { playbackError = "This video is no longer available."; player.stop(); return@LaunchedEffect }
        val uri = sourceUri ?: run { if (!sameClip) { player.stop(); player.clearMediaItems(); renderedMediaId = null }; return@LaunchedEffect }
        streamSource?.let { resources?.hlsGrants?.authorize(
            com.sautilink.nativeapp.ui.components.nativePlaybackBootstrapSource(playbackRead, it,
                playbackOwner.orEmpty(), clip.mediaId, auth.mediaOrigin, "/api/sauti-media/${clip.mediaId}/playback", System.currentTimeMillis())) }
        val explicitChoice = !hls && appliedPreference != null && appliedPreference != preference
        val changedSource = player.currentMediaItem?.localConfiguration?.uri?.toString() != uri
        if (sameClip && player.playerError != null && !explicitChoice && !changedSource) return@LaunchedEffect
        if (sameClip && player.playerError == null && player.currentMediaItem?.localConfiguration?.uri?.toString() == uri) {
            appliedPreference = preference
            return@LaunchedEffect
        }
        playbackError = null
        appliedPreference = preference
        if (!sameClip) renderedMediaId = null
        com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(clip.mediaId,
            com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.SOURCE_PREPARE)
        val requested = videoPlaybackRequested(wantsPlayback, autoplay, online,
            owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED), currentMedia = true, hasError = false)
        if(!sameClip && auth.account?.id==playbackOwner) player.currentMediaItem?.mediaId?.let {previous ->
            viewerSession?.positions?.set(previous,player.currentPosition.coerceAtLeast(0L))
            // Return on the most recently watched rendition, including an Auto
            // upgrade since the first frame, before adapting normally again.
            player.videoFormat?.takeIf { it.width > 0 && it.height > 0 }?.let { format ->
                handoff[previous]?.returnDimensions = com.sautilink.nativeapp.ui.components.NativeVideoDimensions(format.width, format.height)
            }
        }
        val position = if (sameClip) player.currentPosition.coerceAtLeast(0L)
            else viewerSession?.positions?.get(clip.mediaId) ?: entry?.takeIf {it.mediaId==clip.mediaId}?.position ?: 0L
        val attached = streamSource?.takeIf { hls }?.let {
            preloading?.attachTo(player, it, playbackPage, position, requested)
        } == true
        if (!attached) replaceVideoPlaybackSource(player, MediaItem.Builder().setMediaId(clip.mediaId).setUri(uri)
            .setMimeType(if (hls) androidx.media3.common.MimeTypes.APPLICATION_M3U8 else androidx.media3.common.MimeTypes.VIDEO_MP4).build(),
            keepPosition = sameClip, requested = requested)
        if (!attached && !sameClip && position>0) player.seekTo(position)
    }
    LaunchedEffect(player, wantsPlayback, online, clip?.mediaId, lifecycleState, sourceUri) {
        if (player == null) return@LaunchedEffect
        player.playWhenReady = videoPlaybackRequested(wantsPlayback, autoplay, online,
            owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED),
            currentMedia = clip != null && sourceUri != null && auth.account?.id == playbackOwner && player.currentMediaItem?.mediaId == clip.mediaId,
            hasError = player.playerError != null)
    }

    val downloadAction = clip?.let { rememberShortVideoDownloadAction(auth, it.mediaId, it.post.id, com.sautilink.nativeapp.feature.collaboration.collaborationDownloadLabel(it.post.creators,it.post.authorHandle), it.post.audio) }
    val navClearance = LocalFloatingNavigationPadding.current
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black)) {
        // Keep full-sized actions below the toolbar when landscape reduces height.
        val compactRail = maxHeight - navClearance < 456.dp
        if (auth.account == null) {
            Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text("Sign in to watch Short Videos", color = Color.White, style = MaterialTheme.typography.titleLarge)
                Button(onClick = onSignIn) { Text("Sign in") }
            }
        } else if (clips.isEmpty()) {
            Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (loading) SautiSkeletonBlock(Modifier.fillMaxWidth().height(180.dp))
                else Text(error ?: "No short videos yet.", color = Color.White)
                if (!loading) Button(onClick = { reload++ }) { Text("Retry") }
                if (!loading) TextButton(onClick = { offlineOpen = true }) { Text("Offline videos", color = Color.White) }
            }
        } else {
            if (player != null && clip != null && online) NativeShortsVideoSurface(player, clip.mediaId, playing, pager,
                onView = { currentVideoView[0] = it }, modifier = Modifier.fillMaxSize())
            VerticalPager(state = pager, modifier = Modifier.fillMaxSize().testTag("shorts-pager")) { page ->
                val item = clips.getOrNull(page)
                if (item == null) {
                    if (error != null || paginationError != null) ShortVideosRetryPage(online, loading || paginationLoading) {
                        if (error != null) reload++ else pageRetry++
                    }
                    return@VerticalPager
                }
                Box(Modifier.fillMaxSize().background(if (page == playbackPage) Color.Transparent else Color.Black)) {
                    var captionExpanded by remember(item.mediaId) {mutableStateOf(false)}
                    var seeking by remember(item.mediaId) {mutableStateOf(false)}
                    val chromeAlpha by androidx.compose.animation.core.animateFloatAsState(if(seeking) 0f else 1f,
                        animationSpec=androidx.compose.animation.core.tween(120),label="Scrubbing controls")
                    val captionShade by androidx.compose.animation.core.animateFloatAsState(if(captionExpanded && !seeking) .4f else 0f,
                        animationSpec=androidx.compose.animation.core.tween(180),label="Caption shade")

                    if (page != playbackPage && recentFrames[item.mediaId] == null && viewerSession?.recentFrame(item.mediaId) == null && entry?.mediaId != item.mediaId)
                        ShortVideoCover(auth, item.mediaId, Modifier.fillMaxSize())
                    if (page == playbackPage && player != null && online) {
                        if (renderedMediaId != item.mediaId && recentFrames[item.mediaId]==null && viewerSession?.recentFrame(item.mediaId)==null &&
                            entry?.takeIf {it.mediaId==item.mediaId}?.poster==null)
                            ShortVideoCover(auth, item.mediaId, Modifier.fillMaxSize())
                        val downloadVideo = rememberShortVideoDownloadAction(auth, item.mediaId, item.post.id, com.sautilink.nativeapp.feature.collaboration.collaborationDownloadLabel(item.post.creators,item.post.authorHandle), item.post.audio)
                        SautiVideoGestureSurface(Modifier.fillMaxSize(),
                            playbackLabel = if (playbackRequested) "Pause video" else "Play video",
                            onPlayback = {
                                playbackIntent = !player.playWhenReady
                                if (player.playWhenReady) player.pause() else if (player.playerError == null) player.play()
                            },
                            onTap = { _, _ ->
                                playbackIntent = !player.playWhenReady
                                if (player.playWhenReady) player.pause() else if (player.playerError == null) player.play()
                            },
                            onSeek = { delta ->
                                if (player.isCurrentMediaItemSeekable) {
                                    player.seekTo(videoSeekTarget(player.currentPosition, delta, player.duration)); true
                                } else false
                            },
                            onLike = if (canInteract) ({
                                reactionController.like(item.post.id, item.post.likes, likeStates[item.post.id])
                            }) else null,
                            onLongPress = downloadVideo) {
                            val showBuffering = (recoveringGateway || playbackRead.loading || playbackState == Player.STATE_BUFFERING && playbackRequested &&
                                !playbackSuppressed && currentMediaId == item.mediaId &&
                                lifecycleState.isAtLeast(Lifecycle.State.STARTED)) && playbackError == null
                            if (showBuffering) VideoBufferingOverlay(true)
                            else if (!playing && commentsFor == null && playbackError == null) Icon(Icons.Rounded.PlayArrow,
                                "Play video", Modifier.size(58.dp), tint = Color.White)
                            else if (playbackError != null) Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(playbackError.orEmpty(), color = Color.White)
                                TextButton(onClick = {
                                    if (auth.account?.id == playbackOwner &&
                                        clips.getOrNull(playbackPage)?.mediaId == item.mediaId) {
                                        playbackIntent = true
                                        playbackError = null
                                        recoveringGateway = false
                                        preloading?.discardFailed(item.mediaId)
                                        playbackRead.retry()
                                        if (sourceUri != null) replaceVideoPlaybackSource(player, MediaItem.Builder().setMediaId(item.mediaId)
                                            .setUri(sourceUri).setMimeType(if (hls) androidx.media3.common.MimeTypes.APPLICATION_M3U8 else androidx.media3.common.MimeTypes.VIDEO_MP4).build(),
                                            keepPosition = true, requested = online && owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
                                    }
                                }) { Text("Retry playback") }
                            }
                        }
                    }
                    if (!online && page == playbackPage) {
                        Text("Offline. Reconnect to play this video.", color = Color.White,
                            modifier = Modifier.align(Alignment.Center).padding(24.dp))
                    }
                    val launchPoster=recentFrames[item.mediaId] ?: viewerSession?.recentFrame(item.mediaId) ?: entry?.takeIf {it.mediaId==item.mediaId}?.poster
                    val posterAlpha by androidx.compose.animation.core.animateFloatAsState(
                        if(renderedMediaId==item.mediaId) 0f else 1f,
                        animationSpec=androidx.compose.animation.core.tween(110),label="Video handoff")
                    if(launchPoster!=null && posterAlpha>0f) androidx.compose.foundation.Image(
                        launchPoster.asImageBitmap(),null,modifier=Modifier.fillMaxSize().graphicsLayer {
                            alpha=posterAlpha
                            // One image has no overlapping drawing: fade it
                            // directly instead of allocating a viewport FBO.
                            compositingStrategy=androidx.compose.ui.graphics.CompositingStrategy.ModulateAlpha
                        },
                        contentScale=androidx.compose.ui.layout.ContentScale.Fit)
                    if(captionShade>0f) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha=captionShade)))
                    Box(Modifier.fillMaxWidth().height(290.dp).align(Alignment.BottomCenter).graphicsLayer {alpha=chromeAlpha}
                        .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .82f)))))
                    Column(Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(horizontal = 15.dp)
                        .graphicsLayer {alpha=chromeAlpha}.padding(bottom = 76.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        ShortsAuthorIdentityRow(auth, item.post, authorMetadata.ranks[item.post.id],
                            authorMetadata.followFor(item.post.authorId),
                            recommendedFeed = item.post.id !in explicitEntryPosts,
                            enabled = canInteract && page == playbackPage && lifecycleState.isAtLeast(Lifecycle.State.STARTED),
                            onOpenProfile = onOpenProfile,
                            onFollow = { if (canInteract && page == playbackPage) scope.launch {
                                if (authorMetadata.follow(item.post) == ShortsFollowResult.FAILED)
                                    feedback.showSnackbar("Follow could not be confirmed. Check status before trying again.")
                            } }, onRetryRead = { if (canInteract && page == playbackPage) scope.launch {
                                authorMetadata.readFollow(item.post.authorId)
                            } })
                        if (item.post.body.isNotBlank()) com.sautilink.nativeapp.ui.components.SautiPostText(item.post.body,
                            color = Color.White, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 15.sp, lineHeight = 21.sp),
                            maxLines = if (compactRail) 1 else 2, overflow = TextOverflow.Ellipsis, expandedMaxHeight = 160.dp,
                            tapToExpand=true,onExpandedChange={captionExpanded=it})
                        val likeReaction=reactionController.state(item.post.id,"like")
                        val saveReaction=reactionController.state(item.post.id,"save")
                        val repostReaction=reactionController.state(item.post.id,"repost")
                        ShortsActionBar(likeReaction?.visibleCount ?: item.post.likes, item.post.comments, repostReaction?.visibleCount ?: item.post.reposts,
                            liked = likeReaction?.desired ?: (likeStates[item.post.id] == true), reposted = repostReaction?.desired ?: (repostStates[item.post.id] == true),
                            saved = saveReaction?.desired ?: (saveStates[item.post.id] == true), likeKnown = likeReaction?.desired != null && !likeReaction.uncertain,
                            repostKnown = repostReaction?.desired != null && !repostReaction.uncertain, saveKnown = saveReaction?.desired != null && !saveReaction.uncertain,
                            likePending = "like:${item.post.id}" in readingStatuses || "like:${item.post.id}" in busyActions,
                            repostPending = "repost:${item.post.id}" in readingStatuses || "repost:${item.post.id}" in busyActions,
                            savePending = "save:${item.post.id}" in readingStatuses || "save:${item.post.id}" in busyActions,
                            likeEnabled = canInteract,
                            repostEnabled = canInteract,
                            saveEnabled = canInteract,
                            onLike = { togglePostAction(item.post, "like") }, onComments = { commentsFor = item.post },
                            onRepost = { togglePostAction(item.post, "repost") }, onShare = { shareClip(item.post, false) },
                            onSave = { togglePostAction(item.post, "save") })
                    }
                    if (page == playbackPage && player != null && online) {
                        ShortsBottomPlayback(player, paused = !playbackRequested, playbackSpeed, muted,
                            onPlay = { playbackIntent = !player.playWhenReady
                                if (player.playWhenReady) player.pause() else if (player.playerError == null) player.play() },
                            onSpeed = { qualityOpen = true }, onMute = NativePlaybackPreferences::toggleSessionSound,
                            onFullscreen = {
                                fullscreen = !fullscreen
                                viewerActivity?.requestedOrientation = if (fullscreen)
                                    android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                                else originalOrientation ?: android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                            }, modifier = Modifier.align(Alignment.BottomCenter), fullscreen = fullscreen,onSeekingChanged={seeking=it})
                    }
                }
            }
        }
        SnackbarHost(hostState = feedback,
            modifier = Modifier.align(Alignment.TopCenter).padding(top = 54.dp))
        Row(Modifier.fillMaxWidth().align(Alignment.TopCenter).padding(horizontal = 15.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            ShortsCircleButton(Icons.AutoMirrored.Rounded.ArrowBack, "Back", returnToFeed)
            ShortsCircleButton(Icons.Rounded.MoreHoriz, "Video options", { qualityOpen = true })
        }
    }
    val selectedPost = commentsFor
    if (selectedPost != null) commentStateHolder.SaveableStateProvider(selectedPost.id) {
        PostCommentsSheet(post = selectedPost, actions = actions, auth = auth, allowWrite = canInteract,
            signedInUserId = auth.account?.id, onDismiss = { commentsFor = null }, onOpenProfile = onOpenProfile,
            onRootPosted = {}, onRootDeleted = {}, onCommentChanged = {
                val accountId = auth.account?.id
                val sequence = ++commentCountSyncVersion
                scope.launch {
                    try {
                        val total = withTimeout(12_000L) { actions.loadCommentCount(selectedPost.id) }
                        if (auth.account?.id == accountId && sequence == commentCountSyncVersion) {
                            clips = clips.map { item ->
                                if (item.post.id == selectedPost.id) item.copy(post = item.post.copy(comments = total)) else item
                            }
                        }
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { /* Keep the last confirmed count until feed refresh. */ }
                }
            })
    }
    var collaborationOpen by remember(clip?.post?.id){mutableStateOf(false)}
    if(collaborationOpen)clip?.post?.let{post->com.sautilink.nativeapp.feature.collaboration.CollaborationDialog(auth,post.id,{collaborationOpen=false})}
    if (qualityOpen) ShortsOptionsSheet(speed = playbackSpeed, preference = preference, currentQuality = actualQuality,
        qualities = if (hls) streamQualities.ifEmpty { streamSource?.qualities.orEmpty() }
            else NativeVideoQualityPolicy.availableQualities(metadata),
        captions = captionsEnabled, captionsAvailable = captionsAvailable, offline = offlineSaved,
        onSpeed = { playbackSpeed = it; preferences.edit().putFloat("playback_speed", it).apply() },
        onQuality = { quality = it; preferences.edit().putString("quality", it).apply() },
        onCaptions = { captionsEnabled = it; preferences.edit().putBoolean("captions", it).apply() },
        onPost = { clip?.post?.id?.let { qualityOpen = false; onOpenPost(it) } },
        onCollaboration=if(clip?.post?.let{it.hasCollaboration&&(it.authorId==auth.account?.id||it.creators.any{c->!c.masked&&c.id==auth.account?.id})}==true)
            ({qualityOpen=false;collaborationOpen=true}) else null,
        onDownload = { qualityOpen = false; downloadAction?.invoke() },
        onOffline = {
            qualityOpen = false
            clip?.let { selected ->
                if (!offlineSaved && !startOfflineShort(context, auth, selected.mediaId, selected.post.id))
                    scope.launch { feedback.showSnackbar("Could not start offline save. Check your connection or active download.") }
                offlineOpen = true
            }
        },
        onNotInterested = {
            clip?.let { selected ->
                hiddenPosts = (hiddenPosts + selected.post.id).toList().takeLast(500).toSet()
                hiddenPreferences.edit().putStringSet("hidden_$accountId", hiddenPosts).apply()
                clips = clips.filterNot { it.post.id == selected.post.id }
                presentations.store?.invalidate("short-videos")
                scope.launch { feedback.showSnackbar("This video is hidden from your Shorts.") }
            }
            qualityOpen = false
        },
        onReport = { reportPost = clip?.post?.id; reportError = null; qualityOpen = false },
        onDismiss = { qualityOpen = false })
    if (offlineOpen) OfflineShortsDialog(auth) { offlineOpen = false }
    if (reportPost != null) com.sautilink.nativeapp.feature.safety.NativeReportDialog("post", reportBusy, reportError,
        onDismiss = { if (!reportBusy) reportPost = null }, onSubmit = { reason, details ->
            val selected = reportPost
            if (selected != null && !reportBusy) {
                reportBusy = true
                scope.launch {
                    try {
                        com.sautilink.nativeapp.feature.safety.NativeSafetyClient(auth).report("post", selected, reason, details)
                        reportPost = null; feedback.showSnackbar("Report received. Thank you for helping keep SautiLink safe.")
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (error: Exception) { reportError = error.message ?: "Could not send report." }
                    finally { reportBusy = false }
                }
            }
        })
}

@Composable
private fun ShortVideosRetryPage(online: Boolean, loading: Boolean, onRetry: () -> Unit) {
    Column(Modifier.fillMaxSize().background(Color.Black).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically)) {
        Text(when {
            loading -> "Loading videos…"
            !online -> "Reconnect to load videos."
            else -> "Could not load videos."
        }, color = Color.White)
        Button(onClick = onRetry, enabled = online && !loading) { Text("Retry") }
    }
}

private fun List<StagingFeedPost>.toLiveClips(): List<LiveClip> = mapNotNull { post ->
    post.media.firstOrNull { it.kind == "video" }?.let { LiveClip(post, it.id) }
}
