package com.sautilink.nativeapp.ui.components

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.Dp
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import com.sautilink.nativeapp.ui.text.PostFormatNode
import com.sautilink.nativeapp.ui.text.PostTextFormat
import com.sautilink.nativeapp.ui.text.parseEntityPostFormatting
import com.sautilink.nativeapp.ui.text.parseTextEntities
import com.sautilink.nativeapp.ui.text.TextEntityKind
import com.sautilink.nativeapp.ui.theme.SautiColors

/** Supplied by the existing app destinations; previews remain noninteractive without navigation. */
data class SautiTextNavigation(val onProfile: (String) -> Unit, val onHashtag: (String) -> Unit,
    val onUrl: (String) -> Unit)
val LocalSautiTextNavigation = staticCompositionLocalOf<SautiTextNavigation?> { null }

/** Existing post-body markers rendered as safe native spans, with the caller's layout and typography. */
@Composable
fun SautiPostText(text: String, modifier: Modifier = Modifier,
    color: Color = Color.Unspecified, style: TextStyle = LocalTextStyle.current,
    maxLines: Int = Int.MAX_VALUE, overflow: TextOverflow = TextOverflow.Clip,
    linkEntities: Boolean = true, expandedMaxHeight: Dp? = null, renderStickers: Boolean = true,
    tapToExpand:Boolean = false, onExpandedChange:((Boolean)->Unit)? = null) {
    if (renderStickers && com.sautilink.nativeapp.feature.stickers.hasStickerTokens(text)) {
        val expandedParts=remember(text) {mutableStateMapOf<String,Boolean>()}
        com.sautilink.nativeapp.feature.stickers.NativeStickerText(text, modifier) { part ->
            SautiPostText(part, color = color, style = style, maxLines = maxLines,
                overflow = overflow, linkEntities = linkEntities, expandedMaxHeight = expandedMaxHeight, renderStickers = false,
                tapToExpand=tapToExpand,onExpandedChange={ expanded ->
                    expandedParts[part]=expanded;onExpandedChange?.invoke(expandedParts.values.any {it})
                })
        }
        return
    }
    val formatted = remember(text) {
        buildAnnotatedString {
            fun appendNodes(nodes: List<PostFormatNode>, inherited: Set<PostTextFormat>) {
                nodes.forEach { node ->
                    val format = node.format
                    if (format != null) appendNodes(node.children, inherited + format)
                    else node.text?.let { value ->
                        val start = length
                        append(value)
                        val decorations = buildList {
                            if (PostTextFormat.UNDERLINE in inherited) add(TextDecoration.Underline)
                            if (PostTextFormat.STRIKETHROUGH in inherited) add(TextDecoration.LineThrough)
                        }
                        if (inherited.isNotEmpty() && value.isNotEmpty()) addStyle(SpanStyle(
                            fontWeight = if (PostTextFormat.BOLD in inherited) FontWeight.Bold else null,
                            fontStyle = if (PostTextFormat.ITALIC in inherited) FontStyle.Italic else null,
                            textDecoration = if (decorations.isEmpty()) null else TextDecoration.combine(decorations)
                        ), start, length)
                    }
                }
            }
            appendNodes(parseEntityPostFormatting(text), emptySet())
        }
    }
    SautiEntityTextContent(formatted, modifier, color, style, maxLines, overflow,
        linkEntities, linkSocialEntities = true, expandedMaxHeight = expandedMaxHeight,
        tapToExpand=tapToExpand,onExpandedChange=onExpandedChange)
}

/** Post captions alone collapse; bios, comments, chat messages and Shorts keep their own layout. */
@Composable
fun SautiPostCaption(text: String, modifier: Modifier = Modifier,
    color: Color = Color.Unspecified, style: TextStyle = LocalTextStyle.current,
    maxLines: Int = 3, overflow: TextOverflow = TextOverflow.Ellipsis,
    linkEntities: Boolean = true, expandedMaxHeight: Dp = Dp.Infinity) {
    SautiPostText(text, modifier, color, style, maxLines, overflow, linkEntities,
        expandedMaxHeight = expandedMaxHeight)
}

/** Bio/comment text stays literal: formatting markers in these fields are never removed. */
@Composable
fun SautiEntityText(text: String, modifier: Modifier = Modifier,
    color: Color = Color.Unspecified, style: TextStyle = LocalTextStyle.current,
    maxLines: Int = Int.MAX_VALUE, overflow: TextOverflow = TextOverflow.Clip,
    linkSocialEntities: Boolean = true, renderStickers: Boolean = true,
    expandedMaxHeight: Dp? = null) {
    if (renderStickers && com.sautilink.nativeapp.feature.stickers.hasStickerTokens(text)) {
        com.sautilink.nativeapp.feature.stickers.NativeStickerText(text, modifier) { part ->
            SautiEntityText(part, color = color, style = style, maxLines = maxLines,
                overflow = overflow, linkSocialEntities = linkSocialEntities, renderStickers = false,
                expandedMaxHeight = expandedMaxHeight)
        }
        return
    }
    val literal = remember(text) { buildAnnotatedString { append(text) } }
    SautiEntityTextContent(literal, modifier, color, style, maxLines, overflow,
        linkEntities = true, linkSocialEntities = linkSocialEntities, expandedMaxHeight = expandedMaxHeight)
}

/** Comments remain literal and keep mention/email links while offering the same compact preview. */
@Composable
fun SautiCommentText(text: String, modifier: Modifier = Modifier,
    color: Color = Color.Unspecified, style: TextStyle = LocalTextStyle.current,
    maxLines: Int = 3, overflow: TextOverflow = TextOverflow.Ellipsis) {
    SautiEntityText(text, modifier, color, style, minOf(maxLines, 3), overflow,
        expandedMaxHeight = Dp.Infinity)
}

