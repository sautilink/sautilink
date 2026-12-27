package com.sautilink.nativeapp.feature.notifications

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Offline fixtures: no production announcement, push or member receipt is sent. */
class NativeAnnouncementsTest {
    @get:Rule val compose=createComposeRule()
    private fun notice(mandatory:Boolean=true)=NativeAnnouncement("fixture","Service notice","Please read this notice.","","/notifications",false,true,true,mandatory,Long.MAX_VALUE,emptySet(),"en")
    @Test fun mandatoryRequiresExplicitAcknowledgementInLightMode()=acknowledge(false)
    @Test fun mandatoryRequiresExplicitAcknowledgementInDarkMode()=acknowledge(true)
    private fun acknowledge(dark:Boolean){val events=mutableListOf<String>();var closed=0
        compose.setContent{SautiTheme(darkTheme=dark){NativeAnnouncementDialog(notice(),{_,event->events.add(event);true},{closed++},{})}}
        compose.onNodeWithText("Acknowledge").assertIsNotEnabled()
        compose.runOnIdle{assertFalse(events.contains("acknowledged"));assertEquals(0,closed)}
        compose.onNode(isToggleable()).performClick()
        compose.onNodeWithText("Acknowledge").assertIsEnabled().performClick()
        compose.waitUntil{closed==1}
        compose.runOnIdle{assertEquals(1,events.count{it=="acknowledged"});assertFalse(events.contains("read"))}
    }
    @Test fun failedAcknowledgementDoesNotSilentlyMarkAsReadOrDismiss(){var closed=0
        compose.setContent{SautiTheme{NativeAnnouncementDialog(notice(),{_,event->if(event=="acknowledged")error("offline");true},{closed++},{})}}
        compose.onNode(isToggleable()).performClick();compose.onNodeWithText("Acknowledge").performClick()
        compose.onNodeWithText("Could not confirm. Check your connection and try again.").assertExists()
        compose.runOnIdle{assertEquals(0,closed)}
    }
    @Test fun cancellationDuringAcknowledgementReleasesAnInactiveNotice(){var closed=0
        compose.setContent{SautiTheme{NativeAnnouncementDialog(notice(),{_,event->event!="acknowledged"},{closed++},{})}}
        compose.onNode(isToggleable()).performClick();compose.onNodeWithText("Acknowledge").performClick()
        compose.waitUntil{closed==1}
    }
    @Test fun declineKeepsPolicyOpenUntilExplicitAcceptanceInLightMode()=policy(false)
    @Test fun declineKeepsPolicyOpenUntilExplicitAcceptanceInDarkMode()=policy(true)
    private fun policy(dark:Boolean){var closed=0;val actions=mutableListOf<String>()
        val item=notice().copy(body="Read our policy to learn more.",actions=listOf(AnnouncementAction("decline","decline","Decline"),AnnouncementAction("accept","accept","Accept")),links=listOf(AnnouncementInlineLink("learn more","https://sautilink.com/privacy")),policy=AnnouncementPolicy("privacy","2026-12","block_until_accepted"))
        compose.setContent{SautiTheme(darkTheme=dark){NativeAnnouncementDialog(item,{_,_->true},{closed++},{},onAction={_,action->actions.add(action);true})}}
        compose.onNodeWithText("Decline").performClick()
        compose.onNodeWithText("You declined this policy. Read it or accept to continue.").assertExists()
        compose.runOnIdle{assertEquals(0,closed);assertEquals(listOf("decline"),actions)}
        compose.onNodeWithText("Accept").performClick();compose.waitUntil{closed==1}
        compose.runOnIdle{assertEquals(listOf("decline","accept"),actions)}
    }
    @Test fun failedPolicyAcceptanceDoesNotReleaseGate(){var closed=0
        val item=notice().copy(actions=listOf(AnnouncementAction("decline","decline","Decline"),AnnouncementAction("accept","accept","Accept")),policy=AnnouncementPolicy("privacy","2","block_until_accepted"))
        compose.setContent{SautiTheme{NativeAnnouncementDialog(item,{_,_->true},{closed++},{},onAction={_,_->error("offline")})}}
        compose.onNodeWithText("Accept").performClick()
        compose.onNodeWithText("Could not confirm. Check your connection and try again.").assertExists()
        compose.runOnIdle{assertEquals(0,closed)}
    }
}
