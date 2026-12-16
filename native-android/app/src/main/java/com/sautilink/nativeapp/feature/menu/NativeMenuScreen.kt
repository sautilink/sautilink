package com.sautilink.nativeapp.feature.menu

import com.sautilink.nativeapp.ui.theme.sautiChromeInk
import com.sautilink.nativeapp.ui.components.SautiCopyrightFooter

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.theme.SautiColors
import kotlinx.coroutines.CancellationException
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import com.sautilink.nativeapp.ui.components.SautiPreferenceCard
import com.sautilink.nativeapp.ui.components.SautiPreferenceRow
import com.sautilink.nativeapp.ui.components.SautiPreferenceHeading
import com.sautilink.nativeapp.ui.components.SautiPreferenceDivider
import com.sautilink.nativeapp.ui.components.SautiPreferenceChevron
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.profile.NativeProfilesClient
import com.sautilink.nativeapp.feature.profile.NativeProfile

/** Immediate menu action with restrained press feedback. */
@Composable
fun AnimatedHamburgerButton(openAtRest: Boolean = false, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) .96f else 1f,
        animationSpec = tween(90),
        label = "Menu press"
    )
    IconButton(
        onClick = onClick,
        modifier = Modifier.size(48.dp).graphicsLayer {
            scaleX = scale
            scaleY = scale
        },
        interactionSource = interaction
    ) {
        val menu = remember {
            androidx.compose.ui.graphics.vector.ImageVector.Builder("HomeMenu", 25.dp, 25.dp, 24f, 24f).apply {
                addPath(listOf(
                    androidx.compose.ui.graphics.vector.PathNode.MoveTo(4f, 8f),
                    androidx.compose.ui.graphics.vector.PathNode.LineTo(20f, 8f),
                    androidx.compose.ui.graphics.vector.PathNode.MoveTo(4f, 16f),
                    androidx.compose.ui.graphics.vector.PathNode.LineTo(20f, 16f)),
                    stroke = androidx.compose.ui.graphics.SolidColor(androidx.compose.ui.graphics.Color.Black),
                    strokeLineWidth = 1.6f, strokeLineCap = androidx.compose.ui.graphics.StrokeCap.Round)
            }.build()
        }
        Icon(if (openAtRest) Icons.Rounded.Close else menu,
            contentDescription = if (openAtRest) "Close menu" else "Open menu",
            modifier = Modifier.size(25.dp), tint = sautiChromeInk(), selected = openAtRest)
    }
}

private data class MenuDestination(val label: String, val icon: ImageVector, val key: String)

private val menuDestinations = listOf(
    MenuDestination("Marketplace", Icons.Rounded.Storefront, "marketplace"),
    MenuDestination("Live", Icons.Rounded.Sensors, "live"),
    MenuDestination("Saved", Icons.Rounded.Bookmark, "saved"),
    MenuDestination("Notifications", Icons.Rounded.NotificationsNone, "notifications"),
    MenuDestination("Settings", Icons.Rounded.Settings, "settings"),
    MenuDestination("Verification", Icons.Rounded.VerifiedUser, "verification"),
    MenuDestination("Privacy", Icons.Rounded.AdminPanelSettings, "privacy"),
    MenuDestination("Language", Icons.Rounded.Language, "language"),
    MenuDestination("Terms of Service", Icons.Rounded.Description, "terms"),
    MenuDestination("Community Guidelines", Icons.Rounded.GppGood, "community-guidelines"),
    MenuDestination("Appeals", Icons.Rounded.Gavel, "appeals"),
    MenuDestination("Help & Support", Icons.Rounded.SupportAgent, "help"),
    MenuDestination("About SautiLink", Icons.Rounded.Info, "about"),
    MenuDestination("Contact Us", Icons.Rounded.AlternateEmail, "contact"),
    MenuDestination("Report a Problem", Icons.Rounded.BugReport, "report"),
    MenuDestination("Theme", Icons.Rounded.DarkMode, "theme")
)

