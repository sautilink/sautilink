package com.sautilink.nativeapp.feature.explore

import androidx.compose.runtime.*
import kotlinx.coroutines.CancellationException

internal data class ExploreFollowState(val following: Boolean? = null, val pending: Boolean = false,
    val readFailed: Boolean = false, val version: Long = 0)

/** Account-scoped, single-attempt writes. Unknown responses require a read before another tap. */
@Stable
internal class ExploreFollowController(
    private val ownerId: String,
    private val currentOwner: () -> String?,
    private val read: suspend (List<String>) -> Map<String, Boolean>,
    private val write: suspend (String, Boolean) -> Unit,
    private val onChanged: () -> Unit = {}
) {
    private val states = mutableStateMapOf<String, ExploreFollowState>()
    private val reading = mutableSetOf<String>()
    fun state(id: String) = states[id] ?: ExploreFollowState()
    private fun active() = ownerId.isNotBlank() && currentOwner() == ownerId

    suspend fun load(ids: List<String>, retry: Boolean = false) {
        if (!active()) return
        val versions = ids.distinct().filter { it != ownerId && it !in reading && !state(it).pending &&
            (retry || state(it).following == null && !state(it).readFailed) }
            .take(16).associateWith { state(it).version }
        if (versions.isEmpty()) return
        reading += versions.keys
        versions.forEach { (id, _) -> states[id] = state(id).copy(readFailed = false) }
        try {
            val result = read(versions.keys.toList())
            if (active()) versions.forEach { (id, version) ->
                val now = state(id)
                if (now.version == version && !now.pending) states[id] = now.copy(
                    following = result[id], readFailed = result[id] == null)
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) {
            if (active()) versions.forEach { (id, version) ->
                if (state(id).version == version && !state(id).pending)
                    states[id] = state(id).copy(readFailed = true)
            }
        } finally { reading -= versions.keys }
    }

    suspend fun toggle(person: ExplorePerson) {
        if (!active() || person.id == ownerId) return
        val before = state(person.id)
        if (before.pending || before.following == null || before.readFailed) return
        val desired = !before.following
        val version = before.version + 1
        states[person.id] = before.copy(following = desired, pending = true, version = version)
        try {
            write(person.username, desired)
            if (active()) {
                states[person.id] = state(person.id).copy(pending = false, version = version + 1)
                runCatching(onChanged)
            }
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) {
            if (active()) {
                states[person.id] = ExploreFollowState(readFailed = true, version = version + 1)
                runCatching(onChanged)
            }
        }
    }
}

@Composable
internal fun rememberExploreFollows(auth: com.sautilink.nativeapp.feature.auth.StagingAuthClient): ExploreFollowController {
    val owner = auth.account?.id.orEmpty()
    val presentations = com.sautilink.nativeapp.ui.state.LocalSessionScreenPresentation.current
    return remember(auth, owner, presentations) {
        val actions = com.sautilink.nativeapp.feature.home.PostInteractionsClient(auth)
        ExploreFollowController(owner, { auth.account?.id }, actions::getFollowingStates, actions::setFollow) {
            if (auth.account?.id == owner) {
                com.sautilink.nativeapp.feature.home.StagingFeedClient(auth).invalidateFollowing()
                presentations?.invalidate("feed:")
            }
        }
    }
}
