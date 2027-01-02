package com.sautilink.nativeapp.network

import java.io.EOFException
import java.io.IOException
import java.io.InterruptedIOException
import java.net.ConnectException
import java.net.ProtocolException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.CancellationException
import javax.net.ssl.SSLException

internal enum class DiagnosticArea { FEED, PROFILE, MESSAGES, ROOMS, AUTH }
internal enum class DiagnosticKind { HTTP_TIMEOUT, RATE_LIMIT, SERVER, DNS, TLS, TIMEOUT, CONNECT, INTERRUPTED, PROTOCOL, EOF, SOCKET, IO }

internal data class NetworkIncident(
    val area: DiagnosticArea,
    val site: SautiNetworkSite,
    val kind: DiagnosticKind,
    val method: String,
    val status: Int?,
    val phase: SautiNetworkPhase,
    val duration: String
)

/** Construct only bounded developer-defined metadata. Never use error messages,
 * causes, headers, request URLs, account identifiers, or body content. */
internal fun classifyNetworkIncident(
    area: DiagnosticArea,
    site: SautiNetworkSite,
    method: String,
    elapsedMs: Long,
    status: Int?,
    phase: SautiNetworkPhase,
    error: Throwable? = null
): NetworkIncident? {
    if (error is CancellationException) return null
    val kind = when {
        status == 408 -> DiagnosticKind.HTTP_TIMEOUT
        status == 429 -> DiagnosticKind.RATE_LIMIT
        status in 500..599 -> DiagnosticKind.SERVER
        status in 400..499 -> return null // Expected auth, privacy, validation and business-rule responses.
        error is UnknownHostException -> DiagnosticKind.DNS
        error is SSLException -> DiagnosticKind.TLS
        error is SocketTimeoutException -> DiagnosticKind.TIMEOUT
        error is ConnectException -> DiagnosticKind.CONNECT
        error is InterruptedIOException -> DiagnosticKind.INTERRUPTED
        error is ProtocolException -> DiagnosticKind.PROTOCOL
        error is EOFException -> DiagnosticKind.EOF
        error is SocketException -> DiagnosticKind.SOCKET
        error is IOException -> DiagnosticKind.IO
        else -> return null
    }
    val duration = when (elapsedMs.coerceAtLeast(0)) {
        in 0..999 -> "under_1s"
        in 1000..4999 -> "1_to_5s"
        in 5000..14999 -> "5_to_15s"
        in 15000..29999 -> "15_to_30s"
        else -> "30s_plus"
    }
    val safeMethod = when (method) {
        "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD" -> method
        else -> "OTHER"
    }
    return NetworkIncident(area, site, kind, safeMethod, status?.takeIf { it in 100..599 }, phase, duration)
}

/** Crashlytics keeps a bounded set of non-fatals. Prevent polling/retries from
 * flooding it: max eight incidents per rolling half-hour per app process;
 * same diagnostic category/area/service at most once per ten minutes. */
internal class DiagnosticBudget {
    private data class Entry(val key: Triple<DiagnosticArea, SautiNetworkSite, DiagnosticKind>, val time: Long)
    private val entries = ArrayDeque<Entry>()

    @Synchronized
    fun allow(incident: NetworkIncident, nowMs: Long): Boolean {
        if (entries.isNotEmpty() && nowMs < entries.last().time) return false
        while (entries.isNotEmpty() && nowMs - entries.first().time >= 30 * 60_000L) entries.removeFirst()
        val key = Triple(incident.area, incident.site, incident.kind)
        if (entries.size >= 8 || entries.any { it.key == key && nowMs - it.time < 10 * 60_000L }) return false
        entries.addLast(Entry(key, nowMs))
        return true
    }
}
