package com.sautilink.nativeapp.feature.stories

import com.sautilink.nativeapp.ui.theme.sautiChromeInk
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.profile.NativeProfilesClient
import com.sautilink.nativeapp.feature.profile.NativeProfile
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException

internal val StoryGradient = Brush.linearGradient(listOf(Color(0xFFFF6A32), Color(0xFFFF225B)))
internal data class NativeStoryPresence(val usernames: Set<String> = emptySet(), val open: (String) -> Unit = {})
internal val LocalNativeStoryPresence = staticCompositionLocalOf { NativeStoryPresence() }

@Composable
internal fun StoryProfileAvatarRing(username: String, modifier: Modifier = Modifier,
    content: @Composable () -> Unit) {
    val presence = LocalNativeStoryPresence.current
    StoryAvatarRing(username in presence.usernames, { presence.open(username) }, modifier, content)
}

@Composable
internal fun StoriesButton(unreadCount: Int, onClick: () -> Unit) {
    BadgedBox(badge = { if (unreadCount > 0) Badge { Text(if (unreadCount > 99) "99+" else "$unreadCount") } }) {
        IconButton(onClick = onClick, modifier = Modifier.size(48.dp)) {
            Icon(NativeStoriesIcon, "Stories${if (unreadCount > 0) ", $unreadCount unwatched" else ""}",
                Modifier.size(25.dp), tint = sautiChromeInk())
        }
    }
}

@Composable
internal fun StoryAvatarRing(active: Boolean, onOpen: () -> Unit, modifier: Modifier = Modifier,
    content: @Composable () -> Unit) {
    Box(modifier.then(if (active) Modifier.border(2.5.dp, StoryGradient, CircleShape).padding(4.dp)
        .clickable(onClickLabel = "View stories", onClick = onOpen) else Modifier), contentAlignment = Alignment.Center) { content() }
}

