package local.onefordone.tasks

import android.app.Application
import android.content.Context
import local.onefordone.tasks.data.AppDatabase
import local.onefordone.tasks.data.CloudApi
import local.onefordone.tasks.data.Prefs
import local.onefordone.tasks.data.Repository
import local.onefordone.tasks.data.SyncEngine
import local.onefordone.tasks.notifications.ReminderScheduler
import local.onefordone.tasks.widget.WidgetUpdater
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class OneForDoneApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        ReminderScheduler.createChannel(this)
        container = AppContainer(this)
    }
}

class AppContainer(context: Context) {
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    val db: AppDatabase = AppDatabase.build(context)
    val prefs = Prefs(context)
    val api = CloudApi()
    val syncEngine = SyncEngine(db, prefs, api) {
        appScope.launch {
            WidgetUpdater.updateAll(context)
            ReminderScheduler.rescheduleAll(context)
        }
    }
    val repository = Repository(context, db, prefs, api, syncEngine, appScope)

    init {
        appScope.launch {
            repository.bootstrap()
            ReminderScheduler.rescheduleAll(context)
            WidgetUpdater.updateAll(context)
        }
    }
}
