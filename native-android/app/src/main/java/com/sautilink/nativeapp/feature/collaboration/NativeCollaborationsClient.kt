package com.sautilink.nativeapp.feature.collaboration

import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.awaitFollowReadBytes
import com.sautilink.nativeapp.feature.home.FollowReadHttpFailure
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.util.concurrent.TimeUnit

/** JSON only; authenticated owner checks and all status transitions live on the server. */
internal class NativeCollaborationsClient(private val auth:StagingAuthClient) {
    private val http=OkHttpClient.Builder().connectTimeout(8,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS)
        .callTimeout(18,TimeUnit.SECONDS).retryOnConnectionFailure(false).build()
    private suspend fun rpc(name:String,payload:JSONObject=JSONObject()):Any? {
        val owner=auth.account?.id?:throw AuthRequestException("Sign in to manage collaborations.")
        val token=auth.accessTokenForStagingRead()
        currentCoroutineContext().ensureActive()
        if(auth.account?.id!=owner)throw CancellationException("Collaboration account changed")
        val request=Request.Builder().url(auth.restOrigin+"rpc/"+name)
            .header("apikey",auth.publicKeyForRead()).header("Authorization","Bearer $token")
            .header("Accept","application/json").header("Cache-Control","no-store")
            .post(payload.toString().toRequestBody("application/json".toMediaType())).build()
        try {
            val bytes=awaitFollowReadBytes(http.newCall(request),32_768)
            currentCoroutineContext().ensureActive()
            if(auth.account?.id!=owner)throw CancellationException("Collaboration account changed")
            return JSONTokener(bytes.toString(Charsets.UTF_8)).nextValue()
        }catch(cancelled:CancellationException){throw cancelled}
        catch(e:FollowReadHttpFailure){throw AuthRequestException(when(e.status){
            401->"Sign in again to manage this collaboration."
            403->"This collaboration is unavailable or the invitation has changed."
            429->"Please wait before trying again."
            else->"Couldn't update the collaboration. Refresh its status before trying again."
        },e.status)}
        catch(e:Exception){throw AuthRequestException("Couldn't connect. Refresh the invitation to check its current status.")}
    }
    suspend fun enabled():Boolean {
        val owner=auth.account?.id ?: return false
        val enabled=(rpc("collaboration_capabilities_v1") as? JSONObject)?.optBoolean("enabled")==true
        if(auth.account?.id==owner) NativeCollaborationCapabilities.remember(auth,enabled)
        return enabled
    }
    suspend fun search(query:String):List<NativePostCreator> {
        val rows=rpc("collaboration_search_v1",JSONObject().put("p_query",query.trim().take(30))) as? JSONArray?:JSONArray()
        return (0 until rows.length()).mapNotNull {rows.optJSONObject(it)}.map {row->NativePostCreator(
            row.optString("id"),row.optString("username"),row.optString("display_name").ifBlank {row.optString("username")},
            row.optBoolean("is_verified"),row.optString("verification_badge_type","standard"),
            row.optString("avatar_key").let {it.isNotBlank()&&it!="null"})}
    }
    suspend fun state(postId:String?=null,inviteId:String?=null):NativeCollaborationState = NativeCollaborationState.from(
        rpc("collaboration_state_v1",JSONObject().put("p_post",postId?:JSONObject.NULL).put("p_invite",inviteId?:JSONObject.NULL)) as? JSONObject?:JSONObject())
    suspend fun respond(inviteId:String,action:String):NativeCollaborationState {
        require(action in setOf("accept","decline","cancel","leave","remove"))
        val value=rpc("collaboration_respond_v1",JSONObject().put("p_invite",inviteId).put("p_action",action)) as? JSONObject?:JSONObject()
        NativeCollaborationChanges.changed(auth)
        return NativeCollaborationState.from(value)
    }
    suspend fun invite(postId:String,creatorId:String){
        rpc("collaboration_invite_v1",JSONObject().put("p_post",postId).put("p_invitee",creatorId))
        NativeCollaborationChanges.changed(auth)
    }
}

/** UI metadata refresh signal only. No decoder, stream descriptor or replay cache invalidation. */
internal object NativeCollaborationChanges {
    val revisions=MutableStateFlow<Map<String,Long>>(emptyMap())
    val blockedHandles=MutableStateFlow<Map<String,Set<String>>>(emptyMap())
    fun blockChanged(auth:StagingAuthClient,handle:String,blocked:Boolean){
        val key=key(auth)
        blockedHandles.update{old->(old+(key to if(blocked)old[key].orEmpty()+handle else old[key].orEmpty()-handle))
            .entries.toList().takeLast(4).associate{it.toPair()}}
        changed(auth)
    }
    fun key(auth:StagingAuthClient)="${auth.backend.id}:${auth.account?.id}"
    fun changed(auth:StagingAuthClient){val key=key(auth);revisions.update {old->
        (old+ (key to ((old[key]?:0L)+1L))).entries.toList().takeLast(4).associate {it.toPair()}
    }}
}

/** UI-only account-scoped eligibility cache; every new composer revalidates server access. */
internal object NativeCollaborationCapabilities {
    private val known=MutableStateFlow<Map<String,Boolean>>(emptyMap())
    fun cached(auth:StagingAuthClient):Boolean?=known.value[NativeCollaborationChanges.key(auth)]
    fun remember(auth:StagingAuthClient,enabled:Boolean) {
        val key=NativeCollaborationChanges.key(auth)
        known.update { (it+(key to enabled)).entries.toList().takeLast(4).associate { row->row.toPair() } }
    }
}
