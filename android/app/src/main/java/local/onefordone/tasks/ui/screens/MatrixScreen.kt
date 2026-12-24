package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.CheckCircle
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.util.DateUtils

@Composable
fun MatrixScreen(
    vm: MainViewModel,
    onBack: () -> Unit,
    onOpenTask: (String) -> Unit,
    onQuickAdd: () -> Unit,
) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val today = DateUtils.today()
    val primary = MaterialTheme.colorScheme.primary
    val quadrants = remember(tasks, today, primary) {
        val active = tasks.filter { !it.completed && it.dueDate != null }
        fun urgent(task: TaskEntity): Boolean {
            val date = DateUtils.date(task.dueDate) ?: return false
            return !date.isAfter(today.plusDays(1))
        }
        fun important(task: TaskEntity): Boolean = task.priority >= 2 || task.pinned
        listOf(
            Quadrant(
                "重要且紧急",
                "马上处理",
                OneForDoneColors.Red,
                active.filter { urgent(it) && important(it) },
            ),
            Quadrant(
                "重要不紧急",
                "安排计划",
                primary,
                active.filter { !urgent(it) && important(it) },
            ),
            Quadrant(
                "紧急不重要",
                "尽快处理",
                OneForDoneColors.Amber,
                active.filter { urgent(it) && !important(it) },
            ),
            Quadrant(
                "不紧急不重要",
                "有空再做",
                OneForDoneColors.Muted,
                active.filter { !urgent(it) && !important(it) },
            ),
        )
    }
    Column(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            Column(modifier = Modifier.weight(1f)) {
                Text("艾森豪威尔矩阵", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("按优先级与紧急程度自动归类", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = onQuickAdd) { Icon(Icons.Outlined.Add, "添加任务", tint = MaterialTheme.colorScheme.primary) }
        }
        if (tasks.none { !it.completed && it.dueDate != null }) {
            EmptyState(
                "矩阵里还没有任务",
                "给任务设置日期和优先级后，它会自动归入四个象限。",
                Icons.Outlined.GridView,
            )
        } else {
            Column(
                modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    QuadrantCard(quadrants[0], Modifier.weight(1f).fillMaxHeight(), onOpenTask) { id ->
                        vm.completeTask(id, true)
                    }
                    QuadrantCard(quadrants[1], Modifier.weight(1f).fillMaxHeight(), onOpenTask) { id ->
                        vm.completeTask(id, true)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    QuadrantCard(quadrants[2], Modifier.weight(1f).fillMaxHeight(), onOpenTask) { id ->
                        vm.completeTask(id, true)
                    }
                    QuadrantCard(quadrants[3], Modifier.weight(1f).fillMaxHeight(), onOpenTask) { id ->
                        vm.completeTask(id, true)
                    }
                }
                Spacer(Modifier.height(4.dp))
            }
        }
    }
}

private data class Quadrant(
    val title: String,
    val hint: String,
    val color: Color,
    val tasks: List<TaskEntity>,
)

@Composable
private fun QuadrantCard(
    quadrant: Quadrant,
    modifier: Modifier = Modifier,
    onOpenTask: (String) -> Unit,
    onComplete: (String) -> Unit,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .background(quadrant.color.copy(alpha = 0.10f))
            .padding(horizontal = 11.dp, vertical = 11.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(3.dp).height(15.dp).clip(RoundedCornerShape(2.dp)).background(quadrant.color))
            Spacer(Modifier.width(7.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    quadrant.title,
                    style = MaterialTheme.typography.labelMedium,
                    color = quadrant.color,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    quadrant.hint,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
                )
            }
            Text(
                "${quadrant.tasks.size}",
                style = MaterialTheme.typography.labelMedium,
                color = quadrant.color,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Spacer(Modifier.height(8.dp))
        if (quadrant.tasks.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(
                    "暂无任务",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                items(quadrant.tasks, key = { it.id }) { task ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .combinedClickable(
                                onClick = { onOpenTask(task.id) },
                                onLongClick = { onOpenTask(task.id) },
                            )
                            .padding(vertical = 5.dp, horizontal = 2.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        CheckCircle(
                            checked = false,
                            color = quadrant.color,
                            size = 17,
                            onClick = { onComplete(task.id) },
                        )
                        Spacer(Modifier.width(2.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                task.title,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                when {
                                    task.dueTime != null -> task.dueTime
                                    else -> DateUtils.relativeOrFull(DateUtils.date(task.dueDate))
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}
