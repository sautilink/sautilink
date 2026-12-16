package com.sautilink.nativeapp.feature.videos

import com.sautilink.nativeapp.feature.home.StagingFeedPost
import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class RecentPostPresentationTest {
    private fun post(id: String) = StagingFeedPost(id,"author","Author","author",false,"standard",
        "Caption","2026-12-13T00:00:00Z",0,0,0,0,emptyList(),false)
    @Test fun aRecentPostCanRenderOnReturnButNeverSurvivesSessionCloseOrItsDeadline() {
        val scope=CoroutineScope(SupervisorJob()+Dispatchers.Unconfined)
        fun session(owner:String)=NativeShortsSession(owner,ShortsReactionController(scope,{true},{_,_->false},{_,_,_->})) {}
        val first=session("first")
        val second=session("second")
        try {
            val row=post("post")
            first.rememberPost(row,1000)
            assertSame(row,first.recentPost("post",1100))
            assertNull(second.recentPost("post",1100))
            assertNull(first.recentPost("post",301001))
            first.rememberPost(row,500000)
            assertNull(first.recentPost("post",499999))
            first.rememberPost(row,500000)
            first.forgetPost("post")
            assertNull(first.recentPost("post",500001))
            first.rememberPost(row,500001)
            first.close()
            assertNull(first.recentPost("post",500002))
        } finally { first.close();second.close();scope.cancel() }
    }
    @Test fun presentationRetentionIsBoundedAndRevisitingKeepsTheMostRecentRow() {
        val scope=CoroutineScope(SupervisorJob()+Dispatchers.Unconfined)
        val session=NativeShortsSession("viewer",ShortsReactionController(scope,{true},{_,_->false},{_,_,_->})) {}
        try {
            repeat(64) { session.rememberPost(post("$it"),1000) }
            assertNotNull(session.recentPost("0",1001))
            session.rememberPost(post("64"),1002)
            assertNull(session.recentPost("1",1003))
            assertNotNull(session.recentPost("0",1003))
        } finally { session.close();scope.cancel() }
    }
}
