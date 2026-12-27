package com.sautilink.nativeapp.feature.profile

import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu as DropdownMenu
import com.sautilink.nativeapp.ui.text.ContentLimits
import com.sautilink.nativeapp.ui.components.SautiGlassAlertDialog
import com.sautilink.nativeapp.ui.text.DisplayNamePolicy
import com.sautilink.nativeapp.ui.components.displayNameLimitHint

import com.sautilink.nativeapp.ui.theme.SautiColors
import com.sautilink.nativeapp.ui.components.SautiActionOutlineWidth
import com.sautilink.nativeapp.ui.components.SautiActionButtonShape
import com.sautilink.nativeapp.ui.components.SautiActionButtonHeight
import com.sautilink.nativeapp.ui.components.NativeSearchField
import com.sautilink.nativeapp.ui.components.SautiEntityText
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.BorderStroke
import android.content.Intent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Share
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import com.sautilink.nativeapp.ui.components.SautiHeaderAction
import com.sautilink.nativeapp.feature.home.FeedRefreshContainer
import com.sautilink.nativeapp.ui.components.LocalFloatingNavigationPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Category
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.PersonOutline
import androidx.compose.material.icons.rounded.AlternateEmail
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.VolumeOff
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import com.sautilink.nativeapp.ui.theme.sautiChromeInk
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.sautilink.nativeapp.ui.theme.SautiHeaderFont
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.ui.state.rememberSessionScreenPresentationAccess
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import com.sautilink.nativeapp.feature.auth.StagingSessionState
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.safety.MemberSafetyState
import com.sautilink.nativeapp.feature.safety.NativeReportDialog
import com.sautilink.nativeapp.feature.safety.NativeSafetyClient
import com.sautilink.nativeapp.ui.theme.SautiShape
import com.sautilink.nativeapp.ui.components.SautiExploreSkeleton
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import kotlinx.coroutines.launch
import java.net.URI

/** Matches the first 20 popular preview categories already defined by the SautiLink Web editor.
 * These are curated suggestions, not usage-count rankings. Search covers the full live catalog.
 */
private val PROFILE_CATEGORY_PREVIEW_SLUGS = listOf(
    "public-figure", "content-creator", "company", "artist",
    "government-official", "comedian", "entrepreneur", "musician", "actor",
    "athlete", "journalist", "media-company", "news-media-website",
    "organization", "nonprofit-organization", "software-company",
    "photographer", "fashion-model", "producer", "blogger"
)

