package com.sautilink.nativeapp.feature.notifications

import android.os.SystemClock
import android.app.Activity
import android.content.Context
import org.json.JSONArray
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.style.TextDecoration
import com.sautilink.nativeapp.feature.browser.NativeWebBrowserActivity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import com.sautilink.nativeapp.ui.components.SautiGlassBackdrop
import com.sautilink.nativeapp.ui.components.SautiGlassWindowBlur
import com.sautilink.nativeapp.ui.components.sautiGlassContainerColor
import com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.Popup
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.TimeUnit

internal object NativeAnnouncementsSignals { val refreshes=MutableSharedFlow<Unit>(extraBufferCapacity=1) }

internal data class NativeAnnouncement(
    val id: String, val title: String, val body: String, val action: String, val route: String,
    val banner: Boolean, val popup: Boolean, val inbox: Boolean, val mandatory: Boolean,
    val expiresAtElapsed: Long, val events: Set<String>, val language: String,
    val actions:List<AnnouncementAction> = emptyList(), val links:List<AnnouncementInlineLink> = emptyList(),
    val policy:AnnouncementPolicy? = null, val decision:String? = null
) {
    fun active(now: Long = SystemClock.elapsedRealtime()) = now < expiresAtElapsed
    val acknowledged get() = "acknowledged" in events
    val automaticallyVisible get() = if(policy!=null)decision!="accepted" else !acknowledged && (mandatory || ("read" !in events && "dismissed" !in events))
}

