package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp

/** Shared Back/More navigation chrome, including photographic and video headers. */
@Composable
internal fun SautiHeaderAction(icon: ImageVector, description: String, onClick: () -> Unit,
    modifier: Modifier = Modifier, enabled: Boolean = true, large: Boolean = false,
    overlay: Boolean = large, tint: Color? = null) {
    val interaction = remember { MutableInteractionSource() }
    // Keep a comfortable touch target without making toolbar chrome dominate its title.
    // Shorts deliberately retains its existing 48dp overlay treatment.
    Box(modifier.size(48.dp).testTag("header-action:$description")
        .clickable(interactionSource = interaction, indication = null, role = Role.Button,
            enabled = enabled, onClick = onClick), contentAlignment = Alignment.Center) {
        Box(Modifier.size(if (large) 48.dp else 34.dp).testTag("header-artwork:$description").sautiActionFeedback(interaction)
            .then(if (overlay) Modifier.clip(CircleShape).background(Color.Black.copy(alpha = .62f)) else Modifier),
            contentAlignment = Alignment.Center) {
            val ink = tint ?: if (overlay) Color.White else com.sautilink.nativeapp.ui.theme.sautiChromeInk()
            SautiIcon(icon, description, Modifier.size(if (large) 24.dp else if (overlay) 20.dp else 22.dp),
                tint = ink.copy(alpha = if (enabled) 1f else .5f))
        }
    }
}
