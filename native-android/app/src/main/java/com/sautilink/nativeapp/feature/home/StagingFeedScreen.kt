package com.sautilink.nativeapp.feature.home

import com.sautilink.nativeapp.feature.videos.LocalNativeShortsSession
import com.sautilink.nativeapp.feature.videos.LocalShortsFeedContext
import com.sautilink.nativeapp.feature.videos.ShortsFeedContext

import com.sautilink.nativeapp.feature.music.postAudioVisibility
import com.sautilink.nativeapp.ui.components.SautiActionOutlineWidth
import com.sautilink.nativeapp.ui.components.SautiActionButtonShape
import com.sautilink.nativeapp.ui.components.SautiActionButtonHeight

import com.sautilink.nativeapp.ui.theme.sautiChromeInk
import android.content.Intent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import com.sautilink.nativeapp.ui.components.sautiActionFeedback
import com.sautilink.nativeapp.ui.components.SautiWordmark
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.NotificationsNone
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.FavoriteBorder
import com.sautilink.nativeapp.ui.components.SautiPostHeart
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Repeat
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.PeopleOutline
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import com.sautilink.nativeapp.ui.components.SautiPostIcons
import com.sautilink.nativeapp.ui.components.SautiPostActionRow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.input.nestedscroll.nestedScroll
import com.sautilink.nativeapp.ui.components.LocalHomeNavigationScroll
import com.sautilink.nativeapp.ui.components.HomeScrollFeedTabs
import com.sautilink.nativeapp.ui.components.rememberHomeNavigationScrollConnection
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingSessionState
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.ui.state.rememberSessionScreenPresentationAccess
import com.sautilink.nativeapp.feature.menu.AnimatedHamburgerButton
import com.sautilink.nativeapp.feature.stories.StoryProfileAvatarRing
import com.sautilink.nativeapp.ui.components.SautiPostSkeleton
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import com.sautilink.nativeapp.ui.theme.SautiShape
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.TimeoutCancellationException
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneOffset

@Composable
internal fun RoomsHomeShortcut(iconSize: androidx.compose.ui.unit.Dp = 25.dp, onOpen: () -> Unit) {
    IconButton(onClick = onOpen, modifier = Modifier.size(48.dp)) {
        Icon(Icons.Rounded.Groups, "Rooms", Modifier.size(iconSize), tint = sautiChromeInk())
    }
}

