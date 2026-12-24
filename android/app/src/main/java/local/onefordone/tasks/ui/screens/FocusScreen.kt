package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.ui.FocusMode
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.OneForDoneHeader
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.TaskRow
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.util.DateUtils
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FocusScreen(vm: MainViewModel, onOpenDrawer: () -> Unit = {}) {
    val focus by vm.focus.collectAsStateWithLifecycle()
    val sessions by vm.focusSessions.collectAsStateWithLifecycle()
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val session by vm.session.collectAsStateWithLifecycle()
    var showTaskPicker by remember { mutableStateOf(false) }
    var showHistory by remember { mutableStateOf(false) }
    val today = DateUtils.todayKey()
    val todaySessions = sessions.filter { it.date == today }
    val todayMinutes = todaySessions.sumOf { it.minutes }
    val todayPomodoros = todaySessions.count { it.mode == "countdown" }
    val selectedTask = tasks.firstOrNull { it.id == focus.taskId }
    val totalSeconds = when (focus.mode) {
        FocusMode.POMODORO -> focus.lengthMinutes * 60
        FocusMode.STOPWATCH -> 3600
    }
    val progress = when (focus.mode) {
        FocusMode.POMODORO -> if (totalSeconds <= 0) 0f else (focus.remainingSeconds.toFloat() / totalSeconds).coerceIn(0f, 1f)
        FocusMode.STOPWATCH -> ((focus.elapsedSeconds % 3600).toFloat() / 3600f).coerceIn(0f, 1f)
    }
    val displaySeconds = when (focus.mode) {
        FocusMode.POMODORO -> focus.remainingSeconds
        FocusMode.STOPWATCH -> focus.elapsedSeconds
    }
    val timeText = formatClock(displaySeconds)
    val todayTasks = tasks.filter {
        !it.completed && (DateUtils.date(it.dueDate) == DateUtils.today() || it.dueDate == null)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 110.dp),
    ) {
        OneForDoneHeader(
            title = "专注",
            subtitle = "今天已专注 $todayMinutes 分钟 · $todayPomodoros 个番茄",
            leading = {
                local.onefordone.tasks.ui.components.Avatar(
                    session?.displayName?.takeIf { it.isNotBlank() } ?: "专",
                    36,
                    onOpenDrawer,
                )
            },
            actions = {
                IconButton(onClick = { showHistory = true }) {
                    Icon(Icons.Outlined.History, "专注记录", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .clip(RoundedCornerShape(13.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .padding(4.dp),
            horizontalArrangement = Arrangement.Center,
        ) {
            ModeSegment(
                text = "番茄钟",
                selected = focus.mode == FocusMode.POMODORO,
                modifier = Modifier.weight(1f),
            ) { if (focus.mode != FocusMode.POMODORO) vm.setFocusMode(FocusMode.POMODORO) }
            ModeSegment(
                text = "正计时",
                selected = focus.mode == FocusMode.STOPWATCH,
                modifier = Modifier.weight(1f),
            ) { if (focus.mode != FocusMode.STOPWATCH) vm.setFocusMode(FocusMode.STOPWATCH) }
        }
        Spacer(Modifier.height(18.dp))
        val trackColor = MaterialTheme.colorScheme.surfaceVariant
        val focusAccent = MaterialTheme.colorScheme.primary
        Box(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 44.dp),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxWidth().height(300.dp)) {
                val stroke = 14.dp.toPx()
                val diameter = size.minDimension - stroke
                val topLeft = Offset((size.width - diameter) / 2, (size.height - diameter) / 2)
                drawArc(
                    color = trackColor,
                    startAngle = -90f,
                    sweepAngle = 360f,
                    useCenter = false,
                    topLeft = topLeft,
                    size = Size(diameter, diameter),
                    style = Stroke(width = stroke, cap = StrokeCap.Round),
                )
                if (focus.mode == FocusMode.POMODORO) {
                    drawArc(
                        color = focusAccent,
                        startAngle = -90f,
                        sweepAngle = 360f * progress,
                        useCenter = false,
                        topLeft = topLeft,
                        size = Size(diameter, diameter),
                        style = Stroke(width = stroke, cap = StrokeCap.Round),
                    )
                } else {
                    drawArc(
                        color = focusAccent,
                        startAngle = -90f,
                        sweepAngle = 360f * progress,
                        useCenter = false,
                        topLeft = topLeft,
                        size = Size(diameter, diameter),
                        style = Stroke(width = stroke, cap = StrokeCap.Round),
                    )
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    timeText,
                    fontSize = 52.sp,
                    fontWeight = FontWeight.Light,
                    color = MaterialTheme.colorScheme.onBackground,
                    letterSpacing = (-1).sp,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    when {
                        focus.running -> "专注中"
                        focus.mode == FocusMode.POMODORO && focus.remainingSeconds == focus.lengthMinutes * 60 -> "准备开始"
                        focus.mode == FocusMode.STOPWATCH && focus.elapsedSeconds == 0 -> "准备开始"
                        else -> "已暂停"
                    },
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (selectedTask != null) {
                    Spacer(Modifier.height(10.dp))
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .padding(horizontal = 9.dp, vertical = 5.dp),
                    ) {
                        Box(Modifier.size(5.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
                        Spacer(Modifier.width(5.dp))
                        Text(
                            selectedTask.title,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.width(150.dp),
                        )
                    }
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = { vm.resetFocus() }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Outlined.RestartAlt, "重置", tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(18.dp))
            Box(
                modifier = Modifier
                    .size(76.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .combinedClickable(onClick = { vm.toggleFocus() }, onLongClick = null),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (focus.running) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                    contentDescription = if (focus.running) "暂停" else "开始",
                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.size(36.dp),
                )
            }
            Spacer(Modifier.width(18.dp))
            IconButton(onClick = { vm.finishFocus() }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Outlined.Stop, "结束并保存", tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (focus.mode == FocusMode.POMODORO) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                horizontalArrangement = Arrangement.Center,
            ) {
                listOf(25, 45, 60).forEach { minutes ->
                    val active = focus.lengthMinutes == minutes
                    Text(
                        text = "$minutes 分钟",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .padding(horizontal = 4.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                            .combinedClickable(onClick = { vm.setPomodoroLength(minutes) }, onLongClick = null)
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    )
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(MaterialTheme.colorScheme.surface)
                .combinedClickable(onClick = { showTaskPicker = true }, onLongClick = null)
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Outlined.Checklist, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(19.dp))
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("关联任务", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(
                    selectedTask?.title ?: "选择今天的一项任务",
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (selectedTask != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text("更换", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
        Spacer(Modifier.height(16.dp))
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard("今日专注", "$todayMinutes", "分钟", Modifier.weight(1f))
            StatCard("完成番茄", "$todayPomodoros", "个", Modifier.weight(1f))
            StatCard("连续专注", streakDays(sessions), "天", Modifier.weight(1f))
        }
        Spacer(Modifier.height(16.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("最近 7 天", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                Text("分钟", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(14.dp))
            val days = (6 downTo 0).map { DateUtils.today().minusDays(it.toLong()) }
            val values = days.map { d -> sessions.filter { it.date == d.toString() }.sumOf { it.minutes } }
            val max = (values.maxOrNull() ?: 0).coerceAtLeast(1)
            Row(
                modifier = Modifier.fillMaxWidth().height(90.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                days.forEachIndexed { index, day ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.weight(1f)) {
                        Box(
                            modifier = Modifier
                                .width(16.dp)
                                .height((8 + 54 * (values[index].toFloat() / max)).dp)
                                .clip(RoundedCornerShape(5.dp))
                                .background(
                                    if (day == DateUtils.today()) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.primary.copy(alpha = 0.32f),
                                ),
                        )
                        Spacer(Modifier.height(5.dp))
                        Text(
                            DateUtils.weekday(day).removePrefix("周"),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 10.sp,
                        )
                    }
                }
            }
        }
    }

    if (showTaskPicker) {
        ModalBottomSheet(
            onDismissRequest = { showTaskPicker = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                Text("关联任务", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = 6.dp))
                Spacer(Modifier.height(10.dp))
                Text(
                    "不关联任务",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier
                        .fillMaxWidth()
                        .combinedClickable(onClick = { vm.selectFocusTask(null); showTaskPicker = false }, onLongClick = null)
                        .padding(horizontal = 6.dp, vertical = 12.dp),
                )
                if (todayTasks.isEmpty()) {
                    EmptyState("今天没有待办任务", "先去任务页添加一件事。", icon = Icons.Outlined.Checklist)
                } else {
                    todayTasks.forEach { task ->
                        TaskRow(
                            task = task,
                            project = projects.firstOrNull { it.id == task.projectId },
                            onClick = { vm.selectFocusTask(task.id); showTaskPicker = false },
                            onToggle = { vm.completeTask(task.id, true) },
                            onLongClick = { vm.selectFocusTask(task.id); showTaskPicker = false },
                            onPostpone = { vm.postponeTask(task.id, 1) },
                            onCompleteSwipe = { vm.completeTask(task.id, true) },
                        )
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }

    if (showHistory) {
        val recent = sessions.sortedWith(compareByDescending<local.onefordone.tasks.data.FocusSessionEntity> { it.date }.thenByDescending { it.start }).take(50)
        ModalBottomSheet(
            onDismissRequest = { showHistory = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            Column(modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                Text("专注记录", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(4.dp))
                Text(
                    if (recent.isEmpty()) "还没有专注记录" else "最近 ${recent.size} 次 · 共 ${recent.sumOf { it.minutes }} 分钟",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                if (recent.isEmpty()) {
                    EmptyState("还没有专注记录", "完成一次专注后，记录会出现在这里。", icon = Icons.Outlined.History)
                } else {
                    recent.forEach { session ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = DateUtils.relativeOrFull(DateUtils.date(session.date)),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = listOf(session.start, session.end).filter { it.isNotBlank() }.joinToString(" – ") +
                                        if (session.mode == "countdown") " · 番茄钟" else " · 正计时",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Text(
                                "${session.minutes} 分钟",
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(28.dp))
            }
        }
    }
}

@Composable
private fun ModeSegment(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            style = MaterialTheme.typography.labelLarge,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
private fun StatCard(label: String, value: String, unit: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(vertical = 12.dp, horizontal = 12.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(5.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            Text(value, style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.width(3.dp))
            Text(unit, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 3.dp))
        }
    }
}

private fun formatClock(seconds: Int): String {
    val s = seconds.coerceAtLeast(0)
    val h = s / 3600
    val m = (s % 3600) / 60
    val sec = s % 60
    return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, m, sec)
    else String.format(Locale.US, "%02d:%02d", m, sec)
}

private fun streakDays(sessions: List<local.onefordone.tasks.data.FocusSessionEntity>): String {
    if (sessions.isEmpty()) return "0"
    val dates = sessions.map { it.date }.toSet()
    var streak = 0
    var day = DateUtils.today()
    if (day.toString() !in dates) day = day.minusDays(1)
    while (day.toString() in dates) {
        streak++
        day = day.minusDays(1)
    }
    return streak.toString()
}
