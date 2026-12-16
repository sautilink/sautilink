package com.sautilink.nativeapp.feature.inbox

import com.sautilink.nativeapp.ui.text.ContentLimits

/** A readable text envelope: older clients show the same tag, Story link and reply.
 * It grants no access to expired/private Stories; opening still uses the Story API.
 */
internal data class NativeStoryReply(val storyId: String, val message: String) {
    val url get() = "https://sautilink.com/stories/$storyId"
    fun body() = "Replied to your story\n$url\n\n$message"
}

private val storyReplyPrefix = Regex("\\AReplied to your story\\nhttps://sautilink\\.com/stories/([a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})\\n\\n")
internal fun parseNativeStoryReply(body: String): NativeStoryReply? {
    if (body.length > 4000) return null
    val match = storyReplyPrefix.find(body) ?: return null
    val message = body.substring(match.range.last + 1)
    return message.takeIf { it.isNotBlank() }?.let { NativeStoryReply(match.groupValues[1], it) }
}

internal fun nativeStoryReplyBody(storyId: String, message: String): String {
    require(Regex("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}").matches(storyId))
    require(message.isNotBlank() && ContentLimits.count(message) <= ContentLimits.MESSAGE)
    return NativeStoryReply(storyId, message.trim()).body()
}

internal fun forwardedStoryReplyBody(body: String): String = parseNativeStoryReply(body)?.let {
    "Shared a story reply\n${it.url}\n\n${it.message}"
} ?: body
