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
}
