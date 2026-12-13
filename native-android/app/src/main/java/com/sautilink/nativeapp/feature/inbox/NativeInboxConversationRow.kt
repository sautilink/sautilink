package com.sautilink.nativeapp.feature.inbox

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiIcon
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

internal fun inboxTimeLabel(timestamp: String, now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String =
    runCatching {
        val time = OffsetDateTime.parse(timestamp).atZoneSameInstant(zone)
        when (ChronoUnit.DAYS.between(time.toLocalDate(), now.atZone(zone).toLocalDate())) {
            0L -> time.format(DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault()))
            1L -> "Yesterday"
            in 2L..6L -> time.format(DateTimeFormatter.ofPattern("EEE", Locale.getDefault()))
            else -> time.format(DateTimeFormatter.ofPattern("d/M/yy", Locale.getDefault()))
        }
    }.getOrDefault("")

@Composable
internal fun NativeInboxFilters(unreadOnly: Boolean, onSelect: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(false to "All", true to "Unread").forEach { (value, title) ->
            val active = unreadOnly == value
            Box(Modifier.height(44.dp).width(if (value) 76.dp else 52.dp)
                .semantics { selected = active }.clickable(role = Role.Tab) { onSelect(value) },
                contentAlignment = Alignment.Center) {
                Surface(shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth().height(29.dp),
                    color = if (active) MaterialTheme.colorScheme.primary.copy(alpha = .12f)
                        else MaterialTheme.colorScheme.onSurface.copy(alpha = .05f)) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(title, fontSize = 12.sp, lineHeight = 15.sp, maxLines = 1,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
                    }
                }
            }
        }
    }
}

@Composable
internal fun NativeInboxConversationRow(item: NativeConversation, onClick: () -> Unit,
    avatar: @Composable () -> Unit = { SautiAvatar(item.name.take(1), Modifier.size(48.dp), SautiColors.Blue) }) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        avatar()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(item.name, style = MaterialTheme.typography.bodyLarge,
                        fontWeight = if (item.unread > 0) FontWeight.Bold else FontWeight.SemiBold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false))
                    SautiVerificationBadge(item.verified, item.badgeType, item.name)
                }
                Spacer(Modifier.width(8.dp))
                Text(inboxTimeLabel(item.latestAt), fontSize = 11.sp, lineHeight = 15.sp,
                    color = if (item.unread > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1)
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                val preview = dmConversationPreview(item.latestBody)
                val mediaIcon = when (preview) {
                    "Sticker" -> androidx.compose.material.icons.Icons.Rounded.StickyNote2
                    "Photo" -> androidx.compose.material.icons.Icons.Rounded.Photo
                    "Voice message" -> androidx.compose.material.icons.Icons.Rounded.MicNone
                    "File" -> androidx.compose.material.icons.Icons.Rounded.AttachFile
                    else -> null
                }
                if (mediaIcon != null) SautiIcon(mediaIcon, null, Modifier.size(14.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(preview, modifier = Modifier.weight(1f), maxLines = 2,
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, lineHeight = 18.sp),
                    overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (item.muted) SautiIcon(Icons.Rounded.VolumeOff, "Muted conversation", Modifier.size(13.dp),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
                if (item.unread > 0) Surface(shape = CircleShape, color = SautiColors.Blue,
                    modifier = Modifier.sizeIn(minWidth = 19.dp, minHeight = 19.dp)) {
                    Box(Modifier.padding(horizontal = 4.dp, vertical = 1.dp), contentAlignment = Alignment.Center) {
                        Text(if (item.unread > 99) "99+" else "${item.unread}", color = androidx.compose.ui.graphics.Color.White,
                            fontSize = 10.sp, lineHeight = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}
