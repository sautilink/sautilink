package com.sautilink.nativeapp.ui.components

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import com.sautilink.nativeapp.ui.text.DisplayNamePolicy

/** A null slot reserves no counter space while the name is comfortably below the limit. */
internal fun displayNameLimitHint(value: String): (@Composable () -> Unit)? {
    val hint = DisplayNamePolicy.notice(value) ?: return null
    return { Text(hint, style = MaterialTheme.typography.bodySmall,
        color = if (DisplayNamePolicy.length(value) > DisplayNamePolicy.MAX) MaterialTheme.colorScheme.error
            else MaterialTheme.colorScheme.onSurfaceVariant) }
}
