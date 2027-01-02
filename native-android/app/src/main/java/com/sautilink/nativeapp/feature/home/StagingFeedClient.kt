package com.sautilink.nativeapp.feature.home

import com.sautilink.nativeapp.feature.auth.AuthRequestException
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import com.sautilink.nativeapp.network.DiagnosticArea
import com.sautilink.nativeapp.network.NativeDiagnosticInterceptor
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/** Environment-isolated, authenticated read-only feed; PostgREST enforces user RLS. */
data class StagingFeedPost(
    val id: String,
    val authorId: String,
    val authorName: String,
    val authorHandle: String,
    val verified: Boolean,
    val badgeType: String,
    val body: String,
    val createdAt: String,
    val likes: Int,
    val comments: Int,
    val reposts: Int,
    val mediaCount: Int,
    val media: List<FeedMedia>,
    val hasAvatar: Boolean,
    val audio: com.sautilink.nativeapp.feature.music.NativeAudioSelection? = null,
    val creators: List<com.sautilink.nativeapp.feature.collaboration.NativePostCreator> = emptyList(),
    val hasCollaboration: Boolean = false
)

data class FeedMedia(val id: String, val kind: String, val position: Int,
    val width: Int = 0, val height: Int = 0, val durationMs: Long = 0L)

data class StagingFeedPage(val posts: List<StagingFeedPost>, val nextOffset: Int, val hasMore: Boolean)

/** Memory-only, account/environment-scoped rows. This never changes server verification. */
internal class StagingFeedCache {
    internal data class ReadStamp(val generation: Long, val verificationRemoval: Long)
    private data class CachedPage(val page: StagingFeedPage, val at: Long, val generation: Long)
    private val lock = Any()
    private val firstPages = mutableMapOf<String, CachedPage>()
    private val generations = mutableMapOf<String, Long>()
    private val verificationRemovals = mutableMapOf<String, Long>()
    internal data class RankingSnapshot(val seed: String, val ids: List<String>? = null)
    private val rankingSnapshots = mutableMapOf<String, RankingSnapshot>()
    private val freshnessTrackers = mutableMapOf<String, FeedNewPostsTracker>()
    fun freshness(backend: String, owner: String, mode: String): FeedNewPostsTracker = synchronized(lock) {
        freshnessTrackers.keys.removeAll { it.startsWith("$backend:") && !it.startsWith(ownerKey(backend, owner)) }
        freshnessTrackers.getOrPut(key(backend, owner, mode)) { FeedNewPostsTracker() }
    }
    fun prependNewPosts(backend: String, owner: String?, mode: String, fresh: List<StagingFeedPost>) = synchronized(lock) {
        if (owner == null) return@synchronized
        val cacheKey = key(backend, owner, mode)
        firstPages[cacheKey]?.let { cached ->
            val merged = mergeNewFeedPosts(cached.page.posts, fresh)
            if (merged.size <= MAX_RETURN_FEED_POSTS)
                firstPages[cacheKey] = cached.copy(page = cached.page.copy(posts = merged))
            else firstPages.remove(cacheKey) // Never retain a truncated page with a skipping offset.
        }
    }
    private fun ownerKey(backend: String, owner: String) = "$backend:$owner:"
    private fun key(backend: String, owner: String, mode: String) = ownerKey(backend, owner) + mode

    /** Stable pointer order for this account's reading session. Only explicit refresh rotates it. */
    fun ranking(backend: String, owner: String, mode: String): RankingSnapshot = synchronized(lock) {
        rankingSnapshots.keys.removeAll { it.startsWith("$backend:") && !it.startsWith(ownerKey(backend, owner)) }
        val cacheKey = key(backend, owner, mode)
        // A timer must never replace a ranking halfway through an offset-paginated read.
        rankingSnapshots.getOrPut(cacheKey) { RankingSnapshot(java.util.UUID.randomUUID().toString()) }
    }
    fun finishRanking(backend: String, owner: String, mode: String, seed: String, ids: List<String>) = synchronized(lock) {
        val cacheKey = key(backend, owner, mode)
        rankingSnapshots[cacheKey]?.takeIf { it.seed == seed }?.let {
            rankingSnapshots[cacheKey] = it.copy(ids = ids.distinct().take(1000))
        }
    }
    fun refreshRanking(backend: String, owner: String?, mode: String) = synchronized(lock) {
        if (owner != null) rankingSnapshots.remove(key(backend, owner, mode))
    }

