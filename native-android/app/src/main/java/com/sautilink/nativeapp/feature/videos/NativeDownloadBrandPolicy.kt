package com.sautilink.nativeapp.feature.videos

import kotlin.math.*

internal data class DownloadBrandFrame(val width: Int, val height: Int)
internal data class DownloadBrandMotion(val right: Boolean, val alpha: Float, val scale: Float, val drift: Float)

internal fun downloadBrandFrame(width: Int, height: Int): DownloadBrandFrame {
    require(width > 0 && height > 0)
    val scale=min(1.0,1920.0/max(width,height))
    return DownloadBrandFrame(((width*scale).toInt()/2*2).coerceAtLeast(2),
        ((height*scale).toInt()/2*2).coerceAtLeast(2))
}

/** The supplied outro's branding occupies its centre. Crop only spare background
 * for normal aspect ratios; extreme canvases fit the complete artwork instead. */
internal fun downloadOutroCanFill(frame: DownloadBrandFrame): Boolean =
    frame.width.toFloat()/frame.height in .4f..2.4f

internal fun downloadBrandMotion(timeUs: Long, durationUs: Long): DownloadBrandMotion {
    val hold=min(8_000_000L,(durationUs/2).coerceAtLeast(1L))
    val time=timeUs.coerceAtLeast(0)
    val phase=time%hold
    val fade=min(220_000L,(hold/5).coerceAtLeast(1L))
    val edge=min(phase.toFloat()/fade,(hold-phase).toFloat()/fade).coerceIn(0f,1f)
    val eased=edge*edge*(3-2*edge)
    return DownloadBrandMotion((time/hold)%2==1L,.92f*eased,
        .96f+.04f*eased+.008f*sin(time/900_000.0).toFloat(), .003f*sin(time/700_000.0).toFloat())
}
