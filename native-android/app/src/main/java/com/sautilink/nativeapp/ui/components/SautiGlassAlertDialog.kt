package com.sautilink.nativeapp.ui.components

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.RenderEffect
import android.graphics.Shader
import android.os.Build
import android.view.View
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont
import java.util.WeakHashMap

/** A separate dialog window stays sharp while the activity behind it is blurred.
 * No screenshots of profiles or private conversations are captured or retained. */
@Composable
internal fun SautiGlassAlertDialog(
    onDismissRequest: () -> Unit,
    confirmButton: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    dismissButton: (@Composable () -> Unit)? = null,
    title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null,
) {
    SautiGlassBackdrop()
    val dark = MaterialTheme.colorScheme.background.luminance() < .35f
    val shape = RoundedCornerShape(28.dp)
    // Older Android versions keep an opaque, readable surface when GPU blur is unavailable.
    val alpha = if (Build.VERSION.SDK_INT >= 31) .86f else 1f
    AlertDialog(
        onDismissRequest = onDismissRequest,
        confirmButton = { SautiGlassWindowBlur(); confirmButton() },
        dismissButton = dismissButton,
        title = title?.let { content -> {
            ProvideTextStyle(MaterialTheme.typography.titleLarge.copy(
                fontFamily = SautiCategoryHeaderFont, fontWeight = FontWeight.Black,
                fontSize = 22.sp, lineHeight = 28.sp), content)
        } },
        text = text,
        modifier = modifier.border(1.dp,
            if (dark) Color.White.copy(alpha = .16f) else Color.White.copy(alpha = .85f), shape),
        shape = shape,
        containerColor = (if (dark) Color(0xFF24272C) else Color(0xFFF9FBFF)).copy(alpha = alpha),
        titleContentColor = MaterialTheme.colorScheme.onSurface,
        textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        tonalElevation = 0.dp,
    )
}

/** Resolve the actual presenting window, including a composer sheet's own dialog.
 * Popup/dialog content lives in a separate window and is never blurred with its backdrop. */
@Composable
internal fun SautiGlassBackdrop(active: Boolean = true) {
    val activity = LocalContext.current.glassActivity()?.findViewById<View>(android.R.id.content)
    val root = LocalView.current.rootView
    val backdrop = root.findViewById<View>(android.R.id.content) ?: root
    DisposableEffect(activity, backdrop, active) {
        val targets = listOfNotNull(activity, backdrop).distinct()
        if (active) targets.forEach(GlassDialogBackdrop::acquire)
        onDispose { if (active) targets.forEach(GlassDialogBackdrop::release) }
    }
}

@Composable
internal fun sautiGlassContainerColor(): Color {
    val dark = MaterialTheme.colorScheme.background.luminance() < .35f
    return (if (dark) Color(0xFF24272C) else Color(0xFFF9FBFF))
        .copy(alpha = if (Build.VERSION.SDK_INT >= 31) .86f else 1f)
}

private fun Context.glassActivity(): Activity? {
    var candidate = this
    while (candidate is ContextWrapper) {
        if (candidate is Activity) return candidate
        val base = candidate.baseContext
        if (base === candidate) break
        candidate = base
    }
    return candidate as? Activity
}

/** Main-thread leases also handle overlapping dialogs without clearing another one's blur. */
internal object GlassDialogBackdrop {
    private val leases = WeakHashMap<View, Int>()
    fun acquire(view: View) {
        val count = leases[view] ?: 0
        leases[view] = count + 1
        if (count == 0 && Build.VERSION.SDK_INT >= 31) {
            val radius = 12f * view.resources.displayMetrics.density
            view.setRenderEffect(RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP))
        }
    }
    fun release(view: View) {
        val count = leases[view] ?: return
        if (count > 1) leases[view] = count - 1 else {
            leases.remove(view)
            if (Build.VERSION.SDK_INT >= 31) view.setRenderEffect(null)
        }
    }
    internal fun activeLeases(view: View): Int = leases[view] ?: 0
}
