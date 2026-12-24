package local.onefordone.tasks.notifications

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import local.onefordone.tasks.OneForDoneApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val taskId = intent.getStringExtra(EXTRA_TASK_ID) ?: return
        val pending = goAsync()
        val app = context.applicationContext as? OneForDoneApp
        if (app == null) {
            pending.finish()
            return
        }
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (intent.action == ACTION_COMPLETE) {
                    app.container.repository.setCompleted(taskId, true)
                    context.getSystemService(NotificationManager::class.java)?.cancel(taskId.hashCode())
                }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_COMPLETE = "local.onefordone.tasks.COMPLETE_FROM_NOTIFICATION"
        const val EXTRA_TASK_ID = "task_id"
    }
}
