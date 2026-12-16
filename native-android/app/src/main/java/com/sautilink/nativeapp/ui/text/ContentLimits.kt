package com.sautilink.nativeapp.ui.text

/** Write-time limits. Read/lookup paths deliberately continue accepting legacy values. */
internal object ContentLimits {
    const val BIO = 200
    const val USERNAME = 20
    const val POST = 2000
    const val COMMENT = 500
    const val MESSAGE = 500
    const val HASHTAGS = 5
    const val MENTIONS = 10
    fun count(value: String): Int = value.codePointCount(0, value.length)
    fun clip(value: String, limit: Int): String = if (count(value) <= limit) value
        else value.substring(0, value.offsetByCodePoints(0, limit.coerceAtLeast(0)))
    fun bioProblem(value: String, original: String? = null): String? =
        if (value != original && count(value.trim()) > BIO) "Bio must be 200 characters or fewer." else null
    fun usernameProblem(value: String, original: String? = null): String? =
        if (value != original && !Regex("[a-z0-9][a-z0-9._]{2,19}").matches(value.trim()))
            "Username must be 3–20 lowercase letters, numbers, dots or underscores." else null
    fun nameProblem(value: String, original: String? = null): String? =
        if (value == original) null else DisplayNamePolicy.problem(value)
    fun postProblem(value: String): String? {
        if (count(value.trim()) > POST) return "Post text must be 2,000 characters or fewer."
        val entities = parseTextEntities(value)
        if (entities.count { it.kind == TextEntityKind.HASHTAG } > HASHTAGS) return "Use up to 5 hashtags per post."
        if (entities.count { it.kind == TextEntityKind.MENTION } > MENTIONS) return "Use up to 10 mentions per post."
        return null
    }
    // Story references are transport metadata rendered separately from the message text.
    private val storyEnvelope = Regex("\\A(?:Replied to your story|Shared a story reply)\\nhttps://sautilink\\.com/stories/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}\\n\\n")
    fun messageText(value: String): String = storyEnvelope.find(value)?.let { value.substring(it.range.last + 1) } ?: value
    fun messageProblem(value: String): String? = if (count(messageText(value).trim()) > MESSAGE)
        "Keep messages within 500 characters." else null
}
