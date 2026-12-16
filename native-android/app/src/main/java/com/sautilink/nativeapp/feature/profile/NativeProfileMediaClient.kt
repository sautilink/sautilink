package com.sautilink.nativeapp.feature.profile

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.content.Context
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.auth.SautiBackend
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit

/** Uses the same R2-backed owner-authenticated Worker API as SautiLink Web. */
internal class NativeProfileMediaClient(private val auth: StagingAuthClient) {
    private val http = OkHttpClient.Builder().callTimeout(60, TimeUnit.SECONDS).build()

    private suspend fun api(
        route: String,
        method: String = "GET",
        content: okhttp3.RequestBody? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        if (auth.backend != SautiBackend.PRODUCTION) {
            throw AuthRequestException("Profile editing is available on production only.")
        }
        val token = auth.accessTokenForStagingRead()
        val base = auth.backend.siteOrigin.trimEnd('/')
        val request = Request.Builder().url(base + route)
            .header("Authorization", "Bearer $token")
            .header("Cache-Control", "no-store")
            .apply { if (method == "POST" && content != null) post(content) else get() }
            .build()
        try {
            http.newCall(request).execute().use { response ->
                val parsed = runCatching {
                    JSONObject(response.body?.string().orEmpty().take(12_000))
                }.getOrNull()
                if (!response.isSuccessful || parsed?.optBoolean("ok") != true) {
                    val msg = parsed?.optJSONObject("error")?.optString("message")
                    throw AuthRequestException(
                        msg?.takeIf { it.isNotBlank() }
                            ?: "Profile media service returned HTTP ${response.code}.")
                }
                parsed.optJSONObject("data") ?: JSONObject()
            }
        } catch (e: CancellationException) { throw e }
        catch (e: AuthRequestException) { throw e }
        catch (_: Exception) {
            throw AuthRequestException("Profile media request failed. Check your connection.")
        }
    }

    suspend fun isReady(): Boolean =
        api("/api/profile-media/status").optBoolean("ready")

    suspend fun upload(slot: String, jpeg: ByteArray) {
        require(slot in setOf("avatar", "header"))
        val limit = if (slot == "avatar") 5 * 1024 * 1024 else 8 * 1024 * 1024
        if (jpeg.isEmpty() || jpeg.size > limit)
            throw AuthRequestException("The cropped image is too large. Try another photo.")
        if (!isReady()) throw AuthRequestException("Profile media storage is unavailable.")
        val multipart = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("slot", slot)
            .addFormDataPart("file", "sautilink-${slot}.jpg",
                jpeg.toRequestBody("image/jpeg".toMediaType()))
            .build()
        // Do not report success until the Worker confirms the persisted slot and dimensions.
        val confirmed = api("/api/profile-media/upload", "POST", multipart)
        if (confirmed.optString("slot") != slot ||
            confirmed.optInt("width") <= 0 || confirmed.optInt("height") <= 0) {
            throw AuthRequestException("Photo update could not be confirmed. Refresh your profile.")
        }
        com.sautilink.nativeapp.feature.home.AuthorizedImageContinuity.clearProfiles(auth)
    }

    suspend fun remove(slot: String) {
        require(slot in setOf("avatar", "header"))
        api("/api/profile-media/remove", "POST",
            JSONObject().put("slot", slot).toString()
                .toRequestBody("application/json; charset=utf-8".toMediaType()))
        com.sautilink.nativeapp.feature.home.AuthorizedImageContinuity.clearProfiles(auth)
    }
}

/** Sampled decode keeps huge gallery/camera photos from exhausting Android memory. */
internal suspend fun decodeProfileCropSource(context: Context, uri: Uri): Bitmap =
    withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val sourceSize = resolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
        if (sourceSize > 64L * 1024 * 1024)
            throw AuthRequestException("Choose an image smaller than 64 MB.")
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        // With inJustDecodeBounds, BitmapFactory.decodeStream intentionally returns
        // a null Bitmap even for valid images. Validate the input stream, not its
        // return value; actual dimensions are checked below.
        val boundsStream = resolver.openInputStream(uri)
            ?: throw AuthRequestException("Cannot open the selected image. Try downloading it to your device.")
        boundsStream.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth < 20 || bounds.outHeight < 20 ||
            bounds.outWidth > 16_000 || bounds.outHeight > 16_000)
            throw AuthRequestException("This image has unsupported dimensions.")
        var sample = 1
        while (bounds.outWidth / sample > 2400 || bounds.outHeight / sample > 2400) sample *= 2
        val decoded = resolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null,
                BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 })
        } ?: throw AuthRequestException("Unable to decode selected photo.")
        // Respect camera/gallery EXIF orientation before opening the crop screen.
        val orientation = runCatching {
            resolver.openInputStream(uri)?.use {
                android.media.ExifInterface(it).getAttributeInt(
                    android.media.ExifInterface.TAG_ORIENTATION,
                    android.media.ExifInterface.ORIENTATION_NORMAL)
            } ?: android.media.ExifInterface.ORIENTATION_NORMAL
        }.getOrDefault(android.media.ExifInterface.ORIENTATION_NORMAL)
        val matrix = android.graphics.Matrix()
        when (orientation) {
            android.media.ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            android.media.ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            android.media.ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
            android.media.ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
            android.media.ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        }
        if (!matrix.isIdentity) {
            val turned = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
            if (turned !== decoded) decoded.recycle()
            turned
        } else decoded
    }

/** Shared rect drives both preview and exported pixels (WYSIWYG crop). */
internal fun profileCropSourceRect(
    bitmap: Bitmap, slot: String, zoom: Float, panX: Float, panY: Float
): android.graphics.Rect {
    val aspect = if (slot == "avatar") 1f else PROFILE_COVER_ASPECT
    val cropW = minOf(bitmap.width.toFloat(), bitmap.height * aspect) / zoom.coerceIn(1f, 3f)
    val cropH = cropW / aspect
    val centerX = bitmap.width / 2f + panX.coerceIn(-1f, 1f) * (bitmap.width - cropW) / 2f
    val centerY = bitmap.height / 2f + panY.coerceIn(-1f, 1f) * (bitmap.height - cropH) / 2f
    val left = (centerX - cropW / 2f).coerceIn(0f, bitmap.width - cropW)
    val top = (centerY - cropH / 2f).coerceIn(0f, bitmap.height - cropH)
    return android.graphics.Rect(left.toInt(), top.toInt(),
        (left + cropW).toInt().coerceAtMost(bitmap.width),
        (top + cropH).toInt().coerceAtMost(bitmap.height))
}

internal fun croppedProfileJpeg(bitmap: Bitmap, slot: String, zoom: Float, panX: Float, panY: Float): ByteArray {
    val width = if (slot == "avatar") 1000 else PROFILE_COVER_WIDTH
    val height = if (slot == "avatar") 1000 else PROFILE_COVER_HEIGHT
    val src = profileCropSourceRect(bitmap, slot, zoom, panX, panY)
    val output = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = android.graphics.Canvas(output)
    canvas.drawBitmap(bitmap, src, android.graphics.RectF(0f, 0f, width.toFloat(), height.toFloat()),
        android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG or
            android.graphics.Paint.FILTER_BITMAP_FLAG))
    val stream = ByteArrayOutputStream()
    try {
        if (!output.compress(Bitmap.CompressFormat.JPEG, 88, stream))
            throw AuthRequestException("Could not prepare your cropped image.")
        return stream.toByteArray()
    } finally { output.recycle() }
}
