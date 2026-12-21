package com.sautilink.nativeapp.feature.posts

import com.sautilink.nativeapp.ui.text.ContentLimits
import com.sautilink.nativeapp.feature.stickers.*
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont as SautiHeaderFont
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.ui.components.SautiPostCaption
import com.sautilink.nativeapp.ui.theme.SautiShape
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import java.util.UUID

@Composable
fun NativePostComposer(auth: StagingAuthClient, draft: String, onDraftChange: (String) -> Unit,
    onDismiss: () -> Unit, onPublished: (String) -> Unit, onSignIn: () -> Unit,
    onUploadActivity: (Boolean) -> Unit = {}) {
    val music = com.sautilink.nativeapp.feature.music.LocalNativeMusicComposer.current
    var audioPicker by remember { mutableStateOf(false) }
    val client = remember(auth) { NativePostsClient(auth) }
    val collaborations=remember(auth){com.sautilink.nativeapp.feature.collaboration.NativeCollaborationsClient(auth)}
    var collaborationEnabled by remember(auth.account?.id){mutableStateOf<Boolean?>(
        com.sautilink.nativeapp.feature.collaboration.NativeCollaborationCapabilities.cached(auth))}
    var collaboratorPicker by remember {mutableStateOf(false)}
    // Same request ID for retries; edits create a new intent. Never retry publication blindly.
    LaunchedEffect(auth.account?.id){
        try {collaborationEnabled=auth.account!=null&&collaborations.enabled()}
        catch(e:CancellationException){throw e}catch(_:Exception){ /* Keep the stable action; a tap can retry access. */ }
    }
    val context = LocalContext.current
    val mediaClient = remember(auth, context) { NativeMediaClient(auth, context.applicationContext) }
    val scope = rememberCoroutineScope()
    val uploadSession = remember(auth, auth.account?.id) { NativePostUploadSessions.get(auth, context) }
    var collaborator by uploadSession.collaborator
    var collaborationRequest by uploadSession.collaborationRequest
    if(collaboratorPicker) com.sautilink.nativeapp.feature.collaboration.CollaborationPicker(auth,
        {collaboratorPicker=false}){collaborator=it;collaboratorPicker=false}
    var visibility by uploadSession.visibility
    var replyAccess by uploadSession.replyAccess
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var mediaItems by uploadSession.items
    var previousUploads by remember { mutableStateOf<List<NativeReadyMedia>>(emptyList()) }
    var editingId by remember { mutableStateOf<String?>(null) }
    // Keep active IME text/selection local; the parent String mirror seeds a reopened composer.
    var editor by remember { mutableStateOf(TextFieldValue(draft, TextRange(draft.length))) }
    val editorFocus = remember { FocusRequester() }
    val inFlight = busy || mediaItems.any { it.status in setOf("Preparing", "Uploading", "Exporting") }
    SideEffect { onUploadActivity(inFlight) }
    LaunchedEffect(auth.account?.id) {
        if (auth.account != null) previousUploads = runCatching { mediaClient.pendingReady() }.getOrDefault(emptyList())
            .filterNot { pending -> mediaItems.any { it.ready?.id == pending.id } }
    }
    fun updateItem(id: String, change: (ComposerMediaItem) -> ComposerMediaItem) = uploadSession.update(id, change)
    fun removeItem(item: ComposerMediaItem) {
        uploadSession.remove(item)
        if (editingId == item.localId) editingId = null
    }
    fun uploadEdited(id: String, edited: NativeEditedMedia) = uploadSession.enqueue(id, edited)
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(NativePostMediaPolicy.MAX_ATTACHMENTS)) { selected ->
        val available = (NativePostMediaPolicy.MAX_ATTACHMENTS - mediaItems.size).coerceAtLeast(0)
        selected.take(available).forEach { uri ->
            val localId = UUID.randomUUID().toString()
            val video = context.contentResolver.getType(uri)?.startsWith("video/") == true
            val kind = if (video) "Video" else "Image"
            mediaItems = mediaItems + ComposerMediaItem(localId, uri, "$kind ${mediaItems.size + 1}", video = video)
        }
    }
    LaunchedEffect(mediaItems.map { it.localId to it.status }, editingId) {
        if (editingId == null) editingId = mediaItems.firstOrNull { it.status == "Edit" }?.localId
    }
    mediaItems.firstOrNull { it.localId == editingId }?.let { item ->
        key(item.localId) {
            NativeMediaEditor(item.uri, item.video, onCancel = { removeItem(item) },
                onExportActivity = { exporting -> updateItem(item.localId) { it.copy(status = if (exporting) "Exporting" else if (it.status == "Exporting") "Edit" else it.status) } },
                onUse = { edited -> editingId = null; uploadEdited(item.localId, edited) })
        }
    }
    if (audioPicker) com.sautilink.nativeapp.feature.music.NativeAudioPicker(auth,
        onDismiss = { audioPicker = false }, onSelect = { music?.selection = it; audioPicker = false },
        initialSelection = music?.selection,
        previewUri = mediaItems.firstOrNull()?.previewUri?.takeUnless { it == Uri.EMPTY },
        previewVideo = mediaItems.firstOrNull()?.let { it.video || it.ready?.kind == "video" } == true)
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding()
        .padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.fillMaxWidth().height(42.dp)) {
            Text("Create Post", style = MaterialTheme.typography.titleLarge.copy(fontFamily = SautiHeaderFont,
                fontSize = 24.sp, lineHeight = 30.sp), fontWeight = FontWeight.Black,
                modifier = Modifier.align(Alignment.Center))
            IconButton(onClick = onDismiss, enabled = !inFlight,
                modifier = Modifier.size(36.dp).align(Alignment.CenterEnd)) {
                Icon(Icons.Rounded.Close, "Close composer", Modifier.size(20.dp))
            }
        }
        if (auth.account == null) {
            Text("Sign in to publish on SautiLink.")
            Button(onClick = onSignIn) { Text("Sign in") }
        } else {
            PostComposerTextEditor(editor, draft.length, !busy, editorFocus,
                onValueChange = { value ->
                    editor = value.copy(text = value.text.take(2001))
                    onDraftChange(editor.text)
                })
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ComposerActionButton(if (mediaItems.isEmpty()) "Image or Video" else "Media (${mediaItems.size}/10)",
                    Icons.Rounded.PhotoLibrary, Modifier.weight(1f),
                    enabled = !busy && mediaItems.size < NativePostMediaPolicy.MAX_ATTACHMENTS) {
                    picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                }
                ComposerActionButton("Audio", Icons.Rounded.MusicNote, Modifier.width(96.dp),
                    enabled = !busy && music != null) { audioPicker = true }
            }
            // Keep the action's slot stable even while account access is revalidated.
            // Accounts outside the current trial keep a disabled action, not a disappearing row.
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ComposerActionButton(collaborator?.let { "@${it.handle}" } ?: "Invite Collaborator",
                    Icons.Rounded.GroupAdd, Modifier.fillMaxWidth(), enabled = !busy && collaborationEnabled != false) {
                    if (collaborationEnabled == true) collaboratorPicker = true else scope.launch {
                        try {
                            collaborationEnabled = collaborations.enabled()
                            if (collaborationEnabled == true) collaboratorPicker = true
                            else error = "Collaborations are not available for this account yet."
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) { error = "Couldn't connect. Please try again." }
                    }
                }
                collaborator?.let {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Invitation sent after publishing · expires in 7 days",
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        TextButton(onClick = { collaborator = null }, enabled = !busy) { Text("Remove") }
                    }
                    Text(if (visibility == "followers") "After acceptance, followers of either creator can see this post."
                        else "They appear on the public post and both profiles after accepting.",
                        style = MaterialTheme.typography.bodySmall)
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ComposerChoice("Audience", if (visibility == "public") "Public" else "Followers",
                    listOf("public" to "Public", "followers" to "Followers"), visibility,
                    enabled = !busy, modifier = Modifier.weight(1f)) { visibility = it }
                ComposerChoice("Comments", if (replyAccess == "everyone") "Everyone" else "Following",
                    listOf("everyone" to "Everyone", "following" to "Following"), replyAccess,
                    enabled = !busy, modifier = Modifier.weight(1f)) { replyAccess = it }
            }
            music?.selection?.let { audio ->
                ListItem(modifier = Modifier.clickable(enabled = !busy) { audioPicker = true },
                    headlineContent = { Text(audio.title, style = MaterialTheme.typography.bodyMedium) },
                    supportingContent = { Text("${audio.artist} · Edit clip", style = MaterialTheme.typography.bodySmall) },
                    colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent),
                    leadingContent = { Icon(Icons.Rounded.MusicNote, null, Modifier.size(18.dp)) }, trailingContent = {
                        IconButton(onClick = { music.selection = null }, enabled = !busy) { Icon(Icons.Rounded.Close, "Remove audio") }
                    })
                com.sautilink.nativeapp.feature.music.NativeAudioMixControls(audio,
                    hasVideo = mediaItems.any { it.video || it.ready?.kind == "video" }, enabled = !busy,
                    onChange = { music.selection = it })
            }
            if (previousUploads.isNotEmpty()) {
                Text("Unfinished uploads", style = MaterialTheme.typography.titleSmall)
                Text("Use or discard media uploaded earlier. Unattached uploads expire after one hour.",
                    style = MaterialTheme.typography.bodySmall)
                previousUploads.forEach { pending ->
                    Row(verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(pending.kind.replaceFirstChar { it.uppercase() }, modifier = Modifier.weight(1f))
                        TextButton(onClick = {
                            if (mediaItems.size < NativePostMediaPolicy.MAX_ATTACHMENTS) {
                                mediaItems = mediaItems + ComposerMediaItem(UUID.randomUUID().toString(), Uri.EMPTY,
                                    "Recovered ${pending.kind}", status = "Ready", progress = 100, ready = pending)
                                previousUploads = previousUploads.filterNot { it.id == pending.id }
                            }
                        }, enabled = mediaItems.size < NativePostMediaPolicy.MAX_ATTACHMENTS) { Text("Use") }
                        TextButton(onClick = {
                            previousUploads = previousUploads.filterNot { it.id == pending.id }
                            scope.launch { mediaClient.remove(pending.id) }
                        }) { Text("Discard") }
                    }
                }
            }
            mediaItems.forEach { item ->
                Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(item.label, modifier = Modifier.weight(1f), fontWeight = FontWeight.SemiBold)
                            TextButton(onClick = {
                                removeItem(item)
                            }, enabled = !busy) { Text("Remove") }
                        }
                        NativeComposerMediaPreview(item.previewUri, item.video || item.ready?.kind == "video", item.label, music?.selection)
                        Text("${item.status}${if (item.status == "Uploading") " ${item.progress}%" else ""}",
                            style = MaterialTheme.typography.bodySmall)
                        if (item.status == "Uploading") LinearProgressIndicator(progress = { item.progress / 100f },
                            modifier = Modifier.fillMaxWidth())
                        if (item.error != null) Text(item.error, color = MaterialTheme.colorScheme.error)
                        if (item.status == "Failed") TextButton(onClick = { uploadEdited(item.localId, NativeEditedMedia(item.previewUri, item.localExport)) }) {
                            Icon(Icons.Rounded.Refresh, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text("Retry upload")
                        }
                    }
                }
            }
            if (error != null) Text(error.orEmpty(), color = MaterialTheme.colorScheme.error)
            Button(onClick = {
                busy = true; error = null
                scope.launch {
                    try {
                        val ready=mediaItems.mapNotNull {it.ready?.copy(altText=it.altText)}
                        val fingerprint=listOf(draft,visibility,replyAccess,collaborator?.id,
                            ready.map{it.id to it.altText},music?.selection?.json()?.toString()).toString()
                        val request=if(collaborator==null)null else collaborationRequest?.takeIf{it.first==fingerprint}?.second
                            ?: UUID.randomUUID().toString().also{collaborationRequest=fingerprint to it}
                        val postId = client.create(draft, visibility, replyAccess,ready,music?.selection,collaborator?.id,request)
                        music?.selection = null
                        uploadSession.clear(published = true)
                        onPublished(postId)
                    }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = e.message ?: "Could not publish post." }
                    finally { busy = false }
                }
            }, enabled = !busy && (draft.trim().isNotEmpty() || mediaItems.any { it.ready != null } || music?.selection != null) &&
                ContentLimits.postProblem(draft) == null && mediaItems.all { it.ready != null && it.altText.length <= 1000 },
                modifier = Modifier.fillMaxWidth().height(46.dp), shape = androidx.compose.foundation.shape.RoundedCornerShape(14.dp)) {
                Icon(Icons.Rounded.Send, null, Modifier.size(19.dp))
                Spacer(Modifier.width(8.dp))
                Text(if (busy) "Publishing…" else "Publish", fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun ComposerSectionTitle(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.primary)
        Text(label, style = MaterialTheme.typography.labelLarge)
    }
}

