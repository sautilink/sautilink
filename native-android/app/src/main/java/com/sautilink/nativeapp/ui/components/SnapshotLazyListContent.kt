package com.sautilink.nativeapp.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.Composable

/**
 * Resolve section membership, counts and keys in composition, not during lazy measurement.
 * A read completing while a child is subcomposed must not change the item provider halfway
 * through that measure pass. The next composition supplies the next complete catalog.
 * Item bodies remain lazy and retain their original keys, state, callbacks and media players.
 */
@Composable
internal fun snapshotLazyListContent(content: LazyListScope.() -> Unit): LazyListScope.() -> Unit {
    val catalog = SnapshotLazyListScope().apply(content).intervals.toList()
    return { catalog.forEach { interval -> interval(this) } }
}

@OptIn(ExperimentalFoundationApi::class)
private class SnapshotLazyListScope : LazyListScope {
    val intervals = ArrayList<LazyListScope.() -> Unit>()

    override fun item(key: Any?, contentType: Any?, content: @Composable LazyItemScope.() -> Unit) {
        intervals += { item(key, contentType, content) }
    }

    override fun items(count: Int, key: ((Int) -> Any)?, contentType: (Int) -> Any?,
                       itemContent: @Composable LazyItemScope.(Int) -> Unit) {
        require(count >= 0)
        val keys = key?.let { List(count, it) }
        val types = List(count, contentType)
        intervals += { items(count, keys?.let { captured -> { index -> captured[index] } },
            { index -> types[index] }, itemContent) }
    }

    override fun stickyHeader(key: Any?, contentType: Any?, content: @Composable LazyItemScope.(Int) -> Unit) {
        intervals += { stickyHeader(key, contentType, content) }
    }
}