    fun readStamp(backend: String, owner: String?, mode: String): ReadStamp = synchronized(lock) {
        if (owner == null) ReadStamp(0L, 0L) else ReadStamp(
            generations[key(backend, owner, mode)] ?: 0L,
            verificationRemovals[ownerKey(backend, owner)] ?: 0L)
    }

    fun cached(backend: String, owner: String?, mode: String, maxAgeMs: Long,
        now: Long = System.currentTimeMillis()): StagingFeedPage? = synchronized(lock) {
        if (owner == null) return@synchronized null
        firstPages[key(backend, owner, mode)]?.takeIf { now - it.at <= maxAgeMs }?.page
    }

    fun ageMs(backend: String, owner: String?, mode: String,
        now: Long = System.currentTimeMillis()): Long? = synchronized(lock) {
        if (owner == null) return@synchronized null
        val cacheKey = key(backend, owner, mode)
        firstPages[cacheKey]?.let {
            if (it.generation != (generations[cacheKey] ?: 0L)) Long.MAX_VALUE else now - it.at
        }
    }

    fun invalidateFollowing(backend: String, owner: String?) = synchronized(lock) {
        if (owner == null) return@synchronized
        val cacheKey = key(backend, owner, "following")
        generations[cacheKey] = (generations[cacheKey] ?: 0L) + 1L
    }

    fun invalidateFirstPage(backend: String, owner: String?, mode: String) = synchronized(lock) {
        if (owner == null) return@synchronized
        val cacheKey = key(backend, owner, mode)
        generations[cacheKey] = (generations[cacheKey] ?: 0L) + 1L
    }

    /** An acknowledged post action makes other screens' artwork stale, retaining their rows. */
    fun invalidatePostActions(backend: String, owner: String,
        currentOwner: () -> String?): Boolean = synchronized(lock) {
        if (owner.isBlank() || currentOwner() != owner) return@synchronized false
        listOf("for_you", "following", "short_videos", "saved", "trending").forEach { mode ->
            val cacheKey = key(backend, owner, mode)
            generations[cacheKey] = (generations[cacheKey] ?: 0L) + 1L
        }
        true
    }

    /** Call only after the server confirms this owner's removal. Keep offline rows, force revalidation. */
    fun confirmOwnVerificationRemoved(backend: String, owner: String,
        currentOwner: () -> String?): Boolean = synchronized(lock) {
        if (owner.isBlank() || currentOwner() != owner) return@synchronized false
        val prefix = ownerKey(backend, owner)
        verificationRemovals[prefix] = (verificationRemovals[prefix] ?: 0L) + 1L
        val modes = setOf("for_you", "following", "short_videos", "saved", "trending") +
            firstPages.keys.filter { it.startsWith(prefix) }.map { it.removePrefix(prefix) }
        modes.forEach { mode ->
            val cacheKey = key(backend, owner, mode)
            generations[cacheKey] = (generations[cacheKey] ?: 0L) + 1L
            firstPages[cacheKey]?.let { entry ->
                firstPages[cacheKey] = entry.copy(page = entry.page.copy(posts =
                    entry.page.posts.map { demoteOwnPost(it, owner) }))
            }
        }
        true
    }

    fun clear(backend: String) = synchronized(lock) {
        firstPages.keys.removeAll { it.startsWith("$backend:") }
        rankingSnapshots.keys.removeAll { it.startsWith("$backend:") }
        freshnessTrackers.keys.removeAll { it.startsWith("$backend:") }
    }

