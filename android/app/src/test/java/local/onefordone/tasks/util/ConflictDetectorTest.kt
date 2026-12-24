package local.onefordone.tasks.util

import local.onefordone.tasks.data.TaskEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConflictDetectorTest {
    private fun task(
        id: String,
        start: String,
        end: String? = null,
        date: String = "2026-11-04",
        allDay: Boolean = false,
        completed: Boolean = false,
        deleted: Boolean = false,
    ) = TaskEntity(
        id = id,
        title = id,
        dueDate = date,
        dueTime = start,
        endTime = end,
        isAllDay = allDay,
        completed = completed,
        deleted = deleted,
    )

    @Test
    fun detectsOverlappingTimedTasks() {
        val pairs = ConflictDetector.scan(
            listOf(
                task("a", "09:00"),
                task("b", "09:15", "10:00"),
            ),
        )
        assertEquals(1, pairs.size)
        assertEquals(555, pairs[0].startMinute)
        assertEquals(570, pairs[0].endMinute)
    }

    @Test
    fun touchingTasksDoNotConflict() {
        val pairs = ConflictDetector.scan(
            listOf(
                task("a", "09:00", "09:30"),
                task("b", "09:30", "10:00"),
            ),
        )
        assertTrue(pairs.isEmpty())
    }

    @Test
    fun ignoresAllDayCompletedDeletedAndOtherDates() {
        val pairs = ConflictDetector.scan(
            listOf(
                task("a", "09:00"),
                task("allDay", "09:10", allDay = true),
                task("done", "09:10", completed = true),
                task("deleted", "09:10", deleted = true),
                task("otherDay", "09:10", date = "2026-11-05"),
            ),
        )
        assertTrue(pairs.isEmpty())
    }

    @Test
    fun usesExplicitEndTime() {
        val pairs = ConflictDetector.scan(
            listOf(
                task("a", "09:00", "10:00"),
                task("b", "09:30", "09:45"),
            ),
        )
        assertEquals(1, pairs.size)
        assertEquals(570, pairs[0].startMinute)
        assertEquals(585, pairs[0].endMinute)
    }

    @Test
    fun forTaskFiltersUnrelatedPairs() {
        val a = task("a", "09:00")
        val b = task("b", "09:15")
        val c = task("c", "11:00")
        val related = ConflictDetector.forTask(a, listOf(a, b, c))
        assertEquals(1, related.size)
    }
}
