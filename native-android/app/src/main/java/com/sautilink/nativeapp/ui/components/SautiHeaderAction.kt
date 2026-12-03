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
import androidx.compose.ui.unit.dp

/** Shared Back/More navigation chrome, including photographic and video headers. */
@Composable
internal fun SautiHeaderAction(icon: ImageVector, description: String, onClick: () -> Unit,
    modifier: Modifier = Modifier, enabled: Boolean = true) {
    val interaction = remember { MutableInteractionSource() }
    Box(modifier.size(48.dp).clip(CircleShape).background(Color.Black.copy(alpha = .62f))
        .clickable(interactionSource = interaction, indication = null, role = Role.Button,
            enabled = enabled, onClick = onClick), contentAlignment = Alignment.Center) {
        SautiIcon(icon, description, Modifier.size(24.dp).sautiActionFeedback(interaction),
            tint = Color.White.copy(alpha = if (enabled) 1f else .5f))
    }
}
