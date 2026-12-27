package com.sautilink.nativeapp.feature.verification

import android.content.Context
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

internal const val VERIFICATION_SELFIE_MAX_BYTES = 25L * 1024 * 1024

internal fun newVerificationSelfie(context: Context): File {
    val directory = File(context.cacheDir, "verification-camera").apply { mkdirs() }
    directory.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000L }?.forEach { it.delete() }
    return File(directory, "${UUID.randomUUID()}.mp4")
}

internal suspend fun uploadVerificationSelfie(auth: StagingAuthClient, file: File, owner: String, key: String, onProgress: (Float) -> Unit = {}) {
    require(file.length() in 1..VERIFICATION_SELFIE_MAX_BYTES) { "Record a video selfie of up to 5 seconds and 25 MB." }
    val token = auth.accessTokenForStagingRead()
    fun checkOwner() { if (auth.account?.id != owner) throw kotlinx.coroutines.CancellationException("The signed-in account changed.") }
    checkOwner()
    withContext(Dispatchers.IO) {
        VerificationSelfieUploader().upload(auth.restOrigin.substringBefore("/rest/"), token, auth.publicKeyForRead(), file, owner, key, onProgress, ::checkOwner)
    }
}
