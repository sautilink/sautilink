package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.videos.*

/** One presentation and handoff for social posts in feeds, profiles and detail.
 * Draft/review attachments and conversation media retain their own context. */
@Composable
internal fun PublishedPostMedia(auth: StagingAuthClient, post: StagingFeedPost,
    feedContext: ShortsFeedContext? = LocalShortsFeedContext.current,
    liked: Boolean? = null, saved: Boolean? = null, reposted: Boolean? = null,
    canOpenVideo: Boolean = true, lookahead: FeedVideoLookaheadState? = LocalFeedVideoLookahead.current,
    onDoubleTapLike: (() -> Unit)? = null) {
    val session = LocalNativeShortsSession.current?.takeIf { it.owner == auth.account?.id }
    SideEffect { if (canOpenVideo) session?.rememberPost(post) }
    val base = feedContext ?: ShortsFeedContext(listOf(post), emptyMap(), emptyMap(), emptyMap(), emptyMap())
    val context = base.copy(
        posts = if (base.posts.any { it.id == post.id }) base.posts else listOf(post) + base.posts,
        likes = if (liked == null) base.likes else base.likes + (post.id to liked),
        saves = if (saved == null) base.saves else base.saves + (post.id to saved),
        reposts = if (reposted == null) base.reposts else base.reposts + (post.id to reposted))
    CompositionLocalProvider(LocalFeedVideoLookahead provides lookahead) {
    PostMediaGallery(auth, post.media, playbackGroup = post.id,
        modifier = Modifier.testTag("published-post-media:${post.id}").nativePostView(post.id, post.authorId, post.media.any { it.kind == "video" }),
        hasAttachedMusic = post.audio != null, homeVideoFraming = true, fillPhotoFrame = true, bufferingOverlayEnabled = true,
        photoPreviewEnabled = false, originalAudioVolume = post.audio?.originalVolume ?: 1f,
        onOpenVideo = if (session != null && canOpenVideo) { media, position, poster ->
            if (session.owner == auth.account?.id) session.open(post, media.id, position, poster, context)
        } else null, onDoubleTapLike = onDoubleTapLike)
    }
}
