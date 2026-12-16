package com.sautilink.nativeapp.feature.stories

import java.net.URI

/** Only canonical first-party Story URLs become native navigation. */
internal fun nativeStoryIdFromUrl(value: String): String? {
    val uri = runCatching { URI(value) }.getOrNull() ?: return null
    if (uri.scheme?.lowercase() != "https" || uri.host?.lowercase() !in setOf("sautilink.com", "www.sautilink.com") ||
        uri.userInfo != null || uri.port !in setOf(-1, 443)) return null
    val path = uri.rawPath.orEmpty().trimEnd('/')
    if (!path.startsWith("/stories/")) return null
    return path.removePrefix("/stories/").takeIf(NativeStoryPolicy.uuid::matches)?.lowercase()
}

/** Direct entries resolve their target first, without waiting for the entire
 * Stories feed or showing its hub. A profile response replaces that profile;
 * an individual reply link merges its one Story with already-known siblings. */
internal suspend fun loadNativeStoryEntry(current: NativeStoriesFeed, storyId: String?, username: String?,
    loadFeed: suspend () -> NativeStoriesFeed,
    loadStory: suspend (String) -> NativeStoryGroup,
    loadProfile: suspend (String) -> NativeStoryGroup?): NativeStoriesFeed {
    if (storyId != null) {
        val target = loadStory(storyId)
        val known = current.groups.firstOrNull { it.author.id == target.author.id }
        val group = target.copy(stories = (target.stories + known?.stories.orEmpty())
            .distinctBy { it.id }.sortedBy { it.createdAt })
        return current.copy(groups = current.groups.filterNot { it.author.id == group.author.id } + group)
    }
    if (username != null) {
        val target = loadProfile(username)
        return current.copy(groups = current.groups.filterNot { it.author.username == username } + listOfNotNull(target))
    }
    return loadFeed()
}
