package com.sautilink.nativeapp.feature.explore

import org.junit.Assert.*
import org.junit.Test

class DiscoveryPeopleOrderTest {
    private fun person(handle: String) = ExplorePerson(handle, handle, handle, "", 0, false, "standard", false)

    @Test fun priorityAccountsComeFirstAndOthersKeepTheirExistingOrder() {
        val people = listOf("popular", "drcharlestz", "creators", "another", "sautilink", "support").map(::person)
        assertEquals(listOf("support", "creators", "sautilink", "drcharlestz", "popular", "another"),
            discoveryPeopleOrder(people, "").map { it.username })
    }

    @Test fun unavailableAccountsAreNotInventedAndDuplicatesAreRemoved() {
        val support = person("SUPPORT")
        assertEquals(listOf(support, person("other")),
            discoveryPeopleOrder(listOf(person("other"), support, support), ""))
    }

    @Test fun explicitSearchKeepsRelevanceOrder() {
        val people = listOf("searched", "support", "creators").map(::person)
        assertEquals(people, discoveryPeopleOrder(people, "searched"))
    }

    @Test fun discoveryKeepsAllTwelveOrdinaryResultsAfterTheFourPriorityProfiles() {
        val ordinary = (1..12).map { person("voice$it") }
        val priorities = discoveryPriorityHandles.reversed().map(::person)
        val result = discoveryPeopleOrder(ordinary + priorities, "")
        assertEquals(16, result.size)
        assertEquals(ordinary, result.drop(4))
        assertEquals(discoveryPriorityHandles, result.take(4).map { it.username })
    }
}
