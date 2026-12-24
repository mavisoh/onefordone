package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircleOutline
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.DriveFileRenameOutline
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.TaskFilter
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.ConfirmDialog
import local.onefordone.tasks.ui.components.ConflictDialog
import local.onefordone.tasks.ui.components.OneForDoneHeader
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.SectionTitle
import local.onefordone.tasks.ui.components.TaskContextSheet
import local.onefordone.tasks.ui.components.TaskRow
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.ConflictDetector
import local.onefordone.tasks.util.DateUtils
import java.time.LocalDate

@Composable
fun TasksScreen(
    vm: MainViewModel,
    filter: TaskFilter,
    onOpenDrawer: () -> Unit,
    onSearch: () -> Unit,
    onOpenTask: (String) -> Unit,
    onFilterChange: (TaskFilter) -> Unit,
) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val syncing by vm.syncing.collectAsStateWithLifecycle()
    val session by vm.session.collectAsStateWithLifecycle()
    val focusedProject = (filter as? TaskFilter.Project)?.let { p -> projects.firstOrNull { it.id == p.id } }
    val projectMap = remember(projects) { projects.associateBy { it.id } }
    var contextTask by remember { mutableStateOf<TaskEntity?>(null) }
    var deleteTask by remember { mutableStateOf<TaskEntity?>(null) }
    var showConflicts by remember { mutableStateOf(false) }
    var showProjectMenu by remember { mutableStateOf(false) }
    var showRename by remember { mutableStateOf(false) }
    var confirmProjectDelete by remember { mutableStateOf(false) }
    var completedOpen by rememberSaveable(filter.toString()) { mutableStateOf(false) }

    val visible = remember(tasks, filter) { selectTasks(tasks, filter) }
    val incomplete = visible.filter { !it.completed }.sortedWith(taskComparator)
    val completed = visible.filter { it.completed }.sortedByDescending { it.completedAt ?: 0L }
    val conflictPairs = remember(tasks, visible) {
        val visibleIds = visible.map { it.id }.toSet()
        ConflictDetector.scan(tasks).filter { pair -> pair.a.id in visibleIds && pair.b.id in visibleIds }
    }
    val conflictsByTask = remember(conflictPairs) {
        buildMap<String, Int> {
            conflictPairs.forEach { pair ->
                put(pair.a.id, (get(pair.a.id) ?: 0) + 1)
                put(pair.b.id, (get(pair.b.id) ?: 0) + 1)
            }
        }
    }
    val overdue = if (filter is TaskFilter.Today || filter is TaskFilter.Recent) {
        incomplete.filter { (DateUtils.date(it.dueDate) ?: LocalDate.now()).isBefore(DateUtils.today()) }
    } else emptyList()
    val notOverdue = incomplete.filterNot { task -> overdue.any { it.id == task.id } }

    val title = when (filter) {
        TaskFilter.Today -> "今天"
        TaskFilter.Recent -> "最近 7 天"
        TaskFilter.All -> "所有任务"
        TaskFilter.Completed -> "已完成"
        is TaskFilter.Project -> focusedProject?.name ?: "清单"
        is TaskFilter.Tag -> "#${filter.name}"
    }
    val subtitle = when (filter) {
        TaskFilter.Today -> "${DateUtils.headerDate()} · ${incomplete.size} 项待办"
        TaskFilter.Recent -> "7 天内 · ${incomplete.size} 项待办"
        TaskFilter.All -> "${projects.count { !it.isInbox }} 个清单 · ${incomplete.size} 项待办"
        TaskFilter.Completed -> "${completed.size} 项已完成"
        is TaskFilter.Project -> "${incomplete.size} 项待办" + if (focusedProject?.teamId != null) " · 团队清单" else ""
        is TaskFilter.Tag -> "${incomplete.size} 项待办 · 标签"
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        contentPadding = PaddingValues(bottom = 108.dp),
    ) {
        item {
            OneForDoneHeader(
                title = title,
                subtitle = subtitle,
                leading = { Avatar(session?.displayName?.takeIf { it.isNotBlank() } ?: "D", 36, onOpenDrawer) },
                actions = {
                    IconButton(onClick = onSearch) {
                        Icon(Icons.Outlined.Search, "搜索", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = { vm.syncNow() }) {
                        if (syncing) CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                        else Icon(Icons.Outlined.Sync, "同步", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (focusedProject != null && !focusedProject.isInbox && focusedProject.teamId == null) {
                        Box {
                            IconButton(onClick = { showProjectMenu = true }) {
                                Icon(Icons.Outlined.MoreVert, "更多", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            DropdownMenu(expanded = showProjectMenu, onDismissRequest = { showProjectMenu = false }) {
                                DropdownMenuItem(
                                    text = { Text("重命名清单") },
                                    leadingIcon = { Icon(Icons.Outlined.DriveFileRenameOutline, null) },
                                    onClick = { showProjectMenu = false; showRename = true },
                                )
                                DropdownMenuItem(
                                    text = { Text("删除清单") },
                                    leadingIcon = { Icon(Icons.Outlined.DeleteOutline, null, tint = MaterialTheme.colorScheme.error) },
                                    onClick = { showProjectMenu = false; confirmProjectDelete = true },
                                )
                            }
                        }
                    }
                },
            )
        }
        if (focusedProject?.teamId != null) {
            item {
                val role = when (focusedProject.teamRole) {
                    "owner" -> "创建者"
                    "admin" -> "管理员"
                    else -> "成员"
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.08f))
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Groups, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(19.dp))
                    Spacer(Modifier.width(9.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "团队清单 · 我的身份：$role",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            text = if (focusedProject.teamCanManage) "你可以添加、编辑和删除团队任务。" else "只有创建者和管理员可以添加或编辑团队任务。",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
        if (conflictPairs.isNotEmpty()) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(OneForDoneColors.Amber.copy(alpha = 0.12f))
                        .combinedClickable(onClick = { showConflicts = true }, onLongClick = null)
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.WarningAmber, null, tint = OneForDoneColors.Amber, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(9.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("发现 ${conflictPairs.size} 组时间冲突", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                        Text("点击查看重叠的时间段", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text("查看", style = MaterialTheme.typography.labelMedium, color = OneForDoneColors.Amber)
                }
            }
        }

        if (filter is TaskFilter.Completed) {
            if (completed.isEmpty()) {
                item { EmptyState("还没有完成的任务", "完成一件事后，它会出现在这里。", Icons.Outlined.TaskAlt) }
            } else {
                val groups = completed.groupBy { task ->
                    task.completedAt?.let { java.time.Instant.ofEpochMilli(it).atZone(java.time.ZoneId.systemDefault()).toLocalDate().toString() }
                        ?: task.dueDate
                        ?: "更早"
                }
                groups.entries.sortedByDescending { it.key }.forEach { (date, list) ->
                    item(key = "completed_$date") {
                        SectionTitle(
                            text = if (DateUtils.date(date) != null) DateUtils.relativeOrFull(DateUtils.date(date)) else date,
                            trailing = "${list.size} 项",
                        )
                    }
                    items(list, key = { it.id }) { task ->
                        TaskRow(
                            task = task,
                            project = projectMap[task.projectId],
                            conflict = conflictsByTask[task.id] != null,
                            showDate = true,
                            showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project,
                            onClick = { onOpenTask(task.id) },
                            onToggle = { vm.completeTask(task.id, false) },
                            onLongClick = { contextTask = task },
                            onPostpone = { vm.postponeTask(task.id, 1) },
                            onCompleteSwipe = { vm.completeTask(task.id, true) },
                        )
                    }
                }
            }
        } else {
            if (overdue.isNotEmpty()) {
                item { SectionTitle("已过期 ${overdue.size}", OneForDoneColors.Red) }
                items(overdue, key = { "overdue_${it.id}" }) { task ->
                    TaskItem(vm, task, projectMap, conflictsByTask, showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project, onOpenTask = onOpenTask) { contextTask = it }
                }
            }
            when (filter) {
                TaskFilter.Recent -> {
                    val groups = notOverdue.groupBy { it.dueDate ?: "" }.toSortedMap()
                    groups.forEach { (date, list) ->
                        item(key = "recent_$date") {
                            SectionTitle(
                                text = if (date.isBlank()) "无日期" else DateUtils.relativeOrFull(DateUtils.date(date)),
                                trailing = "${list.size} 项",
                            )
                        }
                        items(list, key = { it.id }) { task ->
                            TaskItem(vm, task, projectMap, conflictsByTask, showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project, onOpenTask = onOpenTask) { contextTask = it }
                        }
                    }
                }
                TaskFilter.All -> {
                    val groups = notOverdue.groupBy { it.projectId }
                    groups.entries.sortedBy { projectMap[it.key]?.sortOrder ?: 0L }.forEach { (projectId, list) ->
                        val project = projectMap[projectId]
                        item(key = "all_$projectId") {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(Modifier.size(8.dp).clip(CircleShape).background(projectColor(project?.color ?: "#4772FA")))
                                Spacer(Modifier.width(8.dp))
                                Text(project?.name ?: "收集箱", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Spacer(Modifier.weight(1f))
                                Text("${list.size} 项", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        items(list.sortedWith(taskComparator), key = { it.id }) { task ->
                            TaskItem(vm, task, projectMap, conflictsByTask, showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project, onOpenTask = onOpenTask) { contextTask = it }
                        }
                    }
                }
                else -> {
                    if (notOverdue.isEmpty() && overdue.isEmpty()) {
                        item {
                            EmptyState(
                                title = when (filter) {
                                    TaskFilter.Today -> "今天没有待办"
                                    is TaskFilter.Project -> "这个清单还是空的"
                                    is TaskFilter.Tag -> "这个标签下还没有任务"
                                    else -> "没有待办任务"
                                },
                                subtitle = if (focusedProject?.teamId != null && !focusedProject.teamCanManage) {
                                    "只有团队创建者和管理员可以添加任务。"
                                } else {
                                    "点击右下角的 + 添加第一件事。"
                                },
                                icon = Icons.Outlined.CheckCircleOutline,
                            )
                        }
                    } else {
                        if (filter is TaskFilter.Today) item { SectionTitle("今天", trailing = "${notOverdue.size} 项") }
                        if (filter is TaskFilter.Project || filter is TaskFilter.Tag) {
                            item { SectionTitle("待办", trailing = "${notOverdue.size} 项") }
                        }
                        items(notOverdue.sortedWith(taskComparator), key = { it.id }) { task ->
                            TaskItem(vm, task, projectMap, conflictsByTask, showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project, onOpenTask = onOpenTask) { contextTask = it }
                        }
                    }
                }
            }
            if (completed.isNotEmpty()) {
                item(key = "completed_toggle") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .combinedClickable(onClick = { completedOpen = !completedOpen }, onLongClick = null)
                            .padding(horizontal = 20.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Outlined.CheckCircleOutline, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(7.dp))
                        Text("已完成 ${completed.size}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.weight(1f))
                        Text(if (completedOpen) "收起" else "展开", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                if (completedOpen) {
                    items(completed, key = { "done_${it.id}" }) { task ->
                        TaskItem(vm, task, projectMap, conflictsByTask, showProject = filter !is TaskFilter.All && filter !is TaskFilter.Project, onOpenTask = onOpenTask) { contextTask = it }
                    }
                }
            }
        }
    }

    contextTask?.let { task ->
        val project = projectMap[task.projectId]
        val canManage = project?.teamId == null || project.teamCanManage
        TaskContextSheet(
            task = task,
            project = project,
            onDismiss = { contextTask = null },
            onToggle = {
                vm.completeTask(task.id, !task.completed)
                contextTask = null
            },
            onPostpone = {
                if (canManage) vm.postponeTask(task.id, 1)
                else vm.showMessage("普通成员不能修改团队任务的时间")
                contextTask = null
            },
            onPriority = {
                if (canManage) vm.updateTask(task.copy(priority = if (task.priority >= 3) 0 else task.priority + 1))
                else vm.showMessage("普通成员不能修改团队任务")
                contextTask = null
            },
            onEdit = {
                contextTask = null
                onOpenTask(task.id)
            },
            onDelete = {
                if (canManage) {
                    contextTask = null
                    deleteTask = task
                } else {
                    vm.showMessage("普通成员不能删除团队任务")
                    contextTask = null
                }
            },
        )
    }
    deleteTask?.let { task ->
        ConfirmDialog(
            title = "删除任务？",
            text = "「${task.title}」会移入回收站。",
            confirmText = "删除",
            destructive = true,
            onDismiss = { deleteTask = null },
            onConfirm = { vm.deleteTask(task.id) },
        )
    }
    if (showConflicts) {
        ConflictDialog(
            pairs = conflictPairs,
            onDismiss = { showConflicts = false },
            onOpenTask = { id -> showConflicts = false; onOpenTask(id) },
        )
    }
    if (showRename && focusedProject != null) {
        var name by remember(focusedProject.id) { mutableStateOf(focusedProject.name) }
        AlertDialog(
            onDismissRequest = { showRename = false },
            title = { Text("重命名清单") },
            text = {
                androidx.compose.material3.OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    vm.renameProject(focusedProject, name)
                    showRename = false
                }) { Text("保存") }
            },
            dismissButton = { TextButton(onClick = { showRename = false }) { Text("取消") } },
        )
    }
    if (confirmProjectDelete && focusedProject != null) {
        ConfirmDialog(
            title = "删除清单？",
            text = "「${focusedProject.name}」中的任务会移动到收集箱，清单本身会被删除。",
            confirmText = "删除清单",
            destructive = true,
            onDismiss = { confirmProjectDelete = false },
            onConfirm = {
                vm.deleteProject(focusedProject)
                onFilterChange(TaskFilter.Today)
            },
        )
    }
}

@Composable
private fun TaskItem(
    vm: MainViewModel,
    task: TaskEntity,
    projectMap: Map<String, ProjectEntity>,
    conflicts: Map<String, Int>,
    showProject: Boolean,
    onOpenTask: (String) -> Unit,
    onLongClick: (TaskEntity) -> Unit,
) {
    val project = projectMap[task.projectId]
    val canManage = project?.teamId == null || project.teamCanManage
    TaskRow(
        task = task,
        project = project,
        conflict = conflicts[task.id] != null,
        showDate = task.dueDate != null,
        showProject = showProject,
        onClick = { onOpenTask(task.id) },
        onToggle = { vm.completeTask(task.id, !task.completed) },
        onLongClick = { onLongClick(task) },
        onPostpone = {
            if (canManage) vm.postponeTask(task.id, 1)
            else vm.showMessage("普通成员不能修改团队任务的时间")
        },
        onCompleteSwipe = { vm.completeTask(task.id, true) },
    )
}

private val taskComparator = compareBy<TaskEntity>(
    { if (it.isAllDay || it.dueTime == null) 1 else 0 },
    { it.dueTime ?: "99:99" },
    { -it.priority },
    { it.sortOrder },
)

private fun selectTasks(tasks: List<TaskEntity>, filter: TaskFilter): List<TaskEntity> {
    val today = DateUtils.today()
    return when (filter) {
        TaskFilter.Today -> tasks.filter {
            it.dueDate != null &&
                DateUtils.date(it.dueDate)?.let { d -> !d.isAfter(today) } == true &&
                (!it.completed || (it.completedAt?.let { at -> java.time.Instant.ofEpochMilli(at).atZone(java.time.ZoneId.systemDefault()).toLocalDate() == today } == true))
        }
        TaskFilter.Recent -> tasks.filter {
            it.dueDate != null &&
                DateUtils.date(it.dueDate)?.let { d -> !d.isAfter(today.plusDays(7)) } == true &&
                (!it.completed || (it.completedAt?.let { at -> java.time.Instant.ofEpochMilli(at).atZone(java.time.ZoneId.systemDefault()).toLocalDate() == today } == true))
        }
        TaskFilter.All -> tasks
        TaskFilter.Completed -> tasks.filter { it.completed }
        is TaskFilter.Project -> tasks.filter { it.projectId == filter.id }
        is TaskFilter.Tag -> tasks.filter { task -> SyncMapper.tags(task).any { it.equals(filter.name, ignoreCase = true) } }
    }
}
