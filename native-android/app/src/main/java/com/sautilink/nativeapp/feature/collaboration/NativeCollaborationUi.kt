package com.sautilink.nativeapp.feature.collaboration

import androidx.compose.material.icons.rounded.Search
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sautilink.nativeapp.feature.auth.StagingAuthClient
import com.sautilink.nativeapp.feature.home.AuthorizedImage
import com.sautilink.nativeapp.ui.components.SautiAvatar
import com.sautilink.nativeapp.ui.components.SautiGlassAlertDialog
import com.sautilink.nativeapp.ui.components.SautiVerificationBadge
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Ownership is never inferred from display order: Block may place the coauthor first. */
@Composable
internal fun CollaborationIdentity(auth:StagingAuthClient, creators:List<NativePostCreator>,
    onOpenProfile:(String)->Unit, modifier:Modifier=Modifier, dark:Boolean=false, avatarSize:Dp=40.dp,
    subtitle:(@Composable ()->Unit)?=null) {
    val blocks by NativeCollaborationChanges.blockedHandles.collectAsState()
    val shown=normalizeCreators(creators.map{if(it.handle in blocks[NativeCollaborationChanges.key(auth)].orEmpty())
        NativePostCreator(primary=it.primary,masked=true) else it})
    val ink=if(dark) Color.White else MaterialTheme.colorScheme.onSurface
    Row(modifier,verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement=Arrangement.spacedBy((-12).dp)) {
            shown.take(2).forEach { creator ->
                val avatar=Modifier.size(avatarSize).clip(CircleShape)
                    .clickable(enabled=!creator.masked){onOpenProfile(creator.handle)}
                if(creator.hasAvatar&&!creator.masked) AuthorizedImage(auth,
                    "/api/profile-media/${creator.handle}/avatar", "${creator.name}'s avatar",avatar,
                    fallback={SautiAvatar(creator.name.take(1).uppercase(),Modifier.fillMaxSize())})
                else SautiAvatar(if(creator.masked) "SL" else creator.name.take(1).uppercase(),avatar)
            }
        }
        Column(Modifier.weight(1f)) {
            shown.take(2).forEachIndexed { index,creator ->
                Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(3.dp),
                    modifier=Modifier.clickable(enabled=!creator.masked){onOpenProfile(creator.handle)}) {
                    Text(buildAnnotatedString {
                        if(index==1)withStyle(SpanStyle(color=ink.copy(alpha=.55f),fontWeight=FontWeight.Normal)){append("and ")}
                        append(creator.name)
                    },color=ink,fontSize=14.sp,lineHeight=18.sp,
                        fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis,
                        modifier=Modifier.weight(1f,fill=false))
                    if(!creator.masked) SautiVerificationBadge(creator.verified,creator.badgeType,creator.name,onDarkSurface=dark)
                }
            }
            subtitle?.invoke()
        }
    }
}

