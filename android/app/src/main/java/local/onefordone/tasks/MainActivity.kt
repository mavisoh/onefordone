package local.onefordone.tasks

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.ui.OneForDoneRoot
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.theme.OneForDoneTheme
import java.util.Locale

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()
    private var pendingTaskId by mutableStateOf<String?>(null)
    private var pendingQuickAdd by mutableStateOf(false)
    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    /**
     * The app ships Chinese copy only. Pinning the locale also localises
     * Material 3 components (date/time pickers, dialogs, text field hints)
     * that otherwise follow the device language and appear mixed-language.
     */
    override fun attachBaseContext(newBase: Context) {
        val locale = Locale.SIMPLIFIED_CHINESE
        Locale.setDefault(locale)
        val config = Configuration(newBase.resources.configuration)
        config.setLocale(locale)
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        splash.setKeepOnScreenCondition { viewModel.session.value == null }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        pendingTaskId = intent.getStringExtra(EXTRA_OPEN_TASK)
        pendingQuickAdd = intent.getBooleanExtra(EXTRA_QUICK_ADD, false)
        intent.removeExtra(EXTRA_QUICK_ADD)
        setContent {
            val session by viewModel.session.collectAsStateWithLifecycle()
            OneForDoneTheme(themeMode = session?.theme ?: "system") {
                OneForDoneRoot(
                    vm = viewModel,
                    openTaskId = pendingTaskId,
                    onOpenTaskHandled = { pendingTaskId = null },
                    quickAdd = pendingQuickAdd,
                    onQuickAddHandled = { pendingQuickAdd = false },
                )
            }
            LaunchedEffect(session?.onboarded) {
                if (session?.onboarded == true) requestNotificationPermissionOnce()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingTaskId = intent.getStringExtra(EXTRA_OPEN_TASK)
        if (intent.getBooleanExtra(EXTRA_QUICK_ADD, false)) {
            pendingQuickAdd = true
            intent.removeExtra(EXTRA_QUICK_ADD)
        }
    }

    private fun requestNotificationPermissionOnce() {
        if (Build.VERSION.SDK_INT < 33) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
        val prefs = getSharedPreferences("onefordone_shell", MODE_PRIVATE)
        if (prefs.getBoolean("notification_asked", false)) return
        prefs.edit().putBoolean("notification_asked", true).apply()
        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    companion object {
        const val EXTRA_OPEN_TASK = "open_task_id"
        const val EXTRA_OPEN_DATE = "open_date"
        const val EXTRA_QUICK_ADD = "quick_add"
    }
}
