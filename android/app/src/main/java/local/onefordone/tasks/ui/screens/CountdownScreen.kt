package local.onefordone.tasks.ui.screens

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
import androidx.compose.foundation.layout.navigationBarsPadding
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
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.HourglassEmpty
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.CountdownEntity
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.ConfirmDialog
import local.onefordone.tasks.ui.components.DatePickerModal
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.components.PickerOption
import local.onefordone.tasks.ui.components.PickerSheet
import local.onefordone.tasks.ui.components.SheetAction
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.DateUtils

private val countdownColors = listOf("#4772FA", "#E13E39", "#00A987", "#FAA80C", "#8672D3", "#00B8D9")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CountdownScreen(vm: MainViewModel, onBack: () -> Unit) {
    val countdowns by vm.countdowns.collectAsStateWithLifecycle()
    var showAdd by remember { mutableStateOf(false) }
    var editingItem by remember { mutableStateOf<CountdownEntity?>(null) }
    var manageItem by remember { mutableStateOf<CountdownEntity?>(null) }
    var deleteItem by remember { mutableStateOf<CountdownEntity?>(null) }
    val sorted = countdowns.sortedWith(compareBy({ DateUtils.date(it.date)?.isBefore(DateUtils.today()) == true }, { it.date }))

    Column(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            Column(modifier = Modifier.weight(1f)) {
                Text("倒数日", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("记住重要的日子", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = { showAdd = true }) { Icon(Icons.Outlined.Add, "新建倒数日", tint = MaterialTheme.colorScheme.primary) }
        }
        if (sorted.isEmpty()) {
            EmptyState("还没有倒数日", "生日、纪念日、考试或旅行，都可以放在这里。", Icons.Outlined.HourglassEmpty)
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(sorted, key = { it.id }) { item ->
                    CountdownCard(
                        item = item,
                        onClick = { manageItem = item },
                        onLongClick = { manageItem = item },
                    )
                }
            }
        }
    }

    if (showAdd || editingItem != null) {
        CountdownDialog(
            initial = editingItem,
            onDismiss = { showAdd = false; editingItem = null },
            onSave = { name, date, color, repeat ->
                val editing = editingItem
                if (editing != null) vm.updateCountdown(editing.id, name, date, color, repeat)
                else vm.addCountdown(name, date, color, repeat)
                showAdd = false
                editingItem = null
            },
        )
    }
    manageItem?.let { item ->
        ModalBottomSheet(
            onDismissRequest = { manageItem = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = MaterialTheme.colorScheme.surface,
        ) {
            Column(modifier = Modifier.padding(horizontal = 20.dp).navigationBarsPadding()) {
                Text(item.name, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(4.dp))
                Text(
                    "${DateUtils.headerDate(DateUtils.date(item.date) ?: DateUtils.today())} · ${if (item.repeat.isBlank()) "一次性" else item.repeat}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                SheetAction("编辑倒数日", Icons.Outlined.Edit, onClick = {
                    editingItem = item
                    manageItem = null
                })
                SheetAction(
                    "删除倒数日",
                    Icons.Outlined.DeleteOutline,
                    onClick = {
                        deleteItem = item
                        manageItem = null
                    },
                    tint = MaterialTheme.colorScheme.error,
                )
                Spacer(Modifier.height(20.dp))
            }
        }
    }
    deleteItem?.let { item ->
        ConfirmDialog(
            title = "删除倒数日？",
            text = "「${item.name}」将被移除。",
            confirmText = "删除",
            destructive = true,
            onDismiss = { deleteItem = null },
            onConfirm = { vm.deleteCountdown(item.id) },
        )
    }
}

@Composable
private fun CountdownCard(item: CountdownEntity, onClick: () -> Unit, onLongClick: () -> Unit) {
    val color = projectColor(item.color)
    val days = DateUtils.daysUntil(item.date)
    val (big, label) = when {
        days == null -> "—" to ""
        days > 0 -> "$days" to "天后"
        days == 0L -> "今天" to ""
        else -> "${-days}" to "天前"
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(color.copy(alpha = 0.11f))
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(item.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(5.dp))
            Text(
                DateUtils.headerDate(DateUtils.date(item.date) ?: DateUtils.today()),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Text(if (item.repeat.isBlank()) "一次性" else item.repeat, style = MaterialTheme.typography.labelSmall, color = color)
        }
        Row(verticalAlignment = Alignment.Bottom) {
            Text(big, fontSize = 38.sp, fontWeight = FontWeight.Bold, color = color, letterSpacing = (-1).sp)
            if (label.isNotBlank()) {
                Spacer(Modifier.width(3.dp))
                Text(label, style = MaterialTheme.typography.labelSmall, color = color, modifier = Modifier.padding(bottom = 8.dp))
            }
        }
    }
}

@Composable
private fun CountdownDialog(
    initial: CountdownEntity?,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String) -> Unit,
) {
    var name by remember(initial?.id) { mutableStateOf(initial?.name.orEmpty()) }
    var date by remember(initial?.id) { mutableStateOf(initial?.date ?: DateUtils.todayKey()) }
    var color by remember(initial?.id) { mutableStateOf(initial?.color ?: countdownColors.first()) }
    var repeat by remember(initial?.id) { mutableStateOf(initial?.repeat.orEmpty()) }
    var showDate by remember { mutableStateOf(false) }
    var showRepeat by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        title = { Text(if (initial == null) "新建倒数日" else "编辑倒数日") },
        text = {
            Column {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("名称") },
                    placeholder = { Text("例如：妈妈的生日") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                )
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .combinedClickable(onClick = { showDate = true }, onLongClick = null)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("日期", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.weight(1f))
                    Text(DateUtils.headerDate(DateUtils.date(date) ?: DateUtils.today()), style = MaterialTheme.typography.bodyMedium)
                    Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .combinedClickable(onClick = { showRepeat = true }, onLongClick = null)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("重复", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.weight(1f))
                    Text(if (repeat.isBlank()) "一次性" else repeat, style = MaterialTheme.typography.bodyMedium)
                    Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    countdownColors.forEach {
                        val c = projectColor(it)
                        Box(
                            modifier = Modifier
                                .size(27.dp)
                                .clip(CircleShape)
                                .background(c)
                                .then(
                                    if (color == it) {
                                        Modifier
                                            .padding(2.dp)
                                            .clip(CircleShape)
                                            .background(MaterialTheme.colorScheme.surface)
                                            .padding(2.dp)
                                            .clip(CircleShape)
                                            .background(c)
                                    } else Modifier
                                )
                                .combinedClickable(onClick = { color = it }, onLongClick = null),
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (name.isNotBlank()) onSave(name.trim(), date, color, repeat) },
                enabled = name.isNotBlank(),
            ) { Text(if (initial == null) "创建" else "保存", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
    if (showDate) {
        DatePickerModal(
            initialDate = date,
            allowClear = false,
            onDismiss = { showDate = false },
            onPick = { value -> if (value != null) date = value; showDate = false },
        )
    }
    if (showRepeat) {
        PickerSheet(
            title = "重复",
            options = listOf(
                PickerOption("", "一次性"),
                PickerOption("每年", "每年", detail = "每年同一天再次提醒"),
            ),
            selected = repeat,
            onDismiss = { showRepeat = false },
            onSelect = { repeat = it },
        )
    }
}
