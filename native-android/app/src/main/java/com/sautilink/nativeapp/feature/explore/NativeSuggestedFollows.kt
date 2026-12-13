package com.sautilink.nativeapp.feature.explore

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PeopleOutline
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.ui.components.*
import com.sautilink.nativeapp.ui.theme.SautiColors
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Only mounted after confirmed registration; Skip and Next finish this optional step. */
@Composable
internal fun NativeSuggestedFollows(auth: StagingAuthClient, operationScope: CoroutineScope,
    onSkip: () -> Unit, onNext: () -> Unit) {
    val owner = auth.account?.id
    val client = remember(auth) { NativeExploreClient(auth) }
    val follows = rememberExploreFollows(auth)
    var people by remember(owner) { mutableStateOf(emptyList<ExplorePerson>()) }
    var loading by remember(owner) { mutableStateOf(true) }
    var error by remember(owner) { mutableStateOf<String?>(null) }
    var revision by remember(owner) { mutableIntStateOf(0) }
    LaunchedEffect(owner, revision) {
        if (owner == null) return@LaunchedEffect
        loading = true; error = null
        try {
            val loaded = client.suggestedPeople()
            if (auth.account?.id == owner) people = loaded
            follows.load(loaded.map { it.id })
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (_: Exception) { if (auth.account?.id == owner) error = "Suggestions couldn't load. Try again or continue." }
        finally { loading = false }
    }
    BackHandler(onBack = onSkip)
    SuggestedSautiLinkersContent(people, loading, error, follows::state,
        onFollow = { person -> operationScope.launch {
            if (follows.state(person.id).readFailed) follows.load(listOf(person.id), retry = true)
            else follows.toggle(person)
        } }, onRetry = { revision++ }, onSkip = onSkip, onNext = onNext,
        avatar = { person ->
            val initials = person.name.split(" ").filter { it.isNotBlank() }.take(2)
                .joinToString("") { it.take(1).uppercase() }.ifBlank { "SL" }
            if (person.hasAvatar) AuthorizedImage(auth, "/api/profile-media/${person.username}/avatar",
                "${person.name}'s avatar", Modifier.size(42.dp).clip(CircleShape),
                fallback = { SautiAvatar(initials, Modifier.size(42.dp), SautiColors.Blue) })
            else SautiAvatar(initials, Modifier.size(42.dp), SautiColors.Blue)
        })
}

@Composable
internal fun SuggestedSautiLinkersContent(people: List<ExplorePerson>, loading: Boolean,
    error: String?, followState: (String) -> ExploreFollowState, onFollow: (ExplorePerson) -> Unit,
    onRetry: () -> Unit, onSkip: () -> Unit, onNext: () -> Unit,
    avatar: @Composable (ExplorePerson) -> Unit = { SautiAvatar(it.name.take(1), Modifier.size(42.dp), SautiColors.Blue) }) {
    Box(Modifier.fillMaxSize().safeDrawingPadding().padding(16.dp), contentAlignment = Alignment.Center) {
        Surface(Modifier.widthIn(max = 520.dp).fillMaxWidth().fillMaxHeight(),
            shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(.75.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = .45f))) {
            Column {
                Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 22.dp, bottom = 15.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(shape = RoundedCornerShape(13.dp), color = SautiColors.Blue.copy(alpha = .1f)) {
                        SautiIcon(Icons.Rounded.PeopleOutline, null, Modifier.padding(10.dp).size(23.dp),
                            tint = MaterialTheme.colorScheme.primary)
                    }
                    Text("Suggested Profiles to follow", fontFamily = SautiCategoryHeaderFont,
                        fontWeight = FontWeight.Black, fontSize = 21.sp, lineHeight = 26.sp)
                    Text("Find your people. Follow a few voices to start your feed.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(vertical = 4.dp)) {
                    if (error != null) item {
                        Column(Modifier.padding(20.dp)) {
                            Text(error, style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            TextButton(onClick = onRetry) { Text("Retry") }
                        }
                    }
                    if (!loading && error == null && people.isEmpty()) item {
                        Text("You're all set. Explore SautiLink to find more people.", Modifier.padding(20.dp),
                            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    items(people, key = { it.id }) { person ->
                        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            avatar(person)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(person.name, Modifier.weight(1f, fill = false),
                                        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    SautiVerificationBadge(person.verified, person.badgeType, person.name)
                                }
                                Text("@${person.username}", style = MaterialTheme.typography.bodySmall,
                                    maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            ExploreFollowButton(followState(person.id), onClick = { onFollow(person) })
                        }
                    }
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .45f))
                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = onSkip) { Text("Skip") }
                    Button(onClick = onNext, shape = SautiActionButtonShape,
                        colors = ButtonDefaults.buttonColors(containerColor = SautiColors.Blue, contentColor = Color.White),
                        contentPadding = PaddingValues(horizontal = 28.dp, vertical = 8.dp)) { Text("Next") }
                }
            }
        }
    }
}
