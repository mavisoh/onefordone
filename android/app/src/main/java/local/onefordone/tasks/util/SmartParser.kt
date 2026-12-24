package local.onefordone.tasks.util

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.TemporalAdjusters

/**
 * A deliberately small natural-language quick-add parser.
 * It never calls the network and keeps the matched date/time words out of the title.
 */
object SmartParser {
    data class Parsed(
        val title: String,
        val dueDate: String? = null,
        val dueTime: String? = null,
        val priority: Int = 0,
        val tags: List<String> = emptyList(),
        val projectName: String? = null,
        val repeat: String? = null,
        val matched: Boolean = false,
    )

    private val tagRegex = Regex("""(?:^|\s)#([^\s#]+)""")
    private val projectRegex = Regex("""(?:^|\s)\+([^\s+]+)""")
    private val priorityRegex = Regex("""(?:^|\s)!(高|中|低|high|medium|low)(?=\s|$)""", RegexOption.IGNORE_CASE)
    private val isoDateRegex = Regex("""(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=\s|$)""")
    private val cnDateRegex = Regex("""(?:^|\s)(\d{1,2})月(\d{1,2})[日号]""")
    private val dayOffsetRegex = Regex("""(?:^|\s)(\d{1,2})天[后後]""")
    private val weekRegex = Regex("""(?:^|\s)(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天1-7])""")
    private val timeRegex = Regex("""(上午|早上|下午|晚上|中午|凌晨)?\s*(\d{1,2})[:：](\d{2})(?=\s|$)""")
    private val cnTimeRegex = Regex("""(上午|早上|下午|晚上|中午|凌晨)?\s*(\d{1,2})[点时](半|(\d{1,2})分?)?(?=\s|$|[^\d])""")
    private val repeatRegex = Regex("""(?:^|\s)!(每天|每周|每月|每年)(?=\s|$)""")

