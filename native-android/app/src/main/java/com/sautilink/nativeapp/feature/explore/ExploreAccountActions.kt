package com.sautilink.nativeapp.feature.explore

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.components.SautiActionButtonHeight
import com.sautilink.nativeapp.ui.components.SautiActionButtonShape
import com.sautilink.nativeapp.ui.theme.SautiColors

@Composable
private fun blueAccountActionColors() = ButtonDefaults.outlinedButtonColors(
    containerColor = SautiColors.Blue, contentColor = Color.White,
    disabledContainerColor = SautiColors.Blue.copy(alpha = .65f),
    disabledContentColor = Color.White.copy(alpha = .9f))

@Composable
internal fun ExploreAccountActions(state: ExploreFollowState, enabled: Boolean,
    onProfile: () -> Unit, onFollow: () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        itemVerticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = onProfile, enabled = enabled, colors = blueAccountActionColors(),
            shape = SautiActionButtonShape, border = null,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
            modifier = Modifier.height(SautiActionButtonHeight).widthIn(min = 96.dp)) {
            Text("View profile", style = MaterialTheme.typography.labelLarge, maxLines = 1,
                overflow = TextOverflow.Ellipsis)
        }
        ExploreFollowButton(state, enabled, onFollow)
    }
}

@Composable
internal fun ExploreFollowButton(state: ExploreFollowState, enabled: Boolean = true, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, enabled = enabled && !state.pending &&
        (state.following != null || state.readFailed), colors = blueAccountActionColors(),
        shape = SautiActionButtonShape, border = null,
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
        modifier = Modifier.height(SautiActionButtonHeight).widthIn(min = 96.dp)) {
        if (state.following == null && !state.readFailed) CircularProgressIndicator(
            Modifier.size(14.dp), color = Color.White, strokeWidth = 1.5.dp)
        else Text(when { state.readFailed -> "Retry"; state.following == true -> "Following"; else -> "Follow" },
            style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