    /** The same guard covers rows returned to the UI and rows committed to the cache. */
    fun finishPage(backend: String, owner: String?, mode: String, offset: Int,
        page: StagingFeedPage, stamp: ReadStamp, currentOwner: () -> String?,
        now: Long = System.currentTimeMillis()): StagingFeedPage = synchronized(lock) {
        val result = if (removalOccurred(backend, owner, stamp))
            page.copy(posts = page.posts.map { demoteOwnPost(it, owner!!) }) else page
        if (offset == 0 && owner != null && currentOwner() == owner &&
            stamp.generation == (generations[key(backend, owner, mode)] ?: 0L)) {
            firstPages.keys.removeAll { it.startsWith("$backend:") &&
                !it.startsWith(ownerKey(backend, owner)) }
            firstPages[key(backend, owner, mode)] = CachedPage(result, now, stamp.generation)
        }
        result
    }

    fun finishPost(backend: String, owner: String?, post: StagingFeedPost?,
        stamp: ReadStamp): StagingFeedPost? = synchronized(lock) {
        if (post != null && removalOccurred(backend, owner, stamp)) demoteOwnPost(post, owner!!) else post
    }

    private fun removalOccurred(backend: String, owner: String?, stamp: ReadStamp): Boolean =
        owner != null && stamp.verificationRemoval != (verificationRemovals[ownerKey(backend, owner)] ?: 0L)

    private fun demoteOwnPost(post: StagingFeedPost, owner: String): StagingFeedPost =
        if (post.authorId == owner) post.copy(verified = false, badgeType = "standard") else post
}

class StagingFeedClient(private val auth: StagingAuthClient) {
    private val endpoint = auth.restOrigin
    private val uuid = Regex("^[0-9a-fA-F-]{36}$")
    private val batchSize = 15
    private companion object {
        val cache = StagingFeedCache()
        val shortsFirstPage = Mutex()
        val headReads = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .addInterceptor(NativeDiagnosticInterceptor(DiagnosticArea.FEED))
            .connectTimeout(5, TimeUnit.SECONDS).readTimeout(6, TimeUnit.SECONDS)
            .callTimeout(8, TimeUnit.SECONDS).cache(null).build()
        val detailReads = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .addInterceptor(NativeDiagnosticInterceptor(DiagnosticArea.FEED))
            .connectTimeout(10, TimeUnit.SECONDS).readTimeout(12, TimeUnit.SECONDS)
            .retryOnConnectionFailure(false).cache(null).build()
    }

    /** Private, memory-only first-page cache. Account changes and sign-out invalidate it. */
    fun cached(mode: String, maxAgeMs: Long = 5 * 60_000L): StagingFeedPage? =
        cache.cached(auth.backend.id, auth.account?.id, mode, maxAgeMs)

    fun cacheAgeMs(mode: String): Long? = cache.ageMs(auth.backend.id, auth.account?.id, mode)

    /** A confirmed relationship change makes only this account's Following page stale.
     * Keep recent rows for offline fallback while rejecting older in-flight cache writes. */
    fun invalidateFollowing() = cache.invalidateFollowing(auth.backend.id, auth.account?.id)

    /** Explicit refresh supersedes older first-page work without discarding offline rows. */
    fun beginRefresh(mode: String) {
        cache.invalidateFirstPage(auth.backend.id, auth.account?.id, mode)
        cache.refreshRanking(auth.backend.id, auth.account?.id, mode)
    }

    fun invalidatePostActions(expectedOwner: String): Boolean =
        cache.invalidatePostActions(auth.backend.id, expectedOwner) { auth.account?.id }

    /** One cancellable, bounded GET of at most five pointers. Polling never resolves
     * profiles/media/actions, mutates the first-page cache, or retries a Follow write.
     */
    internal suspend fun readHead(mode: String): List<FeedHeadStamp> {
        val route = feedHeadRoute(mode)
        val owner = auth.account?.id ?: throw AuthRequestException("Sign in to read posts.")
        val token = auth.accessTokenForStagingRead()
        currentCoroutineContext().ensureActive()
        if (auth.account?.id != owner) throw CancellationException("Feed account changed")
        val request = Request.Builder().url(endpoint + route)
            .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
            .header("Accept", "application/json").header("Cache-Control", "no-store").get().build()
        val bytes = awaitFollowReadBytes(headReads.newCall(request), limit = 8_192)
        currentCoroutineContext().ensureActive()
        if (auth.account?.id != owner) throw CancellationException("Feed account changed")
        return parseFeedHead(mode, bytes.toString(Charsets.UTF_8))
    }

