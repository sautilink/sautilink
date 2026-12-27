package com.sautilink.nativeapp.feature.verification

import com.sautilink.nativeapp.ui.components.SautiGlassDropdownMenu as DropdownMenu
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.platform.LocalContext
import com.sautilink.nativeapp.ui.components.SautiGlassAlertDialog
import com.sautilink.nativeapp.feature.profile.NativeProfileScreen
import java.io.File
import java.util.UUID
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.vector.ImageVector
import com.sautilink.nativeapp.ui.components.SautiIcon as Icon
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont as SautiHeaderFont
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.profile.NativeProfilesClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import org.json.JSONArray
import java.util.concurrent.TimeUnit

private class VerificationApi(private val auth: StagingAuthClient) {
    private val http = OkHttpClient.Builder().callTimeout(25, TimeUnit.SECONDS).build()
    suspend fun rpc(name: String, payload: JSONObject, expectedOwner: String? = auth.account?.id): JSONObject? {
        if (expectedOwner == null || auth.account?.id != expectedOwner) throw CancellationException("Verification account changed")
        val token = auth.accessTokenForStagingRead()
        if (auth.account?.id != expectedOwner) throw CancellationException("Verification account changed")
        return withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(auth.restOrigin + "rpc/$name")
                .header("Authorization", "Bearer $token")
                .header("apikey", auth.publicKeyForRead())
                .header("Accept", "application/json")
                .post(payload.toString().toRequestBody("application/json".toMediaType())).build()
            http.newCall(request).execute().use { response ->
                val body = response.body?.string()?.take(48_000).orEmpty()
                if (!response.isSuccessful) {
                    val code = runCatching { JSONObject(body).optString("message") }.getOrNull().orEmpty()
                    throw IllegalStateException(when {
                        code.contains("ALREADY_VERIFIED") -> "Your account is already verified."
                        code.contains("COOLDOWN") -> "Your reapplication waiting period has not ended."
                        code.contains("PROFILE_PHOTO_REQUIRED") -> "Add a profile photo that clearly shows your real face before applying."
                        code.contains("VERIFICATION_ARTICLE_REQUIRED") || code.contains("VERIFICATION_ARTICLES_REQUIRED") ->
                            "Add at least one independent news or blog article about this entity."
                        code.contains("EVIDENCE") -> "Add at least two distinct public evidence links."
                        code.contains("CONTACT") -> "Check your email, country code and phone number."
                        code.contains("SELFIE") -> "Please record your video selfie again."
                        code.contains("INVALID") -> "Please check your application details."
                        else -> "Unable to complete this request. Please review your information."
                    })
                }
                if (auth.account?.id != expectedOwner) throw CancellationException("Verification account changed")
                if (body.isBlank() || body == "null") null else JSONObject(body)
            }
        }
    }
}