    fun parse(input: String, now: LocalDate = LocalDate.now(), nowTime: LocalTime = LocalTime.now()): Parsed {
        var text = input.trim()
        if (text.isEmpty()) return Parsed("")
        val tags = tagRegex.findAll(text).map { it.groupValues[1] }.filter { it.isNotBlank() }.toList()
        val project = projectRegex.find(text)?.groupValues?.get(1)
        val repeat = repeatRegex.find(text)?.groupValues?.get(1)?.let {
            when (it) {
                "每天" -> "daily"
                "每周" -> "weekly"
                "每月" -> "monthly"
                else -> "yearly"
            }
        }
        val priority = when (priorityRegex.find(text)?.groupValues?.get(1)?.lowercase()) {
            "高", "high" -> 3
            "中", "medium" -> 2
            "低", "low" -> 1
            else -> 0
        }

        var dueDate: LocalDate? = null
        var dueTime: LocalTime? = null
        val consumed = mutableListOf<IntRange>()

        fun consume(match: MatchResult) {
            val raw = match.value.trim()
            if (raw.isNotEmpty()) {
                val start = match.range.first + match.value.indexOf(raw)
                consumed += start until (start + raw.length)
            }
        }

        isoDateRegex.find(text)?.let { m ->
            runCatching { LocalDate.of(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt()) }
                .getOrNull()?.let { dueDate = it; consume(m) }
        }
        if (dueDate == null) {
            cnDateRegex.find(text)?.let { m ->
                val month = m.groupValues[1].toInt()
                val day = m.groupValues[2].toInt()
                if (month in 1..12 && day in 1..31) {
                    var candidate = runCatching { LocalDate.of(now.year, month, day) }.getOrNull()
                    if (candidate != null && candidate.isBefore(now.minusDays(1))) candidate = candidate.plusYears(1)
                    if (candidate != null) { dueDate = candidate; consume(m) }
                }
            }
        }
        if (dueDate == null) {
            dayOffsetRegex.find(text)?.let { m ->
                dueDate = now.plusDays(m.groupValues[1].toLong()); consume(m)
            }
        }
        if (dueDate == null) {
            val words = listOf("大后天" to 3, "后天" to 2, "明天" to 1, "今天" to 0)
            for ((word, offset) in words) {
                val idx = text.indexOf(word)
                if (idx >= 0) {
                    dueDate = now.plusDays(offset.toLong())
                    consumed += idx until idx + word.length
                    break
                }
            }
        }
        if (dueDate == null) {
            weekRegex.find(text)?.let { m ->
                val prefix = m.groupValues[1]
                val dayChar = m.groupValues[2]
                val target = when (dayChar) {
                    "一", "1" -> DayOfWeek.MONDAY
                    "二", "2" -> DayOfWeek.TUESDAY
                    "三", "3" -> DayOfWeek.WEDNESDAY
                    "四", "4" -> DayOfWeek.THURSDAY
                    "五", "5" -> DayOfWeek.FRIDAY
                    "六", "6" -> DayOfWeek.SATURDAY
                    else -> DayOfWeek.SUNDAY
                }
                val nextMonday = now.with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY))
                var candidate = when (prefix) {
                    "下" -> nextMonday.with(TemporalAdjusters.next(DayOfWeek.SUNDAY)).with(TemporalAdjusters.nextOrSame(target)).let {
                        // next Monday + distance to target, staying inside next week
                        nextMonday.plusDays(((target.value - DayOfWeek.MONDAY.value + 7) % 7).toLong())
                    }
                    "下下" -> nextMonday.plusDays(7 + ((target.value - DayOfWeek.MONDAY.value + 7) % 7).toLong())
                    "这", "本" -> now.with(TemporalAdjusters.nextOrSame(target))
                    else -> now.with(TemporalAdjusters.nextOrSame(target))
                }
                if (prefix.isNullOrBlank() && candidate == now && now.dayOfWeek != target) candidate = candidate.plusWeeks(1)
                if (prefix.isNullOrBlank() && candidate == now && now.dayOfWeek == target) {
                    // "周三" on Wednesday means today
                }
                dueDate = candidate
                consume(m)
            }
        }

        timeRegex.find(text)?.let { m ->
            val hour = m.groupValues[2].toInt()
            val minute = m.groupValues[3].toInt()
            if (hour in 0..23 && minute in 0..59) {
                dueTime = applyPeriod(m.groupValues[1], LocalTime.of(hour, minute))
                consume(m)
            }
        }
        if (dueTime == null) {
            cnTimeRegex.find(text)?.let { m ->
                val hour = m.groupValues[2].toInt()
                val minuteText = m.groupValues[3]
                val minute = when {
                    minuteText == "半" -> 30
                    m.groupValues[4].isNotBlank() -> m.groupValues[4].toInt()
                    else -> 0
                }
                if (hour in 0..23 && minute in 0..59) {
                    dueTime = applyPeriod(m.groupValues[1], LocalTime.of(hour, minute))
                    consume(m)
                }
            }
        }

        tagRegex.findAll(text).forEach { consume(it) }
        projectRegex.findAll(text).forEach { consume(it) }
        priorityRegex.findAll(text).forEach { consume(it) }
        repeatRegex.findAll(text).forEach { consume(it) }

        if (dueTime != null && dueDate == null) dueDate = now
        if (dueDate != null && dueTime == null) dueTime = null

        val cleaned = buildString {
            var cursor = 0
            val ranges = consumed.filter { it.first in text.indices && it.last in text.indices }
                .sortedBy { it.first }
                .fold(mutableListOf<IntRange>()) { acc, r ->
                    if (acc.isEmpty() || r.first > acc.last().last + 1) acc.add(r) else {
                        acc[acc.size - 1] = acc.last().first..maxOf(acc.last().last, r.last)
                    }
                    acc
                }
            for (r in ranges) {
                if (r.first > cursor) append(text.substring(cursor, r.first))
                cursor = maxOf(cursor, r.last + 1)
            }
            if (cursor < text.length) append(text.substring(cursor))
        }.replace(Regex("\\s+"), " ").trim().trim(',', '，', ';', '；')

        val finalTitle = cleaned.ifBlank { input.trim() }
        val matched = dueDate != null || dueTime != null || tags.isNotEmpty() || project != null || priority > 0 || repeat != null
        return Parsed(
            title = finalTitle,
            dueDate = dueDate?.toString(),
            dueTime = dueTime?.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm")),
            priority = priority,
            tags = tags,
            projectName = project,
            repeat = repeat,
            matched = matched,
        )
    }

    private fun applyPeriod(period: String, time: LocalTime): LocalTime {
        if (period.isBlank()) return time
        val hour = time.hour
        return when (period) {
            "下午", "晚上" -> if (hour in 1..11) time.withHour(hour + 12) else time
            "中午" -> if (hour in 1..10) time.withHour(hour + 12) else time
            "凌晨" -> time
            "上午", "早上" -> time
            else -> time
        }
    }

    /** Used by the quick-add toolbar to show a short recognition hint. */
    fun describe(parsed: Parsed): String {
        val bits = mutableListOf<String>()
        parsed.dueDate?.let { bits += DateUtils.relativeOrFull(DateUtils.date(it)) }
        parsed.dueTime?.let { bits += it }
        if (parsed.priority > 0) bits += listOf("低", "中", "高")[parsed.priority - 1] + "优先级"
        parsed.tags.forEach { bits += "#$it" }
        parsed.projectName?.let { bits += "+$it" }
        return bits.joinToString(" · ")
    }
}