    fun confirmOwnVerificationRemoved(ownerId: String): Boolean =
        cache.confirmOwnVerificationRemoved(auth.backend.id, ownerId) { auth.account?.id }

    fun clearCache() = cache.clear(auth.backend.id)

    /** Resolve a notification/deep-link post through the same RLS path as the feed. */
    suspend fun loadOne(postId: String): StagingFeedPost? {
        if (!uuid.matches(postId)) throw AuthRequestException("Invalid post link.")
        val token = auth.accessTokenForStagingRead()
        return withContext(Dispatchers.IO) {
            val owner = auth.account?.id
            val stamp = cache.readStamp(auth.backend.id, owner, "for_you")
            val post = getJsonArray("social_posts?id=eq.$postId&circle_id=is.null&select=id,author_id,body,created_at,like_count,comment_count,repost_count,media_count,audio_selection,has_collaboration,${com.sautilink.nativeapp.feature.collaboration.COLLABORATION_SELECT}&collaboration.status=eq.accepted&limit=1", token)
                .optJSONObject(0) ?: return@withContext null
            val authorId = post.optString("author_id")
            val mediaLimit = com.sautilink.nativeapp.feature.posts.NativePostMediaPolicy.MAX_ATTACHMENTS
            // Both reads depend only on the authorized post row, not on one another.
            val (author, mediaRows) = coroutineScope {
                val authorRead = async { if (uuid.matches(authorId)) getJsonArray(
                    "social_profiles?id=eq.$authorId&select=id,username,display_name,is_verified,verification_badge_type,avatar_key&limit=1", token
                ).optJSONObject(0) else null }
                val mediaRead = async { getJsonArray(
                    "social_post_media?post_id=eq.$postId&upload_status=eq.attached&select=id,media_kind,position,width,height,duration_ms&order=position.asc&limit=$mediaLimit", token) }
                authorRead.await() to mediaRead.await()
            }
            currentCoroutineContext().ensureActive()
            if (auth.account?.id != owner) throw CancellationException("Feed account changed")
            val handle = author?.optString("username").orEmpty()
            val media = (0 until mediaRows.length()).mapNotNull { index ->
                val row = mediaRows.optJSONObject(index) ?: return@mapNotNull null
                val id = row.optString("id")
                val kind = row.optString("media_kind")
                if (!uuid.matches(id) || kind !in listOf("image", "video")) null
                else FeedMedia(id, kind, row.optInt("position"),
                    row.optInt("width"), row.optInt("height"), row.optLong("duration_ms", 0L))
            }
            val result = StagingFeedPost(postId, authorId,
                author?.optString("display_name")?.takeUnless { it.isBlank() || it == "null" }
                    ?: handle.ifBlank { "SautiLink member" },
                handle, author?.optBoolean("is_verified", false) == true,
                author?.optString("verification_badge_type", "standard") ?: "standard",
                post.optString("body").takeUnless { it == "null" }.orEmpty(),
                post.optString("created_at"), post.optInt("like_count").coerceAtLeast(0),
                post.optInt("comment_count").coerceAtLeast(0), post.optInt("repost_count").coerceAtLeast(0),
                post.optInt("media_count").coerceAtLeast(0), media,
                author?.optString("avatar_key")?.takeIf { it.isNotBlank() && it != "null" } != null,
                com.sautilink.nativeapp.feature.music.NativeAudioSelection.from(post.optJSONObject("audio_selection")),
                com.sautilink.nativeapp.feature.collaboration.parseCollaborationCreators(post, author),post.optBoolean("has_collaboration"))
            cache.finishPost(auth.backend.id, owner, result, stamp)
        }
    }

