package com.sautilink.nativeapp.ui

import android.app.Notification
import android.app.NotificationManager
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.feature.notifications.NativePushManager
import com.sautilink.nativeapp.feature.notifications.createNativePushChannels
import com.sautilink.nativeapp.feature.notifications.showNativePushNotification
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

class GroupedPushNotificationDeviceTest {
    @Test fun foregroundDeliveryReplacesTheSamePanelGroupWithoutTouchingOtherNotifications() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(NativePushManager.permissionGranted(context))
        val manager = context.getSystemService(NotificationManager::class.java)
        val tag = "sl:00000000-0000-4000-8000-000000000001:like:00000000-0000-4000-8000-000000000002"
        val data = mapOf("notification_tag" to tag, "type" to "like", "route" to "/home")
        createNativePushChannels(context)
        manager.cancel(tag, 0)
        try {
            showNativePushNotification(context, data, "SautiLink Preview test", "@preview liked your post.")
            showNativePushNotification(context, data, "SautiLink Preview test", "@preview and 2 others liked your post.")
            val deadline = android.os.SystemClock.elapsedRealtime() + 3000L
            while (manager.activeNotifications.none { it.tag == tag && it.notification.extras.getCharSequence(Notification.EXTRA_TEXT)?.contains("2 others") == true }
                && android.os.SystemClock.elapsedRealtime() < deadline) android.os.SystemClock.sleep(30L)
            val grouped = manager.activeNotifications.filter { it.tag == tag }
            assertEquals(1, grouped.size)
            assertEquals(0, grouped.single().id)
            assertEquals("@preview and 2 others liked your post.", grouped.single().notification.extras.getCharSequence(Notification.EXTRA_TEXT).toString())
            assertEquals(Notification.VISIBILITY_PRIVATE, grouped.single().notification.visibility)
        } finally { manager.cancel(tag, 0) }
    }
}
