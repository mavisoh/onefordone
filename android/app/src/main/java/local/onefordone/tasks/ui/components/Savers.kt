package local.onefordone.tasks.ui.components

import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.mapSaver
import local.onefordone.tasks.data.RepeatRule

/** Keeps a custom repeat rule across rotation / process recreation. */
val RepeatRuleSaver: Saver<RepeatRule?, Any> = mapSaver(
    save = { rule ->
        if (rule == null) {
            emptyMap()
        } else {
            mapOf(
                "freq" to rule.freq,
                "interval" to rule.interval,
                "weekdays" to rule.weekdays.joinToString(","),
                "endType" to rule.endType,
                "endCount" to rule.endCount,
                "endDate" to (rule.endDate ?: ""),
                "count" to rule.count,
            )
        }
    },
    restore = { map ->
        if (map.isEmpty()) null else RepeatRule(
            freq = map["freq"] as? String ?: "daily",
            interval = map["interval"] as? Int ?: 1,
            weekdays = (map["weekdays"] as? String)
                ?.split(',')
                ?.mapNotNull { it.toIntOrNull() }
                ?: emptyList(),
            endType = map["endType"] as? String ?: "never",
            endCount = map["endCount"] as? Int ?: 0,
            endDate = (map["endDate"] as? String)?.takeIf { it.isNotBlank() },
            count = map["count"] as? Int ?: 0,
        )
    },
)
