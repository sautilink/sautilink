package com.sautilink.nativeapp.ui.components

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.EditNote
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.*

/** The popup owns outside taps, so dismissing it cannot activate a feed item. */
@Composable
internal fun HomeCreationMenu(expanded: Boolean, anchor: Rect?, onDismiss: () -> Unit,
    onPost: () -> Unit, onStory: () -> Unit) {
    val visible = remember { MutableTransitionState(false) }
    visible.targetState = expanded
    if (anchor == null || (!visible.currentState && !visible.targetState)) return
    val position = remember {
        object : PopupPositionProvider {
            override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize,
                layoutDirection: LayoutDirection, popupContentSize: IntSize) = IntOffset.Zero
        }
    }
    Popup(popupPositionProvider = position, onDismissRequest = onDismiss,
        properties = PopupProperties(focusable = true, clippingEnabled = false)) {
        val density = LocalDensity.current
        val scrim by animateFloatAsState(if (expanded) .10f else 0f, tween(180), label = "Create scrim")
        BoxWithConstraints(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().testTag("creation-menu-outside")
                .background(Color.Black.copy(alpha = scrim))
                .clickable(remember { MutableInteractionSource() }, indication = null, onClick = onDismiss))
            val width = minOf(210.dp, maxWidth - 32.dp)
            val height = 112.dp
            val right = with(density) { anchor.right.toDp() }
            val top = with(density) { anchor.top.toDp() }
            val x = (right - width).coerceIn(16.dp, maxOf(16.dp, maxWidth - width - 16.dp))
            val y = (top - height - 12.dp).coerceIn(16.dp, maxOf(16.dp, maxHeight - height - 16.dp))
            Box(Modifier.offset(x, y)) {
                AnimatedVisibility(visibleState = visible,
                    enter = fadeIn(tween(160)) + scaleIn(tween(240, easing = FastOutSlowInEasing),
                        initialScale = .15f, transformOrigin = TransformOrigin(1f, 1f)) +
                        slideInVertically(tween(240, easing = FastOutSlowInEasing)) { it / 2 },
                    exit = fadeOut(tween(170)) + scaleOut(tween(210, easing = FastOutSlowInEasing),
                        targetScale = .15f, transformOrigin = TransformOrigin(1f, 1f)) +
                        slideOutVertically(tween(210, easing = FastOutSlowInEasing)) { it / 2 }) {
                    Column(Modifier.width(width), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        CreationChoice("Create Post", Icons.Rounded.EditNote) { onDismiss(); onPost() }
                        CreationChoice("Create Story", Icons.Rounded.AddPhotoAlternate) { onDismiss(); onStory() }
                    }
                }
            }
            // Keep the visual anchor and close target in exactly the FAB's measured position.
            Box(Modifier.offset(with(density) { anchor.left.toDp() }, top)) {
                CreatePostFloatingButton(onDismiss, expanded = expanded)
            }
        }
    }
}

@Composable
private fun CreationChoice(label: String, icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit) {
    Surface(onClick = onClick, shape = RoundedCornerShape(16.dp), shadowElevation = 5.dp,
        color = MaterialTheme.colorScheme.surface, contentColor = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag(label)) {
        Row(Modifier.padding(horizontal = 17.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SautiIcon(icon, null, Modifier.size(22.dp))
            Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        }
    }
}
