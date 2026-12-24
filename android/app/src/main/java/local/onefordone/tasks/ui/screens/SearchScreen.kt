package local.onefordone.tasks.ui.screens

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.TaskRow
import local.onefordone.tasks.util.DateUtils
import kotlinx.coroutines.delay

@Composable
fun SearchScreen(
    vm: MainViewModel,
    onBack: () -> Unit,
    onOpenTask: (String) -> Unit,
) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val projectMap = remember(projects) { projects.associateBy { it.id } }
    var query by rememberSaveable { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) {
        delay(120)
        focus.requestFocus()
        keyboard?.show()
    }
    val keyword = query.trim().lowercase()
    val results = remember(tasks, projects, keyword) {
        if (keyword.isBlank()) emptyList()
        else tasks.filter { task ->
            val p = projectMap[task.projectId]
            task.title.lowercase().contains(keyword) ||
                task.note.lowercase().contains(keyword) ||
                SyncMapper.tags(task).any { it.lowercase().contains(keyword) } ||
                (p?.name?.lowercase()?.contains(keyword) == true)
        }.sortedWith(compareBy({ it.completed }, { it.dueDate ?: "9999" }, { it.dueTime ?: "99:99" }))
    }

    Column(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("搜索任务、标签、清单…") },
                leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = {
                    if (query.isNotBlank()) {
                        IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, "清空") }
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = Color.Transparent,
                    unfocusedBorderColor = Color.Transparent,
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
                ),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { keyboard?.hide() }),
                modifier = Modifier.weight(1f).focusRequester(focus),
            )
        }
        if (keyword.isBlank()) {
            EmptyState(
                title = "搜索你的所有任务",
                subtitle = "可以按标题、描述、标签或清单名称搜索，包括已完成的任务。",
                icon = Icons.Outlined.Search,
            )
        } else if (results.isEmpty()) {
            EmptyState("没有找到相关结果", "换个关键词试试。", Icons.Outlined.Search)
        } else {
            Text(
                "${results.size} 个结果",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
            LazyColumn(modifier = Modifier.fillMaxSize().padding(bottom = 20.dp)) {
                items(results, key = { it.id }) { task ->
                    TaskRow(
                        task = task,
                        project = projectMap[task.projectId],
                        showDate = true,
                        onClick = { onOpenTask(task.id) },
                        onToggle = { vm.completeTask(task.id, !task.completed) },
                        onLongClick = { onOpenTask(task.id) },
                        onPostpone = { vm.postponeTask(task.id, 1) },
                        onCompleteSwipe = { vm.completeTask(task.id, true) },
                    )
                }
            }
        }
    }
}
