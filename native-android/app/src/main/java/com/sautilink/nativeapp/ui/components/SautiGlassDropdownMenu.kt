package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** One readable glass treatment for anchored action menus. Opening keeps the underlying
 * screen mounted; no screenshot, media reload, or navigation is involved. */
@Composable
internal fun SautiGlassDropdownMenu(expanded: Boolean, onDismissRequest: () -> Unit,
    modifier: Modifier = Modifier, offset: DpOffset = DpOffset.Zero,
    blurBackdrop: Boolean = true,
    containerColor: Color? = null,
    content: @Composable ColumnScope.() -> Unit) {
    SautiGlassBackdrop(active = expanded && blurBackdrop)
    val dark = MaterialTheme.colorScheme.background.luminance() < .35f
    DropdownMenu(expanded = expanded, onDismissRequest = onDismissRequest,
        modifier = modifier, offset = offset, shape = RoundedCornerShape(20.dp),
        containerColor = containerColor ?: sautiGlassContainerColor(), tonalElevation = 0.dp, shadowElevation = 8.dp,
        border = BorderStroke(.8.dp, Color.White.copy(alpha = if (dark) .17f else .9f))) {
        if (blurBackdrop) SautiGlassWindowBlur()
        ProvideTextStyle(MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, lineHeight = 18.sp)) {
            content()
        }
    }
}
