package com.sautilink.nativeapp.feature.collaboration

import androidx.compose.foundation.layout.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.sautilink.nativeapp.SautiLinkApplication
import com.sautilink.nativeapp.ui.theme.SautiTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class CollaborationIdentityLayoutTest {
    @get:Rule val compose=createComposeRule()
    @Test fun twoVerifiedCreatorsRemainIndividuallyNavigableInLightTheme()=identity(false)
    @Test fun twoVerifiedCreatorsRemainIndividuallyNavigableInDarkTheme()=identity(true)
    private fun identity(dark:Boolean){
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        var opened=""
        compose.setContent{SautiTheme(darkTheme=dark){
            CollaborationIdentity(auth,listOf(
                NativePostCreator("primary","first_creator","First creator with a long name",true,"team",primary=true),
                NativePostCreator("second","second_creator","Second creator",true)),{opened=it},Modifier.width(280.dp))
        }}
        compose.onNodeWithText("First creator with a long name").assertIsDisplayed().performClick()
        compose.runOnIdle{assertEquals("first_creator",opened)}
        compose.onNodeWithText("and Second creator").assertIsDisplayed().performClick()
        compose.runOnIdle{assertEquals("second_creator",opened)}
    }
    @Test fun maskedCreatorDoesNotHaveAProfileAction(){
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        val auth=(context.applicationContext as SautiLinkApplication).productionAuth
        compose.setContent{SautiTheme{CollaborationIdentity(auth,listOf(
            NativePostCreator("primary","ester","Esther",primary=true),NativePostCreator(masked=true)),{})}}
        compose.onNodeWithText("and SautiLink member 2").assertIsDisplayed().assertIsNotEnabled()
    }
}
