package com.sautilink.nativeapp.feature.home

/** Debug-only read count for continuity QA. Never records tokens, query strings or image pixels. */
internal object AuthorizedImageReadProbe {
    @Volatile var observer: ((String) -> Unit)? = null
    fun mark(path: String) {
        if (com.sautilink.nativeapp.BuildConfig.DEBUG) observer?.invoke(path)
    }
}
