package local.onefordone.tasks.util

import local.onefordone.tasks.data.TaskEntity

data class ConflictPair(
    val a: TaskEntity,
    val b: TaskEntity,
    val startMinute: Int,
    val endMinute: Int,
) {
    val label: String get() = "${a.title} ↔ ${b.title}"
}

object ConflictDetector {
    private const val DEFAULT_MINUTES = 30

    fun scan(tasks: List<TaskEntity>): List<ConflictPair> {
        val timed = tasks.filter {
            !it.deleted && !it.completed && !it.isAllDay && !it.dueDate.isNullOrBlank() && !it.dueTime.isNullOrBlank()
        }
        val result = mutableListOf<ConflictPair>()
        for (i in timed.indices) {
            val a = timed[i]
            val aStart = DateUtils.timeToMinutes(a.dueTime) ?: continue
            val aEnd = DateUtils.timeToMinutes(a.endTime) ?: (aStart + DEFAULT_MINUTES)
            for (j in i + 1 until timed.size) {
                val b = timed[j]
                if (DateUtils.date(a.dueDate) != DateUtils.date(b.dueDate)) continue
                val bStart = DateUtils.timeToMinutes(b.dueTime) ?: continue
                val bEnd = DateUtils.timeToMinutes(b.endTime) ?: (bStart + DEFAULT_MINUTES)
                val start = maxOf(aStart, bStart)
                val end = minOf(aEnd, bEnd)
                if (start < end) result += ConflictPair(a, b, start, end)
            }
        }
        return result
    }

    fun forTask(task: TaskEntity, tasks: List<TaskEntity>): List<ConflictPair> =
        scan(tasks).filter { it.a.id == task.id || it.b.id == task.id }
}
