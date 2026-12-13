package com.sautilink.nativeapp.feature.explore

import java.util.Locale

internal val discoveryPriorityHandles = listOf("support", "creators", "sautilink", "drcharlestz")

/** Rank only eligible server results; explicit searches retain their relevance order. */
internal fun discoveryPeopleOrder(people: List<ExplorePerson>, query: String): List<ExplorePerson> {
    val unique = people.distinctBy { it.id }
    if (query.isNotBlank()) return unique.take(12)
    return unique.sortedBy { person ->
        discoveryPriorityHandles.indexOf(person.username.lowercase(Locale.ROOT)).takeIf { it >= 0 } ?: Int.MAX_VALUE
    }.take(16)
}
