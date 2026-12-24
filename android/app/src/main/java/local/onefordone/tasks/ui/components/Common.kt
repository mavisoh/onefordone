package local.onefordone.tasks.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Repeat
import androidx.compose.material.icons.outlined.SubdirectoryArrowRight
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.priorityColor
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.ConflictPair
import local.onefordone.tasks.util.DateUtils
import kotlin.math.abs
import kotlin.math.roundToInt

@Composable
fun OneForDoneHeader(
    title: String,
    subtitle: String? = null,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
    actions: @Composable () -> Unit = {},
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 12.dp, top = 10.dp, bottom = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (leading != null) {
                leading()
                Spacer(Modifier.width(12.dp))
            }
            Spacer(Modifier.weight(1f))
            actions()
        }
        Spacer(Modifier.height(8.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.headlineLarge,
            color = MaterialTheme.colorScheme.onBackground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (!subtitle.isNullOrBlank()) {
            Spacer(Modifier.height(3.dp))
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
fun Avatar(name: String, size: Int = 36, onClick: (() -> Unit)? = null) {
    val initial = name.trim().take(1).ifBlank { "D" }
    Box(
        modifier = Modifier
            .size(size.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.primaryContainer)
            .then(if (onClick != null) Modifier.clip(CircleShape).combinedClickable(onClick = onClick, onLongClick = null) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initial.uppercase(),
            color = MaterialTheme.colorScheme.onPrimaryContainer,
            fontWeight = FontWeight.SemiBold,
            fontSize = (size * 0.42f).sp,
        )
    }
}

@Composable
fun SectionTitle(
    text: String,
    color: Color = MaterialTheme.colorScheme.onSurfaceVariant,
    trailing: String? = null,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = color,
            fontWeight = FontWeight.SemiBold,
        )
        if (trailing != null) {
            Spacer(Modifier.weight(1f))
            Text(text = trailing, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun EmptyState(
    title: String,
    subtitle: String = "",
    icon: ImageVector? = null,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 54.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (icon != null) {
            Box(
                modifier = Modifier
                    .size(64.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(30.dp))
            }
            Spacer(Modifier.height(16.dp))
        }
        Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
        if (subtitle.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(
                subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
        }
    }
}

@Composable
fun CheckCircle(
    checked: Boolean,
    color: Color = MaterialTheme.colorScheme.primary,
    size: Int = 22,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size((size + 12).dp)
            .clip(CircleShape)
            .combinedClickable(onClick = onClick, onLongClick = null),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(size.dp)
                .clip(CircleShape)
                .then(
                    if (checked) Modifier.background(color)
                    else Modifier.border(1.6.dp, color, CircleShape)
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (checked) {
                Icon(Icons.Outlined.Check, contentDescription = "完成", tint = Color.White, modifier = Modifier.size((size * 0.65f).dp))
            }
        }
    }
}

@Composable
fun TagPill(text: String, color: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    Text(
        text = if (text.startsWith("#")) text else "#$text",
        style = MaterialTheme.typography.labelSmall,
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(color.copy(alpha = 0.09f))
            .padding(horizontal = 5.dp, vertical = 2.dp),
    )
}

@Composable
fun TeamBadge() {
    Text(
        text = "团队",
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier
            .clip(RoundedCornerShape(5.dp))
            .background(MaterialTheme.colorScheme.primaryContainer)
            .padding(horizontal = 5.dp, vertical = 2.dp),
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TaskRow(
    task: TaskEntity,
    project: ProjectEntity?,
    conflict: Boolean = false,
    showDate: Boolean = false,
    showProject: Boolean = true,
    compact: Boolean = false,
    onClick: () -> Unit,
    onToggle: () -> Unit,
    onLongClick: () -> Unit,
    onPostpone: () -> Unit,
    onCompleteSwipe: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val offset = remember(task.id) { Animatable(0f) }
    val threshold = with(LocalDensity.current) { 86.dp.toPx() }
    val tags = remember(task.tagsJson) { SyncMapper.tags(task) }
    val subtasks = remember(task.subtasksJson) { SyncMapper.subtasks(task) }
    val doneSubtasks = subtasks.count { it.done }
    val repeat = SyncMapper.isRepeating(task)
    val metaColor = MaterialTheme.colorScheme.onSurfaceVariant
    val overdue = DateUtils.isOverdue(task.dueDate, task.dueTime, task.isAllDay) && !task.completed
    val accent = if (task.priority > 0) priorityColor(task.priority) else MaterialTheme.colorScheme.outline

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 1.dp)
            .clip(RoundedCornerShape(14.dp)),
    ) {
        Row(
            modifier = Modifier
                .matchParentSize()
                .background(
                    when {
                        offset.value > 0 -> OneForDoneColors.Green.copy(alpha = 0.16f)
                        offset.value < 0 -> MaterialTheme.colorScheme.primary.copy(alpha = 0.13f)
                        else -> Color.Transparent
                    }
                )
                .padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (offset.value > 0) {
                Icon(Icons.Outlined.Check, contentDescription = null, tint = OneForDoneColors.Green)
                Spacer(Modifier.width(6.dp))
                Text("完成", color = OneForDoneColors.Green, style = MaterialTheme.typography.labelMedium)
            }
            Spacer(Modifier.weight(1f))
            if (offset.value < 0) {
                Text("推迟", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelMedium)
                Spacer(Modifier.width(6.dp))
                Icon(Icons.Outlined.Timer, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(offset.value.roundToInt(), 0) }
                .background(MaterialTheme.colorScheme.background)
                .combinedClickable(onClick = onClick, onLongClick = onLongClick)
                .pointerInput(task.id) {
                    detectHorizontalDragGestures(
                        onDragEnd = {
                            val value = offset.value
                            scope.launch { offset.animateTo(0f) }
                            when {
                                value > threshold -> onCompleteSwipe()
                                value < -threshold -> onPostpone()
                            }
                        },
                        onDragCancel = { scope.launch { offset.animateTo(0f) } },
                    ) { change, dragAmount ->
                        change.consume()
                        val next = (offset.value + dragAmount).coerceIn(-threshold * 1.6f, threshold * 1.6f)
                        scope.launch { offset.snapTo(next) }
                    }
                }
                .padding(horizontal = 6.dp, vertical = if (compact) 8.dp else 10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            CheckCircle(
                checked = task.completed,
                color = when {
                    task.completed -> MaterialTheme.colorScheme.primary
                    task.priority > 0 -> accent
                    else -> MaterialTheme.colorScheme.outline
                },
                size = 21,
                onClick = onToggle,
            )
            Spacer(Modifier.width(2.dp))
            Column(modifier = Modifier.weight(1f).padding(start = 3.dp, top = 2.dp)) {
                Text(
                    text = task.title.ifBlank { "未命名任务" },
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (task.completed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onBackground,
                    textDecoration = if (task.completed) TextDecoration.LineThrough else null,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!task.note.isBlank() && !compact) {
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = task.note.replace('\n', ' '),
                        style = MaterialTheme.typography.bodySmall,
                        color = metaColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                val hasMeta = task.dueTime != null || (project != null && showProject) || tags.isNotEmpty() || conflict || repeat ||
                    task.remindOffset != null || doneSubtasks > 0 || project?.teamId != null
                if (hasMeta) {
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (task.dueTime != null) {
                            Icon(Icons.Outlined.Timer, null, tint = if (overdue) OneForDoneColors.Red else metaColor, modifier = Modifier.size(12.dp))
                            Text(
                                text = if (task.endTime != null) "${task.dueTime}-${task.endTime}" else task.dueTime,
                                style = MaterialTheme.typography.labelSmall,
                                color = if (overdue) OneForDoneColors.Red else metaColor,
                            )
                        }
                        if (project != null && !compact && showProject) {
                            Box(Modifier.size(5.dp).clip(CircleShape).background(projectColor(project.color)))
                            Text(project.name, style = MaterialTheme.typography.labelSmall, color = metaColor, maxLines = 1)
                        }
                        if (project?.teamId != null) TeamBadge()
                        tags.take(2).forEach { TagPill(it) }
                        if (subtasks.isNotEmpty()) {
                            Icon(Icons.Outlined.SubdirectoryArrowRight, null, tint = metaColor, modifier = Modifier.size(12.dp))
                            Text("$doneSubtasks/${subtasks.size}", style = MaterialTheme.typography.labelSmall, color = metaColor)
                        }
                        if (repeat) Icon(Icons.Outlined.Repeat, null, tint = metaColor, modifier = Modifier.size(12.dp))
                        if (task.remindOffset != null) {
                            Icon(Icons.Outlined.NotificationsNone, null, tint = metaColor, modifier = Modifier.size(12.dp))
                        }
                        if (conflict) {
                            Icon(Icons.Outlined.WarningAmber, null, tint = OneForDoneColors.Amber, modifier = Modifier.size(13.dp))
                            Text("冲突", style = MaterialTheme.typography.labelSmall, color = OneForDoneColors.Amber)
                        }
                    }
                }
            }
            Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(top = 2.dp, start = 6.dp)) {
                if (task.priority > 0) {
                    Icon(Icons.Outlined.Flag, contentDescription = "优先级", tint = priorityColor(task.priority), modifier = Modifier.size(15.dp))
                }
                if (showDate && task.dueDate != null) {
                    Spacer(Modifier.height(5.dp))
                    Text(
                        text = DateUtils.relativeOrFull(DateUtils.date(task.dueDate)),
                        style = MaterialTheme.typography.labelSmall,
                        color = if (overdue) OneForDoneColors.Red else metaColor,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TaskContextSheet(
    task: TaskEntity,
    project: ProjectEntity?,
    onDismiss: () -> Unit,
    onToggle: () -> Unit,
    onPostpone: () -> Unit,
    onPriority: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) {
            Text(task.title, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (project != null) {
                Spacer(Modifier.height(4.dp))
                Text("${project.name} · ${DateUtils.relativeOrFull(DateUtils.date(task.dueDate))}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(12.dp))
            SheetAction(if (task.completed) "重新打开" else "完成任务", Icons.Outlined.Check, onToggle)
            SheetAction("推迟到明天", Icons.Outlined.Timer, onPostpone)
            SheetAction(if (task.priority >= 3) "取消优先级" else "提高优先级", Icons.Outlined.Flag, onPriority)
            SheetAction("编辑任务", Icons.Outlined.Edit, onEdit)
            SheetAction("删除任务", Icons.Outlined.DeleteOutline, onDelete, tint = OneForDoneColors.Red)
            Spacer(Modifier.height(20.dp))
        }
    }
}

@Composable
fun SheetAction(
    text: String,
    icon: ImageVector,
    onClick: () -> Unit,
    tint: Color = MaterialTheme.colorScheme.onBackground,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(vertical = 14.dp, horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(14.dp))
        Text(text, style = MaterialTheme.typography.bodyLarge, color = tint)
    }
}

@Composable
fun ConflictDialog(pairs: List<ConflictPair>, onDismiss: () -> Unit, onOpenTask: (String) -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("时间冲突") },
        text = {
            Column {
                Text("有 ${pairs.size} 组任务的时间重叠，建议调整其中一个。", style = MaterialTheme.typography.bodyMedium)
                Spacer(Modifier.height(12.dp))
                pairs.take(6).forEach { pair ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .combinedClickable(onClick = { onOpenTask(pair.a.id) }, onLongClick = null)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .padding(10.dp),
                    ) {
                        Icon(Icons.Outlined.WarningAmber, null, tint = OneForDoneColors.Amber, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Column {
                            Text(
                                "${DateUtils.minutesToTime(pair.startMinute)} - ${DateUtils.minutesToTime(pair.endMinute)}",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(pair.label, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("知道了") } },
    )
}

@Composable
fun LoadingRow(text: String = "正在载入…") {
    Row(
        modifier = Modifier.fillMaxWidth().padding(24.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
        Spacer(Modifier.width(10.dp))
        Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun ThinDivider() {
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, thickness = 0.7.dp)
}
