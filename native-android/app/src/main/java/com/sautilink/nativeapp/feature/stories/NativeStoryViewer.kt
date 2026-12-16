package com.sautilink.nativeapp.feature.stories

import com.sautilink.nativeapp.ui.text.ContentLimits
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.components.SautiPostHeart
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.home.relativePostTime
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.components.NativeStoryVideo
import com.sautilink.nativeapp.ui.components.NativeStoryPlaybackWindow
import com.sautilink.nativeapp.ui.components.rememberNativePlaybackSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeStoryViewer(auth: StagingAuthClient, stories: List<Pair<NativeStoryAuthor, NativeStory>>,
    initialId: String, serverOffsetMs: Long, onClose: () -> Unit, onOpenProfile: (String) -> Unit,
    onChanged: () -> Unit, retainedPlaybackWindow: NativeStoryPlaybackWindow? = null) {
    val accountId = auth.account?.id
    val client = remember(auth) { NativeStoriesClient(auth) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val follows = com.sautilink.nativeapp.feature.explore.rememberExploreFollows(auth)
    var currentId by remember(accountId, initialId) { mutableStateOf(initialId) }
    val index = stories.indexOfFirst { it.second.id == currentId }
    val entry = stories.getOrNull(index)
    if (entry == null || accountId == null) { LaunchedEffect(Unit) { onClose() }; return }
    val (author, story) = entry
    val owner = story.ownerId == accountId
    var held by remember(currentId) { mutableStateOf(false) }
    var manuallyPaused by remember(currentId) { mutableStateOf(false) }
    var ready by remember(currentId) { mutableStateOf(false) }
    var mediaRetry by remember(currentId) { mutableIntStateOf(0) }
    var position by remember(currentId) { mutableLongStateOf(0L) }
    var duration by remember(currentId) { mutableLongStateOf(if (story.kind == "image") NativeStoryPolicy.PHOTO_DISPLAY_MS else story.durationMs) }
    var reaction by remember(currentId, story.reaction) { mutableStateOf(story.reaction) }
    var busy by remember(currentId) { mutableStateOf(false) }
    var error by remember(currentId) { mutableStateOf<String?>(null) }
    var actionError by remember(currentId) { mutableStateOf<String?>(null) }
    var options by remember(currentId) { mutableStateOf(false) }
    var delete by remember(currentId) { mutableStateOf(false) }
    var edit by remember(currentId) { mutableStateOf(false) }
    var caption by remember(currentId, story.caption) { mutableStateOf(story.caption) }
    var viewers by remember(currentId) { mutableStateOf(false) }
    var viewerCount by remember(currentId, story.viewerCount) { mutableIntStateOf(story.viewerCount) }
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateAsState()
    val foreground = lifecycle.isAtLeast(Lifecycle.State.RESUMED)
    var draft by remember(currentId) { mutableStateOf("") }
    var replyFocused by remember(currentId) { mutableStateOf(false) }
    var seeking by remember(currentId) { mutableStateOf(false) }
    var seekRequest by remember(currentId) { mutableStateOf<com.sautilink.nativeapp.ui.components.NativeStorySeekRequest?>(null) }
    val paused = held || manuallyPaused || options || delete || edit || viewers || busy || seeking || replyFocused || draft.isNotBlank() || !foreground
    val followState = follows.state(author.id)
    LaunchedEffect(accountId, author.id) { if (!owner) follows.load(listOf(author.id)) }
    val playbackWindow = remember(auth, accountId, retainedPlaybackWindow) { retainedPlaybackWindow ?: NativeStoryPlaybackWindow() }
    val currentPlayback = if (story.kind == "video") playbackWindow.forStory(story.id) else null
    val nextVideo = stories.getOrNull(index + 1)?.second?.takeIf {
        it.kind == "video" && NativeStoryPolicy.active(it.expiresAt, System.currentTimeMillis() + serverOffsetMs)
    }
    if (nextVideo != null) key(nextVideo.id) {
        val nextPlayback = playbackWindow.forStory(nextVideo.id)
        // Wait for current media's first frame before one bounded metadata-only
        // warm-up. Pause/background/navigation cancels it; no second video loads.
        rememberNativePlaybackSource(auth, nextVideo.id, nextVideo.playbackPath,
            enabled = foreground && ready && !paused && error == null, retainedRead = nextPlayback, keepReturnBootstrap = true)
    }
    fun advance() {
        val next = NativeStoryPolicy.next(index, stories.size)
        if (next == null) onClose() else currentId = stories[next].second.id
    }
    LaunchedEffect(currentId) {
        while (true) {
            if (!NativeStoryPolicy.active(story.expiresAt, System.currentTimeMillis() + serverOffsetMs)) {
                error = "This story has expired."; ready = false; return@LaunchedEffect
            }
            delay(1_000)
        }
    }
    LaunchedEffect(currentId, ready, paused) {
        if (story.kind != "image" || !ready || paused || error != null) return@LaunchedEffect
        var last = android.os.SystemClock.elapsedRealtime()
        while (true) {
            delay(40)
            val now = android.os.SystemClock.elapsedRealtime()
            position = (position + (now - last)).coerceAtMost(duration)
            last = now
            if (position >= duration) { advance(); break }
        }
    }
    LaunchedEffect(currentId, ready) {
        if (!ready || owner) return@LaunchedEffect
        delay(500)
        try { client.markViewed(story.id) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { /* Viewing remains usable; no fabricated viewer count. */ }
    }
    fun sendReply() {
        val text = draft.trim()
        if (text.isEmpty() || busy || owner || !ready || error != null) return
        busy = true; actionError = null
        scope.launch {
            try {
                val messages = com.sautilink.nativeapp.feature.inbox.NativeMessagesClient(auth)
                val conversation = messages.openConversation(author.id)
                // The existing message service enforces blocks and recipient privacy.
                messages.send(conversation, com.sautilink.nativeapp.feature.inbox.nativeStoryReplyBody(story.id, text))
                draft = ""; focus.clearFocus(); replyFocused = false
                android.widget.Toast.makeText(context, "Reply sent", android.widget.Toast.LENGTH_SHORT).show()
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { actionError = failure.message ?: "Reply could not be sent. Try again." }
            finally { busy = false }
        }
    }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false,
        decorFitsSystemWindows = false)) {
        val authorStories = stories.filter { it.first.id == author.id }.map { it.second }
        val localIndex = authorStories.indexOfFirst { it.id == story.id }
        StoryViewerChrome(author.username, author.verified, author.badgeType, relativePostTime(story.createdAt),
            progress = authorStories.indices.map { itemIndex -> when {
                itemIndex < localIndex -> 1f; itemIndex > localIndex -> 0f
                else -> NativeStoryPolicy.progress(position, duration)
            } }, owner = owner, following = followState.following, followBusy = followState.pending,
            liked = reaction == "love", busy = busy || !ready || error != null, caption = caption,
            viewers = viewerCount, draft = draft, error = actionError, onDraft = { draft = ContentLimits.clip(it, ContentLimits.MESSAGE) },
            onFocus = { replyFocused = it }, onSend = ::sendReply,
            onFollow = { scope.launch {
                follows.toggle(com.sautilink.nativeapp.feature.explore.ExplorePerson(author.id, author.username,
                    author.displayName, "", 0, author.verified, author.badgeType, author.hasAvatar))
                if (follows.state(author.id).readFailed) actionError = "Follow status could not be confirmed. Try again from the profile."
            } },
            onLike = {
                val next = NativeStoryPolicy.reaction(reaction, "love")
                val previous = reaction
                reaction = next; busy = true; actionError = null
                scope.launch {
                    try { reaction = client.react(story.id, next) }
                    catch (cancelled: CancellationException) { throw cancelled }
                    catch (failure: Exception) { reaction = previous; actionError = failure.message ?: "Reaction could not be saved. Try again." }
                    finally { busy = false }
                }
            },
            onShare = { runCatching {
                context.startActivity(android.content.Intent.createChooser(android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                    type = "text/plain"; putExtra(android.content.Intent.EXTRA_TEXT, "https://sautilink.com/stories/${story.id}")
                }, "Share story"))
            }.onFailure { actionError = "Sharing is unavailable. Please try again." } },
            onClose = onClose, onOptions = { options = true }, onViewers = { viewers = true },
            onProfile = { if (!owner) onOpenProfile(author.username) },
            activeSegment = localIndex, positionMs = position, durationMs = duration,
            seekable = story.kind == "video" && ready && error == null && duration > 0L,
            onSeekingChanged = { seeking = it }, onSeek = { target ->
                val bounded = target.coerceIn(0L, (duration - 1L).coerceAtLeast(0L))
                position = bounded
                seekRequest = com.sautilink.nativeapp.ui.components.NativeStorySeekRequest((seekRequest?.sequence ?: 0) + 1, bounded)
            },
            avatar = { StoryAuthorAvatar(auth, author, Modifier.fillMaxSize()) }) {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val width = constraints.maxWidth
                Box(Modifier.fillMaxSize().semantics {
                    customActions = listOf(CustomAccessibilityAction(if (manuallyPaused) "Resume story" else "Pause story") {
                        manuallyPaused = !manuallyPaused; true
                    })
                }.pointerInput(story.id) {
                    detectTapGestures(onPress = {
                        held = true
                        try { tryAwaitRelease() } finally { held = false }
                    }, onTap = { point ->
                        if (point.x < width * .3f) currentId = stories[NativeStoryPolicy.previous(index, stories.size)].second.id
                        else advance()
                    })
                }) {
                    key(story.id, mediaRetry) {
                        if (story.kind == "video" && error == null) {
                            if (!ready && story.thumbnailPath.isNotBlank()) AuthorizedImage(auth, story.thumbnailPath,
                                "Story video preview", Modifier.fillMaxSize(), crop = false, allowBlur = false,
                                backgroundColor = Color.Transparent, loadingContent = {})
                            NativeStoryVideo(auth, story.id, story.playbackPath,
                                active = foreground, paused = paused, modifier = Modifier.fillMaxSize(),
                                onProgress = { actual, total -> position = actual; if (total > 0) duration = total },
                                onEnded = { if (!paused) advance() }, onError = { error = it }, onReady = { ready = true },
                                playbackRead = currentPlayback, seekRequest = seekRequest)
                        } else if (story.kind == "image" && error == null) AuthorizedImage(auth, story.mediaPath,
                            "${author.displayName}'s story", Modifier.fillMaxSize(), crop = false,
                            backgroundColor = Color.Transparent, loadingContent = {}, onReady = { ready = true })
                    }
                }
            }
            if (!ready && error == null) CircularProgressIndicator(Modifier.align(Alignment.Center).size(28.dp),
                color = Color.White, strokeWidth = 2.dp)
            if (error != null) Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(error.orEmpty(), color = Color.White)
                if (NativeStoryPolicy.active(story.expiresAt, System.currentTimeMillis() + serverOffsetMs)) {
                    TextButton(onClick = { error = null; ready = false; position = 0; mediaRetry++; currentPlayback?.attempt = (currentPlayback?.attempt ?: 0) + 1 }) {
                        Text("Retry story", color = Color.White)
                    }
                }
                TextButton(onClick = ::advance) { Text("Next story", color = Color.White) }
            }
        }
    }
    if (options) ModalBottomSheet(onDismissRequest = { options = false }) {
        Text("Your story", Modifier.padding(horizontal = 24.dp, vertical = 12.dp), style = MaterialTheme.typography.titleLarge)
        TextButton(onClick = { options = false; edit = true }, Modifier.fillMaxWidth()) { Icon(Icons.Rounded.Edit, null); Spacer(Modifier.width(8.dp)); Text("Edit caption") }
        Text("The original 24-hour expiry stays the same.", Modifier.padding(horizontal = 24.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(onClick = { options = false; delete = true }, Modifier.fillMaxWidth()) { Icon(Icons.Rounded.DeleteOutline, null); Spacer(Modifier.width(8.dp)); Text("Delete story") }
        Spacer(Modifier.height(24.dp))
    }
    if (edit) {
        var draft by remember(story.id) { mutableStateOf(caption) }
        AlertDialog(onDismissRequest = { if (!busy) edit = false }, title = { Text("Edit story") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(value = draft, onValueChange = { draft = it.take(NativeStoryPolicy.MAX_CAPTION) }, label = { Text("Caption") }, enabled = !busy)
                Text("Editing keeps the original expiry and daily quota.", style = MaterialTheme.typography.bodySmall)
                if (actionError != null) Text(actionError.orEmpty(), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
            } }, confirmButton = { TextButton(onClick = { busy = true; actionError = null; scope.launch {
                try { client.edit(story.id, draft); caption = draft.trim(); edit = false; onChanged() }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (failure: Exception) { actionError = failure.message ?: "Caption could not be saved. Try again." }
                finally { busy = false }
            } }, enabled = !busy) { Text("Save") } }, dismissButton = { TextButton(onClick = { edit = false }, enabled = !busy) { Text("Cancel") } })
    }
    if (delete) AlertDialog(onDismissRequest = { if (!busy) delete = false }, title = { Text("Delete this story?") },
        text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("It will no longer be available to viewers. Deleting does not reset your daily upload limit.")
            if (actionError != null) Text(actionError.orEmpty(), color = MaterialTheme.colorScheme.error)
        } },
        confirmButton = { TextButton(onClick = { busy = true; actionError = null; scope.launch {
            try { client.delete(story.id); delete = false; onChanged(); onClose() }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (failure: Exception) { actionError = failure.message ?: "Story could not be deleted. Try again." }
            finally { busy = false }
        } }, enabled = !busy) { Text("Delete", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { delete = false }, enabled = !busy) { Text("Cancel") } })
    if (viewers) StoryViewersSheet(auth, story.id, onClose = { viewers = false }, onTotal = { viewerCount = it }, onOpenProfile = onOpenProfile)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun StoryViewersSheet(auth: StagingAuthClient, storyId: String, onClose: () -> Unit,
    onTotal: (Int) -> Unit, onOpenProfile: (String) -> Unit) {
    val client = remember(auth) { NativeStoriesClient(auth) }
    var items by remember(storyId, auth.account?.id) { mutableStateOf<List<NativeStoryViewer>>(emptyList()) }
    var cursor by remember(storyId) { mutableStateOf<String?>(null) }
    var requestedCursor by remember(storyId) { mutableStateOf<String?>(null) }
    var refresh by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(storyId, requestedCursor, refresh) {
        loading = true; error = null
        try {
            val page = client.viewers(storyId, requestedCursor)
            items = (if (requestedCursor == null) page.viewers else items + page.viewers).distinctBy { it.author.id }
            cursor = page.nextCursor; onTotal(page.total)
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) { error = failure.message ?: "Viewers could not load." }
        finally { loading = false }
    }
    ModalBottomSheet(onDismissRequest = onClose) {
        Column(Modifier.fillMaxWidth().heightIn(min = 180.dp, max = (LocalConfiguration.current.screenHeightDp * .55f).dp)) {
            Text("Story viewers", Modifier.padding(horizontal = 20.dp, vertical = 12.dp), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (error != null) { Text(error.orEmpty(), Modifier.padding(16.dp), color = MaterialTheme.colorScheme.error); TextButton(onClick = { refresh++ }) { Text("Retry") } }
            if (!loading && items.isEmpty() && error == null) Text("No viewers yet.", Modifier.padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            LazyColumn(Modifier.weight(1f, fill = false)) {
                items(items, key = { it.author.id }) { row ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StoryAuthorAvatar(auth, row.author, Modifier.size(42.dp))
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(row.author.displayName, Modifier.weight(1f, fill = false), maxLines = 1, fontWeight = FontWeight.SemiBold)
                            SautiVerificationBadge(row.author.verified, row.author.badgeType, row.author.displayName, interactive = false)
                        }
                        OutlinedButton(onClick = { onClose(); onOpenProfile(row.author.username) }, contentPadding = PaddingValues(horizontal = 12.dp)) { Text("View profile", style = MaterialTheme.typography.labelSmall) }
                    }
                }
                if (cursor != null) item { TextButton(onClick = { requestedCursor = cursor }, enabled = !loading, modifier = Modifier.fillMaxWidth()) { Text("Load more") } }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}