    suspend fun load(mode: String, offset: Int): StagingFeedPage {
        if (mode != "short_videos" || offset != 0) return loadPage(mode, offset)
        val owner = auth.account?.id ?: throw AuthRequestException("Sign in to read posts.")
        // Home warming and a tab tap share one first-page read. Rows remain
        // account-scoped; refresh invalidation makes the cached age unusable.
        return shortsFirstPage.withLock {
            currentCoroutineContext().ensureActive()
            if (auth.account?.id != owner) throw CancellationException("Feed account changed")
            val fresh = cacheAgeMs(mode)?.let { it in 0L..44_999L } == true
            (if (fresh) cached(mode, 45_000L) else null) ?: loadPage(mode, offset)
        }
    }

    private suspend fun loadPage(mode: String, offset: Int): StagingFeedPage {
        require(mode in setOf("for_you", "following", "short_videos", "saved", "trending")) { "Unsupported feed mode" }
        require(mode != "saved" || auth.backend == com.sautilink.nativeapp.feature.auth.SautiBackend.PRODUCTION) {
            "Saved posts are available only in the production account."
        }
        require(offset >= 0) { "Invalid feed offset" }
        // Auth client transparently refreshes a short-lived access token when required.
        val requestedOwner = auth.account?.id ?: throw AuthRequestException("Sign in to read posts.")
        val token = auth.accessTokenForStagingRead()
        currentCoroutineContext().ensureActive()
        if (auth.account?.id != requestedOwner) throw CancellationException("Feed account changed")
        return withContext(Dispatchers.IO) {
            // The standard SECURITY INVOKER feed RPC owns ranking and visibility.
            // Saved is a separate, RLS-protected, private bookmark listing for this user only.
            // Both paths only resolve post details through social_posts RLS, so vanished / blocked posts are omitted.
            val userId = requestedOwner.takeIf { uuid.matches(it) }
            if (mode == "saved" && userId == null) throw AuthRequestException("Sign in to see Saved posts.")
            val stamp = cache.readStamp(auth.backend.id, userId, mode)
            val pointers = if (mode == "trending") {
                // The database computes the exact all-time weighted chart under RLS.
                // Expired/deleted/private rows and viewer exclusions never enter it.
                val ranked = getJsonArray("rpc/social_trending_chart_v2?p_limit=$batchSize&p_offset=$offset", token)
                JSONArray().apply {
                    (0 until ranked.length()).forEach { index ->
                        ranked.optJSONObject(index)?.optString("id")?.takeIf(uuid::matches)?.let {
                            put(JSONObject().put("post_id", it))
                        }
                    }
                }
            } else if (mode == "saved") {
                getJsonArray("social_saved_posts?user_id=eq.$userId&select=post_id,saved_at&order=saved_at.desc,post_id.desc&limit=$batchSize&offset=$offset", token)
            } else if (mode in setOf("for_you", "short_videos") &&
                auth.backend == com.sautilink.nativeapp.feature.auth.SautiBackend.PRODUCTION) {
                val snapshot = cache.ranking(auth.backend.id, requestedOwner, mode)
                // Resolve only IDs here; hydrate just the visible 15 rows below. Keeping the
                // bounded ranking in memory prevents views/counts/new posts shifting offset pages.
                val rankedIds = snapshot.ids ?: getJsonArray(
                    "rpc/social_home_feed_ranked_v3?p_mode=$mode&p_limit=1000&p_offset=0&p_seed=${snapshot.seed}&select=post_id", token).let { rows ->
                    (0 until rows.length()).mapNotNull { rows.optJSONObject(it)?.optString("post_id")?.takeIf(uuid::matches) }
                        .distinct().also { cache.finishRanking(auth.backend.id, requestedOwner, mode, snapshot.seed, it) }
                }
                JSONArray().apply { rankedIds.drop(offset).take(batchSize).forEach { put(JSONObject().put("post_id", it)) } }
            } else {
                getJsonArray("rpc/social_home_feed?p_mode=$mode&p_limit=$batchSize&p_offset=$offset", token)
            }
            val ids = (0 until pointers.length()).mapNotNull { i ->
                pointers.optJSONObject(i)?.optString("post_id")?.takeIf { uuid.matches(it) }
            }.distinct()
            if (ids.isEmpty()) {
                val page = StagingFeedPage(emptyList(), offset + pointers.length(),
                    pointers.length() == batchSize && (mode != "trending" || offset + pointers.length() < 20))
                currentCoroutineContext().ensureActive()
                return@withContext cache.finishPage(auth.backend.id, userId, mode, offset, page, stamp,
                    { auth.account?.id })
            }

            val results = readPosts(ids, token, requestedOwner)
            val page = StagingFeedPage(results, offset + pointers.length(),
                pointers.length() == batchSize && (mode != "trending" || offset + pointers.length() < 20))
            currentCoroutineContext().ensureActive()
            cache.finishPage(auth.backend.id, userId, mode, offset, page, stamp, { auth.account?.id })
        }
    }

