package com.sautilink.nativeapp.feature.posts

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import com.sautilink.nativeapp.MainActivity
import com.sautilink.nativeapp.R
import kotlinx.coroutines.*

/** User-initiated uploads survive Home, calls, screen-off and task removal. Android
 * requires a foreground notification; this low-importance channel makes no sound.
 * No automatic publishing, credentials, media URLs or account IDs in notifications/intents.
 */
class NativePostUploadService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var session: NativePostUploadSession? = null
    private var watcher: Job? = null
    private var lastStart = 0
    private var promoted = false
    private var wakeLock: PowerManager.WakeLock? = null
    private val manager get() = getSystemService(NotificationManager::class.java)
    override fun onCreate() {
        super.onCreate()
        manager.cancel(RESULT_NOTIFICATION)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Media uploads", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Progress of media you choose to upload"
            setSound(null, null); enableVibration(false); enableLights(false)
        })
        try {
            val notification = notification(0)
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            else startForeground(NOTIFICATION, notification)
            promoted = true
            wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,
                "SautiLink:MediaUpload").apply { acquire(45 * 60 * 1000L) }
        } catch (_: Exception) { stopSelf() }
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        lastStart = startId
        val selected = NativePostUploadSessions.find(intent?.getStringExtra(EXTRA_SESSION))
        if (!promoted) {
            selected?.items?.value?.filter { it.status == "Preparing" }?.forEach { item ->
                selected.update(item.localId) { it.copy(status = "Failed", error = "Return to SautiLink and retry upload.") }
            }
            finish()
            return START_NOT_STICKY
        }
        if (selected == null || !selected.current()) {
            selected?.clear()
            if (session?.running() != true) finish()
            return START_NOT_STICKY
        }
        if (session !== selected) session?.clear()
        session = selected
        selected.startPending(scope)
        if (watcher?.isActive != true) watcher = scope.launch {
            var lastProgress = -1
            var lastWaiting: Boolean? = null
            while (isActive) {
                val active = session ?: break
                if (!active.current()) { active.clear(); break }
                if (!active.running()) break
                val progress = active.progress()
                val waiting = !nativePostUploadConnected(this@NativePostUploadService)
                if (progress != lastProgress || waiting != lastWaiting) {
                    manager.notify(NOTIFICATION, notification(progress, waiting))
                    lastProgress = progress
                    lastWaiting = waiting
                }
                delay(250)
            }
            watcher = null
            val completed = session?.takeIf { it.current() && it.items.value.isNotEmpty() }
            if (completed != null) {
                val success = completed.items.value.all { it.status == "Ready" }
                val failed = completed.items.value.any { it.status == "Failed" }
                if (success || failed) manager.notify(RESULT_NOTIFICATION,
                    NotificationCompat.Builder(this@NativePostUploadService, CHANNEL)
                        .setSmallIcon(R.drawable.ic_stat_sautilink)
                        .setContentTitle(if (success) "Media uploaded successfully" else "Some media could not upload")
                        .setContentText(if (success) "Your media is ready. Return to finish your post." else "Return to SautiLink to retry your upload.")
                        .setContentIntent(openApp()).setAutoCancel(true).setSilent(true).build())
            }
            finish()
        }
        return START_NOT_STICKY
    }
    private fun notification(progress: Int, waiting: Boolean = false): Notification {
        return NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_sautilink)
            .setContentTitle("Uploading to SautiLink")
            .setContentText(if (waiting) "$progress% · Waiting for connection. Upload will resume."
                else if (progress == 0) "Preparing your media…" else "$progress% · You can keep using your phone")
            .setProgress(100, progress, progress == 0).setContentIntent(openApp()).setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setSilent(true).setOnlyAlertOnce(true).setCategory(NotificationCompat.CATEGORY_PROGRESS).build()
    }
    private fun openApp(): PendingIntent = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun finish() {
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelfResult(lastStart)
    }
    override fun onTimeout(startId: Int, fgsType: Int) { scope.cancel(); finish() }
    override fun onDestroy() {
        scope.cancel()
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        super.onDestroy()
    }
    override fun onBind(intent: Intent?): IBinder? = null
    companion object {
        internal const val EXTRA_SESSION = "upload_session"
        internal const val CHANNEL = "sautilink_media_uploads_v1"
        private const val NOTIFICATION = 4107
        internal const val RESULT_NOTIFICATION = 4108
    }
}