/** Live profile for the owner or a discoverable member. Other users' connection lists stay private. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NativeProfileScreen(
    auth: StagingAuthClient,
    username: String? = null,
    onBack: (() -> Unit)? = null,
    onSignIn: () -> Unit,
    onOpenProfile: (String) -> Unit = {},
    onOpenPosts: () -> Unit = {},
    onOpenDashboard: () -> Unit = {},
    onStartMessage: (String) -> Unit = {},
    onOpenStories: (String) -> Unit = {},
    onOpenPost: (String) -> Unit = {},
    initiallyEditing: Boolean = false
) {
    val client = remember(auth) { NativeProfilesClient(auth) }
    val safety = remember(auth) { NativeSafetyClient(auth) }
    val uriHandler = LocalUriHandler.current
    val context = LocalContext.current
    val account = auth.account
    val accountId = account?.id
    var moreOpen by remember(username, accountId) { mutableStateOf(false) }
    var aboutOpen by remember(username, accountId) { mutableStateOf(false) }
    var canMessage by remember(username, accountId) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val ownerRoute = username == null
    val presentations = rememberSessionScreenPresentationAccess()
    val returnKey = "profile-navigation:${username ?: "own"}"
    val returnInitial = remember(presentations, accountId, username) { readProfileReturnPresentation(presentations.store, returnKey) }
    val catalogInitial = remember(presentations, accountId) { readProfileCatalogPresentation(presentations.store) }
    val profileScroll = key(accountId, username) { rememberLazyListState() }
    var returnScrollRestored by remember(username, accountId) { mutableStateOf(!returnInitial.restored) }
    var activityReady by remember(username, accountId) { mutableStateOf(false) }
    DisposableEffect(presentations, username, accountId) {
        onDispose { presentations.save(returnKey, returnInitial.revision, ProfileReturnPresentation(profileScroll.firstVisibleItemScrollOffset, profileScroll.firstVisibleItemIndex)) }
    }
    var refresh by remember(username, accountId) { mutableIntStateOf(0) }
    var userRefreshing by remember(username, accountId) { mutableStateOf(false) }
    var profile by remember(username, accountId) { mutableStateOf<NativeProfile?>(null) }
    val coverLayer = key(accountId, username) { rememberGraphicsLayer() }
    var visiblePostCount by remember(username, accountId) { mutableStateOf<Int?>(null) }
    LaunchedEffect(profile?.id, refresh) {
        val memberId = profile?.id ?: return@LaunchedEffect
        try { visiblePostCount = client.publishedPostCount(memberId) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* Optional count never blocks the profile or its posts. */ }
    }
    val profileImageRetention = remember(accountId, auth.mediaSessionGeneration, username,
        profile?.avatarRevision, profile?.headerRevision) {
        com.sautilink.nativeapp.feature.home.ProfileImageRetention("/api/profile-media/${profile?.username}/")
    }
    val activeProfileStory = rememberProfileStoryRingActive(auth, profile, refresh)
    var loading by remember(username, accountId) { mutableStateOf(false) }
    var loaded by remember(username, accountId) { mutableStateOf(false) }
    var error by remember(username, accountId) { mutableStateOf<String?>(null) }
    var edit by remember(username, accountId) { mutableStateOf(initiallyEditing && ownerRoute) }
    var connectionList by remember(username, accountId) { mutableStateOf<String?>(null) }
    var connections by remember(username, accountId) { mutableStateOf<List<NativeProfile>>(emptyList()) }
    var listLoading by remember(username, accountId) { mutableStateOf(false) }
    var listError by remember(username, accountId) { mutableStateOf<String?>(null) }
    var following by remember(username, accountId) { mutableStateOf<Boolean?>(null) }
    var followBusy by remember(username, accountId) { mutableStateOf(false) }
    var relationshipRevision by remember(username, accountId) { mutableIntStateOf(0) }
    var actionError by remember(username, accountId) { mutableStateOf<String?>(null) }
    var safetyState by remember(username, accountId) { mutableStateOf<MemberSafetyState?>(null) }
    var safetyBusy by remember(username, accountId) { mutableStateOf(false) }
    var reportOpen by remember(username, accountId) { mutableStateOf(false) }
    var blockConfirm by remember(username, accountId) { mutableStateOf(false) }
    var safetyNote by remember(username, accountId) { mutableStateOf<String?>(null) }
    var categoryCatalog by remember(username, accountId) {
        mutableStateOf<List<ProfileProfessionalCategory>>(catalogInitial.snapshot.categories)
    }
    var categoryEditing by remember(username, accountId) { mutableStateOf(false) }
    var categoryInfo by remember(username, accountId) { mutableStateOf(false) }
    var categorySaving by remember(username, accountId) { mutableStateOf(false) }
    var categoryError by remember(username, accountId) { mutableStateOf<String?>(null) }

    LaunchedEffect(profile?.id) {
        if (profile != null && categoryCatalog.isEmpty()) {
            try {
                categoryCatalog = client.categoryCatalog()
                presentations.save("profile-category-labels", catalogInitial.revision,
                    ProfileCatalogPresentation(categoryCatalog.take(1000)))
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { /* The profile does not wait for optional taxonomy labels. */ }
        }
    }

    BackHandler(edit || connectionList != null || categoryEditing) {
        when {
            categoryEditing -> categoryEditing = false
            edit -> edit = false
            else -> connectionList = null
        }
    }

    LaunchedEffect(auth, accountId, username, refresh) {
        if (account == null) return@LaunchedEffect
        loading = true
        error = null
        try {
            val result = if (ownerRoute) client.own() else client.byHandle(username)
            profile = result
            coroutineScope {
                val relation = async { if (result != null && result.id != account.id) client.following(result.id) else null }
                val messaging = async { result != null && result.id != account.id &&
                    runCatching { client.canMessage(result) }.getOrDefault(false) }
                following = relation.await()
                canMessage = messaging.await()
            }
            loaded = true
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            error = e.message ?: "Could not load profile."
        } finally { loading = false; userRefreshing = false }
    }
    LaunchedEffect(profile?.id, activityReady) {
        if (profile == null || !activityReady || returnScrollRestored) return@LaunchedEffect
        // Fresh authorization precedes restoring content position; no old privacy grant is reused.
        withFrameNanos { }; withFrameNanos { }
        profileScroll.scrollToItem(returnInitial.snapshot.firstIndex.coerceAtMost((profileScroll.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)), returnInitial.snapshot.scroll)
        returnScrollRestored = true
    }

    LaunchedEffect(auth, accountId, connectionList, refresh) {
        val kind = connectionList ?: return@LaunchedEffect
        if (!ownerRoute || account == null) return@LaunchedEffect
        listLoading = true
        listError = null
        try { connections = client.ownConnections(kind) }
        catch (e: Exception) { listError = e.message ?: "Could not load connections." }
        finally { listLoading = false }
    }

    LaunchedEffect(auth, accountId, profile?.id, refresh) {
        val member = profile ?: return@LaunchedEffect
        if (account == null || member.id == account.id) { safetyState = null; return@LaunchedEffect }
        try { safetyState = safety.memberState(member.username) }
        catch (e: Exception) { actionError = e.message ?: "Could not load safety controls." }
    }

    val profileMenu: @Composable () -> Unit = {
        Box {
            SautiHeaderAction(Icons.Rounded.MoreHoriz, "More profile options", { moreOpen = true }, enabled = profile != null, overlay = true)
            DropdownMenu(expanded = moreOpen && ownerRoute, onDismissRequest = { moreOpen = false }) {
                DropdownMenuItem(text = { Text("Copy profile link") }, leadingIcon = { Icon(Icons.Rounded.Public, null) }, onClick = {
                    moreOpen = false
                    profile?.username?.let { handle ->
                        context.getSystemService(android.content.ClipboardManager::class.java)
                            .setPrimaryClip(android.content.ClipData.newPlainText("SautiLink profile", "https://sautilink.com/u/$handle"))
                        android.widget.Toast.makeText(context, "Profile link copied", android.widget.Toast.LENGTH_SHORT).show()
                    }
                })
                DropdownMenuItem(text = { Text("Share profile") }, leadingIcon = { Icon(com.sautilink.nativeapp.ui.components.SautiPostIcons.Share, null) }, onClick = {
                    moreOpen = false
                    profile?.username?.let { handle -> runCatching { context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"; putExtra(Intent.EXTRA_TEXT, "https://sautilink.com/u/$handle") }, "Share profile")) } }
                })
                DropdownMenuItem(text = { Text("Edit profile") }, leadingIcon = { Icon(Icons.Rounded.Edit, null) }, onClick = { moreOpen = false; edit = true })
                DropdownMenuItem(text = { Text("Dashboard") }, leadingIcon = { Icon(Icons.Rounded.Dashboard, null) }, onClick = { moreOpen = false; onOpenDashboard() })
                DropdownMenuItem(text = { Text("Refresh profile") }, leadingIcon = { Icon(Icons.Rounded.Refresh, null) }, onClick = { moreOpen = false; userRefreshing = true; refresh++ })
            }
                        DropdownMenu(expanded = moreOpen && !ownerRoute, onDismissRequest = { moreOpen = false }) {
                            DropdownMenuItem(text = { Text("Share profile") },
                                leadingIcon = { Icon(com.sautilink.nativeapp.ui.components.SautiPostIcons.Share, null, Modifier.size(20.dp)) }, onClick = {
                                moreOpen = false
                                val handle = profile?.username ?: return@DropdownMenuItem
                                val share = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, "https://sautilink.com/u/$handle")
                                }
                                runCatching { context.startActivity(Intent.createChooser(share, "Share profile")) }
                            })
                            DropdownMenuItem(text = { Text("Report profile") },
                                leadingIcon = { Icon(Icons.Rounded.Flag, null, Modifier.size(20.dp)) }, onClick = {
                                moreOpen = false; reportOpen = true
                            })
                            DropdownMenuItem(text = { Text(
                                if (safetyState?.blocked == true) "Unblock account" else "Block account"
                            ) }, leadingIcon = { Icon(Icons.Rounded.Block, null, Modifier.size(20.dp)) },
                                onClick = { moreOpen = false; blockConfirm = true })
                            DropdownMenuItem(text = { Text("Restrict (not available yet)") },
                                enabled = false, onClick = {})
                            DropdownMenuItem(text = { Text("About this account") },
                                leadingIcon = { Icon(Icons.Rounded.Info, null, Modifier.size(20.dp)) },
                                onClick = { moreOpen = false; aboutOpen = true })
                        }
        }
    }
    val activityItems = if (account != null && profile != null && !edit && connectionList == null)
        rememberProfileActivityItems(auth, profile!!, ownerRoute, refresh,
            onOpenPost, onOpenPosts, onOpenProfile, onContentReady = { activityReady = true },
            relationshipRevision = relationshipRevision, following = following, scrollState = profileScroll) else null
    LaunchedEffect(edit, connectionList) { if (edit || connectionList != null) profileScroll.scrollToItem(0) }
    val bottomSpace = LocalFloatingNavigationPadding.current + 24.dp
    val mediaScrollReady = com.sautilink.nativeapp.feature.home.rememberFeedAutoplayReady(profileScroll)
    CompositionLocalProvider(com.sautilink.nativeapp.feature.home.LocalProfileImageRetention provides profileImageRetention) {
    Box(Modifier.fillMaxSize()) {
    FeedRefreshContainer(isRefreshing = userRefreshing && loading, refreshEnabled = account != null && !loading && !edit && connectionList == null,
        topOverlayPadding = if (profile != null && !edit && connectionList == null) 64.dp else 0.dp,
        newPostsAvailable = false, onRefresh = { userRefreshing = true; refresh++ }, onNewPosts = {}, modifier = Modifier.fillMaxSize()) {
    CompositionLocalProvider(com.sautilink.nativeapp.feature.home.LocalFeedAutoplayReady provides mediaScrollReady) {
    LazyColumn(Modifier.fillMaxSize().testTag("profile-scroll").background(MaterialTheme.colorScheme.background), state = profileScroll,
        contentPadding = PaddingValues(bottom = bottomSpace), verticalArrangement = Arrangement.spacedBy(12.dp),
        content = com.sautilink.nativeapp.ui.components.snapshotLazyListContent {
    item("profile-header") {
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background)
        .then(if (edit || connectionList != null || profile == null) Modifier.padding(horizontal = 14.dp) else Modifier),
        verticalArrangement = Arrangement.spacedBy(15.dp)) {
        if (edit || connectionList != null || profile == null) Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", {
                when { edit -> edit = false; connectionList != null -> connectionList = null; else -> onBack?.invoke() }
            }, overlay = true)
            Spacer(Modifier.width(12.dp))
            if (edit || connectionList != null) Text(if (edit) "Edit profile" else connectionList.orEmpty().replaceFirstChar { it.uppercase() },
                style = MaterialTheme.typography.headlineSmall, fontFamily = SautiHeaderFont)
        }

        if (account == null) {
            when (auth.sessionState) {
                StagingSessionState.CHECKING -> CircularProgressIndicator()
                else -> {
                    Text("Sign in to view SautiLink profiles.")
                    Button(onClick = onSignIn, shape = SautiShape.Pill) { Text("Sign in") }
                }
            }
        } else if (connectionList != null) {
            Text("Accounts visible to you", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (listLoading) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (listError != null) ProfileNotice(listError.orEmpty())
            if (!listLoading && listError == null && connections.isEmpty()) Text("No ${connectionList} yet.")
            connections.forEach { member ->
                Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer,
                    modifier = Modifier.fillMaxWidth().clickable { onOpenProfile(member.username) }) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ProfileAvatar(auth, member, 42)
                        Column {
                            Text(member.displayName, style = MaterialTheme.typography.titleMedium)
                            Text("@${member.username}", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (connections.size >= 100) Text("Showing the latest 100 connections.", style = MaterialTheme.typography.bodySmall)
        } else {
            if (loading && profile == null) repeat(3) { SautiExploreSkeleton() }
            if (error != null) ProfileNotice(error.orEmpty())
            if (!loading && loaded && profile == null && error == null) {
                ProfileNotice(if (ownerRoute) "Your social profile is still being prepared."
                    else "This profile is unavailable or is not discoverable.")
            }
            profile?.let { member ->
                val websiteLink = remember(member.website) {
                    runCatching { URI(member.website) }.getOrNull()?.takeIf {
                        it.scheme in listOf("http", "https") && !it.host.isNullOrBlank() && it.userInfo == null
                    }?.toString()
                }
                if (edit) {
                    NativeProfileMediaEditor(auth, member, imageRevision = refresh,
                        onChanged = { refresh++ })
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            ProfileSectionTitle("Profile category", Icons.Rounded.Category)
                            Text(categoryCatalog.firstOrNull { it.slug == member.categorySlug }?.label
                                    ?: "Not selected",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        OutlinedButton(onClick = { categoryEditing = true },
                            shape = RoundedCornerShape(13.dp)) {
                            Icon(Icons.Rounded.Category, null, Modifier.size(16.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(if (member.categorySlug.isNotBlank()) "Change" else "Add")
                        }
                    }
                    ProfileEditor(member, saving = followBusy, onCancel = { edit = false }) { values ->
                        followBusy = true
                        actionError = null
                        scope.launch {
                            try { profile = client.save(values, member.bio); edit = false }
                            catch (e: Exception) { actionError = e.message ?: "Could not save profile." }
                            finally { followBusy = false }
                        }
                    }
                    if (actionError != null) ProfileNotice(actionError.orEmpty())
                    HorizontalDivider()
                    IdentityEditor(client, member, onChanged = { edit = false; refresh++ })
                } else {
                    val category = categoryCatalog.firstOrNull { it.slug == member.categorySlug }
                    Column(Modifier.fillMaxWidth()) {
                            ProfileCoverHeader(cover = {
                                if (member.hasHeader) AuthorizedImage(auth,
                                    "/api/profile-media/${member.username}/header?v=${member.headerRevision}-$refresh",
                                    "${member.displayName}'s profile cover", Modifier.matchParentSize())
                            }, avatar = {
                                ProfileStoryAvatarFrame(active = activeProfileStory, onOpen = { onOpenStories(member.username) }) {
                                    ProfileAvatar(auth, member, 86, revision = refresh)
                                }
                            }, back = {}, more = {}, coverModifier = Modifier.drawWithContent {
                                coverLayer.record { this@drawWithContent.drawContent() }
                                drawLayer(coverLayer)
                            })
                            Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text(member.displayName,
                                        style = MaterialTheme.typography.titleLarge.copy(
                                            fontSize = 22.sp, lineHeight = 28.sp, letterSpacing = (-.5).sp),
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.weight(1f, fill = false),
                                        maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                                    SautiVerificationBadge(member.verified, member.badgeType,
                                        member.displayName, size = 19.dp, profileOwner = ownerRoute, interactive = true)
                                }
                                Text("@${member.username}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (category != null) {
                                    Text(category.label,
                                        color = MaterialTheme.colorScheme.primary,
                                        fontWeight = FontWeight.SemiBold,
                                        style = MaterialTheme.typography.labelLarge,
                                        modifier = Modifier.clickable { categoryInfo = true }
                                            .padding(vertical = 2.dp))
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    Row(Modifier.then(if (ownerRoute) Modifier.clickable { connectionList = "followers" } else Modifier),
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        verticalAlignment = Alignment.CenterVertically) {
                                        Text("${member.followers}", style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Bold)
                                        Text("Followers", style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Row(Modifier.then(if (ownerRoute) Modifier.clickable { connectionList = "following" } else Modifier),
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        verticalAlignment = Alignment.CenterVertically) {
                                        Text("${member.following}", style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Bold)
                                        Text("Following", style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                if (member.bio.isNotBlank()) {
                                    SautiEntityText(member.bio, style = MaterialTheme.typography.bodyLarge.copy(
                                        fontSize = 15.sp, lineHeight = 21.sp))
                                } else if (ownerRoute) {
                                    Text("Add a bio to introduce yourself.",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                if (member.location.isNotBlank() || websiteLink != null) {
                                    Row(verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                        if (member.location.isNotBlank()) {
                                            Icon(Icons.Rounded.LocationOn, null, Modifier.size(18.dp),
                                                tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(member.location, style = MaterialTheme.typography.bodySmall)
                                        }
                                    }
                                    if (websiteLink != null) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Icon(Icons.Rounded.Public, null, Modifier.size(18.dp),
                                                tint = MaterialTheme.colorScheme.primary)
                                            Spacer(Modifier.width(7.dp))
                                            Text(websiteLink, style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.primary,
                                                maxLines = 1,
                                                modifier = Modifier.clickable {
                                                    runCatching { uriHandler.openUri(websiteLink) }
                                                })
                                        }
                                    }
                                }
                                if (ownerRoute) {
                                    Row(Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedButton(onClick = { actionError = null; edit = true },
                                            colors = ButtonDefaults.outlinedButtonColors(contentColor = sautiChromeInk()),
                                            shape = SautiActionButtonShape,
                                            border = BorderStroke(SautiActionOutlineWidth, sautiChromeInk().copy(alpha = .82f)),
                                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                                            modifier = Modifier.weight(1f).heightIn(min = SautiActionButtonHeight)) {
                                            Icon(Icons.Rounded.Edit, null, Modifier.size(18.dp))
                                            Spacer(Modifier.width(5.dp))
                                            Text("Edit Profile")
                                        }
                                        OutlinedButton(onClick = onOpenDashboard,
                                            colors = ButtonDefaults.outlinedButtonColors(contentColor = sautiChromeInk()),
                                            shape = SautiActionButtonShape,
                                            border = BorderStroke(SautiActionOutlineWidth, sautiChromeInk().copy(alpha = .82f)),
                                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                                            modifier = Modifier.weight(1f).heightIn(min = SautiActionButtonHeight)) {
                                            Icon(Icons.Rounded.Dashboard, null, Modifier.size(18.dp))
                                            Spacer(Modifier.width(5.dp))
                                            Text("Dashboard")
                                        }
                                    }
                                } else if (member.id != account.id) {
                                    Row(Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    OutlinedButton(onClick = {
                                        val wasFollowing = following == true
                                        val desired = following != true
                                        followBusy = true; actionError = null
                                        scope.launch {
                                            try {
                                                client.setFollowing(member, desired)
                                                presentations.invalidate("feed:")
                                                StagingFeedClient(auth).invalidateFollowing()
                                                // The write response already confirms the exact member and state.
                                                // Do not reload the profile, images, scroll or its loaded posts.
                                                if (auth.account?.id == accountId && profile?.id == member.id) {
                                                    following = desired
                                                    profile = profile?.copy(followers = updatedProfileFollowerCount(
                                                        profile?.followers ?: member.followers, wasFollowing, desired))
                                                    relationshipRevision++
                                                }
                                            } catch (cancelled: CancellationException) { throw cancelled
                                            } catch (e: Exception) {
                                                actionError = e.message ?: "Could not change Follow."
                                            } finally { followBusy = false }
                                        }
                                    }, enabled = !followBusy && following != null && safetyState?.blocked != true,
                                        colors = ButtonDefaults.outlinedButtonColors(
                                            containerColor = SautiColors.Blue, contentColor = Color.White,
                                            disabledContainerColor = SautiColors.Blue.copy(alpha = .5f),
                                            disabledContentColor = Color.White.copy(alpha = .7f)),
                                        shape = SautiActionButtonShape,
                                        border = null,
                                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                                        modifier = Modifier.weight(1f).heightIn(min = SautiActionButtonHeight)) {
                                        Text(if (following == true) "Following" else "Follow")
                                    }
                                    if (canMessage && safetyState?.blocked != true) {
                                        OutlinedButton(onClick = { onStartMessage(member.id) },
                                            colors = ButtonDefaults.outlinedButtonColors(
                                            containerColor = SautiColors.Blue, contentColor = Color.White,
                                            disabledContainerColor = SautiColors.Blue.copy(alpha = .5f),
                                            disabledContentColor = Color.White.copy(alpha = .7f)),
                                            shape = SautiActionButtonShape,
                                            border = null,
                                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                                            modifier = Modifier.weight(1f).heightIn(min = SautiActionButtonHeight)) {
                                            Text("Message")
                                        }
                                    }
                                    }
                                }
                            }
                        }
                }
            }
        }
    }
    }
    activityItems?.invoke(this)
    if (account != null && profile != null && !edit && connectionList == null) item("profile-safety") {
        val member = profile!!
        Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (!ownerRoute && member.id != account.id) {
                        Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer) {
                            Column(Modifier.fillMaxWidth().padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ProfileSectionTitle("Safety controls", Icons.Rounded.Shield)
                                Text("Mute hides this member's activity. Block prevents interaction.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(onClick = {
                                        val desired = safetyState?.muted != true
                                        safetyBusy = true; actionError = null; safetyNote = null
                                        scope.launch {
                                            try {
                                                safety.setMuted(member.username, desired)
                                                presentations.invalidate("feed:")
                                                StagingFeedClient(auth).clearCache()
                                                safetyState = safety.memberState(member.username)
                                                safetyNote = if (desired) "Member muted." else "Member unmuted."
                                            } catch (e: Exception) { actionError = e.message ?: "Could not change mute." }
                                            finally { safetyBusy = false }
                                        }
                                    }, enabled = !safetyBusy && safetyState != null && safetyState?.blocked != true) {
                                        Icon(Icons.Rounded.VolumeOff, null, Modifier.size(18.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text(if (safetyState?.muted == true) "Unmute" else "Mute")
                                    }
                                    OutlinedButton(onClick = { blockConfirm = true },
                                        enabled = !safetyBusy && safetyState != null) {
                                        Icon(Icons.Rounded.Block, null, Modifier.size(18.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text(if (safetyState?.blocked == true) "Unblock" else "Block")
                                    }
                                    TextButton(onClick = { actionError = null; reportOpen = true }, enabled = !safetyBusy) {
                                        Icon(Icons.Rounded.Flag, null, Modifier.size(18.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text("Report")
                                    }
                                }
                            }
                        }
                        if (safetyNote != null) Text(safetyNote.orEmpty(), color = MaterialTheme.colorScheme.primary)
                    }
                    if (actionError != null) ProfileNotice(actionError.orEmpty())
        }
    }
    })
    }
    }

    if (profile != null && !edit && connectionList == null) ProfileCollapsingHeader(
        profileScroll, profile!!, visiblePostCount, coverLayer,
        back = { SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", { onBack?.invoke() }, overlay = true) },
        more = profileMenu)
    }
    }

    if (aboutOpen && profile != null) {
        val member = profile!!
        SautiGlassAlertDialog(onDismissRequest = { aboutOpen = false },
            title = { Text("About this account") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Name: ${member.displayName}")
                    Text("Username: @${member.username}")
                    Text("Joined: ${member.joinedAt.take(10).ifBlank { "Not available" }}")
                    Text(if (member.verified) "Verification: Verified"
                        else "Verification: Not verified")
                    Text("Verified since: " + runCatching {
                        java.time.LocalDate.parse(member.verifiedSince.take(10))
                            .format(java.time.format.DateTimeFormatter.ofPattern(
                                "MMMM yyyy", java.util.Locale.getDefault()))
                    }.getOrDefault("Not available"))
                    Text("Discoverability: ${if (member.discoverable) "Discoverable" else "Limited"}")
                    Text("Profile category: ${categoryCatalog.firstOrNull { it.slug == member.categorySlug }?.label ?: "Not selected"}")
                }
            },
            confirmButton = {
                TextButton(onClick = { aboutOpen = false }) { Text("Close") }
            })
    }
    if (categoryInfo && profile != null) {
        val category = categoryCatalog.firstOrNull { it.slug == profile?.categorySlug }
        SautiGlassAlertDialog(onDismissRequest = { categoryInfo = false },
            title = { Text(category?.label ?: "Profile category") },
            text = { Text(category?.description ?: "The profile owner chooses their professional category.") },
            confirmButton = { TextButton(onClick = { categoryInfo = false }) { Text("Close") } })
    }
    if (categoryEditing && ownerRoute && profile != null) {
        var search by remember(categoryEditing) { mutableStateOf("") }
        var selection by remember(categoryEditing) { mutableStateOf(profile?.categorySlug.orEmpty()) }
        val matches = remember(search, categoryCatalog) {
            val query = search.trim()
            if (query.isEmpty()) {
                PROFILE_CATEGORY_PREVIEW_SLUGS.mapNotNull { slug ->
                    categoryCatalog.firstOrNull { it.slug == slug }
                }
            } else {
                categoryCatalog.filter {
                    it.label.contains(query, ignoreCase = true) ||
                        it.group.contains(query, ignoreCase = true)
                }.take(35)
            }
        }
        SautiGlassAlertDialog(
            onDismissRequest = { if (!categorySaving) categoryEditing = false },
            title = { Text("Profile category") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NativeSearchField(search, { search = it.take(80) }, Modifier.fillMaxWidth(), placeholder = "Search all categories")
                    Text(if (search.isBlank()) "Popular categories · 20 suggestions"
                         else "Matching categories",
                         style = MaterialTheme.typography.labelMedium,
                         color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (search.isBlank() && selection.isNotBlank() &&
                        matches.none { it.slug == selection }) {
                        val current = categoryCatalog.firstOrNull { it.slug == selection }?.label
                        if (current != null) Text("Current: $current",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Column(Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState())) {
                        matches.forEach { option ->
                            Row(Modifier.fillMaxWidth()
                                .clickable { selection = option.slug }
                                .padding(vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically) {
                                RadioButton(selected = selection == option.slug,
                                    onClick = { selection = option.slug })
                                Spacer(Modifier.width(6.dp))
                                Text(option.label, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                        if (matches.isEmpty()) Text("No categories match your search.")
                    }
                    if (categoryError != null) Text(categoryError.orEmpty(),
                        color = MaterialTheme.colorScheme.error)
                }
            },
            confirmButton = {
                TextButton(enabled = !categorySaving, onClick = {
                    categorySaving = true; categoryError = null
                    scope.launch {
                        try {
                            profile = client.saveCategory(selection)
                            categoryEditing = false
                            refresh++
                        } catch (e: Exception) {
                            categoryError = e.message ?: "Could not save category."
                        } finally { categorySaving = false }
                    }
                }) { Text(if (categorySaving) "Saving…" else "Save") }
            },
            dismissButton = {
                TextButton(enabled = !categorySaving, onClick = { categoryEditing = false }) {
                    Text("Cancel")
                }
            }
        )
    }

    if (blockConfirm && profile != null) SautiGlassAlertDialog(onDismissRequest = { blockConfirm = false },
        title = { Text(if (safetyState?.blocked == true) "Unblock member?" else "Block member?") },
        text = { Text(if (safetyState?.blocked == true) "Allow this member to interact with you again?"
            else "This member will no longer be able to interact with you. You can undo this in Settings.") },
        confirmButton = { TextButton(onClick = {
            val member = profile ?: return@TextButton
            val desired = safetyState?.blocked != true
            blockConfirm = false; safetyBusy = true; actionError = null
            scope.launch {
                try {
                    safety.setBlocked(member.username, desired)
                    presentations.invalidate()
                    StagingFeedClient(auth).clearCache()
                    safetyState = MemberSafetyState(desired, false)
                    if (desired) onBack?.invoke() else safetyNote = "Member unblocked."
                } catch (e: Exception) { actionError = e.message ?: "Could not change block." }
                finally { safetyBusy = false }
            }
        }) { Text(if (safetyState?.blocked == true) "Unblock" else "Block") } },
        dismissButton = { TextButton(onClick = { blockConfirm = false }) { Text("Cancel") } })

    if (reportOpen && profile != null) NativeReportDialog("profile", safetyBusy, error = actionError,
        onDismiss = { reportOpen = false }) { reason, details ->
        val member = profile ?: return@NativeReportDialog
        safetyBusy = true; actionError = null
        scope.launch {
            try { safety.report("profile", member.id, reason, details); reportOpen = false; safetyNote = "Report submitted." }
            catch (e: Exception) { actionError = e.message ?: "Could not send report." }
            finally { safetyBusy = false }
        }
    }
}

@Composable
private fun ProfileEditor(profile: NativeProfile, saving: Boolean, onCancel: () -> Unit, onSave: (ProfileEdit) -> Unit) {
    var bio by remember(profile.id) { mutableStateOf(profile.bio) }
    var location by remember(profile.id) { mutableStateOf(profile.location) }
    var website by remember(profile.id) { mutableStateOf(profile.website) }
    var discoverable by remember(profile.id) { mutableStateOf(profile.discoverable) }
    var validation by remember(profile.id) { mutableStateOf<String?>(null) }
    ProfileSectionTitle("Profile details", Icons.Rounded.Edit)
    Text("@${profile.username}",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    OutlinedTextField(bio, { bio = ContentLimits.clip(it, maxOf(ContentLimits.BIO, ContentLimits.count(profile.bio))) }, label = { Text("Bio") },
        leadingIcon = { Icon(Icons.Rounded.Description, null, Modifier.size(21.dp)) },
        shape = RoundedCornerShape(16.dp),
        supportingText = { Text("${ContentLimits.count(bio)}/200") }, minLines = 3, maxLines = 6, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(location, { location = it.take(101) }, label = { Text("Location") },
        leadingIcon = { Icon(Icons.Rounded.LocationOn, null, Modifier.size(21.dp)) },
        shape = RoundedCornerShape(16.dp),
        supportingText = { Text("${location.length}/100") }, modifier = Modifier.fillMaxWidth())
    OutlinedTextField(website, { website = it.take(2049) }, label = { Text("Website (http:// or https://)") },
        leadingIcon = { Icon(Icons.Rounded.Public, null, Modifier.size(21.dp)) },
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth())
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text("Discoverable", modifier = Modifier.weight(1f))
        Switch(checked = discoverable, onCheckedChange = { discoverable = it })
    }
    Text("People can find and follow discoverable profiles.", style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (validation != null) ProfileNotice(validation.orEmpty())
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedButton(onClick = onCancel, enabled = !saving) { Text("Cancel") }
        Button(onClick = {
            validation = when {
                ContentLimits.bioProblem(bio, profile.bio) != null -> ContentLimits.bioProblem(bio, profile.bio)
                location.trim().length > 100 -> "Location must be 100 characters or fewer."
                website.trim().length > 2048 -> "Website must be 2,048 characters or fewer."
                else -> null
            }
            if (validation == null) onSave(ProfileEdit(bio, location, website, discoverable))
        }, enabled = !saving) { Text(if (saving) "Saving…" else "Save profile") }
    }
}

@Composable
private fun IdentityEditor(client: NativeProfilesClient, profile: NativeProfile, onChanged: () -> Unit) {
    val scope = rememberCoroutineScope()
    var controls by remember(profile.id) { mutableStateOf<IdentityControls?>(null) }
    var name by remember(profile.id) { mutableStateOf(profile.displayName) }
    var username by remember(profile.id) { mutableStateOf(profile.username) }
    var busy by remember(profile.id) { mutableStateOf(false) }
    var message by remember(profile.id) { mutableStateOf<String?>(null) }
    LaunchedEffect(client, profile.id) {
        try { controls = client.identityControls() }
        catch (e: Exception) { message = e.message ?: "Identity controls are unavailable." }
    }
    ProfileSectionTitle("Name and username", Icons.Rounded.PersonOutline)
    Text("Changes are limited by your account's identity policy.", style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (controls == null && message == null) LinearProgressIndicator(Modifier.fillMaxWidth())
    controls?.let { state ->
        OutlinedTextField(name, { name = ContentLimits.clip(it, maxOf(DisplayNamePolicy.MAX, DisplayNamePolicy.length(profile.displayName))) }, label = { Text("Display name") },
        supportingText = displayNameLimitHint(name),
        leadingIcon = { Icon(Icons.Rounded.PersonOutline, null, Modifier.size(21.dp)) },
        shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(), enabled = !busy)
        Text(if (state.verified) "${state.nameRemaining} name changes left this month."
            else "${state.nameRemaining} name changes left in 14 days.", style = MaterialTheme.typography.bodySmall)
        Button(onClick = {
            busy = true; message = null
            scope.launch {
                try {
                    val result = client.changeIdentity("display_name", name)
                    message = when (result) {
                        "changed" -> "Display name changed."
                        "pending" -> "Name change request submitted."
                        else -> "Name is unchanged."
                    }
                    controls = client.identityControls()
                    if (result == "changed") onChanged()
                } catch (e: Exception) { message = e.message ?: "Could not change display name." }
                finally { busy = false }
            }
        }, enabled = !busy && state.nameRemaining > 0 && name.trim() != profile.displayName && DisplayNamePolicy.valid(name)) {
            Text("Save display name")
        }
        HorizontalDivider()
        OutlinedTextField(username, { username = ContentLimits.clip(it.lowercase(), maxOf(ContentLimits.USERNAME, profile.username.length)) }, label = { Text("Username") },
        leadingIcon = { Icon(Icons.Rounded.AlternateEmail, null, Modifier.size(21.dp)) },
        shape = RoundedCornerShape(16.dp),
            prefix = { Text("@") }, modifier = Modifier.fillMaxWidth(), enabled = !busy && !state.usernameLocked,
            supportingText = if (username != profile.username && username.length >= 18) ({
                Text("${username.length}/20", color = if (username.length > 20) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
            }) else null)
        Text(if (state.usernameLocked) "This username is locked for this account."
            else "${state.usernameRemaining} username changes left in 30 days.",
            style = MaterialTheme.typography.bodySmall)
        Button(onClick = {
            busy = true; message = null
            scope.launch {
                try {
                    val result = client.changeIdentity("username", username)
                    message = if (result == "changed") "Username changed." else "Username is unchanged."
                    controls = client.identityControls()
                    if (result == "changed") onChanged()
                } catch (e: Exception) { message = e.message ?: "Could not change username." }
                finally { busy = false }
            }
        }, enabled = !busy && !state.usernameLocked && state.usernameRemaining > 0 &&
            username.trim() != profile.username && ContentLimits.usernameProblem(username.trim()) == null) {
            Text("Save username")
        }
    }
    if (message != null) ProfileNotice(message.orEmpty())
}

@Composable
private fun ProfileAvatar(auth: StagingAuthClient, profile: NativeProfile, size: Int,
                          revision: Int = 0) {
    val modifier = Modifier.size(size.dp).clip(CircleShape)
    if (profile.hasAvatar) AuthorizedImage(auth,
        "/api/profile-media/${profile.username}/avatar?v=${profile.avatarRevision}-$revision", "${profile.displayName}'s avatar", modifier,
        fallback = { ProfileAvatarFallback(profile.displayName, modifier) })
    else ProfileAvatarFallback(profile.displayName, modifier)
}

@Composable
private fun ProfileAvatarFallback(name: String, modifier: Modifier) {
    Surface(modifier = modifier, shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer) {
        Box(contentAlignment = Alignment.Center) {
            Text(name.firstOrNull()?.uppercase() ?: "S", style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onPrimaryContainer)
        }
    }
}

@Composable
private fun ProfileNotice(message: String) {
    Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer) {
        Text(message, Modifier.fillMaxWidth().padding(16.dp), style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun ProfileSectionTitle(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Row(verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, null, Modifier.size(21.dp), tint = MaterialTheme.colorScheme.primary)
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
    }
}
