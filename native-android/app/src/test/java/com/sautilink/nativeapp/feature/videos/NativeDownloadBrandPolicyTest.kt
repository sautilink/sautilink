package com.sautilink.nativeapp.feature.videos

import org.junit.Assert.*
import org.junit.Test

class NativeDownloadBrandPolicyTest {
    @Test fun keepsPortraitSquareAndLandscapeWithoutUpscaling() {
        for((w,h) in listOf(1080 to 1920,1080 to 1350,720 to 720,1920 to 1080,360 to 640))
            assertEquals(DownloadBrandFrame(w,h),downloadBrandFrame(w,h))
        assertEquals(DownloadBrandFrame(1920,1080),downloadBrandFrame(3840,2160))
        assertEquals(DownloadBrandFrame(1080,1920),downloadBrandFrame(2160,3840))
        assertEquals(DownloadBrandFrame(1080,1348),downloadBrandFrame(1081,1349))
    }
    @Test fun alternatesCornersWithSmoothFadeForShortAndLongVideos() {
        for(duration in listOf(2_000_000L,30_000_000L,180_000_000L)) {
            val hold=minOf(8_000_000L,duration/2)
            assertFalse(downloadBrandMotion(hold/2,duration).right)
            assertTrue(downloadBrandMotion(hold+hold/2,duration).right)
            assertEquals(0f,downloadBrandMotion(hold,duration).alpha,.0001f)
            assertTrue(downloadBrandMotion(hold+50_000,duration).alpha < downloadBrandMotion(hold+200_000,duration).alpha)
            for(t in 0..100) {
                val motion=downloadBrandMotion(duration*t/100,duration)
                assertTrue(motion.alpha in 0f..1f)
                assertTrue(motion.scale in .95f..1.01f)
                assertTrue(kotlin.math.abs(motion.drift)<=.00301f)
            }
        }
    }
    @Test fun extremeAspectRatiosFitCompleteOutroRatherThanCropItsBranding() {
        assertTrue(downloadOutroCanFill(DownloadBrandFrame(1920,1080)))
        assertTrue(downloadOutroCanFill(DownloadBrandFrame(1080,1920)))
        assertFalse(downloadOutroCanFill(DownloadBrandFrame(1920,400)))
        assertFalse(downloadOutroCanFill(DownloadBrandFrame(400,1920)))
    }
}
