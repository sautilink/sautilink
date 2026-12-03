package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.Canvas
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import com.sautilink.nativeapp.R

@Composable
internal fun SautiWordmark(modifier: Modifier = Modifier, onDarkBackground: Boolean? = null) {
    val white = onDarkBackground ?: (MaterialTheme.colorScheme.surface.luminance() < .5f)
    val original = if (white) {
        R.drawable.sautilink_wordmark_white
    } else {
        R.drawable.sautilink_wordmark_black
    }
    val artwork = if (white) R.raw.sautilink_wordmark_xmas_white else R.raw.sautilink_wordmark_xmas_dark
    val resources = LocalContext.current.resources
    // Keep the supplied PNGs unchanged. Decode only their visible artwork rather
    // than allocating the large transparent export canvas on every brand surface.
    val bitmap = remember(resources, artwork) {
        runCatching {
            resources.openRawResource(artwork).use { input ->
                @Suppress("DEPRECATION")
                val decoder = requireNotNull(android.graphics.BitmapRegionDecoder.newInstance(input, false))
                try {
                    requireNotNull(decoder.decodeRegion(android.graphics.Rect(1126, 775, 2112, 977),
                        android.graphics.BitmapFactory.Options().apply { inPreferredConfig = android.graphics.Bitmap.Config.ARGB_8888 }))
                        .asImageBitmap()
                } finally { decoder.recycle() }
            }
        }.getOrNull()
    }
    if (bitmap == null) {
        Image(painterResource(original), contentDescription = "SautiLink", modifier = modifier)
        return
    }
    Canvas(modifier.semantics { contentDescription = "SautiLink" }) {
        // Align the supplied text to the previous 437x89 wordmark's 425x77 ink
        // bounds. The hat may extend into spare header space without moving the
        // text, changing its size, or adding padding to callers' existing slots.
        val fit = minOf(size.width / 437f, size.height / 89f)
        val artworkScale = 425f / 907f
        withTransform({
            translate((size.width - 437f * fit) / 2f, (size.height - 89f * fit) / 2f)
            scale(fit, fit, pivot = Offset.Zero)
            translate(6f - 2f * artworkScale, 44.5f - 108.5f * artworkScale)
            scale(artworkScale, artworkScale, pivot = Offset.Zero)
        }) {
            drawImage(bitmap, srcOffset = IntOffset.Zero, srcSize = IntSize(bitmap.width, bitmap.height),
                dstOffset = IntOffset.Zero, dstSize = IntSize(bitmap.width, bitmap.height), filterQuality = FilterQuality.High)
        }
    }
}