/** Plain caption authoring; historical post formatting remains supported by SautiPostCaption. */
@Composable
internal fun PostComposerTextEditor(editor: TextFieldValue, draftLength: Int,
    enabled: Boolean, focus: FocusRequester, onValueChange: (TextFieldValue) -> Unit) {
    OutlinedTextField(stickerCaption(editor), { onValueChange(editStickerCaption(editor.text, it, 2000)) }, placeholder = { Text("What's happening?") },
        supportingText = { Column {
            Text("${ContentLimits.count(editor.text)}/2000")
            ContentLimits.postProblem(editor.text)?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        } }, minLines = 5,
        shape = androidx.compose.foundation.shape.RoundedCornerShape(26.dp),
        textStyle = MaterialTheme.typography.bodyMedium.copy(fontSize = 16.sp, lineHeight = 22.sp),
        modifier = Modifier.fillMaxWidth().focusRequester(focus), enabled = enabled)
    NativeStickerDraftPreview(editor.text, enabled) { onValueChange(TextFieldValue(it, androidx.compose.ui.text.TextRange(stickerCaption(editor).selection.end.coerceAtMost(it.length)))) }
}

@Composable
fun NativeOwnPostsScreen(auth: StagingAuthClient, refreshKey: Int, onBack: () -> Unit, onCreate: () -> Unit,
    onChanged: () -> Unit = {}) {
    val client = remember(auth) { NativePostsClient(auth) }
    val scope = rememberCoroutineScope()
    var refresh by remember { mutableIntStateOf(0) }
    var posts by remember { mutableStateOf<List<NativeOwnPost>>(emptyList()) }
    var loading by remember(auth.account?.id) { mutableStateOf(auth.account != null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var editTarget by remember { mutableStateOf<NativeOwnPost?>(null) }
    var deleteTarget by remember { mutableStateOf<NativeOwnPost?>(null) }
    var editBody by remember { mutableStateOf("") }

    LaunchedEffect(client, auth.account?.id, refresh, refreshKey) {
        if (auth.account == null) return@LaunchedEffect
        loading = true; error = null
        try { posts = client.ownPosts() }
        catch (e: Exception) { error = e.message ?: "Could not load your posts." }
        finally { loading = false }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Text("My posts", fontFamily = SautiHeaderFont, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
            IconButton(onClick = { refresh++ }, enabled = !loading) { Icon(Icons.Rounded.Refresh, "Refresh posts") }
        }
        Box(Modifier.fillMaxWidth().height(4.dp)) {
            if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        }
        LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (error != null) item { Text(error.orEmpty(), color = MaterialTheme.colorScheme.error) }
            item { Button(onClick = onCreate, shape = SautiShape.Pill) { Text("Create a post") } }
            if (!loading && error == null && posts.isEmpty()) item { Text("You have no posts yet.") }
            items(posts, key = { it.id }) { post ->
                Surface(shape = SautiShape.Card, color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SautiPostCaption(post.body.ifBlank { "Media post" }, style = MaterialTheme.typography.bodyLarge)
                        Text("${post.createdAt.take(10)} · ${post.visibility}" + if (post.editCount > 0) " · Edited" else "",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (post.editCount == 0 && post.body.isNotBlank())
                                OutlinedButton(onClick = { editTarget = post; editBody = post.body }, enabled = busyId == null) { Text("Edit") }
                            OutlinedButton(onClick = { deleteTarget = post }, enabled = busyId == null) { Text("Delete") }
                        }
                    }
                }
            }
            if (posts.size >= 100) item { Text("Showing the latest 100 posts.") }
        }
    }

    editTarget?.let { post ->
        AlertDialog(onDismissRequest = { if (busyId == null) editTarget = null },
            title = { Text("Edit post") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Posts can be edited once. Media and audience stay the same.")
                OutlinedTextField(stickerCaption(TextFieldValue(editBody)).text, { editBody = editStickerCaption(editBody, TextFieldValue(it), 2000).text }, minLines = 4,
                    supportingText = { Column {
                        Text("${ContentLimits.count(editBody)}/2000")
                        ContentLimits.postProblem(editBody)?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                    } }, enabled = busyId == null)
                NativeStickerDraftPreview(editBody, busyId == null) { editBody = it }
            } },
            confirmButton = { TextButton(onClick = {
                busyId = post.id; error = null
                scope.launch {
                    try {
                        val updated = client.edit(post, editBody)
                        posts = posts.map { if (it.id == post.id) updated else it }
                        editTarget = null
                        onChanged()
                    } catch (e: Exception) { error = e.message ?: "Could not edit post."; editTarget = null }
                    finally { busyId = null }
                }
            }, enabled = busyId == null && editBody.trim().isNotEmpty() && ContentLimits.postProblem(editBody) == null &&
                editBody.trim() != post.body) { Text("Save changes") } },
            dismissButton = { TextButton(onClick = { editTarget = null }, enabled = busyId == null) { Text("Cancel") } })
    }

    deleteTarget?.let { post ->
        AlertDialog(onDismissRequest = { if (busyId == null) deleteTarget = null },
            title = { Text("Delete post?") },
            text = { Text("This cannot be undone.") },
            confirmButton = { TextButton(onClick = {
                busyId = post.id; error = null
                scope.launch {
                    try { client.delete(post); posts = posts.filterNot { it.id == post.id }; deleteTarget = null; onChanged() }
                    catch (e: Exception) { error = e.message ?: "Could not delete post."; deleteTarget = null }
                    finally { busyId = null }
                }
            }, enabled = busyId == null) { Text("Delete") } },
            dismissButton = { TextButton(onClick = { deleteTarget = null }, enabled = busyId == null) { Text("Cancel") } })
    }
}
