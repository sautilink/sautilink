package com.sautilink.nativeapp.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.North
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.ui.theme.SautiColors

@Composable
internal fun CreatePostFloatingButton(onCreate: () -> Unit, expanded: Boolean = false,
    onAnchor: (Rect) -> Unit = {}) {
    val rotation by animateFloatAsState(if (expanded) 45f else 0f, tween(220), label = "Create rotation")
    FloatingActionButton(onClick = onCreate, shape = CircleShape,
        containerColor = Color.Transparent, contentColor = Color.White,
        modifier = Modifier.size(48.dp).onGloballyPositioned { onAnchor(it.boundsInWindow()) },
        elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 6.dp, pressedElevation = 10.dp)) {
        Box(Modifier.fillMaxSize().background(Brush.linearGradient(
            listOf(SautiColors.LogoOrange, SautiColors.LogoPink)), CircleShape), contentAlignment = Alignment.Center) {
            SautiIcon(Icons.Rounded.Add, if (expanded) "Close creation options" else "Create a post",
                Modifier.size(24.dp).graphicsLayer { rotationZ = rotation })
        }
    }
}

/** One measured row keeps the new action level with the unchanged composer FAB. */
@Composable
internal fun HomePostFloatingActions(showTop: Boolean, onTop: () -> Unit, onCreate: () -> Unit,
    expanded: Boolean = false, onAnchor: (Rect) -> Unit = {}) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            HomeTopButton(showTop, onTop)
        }
        CreatePostFloatingButton(onCreate, expanded, onAnchor)
    }
}

@Composable
private fun HomeTopButton(showTop: Boolean, onTop: () -> Unit) {
            AnimatedVisibility(visible = showTop, enter = fadeIn(tween(180)) + scaleIn(tween(180), initialScale = .86f),
                exit = fadeOut(tween(180)) + scaleOut(tween(180), targetScale = .86f)) {
                Surface(onClick = onTop, shape = CircleShape, shadowElevation = 4.dp,
                    color = MaterialTheme.colorScheme.surface, contentColor = MaterialTheme.colorScheme.onSurface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = .6f)),
                    modifier = Modifier.size(48.dp).testTag("home-return-to-top")) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Rounded.North, "Back to top", Modifier.size(24.dp))
                    }
                }
            }
}
