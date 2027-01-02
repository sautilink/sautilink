package com.sautilink.nativeapp.network

import org.junit.Assert.*
import org.junit.Test
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.CancellationException

class NativeDiagnosticPolicyTest {
    private fun incident(status: Int? = null, error: Throwable? = null, method: String = "GET",
        area: DiagnosticArea = DiagnosticArea.FEED, ms: Long = 1200) =
        classifyNetworkIncident(area, SautiNetworkSite.REST, method, ms, status,
            SautiNetworkPhase.EXECUTE, error)

    @Test fun expectedClientResponsesAndCancellationAreNotReported() {
        listOf(200, 301, 400, 401, 403, 404, 409, 422).forEach { assertNull(incident(status = it)) }
        assertNull(incident(error = CancellationException("private text")))
        assertNull(incident(error = IllegalStateException("expected local failure")))
        assertNull(incident(status = 503, error = CancellationException()))
    }

    @Test fun upstreamFailureAndRateLimitAreClassified() {
        assertEquals(DiagnosticKind.SERVER, incident(status = 503)?.kind)
        assertEquals(DiagnosticKind.RATE_LIMIT, incident(status = 429)?.kind)
        assertEquals(DiagnosticKind.HTTP_TIMEOUT, incident(status = 408)?.kind)
        assertEquals(DiagnosticKind.TIMEOUT, incident(error = SocketTimeoutException())?.kind)
        assertEquals(DiagnosticKind.DNS, incident(error = UnknownHostException())?.kind)
    }

    @Test fun payloadUsesOnlyFixedFieldsAndDurationBuckets() {
        val privateText = "https://private.example/path?token=secret&user=alice"
        val event = incident(error = SocketTimeoutException(privateText), method = privateText, ms = 19_000)!!
        assertEquals("OTHER", event.method)
        assertEquals("15_to_30s", event.duration)
        assertFalse(event.toString().contains("secret"))
        assertFalse(event.toString().contains("alice"))
        assertFalse(event.toString().contains("private.example"))
    }

    @Test fun duplicatesAndBurstsAreLimited() {
        val budget = DiagnosticBudget()
        val server = incident(status = 503)!!
        assertTrue(budget.allow(server, 0))
        assertFalse(budget.allow(server, 1))
        assertTrue(budget.allow(server, 600_000))
        val other = incident(status = 429)!!
        assertTrue(budget.allow(other, 600_001))
        val more = DiagnosticArea.entries.filter { it != DiagnosticArea.FEED }.flatMap { area ->
            listOf(incident(status = 503, area = area)!!, incident(status = 429, area = area)!!)
        }
        more.take(5).forEachIndexed { i, event -> assertTrue(budget.allow(event, 600_002L + i)) }
        assertFalse(budget.allow(more[5], 600_010))
        assertTrue(budget.allow(more[5], 1_800_000))
    }
}
