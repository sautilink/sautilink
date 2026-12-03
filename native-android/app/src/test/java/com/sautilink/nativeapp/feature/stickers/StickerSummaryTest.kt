package com.sautilink.nativeapp.feature.stickers

import org.junit.Assert.*
import org.junit.Test

class StickerSummaryTest {
    @Test fun roomAndMessagePreviewsReplaceNotoAndMotionTransportTokens() {
        assertEquals("😍 Sticker", stickerSummary("[[sl-sticker:noto-1f60d]]"))
        assertEquals("Hello Sticker", stickerSummary("Hello :slv-heart:"))
        assertEquals("Sticker", stickerSummary("[[sl-sticker:telemoji-wave]]"))
    }
    @Test fun joinedEmojiAndCaptionSurviveWithoutChangingTheStoredBody() {
        val body = "Yes [[sl-sticker:noto-1f469-200d-1f4bb]]!"
        assertEquals("Yes 👩‍💻 Sticker!", stickerSummary(body))
        assertTrue(body.contains("[[sl-sticker:"))
        assertEquals("Plain caption 😍", stickerSummary("Plain caption 😍"))
    }
    @Test fun truncatedListTokensNeverLeakTechnicalMarkers() {
        assertEquals("Sent Sticker", stickerSummary("Sent [[sl-sticker:noto-1f6"))
        assertEquals("Sticker", stickerSummary(":slv-hap"))
    }
    @Test fun unknownOrInvalidEmojiIdsUseReadableFallbacks() {
        for (id in listOf("unknown", "noto-d800", "noto-110000", "noto-000a", "noto-ffffffff")) {
            assertEquals("Sticker", stickerSummary("[[sl-sticker:$id]]"))
        }
    }
}
