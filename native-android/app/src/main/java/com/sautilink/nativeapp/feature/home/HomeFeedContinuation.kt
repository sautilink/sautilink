package com.sautilink.nativeapp.feature.home

/** Work in post ordinals, not LazyColumn indexes that can include status rows. */
internal fun homeShouldPrefetch(postCount: Int, lastVisiblePost: Int, loading: Boolean,
    loadingMore: Boolean, hasMore: Boolean, online: Boolean, failed: Boolean): Boolean =
    postCount > 0 && lastVisiblePost >= 0 && lastVisiblePost >= (postCount - 6).coerceAtLeast(0) &&
        !loading && !loadingMore && hasMore && online && !failed

internal fun homeCanReturnToTop(firstVisiblePost: Int): Boolean = firstVisiblePost >= 10
