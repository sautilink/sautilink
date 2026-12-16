package com.sautilink.nativeapp.feature.home

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class SessionImageReadCoalescerTest {
    @Test fun simultaneousAvatarCellsShareOneSuccessfulFetch() = runBlocking {
        val reads = SessionImageReadCoalescer()
        val gate = CompletableDeferred<Unit>()
        var cached: String? = null
        var requests = 0
        val first = async(start = CoroutineStart.UNDISPATCHED) { reads.read("owner:avatar", { cached }) {
            requests++; gate.await(); "pixels".also { cached = it }
        } }
        val second = async(start = CoroutineStart.UNDISPATCHED) { reads.read("owner:avatar", { cached }) {
            requests++; "duplicate".also { cached = it }
        } }
        gate.complete(Unit)
        assertEquals("pixels", first.await()); assertEquals("pixels", second.await())
        assertEquals(1, requests)
    }
    @Test fun cancellationOfOneCellDoesNotCancelAnotherWaitingCell() = runBlocking {
        val reads = SessionImageReadCoalescer()
        val started = CompletableDeferred<Unit>()
        val first = async { reads.read<String>("avatar", { null }) { started.complete(Unit); awaitCancellation() } }
        started.await()
        val second = async(start = CoroutineStart.UNDISPATCHED) { reads.read("avatar", { null }) { "second" } }
        first.cancelAndJoin()
        assertEquals("second", second.await())
    }
    @Test fun unrelatedAccountsAndImagesDoNotQueueBehindEachOther() = runBlocking {
        val reads = SessionImageReadCoalescer()
        val started = CompletableDeferred<Unit>()
        val first = async { reads.read<String>("account:a", { null }) { started.complete(Unit); awaitCancellation() } }
        started.await()
        assertEquals("b", withTimeout(1000) { reads.read("account:b", { null }) { "b" } })
        first.cancelAndJoin()
    }
}
