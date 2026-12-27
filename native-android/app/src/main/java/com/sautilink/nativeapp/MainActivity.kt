package com.sautilink.nativeapp

import androidx.compose.ui.unit.dp

import android.os.Build
import android.os.Bundle
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.core.view.WindowCompat
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.sautilink.nativeapp.feature.inbox.NativeMessagesClient
import com.sautilink.nativeapp.feature.inbox.NativeDmRealtime
import com.sautilink.nativeapp.feature.dashboard.NativeDashboardScreen
import com.sautilink.nativeapp.feature.menu.NativeMenuScreen
import com.sautilink.nativeapp.feature.marketplace.NativeMarketplaceScreen
import com.sautilink.nativeapp.feature.stories.NativeStoriesScreen
import com.sautilink.nativeapp.feature.stories.NativeStoriesClient
import com.sautilink.nativeapp.feature.stories.NativeStoriesFeed
import com.sautilink.nativeapp.feature.stories.NativeStoryPresence
import com.sautilink.nativeapp.feature.stories.LocalNativeStoryPresence
import com.sautilink.nativeapp.feature.safety.NativeAppealsScreen
import com.sautilink.nativeapp.feature.verification.NativeVerificationScreen
import com.sautilink.nativeapp.feature.home.NativePlaybackPreferences
import com.sautilink.nativeapp.feature.home.StagingFeedScreen
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import com.sautilink.nativeapp.feature.home.NativePostDetailScreen
import com.sautilink.nativeapp.feature.inbox.InboxScreen
import com.sautilink.nativeapp.feature.inbox.NativeInboxScreen
import com.sautilink.nativeapp.feature.profile.NativeProfile
import com.sautilink.nativeapp.feature.profile.NativeProfileScreen
import com.sautilink.nativeapp.feature.posts.NativePostComposer
import com.sautilink.nativeapp.feature.posts.NativeOwnPostsScreen
import com.sautilink.nativeapp.feature.settings.NativeSettingsScreen
import com.sautilink.nativeapp.ui.theme.SautiSettingsTypography
import com.sautilink.nativeapp.feature.other.NotificationsScreen
import com.sautilink.nativeapp.feature.notifications.NativeNotificationsScreen
import com.sautilink.nativeapp.feature.notifications.NativeNotificationsClient
import com.sautilink.nativeapp.feature.notifications.NativePushManager
import com.sautilink.nativeapp.feature.integrity.NativePlayIntegrityMonitor
import com.sautilink.nativeapp.feature.videos.ProductionShortVideosScreen
import com.sautilink.nativeapp.feature.explore.NativeExploreScreen
import com.sautilink.nativeapp.feature.rooms.NativeRoomsScreen
import com.sautilink.nativeapp.feature.media.MediaViewerScreen
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.StagingSessionState
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.NativeAuthScreen
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.auth.NativeGoogleSignIn
import com.sautilink.nativeapp.feature.auth.NativeSignInIntro
import com.sautilink.nativeapp.feature.browser.NativeWebBrowserActivity
import com.sautilink.nativeapp.feature.auth.SautiStartupSplash
import com.sautilink.nativeapp.feature.auth.SautiWelcomeOnboarding
import com.sautilink.nativeapp.feature.auth.NativeRegistrationScreen
import com.sautilink.nativeapp.feature.auth.NativeRecoveryScreen
import com.sautilink.nativeapp.feature.auth.NativeRecoveryLink
import com.sautilink.nativeapp.ui.components.LocalSautiTextNavigation
import com.sautilink.nativeapp.ui.components.SautiTextNavigation
import com.sautilink.nativeapp.ui.text.parseTextEntities
import com.sautilink.nativeapp.ui.text.TextEntityKind
import com.sautilink.nativeapp.ui.theme.SautiShape
import com.sautilink.nativeapp.ui.theme.SautiTheme
import com.sautilink.nativeapp.ui.state.sessionDestinationKey
import com.sautilink.nativeapp.ui.state.LocalSessionScreenPresentation
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay

class MainActivity : ComponentActivity() {
    companion object { const val EXTRA_PUSH_ROUTE = "sautilink_push_route" }
    private var pendingPushRoute by mutableStateOf<String?>(null)
    private var pendingGoogleCallback by mutableStateOf<Uri?>(null)
    private var pendingRecoveryNotice by mutableStateOf<String?>(null)
    private var appResumeVersion by mutableIntStateOf(0)
    private lateinit var playUpdate: NativePlayUpdate