    /** Reuses the exact existing detail/media projection; this never resets a player or rank seed. */
    private suspend fun readPosts(ids: List<String>, token: String, requestedOwner: String,
        newRootsOnly: Boolean = false): List<StagingFeedPost> = withContext(Dispatchers.IO) {
            suspend fun detailRows(route: String): JSONArray {
                currentCoroutineContext().ensureActive()
                if (auth.account?.id != requestedOwner) throw CancellationException("Feed account changed")
                val request = Request.Builder().url(endpoint + route)
                    .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
                    .header("Accept", "application/json").header("Cache-Control", "no-store").get().build()
                val rows = awaitNativeFeedDetailRows(detailReads.newCall(request))
                currentCoroutineContext().ensureActive()
                if (auth.account?.id != requestedOwner) throw CancellationException("Feed account changed")
                return rows
            }
            val details = readNativeFeedDetails(
                checkOwner = { if (auth.account?.id != requestedOwner) throw CancellationException("Feed account changed") },
                readPosts = { detailRows(
                    "social_posts?id=in.(${ids.joinToString(",")})${if (newRootsOnly) "&circle_id=is.null&parent_post_id=is.null&reply_to_post_id=is.null&post_status=eq.published&deleted_at=is.null&moderation_state=eq.visible" else ""}&select=id,author_id,body,created_at,like_count,comment_count,repost_count,media_count,audio_selection,has_collaboration,${com.sautilink.nativeapp.feature.collaboration.COLLABORATION_SELECT}&collaboration.status=eq.accepted") },
                readAuthors = { rows ->
                    val authorIds = (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                        .mapNotNull { it.optString("author_id").takeIf(uuid::matches) }.distinct()
                    if (authorIds.isEmpty()) JSONArray() else detailRows(
                        "social_profiles?id=in.(${authorIds.joinToString(",")})&select=id,username,display_name,is_verified,verification_badge_type,avatar_key")
                },
                readMedia = { detailRows(
                    "social_post_media?post_id=in.(${ids.joinToString(",")})&upload_status=eq.attached&select=id,post_id,media_kind,position,width,height,duration_ms&order=position.asc") })
            val postRows = details.posts
            val byId = (0 until postRows.length()).mapNotNull { postRows.optJSONObject(it) }
                .associateBy { it.optString("id") }
            val authors = details.authors.let { rows ->
                (0 until rows.length()).mapNotNull { rows.optJSONObject(it) }
                    .associateBy { it.optString("id") }
            }
            // Resolve only media metadata visible to this user under Supabase RLS.
            val mediaByPost = if (ids.isEmpty()) emptyMap() else {
                val mediaRows = details.media
                (0 until mediaRows.length()).mapNotNull { mediaRows.optJSONObject(it) }
                    .filter { uuid.matches(it.optString("id")) && uuid.matches(it.optString("post_id")) }
                    .groupBy { it.optString("post_id") }
                    .mapValues { (_, rows) -> rows.mapNotNull { media ->
                        val kind = media.optString("media_kind")
                        if (kind !in listOf("image", "video")) null
                        else FeedMedia(media.optString("id"), kind, media.optInt("position", 0),
                            media.optInt("width"), media.optInt("height"), media.optLong("duration_ms", 0L))
                    }.sortedBy { it.position }.take(com.sautilink.nativeapp.feature.posts.NativePostMediaPolicy.MAX_ATTACHMENTS) }
            }
            val results = ids.mapNotNull { postId ->
                val p = byId[postId] ?: return@mapNotNull null // May disappear due to RLS/moderation after RPC.
                val a = authors[p.optString("author_id")]
                val handle = a?.optString("username").orEmpty()
                StagingFeedPost(
                    id = postId,
                    authorId = p.optString("author_id"),
                    authorName = a?.optString("display_name")?.takeUnless { it.isBlank() || it == "null" }
                        ?: handle.ifBlank { "SautiLink member" },
                    authorHandle = handle,
                    verified = a?.optBoolean("is_verified", false) == true,
                    badgeType = a?.optString("verification_badge_type", "standard") ?: "standard",
                    body = p.optString("body").takeUnless { it == "null" }.orEmpty(),
                    createdAt = p.optString("created_at"),
                    likes = p.optInt("like_count", 0).coerceAtLeast(0),
                    comments = p.optInt("comment_count", 0).coerceAtLeast(0),
                    reposts = p.optInt("repost_count", 0).coerceAtLeast(0),
                    mediaCount = p.optInt("media_count", 0).coerceAtLeast(0),
                    media = mediaByPost[postId].orEmpty(),
                    hasAvatar = a?.optString("avatar_key")?.takeIf { it.isNotBlank() && it != "null" } != null,
                    audio = com.sautilink.nativeapp.feature.music.NativeAudioSelection.from(p.optJSONObject("audio_selection")),
                    creators = com.sautilink.nativeapp.feature.collaboration.parseCollaborationCreators(p, a),
                    hasCollaboration = p.optBoolean("has_collaboration")
                )
            }
            currentCoroutineContext().ensureActive()
            if (auth.account?.id != requestedOwner) throw CancellationException("Feed account changed")
            results
    }

    internal suspend fun collaborationMetadata(ids: List<String>): List<StagingFeedPost> {
        val owner=auth.account?.id ?: return emptyList()
        val valid=ids.distinct().filter(uuid::matches).take(100)
        if(valid.isEmpty()) return emptyList()
        val token=auth.accessTokenForStagingRead()
        return readPosts(valid,token,owner)
    }

    /** Revalidate the advertised IDs under the caller's current RLS, then hydrate only those arrivals. */
    internal suspend fun loadNewPosts(mode: String, advertised: List<FeedHeadStamp>): List<StagingFeedPost> {
        require(mode in setOf("for_you", "following", "trending"))
        require(advertised.size <= 5 && advertised.all { uuid.matches(it.id) })
        val owner = auth.account?.id ?: throw AuthRequestException("Sign in to read posts.")
        val eligible = readHead(mode).map { it.id }.toSet()
        val ids = advertised.filter { it.id in eligible }.sortedWith(
            compareByDescending<FeedHeadStamp> { it.at }.thenByDescending { it.id }).map { it.id }.distinct()
        if (ids.isEmpty()) return emptyList()
        val token = auth.accessTokenForStagingRead()
        currentCoroutineContext().ensureActive()
        if (auth.account?.id != owner) throw CancellationException("Feed account changed")
        return readPosts(ids, token, owner, newRootsOnly = true)
    }

    internal fun freshness(mode: String): FeedNewPostsTracker =
        cache.freshness(auth.backend.id, requireNotNull(auth.account?.id), mode)

    internal fun rememberNewPosts(mode: String, fresh: List<StagingFeedPost>) =
        cache.prependNewPosts(auth.backend.id, auth.account?.id, mode, fresh)

    /** The only feed network operation is HTTP GET; no post/like/comment state is changed. */
    private suspend fun getJsonArray(route: String, token: String): JSONArray {
        // Share connections with detail reads. Pointer fetches are cancellable too,
        // so leaving Home cannot leave a warm-up blocking the Shorts first page.
        val request = Request.Builder().url(endpoint + route)
            .header("apikey", auth.publicKeyForRead()).header("Authorization", "Bearer $token")
            .header("Accept", "application/json").header("Cache-Control", "no-store").get().build()
        return awaitNativeFeedDetailRows(detailReads.newCall(request))
    }
}
