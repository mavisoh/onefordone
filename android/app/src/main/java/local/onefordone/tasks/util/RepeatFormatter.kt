package local.onefordone.tasks.util

import local.onefordone.tasks.data.RepeatRule

object RepeatFormatter {
    private val weekdayNames = arrayOf("周日", "周一", "周二", "周三", "周四", "周五", "周六")

    fun label(rule: RepeatRule?): String {
        if (rule == null) return "不重复"
        val interval = rule.interval.coerceAtLeast(1)
        val base = when (rule.freq) {
            "weekday" -> "每个工作日"
            "daily" -> if (interval == 1) "每天" else "每 $interval 天"
            "weekly" -> {
                val days = rule.weekdays
                    .mapNotNull { weekdayNames.getOrNull(it % 7) }
                    .distinct()
                when {
                    days.isNotEmpty() -> "每周" + days.joinToString("、") { it.removePrefix("周") }
                    interval == 1 -> "每周"
                    else -> "每 $interval 周"
                }
            }
            "monthly" -> if (interval == 1) "每月" else "每 $interval 个月"
            "yearly" -> if (interval == 1) "每年" else "每 $interval 年"
            else -> "重复"
        }
        val end = when (rule.endType) {
            "count" -> " · 共 ${rule.endCount.coerceAtLeast(1)} 次"
            "date" -> rule.endDate?.let { " · 至 ${DateUtils.relativeOrFull(DateUtils.date(it))}" }.orEmpty()
            else -> ""
        }
        return base + end
    }
}