@Composable
internal fun NativeStoriesScreen(auth: StagingAuthClient, onBack: () -> Unit, onSignIn: () -> Unit,
    onOpenProfile: (String) -> Unit, onChanged: () -> Unit = {}, initialStoryId: String? = null,
    initialUsername: String? = null, initialCreate: Boolean = false,
    onCreateConsumed: () -> Unit = {}, initialFeed: NativeStoriesFeed? = null,
    playbackWindow: com.sautilink.nativeapp.ui.components.NativeStoryPlaybackWindow? = null) {
    val accountId = auth.account?.id
    val client = remember(auth) { NativeStoriesClient(auth) }
    var feed by remember(accountId) { mutableStateOf(initialFeed ?: NativeStoriesFeed()) }
    var refresh by remember(accountId) { mutableIntStateOf(0) }
    var loading by remember(accountId) { mutableStateOf(true) }
    var error by remember(accountId) { mutableStateOf<String?>(null) }
    val directEntry = remember(accountId, initialStoryId, initialUsername) {
        initialCreate || initialStoryId != null || initialUsername != null
    }
    val cachedEntry = remember(accountId, initialStoryId, initialUsername) {
        initialFeed?.activeGroups()?.firstOrNull { group ->
            initialStoryId?.let { id -> group.stories.any { it.id == id } } == true ||
                initialUsername?.let { it == group.author.username } == true
        }
    }
    var selected by remember(accountId, initialStoryId, initialUsername) {
        mutableStateOf(initialStoryId?.takeIf { id -> cachedEntry?.stories?.any { it.id == id } == true }
            ?: cachedEntry?.startStoryId())
    }
    var create by remember(accountId) { mutableStateOf(false) }
    LaunchedEffect(accountId, initialCreate) {
        if (initialCreate && accountId != null) {
            create = true
            onCreateConsumed()
        }
    }
    var ownProfile by remember(accountId) { mutableStateOf<NativeProfile?>(null) }
    LaunchedEffect(accountId) {
        if (accountId == null || directEntry && !initialCreate) return@LaunchedEffect
        try {
            val result = NativeProfilesClient(auth).own()
            if (auth.account?.id == accountId) ownProfile = result
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* The Create tile works even while its optional portrait is unavailable. */ }
    }
    var initialConsumed by remember(accountId, initialStoryId, initialUsername) { mutableStateOf(cachedEntry != null) }
    var clock by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) { while (true) { kotlinx.coroutines.delay(1_000); clock = System.currentTimeMillis() } }
    LaunchedEffect(accountId, refresh, initialStoryId, initialUsername) {
        if (accountId == null) { loading = false; return@LaunchedEffect }
        loading = true; error = null
        try {
            val loaded = loadNativeStoryEntry(feed, initialStoryId, initialUsername,
                client::feed, client::story, client::profile)
            if (auth.account?.id == accountId) {
                feed = loaded
                if (!initialConsumed || selected == null && (initialStoryId != null || initialUsername != null)) {
                    selected = initialStoryId?.takeIf { id -> loaded.activeGroups().any { group -> group.stories.any { it.id == id } } }
                        ?: initialUsername?.let { handle -> loaded.activeGroups().firstOrNull { it.author.username == handle }?.startStoryId() }
                    if (directEntry && !initialCreate && selected == null) error = "This story is no longer available."
                }
                initialConsumed = true
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) {
            error = failure.message ?: "Stories could not load. Try again."
            if (directEntry && (failure as? com.sautilink.nativeapp.feature.auth.AuthRequestException)?.httpStatus in setOf(401,403,404,410)) selected = null
        } finally { loading = false }
    }
    val groups = feed.activeGroups(clock).sortedBy { if (it.author.id == accountId) 0 else 1 }
    val storyItems = groups.flatMap { group -> group.stories.map { group.author to it } }
    StoryEntrySurface(directEntry, waiting = selected == null && !create,
        loading = loading, signedIn = accountId != null, error = error,
        onBack = onBack, onRetry = { refresh++ }, onSignIn = onSignIn) {
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Text("Stories", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.Rounded.Refresh, "Refresh stories", { refresh++ }, enabled = !loading)
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.Rounded.Add, "Create story", { create = true }, enabled = accountId != null)
        }
        Text("Little moments. Available for 24 hours.", Modifier.padding(horizontal = 20.dp).padding(bottom = 14.dp),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (accountId == null) {
            Column(Modifier.padding(24.dp)) { Text("Sign in to watch and share stories."); Button(onClick = onSignIn) { Text("Sign in") } }
        } else {
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error != null) Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(error.orEmpty(), Modifier.weight(1f), color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { refresh++ }) { Text("Retry") }
            }
            if (!directEntry) {
                val entries = chatStoryEntries(feed, accountId, clock)
                val ownAuthor = entries.own?.author ?: ownProfile?.let {
                    NativeStoryAuthor(it.id, it.username, it.displayName, it.verified, it.badgeType, it.hasAvatar)
                }
                ChatStoryCircles(entries, ownAuthor, loading, error != null, { refresh++ },
                    { create = true }, { selected = it }, avatar = { author ->
                        if (author != null) StoryAuthorAvatar(auth, author, Modifier.fillMaxSize())
                        else SautiAvatar("S", Modifier.fillMaxSize(), SautiColors.Blue)
                    })
            }
            Spacer(Modifier.weight(1f))
        }
    }
    }
    if (create) NativeStoryComposer(auth, feed.quota, onClose = { create = false; if (directEntry) onBack() }, onPublished = {
        create = false; refresh++; onChanged(); if (directEntry) onBack()
    })
    selected?.let { id ->
        if (storyItems.any { it.second.id == id }) NativeStoryViewer(auth, storyItems, id, feed.serverOffsetMs,
            onClose = { selected = null; refresh++; onChanged(); if (directEntry) onBack() }, onOpenProfile = { handle -> selected = null; onOpenProfile(handle) },
            onChanged = { refresh++; onChanged() }, retainedPlaybackWindow = playbackWindow)
        else if (!loading) LaunchedEffect(id) {
            selected = null
            if (directEntry && error == null) error = "This story is no longer available."
        }
    }
}

@Composable
internal fun StoryAuthorAvatar(auth: StagingAuthClient, author: NativeStoryAuthor, modifier: Modifier = Modifier) {
    val initials = author.displayName.split(' ').filter { it.isNotBlank() }.take(2).map { it.first().uppercaseChar() }.joinToString("").ifBlank { "SL" }
    if (author.hasAvatar) AuthorizedImage(auth, "/api/profile-media/${author.username}/avatar", "${author.displayName} profile picture",
        modifier.clip(CircleShape), fallback = { SautiAvatar(initials, modifier, SautiColors.Blue) })
    else SautiAvatar(initials, modifier, SautiColors.Blue)
}