/** Independent of media, feed ranking and Firebase. Every request is scoped to the current account. */
internal class NativeAnnouncementsClient(private val auth: StagingAuthClient,context:Context?=null) {
    private val preferences=context?.applicationContext?.getSharedPreferences("sautilink_policy_notices",Context.MODE_PRIVATE)
    private val owner=auth.account?.id
    private val cacheKey="pending:$owner"
    private val acceptedKey="accepted:$owner"
    fun cachedPolicies():List<NativeAnnouncement> = runCatching {
        if(owner==null||auth.account?.id!=owner)return emptyList()
        val rows=JSONArray(preferences?.getString(cacheKey,"[]")?:"[]")
        for(n in 0 until rows.length()){val row=rows.getJSONObject(n);row.put("expires_in_ms",(row.optLong("cached_expiry")-System.currentTimeMillis()).coerceAtLeast(0))}
        parseFeed(JSONObject().put("protocol","sautilink-announcements-v1").put("items",rows))
    }.getOrDefault(emptyList())
    private fun cachePolicies(result:JSONObject) {
        if(owner==null||auth.account?.id!=owner)return
        val accepted=preferences?.getStringSet(acceptedKey,emptySet()).orEmpty()
        val rows=result.optJSONArray("items")?:JSONArray();val pending=JSONArray()
        for(n in 0 until rows.length()){val row=rows.optJSONObject(n)?:continue
            if(row.optJSONObject("policy")!=null&&row.optString("decision")!="accepted"&&row.optString("id") !in accepted){
                row.put("cached_expiry",System.currentTimeMillis()+row.optLong("expires_in_ms").coerceIn(0,366L*86400000));pending.put(row)
            }
        }
        preferences?.edit()?.putString(cacheKey,pending.toString())?.apply()
    }
    companion object { private val http=OkHttpClient.Builder().callTimeout(15,TimeUnit.SECONDS).build() }
    suspend fun rpc(name:String,body:JSONObject=JSONObject()):String {
        val owner=auth.account?.id ?: error("Sign in to see announcements.")
        val token=auth.accessTokenForStagingRead()
        val result=withContext(Dispatchers.IO) {
            val request=Request.Builder().url(auth.restOrigin+"rpc/"+name)
                .header("apikey",auth.publicKeyForRead()).header("Authorization","Bearer $token")
                .header("Cache-Control","no-store")
                .post(body.toString().toRequestBody("application/json".toMediaType())).build()
            http.newCall(request).execute().use { response ->
                if(!response.isSuccessful)error("Announcements are temporarily unavailable. Please try again.")
                val source=response.body?.source() ?: error("No announcement response.")
                if(source.request(1_000_001))error("Announcement response too large.")
                val bytes=source.readByteArray()
                if(bytes.size>1_000_000)error("Announcement response too large.")
                String(bytes,Charsets.UTF_8)
            }
        }
        if(auth.account?.id!=owner)error("Account changed.")
        return result
    }
    suspend fun feed():List<NativeAnnouncement> {
        val result=JSONObject(rpc("announcement_feed_v2",JSONObject().put("p_platform","android")))
        val parsed=parseFeed(result);cachePolicies(result);return parsed
    }
    private fun parseFeed(result:JSONObject):List<NativeAnnouncement> {
        if(result.optString("protocol")!="sautilink-announcements-v1")return emptyList()
        val rows=result.optJSONArray("items") ?: return emptyList()
        val now=SystemClock.elapsedRealtime()
        return (0 until rows.length()).mapNotNull { index ->
            val row=rows.optJSONObject(index) ?: return@mapNotNull null
            val ttl=row.optLong("expires_in_ms",0).coerceIn(0,366L*86400000)
            val route=NativePushManager.safeRoute(row.optString("route")) ?: return@mapNotNull null
            val channels=row.optJSONObject("channels") ?: JSONObject()
            val events=row.optJSONArray("events")
            val actionRows=row.optJSONArray("actions")
            val actions=(0 until minOf(actionRows?.length()?:0,3)).mapNotNull{n->
                val a=actionRows?.optJSONObject(n)?:return@mapNotNull null
                val kind=a.optString("kind");val destination=safeAnnouncementDestination(a.optString("destination"))
                if(kind !in setOf("open","read","accept","decline")||a.optString("id").isBlank()||a.optString("label").isBlank()||(kind=="open"&&destination==null))null
                else AnnouncementAction(a.optString("id"),kind,a.optString("label").take(40),destination)
            }
            val linkRows=row.optJSONArray("links")
            val links=(0 until minOf(linkRows?.length()?:0,8)).mapNotNull{n->
                val link=linkRows?.optJSONObject(n)?:return@mapNotNull null
                val destination=safeAnnouncementDestination(link.optString("destination"))?:return@mapNotNull null
                link.optString("text").takeIf{it.isNotBlank()}?.let{AnnouncementInlineLink(it.take(100),destination)}
            }
            val policy=row.optJSONObject("policy")?.let{AnnouncementPolicy(it.optString("key"),it.optString("version"),it.optString("decline_rule"))}
            if(policy!=null&&(!actions.any{it.kind=="accept"}||!actions.any{it.kind=="decline"}))return@mapNotNull null
            NativeAnnouncement(row.getString("id"),row.optString("title").take(200),row.optString("body").take(4000),
                row.optString("action_label").take(80),route,channels.optBoolean("banner"),channels.optBoolean("popup"),
                channels.optBoolean("inbox"),row.optBoolean("mandatory"),now+ttl,
                (0 until (events?.length() ?: 0)).map{events!!.optString(it)}.toSet(),row.optString("language","en"),actions,links,policy,row.optString("decision").takeIf{it in setOf("accepted","declined")})
        }.filter{it.active()}
    }
    suspend fun receipt(id:String,event:String):Boolean = rpc("announcement_receipt_v1",JSONObject()
        .put("p_recipient",id).put("p_event",event).put("p_platform","android")).trim()=="true"
    suspend fun action(id:String,action:String):Boolean {
        val ok=rpc("announcement_action_v2",JSONObject().put("p_recipient",id).put("p_action",action).put("p_platform","android")).trim()=="true"
        if(ok){val cached=cachedPolicies();val item=cached.firstOrNull{it.id==id};val kind=item?.actions?.firstOrNull{it.id==action}?.kind
            if(kind=="accept"){
                val accepted=preferences?.getStringSet(acceptedKey,emptySet()).orEmpty()+id
                val rows=JSONArray(preferences?.getString(cacheKey,"[]")?:"[]");val pending=JSONArray()
                for(n in 0 until rows.length())if(rows.getJSONObject(n).optString("id")!=id)pending.put(rows.getJSONObject(n))
                preferences?.edit()?.putStringSet(acceptedKey,accepted)?.putString(cacheKey,pending.toString())?.apply()
            }else if(kind=="decline"){
                val rows=JSONArray(preferences?.getString(cacheKey,"[]")?:"[]")
                for(n in 0 until rows.length())if(rows.getJSONObject(n).optString("id")==id)rows.getJSONObject(n).put("decision","declined")
                preferences?.edit()?.putString(cacheKey,rows.toString())?.apply()
            }
        }
        return ok
    }
    suspend fun received(items:List<NativeAnnouncement>) {
        val ids=items.filter{"received" !in it.events}.map{it.id}
        if(ids.isNotEmpty())rpc("announcement_receive_v1",JSONObject().put("p_recipients",org.json.JSONArray(ids)).put("p_platform","android"))
    }
    suspend fun preferences(language:String?=null,country:String?=null,updates:Boolean?=null):JSONObject = JSONObject(rpc("announcement_preferences_v1",JSONObject().apply {
        language?.let{put("p_language",it)};country?.let{put("p_country",it)};updates?.let{put("p_updates",it)}
    }))
}

