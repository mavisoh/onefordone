package local.onefordone.tasks.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.FormatListBulleted
import androidx.compose.material.icons.outlined.Label
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.RepeatRule
import local.onefordone.tasks.data.TaskDraft
import local.onefordone.tasks.ui.BackGuard
import local.onefordone.tasks.ui.theme.priorityColor
import local.onefordone.tasks.util.DateUtils
import local.onefordone.tasks.util.RepeatFormatter
import local.onefordone.tasks.util.SmartParser
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
fun QuickAddSheet(
    projects: List<ProjectEntity>,
    defaultProjectId: String,
    initialProjectId: String? = null,
    initialDate: String? = null,
    initialTags: String = "",
    weekStart: Int = 0,
    onDismiss: () -> Unit,
    onAdd: (TaskDraft) -> Unit,
) {
    var text by rememberSaveable { mutableStateOf("") }
    var dueDate by rememberSaveable { mutableStateOf(initialDate) }
    var dueTime by rememberSaveable { mutableStateOf<String?>(null) }
    var priority by rememberSaveable { mutableIntStateOf(0) }
    val writableProjects = remember(projects) {
        projects.filter { it.teamId == null || it.teamCanManage }
    }
    var projectId by rememberSaveable {
        mutableStateOf(
            writableProjects.firstOrNull { it.id == initialProjectId }?.id
                ?: writableProjects.firstOrNull { it.isInbox }?.id
                ?: writableProjects.firstOrNull { it.id == defaultProjectId }?.id
                ?: writableProjects.firstOrNull()?.id
                ?: defaultProjectId,
        )
    }
    var tags by rememberSaveable { mutableStateOf(initialTags) }
    val tagList = remember(tags) {
        tags.split(' ', '，', ',').map { it.trim().removePrefix("#") }.filter { it.isNotBlank() }.distinct()
    }
    var repeatRule by rememberSaveable(stateSaver = RepeatRuleSaver) { mutableStateOf<RepeatRule?>(null) }
    var remindOffset by rememberSaveable { mutableIntStateOf(-1) }
    var showDatePicker by remember { mutableStateOf(false) }
    var showTimePicker by remember { mutableStateOf(false) }
    var showPriority by remember { mutableStateOf(false) }
    var showProject by remember { mutableStateOf(false) }
    var showTags by remember { mutableStateOf(false) }
    var showRepeat by remember { mutableStateOf(false) }
    var showReminder by remember { mutableStateOf(false) }

    val parsed = remember(text) { SmartParser.parse(text) }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val selectedProject = writableProjects.firstOrNull { it.id == projectId }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    LaunchedEffect(Unit) {
        delay(360)
        focus.requestFocus()
        keyboard?.show()
    }

    fun close() {
        if (BackGuard.consumeRepeat()) return
        keyboard?.hide()
        onDismiss()
    }

    fun submit() {
        if (text.isBlank()) return
        val finalDate = dueDate ?: parsed.dueDate
        val finalTime = (if (dueTime != null) dueTime else parsed.dueTime)?.takeIf { finalDate != null }
        val parsedProject = parsed.projectName?.let { name -> writableProjects.firstOrNull { it.name == name } }
        val finalProject = parsedProject?.id ?: projectId
        val finalTags = (tagList + parsed.tags).distinct()
        val finalPriority = if (priority > 0) priority else parsed.priority
        val repeat = repeatRule ?: parsed.repeat?.let { RepeatRule(freq = it) }
        onAdd(
            TaskDraft(
                title = parsed.title.ifBlank { text.trim() },
                projectId = finalProject,
                dueDate = finalDate,
                dueTime = finalTime,
                allDay = finalTime == null,
                priority = finalPriority,
                tags = finalTags,
                repeat = repeat,
                remindOffset = remindOffset.takeIf { it >= 0 },
            ),
        )
        close()
    }

    ModalBottomSheet(
        onDismissRequest = { close() },
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
        dragHandle = {
            Box(
                Modifier
                    .padding(top = 10.dp, bottom = 6.dp)
                    .size(width = 38.dp, height = 4.dp)
                    .background(MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(2.dp)),
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .imePadding()
                .navigationBarsPadding()
                .padding(horizontal = 20.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .background(MaterialTheme.colorScheme.primary, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.Add, null, tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.width(10.dp))
                Text("添加任务", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { close() }) { Icon(Icons.Outlined.Close, "关闭", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            BasicTextField(
                value = text,
                onValueChange = { text = it },
                textStyle = TextStyle(
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 20.sp,
                    lineHeight = 28.sp,
                ),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 12.dp)
                    .focusRequester(focus),
                decorationBox = { inner ->
                    if (text.isBlank()) {
                        Text(
                            "添加任务，试试“明天 9点 交周报 #工作”",
                            style = TextStyle(color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 19.sp),
                        )
                    }
                    inner()
                },
            )
            if (parsed.matched && text.isNotBlank()) {
                val hint = SmartParser.describe(parsed)
                if (hint.isNotBlank()) {
                    Row(
                        modifier = Modifier
                            .background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(8.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("智能识别", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.width(6.dp))
                        Text(hint, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
            FlowRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ToolChip(
                    icon = Icons.Outlined.CalendarToday,
                    label = dueDate?.let { DateUtils.relativeOrFull(DateUtils.date(it)) } ?: "日期",
                    active = dueDate != null,
                    onClick = { showDatePicker = true },
                    onLongClick = { dueDate = null; dueTime = null },
                )
                ToolChip(
                    icon = Icons.Outlined.Schedule,
                    label = dueTime ?: "时间",
                    active = dueTime != null,
                    onClick = {
                        if (dueDate == null) dueDate = DateUtils.todayKey()
                        showTimePicker = true
                    },
                    onLongClick = { dueTime = null },
                )
                ToolChip(
                    icon = Icons.Outlined.Flag,
                    label = when (priority) {
                        1 -> "低优先级"
                        2 -> "中优先级"
                        3 -> "高优先级"
                        else -> "优先级"
                    },
                    active = priority > 0,
                    tint = if (priority > 0) priorityColor(priority) else MaterialTheme.colorScheme.onSurfaceVariant,
                    onClick = { showPriority = true },
                )
                ToolChip(
                    icon = Icons.Outlined.FormatListBulleted,
                    label = selectedProject?.name ?: "清单",
                    active = selectedProject != null && !selectedProject.isInbox,
                    onClick = { showProject = true },
                )
                ToolChip(
                    icon = Icons.Outlined.Label,
                    label = if (tagList.isEmpty()) "标签" else tagList.joinToString(" ") { "#$it" },
                    active = tagList.isNotEmpty(),
                    onClick = { showTags = true },
                )
                ToolChip(
                    icon = Icons.Outlined.NotificationsNone,
                    label = when (remindOffset) {
                        -1 -> "提醒"
                        0 -> "准时"
                        5 -> "提前5分钟"
                        30 -> "提前30分钟"
                        60 -> "提前1小时"
                        1440 -> "提前1天"
                        else -> "提醒"
                    },
                    active = remindOffset >= 0,
                    onClick = { showReminder = true },
                )
                ToolChip(
                    icon = Icons.Outlined.Repeat,
                    label = if (repeatRule == null) "重复" else RepeatFormatter.label(repeatRule),
                    active = repeatRule != null,
                    onClick = { showRepeat = true },
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (parsed.dueDate != null && dueDate == null) "回车即可按识别结果创建" else "轻点标签可修改，日期与时间可清除",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.weight(1f))
                Box(
                    modifier = Modifier
                        .background(
                            if (text.isBlank()) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.primary,
                            RoundedCornerShape(12.dp),
                        )
                        .combinedClickable(onClick = { submit() }, onLongClick = null)
                        .padding(horizontal = 22.dp, vertical = 11.dp),
                ) {
                    Text(
                        "添加",
                        style = MaterialTheme.typography.labelLarge,
                        color = if (text.isBlank()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onPrimary,
                    )
                }
            }
        }
    }

    if (showDatePicker) {
        DatePickerModal(
            initialDate = dueDate,
            weekStart = weekStart,
            onDismiss = { showDatePicker = false; BackGuard.markHandled() },
            onPick = { value ->
                dueDate = value
                if (value == null) dueTime = null
                showDatePicker = false
            },
        )
    }
    if (showTimePicker) {
        TimePickerModal(
            initialTime = dueTime,
            onDismiss = { showTimePicker = false; BackGuard.markHandled() },
            onPick = { value -> dueTime = value; showTimePicker = false },
        )
    }
    if (showPriority) {
        PickerSheet(
            title = "优先级",
            options = listOf(
                PickerOption("0", "无优先级", Icons.Outlined.Flag, MaterialTheme.colorScheme.onSurfaceVariant),
                PickerOption("1", "低优先级", Icons.Outlined.Flag, priorityColor(1)),
                PickerOption("2", "中优先级", Icons.Outlined.Flag, priorityColor(2)),
                PickerOption("3", "高优先级", Icons.Outlined.Flag, priorityColor(3)),
            ),
            selected = priority.toString(),
            onDismiss = { showPriority = false; BackGuard.markHandled() },
            onSelect = { priority = it.toIntOrNull() ?: 0 },
        )
    }
    if (showProject) {
        PickerSheet(
            title = "选择清单",
            options = writableProjects.map { project ->
                PickerOption(
                    value = project.id,
                    label = project.name,
                    color = local.onefordone.tasks.ui.theme.projectColor(project.color),
                    detail = if (project.teamId != null) "团队清单" else null,
                )
            },
            selected = projectId,
            onDismiss = { showProject = false; BackGuard.markHandled() },
            onSelect = { projectId = it },
        )
    }
    if (showTags) {
        TextInputDialog(
            title = "标签",
            hint = "用空格分隔多个标签，例如 工作 会议",
            initial = tags,
            onDismiss = { showTags = false },
            onConfirm = { raw -> tags = raw },
        )
    }
    if (showRepeat) {
        RepeatPickerSheet(
            initial = repeatRule,
            onDismiss = { showRepeat = false; BackGuard.markHandled() },
            onPick = { repeatRule = it; showRepeat = false },
        )
    }
    if (showReminder) {
        PickerSheet(
            title = "提醒",
            options = listOf(
                PickerOption("-1", "不提醒", Icons.Outlined.NotificationsNone),
                PickerOption("0", "准时", Icons.Outlined.NotificationsNone),
                PickerOption("5", "提前 5 分钟", Icons.Outlined.NotificationsNone),
                PickerOption("30", "提前 30 分钟", Icons.Outlined.NotificationsNone),
                PickerOption("60", "提前 1 小时", Icons.Outlined.NotificationsNone),
                PickerOption("1440", "提前 1 天", Icons.Outlined.NotificationsNone),
            ),
            selected = remindOffset.toString(),
            onDismiss = { showReminder = false; BackGuard.markHandled() },
            onSelect = { remindOffset = it.toIntOrNull() ?: -1 },
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ToolChip(
    icon: ImageVector,
    label: String,
    active: Boolean,
    tint: androidx.compose.ui.graphics.Color = MaterialTheme.colorScheme.onSurfaceVariant,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier
            .background(
                if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                RoundedCornerShape(10.dp),
            )
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = if (active) MaterialTheme.colorScheme.primary else tint, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(5.dp))
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
        )
    }
}
