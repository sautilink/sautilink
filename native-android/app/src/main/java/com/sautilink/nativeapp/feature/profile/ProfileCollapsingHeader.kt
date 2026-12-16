package com.sautilink.nativeapp.feature.profile

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge

/** Cover pixels are drawn twice from one GPU recording; no second image read or bitmap capture. */
@Composable
internal fun ProfileCollapsingHeader(scroll: LazyListState, profile: NativeProfile, posts: Int?,
    cover: GraphicsLayer, back: @Composable () -> Unit, more: @Composable () -> Unit) {
    val offset by remember(scroll) { derivedStateOf {
        if (scroll.firstVisibleItemIndex == 0) scroll.firstVisibleItemScrollOffset.toFloat() else Float.MAX_VALUE
    } }
    val density = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxWidth().height(64.dp).testTag("profile-sticky-header")) {
        val coverHeight = constraints.maxWidth / PROFILE_COVER_ASPECT
        val blurFraction = (offset / with(density) { 64.dp.toPx() }).coerceIn(0f, 1f)
        val titleVisible = offset > coverHeight + with(density) { 16.dp.toPx() }
        val titleAlpha by animateFloatAsState(if (titleVisible) 1f else 0f, tween(150), label = "profile-header-title")
        Box(Modifier.matchParentSize().clipToBounds().graphicsLayer { alpha = blurFraction }) {
            Box(Modifier.matchParentSize().blur(18.dp).drawWithContent {
                translate(top = -(coverHeight - size.height).coerceAtLeast(0f) / 2f) { drawLayer(cover) }
            })
            Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = .48f)))
        }
        Row(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            back()
            Column(Modifier.weight(1f).padding(horizontal = 8.dp).graphicsLayer { alpha = titleAlpha }
                .then(if (!titleVisible) Modifier.clearAndSetSemantics {} else Modifier)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(profile.displayName, Modifier.weight(1f, fill = false), color = Color.White,
                        fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    SautiVerificationBadge(profile.verified, profile.badgeType, profile.displayName,
                        size = 12.dp, interactive = false, onDarkSurface = true,
                        modifier = Modifier.clearAndSetSemantics { contentDescription = "Verified account" })
                }
                if (posts != null) Text("${java.text.NumberFormat.getIntegerInstance().format(posts)} ${if (posts == 1) "post" else "posts"}",
                    color = Color.White.copy(alpha = .75f), fontSize = 11.sp, lineHeight = 15.sp)
            }
            more()
        }
    }
}
