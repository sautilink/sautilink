package com.sautilink.nativeapp.ui.text

/** Matches Unicode code-point counts, never splitting a supplementary character. */
internal object DisplayNamePolicy {
    const val MAX = 30
    const val NOTICE_AT = 25
    fun length(value: String): Int = value.codePointCount(0, value.length)
    fun clip(value: String): String = if (length(value) <= MAX) value else value.substring(0, value.offsetByCodePoints(0, MAX))
    fun valid(value: String): Boolean = length(value.trim()) in 1..MAX
    fun problem(value: String): String? = when {
        value.isBlank() -> "Enter a display name."
        !valid(value) -> "Display name must be 30 characters or fewer."
        else -> null
    }
    fun notice(value: String): String? {
        val count = length(value)
        return when {
            count < NOTICE_AT -> null
            count < MAX -> "$count / $MAX"
            count == MAX -> "$count / $MAX · Maximum length reached"
            else -> "$count / $MAX · Shorten your name to 30 characters"
        }
    }
}
