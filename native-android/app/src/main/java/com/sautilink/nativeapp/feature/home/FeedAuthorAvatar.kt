package com.sautilink.nativeapp.feature.home

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.feature.stories.LocalNativeStoryPresence
import com.sautilink.nativeapp.feature.stories.StoryProfileAvatarRing

/** An active story ring takes precedence over the ordinary avatar profile action. */
@Composable
internal fun FeedAuthorAvatar(handle: String, author: String, onOpenProfile: () -> Unit,
    content: @Composable () -> Unit) {
    val stories = LocalNativeStoryPresence.current
    val hasStory = handle in stories.usernames
    Box(Modifier.clickable(onClickLabel = if (hasStory) "View stories" else "Open $author's profile") {
        if (hasStory) stories.open(handle) else onOpenProfile()
    }) { StoryProfileAvatarRing(handle, content = content) }
}
