package com.sautilink.nativeapp

import android.app.Application
import com.sautilink.nativeapp.feature.notifications.createNativePushChannels

class SautiLinkApplication : Application() {
    val productionAuth by lazy {
        com.sautilink.nativeapp.feature.auth.StagingAuthClient(BuildConfig.PRODUCTION_SUPABASE_PUBLISHABLE_KEY,
            this, com.sautilink.nativeapp.feature.auth.SautiBackend.PRODUCTION)
    }
    override fun onCreate() {
        super.onCreate()
        createNativePushChannels(this)
    }
}
