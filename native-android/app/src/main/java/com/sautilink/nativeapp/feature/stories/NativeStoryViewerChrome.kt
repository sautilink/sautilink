package com.sautilink.nativeapp.feature.stories

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.components.SautiPostHeart
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.components.sautiActionFeedback
import com.sautilink.nativeapp.ui.components.ThinVideoSeekBar
import com.sautilink.nativeapp.ui.components.videoTimeLabel

/** charm:forward, original 16px path by Jay Newey (MIT). See third-party notices. */
internal val StoryForwardIcon = ImageVector.Builder("CharmForward", 24.dp, 24.dp, 16f, 16f, autoMirror = true).apply {
    path(fill = null, stroke = SolidColor(Color.Black), strokeLineWidth = 1.5f,
        strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round) {
        moveTo(1.75f, 13.25f)
        curveToRelative(.5f, -6f, 5.5f, -7.5f, 8f, -7f)
        verticalLineToRelative(-3.5f)
        lineToRelative(4.5f, 5.25f)
        lineToRelative(-4.5f, 5.25f)
        verticalLineToRelative(-3.5f)
        curveToRelative(-2.5f, -.5f, -6.5f, .5f, -8f, 3.5f)
        close()
    }
}.build()

@Composable
internal fun StoryViewerChrome(username: String, verified: Boolean, badgeType: String, age: String,
    progress: List<Float>, owner: Boolean, following: Boolean?, followBusy: Boolean, liked: Boolean,
    busy: Boolean, caption: String, viewers: Int, draft: String, error: String?,
    onDraft: (String) -> Unit, onFocus: (Boolean) -> Unit, onSend: () -> Unit,
    onFollow: () -> Unit, onLike: () -> Unit, onShare: () -> Unit, onClose: () -> Unit,
    onOptions: () -> Unit, onViewers: () -> Unit, onProfile: () -> Unit,
    activeSegment: Int = 0, positionMs: Long = 0L, durationMs: Long = 0L, seekable: Boolean = false,
    onSeekingChanged: (Boolean) -> Unit = {}, onSeek: (Long) -> Unit = {},
    avatar: @Composable () -> Unit, media: @Composable BoxScope.() -> Unit) {
    val replyFocus = androidx.compose.ui.platform.LocalFocusManager.current
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val submit = {
        if (draft.isNotBlank() && !busy) {
            onSend(); replyFocus.clearFocus(); keyboard?.hide()
        }
    }
    Column(Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding().imePadding().testTag("story-viewer")) {
        Box(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(18.dp))
            .background(Color(0xFFAAA2A3)).testTag("story-stage")) {
            media()
            Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .28f), Color.Transparent)))
                .padding(horizontal = 12.dp, vertical = 12.dp)) {
                StoryViewerTimeline(progress, activeSegment, positionMs, durationMs, seekable, onSeekingChanged, onSeek)
                Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    Row(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).clickable(onClick = onProfile),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(Modifier.size(34.dp).clip(CircleShape)) { avatar() }
                        Text(username.removePrefix("@"), Modifier.weight(1f, fill = false), color = Color.White,
                            fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        SautiVerificationBadge(verified, badgeType, username, size = 10.dp, interactive = false)
                        Text("· $age", color = Color.White.copy(alpha = .72f), fontSize = 12.sp,
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (!owner && following == false) {
                        Surface(onClick = onFollow, enabled = !followBusy, shape = CircleShape, color = Color.White,
                            contentColor = Color.Black, modifier = Modifier.padding(start = 6.dp).height(30.dp).widthIn(min = 64.dp)) {
                            Box(Modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                Text(if (followBusy) "…" else "Follow", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                    if (owner) StoryViewerAction(Icons.Rounded.MoreHoriz, "Story options", onOptions)
                    StoryViewerAction(Icons.Rounded.Close, "Close story", onClose, size = 25)
                }
            }
            if (caption.isNotBlank()) Text(caption, Modifier.align(Alignment.BottomStart).fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .5f))))
                .padding(horizontal = 16.dp, vertical = 16.dp), color = Color.White,
                fontSize = 14.sp, maxLines = 4, overflow = TextOverflow.Ellipsis)
        }
        if (error != null) Text(error, Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            color = Color(0xFFFFB4AB), fontSize = 12.sp)
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            if (owner) {
                TextButton(onClick = onViewers, modifier = Modifier.weight(1f), enabled = !busy) {
                    Text("$viewers ${if (viewers == 1) "viewer" else "viewers"}", color = Color.White, fontSize = 13.sp)
                }
            } else {
                Row(Modifier.weight(1f).heightIn(min = 46.dp).clip(CircleShape).background(Color(0xFF303030))
                    .padding(start = 18.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    BasicTextField(draft, onDraft, Modifier.weight(1f).onFocusChanged { onFocus(it.isFocused) },
                        enabled = !busy, textStyle = TextStyle(color = Color.White, fontSize = 14.sp),
                        cursorBrush = SolidColor(Color.White), maxLines = 3,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                        keyboardActions = KeyboardActions(onSend = { submit() }),
                        decorationBox = { inner ->
                            if (draft.isEmpty()) Text("Message…", color = Color(0xFFB0B0B0), fontSize = 14.sp)
                            inner()
                        })
                    if (draft.isBlank()) {
                        Text("😂", Modifier.padding(horizontal = 3.dp).clickable { onDraft(draft + "😂") }, fontSize = 25.sp)
                        Text("😍", Modifier.padding(horizontal = 3.dp).clickable { onDraft(draft + "😍") }, fontSize = 25.sp)
                    } else StoryViewerAction(Icons.AutoMirrored.Rounded.Send, "Send story reply", submit, enabled = !busy, size = 22)
                }
                val likeInteraction = remember { MutableInteractionSource() }
                Box(Modifier.size(44.dp).clickable(likeInteraction, null, enabled = !busy,
                    onClickLabel = if (liked) "Unlike story" else "Like story", onClick = onLike)
                    .sautiActionFeedback(likeInteraction), contentAlignment = Alignment.Center) {
                    SautiPostHeart(liked, if (liked) "Unlike story" else "Like story", Modifier.size(28.dp), Color.White)
                }
            }
            StoryViewerAction(StoryForwardIcon, "Share story", onShare, size = 29)
        }
    }
}

