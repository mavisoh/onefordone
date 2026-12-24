package local.onefordone.tasks.util

import java.time.DayOfWeek
import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

object DateUtils {
    private val HM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    private val MD: DateTimeFormatter = DateTimeFormatter.ofPattern("M月d日")
    private val WEEK = arrayOf("周日", "周一", "周二", "周三", "周四", "周五", "周六")

    fun today(): LocalDate = LocalDate.now()

    fun todayKey(): String = today().toString()

    fun addDays(key: String, days: Int): String =
        (date(key) ?: today()).plusDays(days.toLong()).toString()

    fun date(value: String?): LocalDate? {
        val raw = value?.trim().orEmpty()
        if (raw.length < 8) return null
        return runCatching {
            when {
                raw.length >= 10 && raw[4] == '-' -> LocalDate.parse(raw.substring(0, 10))
                else -> LocalDate.parse(raw)
            }
        }.getOrNull()
    }

    fun dateTime(value: String?): LocalDateTime? {
        val raw = value?.trim().orEmpty()
        if (raw.length < 10) return null
        return runCatching { LocalDateTime.parse(raw.replace(' ', 'T')) }
            .recoverCatching { LocalDate.parse(raw.substring(0, 10)).atStartOfDay() }
            .getOrNull()
    }

    fun time(value: String?): LocalTime? {
        val raw = value?.trim().orEmpty()
        if (raw.isBlank()) return null
        return runCatching { LocalTime.parse(raw.take(5)) }.getOrNull()
    }

    fun format(date: LocalDate?): String = date?.format(MD) ?: ""

    fun weekday(date: LocalDate): String = WEEK[date.dayOfWeek.value % 7]

    fun longDate(date: LocalDate = today()): String = "${date.monthValue}月${date.dayOfMonth}日 ${weekday(date)}"

    fun headerDate(date: LocalDate = today()): String {
        val year = if (date.year == today().year) "" else "${date.year}年"
        return "$year${date.monthValue}月${date.dayOfMonth}日 ${weekday(date)}"
    }

    fun relative(date: LocalDate?): String {
        if (date == null) return ""
        return when (date.toEpochDay() - today().toEpochDay()) {
            0L -> "今天"
            1L -> "明天"
            2L -> "后天"
            -1L -> "昨天"
            -2L -> "前天"
            else -> format(date)
        }
    }

    fun relativeOrFull(date: LocalDate?): String {
        if (date == null) return ""
        val diff = date.toEpochDay() - today().toEpochDay()
        return if (diff in -2..2) relative(date) else "${format(date)} ${weekday(date)}"
    }

    fun isOverdue(date: String?, time: String?, allDay: Boolean): Boolean {
        val d = date(date) ?: return false
        val t = if (allDay) LocalTime.of(23, 59) else this.time(time) ?: LocalTime.of(23, 59)
        return LocalDateTime.of(d, t).isBefore(LocalDateTime.now())
    }

    fun daysUntil(dateKey: String?): Long? {
        val d = date(dateKey) ?: return null
        return Duration.between(today().atStartOfDay(), d.atStartOfDay()).toDays()
    }

    fun timeToMinutes(value: String?): Int? {
        val t = time(value) ?: return null
        return t.hour * 60 + t.minute
    }

    fun minutesToTime(minutes: Int): String {
        val m = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60)
        return String.format(Locale.US, "%02d:%02d", m / 60, m % 60)
    }

    fun addMinutes(value: String?, minutes: Int): String? {
        val m = timeToMinutes(value) ?: return null
        return minutesToTime(m + minutes)
    }

    fun nowTime(): String = LocalTime.now().format(HM)

    fun nextHalfHour(): String {
        val now = LocalTime.now()
        val rounded = now.withSecond(0).withNano(0)
        val add = if (rounded.minute < 30) 30 - rounded.minute else 60 - rounded.minute
        return rounded.plusMinutes(add.toLong()).format(HM)
    }

    fun monthGrid(year: Int, month: Int, weekStart: Int = 0): List<LocalDate?> {
        val ym = YearMonth.of(year, month)
        val first = ym.atDay(1)
        val offset = (first.dayOfWeek.value % 7 - weekStart + 7) % 7
        val start = first.minusDays(offset.toLong())
        return (0 until 42).map { i ->
            val d = start.plusDays(i.toLong())
            if (d.monthValue == month) d else null
        }
    }

    fun weekdayHeaders(weekStart: Int = 0): List<String> =
        (0 until 7).map { WEEK[(it + weekStart) % 7].replace("周", "") }

    fun sameDay(a: String?, b: String?): Boolean = date(a) != null && date(a) == date(b)

    fun weekDates(anchor: LocalDate, weekStart: Int = 0): List<LocalDate> {
        val offset = (anchor.dayOfWeek.value % 7 - weekStart + 7) % 7
        val start = anchor.minusDays(offset.toLong())
        return (0 until 7).map { start.plusDays(it.toLong()) }
    }

    fun isToday(key: String?): Boolean = date(key) == today()

    fun dayOfWeekLabel(d: DayOfWeek): String =
        d.getDisplayName(TextStyle.SHORT, Locale.CHINA)
}
