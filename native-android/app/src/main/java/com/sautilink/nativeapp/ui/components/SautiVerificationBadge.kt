package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.res.painterResource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.R

/** Original artwork with server-supplied status/type. Inline author names share a compact
 * 14dp badge; large profile headings can explicitly opt into a larger size. */
@Composable
fun SautiVerificationBadge(
    verified: Boolean,
    badgeType: String,
    displayName: String,
    modifier: Modifier = Modifier,
    size: Dp = 14.dp,
    profileOwner: Boolean = false,
    interactive: Boolean = false,
    onDarkSurface: Boolean? = null,
    onClick: (() -> Unit)? = null,
) {
    if (!verified) return
    val team = badgeType == "team"
    val dark = onDarkSurface ?: (MaterialTheme.colorScheme.background.luminance() < 0.5f)
    val art = if (team) R.drawable.sauti_badge_team else if (dark)
        R.drawable.sauti_badge_standard_dark else R.drawable.sauti_badge_standard_light
    val label = if (team) "Verified brand or entity profile" else "Verified account"
    var showInfo by rememberSaveable { mutableStateOf(false) }
    val target = modifier.size(size).then(if (interactive)
        Modifier.clickable(onClickLabel = "About this verified profile") { showInfo = true }
        else if (onClick != null) Modifier.clickable(onClickLabel = "Open profile", onClick = onClick)
        else Modifier)
    Image(painter = painterResource(art), contentDescription = label, modifier = target)
    val info = verificationBadgeCopy(team, profileOwner, displayName)
    if (showInfo) SautiGlassAlertDialog(
        onDismissRequest = { showInfo = false },
        title = { Text(info.title) },
        text = { Text(info.description) },
        confirmButton = { TextButton(onClick = { showInfo = false }) { Text("Close") } },
    )
}
