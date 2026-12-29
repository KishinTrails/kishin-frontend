package io.kishintrails.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

/**
 * The app's only Android screen. It shows the web app and registers the native plugins.
 *
 * Android calls a screen an "activity"; the name has nothing to do with sports activities.
 */
class MainActivity : BridgeActivity() {

    /**
     * Runs when Android creates the screen.
     *
     * [TrailTrackerPlugin] has to be registered before [super.onCreate]: Capacitor reads the list
     * of plugins there and ignores those added later.
     *
     * @param savedInstanceState State Android saved when it closed the screen earlier, or null.
     */
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(TrailTrackerPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