@Composable
internal fun NativeAnnouncementsHost(auth:StagingAuthClient,visible:Boolean,onNavigate:(String)->Unit) {
    val owner=auth.account?.id
    val context=LocalContext.current
    val client=remember(auth,owner,context){NativeAnnouncementsClient(auth,context)}
    val scope=rememberCoroutineScope()
    var items by remember(owner){mutableStateOf(client.cachedPolicies())}
    var selected by remember(owner){mutableStateOf<NativeAnnouncement?>(null)}
    var handled by remember(owner){mutableStateOf(setOf<String>())}
    var clock by remember{mutableLongStateOf(SystemClock.elapsedRealtime())}
    LaunchedEffect(owner,visible) {
        if(owner==null||!visible)return@LaunchedEffect
        merge(flow { emit(Unit);while(true){delay(60_000);emit(Unit)} }, NativeAnnouncementsSignals.refreshes).collect {
            try {val fresh=client.feed();if(auth.account?.id==owner){items=fresh;client.received(fresh)}}
            catch(cancelled:CancellationException){throw cancelled}catch(_:Exception){/* Existing app stays usable when announcements are offline. */}
        }
    }
    LaunchedEffect(owner,visible,items){if(visible&&items.isNotEmpty())while(true){clock=SystemClock.elapsedRealtime();delay(1000)}}
    val active=items.filter{it.active(clock)}
    val automatic=active.firstOrNull{it.popup&&it.automaticallyVisible&&it.id !in handled}
    val shown=selected?.takeIf{it.active(clock)&&active.any{fresh->fresh.id==it.id}} ?: automatic
    if(visible&&shown!=null){
        NativeAnnouncementDialog(shown,client::receipt,onDismiss={handled=handled+shown.id;selected=null},onNavigate={onNavigate(shown.route)},onAction=client::action,onDestination=onNavigate)
    }else if(visible){
        val banner=active.firstOrNull{it.banner&&it.automaticallyVisible&&it.id !in handled}
        if(banner!=null) {
            LaunchedEffect(banner.id){runCatching{client.receipt(banner.id,"displayed")}}
            Popup(alignment=Alignment.TopCenter) {
                ElevatedCard(Modifier.statusBarsPadding().padding(horizontal=12.dp,vertical=8.dp).widthIn(max=520.dp)) {
                    Column(Modifier.padding(14.dp)){Text(banner.title,style=MaterialTheme.typography.titleSmall)
                        Row(verticalAlignment=Alignment.CenterVertically){TextButton(onClick={selected=banner}){Text(if(banner.language=="sw")"Soma taarifa" else "Read notice")}
                            TextButton(onClick={handled=handled+banner.id;scope.launch{runCatching{client.receipt(banner.id,"dismissed")}}}){Text(if(banner.language=="sw")"Funga" else "Dismiss")}}
                    }
                }
            }
        }
    }
}

