package com.sautilink.nativeapp.feature.notifications

import java.net.URI

internal data class AnnouncementAction(val id:String,val kind:String,val label:String,val destination:String?=null)
internal data class AnnouncementInlineLink(val text:String,val destination:String)
internal data class AnnouncementPolicy(val key:String,val version:String,val declineRule:String)
internal data class AnnouncementTextPart(val text:String,val destination:String?=null)

internal fun safeAnnouncementDestination(raw:String):String? {
    if(raw.length>500||raw.any{it.isWhitespace()||it.code<32||it=='\\'})return null
    if(Regex("^/(home|notifications|settings|messages|rooms|profile|videos|stories)/?$").matches(raw)||
        Regex("^/u/[a-z0-9][a-z0-9._]{2,29}$").matches(raw)||
        Regex("^/rooms/[a-z0-9][a-z0-9-]{2,49}$").matches(raw)||
        Regex("^/(post|stories|messages)/[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-5][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$").matches(raw))return raw
    if(!Regex("^https://[a-zA-Z0-9][a-zA-Z0-9.-]*\\.[a-zA-Z]{2,}([/?#].*)?$").matches(raw))return null
    val uri=runCatching{URI(raw)}.getOrNull()?:return null
    return raw.takeIf{uri.scheme=="https"&&uri.userInfo==null&&uri.port==-1&&uri.host!=null}
}

internal fun announcementTextParts(body:String,links:List<AnnouncementInlineLink>):List<AnnouncementTextPart> {
    val ranges=links.mapNotNull{link->
        val start=if(link.text.isEmpty())-1 else body.indexOf(link.text)
        val destination=safeAnnouncementDestination(link.destination)
        if(start<0||destination==null)null else Triple(start,start+link.text.length,link.copy(destination=destination))
    }.sortedBy{it.first}
    val parts=mutableListOf<AnnouncementTextPart>();var cursor=0
    for((start,end,link) in ranges){if(start<cursor)continue
        if(start>cursor)parts.add(AnnouncementTextPart(body.substring(cursor,start)))
        parts.add(AnnouncementTextPart(link.text,link.destination));cursor=end
    }
    if(cursor<body.length)parts.add(AnnouncementTextPart(body.substring(cursor)))
    return parts
}
