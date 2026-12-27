package com.sautilink.nativeapp.feature.verification

import android.content.Context
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Image
import androidx.compose.ui.Alignment
import androidx.compose.material.icons.rounded.Article
import com.sautilink.nativeapp.R
import com.sautilink.nativeapp.ui.components.SautiGlassAlertDialog
import org.json.JSONArray

internal data class VerificationCountry(val code: String, val name: String, val dial: String)

internal fun verificationCountries(context: Context): List<VerificationCountry> {
    val rows = JSONArray(context.assets.open("verification-countries.json").bufferedReader().use { it.readText() })
    val alphabetical = java.text.Collator.getInstance(java.util.Locale.ENGLISH)
    return List(rows.length()) { index -> rows.getJSONObject(index).let {
        VerificationCountry(it.getString("code"), it.getString("name"), it.getString("dial"))
    } }.sortedWith { left, right -> alphabetical.compare(left.name, right.name) }
}

internal val verificationProfessions = mapOf(
    VerificationApplicantType.INDIVIDUAL to listOf("Actor / Actress", "Artist", "Athlete", "Author / Writer", "Chef", "Content Creator", "Digital Creator", "Doctor / Health Professional", "Educator", "Entrepreneur", "Fashion Model", "Film Director / Producer", "Journalist", "Lawyer", "Musician", "Photographer", "Politician / Public Official", "Public Figure", "Researcher / Scientist", "Other Professional"),
    VerificationApplicantType.BUSINESS to listOf("Agriculture", "Automotive", "Beauty & Wellness", "Construction & Real Estate", "Education", "Entertainment & Media", "Finance", "Food & Beverage", "Healthcare", "Hospitality & Travel", "Legal & Professional Services", "Manufacturing", "Retail & E-commerce", "Sports & Fitness", "Technology", "Transport & Logistics", "Other Business"),
    VerificationApplicantType.BRAND to listOf("Beauty & Cosmetics", "Consumer Goods", "Entertainment", "Fashion & Clothing", "Food & Beverage", "Lifestyle", "Media & Publishing", "Music", "Sports", "Technology", "Travel", "Other Brand"),
    VerificationApplicantType.ENTITY to listOf("Embassy / Consulate", "Government Agency", "Government Department", "Local Government", "Public Authority", "Public Service", "Other Public Entity"),
    VerificationApplicantType.ORGANISATION to listOf("Charity / Foundation", "Community Organisation", "Educational Institution", "International Organisation", "Non-governmental Organisation", "Political Organisation", "Professional Association", "Religious Organisation", "Research Institution", "Sports Organisation", "Other Organisation"),
)

internal enum class VerificationSocial(val key: String, val title: String, val logo: Int, val handlePrefix: String, val origin: String) {
    FACEBOOK("facebook", "Facebook", R.drawable.ic_verification_facebook, "/", "https://www.facebook.com/"),
    INSTAGRAM("instagram", "Instagram", R.drawable.ic_verification_instagram, "/", "https://www.instagram.com/"),
    TIKTOK("tiktok", "TikTok", R.drawable.ic_verification_tiktok, "/@", "https://www.tiktok.com/@"),
    YOUTUBE("youtube", "YouTube", R.drawable.ic_verification_youtube, "/@", "https://www.youtube.com/@");

    fun error(value: String): String? {
        if (value.isBlank()) return null
        if (value.startsWith("@")) return "Enter your username without @."
        if (value.startsWith("http", ignoreCase = true) || value.startsWith("www.", ignoreCase = true) || value.any { it in "/:\\?#" }) return "Enter only your username, without a website URL."
        val valid = when (this) {
            FACEBOOK -> Regex("[A-Za-z0-9.]{5,50}").matches(value)
            INSTAGRAM -> Regex("[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?").matches(value) && !value.contains("..")
            TIKTOK -> Regex("[A-Za-z0-9_.]{2,24}").matches(value) && !value.endsWith('.')
            YOUTUBE -> Regex("[\\p{L}\\p{N}_.-]{3,30}").matches(value)
        }
        return if (valid) null else "Enter a valid $title username."
    }

    fun url(value: String): String = origin + android.net.Uri.encode(value)
}

@Composable
internal fun VerificationSelect(label: String, value: String, enabled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    OutlinedButton(onClick = onClick, enabled = enabled, modifier = modifier.fillMaxWidth().heightIn(min = 54.dp), contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp), shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp)) {
        Text(value.ifBlank { label }, Modifier.weight(1f), color = if (value.isBlank()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
        Icon(Icons.Rounded.ExpandMore, null)
    }
}

@Composable
internal fun VerificationPicker(title: String, options: List<Pair<String, String>>, onSelect: (String) -> Unit, onDismiss: () -> Unit) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(query, options) { options.filter { it.second.contains(query, ignoreCase = true) } }
    SautiGlassAlertDialog(onDismissRequest = onDismiss, title = { Text(title) }, confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } }, text = {
        Column {
            OutlinedTextField(query, { query = it }, label = { Text("Search") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            LazyColumn(Modifier.heightIn(max = 340.dp)) {
                items(filtered, key = { it.first }) { option ->
                    Text(option.second, Modifier.fillMaxWidth().clickable { onSelect(option.first) }.padding(vertical = 13.dp, horizontal = 4.dp))
                }
                if (filtered.isEmpty()) item { Text("No results", Modifier.padding(12.dp)) }
            }
        }
    })
}

@Composable
internal fun VerificationSocialField(platform: VerificationSocial, value: String, onChange: (String) -> Unit, enabled: Boolean) {
    val error = platform.error(value)
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = "${platform.title} username" },
        leadingIcon = {
            if (platform == VerificationSocial.TIKTOK) {
                Icon(painterResource(platform.logo), null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onSurface)
            } else Image(painterResource(platform.logo), platform.title, Modifier.size(22.dp))
        },
        prefix = { Text(platform.handlePrefix) }, placeholder = { Text("username", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .65f)) },
        isError = error != null, supportingText = error?.let { { Text(it) } },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp), singleLine = true, enabled = enabled)
}

@Composable
internal fun VerificationPhoneFields(code: String, phone: String, onPhoneChange: (String) -> Unit, enabled: Boolean, onCodeClick: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Box(Modifier.width(116.dp)) {
                OutlinedTextField(code, {}, Modifier.fillMaxWidth(), label = { Text("Code") },
                    readOnly = true, singleLine = true, enabled = enabled, shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp),
                    trailingIcon = { Icon(Icons.Rounded.ExpandMore, null, Modifier.size(18.dp)) })
                Box(Modifier.matchParentSize().clickable(enabled = enabled, onClickLabel = "Choose country calling code", onClick = onCodeClick))
            }
            OutlinedTextField(phone, onPhoneChange, Modifier.weight(1f), placeholder = { Text("712345678") },
                label = { Text("Phone number") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), singleLine = true,
                shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp), enabled = enabled)
        }
        Text("Enter your phone number without the country code or leading 0.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun VerificationArticleField(type: VerificationApplicantType, value: String, onChange: (String) -> Unit, enabled: Boolean) {
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth(),
        label = { Text(if (type.requiresArticle) "Independent article URLs * (1-5, one per line)" else "Independent article URLs (optional, up to 5)") },
        leadingIcon = { Icon(Icons.Rounded.Article, null, Modifier.size(21.dp)) },
        shape = androidx.compose.foundation.shape.RoundedCornerShape(16.dp), minLines = 3, enabled = enabled)
}
