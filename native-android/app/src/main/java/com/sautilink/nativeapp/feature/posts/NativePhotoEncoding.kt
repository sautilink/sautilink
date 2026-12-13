package com.sautilink.nativeapp.feature.posts

import android.graphics.Bitmap
import android.os.Build
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import java.io.File
import kotlin.math.roundToInt

/** Preserve pixels when they fit. Only large images need high-quality lossy
 * encoding; repeated JPEG-to-JPEG loss and low-quality blanket compression end here.
 * Bitmap encoding also excludes location/camera metadata from the upload. */
internal fun encodePostPhoto(source: Bitmap, file: File, maximumBytes: Long): String {
    fun write(bitmap: Bitmap, format: Bitmap.CompressFormat, quality: Int): Boolean {
        file.outputStream().use { if (!bitmap.compress(format, quality, it)) throw AuthRequestException("Image encoding failed.") }
        return file.length() in 1..maximumBytes
    }
    val lossless = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSLESS else Bitmap.CompressFormat.PNG
    if (write(source, lossless, 100)) return if (Build.VERSION.SDK_INT >= 30) "image/webp" else "image/png"
    val lossy = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
    var current = source
    try {
        while (true) {
            for (quality in listOf(94, 92, 90)) if (write(current, lossy, quality)) return "image/webp"
            if (maxOf(current.width, current.height) <= 1600) break
            val next = Bitmap.createScaledBitmap(current, (current.width * .85f).roundToInt().coerceAtLeast(1),
                (current.height * .85f).roundToInt().coerceAtLeast(1), true)
            if (current !== source) current.recycle()
            current = next
        }
        throw AuthRequestException("This image is still above the upload limit. Choose a smaller image.")
    } finally { if (current !== source) current.recycle() }
}