@Composable
internal fun NativeAnnouncementDialog(item:NativeAnnouncement,onReceipt:suspend (String,String)->Boolean,onDismiss:()->Unit,onNavigate:()->Unit,
    onAction:suspend(String,String)->Boolean={_,_->false},onDestination:(String)->Unit={}) {
    val scope=rememberCoroutineScope();var busy by remember(item.id){mutableStateOf(false)}
    var confirmed by remember(item.id){mutableStateOf(false)};var error by remember(item.id){mutableStateOf<String?>(null)}
    val scroll=rememberScrollState();val sw=item.language=="sw"
    val context=LocalContext.current
    var declined by remember(item.id){mutableStateOf(item.decision=="declined")}
    fun openDestination(value:String){val destination=safeAnnouncementDestination(value)?:return
        if(item.policy!=null||destination.startsWith("https:"))NativeWebBrowserActivity.open(context,if(destination.startsWith("/"))"https://sautilink.com$destination" else destination)
        else{onDismiss();onDestination(destination)}
    }
    val linkColor=MaterialTheme.colorScheme.primary
    val linkedBody=buildAnnotatedString{for(part in announcementTextParts(item.body,item.links)){
        if(part.destination==null)append(part.text)
        else withLink(LinkAnnotation.Clickable(tag=part.destination,styles=TextLinkStyles(SpanStyle(color=linkColor,textDecoration=TextDecoration.Underline)),linkInteractionListener={openDestination(part.destination)})){append(part.text)}
    }}
    fun runAction(action:AnnouncementAction){if(busy)return
        if(action.kind=="open"){scope.launch{runCatching{onAction(item.id,action.id)}};if(item.policy==null&&action.destination?.startsWith("https:")==true)onDismiss();action.destination?.let{openDestination(it)};return}
        busy=true;scope.launch{try{
        if(!onAction(item.id,action.id)){error=if(sw)"Tangazo limebadilika au haliwezi kuthibitishwa. Jaribu tena." else "This notice changed or could not be confirmed. Please try again.";return@launch}
        when(action.kind){
            "decline"->{declined=true;error=null}
            "accept","read"->onDismiss()
            "open"->{if(item.policy==null&&action.destination?.startsWith("https:")==true)onDismiss();action.destination?.let{openDestination(it)}}
        }
    }catch(cancelled:CancellationException){throw cancelled}catch(_:Exception){error=if(sw)"Imeshindikana kuthibitisha. Jaribu tena ukiwa na intaneti." else "Could not confirm. Check your connection and try again."}finally{busy=false}}}
    LaunchedEffect(item.id){runCatching{onReceipt(item.id,"displayed")};runCatching{onReceipt(item.id,"opened")}}
    fun finish(navigate:Boolean){if(busy)return;busy=true;scope.launch{try{
        if(!onReceipt(item.id,if(item.mandatory)"acknowledged" else "read")){onDismiss();return@launch}
        onDismiss();if(navigate)onNavigate()
    }catch(cancelled:CancellationException){throw cancelled}catch(_:Exception){error=if(sw)"Imeshindikana kuthibitisha. Jaribu tena ukiwa na intaneti." else "Could not confirm. Check your connection and try again."}finally{busy=false}}}
    SautiGlassBackdrop()
    val dark=MaterialTheme.colorScheme.background.luminance()<.35f
    val glass=sautiGlassContainerColor()
    val shape=RoundedCornerShape(28.dp)
    Dialog(onDismissRequest={if(!item.mandatory&&!busy){scope.launch{runCatching{onReceipt(item.id,"dismissed")}};onDismiss()}},properties=DialogProperties(dismissOnBackPress=!item.mandatory,dismissOnClickOutside=!item.mandatory)) {
        Surface(shape=shape,color=Color.Transparent,tonalElevation=0.dp,
            modifier=Modifier.widthIn(max=440.dp).border(1.dp,if(dark)Color.White.copy(alpha=.18f) else Color.White.copy(alpha=.9f),shape)) {
            SautiGlassWindowBlur()
            Column(Modifier.background(Brush.verticalGradient(listOf(glass,glass.copy(alpha=if(dark).94f else .96f))),shape).padding(24.dp).heightIn(max=560.dp)) {
                Text(item.title,style=MaterialTheme.typography.titleLarge,fontFamily=SautiCategoryHeaderFont)
                Text(linkedBody,style=MaterialTheme.typography.bodyMedium,modifier=Modifier.padding(top=16.dp).weight(1f,fill=false).verticalScroll(scroll))
                if(item.mandatory&&item.policy==null)Row(verticalAlignment=Alignment.CenterVertically){Checkbox(checked=confirmed,onCheckedChange={confirmed=it},enabled=scroll.value>=scroll.maxValue);Text(if(sw)"Nimesoma na nimeelewa taarifa hii." else "I have read and understood this notice.",style=MaterialTheme.typography.bodySmall)}
                item.policy?.let{Text("${it.key} · ${it.version}",style=MaterialTheme.typography.labelSmall,modifier=Modifier.padding(top=10.dp))}
                if(declined)Text(if(sw)"Hujakubali sera hii. Soma sera au ukubali ili kuendelea." else "You declined this policy. Read it or accept to continue.",style=MaterialTheme.typography.bodySmall,modifier=Modifier.padding(top=10.dp))
                error?.let{Text(it,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)}
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){
                    if(item.actions.isEmpty()&&item.policy==null){
                        if(item.action.isNotBlank())TextButton(enabled=!busy&&(!item.mandatory||confirmed),onClick={finish(true)}){Text(item.action)}
                        TextButton(enabled=!busy&&(!item.mandatory||confirmed),onClick={finish(false)}){Text(if(busy)"…" else if(item.mandatory){if(sw)"Thibitisha" else "Acknowledge"}else if(sw)"Nimesoma" else "Mark as read")}
                    }else if(item.policy!=null&&item.decision=="accepted")TextButton(onClick=onDismiss){Text(if(sw)"Funga" else "Close")}
                    else FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        for(action in item.actions)TextButton(enabled=!busy&&(action.kind in setOf("open","decline")||!item.mandatory||item.policy!=null||confirmed),onClick={runAction(action)}){Text(action.label)}
                    }
                }
                if(item.policy!=null&&item.decision!="accepted")TextButton(enabled=!busy,onClick={(context as? Activity)?.moveTaskToBack(true)}){Text(if(sw)"Toka kwenye app" else "Exit app")}
            }
        }
    }
}

