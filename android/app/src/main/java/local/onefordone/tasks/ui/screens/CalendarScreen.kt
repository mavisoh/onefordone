package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.OneForDoneHeader
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.TaskRow
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.ConflictDetector
import local.onefordone.tasks.util.DateUtils
import java.time.LocalDate
import java.time.YearMonth

@Composable
fun CalendarScreen(
    vm: MainViewModel,
    onOpenDrawer: () -> Unit,
    onOpenTask: (String) -> Unit,
    onQuickAdd: (String) -> Unit,
) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val session by vm.session.collectAsStateWithLifecycle()
    val month by vm.calendarMonth.collectAsStateWithLifecycle()
    val selectedDate by vm.selectedDate.collectAsStateWithLifecycle()
    val projectMap = remember(projects) { projects.associateBy { it.id } }
    val tasksByDate = remember(tasks) { tasks.groupBy { it.dueDate?.take(10) } }
    val selectedTasks = tasksByDate[selectedDate.toString()].orEmpty()
    val activeSelected = selectedTasks.filter { !it.completed }.sortedWith(compareBy({ !it.isAllDay }, { it.dueTime ?: "99:99" }))
    val doneSelected = selectedTasks.filter { it.completed }
    val conflictPairs = remember(tasks) { ConflictDetector.scan(tasks) }
    val conflicting = remember(conflictPairs) {
        buildSet<String> {
            conflictPairs.forEach { add(it.a.id); add(it.b.id) }
        }
    }
    val monthTaskCount = tasks.count { task ->
        DateUtils.date(task.dueDate)?.let { it.year == month.year && it.monthValue == month.monthValue } == true
    }
    var weekMode by rememberSaveable { mutableStateOf(false) }
    val weekStart = session?.weekStart ?: 0
    val weekDays = remember(selectedDate, weekStart) { DateUtils.weekDates(selectedDate, weekStart) }
    val weekTaskCount = tasks.count { task -> DateUtils.date(task.dueDate)?.let { it in weekDays } == true }
    val weekLabel = remember(weekDays) {
        val first = weekDays.first()
        val last = weekDays.last()
        val year = if (first.year == LocalDate.now().year) "" else "${first.year}年"
        "$year${first.monthValue}月${first.dayOfMonth}日 – ${last.monthValue}月${last.dayOfMonth}日"
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        contentPadding = PaddingValues(bottom = 108.dp),
    ) {
        item {
            OneForDoneHeader(
                title = "日历",
                subtitle = if (weekMode) {
                    val label = if (LocalDate.now() in weekDays) "本周" else weekLabel
                    "$label · ${weekTaskCount} 项安排"
                } else {
                    "${month.year}年${month.monthValue}月 · ${monthTaskCount} 项安排"
                },
                leading = {
                    Avatar(
                        session?.displayName?.takeIf { it.isNotBlank() } ?: "日",
                        36,
                        onOpenDrawer,
                    )
                },
                actions = {
                    CalendarModeSwitch(week = weekMode, onChange = { weekMode = it })
                    Spacer(Modifier.width(2.dp))
                    IconButton(onClick = { vm.goToday() }) {
                        Icon(Icons.Outlined.Today, "回到今天", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                },
            )
        }
        if (weekMode) {
            item {
                WeekStripCard(
                    days = weekDays,
                    selected = selectedDate,
                    tasksByDate = tasksByDate,
                    onSelect = { vm.selectDate(it) },
                    onPrev = { vm.selectDate(weekDays.first().minusDays(7)) },
                    onNext = { vm.selectDate(weekDays.first().plusDays(7)) },
                )
            }
            item {
                SelectedDayHeader(
                    date = selectedDate,
                    activeCount = activeSelected.size,
                    doneCount = doneSelected.size,
                    onAdd = { onQuickAdd(selectedDate.toString()) },
                )
            }
            item {
                WeekTimeline(
                    date = selectedDate,
                    tasks = selectedTasks,
                    projects = projectMap,
                    conflicting = conflicting,
                    onOpenTask = onOpenTask,
                )
            }
        } else {
            item {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp)
                        .padding(top = 2.dp)
                        .clip(RoundedCornerShape(22.dp)),
                    color = MaterialTheme.colorScheme.surface,
                    tonalElevation = 0.dp,
                    shadowElevation = 0.dp,
                ) {
                    MonthCalendar(
                        month = month,
                        selected = selectedDate,
                        weekStart = weekStart,
                        tasksByDate = tasksByDate,
                        onPrev = { vm.previousMonth() },
                        onNext = { vm.nextMonth() },
                        onSelect = { vm.selectDate(it) },
                    )
                }
            }
            item {
                SelectedDayHeader(
                    date = selectedDate,
                    activeCount = activeSelected.size,
                    doneCount = doneSelected.size,
                    onAdd = { onQuickAdd(selectedDate.toString()) },
                )
            }
            if (activeSelected.isEmpty() && doneSelected.isEmpty()) {
                item {
                    EmptyState(
                        title = "这一天很空",
                        subtitle = "点“添加”安排一件事，或者去别的日期看看。",
                        icon = Icons.Outlined.EventAvailable,
                    )
                }
            } else {
                items(activeSelected, key = { it.id }) { task ->
                    TaskRow(
                        task = task,
                        project = projectMap[task.projectId],
                        conflict = task.id in conflicting,
                        compact = true,
                        onClick = { onOpenTask(task.id) },
                        onToggle = { vm.completeTask(task.id, true) },
                        onLongClick = { onOpenTask(task.id) },
                        onPostpone = { vm.postponeTask(task.id, 1) },
                        onCompleteSwipe = { vm.completeTask(task.id, true) },
                    )
                }
                if (doneSelected.isNotEmpty()) {
                    item {
                        Text(
                            "已完成 ${doneSelected.size}",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 20.dp, vertical = 14.dp),
                        )
                    }
                    items(doneSelected, key = { "done_${it.id}" }) { task ->
                        TaskRow(
                            task = task,
                            project = projectMap[task.projectId],
                            compact = true,
                            showDate = false,
                            onClick = { onOpenTask(task.id) },
                            onToggle = { vm.completeTask(task.id, false) },
                            onLongClick = { onOpenTask(task.id) },
                            onPostpone = { vm.postponeTask(task.id, 1) },
                            onCompleteSwipe = { vm.completeTask(task.id, false) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SelectedDayHeader(
    date: LocalDate,
    activeCount: Int,
    doneCount: Int,
    onAdd: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column {
            Text(
                text = if (date == LocalDate.now()) "今天" else DateUtils.longDate(date),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = "$activeCount 项待办 · $doneCount 项已完成",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.weight(1f))
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(9.dp))
                .background(MaterialTheme.colorScheme.primaryContainer)
                .combinedClickable(onClick = onAdd, onLongClick = null)
                .padding(horizontal = 10.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("+ 添加", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun CalendarModeSwitch(week: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(9.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        listOf(false to "月", true to "周").forEach { (isWeek, label) ->
            val active = week == isWeek
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (active) MaterialTheme.colorScheme.primary else Color.Transparent)
                    .combinedClickable(onClick = { onChange(isWeek) }, onLongClick = null)
                    .padding(horizontal = 9.dp, vertical = 5.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                )
            }
        }
    }
}

@Composable
private fun WeekStripCard(
    days: List<LocalDate>,
    selected: LocalDate,
    tasksByDate: Map<String?, List<TaskEntity>>,
    onSelect: (LocalDate) -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .padding(top = 2.dp)
            .clip(RoundedCornerShape(22.dp)),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                WeekArrow(Icons.Outlined.ChevronLeft, "上一周", onPrev)
                Text(
                    text = run {
                        val first = days.first()
                        val last = days.last()
                        val year = if (first.year == LocalDate.now().year) "" else "${first.year}年"
                        "$year${first.monthValue}月${first.dayOfMonth}日 – ${last.monthValue}月${last.dayOfMonth}日"
                    },
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                WeekArrow(Icons.Outlined.ChevronRight, "下一周", onNext)
            }
            Row(Modifier.fillMaxWidth().padding(bottom = 2.dp)) {
                days.forEach { day ->
                    val dayTasks = tasksByDate[day.toString()].orEmpty()
                    WeekDayCell(
                        day = day,
                        selected = day == selected,
                        count = dayTasks.size,
                        doneCount = dayTasks.count { it.completed },
                        onClick = { onSelect(day) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun WeekArrow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(30.dp)
            .clip(CircleShape)
            .combinedClickable(onClick = onClick, onLongClick = null),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun WeekDayCell(
    day: LocalDate,
    selected: Boolean,
    count: Int,
    doneCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = DateUtils.weekday(day).replace("周", ""),
            style = MaterialTheme.typography.labelSmall,
            fontSize = 10.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(2.dp))
        Box(
            modifier = Modifier
                .size(30.dp)
                .clip(CircleShape)
                .then(
                    when {
                        selected -> Modifier.background(MaterialTheme.colorScheme.primary)
                        day == LocalDate.now() -> Modifier.border(1.dp, MaterialTheme.colorScheme.primary, CircleShape)
                        else -> Modifier
                    }
                ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = day.dayOfMonth.toString(),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (selected || day == LocalDate.now()) FontWeight.SemiBold else FontWeight.Normal,
                color = when {
                    selected -> MaterialTheme.colorScheme.onPrimary
                    day == LocalDate.now() -> MaterialTheme.colorScheme.primary
                    else -> MaterialTheme.colorScheme.onSurface
                },
            )
        }
        Spacer(Modifier.height(3.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            repeat(count.coerceAtMost(3)) { index ->
                val open = index < (count - doneCount)
                Box(
                    Modifier
                        .size(3.5.dp)
                        .clip(CircleShape)
                        .background(
                            when {
                                selected -> MaterialTheme.colorScheme.primary.copy(alpha = if (open) 1f else 0.5f)
                                open -> MaterialTheme.colorScheme.primary
                                else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
                            }
                        )
                )
            }
        }
    }
}

private const val TIMELINE_START_HOUR = 7
private const val TIMELINE_MIN_BLOCK = 25

private data class TimelineSlot(
    val task: TaskEntity,
    val startMin: Int,
    val endMin: Int,
    val lane: Int,
    val lanes: Int,
)

private fun layoutTimeline(tasks: List<TaskEntity>, fromMinute: Int): List<TimelineSlot> {
    data class Entry(val task: TaskEntity, val start: Int, val end: Int, var lane: Int = 0)
    val entries = tasks.mapNotNull { task ->
        val start = DateUtils.timeToMinutes(task.dueTime) ?: return@mapNotNull null
        if (start < fromMinute) return@mapNotNull null
        val rawEnd = DateUtils.timeToMinutes(task.endTime) ?: (start + TIMELINE_MIN_BLOCK)
        val end = (if (rawEnd <= start) start + TIMELINE_MIN_BLOCK else rawEnd)
            .coerceAtMost(24 * 60)
        Entry(task.copy(dueTime = task.dueTime?.take(5)), start.coerceAtMost(24 * 60 - 1), end)
    }.sortedWith(compareBy({ it.start }, { it.end }))
    val result = mutableListOf<TimelineSlot>()
    var index = 0
    while (index < entries.size) {
        var clusterEnd = entries[index].end
        var next = index + 1
        while (next < entries.size && entries[next].start < clusterEnd) {
            clusterEnd = maxOf(clusterEnd, entries[next].end)
            next++
        }
        val cluster = entries.subList(index, next)
        val laneEnds = mutableListOf<Int>()
        for (entry in cluster) {
            var lane = laneEnds.indexOfFirst { it <= entry.start }
            if (lane == -1) {
                lane = laneEnds.size
                laneEnds.add(entry.end)
            } else {
                laneEnds[lane] = entry.end
            }
            entry.lane = lane
        }
        cluster.forEach { entry ->
            result += TimelineSlot(entry.task, entry.start, entry.end, entry.lane, laneEnds.size)
        }
        index = next
    }
    return result
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WeekTimeline(
    date: LocalDate,
    tasks: List<TaskEntity>,
    projects: Map<String, ProjectEntity>,
    conflicting: Set<String>,
    onOpenTask: (String) -> Unit,
) {
    val allDay = tasks.filter { it.isAllDay || it.dueTime.isNullOrBlank() }
        .sortedWith(compareBy({ it.completed }, { it.sortOrder }))
    val timed = tasks.filter { !it.isAllDay && !it.dueTime.isNullOrBlank() }
    val foldCut = TIMELINE_START_HOUR * 60
    val early = timed.filter { (DateUtils.timeToMinutes(it.dueTime) ?: 0) < foldCut }
        .sortedBy { it.dueTime }
    val slots = remember(tasks) { layoutTimeline(timed, foldCut) }
    val dark = MaterialTheme.colorScheme.background.luminance() < 0.5f

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .padding(bottom = 10.dp)
            .clip(RoundedCornerShape(22.dp)),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)) {
            if (allDay.isNotEmpty()) {
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
                    Text(
                        "全天",
                        modifier = Modifier.width(42.dp).padding(top = 3.dp),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    FlowRow(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        allDay.forEach { task ->
                            AllDayChip(
                                task = task,
                                color = projectColor(projects[task.projectId]?.color ?: "#4772FA"),
                                onClick = { onOpenTask(task.id) },
                            )
                        }
                    }
                }
            }
            if (early.isNotEmpty()) {
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.width(42.dp)) {
                        Text("凌晨", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("00–07", fontSize = 9.sp, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f))
                    }
                    FlowRow(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        early.forEach { task ->
                            AllDayChip(
                                task = task,
                                color = projectColor(projects[task.projectId]?.color ?: "#4772FA"),
                                prefix = task.dueTime?.take(5),
                                onClick = { onOpenTask(task.id) },
                            )
                        }
                    }
                }
            }
            if (tasks.isEmpty()) {
                Text(
                    "这一天还没有安排，点“添加”开始规划。",
                    modifier = Modifier.padding(start = 42.dp, bottom = 8.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            TimelineGrid(
                date = date,
                slots = slots,
                projects = projects,
                conflicting = conflicting,
                dark = dark,
                onOpenTask = onOpenTask,
            )
        }
    }
}

@Composable
private fun AllDayChip(
    task: TaskEntity,
    color: Color,
    prefix: String? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .widthIn(max = 240.dp)
            .clip(RoundedCornerShape(7.dp))
            .background(color.copy(alpha = 0.13f))
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(horizontal = 7.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(5.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(5.dp))
        if (!prefix.isNullOrBlank()) {
            Text("$prefix ", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Text(
            text = task.title,
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = if (task.completed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
            textDecoration = if (task.completed) TextDecoration.LineThrough else null,
        )
    }
}

@Composable
private fun TimelineGrid(
    date: LocalDate,
    slots: List<TimelineSlot>,
    projects: Map<String, ProjectEntity>,
    conflicting: Set<String>,
    dark: Boolean,
    onOpenTask: (String) -> Unit,
) {
    val hourHeight = 56.dp
    val gutter = 42.dp
    val totalHeight = hourHeight * (24 - TIMELINE_START_HOUR).toFloat()
    val lineColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)
    val mutedColor = MaterialTheme.colorScheme.onSurfaceVariant
    val now = java.time.LocalTime.now()
    val showNow = date == LocalDate.now() && now.hour >= TIMELINE_START_HOUR

    BoxWithConstraints(modifier = Modifier.fillMaxWidth().height(totalHeight)) {
        val contentWidth = maxWidth - gutter - 2.dp
        Canvas(Modifier.fillMaxSize()) {
            val gutterPx = gutter.toPx()
            val hourPx = hourHeight.toPx()
            for (line in 0..(24 - TIMELINE_START_HOUR)) {
                val y = line * hourPx
                drawLine(
                    color = lineColor,
                    start = Offset(gutterPx, y),
                    end = Offset(size.width, y),
                    strokeWidth = if (line == 0) 1.2.dp.toPx() else 0.7.dp.toPx(),
                )
            }
            drawLine(
                color = lineColor,
                start = Offset(gutterPx, 0f),
                end = Offset(gutterPx, size.height),
                strokeWidth = 0.7.dp.toPx(),
            )
        }
        for (hour in TIMELINE_START_HOUR until 24) {
            val index = hour - TIMELINE_START_HOUR
            Text(
                text = String.format(java.util.Locale.US, "%02d:00", hour),
                modifier = Modifier
                    .width(gutter)
                    .offset(y = if (index == 0) 0.dp else hourHeight * index.toFloat() - 6.dp)
                    .padding(end = 6.dp),
                textAlign = TextAlign.End,
                fontSize = 9.sp,
                color = mutedColor,
            )
        }
        slots.forEach { slot ->
            val color = projectColor(projects[slot.task.projectId]?.color ?: "#4772FA")
            val topMinutes = (slot.startMin - TIMELINE_START_HOUR * 60).coerceAtLeast(0)
            val top = hourHeight * (topMinutes / 60f)
            val blockHeight = (hourHeight * ((slot.endMin - slot.startMin) / 60f) - 2.dp)
                .coerceAtLeast(24.dp)
            val laneWidth = contentWidth / slot.lanes.toFloat()
            val blockWidth = (laneWidth - 2.dp).coerceAtLeast(20.dp)
            val timeLabel = if (!slot.task.endTime.isNullOrBlank()) {
                "${slot.task.dueTime}–${slot.task.endTime!!.take(5)}"
            } else {
                slot.task.dueTime.orEmpty()
            }
            Row(
                modifier = Modifier
                    .offset(
                        x = gutter + 2.dp + laneWidth * slot.lane.toFloat(),
                        y = top + 1.dp,
                    )
                    .width(blockWidth)
                    .height(blockHeight)
                    .clip(RoundedCornerShape(7.dp))
                    .background(color.copy(alpha = if (dark) 0.28f else 0.13f))
                    .then(
                        if (slot.task.id in conflicting) {
                            Modifier.border(1.dp, OneForDoneColors.Amber.copy(alpha = 0.8f), RoundedCornerShape(7.dp))
                        } else {
                            Modifier
                        }
                    )
                    .combinedClickable(onClick = { onOpenTask(slot.task.id) }, onLongClick = null),
            ) {
                Box(Modifier.width(3.dp).fillMaxHeight().background(color))
                Column(Modifier.fillMaxWidth().padding(horizontal = 5.dp, vertical = 3.dp)) {
                    Text(
                        text = slot.task.title,
                        fontSize = 10.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = if (blockHeight >= 40.dp) 2 else 1,
                        overflow = TextOverflow.Ellipsis,
                        color = if (slot.task.completed) mutedColor else MaterialTheme.colorScheme.onSurface,
                        textDecoration = if (slot.task.completed) TextDecoration.LineThrough else null,
                    )
                    if (blockHeight >= 40.dp && timeLabel.isNotBlank()) {
                        Spacer(Modifier.height(1.dp))
                        Text(timeLabel, fontSize = 9.sp, color = mutedColor, maxLines = 1)
                    }
                }
            }
        }
        if (showNow) {
            val nowMinutes = now.hour * 60 + now.minute
            val y = hourHeight * ((nowMinutes - TIMELINE_START_HOUR * 60) / 60f)
            Box(
                Modifier
                    .offset(x = gutter - 3.dp, y = y - 3.dp)
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.error),
            )
            Box(
                Modifier
                    .offset(x = gutter, y = y)
                    .fillMaxWidth()
                    .height(1.5.dp)
                    .background(MaterialTheme.colorScheme.error),
            )
        }
    }
}

@Composable
private fun MonthCalendar(
    month: YearMonth,
    selected: LocalDate,
    weekStart: Int,
    tasksByDate: Map<String?, List<TaskEntity>>,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onSelect: (LocalDate) -> Unit,
) {
    var dragTotal by remember { mutableFloatStateOf(0f) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .pointerInput(month) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (dragTotal > 70) onPrev()
                        if (dragTotal < -70) onNext()
                        dragTotal = 0f
                    },
                    onDragCancel = { dragTotal = 0f },
                ) { change, amount ->
                    change.consume()
                    dragTotal += amount
                }
            },
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onPrev) { Icon(Icons.Outlined.ChevronLeft, "上个月", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
            Text(
                text = "${month.year}年${month.monthValue}月",
                modifier = Modifier.weight(1f),
                textAlign = TextAlign.Center,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )
            IconButton(onClick = onNext) { Icon(Icons.Outlined.ChevronRight, "下个月", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        Row(modifier = Modifier.fillMaxWidth()) {
            DateUtils.weekdayHeaders(weekStart).forEach { label ->
                Text(
                    label,
                    modifier = Modifier.weight(1f),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                )
            }
        }
        Spacer(Modifier.height(5.dp))
        val grid = DateUtils.monthGrid(month.year, month.monthValue, weekStart)
        grid.chunked(7).forEach { week ->
            Row(modifier = Modifier.fillMaxWidth().height(46.dp)) {
                week.forEach { day ->
                    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                        if (day != null) {
                            val dayTasks = tasksByDate[day.toString()].orEmpty()
                            DayCell(
                                day = day,
                                selected = day == selected,
                                isToday = day == LocalDate.now(),
                                count = dayTasks.size,
                                doneCount = dayTasks.count { it.completed },
                                onClick = { onSelect(day) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DayCell(
    day: LocalDate,
    selected: Boolean,
    isToday: Boolean,
    count: Int,
    doneCount: Int,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .size(width = 42.dp, height = 44.dp)
            .clip(RoundedCornerShape(12.dp))
            .combinedClickable(onClick = onClick, onLongClick = null),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .then(
                    when {
                        selected -> Modifier.background(MaterialTheme.colorScheme.primary)
                        isToday -> Modifier.border(1.dp, MaterialTheme.colorScheme.primary, CircleShape)
                        else -> Modifier
                    }
                ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = day.dayOfMonth.toString(),
                style = MaterialTheme.typography.labelMedium,
                color = when {
                    selected -> MaterialTheme.colorScheme.onPrimary
                    isToday -> MaterialTheme.colorScheme.primary
                    day.dayOfWeek.value == 6 || day.dayOfWeek.value == 7 -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f)
                    else -> MaterialTheme.colorScheme.onSurface
                },
                fontWeight = if (isToday || selected) FontWeight.SemiBold else FontWeight.Normal,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp), modifier = Modifier.padding(top = 3.dp)) {
            repeat(count.coerceAtMost(3)) { index ->
                val open = index < (count - doneCount)
                val color = when {
                    selected -> MaterialTheme.colorScheme.primary.copy(alpha = if (open) 1f else 0.5f)
                    open -> MaterialTheme.colorScheme.primary
                    else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
                }
                Box(Modifier.size(3.5.dp).clip(CircleShape).background(color))
            }
        }
    }
}
