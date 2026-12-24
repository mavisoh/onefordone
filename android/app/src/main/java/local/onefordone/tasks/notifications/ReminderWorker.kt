package local.onefordone.tasks.notifications

import android.Manifest
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import local.onefordone.tasks.OneForDoneApp
import local.onefordone.tasks.MainActivity
import local.onefordone.tasks.R
import local.onefordone.tasks.util.DateUtils

class ReminderWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val taskId = inputData.getString(KEY_TASK_ID) ?: return Result.success()
        val app = applicationContext as? OneForDoneApp ?: return Result.success()
        val task = app.container.db.taskDao().get(taskId) ?: return Result.success()
        if (task.completed) return Result.success()
        if (!app.container.prefs.current().notifications) return Result.success()
        if (ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return Result.success()
        }
        val project = app.container.db.projectDao().get(task.projectId)
        val open = Intent(applicationContext, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_OPEN_TASK, task.id)
        }
        val contentIntent = PendingIntent.getActivity(
            applicationContext,
            task.id.hashCode(),
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val complete = Intent(applicationContext, ReminderReceiver::class.java).apply {
            action = ReminderReceiver.ACTION_COMPLETE
            putExtra(ReminderReceiver.EXTRA_TASK_ID, task.id)
        }
        val completeIntent = PendingIntent.getBroadcast(
            applicationContext,
            task.id.hashCode() + 17,
            complete,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val whenText = when {
            task.dueDate == null -> ""
            task.isAllDay -> DateUtils.relative(DateUtils.date(task.dueDate))
            else -> "${DateUtils.relative(DateUtils.date(task.dueDate))} ${task.dueTime.orEmpty()}".trim()
        }
        val detail = listOf(whenText, project?.name.orEmpty()).filter { it.isNotBlank() }.joinToString(" · ")
        val notification = NotificationCompat.Builder(applicationContext, ReminderScheduler.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF4772FA.toInt())
            .setContentTitle(task.title.ifBlank { "任务提醒" })
            .setContentText(detail.ifBlank { "该完成任务了" })
            .setStyle(NotificationCompat.BigTextStyle().bigText(detail.ifBlank { task.note }))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .addAction(0, "完成", completeIntent)
            .build()
        val manager = applicationContext.getSystemService(NotificationManager::class.java)
        manager?.notify(task.id.hashCode(), notification)
        app.container.db.taskDao().upsert(task.copy(notifiedAt = System.currentTimeMillis()))
        return Result.success()
    }

    companion object {
        const val KEY_TASK_ID = "task_id"
    }
}
