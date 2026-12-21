package com.sautilink.nativeapp.feature.home

import com.sautilink.nativeapp.feature.music.postAudioVisibility

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont as SautiHeaderFont
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.safety.NativeReportDialog
import com.sautilink.nativeapp.feature.safety.NativeSafetyClient
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiPostActionRow
import com.sautilink.nativeapp.ui.components.SautiPostIcons
import com.sautilink.nativeapp.ui.components.SautiPostSkeleton
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/** Canonical Post Detail: same media, reactions and nested comments as the Home feed.
 * Avoid the historical bare media preview when opening a post via profile/notification.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativePostDetailScreen(
    auth: StagingAuthClient, requestedPostId: String, onBack: () -> Unit,
    onSignIn: () -> Unit, onOpenProfile: (String) -> Unit,
    initialComments: Boolean = false
) {
    val session = com.sautilink.nativeapp.feature.videos.LocalNativeShortsSession.current
        ?.takeIf { it.owner == auth.account?.id }
    val cachedPost = remember(auth, auth.account?.id, requestedPostId) { session?.recentPost(requestedPostId) }
    val client = remember(auth) { StagingFeedClient(auth) }
    val actions = remember(auth) { PostInteractionsClient(auth) }
    val safety = remember(auth) { NativeSafetyClient(auth) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var postId by remember(requestedPostId) { mutableStateOf(requestedPostId) }
    var highlightedComment by remember(requestedPostId) { mutableStateOf<String?>(null) }
    var post by remember(requestedPostId) { mutableStateOf<StagingFeedPost?>(cachedPost) }
    var commentsMode by remember(requestedPostId, initialComments) { mutableStateOf(initialComments) }
    var loading by remember(requestedPostId) { mutableStateOf(cachedPost == null) }
    var busy by remember(requestedPostId) { mutableStateOf(false) }
    var error by remember(requestedPostId) { mutableStateOf<String?>(null) }
    var refresh by remember(requestedPostId) { mutableIntStateOf(0) }
    var collaborationOpen by remember(requestedPostId){mutableStateOf(false)}
    var reviewedInvite by remember(requestedPostId){mutableStateOf<String?>(null)}
    val collaborations=remember(auth){com.sautilink.nativeapp.feature.collaboration.NativeCollaborationsClient(auth)}
    LaunchedEffect(post?.id,post?.hasCollaboration,auth.account?.id){
        if(post?.hasCollaboration!=true)return@LaunchedEffect
        try {
            val status=collaborations.state(postId=postId)
            if(status.status=="pending"&&status.collaboratorId==auth.account?.id&&reviewedInvite!=status.id){
                reviewedInvite=status.id;collaborationOpen=true
            }
        }catch(e:CancellationException){throw e}catch(_:Exception){/* Other viewers cannot read private invitations. */}
    }
    if(collaborationOpen)com.sautilink.nativeapp.feature.collaboration.CollaborationDialog(auth,postId,
        {collaborationOpen=false})
    val collabRevisions by com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.revisions.collectAsState()
    LaunchedEffect(collabRevisions,postId){
        if((collabRevisions[com.sautilink.nativeapp.feature.collaboration.NativeCollaborationChanges.key(auth)]?:0L)>0L&&post?.hasCollaboration==true)
            try{post=client.loadOne(postId)}catch(e:CancellationException){throw e}catch(_:Exception){}
    }
    val reactions = rememberNativePostActions(auth)
    val liked = reactions.state(postId, "like")?.desired == true
    val saved = reactions.state(postId, "save")?.desired == true
    val reposted = reactions.state(postId, "repost")?.desired == true
    val reactionFailed = listOf("like", "save", "repost").any {
        reactions.state(postId, it)?.let { state -> state.uncertain && !state.pending } == true
    }
    var reportOpen by remember(requestedPostId) { mutableStateOf(false) }
    var reportNote by remember(requestedPostId) { mutableStateOf<String?>(null) }

    val musicSession = com.sautilink.nativeapp.feature.music.LocalNativeMusicComposer.current
    SideEffect { musicSession?.commentsOpen = commentsMode || reportOpen }
    DisposableEffect(musicSession) { onDispose { musicSession?.commentsOpen = false } }
    LaunchedEffect(requestedPostId, auth.account?.id, refresh) {
        if (auth.account == null) { loading = false; post = null; return@LaunchedEffect }
        loading = true
        error = null
        try {
            val readRevisions = reactions.revisions()
            val root = actions.resolvePostRoot(requestedPostId)
            if (root == null) { post = null; session?.forgetPost(requestedPostId); return@LaunchedEffect }
            postId = root
            if (root != requestedPostId && refresh == 0) {
                highlightedComment = requestedPostId
                commentsMode = true
            }
            post = client.loadOne(root)
            val loaded = post ?: run { session?.forgetPost(root); return@LaunchedEffect }
            coroutineScope {
                val likeRead = async { actions.getLikeStates(listOf(root))[root] == true }
                val saveRead = async { actions.getSavedStates(listOf(root))[root] == true }
                val repostRead = async { actions.getRepostStates(listOf(root))[root] == true }
                reactions.acceptRead(root, "like", likeRead.await(), loaded.likes, readRevisions["like:$root"])
                reactions.acceptRead(root, "save", saveRead.await(), 0, readRevisions["save:$root"])
                reactions.acceptRead(root, "repost", repostRead.await(), loaded.reposts, readRevisions["repost:$root"])
                reactions.reconcileCount(root, "like", loaded.likes, readRevisions["like:$root"])
                reactions.reconcileCount(root, "repost", loaded.reposts, readRevisions["repost:$root"])
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) {
            if ((failure as? com.sautilink.nativeapp.feature.auth.AuthRequestException)?.httpStatus in setOf(401,403,404,410)) {
                post = null; session?.forgetPost(postId)
            }
            if (post == null) error = failure.message ?: "Could not open post."
        } finally { loading = false }
    }

    fun changeLike(likeOnly: Boolean = false) {
        val item = post ?: return
        if (auth.account == null) return
        if (likeOnly) reactions.like(item.id, item.likes, reactions.state(item.id, "like")?.confirmed)
        else reactions.toggle(item.id, "like", item.likes, reactions.state(item.id, "like")?.confirmed)
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", {
                if (commentsMode) { commentsMode = false; highlightedComment = null } else onBack()
            })
            Spacer(Modifier.width(8.dp))
            Text("Post", fontFamily = SautiHeaderFont,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (commentsMode) {
                TextButton(onClick = { commentsMode = false; highlightedComment = null }) { Text("View post") }
            } else {
                com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.Rounded.Refresh, "Refresh post", { refresh++ }, enabled = !loading)
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .65f))
        when {
            auth.account == null -> {
                Column(Modifier.fillMaxWidth().padding(24.dp)) {
                    Text("Sign in to see this post.")
                    Button(onClick = onSignIn) { Text("Sign in") }
                }
            }
            error != null && post == null -> {
                Text(error.orEmpty(), Modifier.padding(20.dp), color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { refresh++ }) { Text("Try again") }
            }
            loading && post == null -> repeat(2) { SautiPostSkeleton() }
            post == null -> Text("This post is unavailable or you do not have access.",
                Modifier.padding(20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            else -> {
                val item = post!!
                val listState = androidx.compose.foundation.lazy.rememberLazyListState()
                val mediaReady = rememberFeedAutoplayReady(listState)
                CompositionLocalProvider(LocalFeedAutoplayReady provides mediaReady) {
                LazyColumn(
                    Modifier.fillMaxSize().postAudioVisibility(item.id, item.audio), state = listState,
                    contentPadding = PaddingValues(top = 8.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(0.dp)
                ) {
                    item {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            if(item.creators.size==2)com.sautilink.nativeapp.feature.collaboration.CollaborationIdentity(
                                auth,item.creators,onOpenProfile,Modifier.weight(1f),subtitle={
                                    Text(relativePostTime(item.createdAt),style=MaterialTheme.typography.bodySmall)
                                }) else {
                            val initials = item.authorName.split(" ").filter { it.isNotBlank() }
                                .take(2).joinToString("") { it.take(1).uppercase() }.ifBlank { "SL" }
                            Box(Modifier.clickable(enabled = item.authorHandle.isNotBlank(),
                                onClickLabel = "Open ${item.authorName}'s profile") { onOpenProfile(item.authorHandle) }) {
                            if (item.hasAvatar && item.authorHandle.isNotBlank()) {
                                AuthorizedImage(auth, "/api/profile-media/${item.authorHandle}/avatar",
                                    "Avatar", Modifier.size(46.dp).clip(CircleShape),
                                    fallback = { SautiAvatar(initials, Modifier.size(46.dp), SautiColors.Blue) })
                            } else SautiAvatar(initials, Modifier.size(46.dp), SautiColors.Blue)
                            }
                            Column(Modifier.weight(1f).clickable(enabled = item.authorHandle.isNotBlank()) {
                                onOpenProfile(item.authorHandle)
                            }) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(item.authorName, fontWeight = FontWeight.SemiBold,
                                        style = MaterialTheme.typography.titleMedium,
                                        modifier = Modifier.weight(1f, fill = false),
                                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Spacer(Modifier.width(5.dp))
                                    SautiVerificationBadge(item.verified, item.badgeType,
                                        item.authorName)
                                }
                                com.sautilink.nativeapp.feature.music.NativeMusicIdentity(
                                    item.authorHandle, relativePostTime(item.createdAt), item.audio, item.id, showSoundControl = false)
                            }
                            }
                            FeedPostOptions(item,auth,true,{if(item.authorHandle.isNotBlank())onOpenProfile(item.authorHandle)},
                                {},onShare={
                                    val send=Intent(Intent.ACTION_SEND).apply{type="text/plain";putExtra(Intent.EXTRA_TEXT,actions.postShareUrl(postId))}
                                    runCatching{context.startActivity(Intent.createChooser(send,"Share post"))}
                                },onUpdated={body->post=post?.copy(body=body)},onDeleted={post=null})
                        }
                    }
                    if (item.body.isNotBlank() || item.audio != null && item.media.isEmpty()) item {
                        com.sautilink.nativeapp.feature.music.NativeTextPostSoundSurface(item.id, item.audio != null && item.media.isEmpty()) {
                        com.sautilink.nativeapp.ui.components.SautiPostGestureSurface(Modifier.fillMaxWidth().then(if (item.media.isEmpty()) Modifier.nativePostView(item.id, item.authorId, false) else Modifier).padding(start = 14.dp, end = 14.dp,
                            bottom = if (item.media.isEmpty()) 4.dp else 10.dp),
                            onLike = if (auth.account != null) ({ changeLike(likeOnly = true) }) else null) {
                            com.sautilink.nativeapp.ui.components.SautiPostCaption(item.body,
                                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 15.sp, lineHeight = 21.sp))
                        }
                    }
                        }
                    if (item.media.isNotEmpty()) item {
                        val playbackBlocked = com.sautilink.nativeapp.ui.components.LocalNativePlaybackBlocked
                        CompositionLocalProvider(playbackBlocked provides (playbackBlocked.current || commentsMode)) {
                            PublishedPostMedia(auth, item,
                                liked = reactions.state(item.id, "like")?.desired,
                                saved = reactions.state(item.id, "save")?.desired,
                                reposted = reactions.state(item.id, "repost")?.desired,
                                onDoubleTapLike = if (auth.account != null) ({ changeLike(likeOnly = true) }) else null)
                        }
                    }
                    item {
                        SautiPostActionRow(modifier = Modifier.padding(horizontal = 10.dp), actions = {
                            CompactPostAction(icon = Icons.Rounded.FavoriteBorder,
                                label = if (liked) "Unlike post" else "Like post", count = feedCount(reactions.state(item.id, "like")?.visibleCount ?: item.likes), modifier = Modifier,
                                selected = liked,
                                enabled = !busy, onClick = { changeLike() })
                            CompactPostAction(Icons.Rounded.ChatBubbleOutline, "Comments", feedCount(item.comments), Modifier,
                                onClick = { commentsMode = true })
                            CompactPostAction(Icons.Rounded.Repeat, "Repost", feedCount(reactions.state(item.id, "repost")?.visibleCount ?: item.reposts), Modifier,
                                selected = reposted,
                                enabled = !busy, onClick = {
                                reactions.toggle(item.id, "repost", item.reposts, reactions.state(item.id, "repost")?.confirmed)
                            })
                            CompactPostAction(SautiPostIcons.Share, "Share post", null, Modifier,
                                onClick = {
                                val send = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, actions.postShareUrl(postId))
                                }
                                runCatching { context.startActivity(Intent.createChooser(send, "Share post")) }
                            })
                        }, trailing = {
                            CompactPostAction(Icons.Rounded.BookmarkBorder,
                                if (saved) "Remove from saved" else "Save post",
                                count = null, modifier = Modifier,
                                selected = saved,
                                activeIcon = if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                                enabled = !busy, onClick = {
                                reactions.toggle(item.id, "save", 0, reactions.state(item.id, "save")?.confirmed)
                            })
                        })
                        if (reactionFailed || error != null) Text(error ?: "Could not confirm this action. Tap again to check its status.",
                            color = MaterialTheme.colorScheme.error)
                    }
                }
                }
            }
        }
    }
    val currentPost = post
    if (commentsMode && currentPost != null && auth.account != null) {
        PostCommentsSheet(currentPost, actions, auth, allowWrite = true, signedInUserId = auth.account?.id,
            onDismiss = { commentsMode = false; highlightedComment = null },
            onRootPosted = { post = post?.let { it.copy(comments = it.comments + 1) } },
            onRootDeleted = { post = post?.let { it.copy(comments = (it.comments - 1).coerceAtLeast(0)) } },
            onCommentChanged = {}, focusedCommentId = highlightedComment, onOpenProfile = onOpenProfile)
    }
    if (reportOpen) NativeReportDialog("post", busy, error = reportNote,
        onDismiss = { reportOpen = false }) { reason, details ->
        busy = true; reportNote = null
        scope.launch {
            try {
                safety.report("post", postId, reason, details)
                reportOpen = false; reportNote = "Report submitted."
            } catch (e: Exception) { reportNote = e.message ?: "Could not report post." }
            finally { busy = false }
        }
    }
}
