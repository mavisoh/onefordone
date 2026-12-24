package local.onefordone.tasks.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import local.onefordone.tasks.data.RepeatRule
import local.onefordone.tasks.util.DateUtils
import local.onefordone.tasks.util.RepeatFormatter
import java.time.LocalDate
import java.time.YearMonth

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DatePickerModal(
    initialDate: String?,
    weekStart: Int = 0,
    allowClear: Boolean = true,
    onDismiss: () -> Unit,
    onPick: (String?) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        DatePickerPanel(initialDate, weekStart, allowClear, onDismiss, onPick)
    }
}

@Composable
fun DatePickerPanel(
    initialDate: String?,
    weekStart: Int = 0,
    allowClear: Boolean = true,
    onDismiss: () -> Unit,
    onPick: (String?) -> Unit,
) {
    val initial = DateUtils.date(initialDate) ?: DateUtils.today()
    var month by remember(initialDate) { mutableStateOf(YearMonth.from(initial)) }
    var selected by remember(initialDate) { mutableStateOf<LocalDate?>(DateUtils.date(initialDate)) }

    fun pick(date: LocalDate?) {
        selected = date
        onPick(date?.toString())
        onDismiss()
    }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp)
                .padding(bottom = 12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("选择日期", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Outlined.Close, "关闭", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                val today = DateUtils.today()
                listOf(
                    today to "今天",
                    today.plusDays(1) to "明天",
                    today.plusDays(2) to "后天",
                    today.with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY)) to "下周一",
                ).distinctBy { it.first }.forEach { (date, label) ->
                    QuickPickChip(
                        label = label,
                        active = selected == date,
                        onClick = { pick(date) },
                    )
                }
                if (allowClear) {
                    QuickPickChip(label = "无日期", active = selected == null, onClick = { pick(null) })
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { month = month.minusMonths(1) }) {
                    Icon(Icons.Outlined.ChevronLeft, "上个月", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text(
                    "${month.year}年${month.monthValue}月",
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                IconButton(onClick = { month = month.plusMonths(1) }) {
                    Icon(Icons.Outlined.ChevronRight, "下个月", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(modifier = Modifier.fillMaxWidth()) {
                DateUtils.weekdayHeaders(weekStart).forEach { label ->
                    Text(
                        label,
                        modifier = Modifier.weight(1f),
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            DateUtils.monthGrid(month.year, month.monthValue, weekStart).chunked(7).forEach { week ->
                Row(modifier = Modifier.fillMaxWidth().height(44.dp)) {
                    week.forEach { day ->
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                            if (day == null || day.monthValue != month.monthValue) {
                                Spacer(Modifier.size(36.dp))
                            } else {
                                val active = day == selected
                                val isToday = day == DateUtils.today()
                                Box(
                                    modifier = Modifier
                                        .size(36.dp)
                                        .clip(CircleShape)
                                        .then(
                                            when {
                                                active -> Modifier.background(MaterialTheme.colorScheme.primary)
                                                isToday -> Modifier.border(1.dp, MaterialTheme.colorScheme.primary, CircleShape)
                                                else -> Modifier
                                            },
                                        )
                                        .combinedClickable(onClick = { selected = day }, onLongClick = null),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        day.dayOfMonth.toString(),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = when {
                                            active -> MaterialTheme.colorScheme.onPrimary
                                            isToday -> MaterialTheme.colorScheme.primary
                                            else -> MaterialTheme.colorScheme.onSurface
                                        },
                                        fontWeight = if (active || isToday) FontWeight.SemiBold else FontWeight.Normal,
                                    )
                                }
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (allowClear && selected != null) {
                    TextButton(onClick = { pick(null) }) {
                        Text("清除日期", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                Spacer(Modifier.weight(1f))
                TextButton(onClick = onDismiss) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                TextButton(
                    onClick = { pick(selected) },
                    enabled = selected != null || allowClear,
                ) {
                    Text("确定", fontWeight = FontWeight.SemiBold)
                }
            }
        }
}

@Composable
private fun QuickPickChip(label: String, active: Boolean, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.labelMedium,
        color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        maxLines = 1,
    )
}

@Composable
fun TimePickerModal(
    initialTime: String?,
    allowClear: Boolean = true,
    onDismiss: () -> Unit,
    onPick: (String?) -> Unit,
) {
    val parsed = DateUtils.time(initialTime)
    val state = rememberTimePickerState(
        initialHour = parsed?.hour ?: 9,
        initialMinute = parsed?.minute ?: 0,
        is24Hour = true,
    )
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text("选择时间") },
        text = {
            Column {
                TimePicker(state = state)
                if (allowClear) {
                    TextButton(onClick = { onPick(null) }) {
                        Text("设为全天", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                onPick(String.format(java.util.Locale.US, "%02d:%02d", state.hour, state.minute))
            }) { Text("确定", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) } },
    )
}

data class PickerOption(
    val value: String,
    val label: String,
    val icon: ImageVector? = null,
    val color: Color? = null,
    val detail: String? = null,
    val enabled: Boolean = true,
)

/**
 * A sheet-style single choice picker. Unlike Material's RadioButton dialog it
 * has one clear selection affordance, project colours and room for metadata,
 * and it matches the rest of the app's bottom-sheet interactions.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PickerSheet(
    title: String,
    options: List<PickerOption>,
    selected: String?,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Outlined.Close, "关闭", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.height(4.dp))
            LazyColumn(modifier = Modifier.heightIn(max = 500.dp)) {
                items(options, key = { it.value }) { option ->
                    val active = option.value == selected
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 2.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
                            .combinedClickable(
                                onClick = {
                                    if (option.enabled) {
                                        onSelect(option.value)
                                        onDismiss()
                                    }
                                },
                                onLongClick = null,
                            )
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        when {
                            option.icon != null -> Icon(
                                option.icon,
                                null,
                                tint = option.color ?: MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(19.dp),
                            )
                            option.color != null -> Box(
                                Modifier.size(10.dp).clip(CircleShape).background(option.color),
                            )
                            else -> Spacer(Modifier.width(19.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                option.label,
                                style = MaterialTheme.typography.bodyLarge,
                                color = when {
                                    !option.enabled -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)
                                    active -> MaterialTheme.colorScheme.primary
                                    else -> MaterialTheme.colorScheme.onSurface
                                },
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (!option.detail.isNullOrBlank()) {
                                Text(
                                    option.detail,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        if (active) {
                            Icon(
                                Icons.Outlined.Check,
                                "已选择",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(19.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/* ------------------------------ repeat rule ----------------------------- */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RepeatPickerSheet(
    initial: RepeatRule?,
    onDismiss: () -> Unit,
    onPick: (RepeatRule?) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var freq by remember(initial) { mutableStateOf(initial?.freq ?: "daily") }
    var enabled by remember(initial) { mutableStateOf(initial != null) }
    var interval by remember(initial) { mutableIntStateOf(initial?.interval?.coerceAtLeast(1) ?: 1) }
    var weekdays by remember(initial) { mutableStateOf(initial?.weekdays?.toSet() ?: emptySet()) }
    var endType by remember(initial) { mutableStateOf(initial?.endType ?: "never") }
    var endCount by remember(initial) { mutableIntStateOf(initial?.endCount?.coerceAtLeast(1) ?: 10) }
    var endDate by remember(initial) { mutableStateOf(initial?.endDate) }
    var showEndDate by remember { mutableStateOf(false) }

    fun build(): RepeatRule? {
        if (!enabled) return null
        val count = initial?.count ?: 0
        return RepeatRule(
            freq = freq,
            interval = if (freq == "weekday") 1 else interval.coerceAtLeast(1),
            weekdays = if (freq == "weekly") weekdays.sorted() else emptyList(),
            endType = endType,
            endCount = if (endType == "count") endCount.coerceAtLeast(1) else 0,
            endDate = if (endType == "date") endDate else null,
            count = count,
        )
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        if (showEndDate) {
            DatePickerPanel(
                initialDate = endDate,
                allowClear = false,
                onDismiss = {
                    showEndDate = false
                    if (endDate == null) endType = "never"
                },
                onPick = { value ->
                    if (value != null) endDate = value
                    showEndDate = false
                },
            )
        } else {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("重复", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Outlined.Close, "关闭", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Text(
                "让这件事按计划自动再次出现",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 4.dp, bottom = 12.dp),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.fillMaxWidth()) {
                RepeatTypeChip("不重复", !enabled) {
                    enabled = false
                    onPick(null)
                    onDismiss()
                }
                RepeatTypeChip("每天", enabled && freq == "daily") {
                    enabled = true; freq = "daily"; interval = 1
                }
                RepeatTypeChip("工作日", enabled && freq == "weekday") {
                    enabled = true; freq = "weekday"; interval = 1
                }
            }
            Spacer(Modifier.height(7.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.fillMaxWidth()) {
                RepeatTypeChip("每周", enabled && freq == "weekly") {
                    enabled = true; freq = "weekly"; interval = 1
                }
                RepeatTypeChip("每月", enabled && freq == "monthly") {
                    enabled = true; freq = "monthly"; interval = 1
                }
                RepeatTypeChip("每年", enabled && freq == "yearly") {
                    enabled = true; freq = "yearly"; interval = 1
                }
            }
            if (enabled) {
                if (freq == "weekly") {
                    Spacer(Modifier.height(16.dp))
                    Text("重复的星期", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(7.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(1 to "一", 2 to "二", 3 to "三", 4 to "四", 5 to "五", 6 to "六", 0 to "日").forEach { (value, label) ->
                            val on = value in weekdays
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(34.dp)
                                    .clip(CircleShape)
                                    .background(if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                                    .combinedClickable(
                                        onClick = { weekdays = if (on) weekdays - value else weekdays + value },
                                        onLongClick = null,
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    label,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (on) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                    Text(
                        if (weekdays.isEmpty()) "未选择时按原日期每周重复" else "在选中的星期重复",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 5.dp),
                    )
                }
                if (freq != "weekday" && !(freq == "weekly" && weekdays.isNotEmpty())) {
                    Spacer(Modifier.height(16.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("间隔", style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.weight(1f))
                        Stepper(
                            value = interval,
                            label = when (freq) {
                                "daily" -> "天"
                                "weekly" -> "周"
                                "monthly" -> "个月"
                                else -> "年"
                            },
                            onChange = { interval = it.coerceIn(1, 99) },
                        )
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text("结束", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(7.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    RepeatTypeChip("永不", endType == "never") { endType = "never" }
                    RepeatTypeChip("重复次数", endType == "count") { endType = "count" }
                    RepeatTypeChip("到某天", endType == "date") { endType = "date"; showEndDate = true }
                }
                if (endType == "count") {
                    Spacer(Modifier.height(9.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("共重复", style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.weight(1f))
                        Stepper(value = endCount, label = "次", onChange = { endCount = it.coerceIn(1, 999) })
                    }
                }
                if (endType == "date") {
                    Spacer(Modifier.height(9.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .combinedClickable(onClick = { showEndDate = true }, onLongClick = null)
                            .padding(horizontal = 12.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("截止日期", style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.weight(1f))
                        Text(
                            endDate?.let { DateUtils.relativeOrFull(DateUtils.date(it)) } ?: "选择日期",
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (endDate == null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
            }
            Spacer(Modifier.height(18.dp))
            Text(
                if (!enabled) "不重复" else RepeatFormatter.label(build()),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(10.dp))
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                TextButton(
                    onClick = {
                        onPick(build())
                        onDismiss()
                    },
                ) { Text("确定", fontWeight = FontWeight.SemiBold) }
            }
        }
        }
    }
}

@Composable
private fun RepeatTypeChip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(horizontal = 13.dp, vertical = 8.dp),
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun Stepper(value: Int, label: String, onChange: (Int) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { onChange(value - 1) }, modifier = Modifier.size(34.dp)) {
            Icon(Icons.Outlined.Remove, "减少", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
        }
        Text(
            "$value $label",
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier.width(62.dp),
            textAlign = TextAlign.Center,
        )
        IconButton(onClick = { onChange(value + 1) }, modifier = Modifier.size(34.dp)) {
            Icon(Icons.Outlined.Add, "增加", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
        }
    }
}

/* ----------------------------- legacy dialogs ---------------------------- */

@Composable
@Deprecated("Use PickerSheet")
fun OptionDialog(
    title: String,
    options: List<Pair<String, String>>,
    selected: String?,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                options.forEach { (value, label) ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                onSelect(value)
                                onDismiss()
                            }
                            .padding(vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (value == selected) Icon(Icons.Outlined.Check, null, tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("关闭") } },
    )
}

@Composable
fun ConfirmDialog(
    title: String,
    text: String,
    confirmText: String = "确定",
    destructive: Boolean = false,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(title) },
        text = { Text(text, style = MaterialTheme.typography.bodyMedium) },
        confirmButton = {
            TextButton(onClick = {
                onConfirm()
                onDismiss()
            }) {
                Text(confirmText, color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

@Composable
fun TextInputDialog(
    title: String,
    hint: String,
    initial: String = "",
    confirmText: String = "确定",
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
    var value by remember { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(title) },
        text = {
            androidx.compose.material3.OutlinedTextField(
                value = value,
                onValueChange = { value = it },
                placeholder = { Text(hint) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            TextButton(onClick = {
                if (value.isNotBlank()) {
                    onConfirm(value.trim())
                    onDismiss()
                }
            }) { Text(confirmText) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

@Composable
fun QuickDateRow(
    selected: String?,
    onPick: (String?) -> Unit,
) {
    val today = DateUtils.today()
    val items = listOf(
        null to "无日期",
        today.toString() to "今天",
        today.plusDays(1).toString() to "明天",
        today.plusDays(2).toString() to "后天",
        today.with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY)).toString() to "下周一",
    ).distinctBy { it.first }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items.forEach { (value, label) ->
            val active = value == selected
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .clickable { onPick(value) }
                    .padding(horizontal = 2.dp, vertical = 4.dp)
                    .background(
                        if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                        RoundedCornerShape(8.dp),
                    )
                    .padding(horizontal = 9.dp, vertical = 6.dp),
            )
        }
    }
}
