package com.sautilink.nativeapp.feature.home

import com.sautilink.nativeapp.ui.text.ContentLimits
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.stickers.*
import com.sautilink.nativeapp.ui.components.NativeCommentField

@Composable
internal fun CommentEditDialog(comment: NativePostComment, busy: Boolean, error: String?,
    onSave: (String) -> Unit, onDismiss: () -> Unit) {
    var draft by rememberSaveable(comment.id, stateSaver = TextFieldValue.Saver) {
        mutableStateOf(TextFieldValue(comment.body, TextRange(comment.body.length)))
    }
    val body = draft.text.trim()
    AlertDialog(onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Edit comment") },
        text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("You can edit your comment once.", style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            NativeStickerDraftPreview(draft.text, !busy) { draft = TextFieldValue(it) }
            NativeCommentField(stickerCaption(draft),
                onValueChange = { draft = editStickerCaption(draft.text, it, maxOf(ContentLimits.COMMENT, ContentLimits.count(comment.body))) },
                placeholder = "Your comment", enabled = !busy,
                counter = "${ContentLimits.count(draft.text)}/500", modifier = Modifier.fillMaxWidth())
            if (error != null) Text(error, color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall)
        } },
        confirmButton = { TextButton(onClick = { onSave(body) },
            enabled = !busy && body.isNotEmpty() && ContentLimits.count(body) <= ContentLimits.COMMENT && body != comment.body.trim() && comment.editCount == 0) {
            Text(if (busy) "Saving…" else "Save changes")
        } },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("Cancel") } })
}
