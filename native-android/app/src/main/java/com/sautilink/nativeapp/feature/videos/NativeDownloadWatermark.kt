package com.sautilink.nativeapp.feature.videos

import android.content.Context
import android.graphics.*
import androidx.core.content.res.ResourcesCompat
import androidx.media3.common.OverlaySettings
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.StaticOverlaySettings
import com.sautilink.nativeapp.R
import kotlin.math.*

internal fun downloadWatermarkBitmap(context: Context, frame: DownloadBrandFrame, username: String): Bitmap {
    val base=min(frame.width*.20f,frame.height*.30f).coerceAtLeast(12f)
    val pad=max(2f,base*.025f)
    val text=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface=ResourcesCompat.getFont(context,R.font.google_sans) ?: Typeface.DEFAULT
        textSize=base*.125f; textAlign=Paint.Align.CENTER
    }
    val width=max(base,text.measureText("@$username")+pad*4).coerceAtMost(frame.width*.32f).roundToInt().coerceAtLeast(2)
    while(text.measureText("@$username")>width-pad*4 && text.textSize>4f)text.textSize-=.5f
    val logoW=base*.49f; val logoH=logoW*315f/656f
    val wordW=base*.88f; val wordH=wordW*89f/437f
    val height=(pad*5+logoH+wordH+text.fontSpacing).roundToInt().coerceAtLeast(2)
    val bitmap=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888)
    val canvas=Canvas(bitmap)
    val paint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {setShadowLayer(pad,pad/2,pad/2,Color.BLACK)}
    var y=pad
    for((resource,w,h) in listOf(Triple(R.drawable.sautilink_logo,logoW,logoH),Triple(R.drawable.sautilink_wordmark_white,wordW,wordH))) {
        val image=BitmapFactory.decodeResource(context.resources,resource)
        canvas.drawBitmap(image,null,RectF((width-w)/2,y,(width+w)/2,y+h),paint)
        image.recycle(); y+=h+pad
    }
    val baseline=y-text.fontMetrics.ascent
    text.style=Paint.Style.STROKE;text.strokeWidth=max(1f,base*.009f);text.color=Color.BLACK
    canvas.drawText("@$username",width/2f,baseline,text)
    text.style=Paint.Style.FILL;text.color=Color.WHITE
    canvas.drawText("@$username",width/2f,baseline,text)
    return bitmap
}

@androidx.annotation.OptIn(markerClass=[androidx.media3.common.util.UnstableApi::class])
internal class MovingDownloadWatermark(private val bitmap: Bitmap,private val durationUs: Long): BitmapOverlay() {
    override fun getBitmap(presentationTimeUs: Long)=bitmap
    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings {
        val motion=downloadBrandMotion(presentationTimeUs,durationUs)
        val x=if(motion.right) .93f else -.93f
        val y=(if(motion.right) -.88f else .88f)+motion.drift
        return StaticOverlaySettings.Builder().setAlphaScale(motion.alpha)
            .setBackgroundFrameAnchor(x,y).setOverlayFrameAnchor(if(motion.right) 1f else -1f,if(motion.right) -1f else 1f)
            .setScale(motion.scale,motion.scale).build()
    }
    fun recycleBitmap() {if(!bitmap.isRecycled)bitmap.recycle()}
    override fun release() {super.release();recycleBitmap()}
}
