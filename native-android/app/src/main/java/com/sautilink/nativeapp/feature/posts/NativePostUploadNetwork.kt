package com.sautilink.nativeapp.feature.posts

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout

internal fun nativePostUploadConnected(context: Context): Boolean {
    val manager = context.getSystemService(ConnectivityManager::class.java) ?: return false
    val capabilities = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
    // Do not require Google's validation probe: private VPNs can block that probe
    // while providing working Internet access. A suspended voice-call radio waits.
    return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        (Build.VERSION.SDK_INT < 28 || capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED))
}

private suspend fun nativePostUploadConnectionDelay() { delay(500) }

internal suspend fun awaitPostUploadConnection(checkOwner: () -> Unit, connected: () -> Boolean,
    waitStep: suspend () -> Unit = ::nativePostUploadConnectionDelay) {
    withTimeout(10 * 60 * 1000L) {
        checkOwner()
        while (!connected()) { waitStep(); checkOwner() }
    }
}
