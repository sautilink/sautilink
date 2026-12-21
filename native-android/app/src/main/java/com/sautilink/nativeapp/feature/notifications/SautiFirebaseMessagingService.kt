package com.sautilink.nativeapp.feature.notifications

import android.app.PendingIntent
import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.R

class SautiFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        NativePushManager.onNewToken(this)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        if (message.data["type"] == "announcement") NativeAnnouncementsSignals.refreshes.tryEmit(Unit)
        showNativePushNotification(this, message.data, message.notification?.title, message.notification?.body)
    }
}

internal fun showNativePushNotification(context: android.content.Context, data: Map<String, String>, title: String?, body: String?) {
    if (data["type"] == "announcement" && data["expires_at"]?.let { runCatching { java.time.Instant.parse(it).toEpochMilli() <= System.currentTimeMillis() }.getOrDefault(true) } != false) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    if (!NativePushManager.permissionGranted(context)) return
    val tone = NativePushSound.forType(data["type"])
    val route = NativePushManager.safeRoute(data["route"]) ?: "/notifications"
    val copy = nativePushCopy(data, title, body)
    val intent = Intent(context, MainActivity::class.java)
        .putExtra(MainActivity.EXTRA_PUSH_ROUTE, route)
        .apply { if (data["type"] == "announcement") putExtra("sautilink_announcement_receipt", data["source_id"]) }
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val tag = nativePushNotificationTag(data)
    // PendingIntent identity includes the group, avoiding hash collisions.
    if (tag != null) intent.data = android.net.Uri.parse("sautilink://notification/$tag")
    val id = if (tag != null) 0 else (System.currentTimeMillis() and 0x7fffffff).toInt()
    val pending = PendingIntent.getActivity(context, id, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val notification = NotificationCompat.Builder(context, tone.channelId)
        .setSmallIcon(R.drawable.ic_stat_sautilink)
        .setContentTitle(copy.title).setContentText(com.sautilink.nativeapp.feature.stickers.stickerSummary(copy.body))
        .setContentIntent(pending).setAutoCancel(true)
        .setStyle(NotificationCompat.BigTextStyle().bigText(com.sautilink.nativeapp.feature.stickers.stickerSummary(copy.body)))
        .setOnlyAlertOnce(tag != null)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .apply { if (data["type"] == "announcement") {
            data["expires_at"]?.let { expiry -> runCatching { setTimeoutAfter((java.time.Instant.parse(expiry).toEpochMilli() - System.currentTimeMillis()).coerceAtLeast(1)) } }
        } }
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .build()
    try {
        if (tag != null) NotificationManagerCompat.from(context).notify(tag, id, notification)
        else NotificationManagerCompat.from(context).notify(id, notification)
    } catch (_: SecurityException) {
        // Permission can be revoked between the check and posting the notification.
    }
}
