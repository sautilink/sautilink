package com.sautilink.nativeapp.ui.components

import android.os.Build
import android.view.View
import android.view.WindowManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider

/** Optional compositor blur covers separate video surfaces too, on supporting devices.
 * Android may disable it at runtime; the readable glass surface and view blur remain.
 * Only this popup/dialog window is touched. No video surface or player is replaced. */
@Composable
internal fun SautiGlassWindowBlur() {
    val view = LocalView.current
    val manager = LocalContext.current.getSystemService(WindowManager::class.java)
    DisposableEffect(view, manager) {
        if (Build.VERSION.SDK_INT < 31 || manager == null) return@DisposableEffect onDispose {}
        val root = view.rootView
        val window = generateSequence(view as View?) { it.parent as? View }
            .filterIsInstance<DialogWindowProvider>().firstOrNull()?.window
        var savedFlags: Int? = null
        var savedRadius = 0
        fun applyBlur() {
            val params = window?.attributes ?: root.layoutParams as? WindowManager.LayoutParams ?: return
            if (savedFlags == null) { savedFlags = params.flags; savedRadius = params.blurBehindRadius }
            params.flags = params.flags or WindowManager.LayoutParams.FLAG_BLUR_BEHIND
            params.blurBehindRadius = (12f * view.resources.displayMetrics.density).toInt()
            try {
                if (window != null) window.attributes = params
                else if (root.isAttachedToWindow) manager.updateViewLayout(root, params)
            } catch (_: IllegalArgumentException) { /* Popup was detached during dismissal. */ }
        }
        val listener = object : View.OnAttachStateChangeListener {
            override fun onViewAttachedToWindow(v: View) = applyBlur()
            override fun onViewDetachedFromWindow(v: View) = Unit
        }
        root.addOnAttachStateChangeListener(listener)
        if (root.isAttachedToWindow) applyBlur()
        onDispose {
            root.removeOnAttachStateChangeListener(listener)
            savedFlags?.let { flags ->
                val params = window?.attributes ?: root.layoutParams as? WindowManager.LayoutParams
                if (params != null) {
                    // Restore only the blur bit, preserving focus/IME changes made while open.
                    params.flags = (params.flags and WindowManager.LayoutParams.FLAG_BLUR_BEHIND.inv()) or
                        (flags and WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                    params.blurBehindRadius = savedRadius
                    try {
                        if (window != null) window.attributes = params
                        else if (root.isAttachedToWindow) manager.updateViewLayout(root, params)
                    } catch (_: IllegalArgumentException) { /* Removed popup has no lingering window. */ }
                }
            }
        }
    }
}
