package local.onefordone.tasks.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalTime

class SmartParserTest {
    private val now = LocalDate.of(2026, 11, 4) // Wednesday
    private val morning = LocalTime.of(9, 0)

    @Test
    fun parsesEmbeddedChineseDateAndTime() {
        val parsed = SmartParser.parse("明天下午3点 开会", now, morning)
        assertEquals("2026-11-05", parsed.dueDate)
        assertEquals("15:00", parsed.dueTime)
        assertEquals("开会", parsed.title)
        assertTrue(parsed.matched)
    }

    @Test
    fun parsesWeekdayTimeTagAndPriority() {
        val parsed = SmartParser.parse("周五 15:30 项目评审 #工作 !高", now, morning)
        assertEquals("2026-11-06", parsed.dueDate)
        assertEquals("15:30", parsed.dueTime)
        assertEquals(listOf("工作"), parsed.tags)
        assertEquals(3, parsed.priority)
        assertEquals("项目评审", parsed.title)
    }

    @Test
    fun parsesNextWeekAndRelativeDays() {
        assertEquals("2026-11-09", SmartParser.parse("下周一 复盘", now, morning).dueDate)
        assertEquals("2026-11-07", SmartParser.parse("3天后 交房租", now, morning).dueDate)
        assertEquals("2026-11-05", SmartParser.parse("2026-11-05 提交报告", now, morning).dueDate)
        assertEquals("2026-11-20", SmartParser.parse("11月20日 生日", now, morning).dueDate)
    }

    @Test
    fun parsesRepeatAndTimeOnlyDate() {
        val parsed = SmartParser.parse("8:00 晨跑 !每天", now, morning)
        assertEquals("2026-11-04", parsed.dueDate)
        assertEquals("08:00", parsed.dueTime)
        assertEquals("daily", parsed.repeat)
        assertEquals("晨跑", parsed.title)
    }

    @Test
    fun leavesPlainTextUntouched() {
        val parsed = SmartParser.parse("买牛奶", now, morning)
        assertEquals("买牛奶", parsed.title)
        assertNull(parsed.dueDate)
        assertNull(parsed.dueTime)
        assertFalse(parsed.matched)
    }

    @Test
    fun emptyInputIsSafe() {
        val parsed = SmartParser.parse("   ", now, morning)
        assertEquals("", parsed.title)
        assertFalse(parsed.matched)
    }
}
