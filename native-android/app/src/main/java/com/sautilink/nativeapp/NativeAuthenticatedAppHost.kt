package com.sautilink.nativeapp

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.FabPosition
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.videos.*
import com.sautilink.nativeapp.feature.home.PostInteractionsClient
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.ui.components.NativeVideoReplaySession
import com.sautilink.nativeapp.ui.components.SautiBottomBar
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import com.sautilink.nativeapp.ui.state.SessionScreenReturnHost
import com.sautilink.nativeapp.ui.theme.SautiColors
import androidx.compose.runtime.CompositionLocalProvider
import com.sautilink.nativeapp.ui.components.LocalFloatingNavigationPadding
import com.sautilink.nativeapp.ui.components.HomeNavigationScrollState
import com.sautilink.nativeapp.ui.components.CreatePostFloatingButton
import com.sautilink.nativeapp.ui.components.HomePostFloatingActions
import com.sautilink.nativeapp.ui.components.HomeScrollNavigation
import com.sautilink.nativeapp.ui.components.LocalHomeNavigationScroll

/** Chrome owns provider placement; the caller continues to own all navigation state. */
@Composable
internal fun NativeAuthenticatedAppHost(
    auth: StagingAuthClient,
    accountId: String?,
    destination: String,
    contentRevision: Int,
    snackbar: SnackbarHostState,
    selectedTab: Int?,
    unreadNotifications: Int,
    showComposerButton: Boolean,
    onTabSelected: (Int) -> Unit,
    onOpenInlineVideo: () -> Unit,
    onCreatePost: () -> Unit,
    onCreateStory: () -> Unit = {},
    immersiveStory: Boolean = false,
    destinationContent: @Composable () -> Unit,
    overlayContent: @Composable () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val postViews = remember(auth, accountId) { com.sautilink.nativeapp.feature.home.NativePostViewRecorder(auth, scope) }
    var createMenuOpen by remember(accountId, destination) { mutableStateOf(false) }
    var createAnchor by remember { mutableStateOf<androidx.compose.ui.geometry.Rect?>(null) }
    val homeNavigation = remember(auth, accountId, destination) { HomeNavigationScrollState() }
    val scrollingHome = destination == "home" && selectedTab == 0
    val openVideos by rememberUpdatedState(onOpenInlineVideo)
    val reactionActions = remember(auth, accountId) {
        val client = PostInteractionsClient(auth)
        ShortsReactionController(scope, { accountId != null && auth.account?.id == accountId },
            read = { post, kind -> when(kind) {
                "like" -> client.getLikeStates(listOf(post))[post] == true
                "save" -> client.getSavedStates(listOf(post))[post] == true
                else -> client.getRepostStates(listOf(post))[post] == true
            } }, write = { post, kind, active -> when(kind) {
                "like" -> client.setLike(post,active)
                "save" -> client.setSaved(post,active)
                else -> client.setRepost(post,active)
            } })
    }
    val shortsSession = remember(auth, accountId) { NativeShortsSession(accountId, reactionActions) { openVideos() } }
    SideEffect { shortsSession.presentDestination(destination) }
    DisposableEffect(shortsSession) {onDispose {shortsSession.close()}}
    val applicationContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    DisposableEffect(shortsSession, applicationContext) {
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        fun trimPausedPlayers() {
            if (android.os.Looper.myLooper() == main.looper) shortsSession.releaseFeedPlayers()
            else main.post { shortsSession.releaseFeedPlayers() }
        }
        val callbacks = object : android.content.ComponentCallbacks2 {
            override fun onLowMemory() = trimPausedPlayers()
            override fun onConfigurationChanged(config: android.content.res.Configuration) = Unit
            override fun onTrimMemory(level: Int) {
                if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW &&
                    level != android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) trimPausedPlayers()
            }
        }
        applicationContext.registerComponentCallbacks(callbacks)
        onDispose { applicationContext.unregisterComponentCallbacks(callbacks) }
    }
    val playbackLifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    DisposableEffect(shortsSession, playbackLifecycle) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == androidx.lifecycle.Lifecycle.Event.ON_STOP) shortsSession.releaseFeedPlayers()
        }
        playbackLifecycle.addObserver(observer)
        onDispose { playbackLifecycle.removeObserver(observer) }
    }
    SideEffect { if(BuildConfig.DEBUG) NativeShortsSession.testObserver?.invoke(shortsSession) }
    CompositionLocalProvider(LocalNativeShortsSession provides shortsSession,
        LocalInlinePlaybackDestination provides destination,
        com.sautilink.nativeapp.ui.components.LocalNativePlaybackDescriptorWindow provides shortsSession.descriptors,
        com.sautilink.nativeapp.feature.home.LocalNativePostViewRecorder provides postViews) {
    com.sautilink.nativeapp.feature.music.NativeMusicSession(auth, onCreatePost, feedEnabled = true) {
    NativeVideoReplaySession(auth) {
        Scaffold(
            modifier = Modifier.fillMaxSize(),
            containerColor = if (destination == "videos" || immersiveStory) Color.Black else MaterialTheme.colorScheme.background,
            snackbarHost = { SnackbarHost(snackbar) },
            bottomBar = {
                if (selectedTab != null) {
                    SautiBottomBar(selectedTab, unreadNotifications, onTabSelected)
                }
            },
            floatingActionButton = {
                if (showComposerButton) {
                    if (scrollingHome) HomePostFloatingActions(homeNavigation.returnToTopVisible,
                        onTop = { homeNavigation.returnToTopVisible = false; homeNavigation.returnToTop?.invoke() },
                        onCreate = { createMenuOpen = !createMenuOpen }, expanded = createMenuOpen,
                        onAnchor = { if (createAnchor != it) createAnchor = it })
                    else CreatePostFloatingButton({ createMenuOpen = !createMenuOpen }, createMenuOpen,
                        onAnchor = { if (createAnchor != it) createAnchor = it })
                }
            },
            floatingActionButtonPosition = if (scrollingHome) FabPosition.Center else FabPosition.End,
        ) { insets ->
            val direction = LocalLayoutDirection.current
            val floatsOverContent = selectedTab != null
            val contentPadding = if (immersiveStory) PaddingValues() else if (floatsOverContent) PaddingValues(
                start = insets.calculateStartPadding(direction),
                top = insets.calculateTopPadding(),
                end = insets.calculateEndPadding(direction),
            ) else insets
            Box(Modifier.fillMaxSize().padding(contentPadding).consumeWindowInsets(if (immersiveStory) PaddingValues() else insets)) {
                CompositionLocalProvider(LocalHomeNavigationScroll provides homeNavigation.takeIf { scrollingHome },
                    LocalFloatingNavigationPadding provides
                    if (floatsOverContent) insets.calculateBottomPadding() else 0.dp) {
                    SessionScreenReturnHost(auth, auth.backend.id, accountId, destination,
                        { auth.account?.id }, contentRevision, content = destinationContent)
                }
            }
        }
        // Composer remains a replay-session sibling of Scaffold, outside destination retention.
        if (showComposerButton) com.sautilink.nativeapp.ui.components.HomeCreationMenu(
            createMenuOpen, createAnchor, { createMenuOpen = false }, onCreatePost, onCreateStory)
        overlayContent()
    }
}
}
}
