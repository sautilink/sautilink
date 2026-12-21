package com.sautilink.nativeapp.feature.home

/** Work in post ordinals, not LazyColumn indexes that can include status rows. */
internal fun homeShouldPrefetch(postCount: Int, lastVisiblePost: Int, loading: Boolean,
    loadingMore: Boolean, hasMore: Boolean, online: Boolean, failed: Boolean): Boolean =
    postCount > 0 && lastVisiblePost >= 0 &&
        postCount.toLong() - 1L - lastVisiblePost <= com.sautilink.nativeapp.ui.components.NATIVE_VIDEO_READY_AHEAD &&
        !loading && !loadingMore && hasMore && online && !failed

internal fun homeCanReturnToTop(firstVisiblePost: Int): Boolean = firstVisiblePost >= 10