@Composable
internal fun CollaborationPicker(auth:StagingAuthClient,onDismiss:()->Unit,onSelect:(NativePostCreator)->Unit) {
    val client=remember(auth){NativeCollaborationsClient(auth)}
    var query by remember {mutableStateOf("")}
    var results by remember {mutableStateOf<List<NativePostCreator>>(emptyList())}
    var busy by remember {mutableStateOf(true)}
    var error by remember {mutableStateOf<String?>(null)}
    var retry by remember {mutableIntStateOf(0)}
    LaunchedEffect(query,retry,auth.account?.id) {
        busy=true;error=null
        try {delay(250);results=client.search(query)}
        catch(e:CancellationException){throw e}
        catch(e:Exception){results=emptyList();error=e.message}
        finally {busy=false}
    }
    SautiGlassAlertDialog(onDismissRequest=onDismiss,title={Text("Invite collaborator",fontSize=20.sp)},
        modifier=Modifier.fillMaxWidth(.92f).widthIn(max=360.dp),
        confirmButton={TextButton(onClick=onDismiss){Text("Done")}},text={
            Column(verticalArrangement=Arrangement.spacedBy(10.dp)) {
                Text("Add one creator. They appear on the post only after accepting.",style=MaterialTheme.typography.bodySmall)
                OutlinedTextField(query,{query=it.take(30)},singleLine=true,placeholder={Text("Search profiles")},
                    leadingIcon={com.sautilink.nativeapp.ui.components.SautiIcon(
                        androidx.compose.material.icons.Icons.Rounded.Search,null,Modifier.size(19.dp))},
                    shape=androidx.compose.foundation.shape.RoundedCornerShape(16.dp),modifier=Modifier.fillMaxWidth(),
                    textStyle=MaterialTheme.typography.bodyMedium)
                if(busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                error?.let {Text(it,color=MaterialTheme.colorScheme.error);TextButton(onClick={retry++}){Text("Try again")}}
                val displayed=results
                LazyColumn(Modifier.heightIn(max=240.dp)) {items(displayed,key={it.id}){creator->
                    ListItem(colors=ListItemDefaults.colors(containerColor=Color.Transparent),
                        leadingContent={
                            val avatar=Modifier.size(38.dp).clip(CircleShape)
                            if(creator.hasAvatar) AuthorizedImage(auth,"/api/profile-media/${creator.handle}/avatar",
                                "${creator.name}'s avatar",avatar,fallback={SautiAvatar(creator.name.take(1),Modifier.fillMaxSize())})
                            else SautiAvatar(creator.name.take(1),avatar)
                        },headlineContent={Row(verticalAlignment=Alignment.CenterVertically){
                        Text(creator.name,Modifier.weight(1f,fill=false),style=MaterialTheme.typography.bodyMedium,fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
                        Spacer(Modifier.width(4.dp))
                        SautiVerificationBadge(creator.verified,creator.badgeType,creator.name)}},
                        supportingContent={Text("@${creator.handle}",style=MaterialTheme.typography.bodySmall)},modifier=Modifier.clickable{onSelect(creator)})
                }}
                if(!busy&&error==null&&results.isEmpty())Text("No eligible profiles found.",style=MaterialTheme.typography.bodySmall)
            }
        })
}

@Composable
internal fun CollaborationDialog(auth:StagingAuthClient,postId:String,onDismiss:()->Unit,onChanged:()->Unit={}) {
    val client=remember(auth){NativeCollaborationsClient(auth)}
    val scope=rememberCoroutineScope()
    val owner=auth.account?.id
    var state by remember(postId,owner){mutableStateOf<NativeCollaborationState?>(null)}
    var loading by remember {mutableStateOf(true)}
    var busy by remember {mutableStateOf(false)}
    var error by remember {mutableStateOf<String?>(null)}
    var retry by remember {mutableIntStateOf(0)}
    var picker by remember {mutableStateOf(false)}
    LaunchedEffect(postId,owner,retry) {
        loading=true;error=null
        try {state=client.state(postId=postId)}catch(e:CancellationException){throw e}
        catch(e:Exception){error=e.message}finally{loading=false}
    }
    fun act(action:String) {
        val current=state?:return
        if(busy||current.id.isBlank())return
        busy=true;error=null
        scope.launch {
            try {client.respond(current.id,action);state=client.state(postId=postId);onChanged()}
            catch(e:CancellationException){throw e}
            catch(e:Exception){error=e.message;state=try{client.state(postId=postId)}catch(cancelled:CancellationException){throw cancelled}catch(_:Exception){null};onChanged()}
            finally{busy=false}
        }
    }
    if(picker) CollaborationPicker(auth,{picker=false}) {creator->
        picker=false;busy=true;error=null
        scope.launch {
            try{client.invite(postId,creator.id);state=client.state(postId=postId);onChanged()}
            catch(e:CancellationException){throw e}catch(e:Exception){error=e.message}
            finally{busy=false}
        }
    }
    SautiGlassAlertDialog(onDismissRequest={if(!busy)onDismiss()},title={Text("Collaboration")},
        confirmButton={TextButton(onClick=onDismiss,enabled=!busy){Text("Done")}},text={
            Column(verticalArrangement=Arrangement.spacedBy(10.dp)) {
                if(loading||busy)LinearProgressIndicator(Modifier.fillMaxWidth())
                state?.let {s->
                    val primary=s.primaryId==owner
                    Text(when(s.status){
                        "pending"->if(primary)"Invitation pending. Your post keeps your name until it is accepted."
                            else "You've been invited to coauthor this post. Accepting adds it to your profile and shares its audience and activity."
                        "accepted"->"Two creators, one post. Likes, comments and other activity are shared."
                        "expired"->"This invitation expired after 7 days."
                        "declined"->"The invitation was declined."
                        "cancelled"->"The invitation was cancelled."
                        "left"->"The collaborator left this post."
                        "removed"->"The collaboration has ended."
                        else->"Invite one other creator to coauthor this post."
                    })
                    if(s.status=="pending"&&s.expiresAt.isNotBlank())Text("Expires ${s.expiresAt.take(10)}",style=MaterialTheme.typography.bodySmall)
                    if(s.status=="pending"&&!primary)Text(if(s.visibility=="followers")
                        "Audience: followers of either creator. This does not make the post public."
                        else "Audience: public. The original creator controls edits and deletion.",style=MaterialTheme.typography.bodySmall)
                    if(s.status=="pending") {
                        if(primary)TextButton(onClick={act("cancel")},enabled=!busy&&!loading){Text("Cancel invitation")}
                        else Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                            Button(onClick={act("accept")},enabled=!busy&&!loading){Text("Accept")}
                            TextButton(onClick={act("decline")},enabled=!busy&&!loading){Text("Decline")}
                        }
                    }
                    if(s.status=="accepted")TextButton(onClick={act(if(primary)"remove" else "leave")},enabled=!busy&&!loading){
                        Text(if(primary)"Remove collaborator" else "Leave collaboration",color=MaterialTheme.colorScheme.error)}
                    if(s.canInvite&&s.status !in setOf("pending","accepted"))TextButton(onClick={picker=true},enabled=!busy&&!loading){Text("Invite collaborator")}
                }
                error?.let {Text(it,color=MaterialTheme.colorScheme.error);TextButton(onClick={retry++},enabled=!busy){Text("Refresh status")}}
            }
        })
}
