package com.sautilink.nativeapp.feature.videos

import android.graphics.Bitmap
import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.home.StagingFeedPost

internal data class ShortsFeedContext(val posts: List<StagingFeedPost>, val likes: Map<String,Boolean>,
    val saves: Map<String,Boolean>, val reposts: Map<String,Boolean>, val follows: Map<String,Boolean>, val recommendations: Boolean = false)
internal val LocalShortsFeedContext=staticCompositionLocalOf<ShortsFeedContext?> { null }
internal val LocalNativeShortsSession=staticCompositionLocalOf<NativeShortsSession?> { null }
internal val LocalInlinePlaybackDestination=staticCompositionLocalOf<String?> { null }
internal fun feedPlaybackRetirementKey(ids: Collection<String>, priority: List<String>): String? =
    ids.firstOrNull { it !in priority } ?: priority.asReversed().firstOrNull { it in ids } ?: ids.firstOrNull()
internal data class NativeShortsEntry(val id:String, val owner:String, val posts:List<StagingFeedPost>,
    val mediaId:String, val position:Long, val poster:Bitmap?, val follows:Map<String,Boolean>, val playback:HomeShortsPlayback? = null, val recommendations: Boolean = false)

/** In-memory presentation only. Media authorization still goes through the normal client. */
internal class NativeShortsSession(val owner:String?, val actions:ShortsReactionController, private val navigate:()->Unit) {
    val descriptors = com.sautilink.nativeapp.ui.components.NativePlaybackDescriptorWindow(owner)
    companion object {
        @Volatile var testObserver:((NativeShortsSession)->Unit)?=null
        @Volatile var seekObserver:((Long)->Unit)?=null
    }
    var entry by mutableStateOf<NativeShortsEntry?>(null);private set
    val positions: MutableMap<String, Long> = object : LinkedHashMap<String, Long>(128, .75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Long>?) = size > 1024
    }
    private var closed = false
    private data class RecentPost(val post: StagingFeedPost, val savedAt: Long)
    private val recentPosts = LinkedHashMap<String, RecentPost>(32, .75f, true)
    fun rememberPost(post: StagingFeedPost, now: Long = android.os.SystemClock.elapsedRealtime()) {
        if (closed) return
        recentPosts[post.id] = RecentPost(post, now)
        while (recentPosts.size > 64) recentPosts.remove(recentPosts.keys.first())
    }
    fun recentPost(id: String, now: Long = android.os.SystemClock.elapsedRealtime()): StagingFeedPost? {
        if (closed) return null
        val cached = recentPosts[id] ?: return null
        if (now < cached.savedAt || now - cached.savedAt > 300_000L) { recentPosts.remove(id); return null }
        return cached.post
    }
    fun forgetPost(id: String) { recentPosts.remove(id) }
    private val feedPlayers = linkedMapOf<String, HomeShortsPlayback>()
    private var destination: String? = null
    private var previousDestination: String? = null
    private val feedAnchors = linkedMapOf<String, String>()
    fun presentDestination(value: String) {
        if (destination != value) { previousDestination = destination; destination = value }
    }
    fun recordFeedAnchor(surface: String?, mediaId: String) {
        if (closed || surface == null || surface != destination) return
        feedAnchors.remove(surface); feedAnchors[surface] = mediaId
        while (feedAnchors.size > 12) feedAnchors.remove(feedAnchors.keys.first())
    }
    private val frames = com.sautilink.nativeapp.feature.home.SessionImagePreviewCache<Bitmap>(8 * 1024 * 1024,
        { it.byteCount }, 300_000L, maxEntries = 12)
    private val frameScope = java.util.UUID.randomUUID().toString()
    private val frameStamp = frames.activate(frameScope)
    fun recentFrame(mediaId: String): Bitmap? = if (closed) null else frames.get(frameScope, frameStamp, mediaId, android.os.SystemClock.elapsedRealtime())
    fun rememberFrame(mediaId: String, bitmap: Bitmap) {
        if (!closed) frames.put(frameScope, frameStamp, mediaId, bitmap, android.os.SystemClock.elapsedRealtime())
    }
    fun retainFeedPlayback(playback: HomeShortsPlayback, maximum: Int) {
        if (closed || playback.owner != owner) { playback.close(); return }
        feedPlayers.remove(playback.mediaId)?.takeUnless { it === playback }?.close()
        feedPlayers[playback.mediaId] = playback
        feedPlayers.entries.removeAll { it.value.closed }
        // Keep the incoming reading anchor and the screen being visited from.
        // Profile scrolling must not retire Home's prepared decoder in favour
        // of two older Profile clips. The decoder count is still only one/two.
        val priority = listOfNotNull(feedAnchors[destination], feedAnchors[previousDestination]).distinct()
        while (feedPlayers.size > maximum.coerceIn(1, 2)) {
            val retire = feedPlaybackRetirementKey(feedPlayers.keys, priority) ?: break
            feedPlayers.remove(retire)?.close()
        }
    }
    fun feedRead(mediaId: String, origin: String): com.sautilink.nativeapp.ui.components.NativePlaybackRead? =
        feedPlayers[mediaId]?.takeUnless { it.closed }?.let {
            com.sautilink.nativeapp.ui.components.nativePlaybackReturnSnapshot(it.read, owner ?: return null,
                mediaId, origin, System.currentTimeMillis())
        }
    fun takeFeedPlayback(auth: com.sautilink.nativeapp.feature.auth.StagingAuthClient,
        mediaId: String, token: String): HomeShortsPlayback? {
        val candidate = feedPlayers.remove(mediaId) ?: return null
        if (candidate.forHome(auth, owner) == null || !candidate.matchesToken(token)) { candidate.close(); return null }
        return candidate
    }
    fun confirmHomePlayback(playback: HomeShortsPlayback) {
        if (homePlayback === playback) homePlayback = null
    }
    fun releaseFeedPlayers() { feedPlayers.values.toList().forEach { it.close() }; feedPlayers.clear() }
    val tabPreparation = NativeShortsTabPreparation()
    val displayGeometry = com.sautilink.nativeapp.feature.home.NativeVideoDisplayGeometry()
    private var pendingPlayback:HomeShortsPlayback?=null
    private var homePlayback: HomeShortsPlayback? = null
    fun offerHomePlayback(playback: HomeShortsPlayback) {
        if (homePlayback !== playback) homePlayback?.close()
        homePlayback = playback
    }
    fun peekHomePlayback(auth: com.sautilink.nativeapp.feature.auth.StagingAuthClient, mediaId: String): HomeShortsPlayback? =
        homePlayback?.takeIf { it.mediaId == mediaId }?.forHome(auth, owner)
    fun takeHomePlayback(auth: com.sautilink.nativeapp.feature.auth.StagingAuthClient,
        mediaId: String, token: String): HomeShortsPlayback? {
        val candidate = homePlayback?.takeIf { it.mediaId == mediaId } ?: return null
        homePlayback = null
        if (candidate.forHome(auth, owner) == null || !candidate.matchesToken(token)) { candidate.close(); return null }
        return candidate
    }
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
        descriptors.close()
        closed = true; recentPosts.clear(); frames.activate(null); positions.clear(); releaseFeedPlayers(); feedAnchors.clear()
        displayGeometry.clear(); tabPreparation.clear()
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
            position.coerceAtLeast(0),poster,feed.follows,playback,feed.recommendations)
        if (poster != null) rememberFrame(mediaId, poster)
        positions[mediaId]=position.coerceAtLeast(0)
        navigate()
    }
}
