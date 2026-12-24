package local.onefordone.tasks.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class DateUtilsTest {
    @Test
    fun monthGridStartsOnSundayWhenWeekStartsSunday() {
        val grid = DateUtils.monthGrid(2026, 11, 0)
        assertEquals(42, grid.size)
        assertEquals(LocalDate.of(2026, 11, 1), grid[0])
        assertEquals(30, grid.count { it != null })
        assertEquals(LocalDate.of(2026, 11, 30), grid[29])
        assertNull(grid[30])
    }

    @Test
    fun monthGridHonoursMondayWeekStart() {
        val grid = DateUtils.monthGrid(2026, 11, 1)
        assertEquals(6, grid.indexOfFirst { it == LocalDate.of(2026, 11, 1) })
        assertEquals(30, grid.count { it != null })
    }

    @Test
    fun weekDatesAlignToConfiguredStart() {
        val anchor = LocalDate.of(2026, 11, 4)
        assertEquals(
            listOf(
                LocalDate.of(2026, 11, 2),
                LocalDate.of(2026, 11, 3),
                LocalDate.of(2026, 11, 4),
                LocalDate.of(2026, 11, 5),
                LocalDate.of(2026, 11, 6),
                LocalDate.of(2026, 11, 7),
                LocalDate.of(2026, 11, 8),
            ),
            DateUtils.weekDates(anchor, 1),
        )
        assertEquals(LocalDate.of(2026, 11, 1), DateUtils.weekDates(anchor, 0).first())
    }

    @Test
    fun parsesDateFromIsoDateTime() {
        assertEquals(LocalDate.of(2026, 11, 4), DateUtils.date("2026-11-04T15:30:00"))
        assertNull(DateUtils.date(null))
        assertNull(DateUtils.date("short"))
    }

    @Test
    fun timeMathWrapsAcrossMidnight() {
        assertEquals(570, DateUtils.timeToMinutes("09:30"))
        assertEquals("00:15", DateUtils.addMinutes("23:45", 30))
        assertEquals("23:30", DateUtils.minutesToTime(-30))
    }
}
