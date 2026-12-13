package com.sautilink.nativeapp.feature.explore

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException

class ExploreFollowControllerTest {
    private val person = ExplorePerson("person", "tester", "Test User", "", 0, false, "standard", false)

    @Test fun discoveryReadsFollowingForAllSixteenSuggestedProfiles() = runBlocking {
        val ids = (1..16).map { "profile$it" }
        val state = ExploreFollowController("viewer", { "viewer" }, { it.associateWith { false } }, { _, _ -> })
        state.load(ids)
        assertTrue(ids.all { state.state(it).following == false })
    }

    @Test fun noWriteBeforeAConfirmedReadAndSelfCannotBeFollowed() = runBlocking {
        var writes = 0
        val state = ExploreFollowController("viewer", { "viewer" }, { it.associateWith { false } }, { _, _ -> writes++ })
        state.toggle(person)
        state.toggle(person.copy(id = "viewer"))
        assertEquals(0, writes)
        state.load(listOf(person.id))
        state.toggle(person)
        assertEquals(1, writes)
        assertEquals(true, state.state(person.id).following)
    }

    @Test fun lateReadCannotUndoOptimisticFollowAndRepeatedTapDoesNotDuplicateWrite() = runBlocking {
        val staleRead = CompletableDeferred<Map<String,Boolean>>()
        val finishWrite = CompletableDeferred<Unit>()
        var reads = 0
        var writes = 0
        val state = ExploreFollowController("viewer", { "viewer" }, {
            if (reads++ == 0) mapOf(person.id to false) else staleRead.await()
        }, { _, _ -> writes++; finishWrite.await() })
        state.load(listOf(person.id))
        val reading = async(start = CoroutineStart.UNDISPATCHED) { state.load(listOf(person.id), true) }
        val writing = async(start = CoroutineStart.UNDISPATCHED) { state.toggle(person) }
        assertEquals(true, state.state(person.id).following)
        assertTrue(state.state(person.id).pending)
        state.toggle(person)
        assertEquals(1, writes)
        staleRead.complete(mapOf(person.id to false)); reading.await()
        assertEquals(true, state.state(person.id).following)
        finishWrite.complete(Unit); writing.await()
        assertFalse(state.state(person.id).pending)
        assertEquals(true, state.state(person.id).following)
    }

    @Test fun uncertainWriteRequiresReadAndDoesNotReplayMutation() = runBlocking {
        val writes = mutableListOf<Boolean>()
        var server = false
        val state = ExploreFollowController("viewer", { "viewer" }, { mapOf(person.id to server) }, { _, active ->
            writes += active; server = active
            if (writes.size == 1) throw IOException("Response lost after commit")
        })
        state.load(listOf(person.id)); state.toggle(person)
        assertNull(state.state(person.id).following)
        assertTrue(state.state(person.id).readFailed)
        state.toggle(person)
        assertEquals(listOf(true), writes)
        state.load(listOf(person.id), true)
        assertEquals(true, state.state(person.id).following)
        state.toggle(person)
        assertEquals(listOf(true, false), writes)
        assertEquals(false, state.state(person.id).following)
    }

    @Test fun accountSwitchDiscardsLateReadsAndPreventsOldAccountWrites() = runBlocking {
        var owner: String? = "viewer"
        val reply = CompletableDeferred<Map<String,Boolean>>()
        var writes = 0
        val state = ExploreFollowController("viewer", { owner }, { reply.await() }, { _, _ -> writes++ })
        val pending = async(start = CoroutineStart.UNDISPATCHED) { state.load(listOf(person.id)) }
        owner = "other"
        reply.complete(mapOf(person.id to true)); pending.await()
        assertNull(state.state(person.id).following)
        state.toggle(person)
        assertEquals(0, writes)
    }

    @Test fun callbackFailureCannotUndoConfirmedServerFollow() = runBlocking {
        val state = ExploreFollowController("viewer", { "viewer" }, { mapOf(person.id to false) }, { _, _ -> },
            onChanged = { throw IllegalStateException("View was disposed") })
        state.load(listOf(person.id)); state.toggle(person)
        assertEquals(true, state.state(person.id).following)
        assertFalse(state.state(person.id).readFailed)
    }
}
