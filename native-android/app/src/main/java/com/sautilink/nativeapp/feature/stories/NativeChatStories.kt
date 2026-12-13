package com.sautilink.nativeapp.feature.stories

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.profile.NativeProfile
import com.sautilink.nativeapp.feature.profile.NativeProfilesClient
import com.sautilink.nativeapp.ui.components.NativeStoryPlaybackWindow
import com.sautilink.nativeapp.ui.components.rememberNativePlaybackSource
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiIcon
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.components.sautiActionFeedback
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

internal fun NativeStoryGroup.startStoryId(): String? =
    (stories.firstOrNull { !it.seen } ?: stories.firstOrNull())?.id

internal data class ChatStoryEntries(val own: NativeStoryGroup?, val others: List<NativeStoryGroup>)
internal fun chatStoryEntries(feed: NativeStoriesFeed, owner: String?, now: Long): ChatStoryEntries {
    val active = feed.activeGroups(now).distinctBy { it.author.id }
    return ChatStoryEntries(active.firstOrNull { it.author.id == owner }, active.filterNot { it.author.id == owner })
}

/** Uses the account-scoped Stories feed already maintained by the app shell. */
@Composable
internal fun NativeChatStories(auth: StagingAuthClient, feed: NativeStoriesFeed,
    confirmedProfile: NativeProfile?, onProfileConfirmed: (NativeProfile) -> Unit,
    loading: Boolean, failed: Boolean, onRetry: () -> Unit, onCreate: () -> Unit, onOpen: (String) -> Unit,
    playbackWindow: NativeStoryPlaybackWindow, warmEnabled: Boolean) {
    val owner = auth.account?.id ?: return
    var portrait by remember(owner) { mutableStateOf(confirmedProfile?.takeIf { it.id == owner }) }
    val confirmed by rememberUpdatedState(onProfileConfirmed)
    LaunchedEffect(owner, confirmedProfile) {
        if (confirmedProfile?.id == owner) { portrait = confirmedProfile; return@LaunchedEffect }
        try {
            val profile = NativeProfilesClient(auth).own()
            if (profile != null && auth.account?.id == owner && profile.id == owner) { portrait = profile; confirmed(profile) }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* Create remains available without the optional portrait. */ }
    }
    var now by remember(owner) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(owner, feed) {
        // Expiration updates stay inside the Chats rail, never on the scrolling Home feed.
        while (true) { now = System.currentTimeMillis(); delay(30_000) }
    }
    val entries = chatStoryEntries(feed, owner, now)
    // One likely next tap, metadata only. Never starts a second player or fetches video samples.
    val firstGroup = entries.own ?: entries.others.firstOrNull()
    val first = firstGroup?.startStoryId()?.let { id -> firstGroup.stories.firstOrNull { it.id == id } }
    if (first?.kind == "video") key(first.id) {
        rememberNativePlaybackSource(auth, first.id, first.playbackPath, enabled = warmEnabled && !loading && !failed,
            retainedRead = playbackWindow.forStory(first.id), keepReturnBootstrap = true)
    }
    val ownAuthor = entries.own?.author ?: portrait?.let {
        NativeStoryAuthor(it.id, it.username, it.displayName, it.verified, it.badgeType, it.hasAvatar)
    }
    ChatStoryCircles(entries, ownAuthor, loading, failed, onRetry, onCreate, onOpen,
        avatar = { author ->
            if (author != null) StoryAuthorAvatar(auth, author, Modifier.fillMaxSize())
            else SautiAvatar(auth.account?.displayName?.take(1).orEmpty(), Modifier.fillMaxSize(), SautiColors.Blue)
        })
}

