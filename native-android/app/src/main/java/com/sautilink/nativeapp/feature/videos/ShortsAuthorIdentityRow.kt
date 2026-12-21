package com.sautilink.nativeapp.feature.videos

import com.sautilink.nativeapp.ui.components.SautiActionOutlineWidth
import com.sautilink.nativeapp.ui.components.SautiActionButtonShape
import com.sautilink.nativeapp.ui.components.SautiActionButtonHeight
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.feature.home.StagingFeedPost
import com.sautilink.nativeapp.feature.collaboration.CollaborationIdentity
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.theme.SautiColors

@Composable
internal fun ShortsAuthorIdentityRow(auth: StagingAuthClient, post: StagingFeedPost,
    rank: ShortsTrendingRank?, follow: ShortsFollowUiState, enabled: Boolean,
    onOpenProfile: (String) -> Unit, onFollow: () -> Unit, onRetryRead: () -> Unit,
    modifier: Modifier = Modifier, recommendedFeed: Boolean = false) {
    if(post.creators.size==2) {
        CollaborationIdentity(auth,post.creators,onOpenProfile,modifier.fillMaxWidth(),dark=true,avatarSize=37.dp,
            subtitle={if(post.audio!=null)com.sautilink.nativeapp.feature.music.NativeMusicIdentity(
                post.creators.firstOrNull{!it.masked}?.handle.orEmpty(),"",post.audio,post.id,
                showTimestamp=false,showSoundControl=false,ink=Color.White.copy(alpha=.85f))})
        return
    }
    val suggested = recommendedFeed && post.authorId != auth.account?.id && follow.following == false &&
        !follow.pending && !follow.readFailed
    val handleValid = Regex("[a-z0-9][a-z0-9._]{2,29}").matches(post.authorHandle)
    val initial = post.authorName.split(' ').filter { it.isNotBlank() }.take(2)
        .joinToString("") { it.first().uppercaseChar().toString() }.ifBlank { "SL" }
    val verifiedRank = shortsRankForPost(post.id, rank)
    val button = shortsFollowPresentation(auth.account?.id == post.authorId, follow)
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.CenterVertically) {
        val avatar = Modifier.size(37.dp).clip(CircleShape).clickable(enabled = handleValid) {
            onOpenProfile(post.authorHandle)
        }
        if (post.hasAvatar && handleValid) AuthorizedImage(auth,
            "/api/profile-media/${post.authorHandle}/avatar", "${post.authorName}'s profile photo", avatar,
            fallback = { SautiAvatar(initial, Modifier.fillMaxSize(), SautiColors.Blue) })
        else SautiAvatar(initial, avatar, SautiColors.Blue)
        Column(Modifier.weight(1f).clickable(enabled = handleValid) { onOpenProfile(post.authorHandle) },
            verticalArrangement = Arrangement.Top) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(post.authorName, color = Color.White, style = MaterialTheme.typography.titleSmall.copy(lineHeight = 18.sp),
                    fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false))
                SautiVerificationBadge(post.verified, post.badgeType, post.authorName, onDarkSurface = true)
            }
            if (post.audio != null || suggested) com.sautilink.nativeapp.feature.music.NativeMusicIdentity(post.authorHandle,
                verifiedRank?.let { "#$it on trending" }.orEmpty(), post.audio, post.id,
                showTimestamp = verifiedRank != null, showSoundControl = false, suggested = suggested, ink = Color.White.copy(alpha = .85f))
            else Text(buildAnnotatedString {
                append("@${post.authorHandle}")
                if (verifiedRank != null) {
                    append(" • ")
                    withStyle(SpanStyle(color = SautiColors.Yellow, fontWeight = FontWeight.SemiBold)) { append("#$verifiedRank") }
                    append(" on trending")
                }
            }, color = Color.White.copy(alpha = .85f), style = MaterialTheme.typography.labelSmall.copy(lineHeight = 14.sp),
                maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (button != ShortsFollowPresentation.HIDDEN) {
            OutlinedButton(onClick = if (button == ShortsFollowPresentation.RETRY_READ) onRetryRead else onFollow,
                enabled = enabled && handleValid && button in setOf(ShortsFollowPresentation.FOLLOW, ShortsFollowPresentation.RETRY_READ),
                shape = CircleShape, border = null,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 5.dp),
                modifier = Modifier.heightIn(min = SautiActionButtonHeight),
                colors = ButtonDefaults.outlinedButtonColors(containerColor = Color(0xFF30363B).copy(alpha = .82f),
                    contentColor = Color.White, disabledContainerColor = Color(0xFF30363B).copy(alpha = .7f),
                    disabledContentColor = Color.White.copy(alpha = .8f))) {
                if (button == ShortsFollowPresentation.READING) {
                    CircularProgressIndicator(Modifier.size(15.dp), color = Color.White.copy(alpha = .65f), strokeWidth = 1.5.dp)
                } else Text(when (button) {
                    ShortsFollowPresentation.FOLLOWING -> "Following"
                    ShortsFollowPresentation.PENDING -> "Follow…"
                    ShortsFollowPresentation.RETRY_READ -> "Retry"
                    else -> "Follow"
                }, style = MaterialTheme.typography.labelMedium, maxLines = 1)
            }
        }
    }
}
