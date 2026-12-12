package com.sautilink.nativeapp.feature.home

import androidx.compose.runtime.*
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.videos.LocalNativeShortsSession
import com.sautilink.nativeapp.feature.videos.ShortsReactionController

/** Profile, detail, Home and Shorts share the same optimistic, account-scoped actions. */
@Composable
internal fun rememberNativePostActions(auth: StagingAuthClient): ShortsReactionController {
    val shared = LocalNativeShortsSession.current?.takeIf { it.owner == auth.account?.id }?.actions
    if (shared != null) return shared
    val owner = auth.account?.id
    val scope = rememberCoroutineScope()
    val fallback = remember(auth, owner) {
        val client = PostInteractionsClient(auth)
        ShortsReactionController(scope, { owner != null && owner == auth.account?.id },
            read = { post, kind -> when (kind) {
                "like" -> client.getLikeStates(listOf(post))[post] == true
                "save" -> client.getSavedStates(listOf(post))[post] == true
                else -> client.getRepostStates(listOf(post))[post] == true
            } }, write = { post, kind, active -> when (kind) {
                "like" -> client.setLike(post, active)
                "save" -> client.setSaved(post, active)
                else -> client.setRepost(post, active)
            } })
    }
    return fallback
}
