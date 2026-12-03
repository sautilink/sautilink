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

/** Full-width 16:9 cover; avatar overlaps the cover without rounding/cropping its edges. */
@Composable
internal fun ProfileCoverHeader(cover: @Composable BoxScope.() -> Unit,
    avatar: @Composable () -> Unit, back: @Composable () -> Unit, more: @Composable () -> Unit) {
    Box(Modifier.fillMaxWidth().testTag("profile-cover-header")) {
        Column {
            Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).testTag("profile-cover")
                .background(MaterialTheme.colorScheme.primaryContainer), content = cover)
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