@Composable
internal fun NativeAnnouncementsScreen(auth:StagingAuthClient,onBack:()->Unit,onNavigate:(String)->Unit) {
    val owner=auth.account?.id;val context=LocalContext.current
    val client=remember(auth,owner,context){NativeAnnouncementsClient(auth,context)};val scope=rememberCoroutineScope()
    var items by remember(owner){mutableStateOf(client.cachedPolicies())};var selected by remember(owner){mutableStateOf<NativeAnnouncement?>(null)}
    var message by remember(owner){mutableStateOf<String?>(null)};var language by remember(owner){mutableStateOf("en")}
    var country by remember(owner){mutableStateOf("")};var updates by remember(owner){mutableStateOf(true)};var busy by remember{mutableStateOf(false)}
    var clock by remember{mutableLongStateOf(SystemClock.elapsedRealtime())}
    LaunchedEffect(owner){while(true){clock=SystemClock.elapsedRealtime();delay(1000)}}
    suspend fun load(){try{items=client.feed();client.received(items);val pref=client.preferences();language=pref.optString("language","en");country=pref.optString("country_code","").takeUnless{it=="null"}.orEmpty();updates=pref.optBoolean("updates_enabled",true);message=null}catch(e:CancellationException){throw e}catch(_:Exception){message="Could not load announcements. Please try again."}}
    LaunchedEffect(owner){while(true){load();delay(60_000)}}
    Column(Modifier.fillMaxSize().padding(horizontal=16.dp).statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState())) {
        Row(verticalAlignment=Alignment.CenterVertically){TextButton(onClick=onBack){Text("Back")};Text("Announcements",fontFamily=com.sautilink.nativeapp.ui.theme.SautiCategoryHeaderFont,style=MaterialTheme.typography.titleLarge)}
        Text("Announcement preferences",style=MaterialTheme.typography.titleSmall)
        Row{FilterChip(selected=language=="en",onClick={language="en"},label={Text("English")});Spacer(Modifier.width(8.dp));FilterChip(selected=language=="sw",onClick={language="sw"},label={Text("Kiswahili")})}
        OutlinedTextField(value=country,onValueChange={country=it.uppercase(Locale.ROOT).filter(Char::isLetter).take(2)},label={Text("Country · two-letter code, optional")},singleLine=true,modifier=Modifier.fillMaxWidth())
        Row(verticalAlignment=Alignment.CenterVertically){Text("Product updates",Modifier.weight(1f));Switch(checked=updates,onCheckedChange={updates=it})}
        Text("Essential service notices remain available. Country is used only when you choose it.",style=MaterialTheme.typography.bodySmall)
        TextButton(enabled=!busy&&(country.isEmpty()||country.matches(Regex("[A-Z]{2}"))),onClick={busy=true;scope.launch{try{client.preferences(language,country,updates);load();message="Preferences saved."}catch(e:CancellationException){throw e}catch(_:Exception){message="Could not save. Please try again."}finally{busy=false}}}){Text("Save preferences")}
        TextButton(onClick={scope.launch{load()}}){Text("Refresh announcements")};message?.let{Text(it)}
        for(item in items.filter{it.inbox&&it.active(clock)}){OutlinedCard(onClick={selected=item},modifier=Modifier.fillMaxWidth().padding(vertical=5.dp)){Column(Modifier.padding(16.dp)){Text(item.title,style=MaterialTheme.typography.titleSmall);Text(item.body,maxLines=3,style=MaterialTheme.typography.bodyMedium);if(item.acknowledged)Text("Acknowledged",style=MaterialTheme.typography.labelSmall)}}}
        if(items.none{it.inbox&&it.active(clock)})Text("No current announcements.",Modifier.padding(vertical=20.dp))
    }
    selected?.takeIf{it.active(clock)&&items.any{fresh->fresh.id==it.id}}?.let{item->NativeAnnouncementDialog(item,client::receipt,{selected=null;scope.launch{load()}},{onNavigate(item.route)},onAction=client::action,onDestination=onNavigate)}
}
