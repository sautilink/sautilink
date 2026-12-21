package com.sautilink.nativeapp.feature.collaboration

import org.json.JSONArray
import org.json.JSONObject

data class NativePostCreator(val id:String="",val handle:String="",val name:String="SautiLink member 2",
    val verified:Boolean=false,val badgeType:String="standard",val hasAvatar:Boolean=false,
    val primary:Boolean=false,val masked:Boolean=false)

internal val collaborationHandle=Regex("[a-z0-9][a-z0-9._]{2,29}")
private fun JSONObject.clean(key:String)=optString(key).takeUnless {it.isBlank()||it=="null"}.orEmpty()

/** Existing profile/media projections already apply the viewer's Block and availability RLS. */
internal fun parseCollaborationCreators(post:JSONObject,primaryProfile:JSONObject?):List<NativePostCreator> {
    post.optJSONArray("creators")?.takeIf {it.length()==2}?.let {array ->
        return normalizeCreators((0 until 2).map {index ->
            val row=array.optJSONObject(index)?:JSONObject()
            if(row.optBoolean("masked")) NativePostCreator(primary=row.optBoolean("primary"),masked=true)
            else creator(row.clean("id"),row,row.optBoolean("primary"))
        })
    }
    val record=post.optJSONArray("collaboration")?.let {rows ->
        (0 until rows.length()).mapNotNull {rows.optJSONObject(it)}.firstOrNull {it.optString("status")=="accepted"}
    }?:return emptyList()
    val first=creator(post.clean("author_id"),primaryProfile,true)
    val second=creator(record.clean("collaborator_id"),record.optJSONObject("collaborator"),false)
    return normalizeCreators(listOf(first,second))
}
private fun creator(id:String,row:JSONObject?,primary:Boolean):NativePostCreator {
    val handle=row?.clean("username").orEmpty()
    if(!collaborationHandle.matches(handle))return NativePostCreator(primary=primary,masked=true)
    return NativePostCreator(id,handle,row?.clean("display_name").orEmpty().ifBlank {handle},
        row?.optBoolean("is_verified")==true,row?.clean("verification_badge_type").orEmpty().ifBlank {"standard"},
        row?.clean("avatar_key")?.isNotEmpty()==true,primary,false)
}
internal fun normalizeCreators(creators:List<NativePostCreator>):List<NativePostCreator> = creators.take(2)
    .map {if(it.masked)NativePostCreator(primary=it.primary,masked=true) else it}
    .sortedBy {it.masked}

/** Only public, viewer-visible handles are passed to labels/download branding. */
internal fun visibleCollaborationHandles(creators:List<NativePostCreator>):String =
    creators.filterNot {it.masked}.map {it.handle}.filter(collaborationHandle::matches).distinct().joinToString(" & ")

internal data class NativeCollaborationState(val id:String="",val postId:String="",val primaryId:String="",
    val collaboratorId:String="",val status:String="none",val expiresAt:String="",val visibility:String="public",
    val body:String="",val canInvite:Boolean=false) {
    companion object {fun from(row:JSONObject)=NativeCollaborationState(row.clean("id"),row.clean("post_id"),
        row.clean("primary_creator_id"),row.clean("collaborator_id"),row.clean("status").ifBlank {"none"},
        row.clean("expires_at"),row.clean("visibility").ifBlank {"public"},row.clean("body"),row.optBoolean("can_invite"))}
}

internal const val COLLABORATION_SELECT="collaboration:social_post_collaborations!social_post_collaborations_post_id_fkey("+
    "id,status,collaborator_id,collaborator:social_profiles!social_post_collaborations_collaborator_id_fkey("+
    "id,username,display_name,is_verified,verification_badge_type,avatar_key))"

internal fun collaborationDownloadLabel(creators:List<NativePostCreator>,primary:String):String =
    if(creators.size==2)creators.filterNot{it.masked}.map{it.handle}.filter(collaborationHandle::matches).distinct().joinToString(" & @")
    else primary
