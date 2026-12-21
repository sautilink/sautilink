package com.sautilink.nativeapp.feature.profile

import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu as DropdownMenu
import com.sautilink.nativeapp.feature.home.nativePostView

import androidx.lifecycle.compose.currentStateAsState
import com.sautilink.nativeapp.ui.theme.sautiChromeInk
import com.sautilink.nativeapp.ui.components.SautiEntityText
import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import com.sautilink.nativeapp.ui.components.SautiPostHeart
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.home.PostInteractionsClient
import com.sautilink.nativeapp.feature.music.postAudioVisibility
import com.sautilink.nativeapp.feature.home.PostMediaGallery
import com.sautilink.nativeapp.feature.home.relativePostTime
import com.sautilink.nativeapp.ui.components.SautiPostSkeleton
import com.sautilink.nativeapp.ui.components.SautiPostActionRow
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.delay
import com.sautilink.nativeapp.ui.state.rememberSessionScreenPresentationAccess

private val activityTabs = listOf(
    "posts" to "Posts", "reposts" to "Reposts", "replies" to "Replies",
    "likes" to "Likes", "saves" to "Saves", "hashtags" to "Hashtags"
)

/** Web-parity profile categories from the same authorization-aware server RPCs. */
@Composable
internal fun rememberProfileActivityItems(
    auth: StagingAuthClient,
    profile: NativeProfile,
    owner: Boolean,
    refreshKey: Int,
    onOpenPost: (String) -> Unit,
    onManagePosts: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onContentReady: () -> Unit = {},
    relationshipRevision: Int = 0,
    following: Boolean? = null,
    scrollState: androidx.compose.foundation.lazy.LazyListState? = null,
): LazyListScope.() -> Unit {
    val client = remember(auth) { NativeProfileActivityClient(auth) }
    val presentations = rememberSessionScreenPresentationAccess()
    val returnKey = "profile-activity-navigation:${profile.id}"
    val returnInitial = remember(presentations, profile.id) { readProfileActivityReturnPresentation(presentations.store, returnKey) }
    val latestContentReady by rememberUpdatedState(onContentReady)
    var state by remember(profile.id) { mutableStateOf<ProfileActivityState?>(null) }
    var selected by remember(profile.id) { mutableStateOf(returnInitial.snapshot.tab) }
    var entries by remember(profile.id) { mutableStateOf<List<ProfileActivityEntry>>(emptyList()) }
    var pinned by remember(profile.id) { mutableStateOf<List<ProfileActivityEntry>>(emptyList()) }
    var hashtags by remember(profile.id) { mutableStateOf<List<ProfileHashtag>>(emptyList()) }
    var busy by remember(profile.id) { mutableStateOf(true) }
    var error by remember(profile.id) { mutableStateOf<String?>(null) }
    var revision by remember(profile.id) { mutableIntStateOf(0) }
    var pageIndex by remember(profile.id) { mutableIntStateOf(0) }
    var hasMore by remember(profile.id) { mutableStateOf(false) }
    var permissionReadKey by remember(profile.id) { mutableStateOf<Pair<Int, Int>?>(null) }
    var privacyDialog by remember { mutableStateOf(false) }
    val collaborationRevisions by com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.revisions.collectAsState()
    LaunchedEffect(profile.id,collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]) {
        if((collaborationRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]?:0L)==0L)return@LaunchedEffect
        try {
            // Preserve the mounted grid and media; reload the same number of visible metadata rows.
            if(selected=="posts") {
                val count=maxOf(entries.size+1,12)
                val fresh=mutableListOf<ProfileActivityEntry>()
                for(start in 0 until count step 50)fresh+=client.entries(profile.username,"posts",limit=minOf(50,count-start),offset=start).entries
                entries=fresh.distinctBy{it.id}
            }
        }catch(e:CancellationException){throw e}catch(_:Exception){}
    }
    val scope = rememberCoroutineScope()
    val reactionActions = com.sautilink.nativeapp.feature.home.rememberNativePostActions(auth)
    DisposableEffect(presentations, profile.id) {
        onDispose { presentations.save(returnKey, returnInitial.revision, ProfileActivityReturnPresentation(selected)) }
    }

    LaunchedEffect(client, profile.id, refreshKey, revision) {
        permissionReadKey = null
        pageIndex = 0
        try {
            val next = client.state(profile.username)
            state = next
            if (next.allowed[selected] != true) {
                selected = "posts"; entries = emptyList(); pinned = emptyList(); hashtags = emptyList(); pageIndex = 0
            }
            permissionReadKey = refreshKey to revision
            if (next.allowed[selected] != true) { busy = false; latestContentReady() }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            state = null; entries = emptyList(); pinned = emptyList(); hashtags = emptyList()
            error = e.message ?: "Could not load profile categories."; busy = false; latestContentReady()
        }
    }
    // Recheck follower-only permissions quietly; an unchanged public tab keeps its
    // loaded content and media alive. An unfollow immediately drops restricted tabs.
    LaunchedEffect(client, profile.id, relationshipRevision) {
        if (relationshipRevision == 0) return@LaunchedEffect
        if (following == false) {
            val current = state
            val restricted = mapOf("likes" to current?.likesPrivacy, "saves" to current?.savesPrivacy,
                "hashtags" to current?.hashtagsPrivacy).filterValues { it == "followers" }.keys
            state = current?.copy(allowed = current.allowed.mapValues { (tab, allowed) -> allowed && tab !in restricted })
            if (selected in restricted) {
                entries = emptyList(); pinned = emptyList(); hashtags = emptyList(); pageIndex = 0; selected = "posts"
            }
        }
        try {
            val next = client.state(profile.username)
            state = next
            if (next.allowed[selected] != true) {
                entries = emptyList(); pinned = emptyList(); hashtags = emptyList(); pageIndex = 0; selected = "posts"
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* Keep public content and conservatively revoked private permissions. */ }
    }
    LaunchedEffect(client, profile.id, selected, revision, refreshKey, state?.allowed?.get(selected), pageIndex, permissionReadKey) {
        if (permissionReadKey != (refreshKey to revision)) return@LaunchedEffect
        val permissions = state ?: return@LaunchedEffect
        if (permissions.allowed[selected] != true) return@LaunchedEffect
        busy = true
        error = null
        try {
            val actionRevisions = reactionActions.revisions()
            // Fetch pins separately, just as the web does, without duplicating posts in the feed.
            val (feed, pins) = coroutineScope {
                val feedRead = async { client.entries(profile.username, selected, limit = 12, offset = pageIndex * 12) }
                val pinsRead = async { if (selected == "posts" && pageIndex == 0)
                    client.entries(profile.username, "pins").entries else pinned }
                feedRead.await() to pinsRead.await()
            }
            (feed.entries + pins).filter { !it.isComment }.forEach { entry ->
                reactionActions.acceptRead(entry.id, "like", entry.liked, entry.likes, actionRevisions["like:${entry.id}"])
                reactionActions.acceptRead(entry.id, "save", entry.saved, 0, actionRevisions["save:${entry.id}"])
                reactionActions.acceptRead(entry.id, "repost", entry.reposted, entry.reposts, actionRevisions["repost:${entry.id}"])
                reactionActions.reconcileCount(entry.id, "like", entry.likes, actionRevisions["like:${entry.id}"])
                reactionActions.reconcileCount(entry.id, "repost", entry.reposts, actionRevisions["repost:${entry.id}"])
            }
            pinned = pins
            val excluded = pins.map { it.id }.toSet()
            val newEntries = feed.entries.filter { it.id !in excluded }
            val advanced = pageIndex == 0 || newEntries.any { next -> entries.none { it.id == next.id } }
            entries = if (pageIndex == 0) newEntries else (entries + newEntries).distinctBy { it.id }
            hashtags = feed.hashtags
            hasMore = selected != "hashtags" && feed.entries.size == 12 && pageIndex * 12 < 500 && advanced
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) {
            if ((e as? AuthRequestException)?.httpStatus in listOf(401, 403, 404)) {
                entries = emptyList(); pinned = emptyList(); hashtags = emptyList()
                state = state?.let { it.copy(allowed = it.allowed + (selected to false)) }
            }
            error = e.message ?: "Could not load profile activity."
        }
        finally { busy = false; latestContentReady(); ProfileContentReadProbe.read("activity-ready") }
    }

    val permissions = state
    val header: @Composable () -> Unit = {
      Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.BarChart, null, Modifier.size(21.dp),
                tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.width(8.dp))
            Text("Profile activity", style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
            if (owner && permissions?.owner == true) {
                IconButton(onClick = { privacyDialog = true }) {
                    Icon(Icons.Rounded.AdminPanelSettings, "Activity privacy",
                        modifier = Modifier.size(22.dp))
                }
            }
        }
        if (permissions != null) {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                activityTabs.filter { permissions.allowed[it.first] == true }.forEach { (tab, title) ->
                    val icon = when (tab) {
                        "posts" -> Icons.Rounded.Article
                        "reposts" -> Icons.Rounded.Repeat
                        "replies" -> Icons.Rounded.ChatBubbleOutline
                        "likes" -> Icons.Rounded.FavoriteBorder
                        "saves" -> Icons.Rounded.BookmarkBorder
                        else -> Icons.Rounded.Tag
                    }
                    val active = selected == tab
                    TextButton(
                        onClick = { if (selected != tab) { selected = tab; pageIndex = 0; pinned = emptyList(); entries = emptyList() } },
                        modifier = Modifier.heightIn(min = 48.dp).animateContentSize()
                            .semantics {
                                contentDescription = title
                                this.selected = active
                                role = Role.Tab
                            },
                        shape = RoundedCornerShape(16.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                        colors = ButtonDefaults.textButtonColors(
                            contentColor = sautiChromeInk(),
                            containerColor = if (active) MaterialTheme.colorScheme.primaryContainer
                                else Color.Transparent
                        )
                    ) {
                        Icon(icon, contentDescription = null, modifier = Modifier.size(22.dp),
                            selected = active)
                        AnimatedVisibility(visible = active,
                            enter = expandHorizontally() + fadeIn(),
                            exit = shrinkHorizontally() + fadeOut()) {
                            Row {
                                Spacer(Modifier.width(7.dp))
                                Text(title, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
      }
    }
    if (privacyDialog && permissions?.owner == true) {
        var likes by remember(privacyDialog) { mutableStateOf(permissions.likesPrivacy) }
        var saves by remember(privacyDialog) { mutableStateOf(permissions.savesPrivacy) }
        var tags by remember(privacyDialog) { mutableStateOf(permissions.hashtagsPrivacy) }
        var saving by remember { mutableStateOf(false) }
        var saveError by remember { mutableStateOf<String?>(null) }
        AlertDialog(
            onDismissRequest = { if (!saving) privacyDialog = false },
            title = { Text("Activity privacy") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Choose who can see your Likes, Saves and Hashtags. Posts and comments follow their own audience settings.",
                        style = MaterialTheme.typography.bodySmall)
                    ActivityVisibilityPicker("Likes", likes) { likes = it }
                    ActivityVisibilityPicker("Saves", saves) { saves = it }
                    ActivityVisibilityPicker("Hashtags", tags) { tags = it }
                    if (saveError != null) Text(saveError.orEmpty(),
                        color = MaterialTheme.colorScheme.error)
                }
            },
            confirmButton = {
                TextButton(enabled = !saving, onClick = {
                    saving = true
                    scope.launch {
                        try {
                            client.savePrivacy(likes, saves, tags)
                            privacyDialog = false
                            revision++
                        } catch (e: Exception) {
                            saveError = e.message ?: "Could not update activity privacy."
                        } finally { saving = false }
                    }
                }) { Text(if (saving) "Saving…" else "Save") }
            },
            dismissButton = {
                TextButton(enabled = !saving, onClick = { privacyDialog = false }) { Text("Cancel") }
            }
        )
    }
    val postEntries = (pinned + entries).filterNot { it.isComment }.distinctBy { it.id }
    val feedContext = com.sautilink.nativeapp.feature.videos.ShortsFeedContext(
        postEntries.map(::profileActivityFeedPost), postEntries.associate { it.id to it.liked },
        postEntries.associate { it.id to it.saved }, postEntries.associate { it.id to it.reposted },
        if (following == null) emptyMap() else mapOf(profile.id to following))
    val mediaOnline = com.sautilink.nativeapp.feature.home.rememberNetworkAvailable()
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    val foreground by lifecycle.currentStateAsState()
    val mediaLookahead = if (scrollState != null) com.sautilink.nativeapp.feature.home.rememberFeedVideoLookahead(
        auth, feedContext.posts, scrollState, scopeKey = Triple(profile.id, selected, refreshKey),
        enabled = postEntries.isNotEmpty() && permissions?.allowed?.get(selected) == true && foreground.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED),
        online = mediaOnline) else null
    val postOrdinals = remember(entries) { entries.mapIndexed { i, item -> item.id to i }.toMap() }
    LaunchedEffect(scrollState, profile.id, selected, postOrdinals, refreshKey, permissions?.allowed?.get(selected)) {
        val list = scrollState ?: return@LaunchedEffect
        snapshotFlow {
            val last = list.layoutInfo.visibleItemsInfo.mapNotNull { row ->
                (row.key as? String)?.substringAfterLast(':')?.let(postOrdinals::get)
            }.maxOrNull() ?: -1
            permissions?.allowed?.get(selected) == true && foreground.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED) &&
                com.sautilink.nativeapp.feature.home.homeShouldPrefetch(entries.size,last,busy,false,hasMore,mediaOnline,error != null)
        }.collectLatest { ready ->
            if (ready) { delay(750L); if (!busy && error == null) pageIndex++ }
        }
    }
    fun togglePin(itemId: String, next: Boolean) {
        scope.launch {
            try { client.setPinned(itemId, next); revision++ }
            catch (e: Exception) { error = e.message ?: "Could not update pinned post." }
        }
    }
    return {
        item("profile-activity-header") { header() }
        if (busy && entries.isEmpty() && pinned.isEmpty()) items(2, key = { "profile-skeleton:$it" }) { SautiPostSkeleton() }
        if (error != null) item("profile-activity-error") {
            Column(Modifier.padding(horizontal = 14.dp)) {
                Text(error.orEmpty(), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { revision++ }) { Text("Try again") }
            }
        }
        if (permissions?.allowed?.get(selected) == true) {
            if (selected == "posts" && pinned.isNotEmpty()) {
                item("profile-pinned-label") { Text("Pinned", Modifier.padding(horizontal = 14.dp),
                    fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge) }
                items(pinned, key = { "profile-pin:${it.id}" }) { item ->
                    ProfileActivityCard(auth, item, owner, onOpenPost, onManagePosts, onOpenProfile, ::togglePin, feedContext, mediaLookahead)
                }
            }
            if (selected == "hashtags") items(hashtags, key = { "profile-tag:${it.label}" }) { tag ->
                Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    SautiEntityText("#${tag.label}", style = MaterialTheme.typography.titleMedium)
                    Text("${tag.count} uses", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else items(entries, key = { "profile-activity:$selected:${it.id}" }) { item ->
                ProfileActivityCard(auth, item, owner, onOpenPost, onManagePosts, onOpenProfile, ::togglePin, feedContext, mediaLookahead)
            }
            if (hasMore) item("profile-activity-more") {
                Box(Modifier.fillMaxWidth().padding(14.dp), contentAlignment = Alignment.Center) {
                    if (busy) CircularProgressIndicator(Modifier.size(24.dp))
                    else OutlinedButton(onClick = { pageIndex++ }, shape = RoundedCornerShape(16.dp)) { Text("Load more") }
                }
            }
            if (!busy && error == null && entries.isEmpty() && pinned.isEmpty() && hashtags.isEmpty()) item("profile-activity-empty") {
                Text("Nothing to show here yet.", Modifier.fillMaxWidth().padding(24.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }

}

@Composable
private fun ActivityVisibilityPicker(label: String, value: String, onSelect: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Column {
        Text(label, fontWeight = FontWeight.SemiBold)
        Box {
            OutlinedButton(onClick = { open = true }, shape = RoundedCornerShape(12.dp)) {
                Text(when (value) { "public" -> "Public"; "followers" -> "Followers"; else -> "Only you" })
                Spacer(Modifier.width(7.dp))
                Icon(Icons.Rounded.ArrowDropDown, null)
            }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                listOf("public" to "Public", "followers" to "Followers", "private" to "Only you")
                    .forEach { (key, title) ->
                        DropdownMenuItem(text = { Text(title) }, onClick = {
                            onSelect(key)
                            open = false
                        })
                    }
            }
        }
    }
}

@Composable
internal fun ProfileActivityCard(
    auth: StagingAuthClient,
    item: ProfileActivityEntry,
    owner: Boolean,
    onOpenPost: (String) -> Unit,
    onManagePosts: () -> Unit,
    onOpenProfile: (String) -> Unit,
    onTogglePin: (String, Boolean) -> Unit,
    feedContext: com.sautilink.nativeapp.feature.videos.ShortsFeedContext,
    mediaLookahead: com.sautilink.nativeapp.feature.home.FeedVideoLookaheadState? = null
) {
    val actions = remember(auth) { PostInteractionsClient(auth) }
    val context = LocalContext.current
    val reactions = com.sautilink.nativeapp.feature.home.rememberNativePostActions(auth)
    SideEffect {
        reactions.seed(item.id, "like", item.liked, item.likes)
        reactions.seed(item.id, "save", item.saved, 0)
        reactions.seed(item.id, "repost", item.reposted, item.reposts)
    }
    val liked = reactions.state(item.id, "like")?.desired ?: item.liked
    val saved = reactions.state(item.id, "save")?.desired ?: item.saved
    val reposted = reactions.state(item.id, "repost")?.desired ?: item.reposted
    var failure by remember(item.id) { mutableStateOf<String?>(null) }
    val actionFailed = listOf("like", "save", "repost").any {
        reactions.state(item.id, it)?.let { state -> state.uncertain && !state.pending } == true
    }
    fun changeLike(likeOnly: Boolean = false) {
        if (auth.account == null || item.isComment) return
        if (likeOnly) reactions.like(item.id, item.likes, item.liked)
        else reactions.toggle(item.id, "like", item.likes, item.liked)
    }
    val likeTotal = reactions.state(item.id, "like")?.visibleCount ?: item.likes
    val repostTotal = reactions.state(item.id, "repost")?.visibleCount ?: item.reposts
    val initials = item.authorName.split(" ").filter { it.isNotBlank() }.take(2)
        .map { it.first().uppercaseChar() }.joinToString("").ifBlank { "SL" }

    Surface(
        color = MaterialTheme.colorScheme.surface,
        modifier = Modifier.fillMaxWidth().postAudioVisibility(item.id, item.audio)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                if(item.creators.size==2)com.sautilink.nativeapp.feature.collaboration.CollaborationIdentity(
                    auth,item.creators,onOpenProfile,Modifier.weight(1f),subtitle={
                        Text(relativePostTime(item.postedAt),style=MaterialTheme.typography.bodySmall)
                    }) else {
                val goodHandle = Regex("^[a-z0-9][a-z0-9._]{2,29}$").matches(item.authorHandle)
                if (item.hasAvatar && goodHandle) {
                    AuthorizedImage(auth,
                        route = "/api/profile-media/${item.authorHandle}/avatar",
                        description = "Avatar",
                        modifier = Modifier.size(42.dp).clip(CircleShape),
                        fallback = { SautiAvatar(initials, Modifier.size(42.dp), SautiColors.Blue) })
                } else SautiAvatar(initials, Modifier.size(42.dp), SautiColors.Blue)
                Column(Modifier.weight(1f).clickable(enabled = goodHandle) {
                    onOpenProfile(item.authorHandle)
                }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(item.authorName, style = MaterialTheme.typography.titleSmall.copy(
                            fontSize = 15.sp, lineHeight = 21.sp),
                            fontWeight = FontWeight.SemiBold, maxLines = 1,
                            overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.width(4.dp))
                        SautiVerificationBadge(item.verified, item.badgeType,
                            item.authorName)
                    }
                    com.sautilink.nativeapp.feature.music.NativeMusicIdentity(item.authorHandle,
                        relativePostTime(item.postedAt), item.audio, item.id, showSoundControl = false)
                }
                }
                if(item.hasCollaboration&&!item.isComment) com.sautilink.nativeapp.feature.home.FeedPostOptions(
                    profileActivityFeedPost(item),auth,true,{if(item.authorHandle.isNotBlank())onOpenProfile(item.authorHandle)},
                    {onOpenPost(item.id)},{
                        val send=Intent(Intent.ACTION_SEND).apply{type="text/plain";putExtra(Intent.EXTRA_TEXT,actions.postShareUrl(item.id))}
                        runCatching{context.startActivity(Intent.createChooser(send,"Share post"))}
                    })
                if (!item.isComment && owner && item.authorId == auth.account?.id) {
                    if (item.body.isNotBlank()) TextButton(onClick = onManagePosts) {
                        Text("Edit", style = MaterialTheme.typography.labelSmall)
                    }
                    IconButton(onClick = { onTogglePin(item.id, !item.pinned) },
                        modifier = Modifier.size(48.dp)) {
                        Icon(if (item.pinned) Icons.Rounded.PushPin else Icons.Rounded.PushPin,
                            contentDescription = if (item.pinned) "Unpin post" else "Pin post",
                            tint = if (item.pinned) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (item.pinned) Text("Pinned", style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 14.dp))
            if (item.body.isNotBlank() || item.audio != null && item.media.isEmpty()) com.sautilink.nativeapp.feature.music.NativeTextPostSoundSurface(item.id, item.audio != null && item.media.isEmpty()) {
            com.sautilink.nativeapp.ui.components.SautiPostGestureSurface(
                Modifier.fillMaxWidth().then(if (!item.isComment && item.media.isEmpty()) Modifier.nativePostView(item.id, item.authorId, false) else Modifier), onTap = { onOpenPost(item.id) }, tapLabel = "Open post",
                onLike = if (!item.isComment && auth.account != null) ({ changeLike(likeOnly = true) }) else null) {
                com.sautilink.nativeapp.ui.components.SautiPostCaption(item.body, maxLines = if (item.isComment) Int.MAX_VALUE else 3, style = MaterialTheme.typography.bodyLarge.copy(
                        fontSize = 15.sp, lineHeight = 21.sp),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp))
            }
            }
            if (item.media.isNotEmpty()) {
                com.sautilink.nativeapp.feature.home.PublishedPostMedia(auth, profileActivityFeedPost(item),
                    feedContext = feedContext, liked = liked, saved = saved, reposted = reposted,
                    canOpenVideo = !item.isComment, lookahead = mediaLookahead,
                    onDoubleTapLike = if (!item.isComment && auth.account != null) ({ changeLike(likeOnly = true) }) else null)
            }
            if (actionFailed || failure != null) Text(failure ?: "Could not confirm this action. Tap again to check its status.", color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(horizontal = 14.dp), style = MaterialTheme.typography.bodySmall)
            if (!item.isComment) SautiPostActionRow(modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp), actions = {
                ProfileAction(
                    Icons.Rounded.FavoriteBorder,
                    com.sautilink.nativeapp.feature.home.feedCount(likeTotal), "Like", Modifier, selected = liked
                ) {
                    changeLike()
                }
                ProfileAction(Icons.Rounded.ChatBubbleOutline, com.sautilink.nativeapp.feature.home.feedCount(item.comments), "Comments",
                    Modifier) { onOpenPost(item.id) }
                ProfileAction(Icons.Rounded.Repeat, com.sautilink.nativeapp.feature.home.feedCount(repostTotal), "Repost",
                    Modifier, selected = reposted) {
                    reactions.toggle(item.id, "repost", item.reposts, item.reposted)
                }
                com.sautilink.nativeapp.feature.home.CompactPostAction(com.sautilink.nativeapp.ui.components.SautiPostIcons.Share, "Share post", null, Modifier, onClick = {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"; putExtra(Intent.EXTRA_TEXT, actions.postShareUrl(item.id))
                    }
                    runCatching { context.startActivity(Intent.createChooser(send, "Share post")) }
                        .onFailure { failure = "Could not open sharing." }
                })
            }, trailing = {
                com.sautilink.nativeapp.feature.home.CompactPostAction(Icons.Rounded.BookmarkBorder,
                    if (saved) "Remove from saved" else "Save post", null, Modifier, onClick = {
                        reactions.toggle(item.id, "save", 0, item.saved)
                    }, enabled = auth.account != null, activeIcon = if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                    selected = saved)
            })
        }
    }
}

@Composable
private fun ProfileAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector, count: String?, description: String,
    modifier: Modifier = Modifier, selected: Boolean = false, onClick: () -> Unit
) {
    com.sautilink.nativeapp.feature.home.CompactPostAction(icon, description, count, modifier,
        onClick = onClick, selected = selected)
}

internal fun profileActivityFeedPost(item: ProfileActivityEntry) = com.sautilink.nativeapp.feature.home.StagingFeedPost(
    item.id, item.authorId, item.authorName, item.authorHandle, item.verified, item.badgeType,
    item.body, item.postedAt, item.likes, item.comments, item.reposts, item.media.size, item.media, item.hasAvatar, item.audio, item.creators, item.hasCollaboration)
