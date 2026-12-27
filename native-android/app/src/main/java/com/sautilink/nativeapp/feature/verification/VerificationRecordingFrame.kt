package com.sautilink.nativeapp.feature.verification

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@Composable
internal fun rememberVerificationRecordingProgress(startedAt: Long, completed: Boolean): State<Float> {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(startedAt, completed) {
        when {
            completed -> progress.snapTo(1f)
            startedAt > 0 -> { progress.snapTo(0f); progress.animateTo(1f, tween(VERIFICATION_SELFIE_MAX_DURATION_MS.toInt(), easing = LinearEasing)) }
            else -> progress.snapTo(0f)
        }
    }
    return progress.asState()
}

@Composable
internal fun VerificationRecordingFrame(progress: () -> Float, modifier: Modifier = Modifier) {
    Canvas(modifier.semantics {
        contentDescription = "Recording progress"
        progressBarRangeInfo = ProgressBarRangeInfo(progress().coerceIn(0f, 1f), 0f..1f)
    }.drawWithCache {
        val width = 3.dp.toPx()
        val inset = width / 2
        val left = inset; val top = inset; val right = size.width - inset; val bottom = size.height - inset
        val radius = minOf(16.dp.toPx() - inset, (right - left) / 2, (bottom - top) / 2).coerceAtLeast(0f)
        val frame = Path().apply {
            moveTo(size.width / 2, top); lineTo(right - radius, top)
            arcTo(Rect(right - 2 * radius, top, right, top + 2 * radius), -90f, 90f, false)
            lineTo(right, bottom - radius)
            arcTo(Rect(right - 2 * radius, bottom - 2 * radius, right, bottom), 0f, 90f, false)
            lineTo(left + radius, bottom)
            arcTo(Rect(left, bottom - 2 * radius, left + 2 * radius, bottom), 90f, 90f, false)
            lineTo(left, top + radius)
            arcTo(Rect(left, top, left + 2 * radius, top + 2 * radius), 180f, 90f, false)
            lineTo(size.width / 2, top); close()
        }
        val measure = PathMeasure().apply { setPath(frame, false) }
        val segment = Path()
        val gradient = Brush.sweepGradient(listOf(Color(0xFFFD3B45), Color(0xFFFE682C), Color(0xFFFD3B45)), Offset(size.width / 2, size.height / 2))
        onDrawBehind {
            drawPath(frame, Color.White.copy(alpha = .2f), style = Stroke(width))
            segment.reset()
            val value = progress().coerceIn(0f, 1f)
            if (value > 0f) {
                measure.getSegment(0f, measure.length * value, segment, true)
                drawPath(segment, gradient, style = Stroke(width, cap = StrokeCap.Round))
            }
        }
    }) {}
}
