package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.TrackChanges
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.HabitEntity
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.CheckCircle
import local.onefordone.tasks.ui.components.ConfirmDialog
import local.onefordone.tasks.ui.components.OneForDoneHeader
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.SheetAction
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.DateUtils
import java.time.LocalDate

private val habitIcons = listOf("✅", "💧", "🏃", "📚", "🧘", "🌙", "🥗", "✍️", "💊", "🎯")
private val habitColors = listOf("#4772FA", "#00A987", "#FAA80C", "#8672D3", "#E13E39", "#00B8D9")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HabitsScreen(vm: MainViewModel, onOpenDrawer: () -> Unit) {
    val habits by vm.habits.collectAsStateWithLifecycle()
    val session by vm.session.collectAsStateWithLifecycle()
    var selectedDate by rememberSaveable { mutableStateOf(DateUtils.todayKey()) }
    var showAdd by remember { mutableStateOf(false) }
    var editingHabit by remember { mutableStateOf<HabitEntity?>(null) }
    var manageHabit by remember { mutableStateOf<HabitEntity?>(null) }
    var deleteHabit by remember { mutableStateOf<HabitEntity?>(null) }
    val selected = DateUtils.date(selectedDate) ?: DateUtils.today()
    val weekStart = session?.weekStart ?: 0
    val today = DateUtils.today()
    val days = DateUtils.weekDates(today, weekStart)
    val doneSelected = habits.count { selectedDate in SyncMapper.habitLog(it) }
    val weekDone = habits.sumOf { h -> days.count { it.toString() in SyncMapper.habitLog(h) } }
    val weekTotal = habits.size * 7

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 112.dp),
    ) {
        OneForDoneHeader(
            title = "习惯",
            subtitle = "${DateUtils.longDate(selected)} · ${doneSelected}/${habits.size} 已打卡",
            leading = { Avatar(session?.displayName?.takeIf { it.isNotBlank() } ?: "H", 36, onOpenDrawer) },
            actions = {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(MaterialTheme.colorScheme.primaryContainer)
                        .combinedClickable(onClick = { showAdd = true }, onLongClick = null)
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Add, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("习惯", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    }
                }
            },
        )
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            days.forEach { day ->
                val selectedDay = day == selected
                val complete = habits.count { day.toString() in SyncMapper.habitLog(it) }
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(13.dp))
                        .background(if (selectedDay) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface)
                        .combinedClickable(onClick = { selectedDate = day.toString() }, onLongClick = null)
                        .padding(vertical = 9.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        DateUtils.weekday(day).removePrefix("周"),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (selectedDay) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f) else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.sp,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        day.dayOfMonth.toString(),
                        style = MaterialTheme.typography.titleSmall,
                        color = if (selectedDay) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(5.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        repeat(habits.size.coerceIn(0, 3)) { index ->
                            Box(
                                modifier = Modifier
                                    .size(3.dp)
                                    .clip(CircleShape)
                                    .background(
                                        if (index < complete) {
                                            if (selectedDay) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.tertiary
                                        } else {
                                            if (selectedDay) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.25f) else MaterialTheme.colorScheme.outline
                                        }
                                    ),
                            )
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.tertiaryContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Outlined.TrackChanges,
                    null,
                    tint = MaterialTheme.colorScheme.onTertiaryContainer,
                    modifier = Modifier.size(24.dp),
                )
            }
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("本周完成度", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(5.dp))
                Box(
                    modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
                ) {
                    val ratio = if (weekTotal == 0) 0f else weekDone.toFloat() / weekTotal
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(ratio.coerceIn(0f, 1f))
                            .height(6.dp)
                            .clip(RoundedCornerShape(3.dp))
                            .background(MaterialTheme.colorScheme.tertiary),
                    )
                }
            }
            Spacer(Modifier.width(12.dp))
            Text(
                if (weekTotal == 0) "—" else "${weekDone * 100 / weekTotal}%",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.tertiary,
                fontWeight = FontWeight.Bold,
            )
        }
        Spacer(Modifier.height(12.dp))
        if (habits.isEmpty()) {
            EmptyState(
                title = "从一个小习惯开始",
                subtitle = "每天喝一杯水、读十页书，都会在这里留下记录。",
                icon = Icons.Outlined.TrackChanges,
            )
        } else {
            habits.forEach { habit ->
                val log = SyncMapper.habitLog(habit)
                val done = selectedDate in log
                HabitCard(
                    habit = habit,
                    selectedDate = selectedDate,
                    done = done,
                    log = log,
                    days = days,
                    onToggle = {
                        if (selected.isAfter(LocalDate.now())) vm.showMessage("不能提前打卡未来的日期")
                        else vm.toggleHabit(habit.id, selectedDate)
                    },
                    onLongClick = { manageHabit = habit },
                    onMore = { manageHabit = habit },
                )
                Spacer(Modifier.height(10.dp))
            }
        }
    }

    if (showAdd || editingHabit != null) {
        HabitDialog(
            initial = editingHabit,
            onDismiss = { showAdd = false; editingHabit = null },
            onSave = { name, icon, color ->
                val editing = editingHabit
                if (editing != null) vm.updateHabit(editing.id, name, icon, color)
                else vm.addHabit(name, icon, color)
                showAdd = false
                editingHabit = null
            },
        )
    }
    manageHabit?.let { habit ->
        ModalBottomSheet(
            onDismissRequest = { manageHabit = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            Column(modifier = Modifier.padding(horizontal = 20.dp).navigationBarsPadding()) {
                Text(habit.name, style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(4.dp))
                Text(
                    "连续 ${streakFor(SyncMapper.habitLog(habit), selectedDate)} 天 · 本周 ${days.count { it.toString() in SyncMapper.habitLog(habit) }} 次",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                SheetAction("编辑习惯", Icons.Outlined.Edit, onClick = {
                    editingHabit = habit
                    manageHabit = null
                })
                SheetAction(
                    "删除习惯",
                    Icons.Outlined.DeleteOutline,
                    onClick = {
                        deleteHabit = habit
                        manageHabit = null
                    },
                    tint = MaterialTheme.colorScheme.error,
                )
                Spacer(Modifier.height(20.dp))
            }
        }
    }
    deleteHabit?.let { habit ->
        ConfirmDialog(
            title = "删除习惯？",
            text = "「${habit.name}」的打卡记录会一起删除。",
            confirmText = "删除",
            destructive = true,
            onDismiss = { deleteHabit = null },
            onConfirm = { vm.deleteHabit(habit.id) },
        )
    }
}

@Composable
private fun HabitCard(
    habit: HabitEntity,
    selectedDate: String,
    done: Boolean,
    log: Set<String>,
    days: List<LocalDate>,
    onToggle: () -> Unit,
    onLongClick: () -> Unit,
    onMore: () -> Unit,
) {
    val color = projectColor(habit.color)
    val streak = streakFor(log, selectedDate)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .combinedClickable(onClick = onToggle, onLongClick = onLongClick)
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier.size(42.dp).clip(RoundedCornerShape(12.dp)).background(color.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Text(habit.icon, fontSize = 20.sp)
            }
            Spacer(Modifier.width(11.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(habit.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(3.dp))
                Text(
                    "连续 $streak 天 · 本周 ${days.count { it.toString() in log }} 次",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            CheckCircle(checked = done, color = color, size = 25, onClick = onToggle)
            IconButton(onClick = onMore, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Outlined.MoreVert, "习惯操作", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 2.dp, end = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            days.forEach { day ->
                val got = day.toString() in log
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        modifier = Modifier
                            .size(18.dp)
                            .clip(CircleShape)
                            .background(if (got) color else MaterialTheme.colorScheme.surfaceVariant)
                            .border(1.dp, if (got) color else MaterialTheme.colorScheme.outlineVariant, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (got) Icon(Icons.Outlined.Check, null, tint = Color.White, modifier = Modifier.size(11.dp))
                    }
                    Spacer(Modifier.height(3.dp))
                    Text(
                        DateUtils.weekday(day).removePrefix("周"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 9.sp,
                    )
                }
            }
        }
    }
}

private fun streakFor(log: Set<String>, selectedDate: String): Int {
    var day = DateUtils.date(selectedDate) ?: DateUtils.today()
    if (day.toString() !in log) day = day.minusDays(1)
    var streak = 0
    while (day.toString() in log) {
        streak++
        day = day.minusDays(1)
        if (streak > 3650) break
    }
    return streak
}

@Composable
private fun HabitDialog(
    initial: HabitEntity?,
    onDismiss: () -> Unit,
    onSave: (String, String, String) -> Unit,
) {
    var name by remember(initial?.id) { mutableStateOf(initial?.name.orEmpty()) }
    var icon by remember(initial?.id) { mutableStateOf(initial?.icon ?: habitIcons.first()) }
    var color by remember(initial?.id) { mutableStateOf(initial?.color ?: habitColors.first()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(if (initial == null) "新建习惯" else "编辑习惯") },
        text = {
            Column {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("习惯名称") },
                    placeholder = { Text("例如：每天阅读 10 页") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                )
                Spacer(Modifier.height(14.dp))
                Text("图标", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(6.dp))
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    habitIcons.chunked(5).forEach { row ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            row.forEach {
                                val active = icon == it
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                                        .combinedClickable(onClick = { icon = it }, onLongClick = null),
                                    contentAlignment = Alignment.Center,
                                ) { Text(it, fontSize = 18.sp) }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(12.dp))
                Text("颜色", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    habitColors.forEach {
                        val c = projectColor(it)
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .background(c)
                                .then(if (color == it) Modifier.border(2.dp, MaterialTheme.colorScheme.onBackground, CircleShape) else Modifier)
                                .combinedClickable(onClick = { color = it }, onLongClick = null),
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (name.isNotBlank()) onSave(name.trim(), icon, color) },
                enabled = name.isNotBlank(),
            ) { Text(if (initial == null) "创建" else "保存", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}