    override fun onCreate(savedInstanceState: Bundle?) {
        configureSamsungVideoUiCompatibility()
        super.onCreate(savedInstanceState)
        if(Build.VERSION.SDK_INT>=31) {
            splashScreen.setOnExitAnimationListener {view->
                view.iconAnimationStart?.toEpochMilli()?.let(com.sautilink.nativeapp.feature.auth.NativeStartupMotion::alignToSystem)
                view.remove()
            }
        }
        com.sautilink.nativeapp.ui.components.NativePublicAssets.configure(applicationContext)
        playUpdate = NativePlayUpdate(this)
        NativePlaybackPreferences.restore(this)
        if (savedInstanceState == null) NativePlaybackPreferences.resetSessionSound()
        acceptIntent(intent)
        val systemBars = WindowCompat.getInsetsController(window, window.decorView)
        val normalNavigationContrast = Build.VERSION.SDK_INT >= 29 && window.isNavigationBarContrastEnforced
        setContent {
            SautiNativePreview(pendingPushRoute, { pendingPushRoute = null }, appResumeVersion,
                pendingGoogleCallback, { if (pendingGoogleCallback == it) pendingGoogleCallback = null },
                pendingRecoveryNotice, { pendingRecoveryNotice = null }) { lightBackground, intro ->
                systemBars.isAppearanceLightStatusBars = lightBackground
                systemBars.isAppearanceLightNavigationBars = lightBackground
                if (Build.VERSION.SDK_INT >= 29) {
                    window.isNavigationBarContrastEnforced = !intro && normalNavigationContrast
                }
            }
            SautiTheme { playUpdate.UpdateDialog() }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        acceptIntent(intent)
        if (BuildConfig.DEBUG) Log.d("SautiPushRoute", "intent accepted=${pendingPushRoute != null}")
    }

    private fun acceptIntent(intent: Intent?) {
        val recovery = NativeRecoveryLink.from(intent)
        if (recovery != null) {
            setIntent(Intent(intent).setData(null))
            val url = recovery.browserUrl
            pendingRecoveryNotice = when {
                url == null -> "This recovery link is invalid or expired. Enter your email to request a new one."
                NativeRecoveryLink.openResetPage(this, url) -> null
                else -> "Could not open password recovery. Check that a browser is available and try the email link again."
            }
            return
        }
        val callback = NativeGoogleSignIn.callbackFrom(intent)
        if (callback != null) {
            pendingGoogleCallback = callback
            setIntent(Intent(intent).setData(null))
        } else {
            setIntent(intent)
            pendingPushRoute = NativePushManager.routeFromIntent(intent)
        }
    }

    override fun onResume() {
        super.onResume()
        appResumeVersion++
    }

    override fun onPostResume() {
        super.onPostResume()
        playUpdate.check()
    }
}

/** Compose 1.10 submits two unset (NaN) refresh votes per draw on API35+.
 * Samsung's implementation logs a caller stack for each repeated unset vote,
 * adding UI-thread work during video swipes. Opt out of this experimental
 * voting API before the first ComposeView is constructed; system refresh
 * policy and Media3's video-surface frame-rate selection remain in control.
 */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
private fun configureSamsungVideoUiCompatibility() {
    if (Build.VERSION.SDK_INT >= 35 && Build.MANUFACTURER.equals("samsung", ignoreCase = true))
        androidx.compose.ui.ComposeUiFlags.isAdaptiveRefreshRateEnabled = false
}

/** Live production feed is the main Home; demo content remains an explicit design sandbox. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SautiNativePreview(pendingPushRoute: String?, onPushRouteConsumed: () -> Unit,
    appResumeVersion: Int, pendingGoogleCallback: Uri?, onGoogleCallbackConsumed: (Uri) -> Unit,
    pendingRecoveryNotice: String?, onRecoveryNoticeConsumed: () -> Unit,
    onSystemBarAppearance: (lightBackground: Boolean, intro: Boolean) -> Unit) {
    val context = LocalContext.current
    // Local-only appearance preference. No account API or analytics is involved.
    val themePrefs = remember(context) {
        context.getSharedPreferences("sautilink_native_appearance", Context.MODE_PRIVATE)
    }
    var darkOverride by remember(themePrefs) {
        mutableStateOf<Boolean?>(
            if (themePrefs.contains("dark_theme_override"))
                themePrefs.getBoolean("dark_theme_override", false) else false
        )
    }
    // Light is the default; explicit in-app choices are persisted.
    val isDark = darkOverride ?: false
    // Retain light UI state on rotation / ordinary activity recreation.
    var startupSplash by rememberSaveable { mutableStateOf(true) }
    LaunchedEffect(Unit) {
        delay(1_050)
        startupSplash = false
    }
    var root by rememberSaveable { mutableStateOf(0) }
    var detail by rememberSaveable { mutableStateOf<String?>(null) }
    var showLogin by rememberSaveable { mutableStateOf(false) }
    var recoveryNotice by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingRecoveryNotice) {
        if (pendingRecoveryNotice != null) {
            showLogin = true
            detail = "production-recovery"
            recoveryNotice = pendingRecoveryNotice
            onRecoveryNoticeConsumed()
        }
    }
    LaunchedEffect(detail) {
        if (detail != "production-recovery") recoveryNotice = null
    }
    var composerOpen by rememberSaveable { mutableStateOf(false) }
    var composerInFlight by remember { mutableStateOf(false) }
    var postDraft by rememberSaveable { mutableStateOf("") }
    var postsRefresh by remember { mutableIntStateOf(0) }
    var unreadNotifications by remember { mutableIntStateOf(0) }
    var storiesRevision by remember { mutableIntStateOf(0) }
    var storyCreateRequested by rememberSaveable { mutableStateOf(false) }
    var storyReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var storyDeepId by rememberSaveable { mutableStateOf<String?>(null) }
    var storyProfile by rememberSaveable { mutableStateOf<String?>(null) }
    var activityRevision by remember { mutableIntStateOf(0) }
    val lifecycle = LocalLifecycleOwner.current
    var visibleOnScreen by remember(lifecycle) {
        mutableStateOf(lifecycle.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
    }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) visibleOnScreen = true
            if (event == Lifecycle.Event.ON_STOP) visibleOnScreen = false
        }
        lifecycle.lifecycle.addObserver(observer)
        onDispose { lifecycle.lifecycle.removeObserver(observer) }
    }
    var savedRequestVersion by remember { mutableIntStateOf(0) }
    var menuEntryDestination by rememberSaveable { mutableStateOf<String?>(null) }
    var settingsPrivacyFocus by rememberSaveable { mutableStateOf(false) }
    var mediaStartIndex by rememberSaveable { mutableStateOf(0) }
    var previousDetail by rememberSaveable { mutableStateOf<String?>(null) }
    var profileReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var memberProfileReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var viewedProfileHandle by rememberSaveable { mutableStateOf("") }
    var entityExploreActive by rememberSaveable { mutableStateOf(false) }
    var entityExploreQuery by rememberSaveable { mutableStateOf("") }
    var entityExploreReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var entityExploreProfile by rememberSaveable { mutableStateOf("") }
    var entityExploreMemberReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var entityExplorePostId by rememberSaveable { mutableStateOf("") }
    var entityExplorePostReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var entityExploreAccount by rememberSaveable { mutableStateOf<String?>(null) }
    var notificationPostId by rememberSaveable { mutableStateOf("") }
    var postReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var dashboardReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var notificationRoomSlug by rememberSaveable { mutableStateOf<String?>(null) }
    var roomReturn by rememberSaveable { mutableStateOf<String?>(null) }
    var messageDeepId by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingMessagePeerId by rememberSaveable { mutableStateOf<String?>(null) }
    val productionAuth = remember(context.applicationContext) {
        (context.applicationContext as SautiLinkApplication).productionAuth
    }
    var initialRestoreFinished by remember(productionAuth) { mutableStateOf(false) }
    val google = remember(context.applicationContext) { NativeGoogleSignIn(context.applicationContext) }
    var googleBusy by remember { mutableStateOf(false) }
    var googleMessage by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingGoogleCallback, initialRestoreFinished) {
        val callback = pendingGoogleCallback ?: return@LaunchedEffect
        if (!initialRestoreFinished) return@LaunchedEffect
        googleBusy = true
        try {
            if (google.finish(callback, productionAuth)) {
                if (detail == "production-signup") detail = null
            }
        } catch (cancelled: kotlinx.coroutines.CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            if (detail != "production-signup") showLogin = true
            googleMessage = if (failure is AuthRequestException) failure.message
                else "Google sign-in couldn't finish. Please try again."
        } finally {
            googleBusy = false
            onGoogleCallbackConsumed(callback)
        }
    }
    // A local, per-user welcome choice only. Never persist credentials here.
    val welcomePreferences = remember(context.applicationContext) {
        context.applicationContext.getSharedPreferences("sautilink_native_welcome_v1", Context.MODE_PRIVATE)
    }
    val activeAccountId = productionAuth.account?.id
    var inlineVideoReturnDetail by rememberSaveable(activeAccountId) { mutableStateOf<String?>(null) }
    var inlineVideoReturnProfile by rememberSaveable(activeAccountId) { mutableStateOf("") }
    var inlineVideoReturnMemberOrigin by rememberSaveable(activeAccountId) { mutableStateOf<String?>(null) }
    fun openVideos() { inlineVideoReturnDetail = null; detail = "videos" }
    fun closeVideos() {
        if (inlineVideoReturnDetail == "member-profile") {
            viewedProfileHandle = inlineVideoReturnProfile
            memberProfileReturn = inlineVideoReturnMemberOrigin
        }
        detail = inlineVideoReturnDetail
        inlineVideoReturnDetail = null
        inlineVideoReturnProfile = ""
        inlineVideoReturnMemberOrigin = null
    }
    var dmConversationOpen by remember(activeAccountId) { mutableStateOf(false) }
    LaunchedEffect(activeAccountId) { if (activeAccountId != null) showLogin = false }
    var homeRequest by remember(activeAccountId) { mutableStateOf<com.sautilink.nativeapp.feature.home.HomeFeedRequest?>(null) }
    DisposableEffect(productionAuth, activeAccountId) {
        onDispose { StagingFeedClient(productionAuth).clearCache(); com.sautilink.nativeapp.feature.home.AuthorizedImageContinuity.clear(productionAuth) }
    }
    val storyPlaybackWindow = remember(productionAuth, activeAccountId) { com.sautilink.nativeapp.ui.components.NativeStoryPlaybackWindow() }
    var storiesFeed by remember(activeAccountId) { mutableStateOf(NativeStoriesFeed()) }
    var storiesLoaded by remember(activeAccountId) { mutableStateOf(false) }
    var storiesLoading by remember(activeAccountId) { mutableStateOf(activeAccountId != null) }
    var storiesFailed by remember(activeAccountId) { mutableStateOf(false) }
    var storiesClock by remember(activeAccountId) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(activeAccountId, visibleOnScreen, appResumeVersion, storiesRevision) {
        if (activeAccountId == null || !visibleOnScreen) return@LaunchedEffect
        while (true) {
            storiesLoading = !storiesLoaded; storiesFailed = false
            try {
                val result = NativeStoriesClient(productionAuth).feed()
                if (productionAuth.account?.id == activeAccountId) { storiesFeed = result; storiesLoaded = true }
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
            catch (_: Exception) { if (productionAuth.account?.id == activeAccountId) storiesFailed = true }
            finally { if (productionAuth.account?.id == activeAccountId) storiesLoading = false }
            storiesClock = System.currentTimeMillis()
            delay(60_000)
        }
    }
    LaunchedEffect(activeAccountId) {
        if (entityExploreActive && entityExploreAccount != activeAccountId) {
            entityExploreActive = false
            if (detail == "entity-explore") detail = null
        }
    }
    LaunchedEffect(detail) {
        if (detail !in setOf("entity-explore", "member-profile", "post", "media")) entityExploreActive = false
    }
    // Memory-only menu identity, scoped to the active account and cleared on sign-out/switch.
    var menuProfile by remember(activeAccountId) { mutableStateOf<NativeProfile?>(null) }
    var welcomeDone by remember(activeAccountId) {
        mutableStateOf(activeAccountId == null ||
            welcomePreferences.getBoolean("completed_$activeAccountId", false))
    }
    val followSuggestions = remember(welcomePreferences) {
        com.sautilink.nativeapp.feature.auth.RegistrationFollowSuggestions(
            { welcomePreferences.getBoolean(it, false) },
            { key, value -> welcomePreferences.edit().putBoolean(key, value).apply() })
    }
    var suggestedFollowsPending by remember(activeAccountId) {
        mutableStateOf(followSuggestions.pending(activeAccountId))
    }
    // Don't allow a partially verified registration to bypass its existing server-side gates.
    var profileGate by remember(activeAccountId) { mutableStateOf<Boolean?>(null) }
    fun markNativeRegistrationCompleted() {
        val owner = productionAuth.account?.id
        followSuggestions.registered(owner)
        suggestedFollowsPending = followSuggestions.pending(owner)
    }
    fun finishNativeRegistration() {
        suggestedFollowsPending = followSuggestions.pending(productionAuth.account?.id)
        detail = null; root = 0; profileGate = true
    }
    fun finishFollowSuggestions() {
        val owner = activeAccountId ?: return
        if (productionAuth.account?.id != owner) return
        followSuggestions.complete(owner)
        suggestedFollowsPending = false
    }
    LaunchedEffect(activeAccountId) {
        if (activeAccountId == null) { profileGate = null; return@LaunchedEffect }
        profileGate = null
        profileGate = try { productionAuth.loadOwnProfile() != null }
        catch (_: Exception) {
            // A temporary profile lookup error cannot invalidate a legitimate offline session.
            true
        }
    }
    LaunchedEffect(productionAuth) {
        productionAuth.restoreSession()
        initialRestoreFinished = true
        if (productionAuth.sessionState == StagingSessionState.RETRYABLE_ERROR) {
            delay(2000); productionAuth.restoreSession()
        }
    }
    LaunchedEffect(productionAuth.account?.id, appResumeVersion) {
        val activity = context as? MainActivity
        val announcementReceipt = activity?.intent?.getStringExtra("sautilink_announcement_receipt")
            ?: activity?.intent?.takeIf { it.getStringExtra("type") == "announcement" }?.getStringExtra("source_id")
        if (productionAuth.account != null && announcementReceipt != null) {
            runCatching { com.sautilink.nativeapp.feature.notifications.NativeAnnouncementsClient(productionAuth).receipt(announcementReceipt, "opened") }
            activity?.intent?.removeExtra("sautilink_announcement_receipt")
            activity?.intent?.removeExtra("source_id")
        }
    }
    LaunchedEffect(productionAuth.account?.id, appResumeVersion) {
        if (productionAuth.account != null) {
            NativePushManager.sync(context, productionAuth)
            runCatching { com.sautilink.nativeapp.feature.settings.NativeSettingsClient(productionAuth).initializeFollowingPostAlerts() }
            runCatching { NativeNotificationsClient(productionAuth).loadPage() }
                .onSuccess { page -> unreadNotifications = page.unreadCount }
        } else unreadNotifications = 0
    }
    // A sampled background observation only; auth, navigation, and content never wait for it.
    LaunchedEffect(activeAccountId, visibleOnScreen, appResumeVersion) {
        if (activeAccountId == null || !visibleOnScreen) return@LaunchedEffect
        delay(2_000)
        NativePlayIntegrityMonitor.syncIfDue(context.applicationContext, productionAuth)
    }
    // Platform-wide activity is ephemeral, opt-in, reciprocal and foreground-only.
    LaunchedEffect(productionAuth.account?.id, visibleOnScreen, activityRevision, appResumeVersion) {
        if (productionAuth.account == null || !visibleOnScreen) return@LaunchedEffect
        val dm = NativeMessagesClient(productionAuth)
        if (!runCatching { dm.activityStatusEnabled() }.getOrDefault(false)) return@LaunchedEffect
        val live = NativeDmRealtime(productionAuth, null, null, {}, {}, {})
        try {
            live.start(this, true)
            while (true) {
                runCatching { dm.touchActivity() }
                delay(180_000)
            }
        } finally { live.close() }
    }
    var announcementRoute by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pendingPushRoute, announcementRoute) {
        val route = announcementRoute ?: pendingPushRoute ?: return@LaunchedEffect
        inlineVideoReturnDetail = null
        val path = route.substringBefore('?').trimEnd('/')
        if (BuildConfig.DEBUG) Log.d("SautiPushRoute", "apply accepted route")
        when {
            path == "/notifications" -> detail = "notifications"
            path == "/home" -> { detail = null; root = 0 }
            path == "/explore" -> { detail = null; root = 1 }
            path == "/videos" -> detail = "videos"
            path == "/stories" -> { storyDeepId = null; storyProfile = null; storyReturn = null; detail = "stories" }
            path.startsWith("/stories/") -> {
                storyDeepId = path.removePrefix("/stories/"); storyProfile = null; storyReturn = null; detail = "stories"
            }
            path == "/profile" -> { detail = null; root = 4 }
            path == "/rooms" -> { notificationRoomSlug = null; roomReturn = null; detail = "rooms" }
            path.startsWith("/rooms/") -> {
                notificationRoomSlug = path.removePrefix("/rooms/"); roomReturn = null; detail = "rooms"
            }
            path == "/settings" -> detail = "settings"
            path.startsWith("/post/") -> {
                notificationPostId = path.removePrefix("/post/"); postReturn = null; detail = "post"
            }
            path.startsWith("/u/") -> {
                viewedProfileHandle = path.removePrefix("/u/")
                memberProfileReturn = null; detail = "member-profile"
            }
            path == "/messages" -> { detail = null; root = 3 }
            path.startsWith("/messages/") -> {
                messageDeepId = path.removePrefix("/messages/"); detail = null; root = 3
            }
        }
        if (announcementRoute != null) announcementRoute = null else onPushRouteConsumed()
    }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    fun notice(message: String) { scope.launch { snackbar.showSnackbar(message) } }
    fun startGoogleSignIn() {
        if (!productionAuth.configured || productionAuth.sessionState != StagingSessionState.SIGNED_OUT || googleBusy) return
        googleBusy = true
        googleMessage = null
        scope.launch {
            try {
                val linkSettings = google.linkSettingsIfNeeded(context)
                if (linkSettings != null) {
                    googleMessage = "Allow SautiLink to open sautilink.com in Android settings, then try again."
                    context.startActivity(linkSettings)
                } else {
                    context.startActivity(google.startIntent())
                }
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (_: android.content.ActivityNotFoundException) {
                googleMessage = "A browser is needed to continue with Google."
            } catch (_: Exception) {
                googleMessage = "Google sign-in couldn't start. Please try again."
            } finally {
                googleBusy = false
            }
        }
    }
    fun openMedia(index: Int) { mediaStartIndex = index; previousDetail = detail; detail = "media" }
    fun closeMedia() { detail = previousDetail; previousDetail = null }
    fun openEntityUrl(value: String) {
        com.sautilink.nativeapp.feature.stories.nativeStoryIdFromUrl(value)?.let { id ->
            if (detail != "stories") storyReturn = detail
            storyDeepId = id; storyProfile = null; detail = "stories"
            return
        }
        if (!NativeWebBrowserActivity.open(context, value)) notice("Unable to open this link.")
    }
    fun openWebsite(section: String) {
        // Only allow official, verified destinations; no arbitrary URL input from content.
        val destination = when (section) {
            "cloud-engine" -> "https://cloudengine.sautilink.com/"
            "router-setup" -> "https://router.sautilink.com/"
            in setOf("terms", "community-guidelines", "help", "about", "contact", "privacy") -> "https://sautilink.com/$section"
            else -> return
        }
        openEntityUrl(destination)
    }
    fun openDeviceLanguage() {
        runCatching {
            context.startActivity(Intent(android.provider.Settings.ACTION_LOCALE_SETTINGS))
        }.onFailure { notice("Language settings are unavailable on this device.") }
    }

    fun toggleTheme() {
        val nextDark = !isDark
        darkOverride = nextDark
        themePrefs.edit().putBoolean("dark_theme_override", nextDark).apply()
    }

    fun openEntityProfile(handle: String) {
        // A canonical card target can legitimately end in a dot; prose punctuation rules do not apply.
        val normalized = handle.trim().lowercase()
        if (!Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(normalized)) return
        // A mention inside a profile must not replace its Back destination with itself.
        if (detail != "member-profile") memberProfileReturn = detail
        viewedProfileHandle = normalized
        detail = "member-profile"
    }
    fun openEntityHashtag(hashtag: String) {
        val entity = parseTextEntities(hashtag).singleOrNull()
        if (entity?.kind != TextEntityKind.HASHTAG || entity.end != hashtag.length) return
        if (!entityExploreActive) {
            entityExploreReturn = detail
            entityExploreProfile = viewedProfileHandle
            entityExploreMemberReturn = memberProfileReturn
            entityExplorePostId = notificationPostId
            entityExplorePostReturn = postReturn
            entityExploreAccount = activeAccountId
            entityExploreActive = true
        }
        entityExploreQuery = entity.target
        detail = "entity-explore"
    }
    fun closeEntityExplore() {
        viewedProfileHandle = entityExploreProfile
        memberProfileReturn = entityExploreMemberReturn
        notificationPostId = entityExplorePostId
        postReturn = entityExplorePostReturn
        detail = entityExploreReturn
        entityExploreActive = false
    }

    val showingLoginForm = activeAccountId == null && showLogin &&
        detail !in setOf("production-signup", "production-recovery")
    BackHandler(detail != null || composerOpen || root != 0 || showingLoginForm) {
        when {
            composerOpen -> if (!composerInFlight) composerOpen = false else notice("Wait for upload to finish")
            showingLoginForm -> showLogin = false
            detail == "entity-explore" -> closeEntityExplore()
            detail == "media" -> closeMedia()
            detail == "menu" -> detail = null
            detail == menuEntryDestination && menuEntryDestination != null -> {
                menuEntryDestination = null
                detail = "menu"
            }
            detail == "dashboard" -> detail = dashboardReturn
            detail == "production-profile" -> detail = profileReturn
            detail == "member-profile" -> detail = memberProfileReturn
            detail == "videos" -> closeVideos()
            detail == "my-posts" -> detail = null
            detail == "post" -> detail = postReturn
            detail == "stories" -> { detail = storyReturn; storyDeepId = null; storyProfile = null }
            detail == "rooms" && notificationRoomSlug != null -> {
                notificationRoomSlug = null; detail = roomReturn
            }
            detail == "production-signup" || detail == "production-recovery" -> detail = "production-auth"
            detail != null -> detail = null
            else -> root = 0
        }
    }

    val currentEntityProfile by rememberUpdatedState<(String) -> Unit>(::openEntityProfile)
    val currentEntityHashtag by rememberUpdatedState<(String) -> Unit>(::openEntityHashtag)
    val currentEntityUrl by rememberUpdatedState<(String) -> Unit>(::openEntityUrl)
    val textNavigation = remember {
        SautiTextNavigation(onProfile = { currentEntityProfile(it) }, onHashtag = { currentEntityHashtag(it) },
            onUrl = { currentEntityUrl(it) })
    }
    val uriHandler = remember {
        object : UriHandler {
            override fun openUri(uri: String) = currentEntityUrl(uri)
        }
    }
    // Startup and the intro use light system-bar icons over the scene.
    val showingStartup = startupSplash ||
        (!initialRestoreFinished && productionAuth.sessionState == StagingSessionState.CHECKING)
    val showingAuthIntro = !showingStartup && activeAccountId == null && !showLogin &&
        productionAuth.configured && productionAuth.sessionState == StagingSessionState.SIGNED_OUT &&
        detail !in setOf("production-signup", "production-recovery")
    SideEffect { onSystemBarAppearance(!showingStartup && !showingAuthIntro && !isDark && detail != "videos" && !(detail == "stories" && (storyDeepId != null || storyProfile != null)), showingAuthIntro) }
    SautiTheme(darkTheme = isDark) {
      CompositionLocalProvider(LocalSautiTextNavigation provides textNavigation,
          LocalUriHandler provides uriHandler,
          com.sautilink.nativeapp.ui.components.LocalNativePlaybackBlocked provides composerOpen,
          LocalNativeStoryPresence provides NativeStoryPresence(
              storiesFeed.activeGroups(storiesClock).map { it.author.username }.toSet(),
              open = { handle -> storyProfile = handle; storyDeepId = null; storyReturn = detail; detail = "stories" })) {
        when {
            // Keep the auth screen mounted during a later Retry session. Replacing it
            // with splash cancels its remembered coroutine scope and aborts the retry.
            showingStartup -> {
                SautiStartupSplash()
            }
            showingAuthIntro -> NativeSignInIntro(
                onCreateAccount = { detail = "production-signup" },
                onLogin = { showLogin = true }
            )
            productionAuth.account == null -> {
                when (detail) {
                    "production-signup" -> NativeRegistrationScreen(
                        client = productionAuth,
                        onBack = { detail = null; googleMessage = null },
                        onRegistrationCompleted = ::markNativeRegistrationCompleted,
                        onFinished = ::finishNativeRegistration,
                        onLogin = { detail = null; showLogin = true; googleMessage = null },
                        onGoogle = ::startGoogleSignIn,
                        googleBusy = googleBusy, googleMessage = googleMessage)
                    "production-recovery" -> NativeRecoveryScreen(client = productionAuth,
                        recoveryNotice = recoveryNotice,
                        onBack = { detail = "production-auth" })
                    else -> NativeAuthScreen(client = productionAuth,
                        onBack = { showLogin = false; detail = null; googleMessage = null },
                        onViewProfile = { detail = "production-auth" },
                        onRegister = { detail = "production-signup"; googleMessage = null },
                        onRecovery = { detail = "production-recovery" },
                        isEntry = !showLogin,
                        onGoogle = ::startGoogleSignIn,
                        googleBusy = googleBusy, googleMessage = googleMessage,
                        onBeforeSignOut = { NativePushManager.unregister(context, productionAuth) })
                }
            }
            detail == "production-signup" -> {
                NativeRegistrationScreen(client = productionAuth,
                    onBack = { detail = "production-auth" },
                    onRegistrationCompleted = ::markNativeRegistrationCompleted,
                        onFinished = ::finishNativeRegistration)
            }
            profileGate == null -> SautiStartupSplash()
            profileGate == false -> {
                NativeRegistrationScreen(client = productionAuth,
                    onBack = { detail = "production-auth" },
                    onRegistrationCompleted = ::markNativeRegistrationCompleted,
                        onFinished = ::finishNativeRegistration)
            }
            suggestedFollowsPending -> com.sautilink.nativeapp.feature.explore.NativeSuggestedFollows(
                productionAuth, operationScope = scope,
                onSkip = ::finishFollowSuggestions, onNext = ::finishFollowSuggestions)
            !welcomeDone -> {
                SautiWelcomeOnboarding(auth = productionAuth, onComplete = {
                    activeAccountId?.let { id ->
                        welcomePreferences.edit().putBoolean("completed_$id", true).apply()
                    }
                    welcomeDone = true
                    if (detail == "production-auth") detail = null
                })
            }
            else -> {
                val returnEntity = when (detail) {
                    "member-profile" -> viewedProfileHandle
                    "post" -> notificationPostId
                    "entity-explore" -> entityExploreQuery
                    else -> ""
                }
                val selectedTab: Int? = if(detail == "videos" || detail == null && root == 3 && dmConversationOpen) null
                else if (detail == null || detail == "notifications" || detail == "videos") {
                    when (detail) {
                        "notifications" -> 3
                        "videos" -> 4
                        else -> when (root) { 0 -> 0; 1 -> 1; 3 -> 2; 4 -> 5; else -> 0 }
                    }
                } else null
                NativeAuthenticatedAppHost(
                    auth = productionAuth,
                    accountId = activeAccountId,
                    destination = sessionDestinationKey(detail, root, returnEntity),
                    contentRevision = postsRefresh,
                    immersiveStory = detail == "stories" && (storyDeepId != null || storyProfile != null),
                    snackbar = snackbar,
                    selectedTab = selectedTab,
                    unreadNotifications = unreadNotifications,
                    showComposerButton = detail == null && root == 0,
                    onTabSelected = { tab ->
                        inlineVideoReturnDetail = null
                        entityExploreActive = false
                        menuEntryDestination = null
                        when (tab) {
                            0 -> { detail = null; root = 0 }
                            1 -> { detail = null; root = 1 }
                            2 -> { detail = null; root = 3 }
                            3 -> { detail = "notifications" }
                            4 -> { detail = "videos" }
                            5 -> { detail = null; root = 4 }
                        }
                    },
                    onOpenInlineVideo = {
                        inlineVideoReturnDetail = detail
                        inlineVideoReturnProfile = viewedProfileHandle
                        inlineVideoReturnMemberOrigin = memberProfileReturn
                        detail = "videos"
                    },
                    onCreatePost = { composerOpen = true },
                    onCreateStory = {
                        storyReturn = null; storyDeepId = null; storyProfile = null
                        storyCreateRequested = true; detail = "stories"
                    },
                    destinationContent = {
                val sessionPresentations = checkNotNull(LocalSessionScreenPresentation.current)
                when (detail) {
                    "entity-explore" -> NativeExploreScreen(auth = productionAuth,
                        initialQuery = entityExploreQuery, onBack = ::closeEntityExplore,
                        onSignIn = { detail = "production-auth" },
                        onOpenProfile = ::openEntityProfile,
                        onOpenPost = { id -> notificationPostId = id; postReturn = "entity-explore"; detail = "post" })
                    "settings" -> SautiSettingsTypography { NativeSettingsScreen(
                        auth = productionAuth,
                        focusPrivacy = settingsPrivacyFocus,
                        isDark = isDark,
                        onBack = {
                            detail = if (menuEntryDestination == "settings") "menu" else null
                            menuEntryDestination = null
                            settingsPrivacyFocus = false
                        },
                        onToggleTheme = ::toggleTheme,
                        onSignIn = { detail = "production-auth" },
                        onOpenProfile = { profileReturn = "settings"; detail = "production-profile" },
                        onOpenNotifications = { detail = "notifications" },
                        onOpenAuth = { detail = "production-auth" },
                        onOpenRecovery = { detail = "production-recovery" },
                        onVerificationRemoved = { ownerId ->
                            // Only a confirmed removal for the still-active owner may update
                            // local identity. Other profiles and later server reviews stay authoritative.
                            if (productionAuth.account?.id == ownerId) {
                                menuProfile = menuProfile?.takeIf { it.id == ownerId }?.copy(
                                    verified = false, badgeType = "standard", verifiedSince = "")
                                StagingFeedClient(productionAuth).confirmOwnVerificationRemoved(ownerId)
                                sessionPresentations.invalidate("feed:")
                                postsRefresh++
                            }
                        }
                    ) }
                    "verification" -> NativeVerificationScreen(
                        auth = productionAuth,
                        onHome = { detail = null; root = 0 },
                        onBack = { detail = "menu" }
                    )
                    "marketplace" -> NativeMarketplaceScreen(onBack = {
                        detail = if (menuEntryDestination == "marketplace") "menu" else null
                        menuEntryDestination = null
                    })
                    "stories" -> NativeStoriesScreen(auth = productionAuth,
                        initialCreate = storyCreateRequested,
                        initialFeed = storiesFeed,
                        playbackWindow = storyPlaybackWindow,
                        onCreateConsumed = { storyCreateRequested = false },
                        onBack = { detail = storyReturn; storyDeepId = null; storyProfile = null },
                        onSignIn = { detail = "production-auth" }, initialStoryId = storyDeepId,
                        initialUsername = storyProfile, onChanged = { storiesRevision++ },
                        onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = "stories"; detail = "member-profile" })
                    "appeals" -> NativeAppealsScreen(auth = productionAuth,
                        onBack = { menuEntryDestination = null; detail = "menu" },
                        onSignIn = { detail = "production-auth" })
                    "menu" -> SautiSettingsTypography { NativeMenuScreen(
                        auth = productionAuth,
                        isDark = isDark,
                        confirmedProfile = menuProfile,
                        onProfileConfirmed = { menuProfile = it },
                        onBack = { detail = null },
                        onProfile = {
                            if (productionAuth.account == null) detail = "production-auth"
                            else { detail = null; root = 4 }
                        },
                        onMarketplace = {
                            menuEntryDestination = "marketplace"
                            detail = "marketplace"
                        },
                        onLive = { notice("Live · Coming soon") },
                        onSaved = {
                            detail = null
                            root = 0
                            savedRequestVersion++
                        },
                        onNotifications = {
                            menuEntryDestination = "notifications"
                            detail = "notifications"
                        },
                        onVerification = { detail = "verification" },
                        onSettings = {
                            menuEntryDestination = "settings"
                            settingsPrivacyFocus = false
                            detail = "settings"
                        },
                        onPrivacy = {
                            menuEntryDestination = "settings"
                            settingsPrivacyFocus = true
                            detail = "settings"
                        },
                        onLanguage = ::openDeviceLanguage,
                        onAppeals = { menuEntryDestination = "appeals"; detail = "appeals" },
                        onWebsite = ::openWebsite,
                        onToggleTheme = ::toggleTheme,
                        onSignOut = {
                            scope.launch {
                                runCatching { NativePushManager.unregister(context, productionAuth) }
                                runCatching {
                                    productionAuth.signOut {
                                        detail = null
                                        root = 0
                                        Toast.makeText(context, "Signed out", Toast.LENGTH_SHORT).show()
                                    }
                                }.onFailure { notice("Could not complete sign out. Try again.") }
                            }
                        }
                    ) }
                    "production-auth" -> NativeAuthScreen(client = productionAuth, onBack = { detail = null; root = 0 },
                        onViewProfile = { profileReturn = "production-auth"; detail = "production-profile" },
                        onRegister = { detail = "production-signup" },
                        onRecovery = { detail = "production-recovery" },
                        onBeforeSignOut = { NativePushManager.unregister(context, productionAuth) })
                    "production-signup" -> NativeRegistrationScreen(client = productionAuth,
                        onBack = { detail = null; googleMessage = null },
                        onRegistrationCompleted = ::markNativeRegistrationCompleted,
                        onFinished = ::finishNativeRegistration,
                        onLogin = { detail = null; showLogin = true; googleMessage = null },
                        onGoogle = ::startGoogleSignIn,
                        googleBusy = googleBusy, googleMessage = googleMessage)
                    "production-recovery" -> NativeRecoveryScreen(client = productionAuth,
                        recoveryNotice = recoveryNotice,
                        onBack = { detail = "production-auth" })
                    "dashboard" -> NativeDashboardScreen(auth = productionAuth,
                        onBack = { detail = dashboardReturn },
                        storyQuota = storiesFeed.quota,
                        onOpenPost = { id -> notificationPostId = id; postReturn = "dashboard"; detail = "post" })
                    "production-profile" -> NativeProfileScreen(auth = productionAuth,
                        onOpenStories = { handle -> storyProfile = handle; storyDeepId = null; storyReturn = "production-profile"; detail = "stories" },
                        onBack = { detail = profileReturn }, onSignIn = { detail = "production-auth" },
                        onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = "production-profile"; detail = "member-profile" },
                        onOpenPosts = { detail = "my-posts" },
                        onOpenDashboard = { dashboardReturn = "production-profile"; detail = "dashboard" },
                        onOpenPost = { id -> notificationPostId = id; postReturn = "production-profile"; detail = "post" })
                    "member-profile" -> NativeProfileScreen(auth = productionAuth, username = viewedProfileHandle,
                        onOpenStories = { handle -> storyProfile = handle; storyDeepId = null; storyReturn = "member-profile"; detail = "stories" },
                        onBack = { detail = memberProfileReturn }, onSignIn = { detail = "production-auth" },
                        onStartMessage = { recipientId ->
                            pendingMessagePeerId = recipientId
                            detail = null
                            root = 3
                        },
                        onOpenPost = { id -> notificationPostId = id; postReturn = "member-profile"; detail = "post" })
                    "my-posts" -> NativeOwnPostsScreen(auth = productionAuth, refreshKey = postsRefresh,
                        onBack = { detail = null; root = 4 }, onCreate = { composerOpen = true },
                        onChanged = { StagingFeedClient(productionAuth).clearCache(); postsRefresh++ })
                    "announcements" -> com.sautilink.nativeapp.feature.notifications.NativeAnnouncementsScreen(productionAuth, onBack = { detail = "notifications" }, onNavigate = { announcementRoute = it })
                    "notifications" -> NativeNotificationsScreen(auth = productionAuth,
                        onOpenAnnouncements = { detail = "announcements" },
                        onUnreadChanged = { unreadNotifications = it },
                        onBack = {
                            detail = if (menuEntryDestination == "notifications") "menu" else null
                            menuEntryDestination = null
                        }, onSignIn = { detail = "production-auth" },
                        onOpenProfile = { handle ->
                            viewedProfileHandle = handle; memberProfileReturn = "notifications"; detail = "member-profile"
                        }, onOpenRoom = { slug -> notificationRoomSlug = slug; roomReturn = "notifications"; detail = "rooms" },
                        onOpenPost = { id -> notificationPostId = id; postReturn = "notifications"; detail = "post" },
                        onOpenStory = { id -> storyDeepId = id; storyProfile = null; storyReturn = "notifications"; detail = "stories" },
                        onOpenInbox = { detail = null; root = 3 })
                    "post" -> NativePostDetailScreen(auth = productionAuth, requestedPostId = notificationPostId,
                        onBack = { detail = postReturn }, onSignIn = { detail = "production-auth" },
                        onOpenProfile = { handle ->
                            viewedProfileHandle = handle; memberProfileReturn = "post"; detail = "member-profile"
                        }, initialComments = false)
                    "videos" -> ProductionShortVideosScreen(auth = productionAuth,
                        onBack = ::closeVideos, onSignIn = { detail = "production-auth" },
                        onOpenProfile = { handle ->
                            viewedProfileHandle = handle; memberProfileReturn = "videos"; detail = "member-profile"
                        }, onOpenPost = { id -> notificationPostId = id; postReturn = "videos"; detail = "post" })
                    "rooms" -> NativeRoomsScreen(auth = productionAuth,
                        onBack = {
                            detail = if (notificationRoomSlug != null) roomReturn
                                else if (menuEntryDestination == "rooms") "menu" else null
                            menuEntryDestination = null
                            notificationRoomSlug = null
                        }, onSignIn = { detail = "production-auth" },
                        onOpenProfile = { handle ->
                            viewedProfileHandle = handle; memberProfileReturn = "rooms"; detail = "member-profile"
                        }, initialRoomSlug = notificationRoomSlug)
                    "media" -> MediaViewerScreen(startIndex = mediaStartIndex, onBack = ::closeMedia, onNotice = ::notice)
                    else -> when (root) {
                        0 -> StagingFeedScreen(
                            auth = productionAuth,
                            onBack = {},
                            onSignIn = { detail = "production-auth" },
                            asHome = true,
                            savedRequestVersion = savedRequestVersion,
                            requestedFeed = homeRequest,
                            onFeedRequestConsumed = { consumed -> if (homeRequest === consumed) homeRequest = null },
                            onOpenMenu = { detail = "menu" },
                            onOpenDiscover = { detail = null; root = 1 },
                            onOpenNotifications = { menuEntryDestination = null; detail = "notifications" },
                            onOpenSettings = { detail = "settings" },
                            onOpenVideos = ::openVideos,
                            onOpenRooms = { detail = "rooms" },
                            onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = null; detail = "member-profile" },
                            onOpenPost = { id -> notificationPostId = id; postReturn = null; detail = "post" }
                        )
                        1 -> NativeExploreScreen(auth = productionAuth,
                            onOpenTrending = {
                                activeAccountId?.let { homeRequest = com.sautilink.nativeapp.feature.home.HomeFeedRequest(it, "trending") }
                                detail = null; root = 0
                            },
                            onSignIn = { detail = "production-auth" },
                            onOpenProfile = { handle ->
                                viewedProfileHandle = handle; memberProfileReturn = null; detail = "member-profile"
                            },
                            onOpenPost = { id -> notificationPostId = id; postReturn = null; detail = "post" })
                        3 -> NativeInboxScreen(auth = productionAuth,
                            stories = {
                                com.sautilink.nativeapp.feature.stories.NativeChatStories(
                                    productionAuth, storiesFeed, menuProfile, { menuProfile = it },
                                    storiesLoading, storiesFailed, { storiesRevision++ },
                                    onCreate = {
                                        storyReturn = null; storyDeepId = null; storyProfile = null
                                        storyCreateRequested = true; detail = "stories"
                                    },
                                    onOpen = { id ->
                                        storyReturn = null; storyProfile = null; storyDeepId = id; detail = "stories"
                                    }, playbackWindow = storyPlaybackWindow, warmEnabled = root == 3 && detail == null && visibleOnScreen)
                            },
                            onConversationVisibleChanged = { dmConversationOpen = it },
                            onSignIn = { detail = "production-auth" },
                            onOpenPrivacy = { settingsPrivacyFocus = true; detail = "settings" },
                            onActivityVisibilityChanged = { activityRevision++ },
                            initialPeerId = pendingMessagePeerId,
                            onPeerConsumed = { pendingMessagePeerId = null },
                            onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = null; detail = "member-profile" },
                            initialConversationId = messageDeepId,
                            onDeepLinkConsumed = { messageDeepId = null })
                        4 -> NativeProfileScreen(auth = productionAuth, onBack = { root = 0 },
                            onOpenStories = { handle -> storyProfile = handle; storyDeepId = null; storyReturn = null; detail = "stories" },
                            onSignIn = { detail = "production-auth" },
                            onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = null; detail = "member-profile" },
                            onOpenPosts = { detail = "my-posts" },
                            onOpenDashboard = { dashboardReturn = null; detail = "dashboard" },
                            onOpenPost = { id -> notificationPostId = id; postReturn = null; detail = "post" })
                        else -> StagingFeedScreen(
                            auth = productionAuth, onBack = {}, onSignIn = { detail = "production-auth" },
                            asHome = true,
                            savedRequestVersion = savedRequestVersion,
                            requestedFeed = homeRequest,
                            onFeedRequestConsumed = { consumed -> if (homeRequest === consumed) homeRequest = null },
                            onOpenMenu = { detail = "menu" },
                            onOpenDiscover = { detail = null; root = 1 },
                            onOpenNotifications = { menuEntryDestination = null; detail = "notifications" },
                            onOpenSettings = { detail = "settings" },
                            onOpenVideos = ::openVideos,
                            onOpenRooms = { detail = "rooms" },
                            onOpenProfile = { handle -> viewedProfileHandle = handle; memberProfileReturn = null; detail = "member-profile" },
                            onOpenPost = { id -> notificationPostId = id; postReturn = null; detail = "post" }
                        )
                    }
                }
                    },
                    overlayContent = {
                        if (composerOpen) {
                            ModalBottomSheet(sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), onDismissRequest = {
                                if (!composerInFlight) composerOpen = false else notice("Wait for upload to finish")
                            }, shape = SautiShape.Sheet, containerColor = MaterialTheme.colorScheme.background, tonalElevation = 0.dp) {
                                NativePostComposer(auth = productionAuth, draft = postDraft, onDraftChange = { postDraft = it },
                                    onDismiss = { composerOpen = false },
                                    onPublished = { publishedId ->
                                        postDraft = ""; StagingFeedClient(productionAuth).clearCache(); postsRefresh++
                                        activeAccountId?.let { homeRequest = com.sautilink.nativeapp.feature.home.HomeFeedRequest(it, "for_you", publishedId) }
                                        composerOpen = false; detail = null; root = 0; notice("Post published")
                                    },
                                    onSignIn = { composerOpen = false; detail = "production-auth" },
                                    onUploadActivity = { composerInFlight = it })
                            }
                        }
                        Unit
                    }
                )
            }
        }
      }
      com.sautilink.nativeapp.feature.notifications.NativeAnnouncementsHost(
          productionAuth, visibleOnScreen && !showingStartup && activeAccountId != null && profileGate == true && !composerOpen && detail != "announcements",
          onNavigate = { announcementRoute = it })
      com.sautilink.nativeapp.feature.notifications.NativePlatformActivityReporter(productionAuth,visibleOnScreen && !showingStartup && activeAccountId != null)
    }
}
