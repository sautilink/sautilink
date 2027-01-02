package com.sautilink.nativeapp.network

import android.os.SystemClock
import com.google.firebase.crashlytics.CustomKeysAndValues
import com.google.firebase.crashlytics.FirebaseCrashlytics
import com.sautilink.nativeapp.BuildConfig
import okhttp3.Interceptor
import okhttp3.Response
import java.io.IOException

/** Automatic fatal/ANR monitoring is managed by the Firebase SDK. The only
 * manually submitted events are sanitized, rate-limited operational failures. */
internal object NativeDiagnostics {
    private val budget = DiagnosticBudget()

    fun networkFailure(
        area: DiagnosticArea,
        site: SautiNetworkSite,
        method: String,
        elapsedMs: Long,
        status: Int?,
        phase: SautiNetworkPhase,
        error: Throwable? = null
    ) {
        if (BuildConfig.FLAVOR != "production" || BuildConfig.DEBUG) return
        // Telemetry must not change the request result even in an unconfigured build.
        runCatching {
            val incident = classifyNetworkIncident(area, site, method, elapsedMs, status, phase, error)
                ?: return@runCatching
            if (!budget.allow(incident, SystemClock.elapsedRealtime())) return@runCatching
            val keys = CustomKeysAndValues.Builder()
                .putString("area", incident.area.name)
                .putString("service", incident.site.name)
                .putString("category", incident.kind.name)
                .putString("method", incident.method)
                .putString("phase", incident.phase.name)
                .putString("duration_bucket", incident.duration)
                .putInt("http_status", incident.status ?: 0)
                .build()
            // A fresh synthetic exception; never forward the actual Throwable, its
            // message, original stack/cause, URL, query, or response to Firebase.
            FirebaseCrashlytics.getInstance().recordException(
                DiagnosticNetworkException("SautiLink ${incident.area.name} ${incident.kind.name}"),
                keys
            )
        }
    }

    private class DiagnosticNetworkException(message: String) : RuntimeException(message)
}

/** Installed only on the first-party feature clients; does not consume the body,
 * add headers, retry a call or change its timeout or response. */
internal class NativeDiagnosticInterceptor(private val area: DiagnosticArea) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val site = if (request.url.host == "sautilink.com" || request.url.host == "www.sautilink.com")
            SautiNetworkSite.SITE else SautiNetworkSite.REST
        val started = System.nanoTime()
        try {
            val response = chain.proceed(request)
            if (!response.isSuccessful && !chain.call().isCanceled()) {
                NativeDiagnostics.networkFailure(area, site, request.method,
                    (System.nanoTime() - started) / 1_000_000, response.code, SautiNetworkPhase.HTTP_STATUS)
            }
            return response
        } catch (failure: IOException) {
            if (!chain.call().isCanceled()) {
                NativeDiagnostics.networkFailure(area, site, request.method,
                    (System.nanoTime() - started) / 1_000_000, null, SautiNetworkPhase.EXECUTE, failure)
            }
            throw failure
        }
    }
}
