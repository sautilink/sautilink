package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Shared grouped rows for Menu and Settings; touch targets stay generous. */
@Composable
internal fun SautiPreferenceCard(content: @Composable ColumnScope.() -> Unit) {
    Surface(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(.75.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = .42f)),
        shadowElevation = .5.dp) {
        Column(Modifier.fillMaxWidth(), content = content)
    }
}

@Composable
internal fun SautiPreferenceHeading(title: String) {
    Text(title, Modifier.padding(start = 4.dp, top = 20.dp, bottom = 8.dp),
        style = MaterialTheme.typography.titleSmall,
        fontFamily = com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont, fontWeight = FontWeight.Black,
        color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
internal fun SautiPreferenceDivider() {
    HorizontalDivider(Modifier.padding(start = 48.dp, end = 14.dp), thickness = .5.dp,
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .35f))
}

@Composable
internal fun SautiPreferenceChevron(modifier: Modifier = Modifier) {
    val ink = MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier.size(16.dp)) {
        val stroke = 1.45.dp.toPx()
        drawLine(ink, Offset(size.width * .38f, size.height * .25f),
            Offset(size.width * .63f, size.height * .5f), stroke, StrokeCap.Round)
        drawLine(ink, Offset(size.width * .63f, size.height * .5f),
            Offset(size.width * .38f, size.height * .75f), stroke, StrokeCap.Round)
    }
}

@Composable
internal fun SautiPreferenceRow(title: String, icon: ImageVector, value: String? = null,
    enabled: Boolean = true, onClick: () -> Unit) {
    Surface(onClick = onClick, enabled = enabled, color = MaterialTheme.colorScheme.surface) {
        Row(Modifier.fillMaxWidth().heightIn(min = 54.dp).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SautiIcon(icon, null, Modifier.size(21.dp), tint = MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 1f else .4f))
            Text(title, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 1f else .5f))
            if (value != null) Text(value, style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            SautiPreferenceChevron()
        }
    }
}