/** Compact native destinations with a shared icon language and event-driven press feedback. */
@Composable
fun NativeMenuScreen(
    auth: StagingAuthClient,
    isDark: Boolean,
    confirmedProfile: NativeProfile? = null,
    onProfileConfirmed: (NativeProfile?) -> Unit = {},
    onBack: () -> Unit,
    onProfile: () -> Unit,
    onMarketplace: () -> Unit,
    onLive: () -> Unit,
    onSaved: () -> Unit,
    onNotifications: () -> Unit,
    onSettings: () -> Unit,
    onVerification: () -> Unit,
    onPrivacy: () -> Unit,
    onLanguage: () -> Unit,
    onAppeals: () -> Unit = {},
    onWebsite: (String) -> Unit,
    onToggleTheme: () -> Unit,
    onSignOut: () -> Unit
) {
    var signOutDialog by remember { mutableStateOf(false) }
    val profileClient = remember(auth) { NativeProfilesClient(auth) }
    val accountId = auth.account?.id
    var ownProfile by remember(accountId) {
        mutableStateOf(confirmedProfile?.takeIf { it.id == accountId })
    }
    var profileLoading by remember(accountId) { mutableStateOf(accountId != null) }
    LaunchedEffect(accountId) {
        if (accountId == null) return@LaunchedEffect
        try {
            val loaded = profileClient.own()?.takeIf { it.id == accountId }
            if (auth.account?.id == accountId) {
                ownProfile = loaded
                onProfileConfirmed(loaded)
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Keep a confirmed same-account profile during a temporary read failure.
        } finally {
            profileLoading = false
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
        verticalArrangement = Arrangement.spacedBy(0.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back", Modifier.size(22.dp))
            }
            Text("Menu", style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold, textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                modifier = Modifier.weight(1f))
            Spacer(Modifier.size(48.dp))
        }
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 34.dp)
        ) {
            item {
                Surface(
                    onClick = onProfile,
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    tonalElevation = 0.dp,
                    shadowElevation = 0.dp,
                    border = androidx.compose.foundation.BorderStroke(
                        1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = .4f)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(Modifier.padding(16.dp).heightIn(min = 58.dp), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        // Auth metadata can retain an old name/handle after an identity update.
                        // Render only this account's confirmed profile; never invent an identity.
                        val display = ownProfile?.displayName?.takeIf { it.isNotBlank() }
                            ?: if (auth.account == null) "Sign in" else if (profileLoading) "Loading profile…" else "View your profile"
                        val handle = ownProfile?.username?.takeIf { it.isNotBlank() }
                        val initials = display.split(" ").filter { it.isNotBlank() }
                            .take(2).map { it.first().uppercaseChar() }.joinToString("").ifBlank { "SL" }
                        if (ownProfile?.hasAvatar == true && handle != null) {
                            AuthorizedImage(
                                auth = auth,
                                route = "/api/profile-media/$handle/avatar?v=${ownProfile?.avatarRevision}",
                                description = "$display profile picture",
                                modifier = Modifier.size(58.dp).clip(CircleShape),
                                fallback = { SautiAvatar(initials, Modifier.size(58.dp), SautiColors.Blue) }
                            )
                        } else if (ownProfile != null) {
                            SautiAvatar(initials, Modifier.size(58.dp), SautiColors.Blue)
                        } else {
                            Box(Modifier.size(58.dp).clip(CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceContainerHighest),
                                contentAlignment = Alignment.Center) {
                                Icon(Icons.Rounded.PersonOutline, null, Modifier.size(24.dp),
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(display, style = MaterialTheme.typography.titleMedium,
                                    modifier = Modifier.weight(1f, fill = false),
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                                SautiVerificationBadge(
                                    ownProfile?.verified == true,
                                    ownProfile?.badgeType ?: "standard",
                                    display, profileOwner = true
                                )
                            }
                            Text(
                                handle?.let { "@$it" } ?: if (auth.account == null) "Open your account" else "Tap to open",
                                style = MaterialTheme.typography.bodySmall,
                                maxLines = 1, overflow = TextOverflow.Ellipsis,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        SautiPreferenceChevron()
                    }
                }
            }
            val groups = listOf(
                "Account" to listOf("settings", "verification", "privacy", "notifications", "language"),
                "Discover" to listOf("marketplace", "live", "saved"),
                "Preferences" to listOf("theme"),
                "Support" to listOf("help", "contact", "report", "appeals"),
                "About SautiLink" to listOf("about", "terms", "community-guidelines")
            )
            groups.forEach { (heading, keys) ->
                item(key = heading) {
                    SautiPreferenceHeading(heading)
                    SautiPreferenceCard {
                        keys.forEachIndexed { index, key ->
                            val entry = menuDestinations.first { it.key == key }
                            val verified = key == "verification" && ownProfile?.verified == true
                            SautiPreferenceRow(if (verified) "Verified" else entry.label, entry.icon,
                                value = if (key == "theme") if (isDark) "Dark" else "Light" else null,
                                enabled = !verified) {
                                when (key) {
                                    "marketplace" -> onMarketplace()
                                    "live" -> onLive()
                                    "saved" -> onSaved()
                                    "notifications" -> onNotifications()
                                    "settings" -> onSettings()
                                    "verification" -> onVerification()
                                    "privacy" -> onPrivacy()
                                    "language" -> onLanguage()
                                    "appeals" -> onAppeals()
                                    "theme" -> onToggleTheme()
                                    "report" -> onWebsite("contact")
                                    else -> onWebsite(key)
                                }
                            }
                            if (index < keys.lastIndex) SautiPreferenceDivider()
                        }
                    }
                }
            }
            item(key = "products") {
                SautiPreferenceHeading("Other SautiLink Products")
                SautiPreferenceCard {
                    SautiPreferenceRow("Cloud Engine", Icons.Rounded.CloudQueue) { onWebsite("cloud-engine") }
                    SautiPreferenceDivider()
                    SautiPreferenceRow("Router Setup", Icons.Rounded.Router) { onWebsite("router-setup") }
                }
            }
            item(key = "sign-out") {
                Spacer(Modifier.height(20.dp))
                SautiPreferenceCard {
                    SautiPreferenceRow(if (auth.account == null) "Sign in" else "Log out",
                        if (auth.account == null) Icons.Rounded.Login else Icons.Rounded.Logout) {
                        if (auth.account == null) onProfile() else signOutDialog = true
                    }
                }
            }
            item { SautiCopyrightFooter() }
        }
    }
    if (signOutDialog) {
        AlertDialog(
            onDismissRequest = { signOutDialog = false },
        icon = { Icon(Icons.Rounded.Logout, null, tint = MaterialTheme.colorScheme.primary) },
        title = { Text("Log out of SautiLink?") },
            text = { Text("You'll need to sign in again to access your account.") },
            confirmButton = {
                TextButton(onClick = { signOutDialog = false; onSignOut() }) { Text("Log out") }
            },
            dismissButton = {
                TextButton(onClick = { signOutDialog = false }) { Text("Cancel") }
            }
        )
    }
}
