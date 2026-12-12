package com.sautilink.nativeapp.feature.videos

import android.graphics.Bitmap
import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.home.StagingFeedPost

internal data class ShortsFeedContext(val posts: List<StagingFeedPost>, val likes: Map<String,Boolean>,
    val saves: Map<String,Boolean>, val reposts: Map<String,Boolean>, val follows: Map<String,Boolean>)
internal val LocalShortsFeedContext=staticCompositionLocalOf<ShortsFeedContext?> { null }
internal val LocalNativeShortsSession=staticCompositionLocalOf<NativeShortsSession?> { null }
internal data class NativeShortsEntry(val id:String, val owner:String, val posts:List<StagingFeedPost>,
    val mediaId:String, val position:Long, val poster:Bitmap?, val follows:Map<String,Boolean>, val playback:HomeShortsPlayback? = null)

/** In-memory presentation only. Media authorization still goes through the normal client. */
internal class NativeShortsSession(val owner:String?, val actions:ShortsReactionController, private val navigate:()->Unit) {
    companion object {
        @Volatile var testObserver:((NativeShortsSession)->Unit)?=null
        @Volatile var seekObserver:((Long)->Unit)?=null
    }
    var entry by mutableStateOf<NativeShortsEntry?>(null);private set
    val positions=mutableMapOf<String,Long>()
    val displayGeometry = com.sautilink.nativeapp.feature.home.NativeVideoDisplayGeometry()
    private var pendingPlayback:HomeShortsPlayback?=null
    private var homePlayback: HomeShortsPlayback? = null
    fun offerHomePlayback(playback: HomeShortsPlayback) {
        if (homePlayback !== playback) homePlayback?.close()
        homePlayback = playback
    }
    fun peekHomePlayback(auth: com.sautilink.nativeapp.feature.auth.StagingAuthClient, mediaId: String): HomeShortsPlayback? =
        homePlayback?.takeIf { it.mediaId == mediaId }?.forHome(auth, owner)
    private var returnedRead: Pair<String, com.sautilink.nativeapp.ui.components.NativePlaybackRead>? = null
    fun offerReturnRead(mediaId: String, read: com.sautilink.nativeapp.ui.components.NativePlaybackRead?) {
        returnedRead?.second?.source?.bootstrap?.clear()
        returnedRead = read?.takeIf { owner != null && it.ownerId == owner && it.source?.mediaId == mediaId }?.let { mediaId to it }
        com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(mediaId,
            if (returnedRead != null) com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_READ_CACHED
            else com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_READ_MISS)
    }
    fun readForReturn(mediaId: String, origin: String): com.sautilink.nativeapp.ui.components.NativePlaybackRead? {
        val match = returnedRead?.takeIf { it.first == mediaId && it.second.ownerId == owner } ?: return null
        // Composition may restart before applying, or the same video may occur
        // in a repost too. Reading must not consume the only return snapshot.
        // Each mounted renderer gets independent single-use bootstrap bytes.
        val copy = com.sautilink.nativeapp.ui.components.nativePlaybackReturnSnapshot(match.second,
            owner ?: return null, mediaId, origin, System.currentTimeMillis())
        com.sautilink.nativeapp.ui.components.NativeVideoStartupProbe.mark(mediaId,
            if (copy != null) com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_READ_ADOPTED
            else com.sautilink.nativeapp.ui.components.NativeVideoStartupStage.RETURN_READ_MISS)
        return copy
    }
    fun offerPlayback(playback:HomeShortsPlayback) {pendingPlayback?.close();pendingPlayback=playback}
    fun close() {
        displayGeometry.clear()
        pendingPlayback?.close();pendingPlayback=null;entry?.playback?.close()
        homePlayback?.close(); homePlayback=null
        entry?.playback?.read?.returnBootstrap?.clear()
        returnedRead?.second?.source?.bootstrap?.clear(); returnedRead?.second?.returnBootstrap?.clear(); returnedRead=null
    }

    fun open(post:StagingFeedPost, mediaId:String, position:Long, poster:Bitmap?, feed:ShortsFeedContext) {
        val account=owner ?: return
        if(post.media.none { it.id==mediaId && it.kind=="video" } || feed.posts.none {it.id==post.id}) return
        val posts=(listOf(post)+feed.posts).distinctBy {it.id}.take(60)
        posts.take(6).forEach { row ->
            actions.seed(row.id,"like",feed.likes[row.id],row.likes)
            actions.seed(row.id,"save",feed.saves[row.id],0)
            actions.seed(row.id,"repost",feed.reposts[row.id],row.reposts)
        }
        val playback=pendingPlayback?.takeIf {it.owner==account && it.mediaId==mediaId}
        if(pendingPlayback!==playback) pendingPlayback?.close()
        pendingPlayback=null
        if (entry?.playback !== playback) entry?.playback?.close()
        entry=NativeShortsEntry(java.util.UUID.randomUUID().toString(),account,posts,mediaId,
            position.coerceAtLeast(0),poster,feed.follows,playback)
        positions[mediaId]=position.coerceAtLeast(0)
        navigate()
    }
}