/** Same verification lifecycle RPCs as the web, with an enforced verified-account lock. */
@Composable
fun NativeVerificationScreen(auth: StagingAuthClient, onBack: () -> Unit, onHome: () -> Unit = onBack) {
    val client = remember(auth) { VerificationApi(auth) }
    val profileClient = remember(auth) { NativeProfilesClient(auth) }
    val scope = rememberCoroutineScope()
    val accountId = auth.account?.id
    var applicantType by remember(accountId) { mutableStateOf(VerificationApplicantType.INDIVIDUAL) }
    var typeMenu by remember(accountId) { mutableStateOf(false) }
    var verified by remember(accountId) { mutableStateOf<Boolean?>(null) }
    var case by remember(accountId) { mutableStateOf<JSONObject?>(null) }
    var busy by remember(accountId) { mutableStateOf(false) }
    var message by remember(accountId) { mutableStateOf<String?>(null) }
    var legalName by remember(accountId) { mutableStateOf("") }
    var publicName by remember(accountId) { mutableStateOf("") }
    var category by remember(accountId) { mutableStateOf("") }
    var country by remember(accountId) { mutableStateOf("") }
    var facebook by remember(accountId) { mutableStateOf("") }
    var instagram by remember(accountId) { mutableStateOf("") }
    var tiktok by remember(accountId) { mutableStateOf("") }
    var youtube by remember(accountId) { mutableStateOf("") }
    var article by remember(accountId) { mutableStateOf("") }
    var reason by remember(accountId) { mutableStateOf("") }
    var accepted by remember(accountId) { mutableStateOf(false) }
    var revision by remember(accountId) { mutableIntStateOf(0) }
    val context = LocalContext.current
    val countries = remember { verificationCountries(context) }
    var countryCode by remember(accountId) { mutableStateOf("") }
    var dialCountry by remember(accountId) { mutableStateOf(countries.first { it.code == "TZ" }) }
    var picker by remember(accountId) { mutableStateOf<String?>(null) }
    var address by remember(accountId) { mutableStateOf("") }
    var email by remember(accountId) { mutableStateOf(auth.account?.email.orEmpty()) }
    var phone by remember(accountId) { mutableStateOf("") }
    var photoUnderstood by remember(accountId) { mutableStateOf(false) }
    var photoNotice by remember(accountId) { mutableStateOf(false) }
    var editingProfile by remember(accountId) { mutableStateOf(false) }
    var submittedNumber by remember(accountId) { mutableStateOf<String?>(null) }
    var selfie by remember(accountId) { mutableStateOf<File?>(null) }
    var selfieKey by remember(accountId) { mutableStateOf<String?>(null) }
    var selfieCameraOpen by remember(accountId) { mutableStateOf(false) }
    DisposableEffect(accountId) { onDispose { selfie?.delete() } }
    if (selfieCameraOpen) VerificationSelfieCamera(
        onClose = { selfieCameraOpen = false },
        onUpload = { recorded, progress ->
            val owner = accountId ?: throw IllegalStateException("Sign in to upload your video selfie.")
            val key = recorded.nameWithoutExtension
            uploadVerificationSelfie(auth, recorded, owner, key, progress)
            selfie?.delete()
            selfie = recorded
            selfieKey = "$owner/$key.mp4"
            selfieCameraOpen = false
        })

    if (editingProfile) {
        NativeProfileScreen(auth, onBack = { editingProfile = false }, onSignIn = onBack, initiallyEditing = true)
        return
    }

    LaunchedEffect(accountId, revision) {
        if (auth.account == null) { verified = false; return@LaunchedEffect }
        busy = true
        try {
            verified = profileClient.own()?.verified == true
            case = if (verified == true) null else client.rpc("get_my_verification_case", JSONObject(), accountId)
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (e: Exception) { message = e.message ?: "Could not check verification status." }
        finally { busy = false }
    }
    val active = case?.optString("status") in listOf("submitted", "reviewing")
    val previousVerificationRemoved = verified == false && case?.opt("verification_removed") == true
    val cooldown = case?.optString("status") == "rejected" && case?.optBoolean("can_reapply") != true
    val canApply = auth.account != null && verified == false && !active && !cooldown && !busy
    LaunchedEffect(canApply, applicantType) {
        if (canApply && applicantType == VerificationApplicantType.INDIVIDUAL && !photoUnderstood) photoNotice = true
    }
    if (photoNotice) SautiGlassAlertDialog(
        onDismissRequest = {}, title = { Text("Before you apply") },
        text = { Text("Your profile photo must clearly show your real face before you submit an Individual application. Applications with another person's photo, a logo or an image that does not show your face will be rejected.") },
        confirmButton = { TextButton(onClick = { photoUnderstood = true; photoNotice = false }) { Text("I Understand") } },
        dismissButton = { TextButton(onClick = { photoNotice = false; editingProfile = true }) { Text("Edit Profile") } })
    submittedNumber?.let { number -> SautiGlassAlertDialog(
        onDismissRequest = { submittedNumber = null }, title = { Text("Request submitted") },
        text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("You will receive a response within 14 days by email and in-app notifications. Continue using SautiLink and stay active while we review your application.")
            Text("Application ID: $number", fontWeight = FontWeight.SemiBold)
        } },
        confirmButton = { TextButton(onClick = { submittedNumber = null; onHome() }) { Text("Home") } },
        dismissButton = { TextButton(onClick = { submittedNumber = null }) { Text("Okay") } }) }
    picker?.let { selection ->
        val options = when (selection) {
            "profession" -> verificationProfessions.getValue(applicantType).map { it to it }
            "dial" -> countries.filter { it.dial.isNotBlank() }.map { it.code to "${it.name} (${it.dial})" }
            else -> countries.map { it.code to it.name }
        }
        VerificationPicker(if (selection == "profession") "Profession / Category" else if (selection == "dial") "Country code" else "Country", options,
            onSelect = { selected ->
                when (selection) {
                    "profession" -> category = selected
                    "dial" -> dialCountry = countries.first { it.code == selected }
                    else -> { countryCode = selected; country = countries.first { it.code == selected }.name
                        countries.firstOrNull { it.code == selected && it.dial.isNotBlank() }?.let { dialCountry = it } }
                }
                picker = null
            }, onDismiss = { picker = null })
    }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
            com.sautilink.nativeapp.ui.components.SautiHeaderAction(Icons.AutoMirrored.Rounded.ArrowBack, "Back", onBack)
            Text("Verification", fontFamily = SautiHeaderFont, style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .4f))
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(13.dp)) {
            Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surface) {
                Column(Modifier.fillMaxWidth().padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Surface(shape = RoundedCornerShape(17.dp),
                        color = MaterialTheme.colorScheme.primaryContainer) {
                        Icon(Icons.Rounded.VerifiedUser, null, Modifier.padding(13.dp).size(29.dp),
                            tint = MaterialTheme.colorScheme.primary, selected = verified == true)
                    }
                    Text("Let your identity stand out", style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold)
                    when {
                        verified == true -> Text("Your account is already verified. New requests are disabled.")
                        active -> Text("Your existing verification application is ${case?.optString("status")?.replace('_', ' ')}. " +
                            "You cannot submit a duplicate request.")
                        cooldown -> Text("Reapplication is available after ${case?.optInt("cooldown_days_remaining")} days.")
                        else -> Text("Submit your public identity and evidence for review. Approval is not guaranteed.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            style = MaterialTheme.typography.bodyMedium)
                    }
                    if (verified == false) Text("We will respond within 14 days by email and in-app notifications.",
                        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (case != null) {
                Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surface) {
                    Column(Modifier.padding(14.dp)) {
                        VerificationSectionTitle(if (previousVerificationRemoved) "Previous application" else "Application status",
                            Icons.Rounded.AssignmentTurnedIn)
                        Spacer(Modifier.height(8.dp))
                        Text("Application: ${case?.optString("case_number")}", style = MaterialTheme.typography.titleSmall)
                        Text("Status: ${case?.optString("status")}")
                        if (previousVerificationRemoved) Text(
                            "This is a historical application. Your checkmark was removed. To get verified again, complete a new application and review; previous approval does not guarantee approval again.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        case?.optString("staff_message")?.takeIf { it.isNotBlank() && it != "null" }
                            ?.let { Text(it) }
                    }
                }
            }
            if (message != null) Text(message.orEmpty(), color = MaterialTheme.colorScheme.error)
            VerificationSectionTitle("Applicant type", Icons.Rounded.Category)
            Box(Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { typeMenu = true }, enabled = canApply,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp), shape = RoundedCornerShape(16.dp)) {
                    Icon(if (applicantType.requiresArticle) Icons.Rounded.Business else Icons.Rounded.PersonOutline,
                        null, Modifier.size(21.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(applicantType.label, Modifier.weight(1f))
                    Icon(Icons.Rounded.ExpandMore, null)
                }
                DropdownMenu(expanded = typeMenu, onDismissRequest = { typeMenu = false }) {
                    VerificationApplicantType.entries.forEach { type ->
                        DropdownMenuItem(text = { Text(type.label) }, onClick = {
                            if (applicantType != type) { category = ""; photoUnderstood = false }
                            applicantType = type; typeMenu = false
                        },
                            leadingIcon = { Icon(if (type.requiresArticle) Icons.Rounded.Business else Icons.Rounded.PersonOutline, null) },
                            trailingIcon = { if (applicantType == type) Icon(Icons.Rounded.Check, null) })
                    }
                }
            }
            Text(if (applicantType.requiresArticle)
                "For brands, businesses, organisations and other entities. Provide public details and independent articles so we can understand and review the applicant."
                else "For individuals, public figures and politicians. Provide public identity and evidence for review.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            VerificationSectionTitle("Identity details", Icons.Rounded.PersonOutline)
            OutlinedTextField(legalName, { legalName = it.take(120) }, Modifier.fillMaxWidth(),
                label = { Text(if (applicantType.requiresArticle) "Legal business / entity name *" else "Full legal name *") },
                leadingIcon = { Icon(Icons.Rounded.PersonOutline, null, Modifier.size(21.dp)) },
                shape = RoundedCornerShape(16.dp), enabled = canApply, singleLine = true)
            OutlinedTextField(publicName, { publicName = it.take(120) }, Modifier.fillMaxWidth(),
                label = { Text(if (applicantType.requiresArticle) "Public / trading name (optional)" else "Public name (optional)") },
                leadingIcon = { Icon(Icons.Rounded.Badge, null, Modifier.size(21.dp)) },
                shape = RoundedCornerShape(16.dp), enabled = canApply)
            VerificationSelect("Profession / Category *", category, canApply, { picker = "profession" })
            VerificationSelect("Country *", country, canApply, { picker = "country" })
            if (applicantType != VerificationApplicantType.INDIVIDUAL) {
                OutlinedTextField(address, { address = it.take(500) }, Modifier.fillMaxWidth(), label = { Text("Business / Organisation address *") },
                    shape = RoundedCornerShape(16.dp), minLines = 2, enabled = canApply)
            }
            OutlinedTextField(email, { email = it.take(254) }, Modifier.fillMaxWidth(), label = { Text("Contact email *") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), singleLine = true, shape = RoundedCornerShape(16.dp), enabled = canApply)
            Text(if (applicantType == VerificationApplicantType.INDIVIDUAL) "Phone number *" else "Business phone number *", style = MaterialTheme.typography.labelLarge)
            VerificationPhoneFields(dialCountry.dial, phone, { phone = it.take(15) }, canApply, { picker = "dial" })
            VerificationSectionTitle("Public Evidence links (At least 2) *", Icons.Rounded.Link)
            Text("Each social account you provide must be Public, with at least 1,000 followers and 3 published posts. Private accounts are not accepted as social evidence.",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            VerificationSocialField(VerificationSocial.FACEBOOK, facebook, { facebook = it.take(80) }, canApply)
            VerificationSocialField(VerificationSocial.INSTAGRAM, instagram, { instagram = it.take(80) }, canApply)
            VerificationSocialField(VerificationSocial.TIKTOK, tiktok, { tiktok = it.take(80) }, canApply)
            VerificationSocialField(VerificationSocial.YOUTUBE, youtube, { youtube = it.take(80) }, canApply)
            VerificationArticleField(applicantType, article, { article = it.take(5500) }, canApply)
            OutlinedTextField(reason, { reason = it.take(2000) }, Modifier.fillMaxWidth(),
                label = { Text("Why should your account be verified? *") },
                leadingIcon = { Icon(Icons.Rounded.Description, null, Modifier.size(21.dp)) },
                shape = RoundedCornerShape(16.dp),
                minLines = 3, enabled = canApply)
            if (applicantType == VerificationApplicantType.INDIVIDUAL) {
                VerificationSectionTitle("Video Selfie *", Icons.Rounded.Videocam)
                Text("Record your face for up to 5 seconds. Recording stops automatically, then choose Upload or Retry. Your video is used to review your verification application.", style = MaterialTheme.typography.bodySmall)
                OutlinedButton(onClick = {
                    selfieCameraOpen = true
                }, enabled = canApply, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Rounded.Videocam, null, Modifier.size(21.dp)); Spacer(Modifier.width(8.dp))
                    Text(if (selfie != null) "Record again" else "Record Video Selfie")
                }
                if (selfie != null) Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Video selfie ready", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = { selfie?.delete(); selfie = null; selfieKey = null }, enabled = canApply) { Text("Remove") }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = accepted, onCheckedChange = { accepted = it }, enabled = canApply)
                Text("I agree to the verification review conditions and confirm my evidence is truthful.",
                    style = MaterialTheme.typography.bodySmall)
            }
            Button(
                onClick = {
                    val social = JSONObject()
                    val handles = listOf(VerificationSocial.FACEBOOK to facebook.trim(), VerificationSocial.INSTAGRAM to instagram.trim(),
                        VerificationSocial.TIKTOK to tiktok.trim(), VerificationSocial.YOUTUBE to youtube.trim())
                    val handleError = handles.firstNotNullOfOrNull { (platform, value) -> platform.error(value) }
                    if (handleError != null) { message = handleError; return@Button }
                    handles.filter { it.second.isNotBlank() }.forEach { (platform, value) -> social.put(platform.key, platform.url(value)) }
                    val articleUrls = article.lines().map { it.trim() }.filter { it.isNotEmpty() }.distinct()
                    val articles = JSONArray(articleUrls)
                    val socialUrls = handles.filter { it.second.isNotBlank() }.map { (platform, value) -> platform.url(value) }
                    val evidenceError = verificationEvidenceError(applicantType, socialUrls, articleUrls)
                    if (evidenceError != null) { message = evidenceError; return@Button }
                    if ((socialUrls + articleUrls).distinct().size < 2) { message = "Add at least two distinct public evidence links."; return@Button }
                    if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() ||
                        !phone.matches(Regex("[1-9][0-9]{5,13}")) || (dialCountry.dial + phone).length > 16) {
                        message = "Enter a valid contact email and phone number without a country code or leading 0."; return@Button
                    }
                    if (applicantType != VerificationApplicantType.INDIVIDUAL && address.trim().length < 5) {
                        message = "Enter your business or organisation address."; return@Button
                    }
                    if (legalName.trim().length < 2 || category !in verificationProfessions.getValue(applicantType) ||
                        countryCode.isBlank() || reason.trim().length < 20 || !accepted) {
                        message = "Complete the required application details and consent."; return@Button
                    }
                    if (applicantType == VerificationApplicantType.INDIVIDUAL && !photoUnderstood) { photoNotice = true; return@Button }
                    if (applicantType == VerificationApplicantType.INDIVIDUAL && selfieKey.isNullOrBlank()) {
                        message = "Record and upload your Video Selfie before submitting an Individual application."; return@Button
                    }
                    val requestedOwner = accountId ?: return@Button
                    busy = true; message = null
                    scope.launch {
                        try {
                            if (auth.account?.id != requestedOwner) throw CancellationException("Verification account changed")
                            val latestVerified = profileClient.own()?.verified == true
                            if (auth.account?.id != requestedOwner) throw CancellationException("Verification account changed")
                            if (latestVerified) {
                                verified = true; message = "Your account is already verified."
                            } else {
                                var uploadedSelfie = selfieKey
                                if (applicantType == VerificationApplicantType.INDIVIDUAL && selfie != null && uploadedSelfie == null) {
                                    val key = UUID.randomUUID().toString()
                                    uploadVerificationSelfie(auth, selfie!!, requestedOwner, key)
                                    uploadedSelfie = "$requestedOwner/$key.mp4"
                                    selfieKey = uploadedSelfie
                                }
                                val data = JSONObject()
                                    .put("p_account_type", applicantType.wire)
                                    .put("p_legal_name", legalName.trim())
                                    .put("p_public_name", publicName.trim())
                                    .put("p_account_category", category.trim())
                                    .put("p_country_code", countryCode)
                                    .put("p_contact_email", email.trim())
                                    .put("p_contact_phone", dialCountry.dial + phone)
                                    .put("p_address", if (applicantType.requiresArticle) address.trim() else "")
                                    .put("p_profile_photo_confirmed", photoUnderstood)
                                    .put("p_selfie_path", if (applicantType == VerificationApplicantType.INDIVIDUAL) uploadedSelfie ?: "" else "")
                                    .put("p_social_links", social)
                                    .put("p_article_links", articles)
                                    .put("p_reason", reason.trim())
                                    .put("p_terms_accepted", true)
                                    .put("p_social_proof_confirmed", false)
                                val result = client.rpc("submit_verification_application_v2", data, requestedOwner)
                                if (result?.optString("status") in listOf("submitted", "resubmitted")) {
                                    submittedNumber = result?.optString("case_number")?.takeIf { it.isNotBlank() }
                                    selfie?.delete(); selfie = null; selfieKey = null
                                }
                                message = null
                                revision++
                            }
                        } catch (cancelled: CancellationException) { throw cancelled
                        } catch (e: Exception) {
                            if (auth.account?.id == requestedOwner) message = e.message ?: "Could not submit the request."
                        } finally { if (auth.account?.id == requestedOwner) busy = false }
                    }
                },
                enabled = canApply,
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                shape = RoundedCornerShape(15.dp)
            ) {
                Icon(Icons.Rounded.VerifiedUser, null, Modifier.size(21.dp))
                Spacer(Modifier.width(8.dp))
                Text(if (busy) "Checking..." else "Submit verification request")
            }
            if (verified == true) {
                Text("Already verified - request unavailable",
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun VerificationSectionTitle(title: String, icon: ImageVector) {
    Row(Modifier.padding(top = 7.dp, bottom = 1.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, null, Modifier.size(21.dp), tint = MaterialTheme.colorScheme.primary)
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
    }
}
