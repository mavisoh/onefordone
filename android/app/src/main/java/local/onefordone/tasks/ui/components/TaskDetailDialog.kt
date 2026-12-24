package local.onefordone.tasks.ui.components

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import android.view.View
import android.view.WindowManager
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.FormatListBulleted
import androidx.compose.material.icons.outlined.Label
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.SubdirectoryArrowRight
import androidx.compose.material.icons.outlined.Timelapse
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import local.onefordone.tasks.data.AppJson
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.RepeatRule
import local.onefordone.tasks.data.Subtask
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.ui.BackGuard
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.priorityColor
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.ConflictPair
import local.onefordone.tasks.util.DateUtils
import local.onefordone.tasks.util.RepeatFormatter
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskDetailDialog(
    task: TaskEntity,
    project: ProjectEntity?,
    projects: List<ProjectEntity>,
    conflicts: List<ConflictPair>,
    weekStart: Int = 0,
    onDismiss: () -> Unit,
    onSave: (TaskEntity) -> Unit,
    onComplete: (Boolean) -> Unit,
    onDelete: () -> Unit,
) {
    val canEdit = project?.teamId == null || project.teamCanManage
    var title by rememberSaveable(task.id) { mutableStateOf(task.title) }
    var note by rememberSaveable(task.id) { mutableStateOf(task.note) }
    var dueDate by rememberSaveable(task.id) { mutableStateOf(task.dueDate) }
    var dueTime by rememberSaveable(task.id) { mutableStateOf(task.dueTime) }
    var endTime by rememberSaveable(task.id) { mutableStateOf(task.endTime) }
    var priority by rememberSaveable(task.id) { mutableIntStateOf(task.priority) }
    var projectId by rememberSaveable(task.id) { mutableStateOf(task.projectId) }
    var tagsCsv by rememberSaveable(task.id) { mutableStateOf(SyncMapper.tags(task).joinToString(" ")) }
    var subtasks by remember(task.id) { mutableStateOf(SyncMapper.subtasks(task)) }
    var repeat by rememberSaveable(task.id, stateSaver = RepeatRuleSaver) { mutableStateOf(SyncMapper.repeatRule(task)) }
    var remindOffset by rememberSaveable(task.id) { mutableStateOf(task.remindOffset) }
    var completed by rememberSaveable(task.id) { mutableStateOf(task.completed) }
    var showDate by remember { mutableStateOf(false) }
    var showTime by remember { mutableStateOf(false) }
    var showEndTime by remember { mutableStateOf(false) }
    var showPriority by remember { mutableStateOf(false) }
    var showProject by remember { mutableStateOf(false) }
    var showTags by remember { mutableStateOf(false) }
    var showRepeat by remember { mutableStateOf(false) }
    var showReminder by remember { mutableStateOf(false) }
    var showSubtask by remember { mutableStateOf(false) }
    var manageSubtask by remember { mutableStateOf<Int?>(null) }
    var editingSubtask by remember { mutableStateOf<Int?>(null) }
    var deleteSubtask by remember { mutableStateOf<Int?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    val tags = remember(tagsCsv) {
        tagsCsv.split(' ', '，', ',').map { it.trim().removePrefix("#") }.filter { it.isNotBlank() }.distinct()
    }

    fun buildSaved(): TaskEntity {
        val tagsJson = AppJson.encodeToString(ListSerializer(String.serializer()), tags.distinct())
        val subsJson = AppJson.encodeToString(ListSerializer(Subtask.serializer()), subtasks)
        val repeatJson = repeat?.let { AppJson.encodeToString(RepeatRule.serializer(), it) }
        return task.copy(
            title = title.trim().ifBlank { "未命名任务" },
            note = note,
            dueDate = dueDate,
            dueTime = if (dueTime.isNullOrBlank()) null else dueTime,
            endTime = if (dueTime.isNullOrBlank() || endTime.isNullOrBlank() || endTime!! <= dueTime!!) null else endTime,
            isAllDay = dueTime.isNullOrBlank(),
            priority = priority,
            projectId = projectId,
            tagsJson = tagsJson,
            subtasksJson = subsJson,
            repeatJson = repeatJson,
            remindOffset = remindOffset,
            completed = completed,
            completedAt = if (completed) (task.completedAt ?: System.currentTimeMillis()) else null,
        )
    }

    fun hasChanges(): Boolean {
        val savedTags = SyncMapper.tags(task)
        return title.trim() != task.title ||
            note != task.note ||
            dueDate != task.dueDate ||
            dueTime != task.dueTime ||
            endTime != task.endTime ||
            priority != task.priority ||
            projectId != task.projectId ||
            tags != savedTags ||
            subtasks != SyncMapper.subtasks(task) ||
            repeat != SyncMapper.repeatRule(task) ||
            remindOffset != task.remindOffset ||
            completed != task.completed
    }

    fun saveAndClose() {
        if (canEdit && hasChanges()) onSave(buildSaved())
        onDismiss()
    }

    fun handleSystemBack() {
        if (BackGuard.consumeRepeat()) return
        BackGuard.markHandled()
        saveAndClose()
    }

    BackHandler { handleSystemBack() }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .statusBarsPadding()
                .navigationBarsPadding()
                .imePadding(),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { saveAndClose() }) {
                    Icon(Icons.Outlined.ArrowBack, contentDescription = "返回", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text("任务详情", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.weight(1f))
                Text(
                    if (canEdit) "自动保存" else "只读",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                    modifier = Modifier.padding(end = 12.dp),
                )
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp),
            ) {
                if (project?.teamId != null) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(MaterialTheme.colorScheme.primaryContainer, RoundedCornerShape(10.dp))
                            .padding(11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            if (canEdit) "团队任务 · 你可以编辑内容并完成它" else "团队任务 · 普通成员只能查看和完成",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                }
                Row(verticalAlignment = Alignment.Top) {
                    CheckCircle(
                        checked = completed,
                        color = when {
                            completed -> MaterialTheme.colorScheme.primary
                            priority > 0 -> priorityColor(priority)
                            else -> MaterialTheme.colorScheme.outline
                        },
                        size = 25,
                        onClick = {
                            completed = !completed
                            onComplete(completed)
                        },
                    )
                    Spacer(Modifier.width(4.dp))
                    BasicTextField(
                        value = title,
                        onValueChange = { if (canEdit) title = it },
                        readOnly = !canEdit,
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        textStyle = TextStyle(
                            color = if (completed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onBackground,
                            fontSize = 23.sp,
                            lineHeight = 31.sp,
                            fontWeight = FontWeight.SemiBold,
                            textDecoration = if (completed) TextDecoration.LineThrough else null,
                        ),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        modifier = Modifier.weight(1f).padding(top = 9.dp),
                        decorationBox = { inner ->
                            if (title.isBlank()) Text("任务标题", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 23.sp)
                            inner()
                        },
                    )
                }
                Spacer(Modifier.height(10.dp))
                BasicTextField(
                    value = note,
                    onValueChange = { if (canEdit) note = it },
                    readOnly = !canEdit,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 15.sp, lineHeight = 23.sp),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 41.dp)
                        .padding(vertical = 8.dp),
                    decorationBox = { inner ->
                        if (note.isBlank()) Text("添加描述…", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 15.sp)
                        inner()
                    },
                )
                Spacer(Modifier.height(8.dp))
                if (subtasks.isNotEmpty() || canEdit) {
                    Column(modifier = Modifier.padding(start = 41.dp, bottom = 8.dp)) {
                        subtasks.forEachIndexed { index, sub ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .combinedClickable(onClick = {
                                        if (canEdit) {
                                            subtasks = subtasks.toMutableList().also {
                                                it[index] = sub.copy(done = !sub.done)
                                            }
                                        }
                                    }, onLongClick = null)
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                CheckCircle(
                                    checked = sub.done,
                                    color = MaterialTheme.colorScheme.outline,
                                    size = 17,
                                    onClick = {
                                        if (canEdit) {
                                            subtasks = subtasks.toMutableList().also {
                                                it[index] = sub.copy(done = !sub.done)
                                            }
                                        }
                                    },
                                )
                                Text(
                                    sub.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (sub.done) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                                    textDecoration = if (sub.done) TextDecoration.LineThrough else null,
                                    modifier = Modifier.weight(1f),
                                )
                                if (canEdit) {
                                    IconButton(onClick = { manageSubtask = index }, modifier = Modifier.size(30.dp)) {
                                        Icon(
                                            Icons.Outlined.MoreVert,
                                            "子任务操作",
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(16.dp),
                                        )
                                    }
                                }
                            }
                        }
                        if (canEdit) {
                            Row(
                                modifier = Modifier
                                    .combinedClickable(onClick = { showSubtask = true }, onLongClick = null)
                                    .padding(vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.Outlined.SubdirectoryArrowRight, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("添加子任务", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
                if (conflicts.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(OneForDoneColors.Amber.copy(alpha = 0.12f), RoundedCornerShape(10.dp))
                            .padding(11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.WarningAmber, null, tint = OneForDoneColors.Amber, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            "与「${conflicts.first().let { if (it.a.id == task.id) it.b.title else it.a.title }}」时间重叠",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    Spacer(Modifier.height(8.dp))
                }
                Spacer(Modifier.height(6.dp))
                ThinDivider()
                MetaRow(
                    icon = Icons.Outlined.CalendarToday,
                    label = "日期",
                    value = dueDate?.let { DateUtils.relativeOrFull(DateUtils.date(it)) } ?: "无日期",
                    enabled = canEdit,
                    onClick = { showDate = true },
                    onLongClick = { dueDate = null; dueTime = null; endTime = null },
                )
                MetaRow(
                    icon = Icons.Outlined.Schedule,
                    label = "时间",
                    value = dueTime ?: "全天",
                    enabled = canEdit,
                    onClick = {
                        if (dueDate == null) dueDate = DateUtils.todayKey()
                        showTime = true
                    },
                    onLongClick = { dueTime = null; endTime = null },
                )
                if (!dueTime.isNullOrBlank()) {
                    val endInvalid = endTime != null && dueTime != null && endTime!! <= dueTime!!
                    MetaRow(
                        icon = Icons.Outlined.Timelapse,
                        label = "结束",
                        value = when {
                            endTime.isNullOrBlank() -> "未设置"
                            endInvalid -> "$endTime · 需晚于开始"
                            else -> endTime.orEmpty()
                        },
                        valueColor = if (endInvalid) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                        enabled = canEdit,
                        onClick = { showEndTime = true },
                        onLongClick = { endTime = null },
                    )
                }
                MetaRow(
                    icon = Icons.Outlined.Flag,
                    label = "优先级",
                    value = when (priority) { 1 -> "低"; 2 -> "中"; 3 -> "高"; else -> "无" },
                    valueColor = if (priority > 0) priorityColor(priority) else MaterialTheme.colorScheme.onSurface,
                    enabled = canEdit,
                    onClick = { showPriority = true },
                )
                MetaRow(
                    icon = Icons.Outlined.FormatListBulleted,
                    label = "清单",
                    value = projects.firstOrNull { it.id == projectId }?.name ?: project?.name ?: "收集箱",
                    enabled = canEdit && project?.teamId == null,
                    onClick = { showProject = true },
                )
                MetaRow(
                    icon = Icons.Outlined.Label,
                    label = "标签",
                    value = if (tags.isEmpty()) "无" else tags.joinToString(" ") { "#$it" },
                    enabled = canEdit,
                    onClick = { showTags = true },
                )
                MetaRow(
                    icon = Icons.Outlined.NotificationsNone,
                    label = "提醒",
                    value = when (remindOffset) {
                        null -> "无"
                        0 -> "准时"
                        5 -> "提前 5 分钟"
                        30 -> "提前 30 分钟"
                        60 -> "提前 1 小时"
                        1440 -> "提前 1 天"
                        else -> "${remindOffset} 分钟前"
                    },
                    enabled = canEdit,
                    onClick = { showReminder = true },
                )
                MetaRow(
                    icon = Icons.Outlined.Repeat,
                    label = "重复",
                    value = RepeatFormatter.label(repeat),
                    enabled = canEdit,
                    onClick = { showRepeat = true },
                )
                ThinDivider()
                if (canEdit) {
                    Spacer(Modifier.height(18.dp))
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                            .combinedClickable(onClick = { confirmDelete = true }, onLongClick = null)
                            .padding(vertical = 12.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.DeleteOutline, null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(7.dp))
                        Text("删除任务", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelLarge)
                    }
                }
                Spacer(Modifier.height(32.dp))
            }
        }

    if (showDate) DatePickerModal(
        initialDate = dueDate,
        weekStart = weekStart,
        onDismiss = { showDate = false; BackGuard.markHandled() },
        onPick = { value ->
            dueDate = value
            if (value == null) { dueTime = null; endTime = null }
            showDate = false
        },
    )
    if (showTime) TimePickerModal(
        initialTime = dueTime,
        onDismiss = { showTime = false; BackGuard.markHandled() },
        onPick = { value ->
            if (value != null && dueDate == null) dueDate = DateUtils.todayKey()
            dueTime = value
            if (value == null || (endTime != null && endTime!! <= value)) endTime = null
            showTime = false
        },
    )
    if (showEndTime) TimePickerModal(
        initialTime = endTime ?: DateUtils.addMinutes(dueTime, 60),
        allowClear = false,
        onDismiss = { showEndTime = false; BackGuard.markHandled() },
        onPick = { value ->
            endTime = value
            showEndTime = false
        },
    )
    if (showPriority) PickerSheet(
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
    if (showProject) {
        val writable = projects.filter {
            it.teamId == null || it.teamCanManage || it.id == projectId
        }
        PickerSheet(
            title = "选择清单",
            options = writable.map { project ->
                PickerOption(
                    value = project.id,
                    label = project.name,
                    color = projectColor(project.color),
                    detail = if (project.teamId != null) "团队清单" else null,
                    enabled = project.teamId == null || project.teamCanManage || project.id == projectId,
                )
            },
            selected = projectId,
            onDismiss = { showProject = false; BackGuard.markHandled() },
            onSelect = { projectId = it },
        )
    }
    if (showTags) TextInputDialog(
        "标签",
        "用空格分隔多个标签",
        tags.joinToString(" "),
        onDismiss = { showTags = false },
        onConfirm = { raw -> tagsCsv = raw },
    )
    if (showRepeat) RepeatPickerSheet(
        initial = repeat,
        onDismiss = { showRepeat = false; BackGuard.markHandled() },
        onPick = { repeat = it; showRepeat = false },
    )
    if (showReminder) PickerSheet(
        title = "提醒",
        options = listOf(
            PickerOption("null", "不提醒", Icons.Outlined.NotificationsNone),
            PickerOption("0", "准时", Icons.Outlined.NotificationsNone),
            PickerOption("5", "提前 5 分钟", Icons.Outlined.NotificationsNone),
            PickerOption("30", "提前 30 分钟", Icons.Outlined.NotificationsNone),
            PickerOption("60", "提前 1 小时", Icons.Outlined.NotificationsNone),
            PickerOption("1440", "提前 1 天", Icons.Outlined.NotificationsNone),
        ),
        selected = remindOffset?.toString() ?: "null",
        onDismiss = { showReminder = false; BackGuard.markHandled() },
        onSelect = { value -> remindOffset = if (value == "null") null else value.toIntOrNull() },
    )
    if (showSubtask) TextInputDialog(
        "添加子任务",
        "子任务标题",
        onDismiss = { showSubtask = false },
        onConfirm = { value ->
            subtasks = subtasks + Subtask(
                id = "s_${System.currentTimeMillis()}",
                title = value,
            )
        },
    )
    manageSubtask?.let { index ->
        val sub = subtasks.getOrNull(index)
        if (sub != null) {
            ModalBottomSheet(
                onDismissRequest = { manageSubtask = null },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                containerColor = MaterialTheme.colorScheme.surface,
            ) {
                Column(modifier = Modifier.padding(horizontal = 20.dp).navigationBarsPadding()) {
                    Text(sub.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(4.dp))
                    Text("子任务", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(12.dp))
                    SheetAction("编辑子任务", Icons.Outlined.Edit, onClick = {
                        editingSubtask = index
                        manageSubtask = null
                    })
                    SheetAction(
                        "删除子任务",
                        Icons.Outlined.DeleteOutline,
                        onClick = {
                            deleteSubtask = index
                            manageSubtask = null
                        },
                        tint = MaterialTheme.colorScheme.error,
                    )
                    Spacer(Modifier.height(20.dp))
                }
            }
        }
    }
    editingSubtask?.let { index ->
        val sub = subtasks.getOrNull(index)
        if (sub != null) {
            TextInputDialog(
                "编辑子任务",
                "子任务标题",
                initial = sub.title,
                onDismiss = { editingSubtask = null },
                onConfirm = { value ->
                    if (value.isNotBlank()) {
                        subtasks = subtasks.toMutableList().also { it[index] = sub.copy(title = value) }
                    }
                },
            )
        }
    }
    deleteSubtask?.let { index ->
        val sub = subtasks.getOrNull(index)
        if (sub != null) {
            ConfirmDialog(
                title = "删除子任务？",
                text = "「${sub.title}」将从任务中移除。",
                confirmText = "删除",
                destructive = true,
                onDismiss = { deleteSubtask = null },
                onConfirm = {
                    subtasks = subtasks.filterIndexed { i, _ -> i != index }
                    deleteSubtask = null
                },
            )
        }
    }
    if (confirmDelete) ConfirmDialog(
        title = "删除任务？",
        text = "任务会移入回收站，可以稍后恢复。",
        confirmText = "删除",
        destructive = true,
        onDismiss = { confirmDelete = false },
        onConfirm = { onDelete(); onDismiss() },
    )
}

@Composable
private fun MetaRow(
    icon: ImageVector,
    label: String,
    value: String,
    valueColor: Color = MaterialTheme.colorScheme.onSurface,
    enabled: Boolean = true,
    onClick: () -> Unit,
    onLongClick: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(
                onClick = { if (enabled) onClick() },
                onLongClick = if (enabled) onLongClick else null,
            )
            .padding(vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(12.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(64.dp))
        Text(
            value,
            style = MaterialTheme.typography.bodyMedium,
            color = if (enabled) valueColor else valueColor.copy(alpha = 0.65f),
            modifier = Modifier.weight(1f),
            maxLines = 1,
        )
        if (enabled) {
            Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.size(16.dp))
        }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
