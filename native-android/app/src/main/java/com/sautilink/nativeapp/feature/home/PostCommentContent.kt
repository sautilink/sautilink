package com.sautilink.nativeapp.feature.home

import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu as DropdownMenu
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiCommentText
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors

/** One author and caption layout for post, Short Video and nested comment surfaces. */
@Composable
internal fun PostCommentContent(
    auth: StagingAuthClient?,
    comment: NativePostComment,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    onOpenProfile: ((String) -> Unit)? = null,
    onDelete: (() -> Unit)? = null,
    onEdit: (() -> Unit)? = null,
    maxBodyLines: Int = Int.MAX_VALUE,
    actions: @Composable ColumnScope.() -> Unit = {},
) {
    val initials = comment.author.split(" ").filter { it.isNotBlank() }.take(2)
        .joinToString("") { it.take(1).uppercase() }.ifBlank { "SL" }
    val openProfile = onOpenProfile?.takeIf { comment.handle.isNotBlank() }
    var menuOpen by rememberSaveable(comment.id) { mutableStateOf(false) }
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Top) {
        val avatar = Modifier.size(33.dp).clip(CircleShape)
            .semantics { contentDescription = "${comment.author}'s profile photo" }
            .then(if (openProfile != null) Modifier.clickable(enabled = enabled,
                onClickLabel = "Open ${comment.author}'s profile") { openProfile(comment.handle) } else Modifier)
        if (auth != null && comment.hasAvatar && comment.handle.isNotBlank()) {
            AuthorizedImage(auth, "/api/profile-media/${comment.handle}/avatar", "${comment.author}'s profile photo",
                avatar, fallback = { SautiAvatar(initials, Modifier.fillMaxSize(), SautiColors.Blue) })
        } else SautiAvatar(initials, avatar, SautiColors.Blue)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Row(Modifier.fillMaxWidth().heightIn(min = 24.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(comment.author,
                        modifier = Modifier.weight(1f, fill = false).then(if (openProfile != null)
                            Modifier.clickable(enabled = enabled,
                                onClickLabel = "Open ${comment.author}'s profile") { openProfile(comment.handle) }
                            else Modifier),
                        style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, lineHeight = 18.sp),
                        fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    SautiVerificationBadge(comment.verified, comment.badgeType, comment.author,
                        onClick = if (openProfile != null && enabled) ({ openProfile(comment.handle) }) else null)
                    Text(relativePostTime(comment.createdAt), style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (comment.editCount > 0) Text("Edited", style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 3.dp))
                if (onDelete != null || onEdit != null) Box {
                    Box(Modifier.size(24.dp).clickable(enabled = enabled, role = Role.Button,
                        onClick = { menuOpen = true }), contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.MoreHoriz, "Comment options", Modifier.size(18.dp))
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        if (onEdit != null && comment.editCount == 0) DropdownMenuItem(text = { Text("Edit comment") },
                            leadingIcon = { Icon(Icons.Rounded.Edit, null) }, enabled = enabled,
                            onClick = { menuOpen = false; onEdit() })
                        if (onDelete != null) DropdownMenuItem(text = { Text("Delete your comment") },
                            leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null,
                                tint = MaterialTheme.colorScheme.error) },
                            enabled = enabled,
                            onClick = { menuOpen = false; onDelete() })
                    }
                }
            }
            SautiCommentText(comment.body,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.sp, lineHeight = 19.sp),
                maxLines = maxBodyLines, overflow = TextOverflow.Ellipsis)
            actions()
        }
    }
}
