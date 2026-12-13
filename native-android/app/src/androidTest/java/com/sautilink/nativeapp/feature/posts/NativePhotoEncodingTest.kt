package com.sautilink.nativeapp.feature.posts

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class NativePhotoEncodingTest {
    @Test fun fittingPhotosKeepExactPixelsAndDimensionsInsteadOfAnotherLossyJpegPass() {
        val source = Bitmap.createBitmap(384, 256, Bitmap.Config.ARGB_8888)
        for (y in 0 until source.height) for (x in 0 until source.width)
            source.setPixel(x, y, android.graphics.Color.rgb(x % 256, y, (x * 7 + y * 3) % 256))
        val file = File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "photo-quality-test.webp")
        try {
            val type = encodePostPhoto(source, file, 5L * 1024 * 1024)
            assertTrue(type in setOf("image/webp", "image/png"))
            val decoded = BitmapFactory.decodeFile(file.absolutePath)
            assertEquals(source.width, decoded.width); assertEquals(source.height, decoded.height)
            // WebP may discard an unused alpha channel; compare actual pixels,
            // rather than Bitmap.sameAs() which also compares alpha metadata.
            val expected = IntArray(source.width * source.height)
            val actual = IntArray(expected.size)
            source.getPixels(expected, 0, source.width, 0, 0, source.width, source.height)
            decoded.getPixels(actual, 0, decoded.width, 0, 0, decoded.width, decoded.height)
            assertArrayEquals("A fitting photo should keep its pixels", expected, actual)
            assertFalse(source.isRecycled)
            decoded.recycle()
        } finally { source.recycle(); file.delete() }
    }
}
