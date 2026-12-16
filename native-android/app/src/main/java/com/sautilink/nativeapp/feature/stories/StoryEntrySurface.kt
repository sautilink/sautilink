package com.sautilink.nativeapp.feature.stories

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.components.SautiIcon
import kotlinx.coroutines.delay

/** A direct Story never composes the Stories hub behind the viewer's window. */
@Composable
internal fun StoryEntrySurface(direct: Boolean, waiting: Boolean, loading: Boolean, signedIn: Boolean,
    error: String?, onBack: () -> Unit, onRetry: () -> Unit, onSignIn: () -> Unit,
    hub: @Composable () -> Unit) {
    if (!direct) { hub(); return }
    var showProgress by remember(waiting, loading) { mutableStateOf(false) }
    LaunchedEffect(waiting, loading) { if (waiting && loading) { delay(180); showProgress = true } }
    Box(Modifier.fillMaxSize().background(Color.Black).testTag("story-direct-entry")) {
        if (waiting) {
            IconButton(onClick = onBack, modifier = Modifier.align(Alignment.TopEnd)
                .statusBarsPadding().padding(12.dp)) {
                SautiIcon(Icons.Rounded.Close, "Close story", Modifier.size(24.dp), tint = Color.White)
            }
            Column(Modifier.align(Alignment.Center).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                when {
                    !signedIn -> { Text("Sign in to view this story.", color = Color.White); Button(onClick = onSignIn) { Text("Sign in") } }
                    error != null -> { Text(error, color = Color.White); TextButton(onClick = onRetry) { Text("Retry", color = Color(0xFF79C9FF)) } }
                    showProgress -> CircularProgressIndicator(Modifier.size(26.dp), color = Color.White, strokeWidth = 2.dp)
                }
            }
        }
    }
}
