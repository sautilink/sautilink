package com.sautilink.nativeapp.feature.notifications

import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu as DropdownMenu
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont as SautiHeaderFont
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.StagingSessionState
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.home.relativePostTime
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiNotificationSkeleton
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun NativeNotificationsScreen(
    auth: StagingAuthClient, onBack: () -> Unit, onSignIn: () -> Unit,
    onOpenProfile: (String) -> Unit, onOpenRoom: (String) -> Unit,
    onOpenPost: (String) -> Unit, onOpenInbox: () -> Unit,
    onOpenStory: (String) -> Unit = {},
    onOpenAnnouncements: () -> Unit = {},
    onUnreadChanged: (Int) -> Unit = {}
) {
    val client = remember(auth) { NativeNotificationsClient(auth) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it) scope.launch { NativePushManager.sync(context, auth) }
    }
    var selectedFilter by rememberSaveable(auth.account?.id) { mutableStateOf("all") }
    var items by remember(auth.account?.id, selectedFilter) { mutableStateOf<List<NativeNotification>>(emptyList()) }
    val listState = rememberLazyListState()
    var unread by remember(auth.account?.id) { mutableIntStateOf(0) }
    var refresh by remember { mutableIntStateOf(0) }
    var loading by remember(auth.account?.id, selectedFilter) { mutableStateOf(auth.account != null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var cursor by remember(auth.account?.id, selectedFilter) { mutableStateOf<NativeNotificationCursor?>(null) }
    var hasMore by remember(auth.account?.id, selectedFilter) { mutableStateOf(false) }
    var loadingMore by remember(auth.account?.id, selectedFilter) { mutableStateOf(false) }
    var paginationError by remember(auth.account?.id, selectedFilter) { mutableStateOf<String?>(null) }
    var requestVersion by remember { mutableIntStateOf(0) }
    fun loadMore() {
        if (loading || loadingMore || !hasMore || cursor == null) return
        val expectedOwner = auth.account?.id
        val expectedFilter = selectedFilter
        val version = requestVersion
        val next = cursor
        loadingMore = true; paginationError = null
        scope.launch {
            try {
                val page = client.loadPage(expectedFilter, next)
                if (auth.account?.id != expectedOwner || selectedFilter != expectedFilter || requestVersion != version) return@launch
                items = (items + page.items).distinctBy { it.groupKey }
                cursor = page.cursor ?: cursor; hasMore = page.hasMore
                unread = page.unreadCount; onUnreadChanged(unread)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (e: Exception) { if (version == requestVersion) paginationError = e.message }
            finally { if (version == requestVersion) loadingMore = false }
        }
    }
    LaunchedEffect(auth.account?.id, selectedFilter, refresh) {
        requestVersion++; loadingMore = false; paginationError = null
        if (auth.account == null) { items = emptyList(); return@LaunchedEffect }
        loading = true; error = null
        try {
            val page = client.loadPage(selectedFilter)
            items = page.items; cursor = page.cursor; hasMore = page.hasMore
            unread = page.unreadCount; onUnreadChanged(unread)
            listState.scrollToItem(0)
        }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) { error = e.message ?: "Could not load notifications." }
        finally { loading = false }
    }
    LaunchedEffect(listState, items.size, hasMore, loading, loadingMore, paginationError) {
        snapshotFlow {
            !loading && !loadingMore && hasMore && paginationError == null &&
                (listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1) >= items.size - 5
        }.collect { if (it) loadMore() }
    }
    val shown = if (selectedFilter == "unread") items.filterNot { it.isRead } else items
    val bodyTextColor = MaterialTheme.colorScheme.onSurface
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)) {
        Row(
            Modifier.fillMaxWidth().padding(start = 7.dp, end = 11.dp, top = 9.dp, bottom = 7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Text("Notifications", fontFamily = SautiHeaderFont, style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            TextButton(onClick = {
                busy = true; error = null
                scope.launch {
                    try {
                        client.markAllRead()
                        items = items.map { it.copy(isRead = true, unreadCount = 0) }
                        unread = 0; onUnreadChanged(0)
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (e: Exception) { error = e.message ?: "Could not mark notifications as read." }
                    finally { busy = false }
                }
            }, enabled = unread > 0 && !busy,
                colors = ButtonDefaults.textButtonColors(
                    contentColor = SautiColors.Red
                )) { Text("Mark all read", style = MaterialTheme.typography.labelMedium) }
        }
        NativeNotificationFilters(selectedFilter, { selectedFilter = it }, { refresh++ }, !loading && !busy)
        if (auth.account != null && NativePushManager.configured(context) &&
            Build.VERSION.SDK_INT >= 33 && !NativePushManager.permissionGranted(context)) {
            TextButton(
                onClick = { permission.launch(Manifest.permission.POST_NOTIFICATIONS) },
                modifier = Modifier.padding(horizontal = 12.dp)
            ) { Text("Enable device alerts") }
        }
        if (error != null) {
            Text(error.orEmpty(), Modifier.padding(18.dp), color = MaterialTheme.colorScheme.error)
            TextButton(onClick = { refresh++ }) { Text("Try again") }
        }
        if (auth.account == null) {
            Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (auth.sessionState == StagingSessionState.CHECKING) "Restoring session…"
                    else "Sign in to see notifications.")
                if (auth.sessionState != StagingSessionState.CHECKING) {
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = onSignIn) { Text("Sign in") }
                }
            }
        } else LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(bottom = 24.dp + com.sautilink.nativeapp.ui.components.LocalFloatingNavigationPadding.current)) {
            if (selectedFilter in setOf("all", "system")) item(key = "sautilink-announcements") {
                TextButton(onClick = onOpenAnnouncements, modifier = Modifier.fillMaxWidth()) { Text("SautiLink announcements") }
            }
            if (loading && items.isEmpty()) {
                items(6) { SautiNotificationSkeleton(); HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant) }
            }
            if (!loading && error == null && shown.isEmpty()) {
                item {
                    Text(if (selectedFilter == "unread") "You’re all caught up." else "No notifications here yet.",
                        Modifier.padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            items(shown, key = { it.groupKey }) { item ->
                val actor = notificationActorCopy(item)
                val allowedHandle = Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(item.actorHandle)
                val initials = item.actorName.split(" ").filter { it.isNotBlank() }
                    .take(2).map { it.first().uppercaseChar() }.joinToString("").ifBlank { "SL" }
                val highlight = if (!item.isRead) MaterialTheme.colorScheme.primary.copy(alpha = .055f)
                    else MaterialTheme.colorScheme.surface
                Row(
                    Modifier.fillMaxWidth().background(highlight)
                        .clickable(enabled = !busy) {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    if (!item.isRead) client.markRead(item.id)
                                    items = items.map { if (it.groupKey == item.groupKey) it.copy(isRead = true, unreadCount = 0) else it }
                                    if (!item.isRead) unread = (unread - 1).coerceAtLeast(0)
                                    onUnreadChanged(unread)
                                    when {
                                        item.storyId.isNotBlank() -> onOpenStory(item.storyId)
                                        item.circleSlug.isNotBlank() -> onOpenRoom(item.circleSlug)
                                        item.postId.isNotBlank() -> onOpenPost(item.postId)
                                        item.type == "message" -> onOpenInbox()
                                        allowedHandle -> onOpenProfile(item.actorHandle)
                                    }
                                } catch (cancelled: CancellationException) { throw cancelled }
                                catch (e: Exception) {
                                    error = e.message ?: "Could not open notification."
                                } finally { busy = false }
                            }
                        }.padding(horizontal = 18.dp, vertical = 13.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(13.dp)
                ) {
                    Box(Modifier.size(50.dp)) {
                    if (item.actorHasAvatar && allowedHandle) {
                        AuthorizedImage(auth,
                            route = "/api/profile-media/${item.actorHandle}/avatar",
                            description = "${item.actorName} profile picture",
                            modifier = Modifier.size(46.dp).clip(CircleShape),
                            fallback = { SautiAvatar(initials, Modifier.size(46.dp), SautiColors.Blue) })
                    } else SautiAvatar(initials, Modifier.size(46.dp), SautiColors.Blue)
                    Surface(modifier = Modifier.align(Alignment.BottomEnd).size(23.dp),
                        shape = CircleShape, color = MaterialTheme.colorScheme.surface) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(when (item.type) {
                                "trending" -> Icons.Rounded.EmojiEvents
                                "follow" -> Icons.Rounded.PersonAdd
                                "following_post" -> Icons.Rounded.DynamicFeed
                                "like" -> Icons.Rounded.FavoriteBorder
                                "story_like" -> Icons.Rounded.FavoriteBorder
                                "story_dislike" -> Icons.Rounded.ThumbDownOffAlt
                                "reply" -> Icons.Rounded.ChatBubbleOutline
                                "mention" -> Icons.Rounded.AlternateEmail
                                "reshare" -> Icons.Rounded.Repeat
                                "circle" -> Icons.Rounded.Groups
                                "message" -> Icons.Rounded.MailOutline
                                "safety" -> Icons.Rounded.Shield
                                else -> Icons.Rounded.NotificationsNone
                            }, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text(actor, style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f, fill = false),
                                color = bodyTextColor, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            SautiVerificationBadge(item.actorVerified, item.actorBadgeType,
                                item.actorName)
                        }
                            Text(notificationActionCopy(item),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (!item.isRead) {
                                Box(Modifier.size(9.dp).clip(CircleShape)
                                    .background(SautiColors.Red))
                            }
                            Text(relativePostTime(item.createdAt),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .65f))
            }
            if (loadingMore) item { Box(Modifier.fillMaxWidth().padding(18.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp) } }
            if (paginationError != null) item { TextButton(onClick = { loadMore() }, modifier = Modifier.fillMaxWidth()) { Text("Couldn't load older notifications. Retry") } }
        }
    }
}

internal fun notificationActionCopy(item: NativeNotification): String {
    val room = item.circleName.ifBlank { "your Room" }
    return when (item.type) {
        "collaboration" -> when(item.notificationEvent){
            "collaboration_invited" -> "invited you to collaborate on a post. Review invitation."
            "collaboration_accepted" -> "accepted your collaboration invitation."
            "collaboration_declined" -> "declined your collaboration invitation."
            "collaboration_left" -> "left your collaboration."
            "collaboration_removed" -> "ended the collaboration on this post."
            else -> "updated a collaboration."
        }
        "trending" -> trendingAchievementCopy(item.achievementCount, item.bestRank)
        "follow" -> "followed you."
        "following_post" -> "shared a new post. Take a look!"
        "like" -> if ((item.postDepth ?: 0) > 0) "liked your comment." else "liked your post."
        "story_like" -> "liked your story."
        "story_dislike" -> "disliked your story."
        "reply" -> when (item.postDepth) {
            null, 0 -> "replied in a conversation."
            1 -> "commented on your post."
            else -> "replied to your comment."
        }
        "mention" -> if ((item.postDepth ?: 0) > 0) "mentioned you in a comment." else "mentioned you."
        "reshare" -> "reposted your post."
        "save" -> "saved your post."
        "share" -> "shared your post."
        "circle" -> when (item.circleEvent) {
            "join_request" -> "requested to join $room."
            "request_approved" -> "approved your request to join $room."
            "request_declined" -> "declined your request to join $room."
            "member_removed" -> "removed you from $room."
            "post_approval_requested" -> "submitted a post for review in $room."
            "post_approved" -> "approved your post in $room."
            "post_rejected" -> "declined your post in $room."
            else -> "sent you a Room update."
        }
        "message" -> "sent you a message."
        "safety" -> "updated a moderation decision."
        else -> "sent you an update."
    }
}

internal fun notificationActorCopy(item: NativeNotification): String {
    val lead = if (item.type in setOf("story_like", "story_dislike")) item.actorName
        else item.actorHandle.takeIf { it.isNotBlank() }?.let { "@$it" } ?: item.actorName
    return when {
        item.actorCount <= 1 -> lead
        item.actorCount == 2 -> "$lead and ${item.secondaryActorHandle.takeIf { it.isNotBlank() }?.let { "@$it" } ?: item.secondaryActorName.ifBlank { "1 other" }}"
        else -> "$lead and ${item.actorCount - 1} others"
    }
}

@Composable
internal fun NativeNotificationFilters(selectedFilter: String, onSelect: (String) -> Unit,
    onRefresh: () -> Unit, refreshEnabled: Boolean) {
    var filtersOpen by remember { mutableStateOf(false) }
    Column {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            NativeNotificationFilter.entries.take(4).forEach { filter ->
                val active = selectedFilter == filter.key
                val weight = when (filter) { NativeNotificationFilter.ALL -> .8f; NativeNotificationFilter.COMMENTS -> 1.3f; else -> 1f }
                Box(Modifier.weight(weight).height(44.dp).semantics { selected = active }
                    .clickable(role = Role.Tab) { onSelect(filter.key) }
                    .testTag("notification-filter:${filter.key}"), contentAlignment = Alignment.Center) {
                    Surface(shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth().height(29.dp),
                        color = if (active) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else MaterialTheme.colorScheme.onSurface.copy(alpha = .05f)) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(filter.title, fontSize = 12.sp, lineHeight = 15.sp, maxLines = 1,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
                        }
                    }
                }
            }
            Box {
                IconButton(onClick = { filtersOpen = true }, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.KeyboardArrowDown, "More notification filters", Modifier.size(20.dp),
                        tint = if (NativeNotificationFilter.entries.drop(4).any { it.key == selectedFilter })
                            MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
                }
                DropdownMenu(expanded = filtersOpen, onDismissRequest = { filtersOpen = false }) {
                    NativeNotificationFilter.entries.drop(4).forEach { filter ->
                        DropdownMenuItem(text = { Text(filter.title) }, onClick = {
                            filtersOpen = false; onSelect(filter.key)
                        }, trailingIcon = { if (selectedFilter == filter.key) Icon(Icons.Rounded.Check, null, Modifier.size(18.dp)) })
                    }
                    HorizontalDivider()
                    DropdownMenuItem(text = { Text("Refresh notifications") }, onClick = { filtersOpen = false; onRefresh() },
                        leadingIcon = { Icon(Icons.Rounded.Refresh, null, Modifier.size(18.dp)) }, enabled = refreshEnabled)
                }
            }
        }
        if (NativeNotificationFilter.entries.drop(4).any { it.key == selectedFilter }) {
            Text(NativeNotificationFilter.entries.first { it.key == selectedFilter }.title,
                Modifier.padding(start = 18.dp, bottom = 5.dp), style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary)
        }
    }
}
