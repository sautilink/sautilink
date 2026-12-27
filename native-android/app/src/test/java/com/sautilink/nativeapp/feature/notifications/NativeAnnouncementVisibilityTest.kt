package com.sautilink.nativeapp.feature.notifications

import org.junit.Assert.*
import org.junit.Test

class NativeAnnouncementVisibilityTest {
    private fun notice(events:Set<String>,mandatory:Boolean=false)=NativeAnnouncement(
        "recipient","Title","Body","","/notifications",true,true,true,mandatory,Long.MAX_VALUE,events,"en")
    @Test fun readNoticeCannotAutomaticallyReturnAsBannerOrPopupInNewSession(){
        val restored=notice(setOf("received","opened","read"))
        assertFalse(restored.automaticallyVisible)
        assertTrue(restored.inbox)
    }
    @Test fun mandatoryRequiresAcknowledgementRatherThanRead(){
        assertTrue(notice(setOf("read"),true).automaticallyVisible)
        assertFalse(notice(setOf("acknowledged"),true).automaticallyVisible)
        assertFalse(notice(setOf("dismissed")).automaticallyVisible)
    }
    @Test fun aVersionedPolicyRequiresAcceptanceEvenAfterReadOrDecline(){
        val policy=notice(setOf("read","acknowledged"),true).copy(policy=AnnouncementPolicy("privacy","v2","block_until_accepted"))
        assertTrue(policy.automaticallyVisible)
        assertTrue(policy.copy(decision="declined").automaticallyVisible)
        assertFalse(policy.copy(decision="accepted").automaticallyVisible)
        assertTrue(policy.copy(policy=AnnouncementPolicy("privacy","v3","block_until_accepted")).automaticallyVisible)
    }
    @Test fun inlineLinksRemainPlainTextExceptForValidatedDestinations(){
        val body="Hello <script> learn more."
        val parts=announcementTextParts(body,listOf(AnnouncementInlineLink("learn more","https://sautilink.com/privacy")))
        assertEquals(body,parts.joinToString(""){it.text})
        assertEquals("https://sautilink.com/privacy",parts.single{it.destination!=null}.destination)
        for(value in listOf("javascript:evil","http://example.com","https://user:pass@example.com","https://127.0.0.1/","https://example.com:8443/","//evil.test"))assertNull(safeAnnouncementDestination(value))
    }
}