@Composable
internal fun ChatStoryCircles(entries: ChatStoryEntries, ownAuthor: NativeStoryAuthor?,
    loading: Boolean, failed: Boolean, onRetry: () -> Unit, onCreate: () -> Unit, onOpen: (String) -> Unit,
    avatar: @Composable (NativeStoryAuthor?) -> Unit = {
        SautiAvatar(it?.displayName?.take(1) ?: "S", Modifier.fillMaxSize(), SautiColors.Blue)
    }) {
    val surface = MaterialTheme.colorScheme.background
    val fontScale = LocalDensity.current.fontScale
    val largeLabels = fontScale > 1.2f
    val showPrompt = entries.own == null && !loading && !failed
    val leadSpace by animateDpAsState(
        targetValue = if (showPrompt) { if (largeLabels) (28f * fontScale + 8f).dp else 24.dp } else 0.dp,
        animationSpec = tween(180), label = "story-prompt-space")
    LazyRow(Modifier.fillMaxWidth().testTag("chat-stories"),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item(key = "create") {
            val own = entries.own
            val addInteraction = remember { MutableInteractionSource() }
            val openOwn = { own?.startStoryId()?.let(onOpen) ?: onCreate() }
            StoryCircleTile(if (own == null) "Create story" else "View your stories", openOwn) {
                Box(Modifier.fillMaxWidth().height(leadSpace)) {
                    if (showPrompt) {
                    Surface(onClick = onCreate, shape = RoundedCornerShape(18.dp),
                        shadowElevation = 3.dp, color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.align(Alignment.TopCenter).widthIn(max = 92.dp).height(if (largeLabels) leadSpace else 28.dp)) {
                        Box(Modifier.padding(horizontal = 9.dp, vertical = 4.dp), contentAlignment = Alignment.Center) {
                            Text("What's up?", fontSize = 11.sp, lineHeight = 14.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    Box(Modifier.offset(x = 18.dp, y = leadSpace - 1.dp).size(7.dp).shadow(1.dp, CircleShape)
                        .background(MaterialTheme.colorScheme.surface, CircleShape))
                    }
                }
                Box(Modifier.size(84.dp), contentAlignment = Alignment.Center) {
                    StoryCirclePortrait("create", own != null, own?.unseenCount != 0, ownAuthor, avatar)
                    Box(Modifier.align(Alignment.BottomEnd).size(40.dp)
                        .semantics { contentDescription = "Add a story" }
                        .clickable(interactionSource = addInteraction, indication = null, role = Role.Button, onClick = onCreate), contentAlignment = Alignment.Center) {
                        Box(Modifier.size(28.dp).sautiActionFeedback(addInteraction).border(2.5.dp, surface, CircleShape).padding(2.5.dp)
                            .background(StoryGradient, CircleShape), contentAlignment = Alignment.Center) {
                            SautiIcon(Icons.Rounded.Add, null, Modifier.size(19.dp), tint = Color.White)
                        }
                    }
                }
                StoryCircleLabel(own?.author, fallback = "Create")
            }
        }
        items(entries.others, key = { it.author.id }) { group ->
            val author = group.author
            StoryCircleTile("${author.username}'s stories, ${group.unseenCount} unwatched",
                { group.startStoryId()?.let(onOpen) }) {
                Spacer(Modifier.height(leadSpace))
                StoryCirclePortrait(author.username, true, group.unseenCount > 0, author, avatar)
                StoryCircleLabel(author)
            }
        }
        if (loading && entries.others.isEmpty() && entries.own == null) items(3) { index ->
            Column(Modifier.width(96.dp).height(leadSpace + 108.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(leadSpace))
                Box(Modifier.size(84.dp).background(MaterialTheme.colorScheme.onSurface.copy(alpha = .05f), CircleShape)
                    .testTag("story-loading:$index"))
            }
        }
        if (failed) item(key = "retry") {
            StoryCircleTile("Retry Stories", onRetry) {
                Spacer(Modifier.height(leadSpace))
                Box(Modifier.size(84.dp).border(2.dp, StoryGradient, CircleShape), contentAlignment = Alignment.Center) {
                    SautiIcon(Icons.Rounded.Refresh, null, Modifier.size(26.dp), tint = MaterialTheme.colorScheme.onSurface)
                }
                StoryCircleLabel(null, "Retry")
            }
        }
    }
}

@Composable
private fun StoryCircleTile(description: String, onClick: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    Column(Modifier.width(96.dp).heightIn(min = 108.dp).semantics { contentDescription = description }
        .clickable(interactionSource = interaction, indication = null, role = Role.Button, onClick = onClick)
        .sautiActionFeedback(interaction), horizontalAlignment = Alignment.CenterHorizontally, content = content)
}

@Composable
private fun StoryCirclePortrait(tag: String, hasStory: Boolean, unseen: Boolean, author: NativeStoryAuthor?,
    avatar: @Composable (NativeStoryAuthor?) -> Unit) {
    val ring = if (unseen) StoryGradient else Brush.linearGradient(listOf(
        Color(0xFFFF6A32).copy(alpha = .45f), Color(0xFFFF225B).copy(alpha = .45f)))
    Box(Modifier.size(84.dp).testTag("story-ring:$tag")
        .then(if (hasStory) Modifier.border(2.5.dp, ring, CircleShape) else Modifier).padding(5.dp)
        .clip(CircleShape), contentAlignment = Alignment.Center) { avatar(author) }
}

@Composable
private fun StoryCircleLabel(author: NativeStoryAuthor?, fallback: String = "") {
    Row(Modifier.width(96.dp).padding(top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally)) {
        Text(author?.username?.removePrefix("@") ?: fallback, Modifier.weight(1f, fill = false),
            fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium,
            maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (author != null) SautiVerificationBadge(author.verified, author.badgeType, author.displayName,
            size = 10.dp, interactive = false, modifier = Modifier.testTag("chat-story-badge:${author.username}"))
    }
}
