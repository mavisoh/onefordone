package local.onefordone.tasks.util

import local.onefordone.tasks.data.RepeatRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class RecurrenceTest {
    private val wednesday = LocalDate.of(2026, 11, 4)

    @Test
    fun dailyHonoursInterval() {
        assertEquals(
            LocalDate.of(2026, 11, 6),
            Recurrence.nextDate(wednesday, RepeatRule(freq = "daily", interval = 2)),
        )
    }

    @Test
    fun weeklyUsesSelectedWeekdays() {
        assertEquals(
            LocalDate.of(2026, 11, 6),
            Recurrence.nextDate(wednesday, RepeatRule(freq = "weekly", weekdays = listOf(5))),
        )
        assertEquals(
            LocalDate.of(2026, 11, 11),
            Recurrence.nextDate(wednesday, RepeatRule(freq = "weekly", weekdays = emptyList())),
        )
    }

    @Test
    fun monthlyClampsEndOfMonth() {
        assertEquals(
            LocalDate.of(2026, 2, 28),
            Recurrence.nextDate(LocalDate.of(2026, 1, 31), RepeatRule(freq = "monthly")),
        )
    }

    @Test
    fun weekdaySkipsWeekend() {
        assertEquals(
            LocalDate.of(2026, 11, 9),
            Recurrence.nextDate(LocalDate.of(2026, 11, 6), RepeatRule(freq = "weekday")),
        )
    }

    @Test
    fun endConditionsAreEvaluated() {
        val countRule = RepeatRule(freq = "daily", endType = "count", endCount = 3)
        assertFalse(Recurrence.endReached(wednesday, countRule, 2))
        assertTrue(Recurrence.endReached(wednesday, countRule, 3))

        val dateRule = RepeatRule(freq = "daily", endType = "date", endDate = "2026-11-10")
        assertFalse(Recurrence.endReached(LocalDate.of(2026, 11, 9), dateRule, 1))
        assertTrue(Recurrence.endReached(LocalDate.of(2026, 11, 11), dateRule, 1))
    }

    @Test
    fun detectsRepeatingJson() {
        assertFalse(Recurrence.isRepeating(null))
        assertFalse(Recurrence.isRepeating("null"))
        assertTrue(Recurrence.isRepeating("""{"freq":"daily"}"""))
    }
}