@Composable
internal fun StoryViewerTimeline(progress: List<Float>, activeSegment: Int, positionMs: Long,
    durationMs: Long, seekable: Boolean, onSeekingChanged: (Boolean) -> Unit, onSeek: (Long) -> Unit) {
    var pressed by remember(activeSegment) { mutableStateOf(false) }
    var dragging by remember(activeSegment) { mutableStateOf(false) }
    var preview by remember(activeSegment) { mutableStateOf<Long?>(null) }
    val expanded = seekable && (pressed || dragging)
    val shown = (preview ?: positionMs).coerceIn(0L, durationMs.coerceAtLeast(0L))
    Box(Modifier.fillMaxWidth().height(24.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            progress.forEachIndexed { index, amount ->
                Box(Modifier.weight(1f).height(24.dp)) {
                    if (index == activeSegment && seekable) ThinVideoSeekBar(shown, durationMs, true,
                        trackTop = 4.dp, thickness = 2.dp, pressedThickness = 5.dp,
                        thumbDiameter = 7.dp, showThumb = expanded, trackTag = "story-video-seek-track",
                        onPressedChanged = { pressed = it; onSeekingChanged(pressed || dragging) },
                        onScrubbingChanged = { dragging = it; onSeekingChanged(pressed || dragging) },
                        onPreview = { preview = it }, onSeek = onSeek)
                    else LinearProgressIndicator(progress = { amount },
                        modifier = Modifier.fillMaxWidth().offset(y = 4.dp).height(2.dp), color = Color.White,
                        trackColor = Color.White.copy(alpha = .35f), gapSize = 0.dp, drawStopIndicator = {})
                }
            }
        }
        if (expanded) Row(Modifier.fillMaxWidth().padding(top = 12.dp).testTag("story-seek-times"),
            horizontalArrangement = Arrangement.SpaceBetween) {
            Text("0:00", color = Color.White, fontSize = 9.sp, lineHeight = 11.sp)
            Text(videoTimeLabel(shown), color = Color.White, fontSize = 9.sp, lineHeight = 11.sp)
            Text(videoTimeLabel(durationMs), color = Color.White, fontSize = 9.sp, lineHeight = 11.sp)
        }
    }
}

@Composable
private fun StoryViewerAction(icon: ImageVector, label: String, onClick: () -> Unit, enabled: Boolean = true, size: Int = 24) {
    val interaction = remember { MutableInteractionSource() }
    Box(Modifier.size(44.dp).clickable(interaction, null, enabled = enabled, onClickLabel = label, onClick = onClick)
        .sautiActionFeedback(interaction), contentAlignment = Alignment.Center) {
        Icon(icon, label, Modifier.size(size.dp), tint = if (enabled) Color.White else Color.White.copy(alpha = .4f))
    }
}
