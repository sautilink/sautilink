package com.sautilink.nativeapp.ui.components

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.withTransform
import java.time.LocalDate
import java.time.ZoneId

internal fun sautiChristmasSeason(date: LocalDate = LocalDate.now(ZoneId.of("Africa/Dar_es_Salaam"))) =
    date.monthValue == 12 || date.monthValue == 1 && date.dayOfMonth <= 6

/** Vector decoration stays sharp at every density and leaves the original brand asset intact. */
internal fun Modifier.sautiChristmasHat(logo: Boolean = false, enabled: Boolean = sautiChristmasSeason()): Modifier =
    if (!enabled) this else drawWithContent {
        drawContent()
        val width = if (logo) minOf(size.width * .37f, size.height * 1.05f) else minOf(size.width * .26f, size.height * 1.22f)
        val brimY = if (logo) size.height * .18f else size.height * .11f
        withTransform({
            translate(size.width - width * .95f, brimY - width * .7f)
            scale(width / 100f, width / 100f, pivot = Offset.Zero)
            rotate(-13f, pivot = Offset(42f, 72f))
        }) {
            val crown = Path().apply {
                moveTo(10f, 70f); cubicTo(22f, 42f, 34f, 9f, 58f, 9f)
                cubicTo(77f, 9f, 87f, 26f, 89f, 42f)
                lineTo(75f, 47f); cubicTo(71f, 33f, 61f, 29f, 57f, 35f)
                cubicTo(54f, 47f, 61f, 61f, 66f, 72f); close()
            }
            drawPath(crown, Color(0xFFD82E35))
            drawPath(Path().apply {
                moveTo(16f, 67f); cubicTo(31f, 34f, 40f, 17f, 55f, 13f)
                cubicTo(38f, 33f, 37f, 48f, 38f, 70f); close()
            }, Color(0xFFEF4148))
            drawRoundRect(Color(0xFFD9DDE2), Offset(6f, 67f), Size(65f, 19f), CornerRadius(8f))
            drawRoundRect(Color(0xFFFFFBF5), Offset(6f, 64f), Size(65f, 18f), CornerRadius(8f))
            drawCircle(Color(0xFFD9DDE2), 12f, Offset(85f, 46f))
            drawCircle(Color(0xFFFFFBF5), 11f, Offset(84f, 43f))
        }
    }
