package com.sautilink.nativeapp.feature.collaboration

import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.feature.home.StagingFeedClient
import com.sautilink.nativeapp.feature.posts.NativePostsClient
import com.sautilink.nativeapp.feature.posts.NativeOwnPost
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.util.UUID
import java.io.File
import android.net.Uri
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import com.sautilink.nativeapp.feature.posts.NativeMediaClient
import com.sautilink.nativeapp.feature.home.PostInteractionsClient
import com.sautilink.nativeapp.feature.profile.NativeProfileActivityClient
import com.sautilink.nativeapp.feature.auth.AuthRequestException

/** Only the two user-authorized QA accounts; no credentials are read from the released app. */
class NativeCollaborationLiveProbe {
    @Test fun authorizedTwoCreatorPreview()=runBlocking<Unit>{
        val args=InstrumentationRegistry.getArguments()
        assumeTrue(args.getString("live_collaboration")=="true")
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        auth.restoreSession()
        val own=auth.account?.id
        val accounts=mapOf("df49663b-3b0e-4d2f-b6b8-14892f878492" to "ester",
            "038bc7d6-de4f-4f1f-b424-2c41f72cb8e5" to "dukuduku")
        assertTrue("Sign in with one of the two authorized test accounts",own in accounts)
        val client=NativeCollaborationsClient(auth)
        assertTrue("Preview collaboration gate must be enabled for this tester",client.enabled())
        val operation=args.getString("collaboration_operation")?:"inspect"
        val report=JSONObject().put("account",accounts[own]).put("operation",operation)
        val posts=NativePostsClient(auth)
        val feed=StagingFeedClient(auth)
        if(operation=="publish"||operation=="publish_media"){
            val target=accounts.entries.single{it.key!=own}
            val found=client.search(target.value).single{it.id==target.key}
            val request=UUID.randomUUID().toString()
            val body="SautiLink collaboration Preview test · ${UUID.randomUUID()}"
            val media=if(operation=="publish_media"){
                val image=File(context.cacheDir,"sauti-edit-collaboration-${UUID.randomUUID()}.png")
                val video=File(context.cacheDir,"sauti-edit-collaboration-${UUID.randomUUID()}.mp4")
                val bitmap=Bitmap.createBitmap(1080,1350,Bitmap.Config.ARGB_8888)
                val canvas=Canvas(bitmap);canvas.drawColor(Color.rgb(246,248,255))
                canvas.drawText("Collaboration Preview",65f,650f,Paint(Paint.ANTI_ALIAS_FLAG).apply{color=Color.rgb(0,105,225);textSize=65f})
                image.outputStream().use{bitmap.compress(Bitmap.CompressFormat.PNG,100,it)};bitmap.recycle()
                InstrumentationRegistry.getInstrumentation().context.assets.open("waveform-tone-silence.mp4").use{src->video.outputStream().use{src.copyTo(it)}}
                try{
                    val uploads=NativeMediaClient(auth,context)
                    listOf(uploads.upload(Uri.fromFile(image)){},uploads.upload(Uri.fromFile(video)){})
                }finally{image.delete();video.delete()}
            }else emptyList()
            val post=posts.create(body,media=media,collaboratorId=found.id,clientRequestId=request)
            assertEquals(post,posts.create(body,media=media,collaboratorId=found.id,clientRequestId=request))
            val status=client.state(postId=post)
            assertEquals("pending",status.status)
            assertEquals(own,status.primaryId);assertEquals(found.id,status.collaboratorId)
            val item=feed.loadOne(post)!!
            assertTrue(item.hasCollaboration);assertTrue(item.creators.isEmpty())
            report.put("postId",post).put("inviteId",status.id).put("stableRetry",true)
                .put("status",status.status).put("attributedCreators",1)
                .put("mediaCount",item.mediaCount).put("videoId",item.media.firstOrNull{it.kind=="video"}?.id)
        }else{
            val post=args.getString("collaboration_post")?:error("Pass the authorized QA post ID")
            val before=client.state(postId=post)
            val state=if(operation in setOf("accept","decline","cancel","leave","remove"))
                client.respond(before.id,operation).let{client.state(postId=post)} else before
            if(operation=="cleanup"){
                assertEquals(own,before.primaryId)
                val item=feed.loadOne(post)?:error("QA post unavailable")
                posts.delete(NativeOwnPost(post,item.body,item.createdAt,0,item.mediaCount,"public"))
                report.put("deleted",true)
            }else{
                val item=feed.loadOne(post)
                val names=item?.creators.orEmpty()
                if(state.status=="accepted"){
                    assertEquals(2,names.size);assertEquals(accounts.values.toSet(),names.map{it.handle}.toSet())
                }else assertTrue(names.isEmpty())
                if(operation=="profile_activity"){
                    val root=requireNotNull(item)
                    assertTrue(root.body.startsWith("SautiLink collaboration Preview test"))
                    assertEquals("accepted",state.status)
                    val actions=PostInteractionsClient(auth)
                    val liked=actions.getLikeStates(listOf(post))[post]==true
                    val reposted=actions.getRepostStates(listOf(post))[post]==true
                    var comment:String?=null
                    try{
                        actions.setLike(post,true);actions.setRepost(post,true)
                        comment=actions.sendComment(post,"Collaboration Preview test comment",UUID.randomUUID().toString())
                        val updated=requireNotNull(feed.loadOne(post))
                        val profiles=NativeProfileActivityClient(auth)
                        for(handle in accounts.values){
                            val entry=profiles.entries(handle,"posts",limit=50).entries.single{it.id==post}
                            assertEquals(2,entry.creators.size)
                            assertEquals(updated.likes,entry.likes);assertEquals(updated.comments,entry.comments)
                            assertEquals(updated.reposts,entry.reposts)
                        }
                        if(own!=state.primaryId){
                            val denied=runCatching{posts.delete(NativeOwnPost(post,root.body,root.createdAt,0,root.mediaCount,"public"))}.exceptionOrNull()
                            assertTrue("Only the primary creator can delete",denied is AuthRequestException&&denied.httpStatus in setOf(403,404,409))
                            assertNotNull(feed.loadOne(post))
                        }
                        report.put("bothProfileGrids",true).put("sharedReactionCounts",true).put("sharedCommentCount",true)
                    }finally{
                        comment?.let{actions.deleteOwnComment(it)}
                        actions.setLike(post,liked);actions.setRepost(post,reposted)
                    }
                }
                report.put("postId",post).put("inviteId",state.id).put("status",state.status)
                    .put("attributedCreators",if(names.isEmpty())1 else names.size)
            }
        }
        context.openFileOutput("collaboration-live-proof.json",0).use{it.write(report.toString(2).toByteArray())}
    }
}
