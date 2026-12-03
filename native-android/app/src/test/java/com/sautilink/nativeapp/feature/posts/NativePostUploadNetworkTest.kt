package com.sautilink.nativeapp.feature.posts

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class NativePostUploadNetworkTest {
    @Test fun aTemporaryOutageWaitsForReconnectionBeforeAnotherRequest() = runBlocking {
        var waits = 0; var checks = 0
        awaitPostUploadConnection({ checks++ }, { waits >= 3 }, { waits++ })
        assertEquals(3, waits); assertEquals(4, checks)
    }
    @Test fun cancellationOrAnAccountChangeWhileOfflineDoesNotResumeTheOldUpload() = runBlocking {
        var waits = 0
        try {
            awaitPostUploadConnection({ if (waits > 0) throw CancellationException("owner changed") }, { false }, { waits++ })
            fail("must cancel")
        } catch (_: CancellationException) { assertEquals(1, waits) }
    }
}
