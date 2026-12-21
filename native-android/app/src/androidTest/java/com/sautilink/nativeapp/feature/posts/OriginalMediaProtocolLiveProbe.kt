package com.sautilink.nativeapp.feature.posts

import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.auth.AuthRequestException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Deliberately rejected publication: proves the native header reaches live recovery, without creating a post. */
class OriginalMediaProtocolLiveProbe {
    @Test fun nativeMediaCreateUsesTheNewProtocolAndRejectsChangedExistingIntent() = runBlocking {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val args = InstrumentationRegistry.getArguments()
        assumeTrue(args.getString("live_atomic_media") == "true")
        val requestId = requireNotNull(args.getString("existing_request"))
        // This is an owned old post's request key, confirmed not to be a media ID.
        // The new recovery path rejects the mismatched intent before any create/attach.
        require(Regex("^[0-9a-f-]{36}$").matches(requestId))
        val context = instrumentation.targetContext
        val auth = (context.applicationContext as SautiLinkApplication).productionAuth
        withContext(Dispatchers.Main) { auth.restoreSession() }
        val expectedOwner = args.getString("expected_owner") ?: "038bc7d6-de4f-4f1f-b424-2c41f72cb8e5"
        require(expectedOwner in setOf("038bc7d6-de4f-4f1f-b424-2c41f72cb8e5", "df49663b-3b0e-4d2f-b6b8-14892f878492"))
        assertEquals("Use only the authorized owned QA account", expectedOwner, auth.account?.id)
        try {
            NativePostsClient(auth).create("Read-only atomic media protocol check",
                media = listOf(NativeReadyMedia(requestId, "image")))
            fail("Mismatched existing publication must never create or confirm a new post")
        } catch (error: AuthRequestException) {
            assertEquals(409, error.httpStatus)
            assertTrue("Live Worker must acknowledge the new exact-recovery path",
                error.message.orEmpty().contains("already used with different post details"))
        }
        val proof = JSONObject().put("native_atomic_protocol_verified", true).put("expected_status", 409)
            .put("result", "existing_request_mismatch_rejected_before_create").put("posts_created", 0)
        context.openFileOutput("original-media-protocol-proof.json", 0).use { it.write(proof.toString(2).toByteArray(Charsets.UTF_8)) }
        instrumentation.sendStatus(0, android.os.Bundle().apply { putString("atomicMediaProtocol", proof.toString()) })
    }
}
