package local.onefordone.tasks.util

import local.onefordone.tasks.data.RepeatRule
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

object Recurrence {
    fun nextDate(date: LocalDate, rule: RepeatRule): LocalDate {
        val interval = rule.interval.coerceAtLeast(1).toLong()
        return when (rule.freq) {
            "daily" -> date.plusDays(interval)
            "weekly" -> {
                val days = rule.weekdays.mapNotNull { w ->
                    when (w % 7) {
                        0 -> DayOfWeek.SUNDAY
                        1 -> DayOfWeek.MONDAY
                        2 -> DayOfWeek.TUESDAY
                        3 -> DayOfWeek.WEDNESDAY
                        4 -> DayOfWeek.THURSDAY
                        5 -> DayOfWeek.FRIDAY
                        else -> DayOfWeek.SATURDAY
                    }
                }.distinct()
                if (days.isEmpty()) date.plusWeeks(interval)
                else {
                    var candidate = date.plusDays(1)
                    repeat(21) {
                        if (candidate.dayOfWeek in days) return candidate
                        candidate = candidate.plusDays(1)
                    }
                    candidate
                }
            }
            "monthly" -> date.plusMonths(interval)
            "yearly" -> date.plusYears(interval)
            "weekday" -> {
                var candidate = date.plusDays(1)
                while (candidate.dayOfWeek == DayOfWeek.SATURDAY || candidate.dayOfWeek == DayOfWeek.SUNDAY) {
                    candidate = candidate.plusDays(1)
                }
                candidate
            }
            else -> date.plusDays(1)
        }
    }

    fun endReached(next: LocalDate, rule: RepeatRule, createdCount: Int): Boolean = when (rule.endType) {
        "count" -> rule.endCount in 1..createdCount
        "date" -> rule.endDate != null && DateUtils.date(rule.endDate)?.isBefore(next) == true
        else -> false
    }

    fun isRepeating(repeatJson: String?): Boolean = !repeatJson.isNullOrBlank() && repeatJson != "null"
}
