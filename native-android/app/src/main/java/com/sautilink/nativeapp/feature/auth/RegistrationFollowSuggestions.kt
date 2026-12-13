package com.sautilink.nativeapp.feature.auth

/** Local optional onboarding state, keyed by the confirmed account; no credentials. */
internal class RegistrationFollowSuggestions(private val read: (String) -> Boolean,
    private val write: (String, Boolean) -> Unit) {
    fun pending(owner: String?): Boolean = !owner.isNullOrBlank() &&
        read("follow_suggestions_pending_$owner") && !read("follow_suggestions_completed_$owner")

    fun registered(owner: String?) {
        if (!owner.isNullOrBlank() && !read("follow_suggestions_completed_$owner"))
            write("follow_suggestions_pending_$owner", true)
    }

    fun complete(owner: String?) {
        if (owner.isNullOrBlank()) return
        write("follow_suggestions_completed_$owner", true)
        write("follow_suggestions_pending_$owner", false)
    }
}
