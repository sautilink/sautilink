package com.sautilink.nativeapp.feature.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp

/** One ratio for the full-width header, crop preview and exported cover pixels. */
internal const val PROFILE_COVER_WIDTH = 1500
internal const val PROFILE_COVER_HEIGHT = 500
internal const val PROFILE_COVER_ASPECT = PROFILE_COVER_WIDTH.toFloat() / PROFILE_COVER_HEIGHT

/** Full-width 3:1 cover; avatar overlaps the photograph without rounding its edges. */
@Composable
internal fun ProfileCoverHeader(cover: @Composable BoxScope.() -> Unit,
    avatar: @Composable () -> Unit, back: @Composable () -> Unit, more: @Composable () -> Unit,
    coverModifier: Modifier = Modifier) {
    Box(Modifier.fillMaxWidth().testTag("profile-cover-header")) {
        Column {
            Box(Modifier.fillMaxWidth().aspectRatio(PROFILE_COVER_ASPECT).testTag("profile-cover")
                .background(MaterialTheme.colorScheme.primaryContainer).then(coverModifier), content = cover)
            Spacer(Modifier.height(47.dp))
        }
        Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically) { back(); more() }
        Surface(shape = CircleShape, color = MaterialTheme.colorScheme.background,
            modifier = Modifier.align(Alignment.BottomStart).padding(start = 14.dp)) {
            Box(Modifier.padding(4.dp)) { avatar() }
        }
    }
}
