package com.sautilink.nativeapp.feature.collaboration

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class NativeCollaborationIdentityTest {
    private val primary=JSONObject("""{"id":"primary","username":"ester","display_name":"Esther","is_verified":true,"verification_badge_type":"team","avatar_key":"avatar"}""")
    @Test fun pendingInvitationNeverAddsTheInvitedNameToPublishedAttribution(){
        val post=JSONObject("""{"author_id":"primary","collaboration":[{"status":"pending","collaborator_id":"second","collaborator":{"username":"dukuduku"}}]}""")
        assertTrue(parseCollaborationCreators(post,primary).isEmpty())
    }
    @Test fun acceptedCreatorsRetainTheirIndividualBadgesAndOwnership(){
        val post=JSONObject("""{"author_id":"primary","collaboration":[{"status":"accepted","collaborator_id":"second","collaborator":{"id":"second","username":"dukuduku","display_name":"Dukuduku","is_verified":true,"verification_badge_type":"standard"}}]}""")
        val names=parseCollaborationCreators(post,primary)
        assertEquals(listOf("ester","dukuduku"),names.map{it.handle})
        assertEquals(listOf("team","standard"),names.map{it.badgeType})
        assertEquals(listOf(true,false),names.map{it.primary})
        assertEquals("ester & dukuduku",visibleCollaborationHandles(names))
    }
    @Test fun blockedPrimaryIsMaskedWithoutTurningCoauthorIntoOwner(){
        val post=JSONObject("""{"author_id":"primary","collaboration":[{"status":"accepted","collaborator_id":"second","collaborator":{"username":"dukuduku","display_name":"Dukuduku","is_verified":true}}]}""")
        val names=parseCollaborationCreators(post,null)
        assertEquals("dukuduku",names.first().handle)
        assertFalse(names.first().primary)
        assertTrue(names.last().primary)
        assertEquals(NativePostCreator(primary=true,masked=true),names.last())
        assertEquals("dukuduku",visibleCollaborationHandles(names))
    }
    @Test fun serverMaskedProjectionCannotSmuggleAHiddenIdentityThroughFields(){
        val post=JSONObject("""{"creators":[{"username":"ester","display_name":"Esther","primary":true},{"masked":true,"id":"secret","username":"secret_handle","display_name":"Secret","avatar_key":"secret","is_verified":true}]}""")
        val hidden=parseCollaborationCreators(post,primary).last()
        assertEquals("SautiLink member 2",hidden.name)
        assertEquals("",hidden.id);assertEquals("",hidden.handle)
        assertFalse(hidden.hasAvatar);assertFalse(hidden.verified)
    }
}
