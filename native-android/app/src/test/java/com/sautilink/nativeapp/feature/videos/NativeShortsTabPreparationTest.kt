package com.sautilink.nativeapp.feature.videos

import com.sautilink.nativeapp.ui.components.*
import org.json.JSONObject
import java.util.Base64
import org.junit.Assert.*
import org.junit.Test

class NativeShortsTabPreparationTest {
 private val owner="11111111-1111-4111-8111-111111111111"
 private val id="00000000-0000-4000-8000-000000000001"
 private val origin="https://sautilink.com"
 private val now=1_792_540_000_000L
 private fun ready(window:NativeShortsTabPreparation)=window.forMedia(id).apply {
  ownerId=owner
  bearer="header."+Base64.getUrlEncoder().withoutPadding().encodeToString(JSONObject().put("exp",(now+3_600_000)/1000).toString().toByteArray())+".signature"
  source=NativeVideoSource(id,"$origin/api/sauti-media/$id/hls/m_example?c=payload.${"a".repeat(43)}",true,now+300_000)
  sourceAttempt=attempt
 }
 @Test fun warmTabReadRetainsOriginalExpiryAndNeverCrossesOwnerOriginOrRecovery() {
  val window=NativeShortsTabPreparation();val original=ready(window)
  val copy=window.snapshot(owner,id,origin,now)!!
  assertNotSame(original,copy);assertEquals(original.source!!.url,copy.source!!.url)
  assertEquals(original.source!!.expiresAtMillis,copy.source!!.expiresAtMillis)
  assertNull(window.snapshot("different",id,origin,now))
  assertNull(window.snapshot(owner,id,"https://test.sautilink.com",now))
  assertNull(window.snapshot(owner,id,origin,now+255_000))
  original.failure=true;assertNull(window.snapshot(owner,id,origin,now))
  original.failure=false;original.retry();assertNull(window.snapshot(owner,id,origin,now))
 }
 @Test fun boundedPreparationEvictsOlderReadsAndCloseClearsTheSession() {
  val window=NativeShortsTabPreparation();val old=ready(window)
  window.forMedia("00000000-0000-4000-8000-000000000002")
  window.forMedia("00000000-0000-4000-8000-000000000003")
  assertNull(window.snapshot(owner,id,origin,now));assertNotSame(old,window.forMedia(id))
  ready(window);window.clear();assertNull(window.snapshot(owner,id,origin,now))
  assertThrows(IllegalArgumentException::class.java) {window.forMedia("wrong/path")}
 }
}