/** Explicit environment-isolated read-only feed; production and staging use different auth sessions. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StagingFeedScreen(
    auth: StagingAuthClient,
    onBack: () -> Unit,
    onSignIn: () -> Unit,
    asHome: Boolean = false,
    savedRequestVersion: Int = 0,
    requestedFeed: HomeFeedRequest? = null,
    onFeedRequestConsumed: (HomeFeedRequest) -> Unit = {},
    onOpenNotifications: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onOpenMenu: () -> Unit = {},
    onOpenVideos: () -> Unit = {},
    onOpenRooms: () -> Unit = {},
    onOpenDiscover: () -> Unit = {},
    onOpenProfile: (String) -> Unit = {},
    onOpenPost: (String) -> Unit = {}
) {
    val account = auth.account
    val accountId = account?.id
    val sessionState = auth.sessionState
    var mode by rememberSaveable(auth.backend.id) {
        mutableStateOf(requestedFeed?.takeIf { it.ownerId == accountId }?.mode ?: if (savedRequestVersion > 0 && auth.backend == SautiBackend.PRODUCTION)
            "saved" else "for_you")
    }
    LaunchedEffect(savedRequestVersion) {
        if (mode == "short_videos") mode = "for_you" // Retire saved old tab state.
        if (savedRequestVersion > 0 && auth.backend == SautiBackend.PRODUCTION) mode = "saved"
    }
    var refreshVersion by remember { mutableIntStateOf(0) }
    val requested = requestedFeed?.takeIf { it.ownerId == accountId }
    var appliedRequest by remember(auth, accountId) { mutableStateOf(requested) }
    LaunchedEffect(requested) {
        if (requested != null) {
            val laterIntent = appliedRequest !== requested
            appliedRequest = requested
            mode = requested.mode
            if (laterIntent) refreshVersion++
        }
    }
    val presentations = rememberSessionScreenPresentationAccess()
    val returnKey = "feed:$mode"
    val returnInitial: FeedReturnInitialState = remember(presentations, accountId, mode) {
        readFeedReturnPresentation(presentations.store, returnKey)
    }
    // A new feed/account must start with its own loading state. Otherwise one frame can
    // show the previous tab's posts or the empty-state card before LaunchedEffect runs.
    // A refresh starts a new read generation immediately. An older append's
    // late completion cannot leave the refreshed feed stuck in loadingMore.
    var loading by remember(accountId, mode, refreshVersion) { mutableStateOf(account != null) }
    var loadingMore by remember(accountId, mode, refreshVersion) { mutableStateOf(false) }
    var paginationError by remember(accountId, mode, refreshVersion) { mutableStateOf<String?>(null) }
    var error by remember(accountId, mode) { mutableStateOf<String?>(null) }
    var posts by remember(accountId, mode) { mutableStateOf<List<StagingFeedPost>>(returnInitial.snapshot.posts) }
    var offset by remember(accountId, mode) { mutableIntStateOf(returnInitial.snapshot.nextOffset) }
    var hasMore by remember(accountId, mode) { mutableStateOf(returnInitial.snapshot.hasMore) }
    val feedListState = rememberLazyListState(returnInitial.snapshot.firstIndex, returnInitial.snapshot.firstOffset)
    val homeNavigation = LocalHomeNavigationScroll.current.takeIf { asHome }
    val navigationScroll = rememberHomeNavigationScrollConnection(homeNavigation)
    LaunchedEffect(homeNavigation, mode, feedListState) {
        homeNavigation?.show()
        if (homeNavigation != null) snapshotFlow {
            feedListState.firstVisibleItemIndex == 0 && feedListState.firstVisibleItemScrollOffset == 0
        }.collect { atTop -> if (atTop) homeNavigation.show() }
    }
    var lastPresentedMode by rememberSaveable(auth.backend.id, accountId) { mutableStateOf(mode) }
    var userRefreshing by remember(auth, accountId, mode) { mutableStateOf(false) }
    var scrollAfterRefresh by remember(auth, accountId, mode) { mutableStateOf(false) }
    var newPostsAvailable by remember(auth, accountId, mode) { mutableStateOf(false) }
    var checkingNewPosts by remember(auth, accountId, mode) { mutableStateOf(false) }
    var newPostsError by remember(auth, accountId, mode) { mutableStateOf<String?>(null) }
    val autoplayReady = rememberFeedAutoplayReady(feedListState)
    val farFromTop by remember(feedListState) { derivedStateOf { feedListState.firstVisibleItemIndex >= 3 } }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val online = rememberNetworkAvailable()
    val client = remember(auth) { StagingFeedClient(auth) }
    val collaborationRevisions by com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.revisions.collectAsState()
    LaunchedEffect(accountId,mode,collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]) {
        if((collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]?:0L)==0L)return@LaunchedEffect
        val ids=posts.filter{it.hasCollaboration||it.creators.isNotEmpty()}.map{it.id}
        try {
            val fresh=client.collaborationMetadata(ids).associateBy{it.id}
            posts=posts.mapNotNull{if(it.id in ids)fresh[it.id] else it}
        }catch(e:CancellationException){throw e}catch(_:Exception){/* Keep established content on transient disconnect. */}
    }

    val newPostsTracker = remember(client, accountId, mode) {
        if (accountId == null) FeedNewPostsTracker() else client.freshness(mode)
    }
    val actions = remember(auth) { PostInteractionsClient(auth) }
    val canInteract = auth.backend == SautiBackend.PRODUCTION && account != null && online
    val lifecycleOwner = LocalLifecycleOwner.current
    val lifecycleState by lifecycleOwner.lifecycle.currentStateAsState()
    val canReadFollow = canInteract && sessionState == StagingSessionState.SIGNED_IN &&
        lifecycleState.isAtLeast(Lifecycle.State.STARTED)
    // Separate Like and Save state: one slow lookup never disables the other.
    var likeStates by remember(auth, accountId) { mutableStateOf<Map<String, Boolean>>(returnInitial.snapshot.liked) }
    var savedStates by remember(auth, accountId) { mutableStateOf<Map<String, Boolean>>(returnInitial.snapshot.saved) }
    var repostStates by remember(auth, accountId) { mutableStateOf<Map<String, Boolean>>(returnInitial.snapshot.reposted) }
    var followingStates by remember(auth, accountId) { mutableStateOf<Map<String, Boolean>>(restoredFeedFollowing(returnInitial.snapshot.following)) }
    var followFeedbackVersion by remember(auth, accountId) { mutableStateOf<Map<String, Int>>(returnInitial.snapshot.followFeedback) }
    // Pending intent is separate from the state confirmed by the server.
    var pendingFollowStates by remember(auth, accountId) { mutableStateOf<Map<String, Boolean>>(emptyMap()) }
    // Keep confirmed artwork across refresh/offline; a late GET cannot undo a confirmed tap.
    val actionStateVersions = remember(auth, accountId) { FeedActionVersions() }
    val viewerActions = LocalNativeShortsSession.current?.actions


    var actionReadKey by remember(auth, accountId) { mutableStateOf<Triple<String, Int, Int>?>(
        if (returnInitial.restored && (client.cacheAgeMs(mode) ?: Long.MAX_VALUE) < 45_000L) Triple(mode, 0, 0) else null) }
    var followReadError by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var followRetryVersion by remember(auth, accountId) { mutableIntStateOf(0) }
    var followReadInFlight by remember(auth, accountId) { mutableStateOf(false) }
    var followReadTransient by remember(auth, accountId) { mutableStateOf(false) }
    var failedFollowAuthors by remember(auth, accountId) { mutableStateOf<Set<String>>(emptySet()) }
    var followReadGeneration by remember(auth, accountId) { mutableIntStateOf(0) }
    var followRefreshKey by remember(auth, accountId) { mutableStateOf<Pair<Int, String>?>(null) }
    var likeReadError by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var savedReadError by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var repostReadError by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var repostCountSyncVersion by remember(auth, accountId) { mutableIntStateOf(0) }
    var actionError by remember(auth, accountId) { mutableStateOf<String?>(null) }
    var actionErrorPostId by remember(auth, accountId) { mutableStateOf<String?>(null) }
    LaunchedEffect(viewerActions?.error) {
        viewerActions?.error?.let { actionError=it;actionErrorPostId=null;viewerActions.error=null }
    }

    var actionRetryVersion by remember(auth, accountId) { mutableIntStateOf(0) }
    var busyKeys by remember(auth, accountId) { mutableStateOf<Set<String>>(emptySet()) }
    var commentsFor by remember(auth, accountId) { mutableStateOf<StagingFeedPost?>(null) }
    val musicSession = com.sautilink.nativeapp.feature.music.LocalNativeMusicComposer.current
    SideEffect { musicSession?.commentsOpen = commentsFor != null }
    DisposableEffect(musicSession) { onDispose { musicSession?.commentsOpen = false } }
    var commentCountSyncVersion by remember(auth, accountId) { mutableIntStateOf(0) }
    DisposableEffect(presentations, accountId, mode) {
        onDispose {
            if (accountId != null && auth.account?.id == accountId && posts.size <= MAX_RETURN_FEED_POSTS && posts.isNotEmpty()) {
                presentations.save(returnKey, returnInitial.revision, buildFeedReturnPresentation(
                    posts, offset, hasMore, feedListState.firstVisibleItemIndex,
                    feedListState.firstVisibleItemScrollOffset,
                    likeStates, savedStates, repostStates, followingStates, followFeedbackVersion,
                    busyKeys, pendingFollowStates))
            } else if (posts.size > MAX_RETURN_FEED_POSTS) presentations.invalidate(returnKey)
        }
    }

    val displayedPosts = if(mode=="saved") posts.filterNot {
        viewerActions?.state(it.id,"save")?.let {state ->state.confirmed==false && !state.pending}==true
    } else posts
    fun loadNextPage() {
        if (loading || loadingMore || !hasMore || !online || auth.account?.id != accountId) return
        val requestedUserId = accountId
        val requestedMode = mode
        val requestedRefresh = refreshVersion
        val requestedOffset = offset
        paginationError = null
        loadingMore = true
        scope.launch {
            try {
                val page = client.load(requestedMode, requestedOffset)
                if (auth.account?.id != requestedUserId || mode != requestedMode || refreshVersion != requestedRefresh) return@launch
                val known = posts.map { it.id }.toSet()
                posts = posts + page.posts.distinctBy { it.id }.filterNot { it.id in known }
                if (requestedMode == "saved") savedStates = savedStates + page.posts.associate { it.id to true }
                offset = page.nextOffset
                hasMore = page.hasMore && page.nextOffset > requestedOffset
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (auth.account?.id == requestedUserId && mode == requestedMode && refreshVersion == requestedRefresh)
                    paginationError = "Could not load the next posts. Try again."
            } finally {
                if (auth.account?.id == requestedUserId && mode == requestedMode && refreshVersion == requestedRefresh) loadingMore = false
            }
        }
    }
    val postPositions = remember(displayedPosts) { displayedPosts.mapIndexed { index, post -> post.id to index }.toMap() }
    LaunchedEffect(asHome, feedListState, postPositions, accountId, mode, refreshVersion, online) {
        snapshotFlow {
            val last = feedListState.layoutInfo.visibleItemsInfo.mapNotNull { postPositions[it.key] }.maxOrNull() ?: -1
            homeShouldPrefetch(displayedPosts.size, last, loading, loadingMore, hasMore, online, paginationError != null)
        }.collectLatest { ready -> if (ready) { delay(750L); loadNextPage() } }
    }
    DisposableEffect(homeNavigation, feedListState) {
        homeNavigation?.returnToTop = { scope.launch { feedListState.animateScrollToItem(0) } }
        onDispose { homeNavigation?.returnToTop = null; homeNavigation?.returnToTopVisible = false }
    }
    LaunchedEffect(homeNavigation, feedListState, postPositions) {
        if (homeNavigation != null) snapshotFlow {
            val first = feedListState.layoutInfo.visibleItemsInfo.mapNotNull { postPositions[it.key] }.minOrNull() ?: -1
            Triple(first, homeCanReturnToTop(first), feedListState.isScrollInProgress)
        }.collectLatest { (first, eligible, moving) ->
            homeNavigation.updateFirstPost(first, moving)
            if (!eligible) homeNavigation.returnToTopVisible = false
            else if (moving) homeNavigation.returnToTopVisible = true
            else { delay(900); homeNavigation.returnToTopVisible = false }
        }
    }
    val shownPostIds = remember(posts) { posts.map { it.id } }
    // Each request has a deadline and its own result/error. No mutation happens here.
    LaunchedEffect(auth, accountId, shownPostIds, actionRetryVersion, canInteract, refreshVersion, mode) {
        if (!canInteract || shownPostIds.isEmpty()) return@LaunchedEffect
        val expectedId = accountId
        val readVersions = actionStateVersions.snapshot()
        val viewerReadVersions = listOf("like","save","repost").associateWith { kind ->
            shownPostIds.associateWith {viewerActions?.state(it,kind)?.revision}
        }

        val key = Triple(mode, refreshVersion, actionRetryVersion)
        val force = actionReadKey != key
        actionReadKey = key
        val missingLikes = shownPostIds.filter { force || it !in likeStates }
        val missingSaved = shownPostIds.filter { force || it !in savedStates }
        val missingReposts = shownPostIds.filter { force || it !in repostStates }
        if (missingLikes.isNotEmpty()) {
            launch {
                try {
                    val loaded = withTimeout(18_000L) { actions.getLikeStates(missingLikes) }
                    if (auth.account?.id == expectedId) {
                        likeStates = actionStateVersions.reconcile("like", likeStates, loaded, readVersions)
                        loaded.forEach { (id,active) ->
                            val post=posts.firstOrNull {it.id==id}
                            viewerActions?.acceptRead(id,"like",active,post?.likes ?: 0,viewerReadVersions["like"]?.get(id))
                        }
                        likeReadError = null
                    }
                } catch (_: TimeoutCancellationException) {
                    likeReadError = "Like status timed out after 18 seconds. Tap Retry."
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (e: Exception) {
                    likeReadError = e.message ?: "Like status unavailable. Tap Retry."
                }
            }
        }
        if (missingSaved.isNotEmpty()) {
            launch {
                try {
                    val loaded = withTimeout(18_000L) { actions.getSavedStates(missingSaved) }
                    if (auth.account?.id == expectedId) {
                        savedStates = actionStateVersions.reconcile("saved", savedStates, loaded, readVersions)
                        loaded.forEach { (id,active) ->
                            val post=posts.firstOrNull {it.id==id}
                            viewerActions?.acceptRead(id,"save",active,0,viewerReadVersions["save"]?.get(id))
                        }
                        savedReadError = null
                    }
                } catch (_: TimeoutCancellationException) {
                    savedReadError = "Saved status timed out after 18 seconds. Tap Retry."
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (e: Exception) {
                    savedReadError = e.message ?: "Saved status unavailable. Tap Retry."
                }
            }
        }
        if (missingReposts.isNotEmpty()) {
            launch {
                try {
                    val loaded = withTimeout(18_000L) { actions.getRepostStates(missingReposts) }
                    if (auth.account?.id == expectedId) {
                        repostStates = actionStateVersions.reconcile("repost", repostStates, loaded, readVersions)
                        loaded.forEach { (id,active) ->
                            val post=posts.firstOrNull {it.id==id}
                            viewerActions?.acceptRead(id,"repost",active,post?.reposts ?: 0,viewerReadVersions["repost"]?.get(id))
                        }
                        repostReadError = null
                    }
                } catch (_: TimeoutCancellationException) {
                    repostReadError = "Repost status timed out after 18 seconds. Tap Retry."
                } catch (cancelled: CancellationException) { throw cancelled }
                catch (e: Exception) {
                    repostReadError = e.message ?: "Repost status unavailable. Tap Retry."
                }
            }
        }
    }

    val shownAuthorIds = remember(posts, accountId) {
        posts.map { it.authorId }.filter { it.isNotBlank() && it != accountId }.distinct()
    }
    // Independent from Like/Save/Repost: a slow Follow lookup never stalls a post action.
    LaunchedEffect(auth, accountId, shownAuthorIds, followRetryVersion, canReadFollow, refreshVersion, mode) {
        val generation = ++followReadGeneration
        followReadInFlight = false
        if (!canReadFollow || shownAuthorIds.isEmpty()) return@LaunchedEffect
        val expectedAccountId = accountId
        val expectedMode = mode
        val readVersions = actionStateVersions.snapshot()
        val refreshKey = refreshVersion to mode
        val missing = if (followRefreshKey != refreshKey) shownAuthorIds else
            shownAuthorIds.filter { it !in followingStates || it in failedFollowAuthors }
        if (missing.isEmpty()) return@LaunchedEffect
        followRefreshKey = refreshKey
        followReadInFlight = true
        fun current() = auth.account?.id == expectedAccountId && mode == expectedMode && followReadGeneration == generation
        fun unmodifiedAuthors(): Set<String> {
            val now = actionStateVersions.snapshot()
            return missing.filter { now["follow:$it"] == readVersions["follow:$it"] }.toSet()
        }
        try {
            val loaded = withTimeout(18_000L) { actions.getFollowingStates(missing) }
            if (current()) {
                // A confirmed tap made while loading takes precedence over a late GET.
                followingStates = actionStateVersions.reconcile("follow", followingStates, loaded, readVersions)
                failedFollowAuthors = failedFollowAuthors - missing.toSet()
                if (failedFollowAuthors.isEmpty()) { followReadError = null; followReadTransient = false }
            }
        } catch (_: TimeoutCancellationException) {
            if (current() && unmodifiedAuthors().isNotEmpty()) {
                failedFollowAuthors = failedFollowAuthors + unmodifiedAuthors()
                followReadTransient = true
                followReadError = "Follow status timed out. Tap Retry."
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            if (current() && unmodifiedAuthors().isNotEmpty()) {
                failedFollowAuthors = failedFollowAuthors + unmodifiedAuthors()
                followReadTransient = followReadRetryDelay(e) != null
                followReadError = e.message ?: "Follow status unavailable. Tap Retry."
            }
        } finally {
            if (current()) followReadInFlight = false
        }
    }

    // Healthy states never refetch just because the app resumes. Only a failed
    // transient GET gets one new bounded read cycle when the user returns.
    val recoverFailedFollow: () -> Unit = {
        if (canReadFollow && !followReadInFlight && followReadTransient &&
            failedFollowAuthors.any { it in shownAuthorIds }) {
            followReadTransient = false
            followRetryVersion++
        }
    }
    val currentFollowRecovery by rememberUpdatedState(recoverFailedFollow)
    DisposableEffect(lifecycleOwner, auth, accountId, mode) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) currentFollowRecovery()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // UI watchdog independent from the network calls: never leave a spinner forever.
    LaunchedEffect(auth, accountId, shownPostIds, actionRetryVersion, canInteract, refreshVersion, mode) {
        if (canInteract && shownPostIds.isNotEmpty()) {
            delay(25_000L)
            if (shownPostIds.any { it !in likeStates } && likeReadError == null) {
                likeReadError = "Like check is taking too long. Tap Retry."
            }
            if (shownPostIds.any { it !in savedStates } && savedReadError == null) {
                savedReadError = "Saved check is taking too long. Tap Retry."
            }
            if (shownPostIds.any { it !in repostStates } && repostReadError == null) {
                repostReadError = "Repost check is taking too long. Tap Retry."
            }
        }
    }

    fun changeAction(post: StagingFeedPost, kind: String, addOnly: Boolean = false) {
        if (!canInteract) return
        val key = "$kind:${post.id}"
        if (key in busyKeys) return
        val expectedUser = auth.account?.id
        val previous = if (kind == "like") likeStates[post.id] else savedStates[post.id]
        if (addOnly && previous == true) return
        // When state is unknown, a user tap means explicit Like/Save (idempotent POST),
        // NEVER Unlike/Unsave. This avoids a stuck status lookup disabling both buttons.
        val desired = addOnly || previous != true
        busyKeys = busyKeys + key
        actionError = null
        actionErrorPostId = null
        scope.launch {
            try {
                if (kind == "like") actions.setLike(post.id, desired)
                else actions.setSaved(post.id, desired)
                if (auth.account?.id != expectedUser) return@launch
                if (kind == "like") {
                    actionStateVersions.changed("like:${post.id}")
                    likeStates = likeStates + (post.id to desired)
                    // An unknown prior state may already be liked: do not invent a count.
                    if (previous != null) posts = posts.map { item -> if (item.id == post.id) item.copy(likes =
                        (item.likes + if (previous) -1 else 1).coerceAtLeast(0)) else item }
                } else {
                    actionStateVersions.changed("saved:${post.id}")
                    savedStates = savedStates + (post.id to desired)
                    if (mode == "saved" && !desired) {
                        // The server confirmed deletion. Remove only that item; no feed write is involved.
                        posts = posts.filterNot { it.id == post.id }
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (e: Exception) {
                if (auth.account?.id == expectedUser) {
                    actionError = "${if (kind == "like") "Like" else "Save"} failed: ${e.message ?: "Request failed"}"
                    actionErrorPostId = post.id
                }
            } finally {
                busyKeys = busyKeys - key
            }
        }
    }

    fun changeRepost(post: StagingFeedPost) {
        if (!canInteract) return
        val key = "repost:${post.id}"
        if (key in busyKeys) return
        val previous = repostStates[post.id]
        // Unknown status means a safe, idempotent Repost request, never an unrequested Undo.
        val desired = previous != true
        val expectedUser = auth.account?.id
        busyKeys = busyKeys + key
        actionError = null
        actionErrorPostId = null
        scope.launch {
            try {
                withTimeout(20_000L) { actions.setRepost(post.id, desired) }
                if (auth.account?.id != expectedUser) return@launch
                actionStateVersions.changed("repost:${post.id}")
                repostStates = repostStates + (post.id to desired)
                if (previous != null) {
                    posts = posts.map { p -> if (p.id == post.id)
                        p.copy(reposts = (p.reposts + if (previous) -1 else 1).coerceAtLeast(0)) else p }
                }
                val sequence = ++repostCountSyncVersion
                launch {
                    try {
                        val total = withTimeout(12_000L) { actions.loadRepostCount(post.id) }
                        if (auth.account?.id == expectedUser && sequence == repostCountSyncVersion) {
                            posts = posts.map { p -> if (p.id == post.id) p.copy(reposts = total) else p }
                        }
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { /* Normal feed refresh reconciles uncertain counts. */ }
                }
            } catch (_: TimeoutCancellationException) {
                if (auth.account?.id == expectedUser) {
                    actionError = "Repost took too long. Refresh to check its status before trying again."
                    actionErrorPostId = post.id
                    actionStateVersions.changed("repost:${post.id}")
                    repostStates = repostStates - post.id
                    repostReadError = "Repost status is uncertain. Tap Retry."
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (e: Exception) {
                if (auth.account?.id == expectedUser) {
                    actionError = "Repost failed: ${e.message ?: "Request failed"}"
                    actionErrorPostId = post.id
                }
            } finally {
                busyKeys = busyKeys - key
            }
        }
    }

    fun changeFollow(post: StagingFeedPost) {
        if (!canInteract || post.authorId == auth.account?.id ||
            !Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(post.authorHandle)) return
        val key = "follow:${post.authorId}"
        if (key in busyKeys) return
        val previous = followingStates[post.authorId]
        // A feed tap only adds the relationship. Unfollow stays on the profile.
        if (previous == true) return
        val desired = true
        val expectedUserId = auth.account?.id
        busyKeys = busyKeys + key
        pendingFollowStates = pendingFollowStates + (post.authorId to desired)
        actionError = null
        actionErrorPostId = null
        scope.launch {
            try {
                withTimeout(20_000L) { actions.setFollow(post.authorHandle, desired) }
                if (auth.account?.id != expectedUserId) return@launch
                client.invalidateFollowing()
                actionStateVersions.changed("follow:${post.authorId}")
                followingStates = followingStates + (post.authorId to desired)
                followFeedbackVersion = followFeedbackVersion + (post.authorId to refreshVersion)
                failedFollowAuthors = failedFollowAuthors - post.authorId
                followReadError = null
            } catch (_: TimeoutCancellationException) {
                if (auth.account?.id == expectedUserId) {
                    actionStateVersions.changed("follow:${post.authorId}")
                    followingStates = followingStates - post.authorId
                    actionError = "Follow request timed out. Check current status before trying again."
                    actionErrorPostId = post.id
                    followReadError = "Follow state uncertain. Tap Retry."
                    failedFollowAuthors = failedFollowAuthors + post.authorId
                    followReadTransient = true
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (e: Exception) {
                if (auth.account?.id == expectedUserId) {
                    actionError = "Follow failed: ${e.message ?: "Request failed"}"
                    actionErrorPostId = post.id
                }
            } finally {
                pendingFollowStates = pendingFollowStates - post.authorId
                busyKeys = busyKeys - key
            }
        }
    }

    fun sharePost(post: StagingFeedPost) {
        try {
            val link = actions.postShareUrl(post.id)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, link)
            }
            context.startActivity(Intent.createChooser(intent, "Share SautiLink post"))
            // Opening the Android chooser is NOT proof the post was actually shared.
        } catch (e: Exception) {
            actionError = "Couldn't open Android sharing. Try again."
            actionErrorPostId = post.id
        }
    }

    val canRefresh = account != null && sessionState == StagingSessionState.SIGNED_IN && online && !loading && !loadingMore && !userRefreshing && !checkingNewPosts
    fun requestRefresh(scrollToTop: Boolean) {
        if (!canRefresh || userRefreshing) return
        userRefreshing = true
        scrollAfterRefresh = scrollToTop
        refreshVersion++
    }

    fun showNewPosts() {
        if (checkingNewPosts || loading || userRefreshing || !canInteract) return
        // Trending is a numbered chart: keep its exact server order rather than pinning arrivals above #1.
        if (mode == "trending") { requestRefresh(scrollToTop = true); return }
        val advertised = newPostsTracker.pendingPosts()
        if (advertised.isEmpty()) { newPostsAvailable = false; return }
        val readScope = FeedReadScope(accountId, mode, refreshVersion)
        checkingNewPosts = true
        newPostsError = null
        scope.launch {
            try {
                val fresh = withTimeout(18_000L) { client.loadNewPosts(readScope.mode, advertised) }
                if (!readScope.current(auth.account?.id, mode, refreshVersion)) return@launch
                val merged = mergeNewFeedPosts(posts, fresh)
                val added = merged.size > posts.size
                posts = merged
                client.rememberNewPosts(readScope.mode, fresh)
                newPostsTracker.acknowledge(advertised)
                newPostsAvailable = newPostsTracker.available
                error = null
                if (added) feedListState.animateScrollToItem(0)
            } catch (_: TimeoutCancellationException) {
                if (readScope.current(auth.account?.id, mode, refreshVersion))
                    newPostsError = "Couldn't load new posts. Tap to retry."
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (readScope.current(auth.account?.id, mode, refreshVersion))
                    newPostsError = "Couldn't load new posts. Tap to retry."
                // Keep the rows, anchor, pending arrivals, ranking seed and media session intact.
            } finally {
                if (auth.account?.id == readScope.accountId && mode == readScope.mode) checkingNewPosts = false
            }
        }
    }

    LaunchedEffect(client, accountId, mode, refreshVersion, online) {
        if (requested != null && mode != requested.mode) return@LaunchedEffect
        val readScope = FeedReadScope(accountId, mode, refreshVersion)
        fun current() = readScope.current(auth.account?.id, mode, refreshVersion)
        val cachedPage = if (account == null) null else client.cached(readScope.mode)
        // Existing rows/counts and confirmed viewer states stay visible during revalidation.
        // remember(account.id, mode) supplies an empty list for a genuinely different feed.
        if (posts.isEmpty()) {
            posts = cachedPage?.posts.orEmpty()
            offset = cachedPage?.nextOffset ?: 0
            hasMore = cachedPage?.hasMore ?: false
        }
        followReadError = null
        likeReadError = null
        savedReadError = null
        repostReadError = null
        actionError = null
        actionErrorPostId = null
        error = null
        paginationError = null
        if (account == null) { client.clearCache(); loading = false; userRefreshing = false; return@LaunchedEffect }
        if (!online) {
            loading = false
            userRefreshing = false
            scrollAfterRefresh = false
            error = if (posts.isEmpty()) "Offline. Reconnect to load posts."
                else "Offline. Showing recent posts saved in this session. Reconnect to refresh."
            return@LaunchedEffect
        }
        // A route return already has its rows/anchor; head polling announces new
        // posts without refetching all details every 45 seconds. Confirmed writes
        // still invalidate the generation, and explicit refresh always reads anew.
        val reuseAge = if (returnInitial.restored) 5 * 60_000L else 45_000L
        if (requested == null && cachedPage != null && refreshVersion == 0 && (client.cacheAgeMs(readScope.mode) ?: Long.MAX_VALUE) in 0L until reuseAge) {
            loading = false
            return@LaunchedEffect
        }
        if (readScope.refreshVersion > 0) client.beginRefresh(readScope.mode)
        loading = true
        try {
            val reactionVersions=viewerActions?.revisions().orEmpty()
            val page = client.load(readScope.mode, 0)
            if (!current()) return@LaunchedEffect
            val retainReadingPosition = requested == null && returnInitial.restored && posts.isNotEmpty() && !userRefreshing
            if (retainReadingPosition) {
                posts = mergeReturningFeedRows(posts, page.posts)
            } else posts = page.posts
            if (requested?.postId != null && readScope.mode == "for_you") {
                // The server/RLS confirms the newly published row before it is pinned.
                val ownPost = client.loadOne(requested.postId)
                if (!current()) return@LaunchedEffect
                if (ownPost != null && ownPost.authorId == accountId) posts = listOf(ownPost) + posts.filterNot { it.id == ownPost.id }
            }
            page.posts.forEach { row ->
                viewerActions?.reconcileCount(row.id,"like",row.likes,reactionVersions["like:${row.id}"])
                viewerActions?.reconcileCount(row.id,"repost",row.reposts,reactionVersions["repost:${row.id}"])
            }
            if (readScope.mode == "saved") {
                // The private saved relationship query itself confirms this state.
                savedStates = savedStates + page.posts.associate { it.id to true }
            }
            if (!retainReadingPosition) { offset = page.nextOffset; hasMore = page.hasMore }
            followFeedbackVersion = followFeedbackVersion.filterValues { it >= readScope.refreshVersion }
            if (!retainReadingPosition && userRefreshing) {
                newPostsTracker.refreshed()
                newPostsAvailable = false
                newPostsError = null
            }
            if (scrollAfterRefresh || requested != null) {
                scrollAfterRefresh = false
                feedListState.scrollToItem(0)
            }
            requested?.let(onFeedRequestConsumed)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (exception: Exception) {
            if (!current()) return@LaunchedEffect
            if ((exception as? AuthRequestException)?.httpStatus in listOf(401, 403)) {
                presentations.invalidate("feed:")
                client.clearCache()
                posts = emptyList(); likeStates = emptyMap(); savedStates = emptyMap(); repostStates = emptyMap()
                followingStates = emptyMap(); offset = 0; hasMore = false
            }
            scrollAfterRefresh = false
            error = if (posts.isNotEmpty()) "Could not refresh. Showing recent posts. ${exception.message.orEmpty()}"
                else exception.message ?: "Unable to load feed."
        } finally {
            if (current()) { loading = false; userRefreshing = false }
        }
    }

    // The activity owns system-bar insets. Avoid doubling the status-bar spacer.
    LaunchedEffect(accountId, mode) {
        // A route round trip restores its anchor. An explicit feed-tab change starts at the top.
        if (lastPresentedMode != mode || !returnInitial.restored) feedListState.scrollToItem(0)
        else feedListState.scrollToItem(returnInitial.snapshot.firstIndex, returnInitial.snapshot.firstOffset)
        lastPresentedMode = mode
    }
    val pollHome = asHome && mode in setOf("following", "for_you", "trending") &&
        accountId != null && sessionState == StagingSessionState.SIGNED_IN && online &&
        lifecycleState.isAtLeast(Lifecycle.State.RESUMED) && !loading
    var shortsTabTarget by remember(auth,accountId) { mutableStateOf(client.cached("short_videos")?.posts?.firstNotNullOfOrNull { post -> post.media.firstOrNull { it.kind == "video" }?.id }) }
    // Warm the first tab rows after Home settles; media preparation is a bounded child worker.
    LaunchedEffect(client, accountId, pollHome) {
        if (!pollHome || accountId == null || posts.isEmpty()) return@LaunchedEffect
        delay(750)
        if ((client.cacheAgeMs("short_videos") ?: Long.MAX_VALUE) in 0L..44_999L) return@LaunchedEffect
        try {
            val head = client.load("short_videos", 0)
            shortsTabTarget = head.posts.firstNotNullOfOrNull { post -> post.media.firstOrNull { it.kind == "video" }?.id }
        }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* Optional warming never changes Home's error state. */ }
    }
    LaunchedEffect(auth, accountId, mode, refreshVersion, pollHome) {
        if (!pollHome) return@LaunchedEffect
        val readScope = FeedReadScope(accountId, mode, refreshVersion)
        while (readScope.current(auth.account?.id, mode, refreshVersion)) {
            var nextPoll = 30_000L
            if (!loadingMore && !checkingNewPosts) try {
                val head = client.readHead(readScope.mode)
                if (!readScope.current(auth.account?.id, mode, refreshVersion)) return@LaunchedEffect
                newPostsAvailable = newPostsTracker.observe(head, posts.map { it.id }.toSet())
                if (!newPostsAvailable) newPostsError = null
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) {
                // Quiet pointer polling never changes rows/errors or replays an action.
                val status = (error as? FollowReadHttpFailure)?.status
                    ?: (error as? com.sautilink.nativeapp.feature.auth.AuthRequestException)?.httpStatus
                if (status == 401 || status == 403) return@LaunchedEffect
                nextPoll = feedHeadPollDelay(error)
            }
            delay(nextPoll)
        }
    }
    val videoLookahead = rememberFeedVideoLookahead(auth, displayedPosts, feedListState,
        scopeKey = mode to refreshVersion,
        enabled = accountId != null && sessionState == StagingSessionState.SIGNED_IN && !loading &&
            lifecycleState.isAtLeast(Lifecycle.State.STARTED) && commentsFor == null,
        online = online)
    com.sautilink.nativeapp.feature.videos.PrepareShortsTabFromHome(auth,shortsTabTarget,feedListState,
        videoLookahead,enabled=pollHome && commentsFor == null,online=online)
    NativeFeedChrome(overlayHeader = asHome, hidden = homeNavigation?.hidden == true,
        scrollState = feedListState, header = {
          Column {
            TopAppBar(
                title = {
                    if (asHome) {
                        Row(verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            androidx.compose.foundation.Image(
                                painter = androidx.compose.ui.res.painterResource(
                                    com.sautilink.nativeapp.R.drawable.sautilink_logo),
                                contentDescription = null,
                                modifier = Modifier.width(32.dp).height(22.dp),
                                contentScale = androidx.compose.ui.layout.ContentScale.Fit)
                            SautiWordmark(Modifier.width(98.dp).height(21.dp))
                        }
                    } else {
                        Column {
                            Text("SautiLink Feed", style = MaterialTheme.typography.titleLarge)
                            if (auth.backend != SautiBackend.PRODUCTION) {
                                Text("STAGING · READ ONLY", color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                },
                navigationIcon = {
                    if (asHome) AnimatedHamburgerButton(onClick = onOpenMenu)
                    else com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.Rounded.ArrowBack, "Back", onBack)
                },
                actions = {
                    if (!asHome) {
                        IconButton(onClick = { requestRefresh(scrollToTop = true) }, enabled = canRefresh) {
                            Icon(Icons.Rounded.Refresh, "Refresh posts")
                        }
                    } else {
                        IconButton(onClick = onOpenDiscover, modifier = Modifier.size(48.dp)) {
                            Icon(androidx.compose.material.icons.Icons.Rounded.Search, "Search / Discover",
                                Modifier.size(22.dp), tint = sautiChromeInk())
                        }
                        Box(Modifier.width(1.dp).height(15.dp)
                            .background(MaterialTheme.colorScheme.onSurface.copy(alpha = .16f)))
                        RoomsHomeShortcut(iconSize = 22.dp, onOpen = onOpenRooms)
                    }
                },
                windowInsets = WindowInsets(0, 0, 0, 0)
            )
                HomeFeedTabs(mode, onSelect = { mode = it },
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
          }
        }
    ) { insets, listHeaderInset ->
        FeedRefreshContainer(isRefreshing = userRefreshing && loading, refreshEnabled = canRefresh,
            newPostsAvailable = asHome && farFromTop && newPostsAvailable,
            onRefresh = { requestRefresh(scrollToTop = false) },
            onNewPosts = { showNewPosts() },
            loadingNewPosts = checkingNewPosts, newPostsError = newPostsError,
            newPostsEnabled = if (mode == "trending") canRefresh else canInteract && !loading && !userRefreshing,
            topOverlayPadding = listHeaderInset, modifier = Modifier.fillMaxSize().padding(insets)) {
        CompositionLocalProvider(LocalFeedVideoLookahead provides videoLookahead, LocalFeedAutoplayReady provides autoplayReady,
            LocalShortsFeedContext provides ShortsFeedContext(displayedPosts, likeStates, savedStates, repostStates, followingStates, recommendations = mode == "for_you" || mode == "short_videos")) {
        LazyColumn(
            Modifier.fillMaxSize().nestedScroll(navigationScroll),
            state = feedListState,
            contentPadding = PaddingValues(top = listHeaderInset,
                bottom = if (asHome) 90.dp else 24.dp),
            verticalArrangement = Arrangement.spacedBy(0.dp),
            content = com.sautilink.nativeapp.ui.components.snapshotLazyListContent {
            if (mode == "saved" && auth.backend == SautiBackend.PRODUCTION) item {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Saved posts", modifier = Modifier.weight(1f),
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = { mode = "for_you" }) { Text("Back to For You") }
                }
            }
            if (mode == "trending") item {
                Text("Most popular on SautiLink right now",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 3.dp))
            }
            if (auth.backend != SautiBackend.PRODUCTION) item {
                Text("Staging test feed · Read only",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (actionError != null && account != null) item {
                FeedMessageCard(actionError.orEmpty()) {
                    TextButton(onClick = { actionError = null; actionErrorPostId = null; requestRefresh(scrollToTop = false) }) {
                        Text("Refresh posts")
                    }
                }
            }
            if (account == null) {
                when (sessionState) {
                    StagingSessionState.CHECKING -> items(2) { SautiPostSkeleton() }
                    StagingSessionState.RETRYABLE_ERROR -> item {
                        com.sautilink.nativeapp.ui.components.SautiConnectionState(online,
                            onRetry = { scope.launch { auth.restoreSession() } })
                    }
                    else -> item {
                        FeedMessageCard("Sign in to SautiLink to see posts from your community.") {
                            Button(onClick = onSignIn, shape = SautiShape.Pill) { Text("Sign in to SautiLink") }
                        }
                    }
                }
            } else {
                if (loading && posts.isEmpty()) items(3) { SautiPostSkeleton() }
                if (error != null) item {
                    if (!online) com.sautilink.nativeapp.ui.components.SautiConnectionState(false,
                        onRetry = { requestRefresh(scrollToTop = false) }, compact = posts.isNotEmpty())
                    else FeedMessageCard(error.orEmpty()) {
                        OutlinedButton(onClick = { requestRefresh(scrollToTop = true) }, shape = SautiShape.Pill) { Text("Try again") }
                    }
                }
                if (!loading && error == null && displayedPosts.isEmpty()) item {
                    FeedMessageCard(when (mode) {
                        "following" -> "No posts from followed accounts yet."
                        "short_videos" -> "No accessible short videos available yet."
                        "trending" -> "No trending public posts available yet."
                        "saved" -> "No saved posts yet. Save a post from For You or Following to find it here."
                        else -> "No accessible posts available for this account."
                    })
                }
                itemsIndexed(displayedPosts, key = { _, post -> post.id }) { index, post ->
                    RealPostCard(
                        post.copy(likes = viewerActions?.state(post.id,"like")?.visibleCount ?: post.likes,
                            reposts = viewerActions?.state(post.id,"repost")?.visibleCount ?: post.reposts), auth,
                        trendingRank = if (mode == "trending") index + 1 else null,
                        online = online,
                        bufferingOverlayEnabled = asHome,
                        following = followingStates[post.authorId],
                        recommendedFeed = mode == "for_you" || mode == "short_videos",
                        showFollowingFeedback = post.authorId in followFeedbackVersion,
                        pendingFollow = pendingFollowStates[post.authorId],
                        busyFollow = "follow:${post.authorId}" in busyKeys,
                        followReadError = if (followingStates[post.authorId] == null) followReadError else null,
                        liked = viewerActions?.state(post.id,"like")?.desired ?: likeStates[post.id],
                        saved = viewerActions?.state(post.id,"save")?.desired ?: savedStates[post.id],
                        reposted = viewerActions?.state(post.id,"repost")?.desired ?: repostStates[post.id],
                        busyLike = "like:${post.id}" in busyKeys,
                        busySave = "save:${post.id}" in busyKeys,
                        busyRepost = "repost:${post.id}" in busyKeys,
                        likeReadError = if (likeStates[post.id] == null) likeReadError else null,
                        savedReadError = if (savedStates[post.id] == null) savedReadError else null,
                        repostReadError = if (repostStates[post.id] == null) repostReadError else null,
                        mutationError = if (actionErrorPostId == post.id) actionError else null,
                        onRetryLike = {
                            likeReadError = null
                            actionStateVersions.changed("like:${post.id}")
                            likeStates = likeStates - post.id
                            actionRetryVersion++
                        },
                        onRetrySaved = {
                            savedReadError = null
                            actionStateVersions.changed("saved:${post.id}")
                            savedStates = savedStates - post.id
                            actionRetryVersion++
                        },
                        onRetryRepost = {
                            repostReadError = null
                            actionStateVersions.changed("repost:${post.id}")
                            repostStates = repostStates - post.id
                            actionRetryVersion++
                        },
                        onLike = { if (viewerActions != null)
                            viewerActions.toggle(post.id,"like",post.likes,likeStates[post.id]) else changeAction(post,"like") },
                        onDoubleTapLike = { if(viewerActions!=null) {
                            viewerActions.like(post.id,post.likes,likeStates[post.id])
                        } else changeAction(post,"like",addOnly=true) },
                        onSave = { if(viewerActions!=null) viewerActions.toggle(post.id,"save",0,savedStates[post.id]) else changeAction(post,"save") },
                        onComments = { commentsFor = post },
                        onRepost = { if (viewerActions != null)
                            viewerActions.toggle(post.id,"repost",post.reposts,repostStates[post.id]) else changeRepost(post) },
                        onShare = { sharePost(post) },
                        onUpdated = { body ->
                            if (auth.account?.id == accountId) {
                                client.invalidatePostActions(accountId!!); client.clearCache()
                                presentations.invalidate("feed:"); presentations.invalidate("short-videos")
                                posts = posts.map { if (it.id == post.id) it.copy(body = body) else it }
                                refreshVersion++
                            }
                        },
                        onDeleted = {
                            if (auth.account?.id == accountId) {
                                client.invalidatePostActions(accountId!!); client.clearCache()
                                presentations.invalidate("feed:"); presentations.invalidate("short-videos")
                                posts = posts.filterNot { it.id == post.id }
                                refreshVersion++
                            }
                        },
                        onOpenProfile = { if (post.authorHandle.isNotBlank()) onOpenProfile(post.authorHandle) },
                        onOpenCreator = onOpenProfile,
                        onOpenPost = { onOpenPost(post.id) },
                        onFollow = { changeFollow(post) },
                        onRetryFollow = {
                            followReadError = null
                            actionStateVersions.changed("follow:${post.authorId}")
                            followingStates = followingStates - post.authorId
                            failedFollowAuthors = failedFollowAuthors + post.authorId
                            followReadTransient = false
                            followRetryVersion++
                        }
                    )
                }
                if (hasMore && error == null && !loading) item {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        if (loadingMore) SautiPostSkeleton()
                        else if (paginationError != null) TextButton(onClick = { loadNextPage() }) { Text("Retry loading posts") }
                        else if (!asHome) OutlinedButton(onClick = { loadNextPage() }, shape = SautiShape.Pill) { Text("Load more posts") }
                    }
                }
            }
        })
        }
        }
    }
    val commentStateHolder = key(auth.backend.id, accountId) { rememberSaveableStateHolder() }
    val selectedPost = commentsFor
    if (selectedPost != null) {
        commentStateHolder.SaveableStateProvider(selectedPost.id) {
            PostCommentsSheet(
                auth = auth,
                post = selectedPost, actions = actions,
                allowWrite = canInteract,
                signedInUserId = accountId,
                onDismiss = { commentsFor = null },
                onOpenProfile = onOpenProfile,
                onRootPosted = {
                    posts = posts.map { p -> if (p.id == selectedPost.id) p.copy(comments = p.comments + 1) else p }
                },
                onRootDeleted = {
                    posts = posts.map { p -> if (p.id == selectedPost.id) p.copy(comments = (p.comments - 1).coerceAtLeast(0)) else p }
                },
                onCommentChanged = {
                    val expectedAccountId = auth.account?.id
                    val sequence = ++commentCountSyncVersion
                    scope.launch {
                        try {
                            val total = withTimeout(12_000L) { actions.loadCommentCount(selectedPost.id) }
                            if (auth.account?.id == expectedAccountId && sequence == commentCountSyncVersion) {
                                posts = posts.map { p -> if (p.id == selectedPost.id) p.copy(comments = total) else p }
                            }
                        } catch (cancelled: CancellationException) { throw cancelled }
                        catch (_: Exception) { /* Optimistic count remains until the next feed refresh. */ }
                    }
                }
            )
        }
    }
}

internal fun feedCount(count: Int): String? = com.sautilink.nativeapp.ui.components.sautiReactionCount(count)

/** Compact elapsed time for native social posts and comments, matching familiar social UI.
 * Supabase uses ISO-8601 timestamps, usually with a Z or +00:00 offset.
 * Timezones are honored and future/server-skew timestamps are clamped to 'now'.
 */
internal fun relativePostTime(isoDate: String, now: Instant = Instant.now()): String {
    val timestamp = isoDate.trim().replace(' ', 'T')
    val postedAt = runCatching { OffsetDateTime.parse(timestamp).toInstant() }.getOrNull()
        ?: runCatching { Instant.parse(timestamp) }.getOrNull()
        ?: runCatching { LocalDateTime.parse(timestamp).toInstant(ZoneOffset.UTC) }.getOrNull()
        ?: return isoDate.take(10)
    val seconds = Duration.between(postedAt, now).seconds.coerceAtLeast(0L)
    val minutes = seconds / 60
    val hours = seconds / 3_600
    val days = seconds / 86_400
    return when {
        seconds < 60 -> "now"
        minutes < 60 -> "${minutes}m"
        hours < 24 -> "${hours}h"
        days < 7 -> "${days}d"
        days < 30 -> "${days / 7}w"
        days < 365 -> "${days / 30}mo"
        else -> "${days / 365}y"
    }
}

@Composable
private fun FeedMessageCard(message: String, footer: @Composable () -> Unit = {}) {
    Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(message, style = MaterialTheme.typography.bodyMedium)
            footer()
        }
    }
}

private fun feedFollowVisible(auth: StagingAuthClient, post: StagingFeedPost): Boolean {
    if (auth.backend != SautiBackend.PRODUCTION) return false
    val account = auth.account ?: return false
    return post.authorId != account.id &&
        Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(post.authorHandle)
}

private fun feedLikeGesture(auth: StagingAuthClient, online: Boolean, busy: Boolean,
    onLike: () -> Unit): (() -> Unit)? {
    if (!online || busy) return null
    if (auth.account == null || auth.backend != SautiBackend.PRODUCTION) return null
    return onLike
}

@Composable
internal fun FeedFollowButton(following: Boolean?, pending: Boolean?, enabled: Boolean,
    onFollow: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val ink = sautiChromeInk()
    val label = if (pending == true) "Following…" else if (following == true) "Following" else "Follow"
    OutlinedButton(onClick = onFollow, enabled = enabled && following != true && pending != true, interactionSource = interaction,
        modifier = Modifier.heightIn(min = SautiActionButtonHeight), shape = SautiActionButtonShape,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = ink,
            disabledContentColor = if (following == true) ink else ink.copy(alpha = .54f)),
        border = BorderStroke(SautiActionOutlineWidth, ink.copy(alpha = if (enabled) .82f else .32f)),
        contentPadding = PaddingValues(horizontal = 9.dp, vertical = 0.dp)) {
        Text(label, modifier = Modifier.sautiActionFeedback(interaction),
            style = MaterialTheme.typography.labelMedium, maxLines = 1)
    }
}

@Composable
private fun FeedPostBodyAndMedia(post: StagingFeedPost, auth: StagingAuthClient,
    onDoubleTapLike: (() -> Unit)?, bufferingOverlayEnabled: Boolean) {
    val shortsSession = LocalNativeShortsSession.current
    val feedContext = LocalShortsFeedContext.current
    if (post.body.isNotBlank() || post.audio != null && post.media.isEmpty()) {
        com.sautilink.nativeapp.feature.music.NativeTextPostSoundSurface(post.id, post.audio != null && post.media.isEmpty()) {
        com.sautilink.nativeapp.ui.components.SautiPostGestureSurface(
            Modifier.fillMaxWidth().then(if (post.media.isEmpty()) Modifier.nativePostView(post.id, post.authorId, false) else Modifier), onLike = onDoubleTapLike) {
            com.sautilink.nativeapp.ui.components.SautiPostCaption(post.body,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 15.sp, lineHeight = 21.sp),
                modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp,
                    bottom = if (post.media.isEmpty()) 4.dp else 10.dp))
        }
    }
        }
    // Gallery is flush with card edges; caption is never overlaid onto the media.
    if (post.media.isNotEmpty()) {
        PublishedPostMedia(auth, post, feedContext = feedContext, onDoubleTapLike = onDoubleTapLike)
    } else if (post.mediaCount > 0) {
        Surface(color = MaterialTheme.colorScheme.surfaceVariant) {
            Row(Modifier.fillMaxWidth().padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(Icons.Rounded.PhotoLibrary, null, modifier = Modifier.size(19.dp))
                Text("This attachment is unavailable", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
private fun RealPostCard(
    post: StagingFeedPost,
    auth: StagingAuthClient,
    trendingRank: Int?,
    online: Boolean,
    bufferingOverlayEnabled: Boolean,
    following: Boolean?,
    showFollowingFeedback: Boolean,
    pendingFollow: Boolean?,
    busyFollow: Boolean,
    followReadError: String?,
    liked: Boolean?,
    saved: Boolean?,
    reposted: Boolean?,
    busyLike: Boolean,
    busySave: Boolean,
    busyRepost: Boolean,
    likeReadError: String?,
    savedReadError: String?,
    repostReadError: String?,
    mutationError: String?,
    onRetryLike: () -> Unit,
    onRetrySaved: () -> Unit,
    onRetryRepost: () -> Unit,
    onLike: () -> Unit,
    onDoubleTapLike: () -> Unit,
    onSave: () -> Unit,
    onComments: () -> Unit,
    onRepost: () -> Unit,
    onShare: () -> Unit,
    onUpdated: (String) -> Unit,
    onDeleted: () -> Unit,
    onOpenProfile: () -> Unit,
    onOpenCreator: (String) -> Unit,
    onOpenPost: () -> Unit,
    onFollow: () -> Unit,
    onRetryFollow: () -> Unit,
    recommendedFeed: Boolean = false
) {
    val initials = post.authorName.split(" ").filter { it.isNotBlank() }.take(2)
        .map { it.first().uppercaseChar() }.joinToString("").ifBlank { "SL" }
    val doubleTapLike = feedLikeGesture(auth, online, busyLike, onDoubleTapLike)
    val showFollow = post.creators.isEmpty() && feedFollowVisible(auth, post) && feedFollowButtonVisible(following, showFollowingFeedback, pendingFollow)
    Surface(
        shape = androidx.compose.ui.graphics.RectangleShape,
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 0.dp,
        modifier = Modifier.fillMaxWidth().postAudioVisibility(post.id, post.audio)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
            if (trendingRank != null) {
                Text("#$trendingRank on Trending",
                    color = SautiColors.Red,
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(start = 14.dp, top = 9.dp))
            }
            // Author identity and actions match the established SautiLink web order.
            Row(
                modifier = Modifier.fillMaxWidth()
                    .padding(start = 12.dp, end = 4.dp, top = 10.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                if(post.creators.size==2) com.sautilink.nativeapp.feature.collaboration.CollaborationIdentity(
                    auth,post.creators,onOpenCreator,Modifier.weight(1f),subtitle={
                        com.sautilink.nativeapp.feature.music.NativeMusicIdentity(
                            post.creators.firstOrNull{!it.masked}?.handle.orEmpty(),relativePostTime(post.createdAt),post.audio,post.id,
                            showTimestamp=true,showSoundControl=false)
                    }) else {
                FeedAuthorAvatar(post.authorHandle, post.authorName, onOpenProfile) {
                if (post.hasAvatar && Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(post.authorHandle)) {
                    AuthorizedImage(
                        auth = auth,
                        route = "/api/profile-media/${post.authorHandle}/avatar",
                        description = "${post.authorName}'s avatar",
                        modifier = Modifier.size(44.dp).clip(CircleShape),
                        fallback = { SautiAvatar(initials, Modifier.size(44.dp), SautiColors.Blue) }
                    )
                } else SautiAvatar(initials, Modifier.size(44.dp), SautiColors.Blue)
                }
                Column(
                    modifier = Modifier.weight(1f).clickable(onClick = onOpenProfile),
                    verticalArrangement = Arrangement.spacedBy(0.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(post.authorName, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 18.sp),
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f, fill = false),
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                        SautiVerificationBadge(post.verified, post.badgeType,
                            post.authorName)
                    }
                    com.sautilink.nativeapp.feature.music.NativeMusicIdentity(
                        post.authorHandle, relativePostTime(post.createdAt), post.audio, post.id, showTimestamp = true, showSoundControl = false,
                        suggested = recommendedFeed && post.authorId != auth.account?.id && following == false &&
                            pendingFollow != true && !busyFollow && followReadError == null)
                }
                }
                if (showFollow) {
                    FeedFollowButton(following, pendingFollow, online && !busyFollow, onFollow)
                }
                if (auth.backend == SautiBackend.PRODUCTION) {
                    FeedPostOptions(post, auth, online, onOpenProfile, onOpenPost, onShare, onUpdated, onDeleted,
                        blurBackdrop = false)
                }
            }
            if (showFollow && followReadError != null) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Text("Follow status unavailable", style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                    TextButton(onClick = onRetryFollow) { Text("Retry Follow") }
                }
            }
            FeedPostBodyAndMedia(post, auth, doubleTapLike, bufferingOverlayEnabled)
            if (auth.backend == SautiBackend.PRODUCTION) {
                Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp)) {
                    // Only failures interrupt the feed, not routine relationship queries.
                    if (liked == null && likeReadError != null) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(likeReadError, style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                            TextButton(onClick = onRetryLike) { Text("Retry Like") }
                        }
                    }
                    if (saved == null && savedReadError != null) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(savedReadError, style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                            TextButton(onClick = onRetrySaved) { Text("Retry Save") }
                        }
                    }
                    if (reposted == null && repostReadError != null) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(repostReadError, style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                            TextButton(onClick = onRetryRepost) { Text("Retry Repost") }
                        }
                    }
                    if (mutationError != null) {
                        Text(mutationError, color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodySmall)
                    }
                    // The leading actions wrap their content instead of expanding into equal columns.
                    SautiPostActionRow(actions = {
                        CompactPostAction(Icons.Rounded.FavoriteBorder,
                            if (liked == true) "Unlike post" else "Like post", feedCount(post.likes),
                            Modifier, onLike, online && !busyLike,
                            selected = liked == true)
                        CompactPostAction(Icons.Rounded.ChatBubbleOutline, "View comments",
                            feedCount(post.comments), Modifier, onComments, online)
                        CompactPostAction(Icons.Rounded.Repeat,
                            if (reposted == true) "Undo repost" else "Repost",
                            feedCount(post.reposts), Modifier, onRepost,
                            online && !busyRepost, selected = reposted == true)
                        CompactPostAction(SautiPostIcons.Share, "Share post", null,
                            Modifier, onShare)
                    }, trailing = {
                        CompactPostAction(Icons.Rounded.BookmarkBorder,
                            if (saved == true) "Remove from saved" else "Save post",
                            count = null, modifier = Modifier, onClick = onSave,
                            enabled = online && !busySave,
                            activeIcon = if (saved == true) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                            selected = saved == true)
                    })
                }
            } else {
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween) {
                    val totals = com.sautilink.nativeapp.ui.components.sautiPostReactionSummary(post.likes, post.comments, post.reposts)
                    if (totals.isNotEmpty()) Text(totals, style = MaterialTheme.typography.labelMedium)
                    TextButton(onClick = onShare) {
                        Icon(Icons.Rounded.Share, "Share test post link", modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Share link", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .45f))

        }
    }
}

/** Compact accessible touch target; reaction counts stay beside their icons. */
@Composable
internal fun CompactPostAction(
    icon: ImageVector,
    label: String,
    count: String?,
    modifier: Modifier,
    onClick: () -> Unit,
    enabled: Boolean = true,
    activeIcon: ImageVector = icon,
    selected: Boolean = false
) {
    val interaction = remember { MutableInteractionSource() }
    val ink = sautiChromeInk()
    val heart = icon == Icons.Rounded.FavoriteBorder
    val repost = icon == Icons.Rounded.Repeat
    val actionTint = if (repost && selected) com.sautilink.nativeapp.ui.theme.SautiColors.LogoOrange else ink
    Row(
        modifier = modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
            .semantics { this.selected = selected }
            .clickable(interactionSource = interaction, indication = null,
                enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 1.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        val artwork = Modifier.size(26.dp).sautiActionFeedback(interaction)
        if (heart) SautiPostHeart(selected, label, artwork, ink)
        else Icon(activeIcon, contentDescription = label, tint = actionTint, selected = selected, modifier = artwork)
        if (count != null) {
            Spacer(Modifier.width(2.dp))
            Text(count, style = MaterialTheme.typography.labelSmall,
                color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
