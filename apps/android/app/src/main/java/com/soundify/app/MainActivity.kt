package com.soundify.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import com.soundify.app.ui.SoundifyApp
import com.soundify.app.ui.SoundifyTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            SoundifyTheme {
                SoundifyApp()
            }
        }
    }
}
