package com.sautilink.nativeapp.feature.posts

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu
import com.sautilink.nativeapp.ui.components.SautiIcon

@Composable
internal fun ComposerActionButton(label: String, icon: ImageVector, modifier: Modifier = Modifier,
    enabled: Boolean = true, onClick: () -> Unit) {
    OutlinedButton(onClick = onClick, enabled = enabled, modifier = modifier.height(44.dp),
        shape = RoundedCornerShape(13.dp), contentPadding = PaddingValues(horizontal = 10.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface)) {
        SautiIcon(icon, null, Modifier.size(18.dp))
        Spacer(Modifier.width(7.dp))
        Text(label, fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium,
            maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
internal fun ComposerChoice(label: String, value: String, options: List<Pair<String,String>>, selected: String,
    enabled: Boolean, modifier: Modifier = Modifier, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedButton(onClick = { expanded = true }, enabled = enabled,
            modifier = Modifier.fillMaxWidth().height(46.dp).semantics { contentDescription = "$label: $value" },
            shape = RoundedCornerShape(13.dp), contentPadding = PaddingValues(horizontal = 12.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.Center) {
                Text(label, fontSize = 12.sp, lineHeight = 15.sp, fontWeight = FontWeight.Medium)
                Text(value, fontSize = 10.sp, lineHeight = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            SautiIcon(Icons.Rounded.KeyboardArrowDown, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        SautiGlassDropdownMenu(expanded, { expanded = false }, modifier = Modifier.widthIn(min = 160.dp),
            blurBackdrop = false, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
            options.forEach { (key, title) ->
                DropdownMenuItem(text = { Text(title, fontSize = 13.sp) },
                    trailingIcon = { if (selected == key) SautiIcon(Icons.Rounded.Check, null, Modifier.size(17.dp), tint = MaterialTheme.colorScheme.primary) },
                    onClick = { expanded = false; onSelect(key) }, modifier = Modifier.height(42.dp))
            }
        }
    }
}
