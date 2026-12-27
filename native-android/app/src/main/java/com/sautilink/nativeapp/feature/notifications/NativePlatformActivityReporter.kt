package com.sautilink.nativeapp.feature.notifications

import android.os.SystemClock
import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject

/** Aggregate foreground activity only. No playback/list state, device ID, location or content is read. */
@Composable
internal fun NativePlatformActivityReporter(auth:StagingAuthClient,visible:Boolean){
    val owner=auth.account?.id
    val client=remember(auth,owner){NativeAnnouncementsClient(auth)}
    var lastAttempt by remember(owner){mutableLongStateOf(Long.MIN_VALUE)}
    LaunchedEffect(owner,visible){
        if(owner==null||!visible)return@LaunchedEffect
        while(true){
            val now=SystemClock.elapsedRealtime()
            if(lastAttempt==Long.MIN_VALUE||now-lastAttempt>=300_000){lastAttempt=now
                try{client.rpc("platform_activity_ping_v1",JSONObject().put("p_platform","android"))}
                catch(cancelled:CancellationException){throw cancelled}catch(_:Exception){/* Reporting is best effort and never blocks the app. */}
            }
            delay(30_000)
        }
    }
}
