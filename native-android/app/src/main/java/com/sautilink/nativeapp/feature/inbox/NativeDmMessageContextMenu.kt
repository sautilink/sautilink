package com.sautilink.nativeapp.feature.inbox

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.automirrored.rounded.Redo
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.sautilink.nativeapp.ui.components.SautiIcon

/** Focused bubble and working actions; selection never replaces the conversation header. */
@Composable
internal fun NativeDmMessageContextMenu(message: NativeMessage, own: Boolean, outgoing: String,
    wallpaper: Color, receipts: NativePeerReceipts, clock: String, onDismiss: () -> Unit,
    onReply: () -> Unit, onForward: () -> Unit, onCopy: () -> Unit, onEdit: () -> Unit,
    onDelete: () -> Unit, onReport: () -> Unit) {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) { progress.animateTo(1f, tween(170, easing = FastOutSlowInEasing)) }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(
        usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        BoxWithConstraints(Modifier.fillMaxSize().testTag("dm-message-context")) {
            val previewHeight = minOf(280.dp, maxHeight * .40f)
            Box(Modifier.fillMaxSize().testTag("dm-context-outside")
                .background(Color.Black.copy(alpha = .12f * progress.value))
                .clickable(remember { MutableInteractionSource() }, indication = null, onClick = onDismiss))
            Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing).padding(20.dp)
                .widthIn(max = 280.dp).fillMaxWidth()
                .align(if (own) Alignment.CenterEnd else Alignment.CenterStart)
                .graphicsLayer { alpha = progress.value; scaleX = .96f + .04f * progress.value; scaleY = scaleX }
                .verticalScroll(rememberScrollState())
                .clickable(remember { MutableInteractionSource() }, indication = null) {},
                verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val fill = if (own) outgoingBubble(outgoing)
                    else incomingMessageBubbleColor(wallpaper, MaterialTheme.colorScheme)
                Surface(color = fill, shape = RoundedCornerShape(14.dp), shadowElevation = 5.dp,
                    modifier = Modifier.widthIn(max = 280.dp).align(if (own) Alignment.End else Alignment.Start)
                        .clip(RoundedCornerShape(14.dp)).testTag("dm-context-preview")) {
                    Column(Modifier.heightIn(max = previewHeight)
                        .verticalScroll(rememberScrollState()).padding(12.dp)) {
                        if (message.kind == "text") NativeDmMessageContent(message.body, own, fill,
                            clock, message.sentAt, message.editedAt != null,
                            receipts, dmUsesStickerLayout(message.body))
                        else Row(Modifier.padding(12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            SautiIcon(when (message.kind) { "photo" -> Icons.Rounded.Photo; "video" -> Icons.Rounded.PlayCircleOutline
                                else -> Icons.Rounded.GraphicEq }, null, Modifier.size(28.dp), tint = dmBubbleInk(fill))
                            Text(when (message.kind) { "photo" -> "Photo"; "video" -> "Video"; "voice" -> "Voice message"
                                else -> "Attachment" }, color = dmBubbleInk(fill))
                        }
                    }
                }
                Surface(color = MaterialTheme.colorScheme.surface, shape = RoundedCornerShape(16.dp),
                    shadowElevation = 8.dp, modifier = Modifier.fillMaxWidth()) {
                    Column {
                        MessageContextAction("Reply", Icons.Rounded.Reply, onClick = onReply)
                        if (message.kind == "text") {
                            ContextDivider()
                            MessageContextAction("Forward", Icons.AutoMirrored.Rounded.Redo, onClick = onForward)
                            if (!dmStandaloneSticker(message.body)) {
                                ContextDivider()
                                MessageContextAction("Copy", Icons.Rounded.ContentCopy, onClick = onCopy)
                            }
                            if (own) {
                                ContextDivider()
                                MessageContextAction("Edit", Icons.Rounded.Edit, onClick = onEdit)
                            }
                        }
                        ContextDivider()
                        MessageContextAction("Delete", Icons.Rounded.DeleteOutline, destructive = true, onClick = onDelete)
                        if (!own) {
                            ContextDivider()
                            MessageContextAction("Report", Icons.Rounded.Flag, onClick = onReport)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ContextDivider() = HorizontalDivider(thickness = .5.dp,
    color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .5f))

@Composable
private fun MessageContextAction(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector,
    destructive: Boolean = false, onClick: () -> Unit) {
    val ink = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    Row(Modifier.fillMaxWidth().heightIn(min = 49.dp).clickable(onClick = onClick)
        .padding(horizontal = 17.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.Normal, color = ink)
        SautiIcon(icon, null, Modifier.size(22.dp), tint = ink)
    }
}
