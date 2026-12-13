package com.sautilink.nativeapp.feature.auth

import org.junit.Assert.*
import org.junit.Test

class RegistrationFollowSuggestionsTest {
    private val values = mutableMapOf<String,Boolean>()
    private fun store() = RegistrationFollowSuggestions({ values[it] == true }, { key, value -> values[key] = value })

    @Test fun existingAndSignedOutAccountsDoNotGetPromptUnlessRegistrationCompleted() {
        val state = store()
        assertFalse(state.pending(null)); assertFalse(state.pending("existing"))
        state.registered(null)
        assertTrue(values.isEmpty())
        state.registered("new")
        assertTrue(state.pending("new")); assertFalse(state.pending("existing"))
    }

    @Test fun pendingStepSurvivesRestartAndSkipOrNextPermanentlyCompleteItForThatAccount() {
        store().registered("new")
        assertTrue(store().pending("new"))
        store().complete("new")
        assertFalse(store().pending("new"))
        store().registered("new")
        assertFalse(store().pending("new"))
    }

    @Test fun completionDoesNotAffectAnotherNewAccount() {
        val state = store()
        state.registered("first"); state.registered("second")
        state.complete("first")
        assertFalse(state.pending("first")); assertTrue(state.pending("second"))
    }
}
