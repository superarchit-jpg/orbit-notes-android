package expo.modules.orbitinteraction

import android.app.UiModeManager
import android.os.Build
import android.view.HapticFeedbackConstants
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OrbitInteractionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OrbitInteraction")

    AsyncFunction("usesHigherContrast") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val uiMode = appContext.reactContext?.getSystemService(UiModeManager::class.java)
        (uiMode?.contrast ?: 0f) > 0f
      } else {
        false
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("confirmReorder") {
      // The native view honours the device's haptic feedback setting.
      appContext.currentActivity?.window?.decorView
        ?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    }.runOnQueue(Queues.MAIN)
  }
}