@Composable
private fun SautiEntityTextContent(formatted: androidx.compose.ui.text.AnnotatedString,
    modifier: Modifier, color: Color, style: TextStyle, maxLines: Int,
    overflow: TextOverflow, linkEntities: Boolean, linkSocialEntities: Boolean, expandedMaxHeight: Dp? = null,
    tapToExpand:Boolean=false,onExpandedChange:((Boolean)->Unit)?=null) {
    val uriHandler = androidx.compose.ui.platform.LocalUriHandler.current
    val navigation = LocalSautiTextNavigation.current
    val currentNavigation by rememberUpdatedState(navigation)
    val lightTextOnMedia = color != Color.Unspecified && color.luminance() > .7f
    val darkSurface = MaterialTheme.colorScheme.surface.luminance() < .5f
    val entityColor = if (lightTextOnMedia || darkSurface) SautiColors.EntityOrangeDark
        else SautiColors.EntityOrangeLight
    val linked = remember(formatted, linkEntities, linkSocialEntities, navigation != null, entityColor, uriHandler) {
        buildAnnotatedString {
            append(formatted)
            if (linkEntities) parseTextEntities(formatted.text).forEach { entity ->
                if (entity.kind !in setOf(TextEntityKind.URL, TextEntityKind.EMAIL) && !linkSocialEntities) return@forEach
                if (entity.kind != TextEntityKind.EMAIL && navigation == null) return@forEach
                addLink(LinkAnnotation.Clickable(
                    tag = "${entity.kind}:${entity.target}",
                    styles = TextLinkStyles(style = SpanStyle(color = entityColor),
                        focusedStyle = SpanStyle(textDecoration = TextDecoration.Underline)),
                    linkInteractionListener = {
                        when (entity.kind) {
                            TextEntityKind.MENTION -> currentNavigation?.onProfile?.invoke(entity.target)
                            TextEntityKind.HASHTAG -> currentNavigation?.onHashtag?.invoke(entity.target)
                            TextEntityKind.URL -> currentNavigation?.onUrl?.invoke(entity.target)
                            TextEntityKind.EMAIL -> runCatching { uriHandler.openUri("mailto:${entity.target}") }.let { Unit }
                        }
                    }), entity.start, entity.end)
            }
        }
    }
    if (expandedMaxHeight == null) {
        Text(linked, modifier = modifier, color = color, style = style, maxLines = maxLines, overflow = overflow)
    } else {
        ExpandablePostText(linked, modifier, color, style, maxLines, expandedMaxHeight,tapToExpand,onExpandedChange)
    }
}

@Composable
private fun ExpandablePostText(text: AnnotatedString, modifier: Modifier, color: Color,
    style: TextStyle, lines: Int, expandedMaxHeight: Dp,
    tapToExpand:Boolean,onExpandedChange:((Boolean)->Unit)?) {
    var expanded by rememberSaveable(text.text) { mutableStateOf(false) }
    val measurer = rememberTextMeasurer()
    var availableWidth by remember(text.text) { mutableStateOf(0) }
    // Chat bubbles ask children for intrinsic width. BoxWithConstraints cannot answer
    // those queries; a plain Box measures naturally and reports its final width instead.
    Box(modifier.onSizeChanged { if (availableWidth != it.width) availableWidth = it.width }) {
        val size = Constraints(maxWidth = availableWidth.coerceAtLeast(1))
        val overflows = if (availableWidth == 0) false else {
            val layout = measurer.measure(text, style, overflow = TextOverflow.Ellipsis, maxLines = lines,
                constraints = size)
            layout.hasVisualOverflow || layout.isLineEllipsized(layout.lineCount - 1)
        }
        LaunchedEffect(expanded,overflows,onExpandedChange) {onExpandedChange?.invoke(expanded && overflows)}
        if(tapToExpand) {
            val interaction=remember {MutableInteractionSource()}
            Text(text,Modifier.animateContentSize(tween(200))
                .clickable(interactionSource=interaction,indication=null,enabled=overflows,
                    role=Role.Button,onClickLabel=if(expanded) "Collapse caption" else "Expand caption") {expanded=!expanded}
                .heightIn(max=expandedMaxHeight)
                .then(if(expanded) Modifier.verticalScroll(rememberScrollState()) else Modifier),
                color=color,style=style,maxLines=if(expanded) Int.MAX_VALUE else lines,
                overflow=TextOverflow.Ellipsis)
        } else if (expanded && overflows) {
            val linked = buildAnnotatedString {
                append(text)
                append(" ")
                val start = length
                append("See less")
                addLink(LinkAnnotation.Clickable(tag = "Collapse caption",
                    styles = TextLinkStyles(style = SpanStyle(fontWeight = FontWeight.SemiBold)),
                    linkInteractionListener = { expanded = false }), start, length)
            }
            Text(linked, if (expandedMaxHeight == Dp.Infinity) Modifier else
                Modifier.heightIn(max = expandedMaxHeight).verticalScroll(rememberScrollState()),
                color = color, style = style)
        } else if (overflows) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(text, Modifier.weight(1f), color = color, style = style,
                    maxLines = lines, overflow = TextOverflow.Ellipsis)
                Text("...see more", Modifier.clickable(role = Role.Button, onClickLabel = "Expand caption") { expanded = true }.padding(start = 4.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant, style = style,
                    fontWeight = FontWeight.Normal, maxLines = 1)
            }
        } else {
            Text(text, color = color, style = style, maxLines = lines)
        }
    }
}
