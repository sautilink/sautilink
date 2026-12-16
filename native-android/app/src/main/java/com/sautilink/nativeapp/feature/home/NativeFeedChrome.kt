package com.sautilink.nativeapp.feature.home

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private enum class FeedChromeSlot { Header, Body }

/** Header translation never resizes the list or changes its scroll anchor.
 * Initial header space is ordinary, fixed scrollable content padding. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeFeedChrome(overlayHeader: Boolean, hidden: Boolean, scrollState: LazyListState,
    header: @Composable () -> Unit, content: @Composable (PaddingValues, Dp) -> Unit) {
    if (!overlayHeader) {
        Scaffold(containerColor = MaterialTheme.colorScheme.surface,
            contentWindowInsets = WindowInsets(0,0,0,0), topBar = header) { content(it,0.dp) }
        return
    }
    val progress = animateFloatAsState(if (hidden) 1f else 0f,
        tween(if (hidden) 260 else 340, easing = FastOutSlowInEasing), label = "Home header slide")
    val surface = MaterialTheme.colorScheme.surface
    SubcomposeLayout(Modifier.fillMaxSize().background(surface).clipToBounds()) { constraints ->
        val head = subcompose(FeedChromeSlot.Header) {
            Box(Modifier.fillMaxWidth().graphicsLayer {
                // At the very top, never reveal empty padding above the first post.
                val room = if (scrollState.firstVisibleItemIndex == 0 && size.height > 0f)
                    (scrollState.firstVisibleItemScrollOffset / size.height).coerceIn(0f,1f) else 1f
                translationY = -size.height * minOf(progress.value,room)
            }.background(surface).pointerInput(Unit) { detectTapGestures(onTap = {}) }) { header() }
        }.map { it.measure(constraints.copy(minHeight = 0)) }
        val headerHeight = head.maxOfOrNull { it.height } ?: 0
        val body = subcompose(FeedChromeSlot.Body) { content(PaddingValues(),headerHeight.toDp()) }
            .map { it.measure(constraints) }
        layout(constraints.maxWidth,constraints.maxHeight) {
            body.forEach { it.placeRelative(0,0) }
            head.forEach { it.placeRelative(0,0) }
        }
    }
}
