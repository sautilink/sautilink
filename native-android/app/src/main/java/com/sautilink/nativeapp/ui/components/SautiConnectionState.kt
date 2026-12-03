package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Connection recovery is independent of account sign-out. */
@Composable
internal fun SautiConnectionState(online: Boolean, onRetry: () -> Unit,
    modifier: Modifier = Modifier, busy: Boolean = false, compact: Boolean = false) {
    val title = if (online) "We're having trouble connecting" else "You're offline"
    val detail = if (online) "Please try again in a moment. Your sign-in is saved."
        else if (compact) "Reconnect to see the latest updates."
        else "Check your Wi-Fi or mobile data. We'll reconnect when you're back online."
    if (compact) {
        Row(modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SautiIcon(Icons.Rounded.WifiOff, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onRetry, enabled = !busy) { Text("Try again") }
        }
        return
    }
    Column(modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(Modifier.size(88.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(80.dp).background(MaterialTheme.colorScheme.primary.copy(alpha = .08f), CircleShape),
                contentAlignment = Alignment.Center) {
                SautiIcon(if (online) Icons.Rounded.CloudOff else Icons.Rounded.WifiOff, null,
                    Modifier.size(36.dp), tint = MaterialTheme.colorScheme.primary)
            }
            Text("😕", fontSize = 25.sp, modifier = Modifier.align(Alignment.BottomEnd))
        }
        Text(title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center)
        Button(onClick = onRetry, enabled = !busy, shape = RoundedCornerShape(24.dp),
            contentPadding = PaddingValues(horizontal = 28.dp, vertical = 10.dp)) {
            Text(if (busy) "Connecting…" else "Try again")
        }
    }
}
