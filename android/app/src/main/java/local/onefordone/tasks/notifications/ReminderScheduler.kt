package local.onefordone.tasks.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import local.onefordone.tasks.OneForDoneApp
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.util.DateUtils
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.concurrent.TimeUnit

object ReminderScheduler {
    const val CHANNEL_ID = "onefordone_reminders"
    private const val UNIQUE_PREFIX = "onefordone_reminder_"

    fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(local.onefordone.tasks.R.string.channel_reminders),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = context.getString(local.onefordone.tasks.R.string.channel_reminders_desc)
            enableVibration(true)
            setShowBadge(true)
        }
        manager.createNotificationChannel(channel)
    }

    fun schedule(context: Context, task: TaskEntity) {
        if (task.completed || task.dueDate.isNullOrBlank() || task.notifiedAt != null) return
        val date = DateUtils.date(task.dueDate) ?: return
        val time = when {
            !task.isAllDay && task.dueTime != null -> DateUtils.time(task.dueTime)
            task.remindOffset != null -> LocalTime.of(9, 0)
            else -> null
        } ?: return
        var due = LocalDateTime.of(date, time)
        if (task.remindOffset != null && task.remindOffset > 0) due = due.minusMinutes(task.remindOffset.toLong())
        val delay = Duration.between(LocalDateTime.now(), due).toMillis()
        if (delay <= 0) return
        val data = Data.Builder().putString(ReminderWorker.KEY_TASK_ID, task.id).build()
        val request = OneTimeWorkRequestBuilder<ReminderWorker>()
            .setInitialDelay(delay.coerceAtLeast(1_000), TimeUnit.MILLISECONDS)
            .setInputData(data)
            .addTag("onefordone-reminder")
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            UNIQUE_PREFIX + task.id,
            ExistingWorkPolicy.REPLACE,
            request,
        )
    }

    fun cancel(context: Context, taskId: String) {
        WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_PREFIX + taskId)
    }

    fun cancelAll(context: Context) {
        WorkManager.getInstance(context).cancelAllWorkByTag("onefordone-reminder")
    }

    fun rescheduleAll(context: Context) {
        val app = context.applicationContext as? OneForDoneApp ?: return
        CoroutineScope(Dispatchers.IO).launch {
            val session = app.container.prefs.current()
            if (!session.notifications) {
                WorkManager.getInstance(context).cancelAllWorkByTag("onefordone-reminder")
                return@launch
            }
            app.container.db.taskDao().active().forEach { schedule(context, it) }
        }
    }
}
