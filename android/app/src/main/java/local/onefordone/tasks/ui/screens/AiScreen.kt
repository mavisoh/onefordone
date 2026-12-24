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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.AiMessage
import local.onefordone.tasks.data.AiProposal
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.theme.OneForDoneColors

@Composable
fun AiScreen(vm: MainViewModel, onBack: () -> Unit) {
    val messages by vm.aiMessages.collectAsStateWithLifecycle()
    val sending by vm.aiSending.collectAsStateWithLifecycle()
    var input by rememberSaveable { mutableStateOf("") }
    val listState = rememberLazyListState()
    LaunchedEffect(messages.size, sending) {
        if (messages.isNotEmpty()) listState.animateScrollToItem(messages.size - 1)
    }

    fun send() {
        val text = input.trim()
        if (text.isBlank() || sending) return
        input = ""
        vm.sendAi(text)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding(),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            Box(
                modifier = Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primaryContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.AutoAwesome, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
            }
            Spacer(Modifier.width(9.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("AI 助手", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("读操作即时执行 · 写操作先确认", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = { vm.newAiChat() }) { Icon(Icons.Outlined.AddComment, "新对话", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            itemsIndexed(messages, key = { index, _ -> index }) { index, message ->
                MessageBubble(
                    message = message,
                    onExecute = { vm.executeProposal(index) },
                    onCancel = { vm.cancelProposal(index) },
                )
            }
            if (sending) {
                item {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(16.dp))
                            .background(MaterialTheme.colorScheme.surface)
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("正在思考…", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (messages.size <= 1) {
                item {
                    Column(modifier = Modifier.padding(top = 8.dp)) {
                        Text("你可以试试", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
                        listOf(
                            "今天还有什么没完成？",
                            "这周有哪些时间冲突？",
                            "帮我创建一个任务：明天下午 3 点写周报",
                        ).forEach { suggestion ->
                            Box(
                                modifier = Modifier
                                    .padding(vertical = 3.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                    .combinedClickable(onClick = { vm.sendAi(suggestion) }, onLongClick = null)
                                    .padding(horizontal = 11.dp, vertical = 8.dp),
                            ) {
                                Text(suggestion, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
                            }
                        }
                    }
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                placeholder = { Text("问问今天的安排…") },
                maxLines = 4,
                shape = RoundedCornerShape(18.dp),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { send() }),
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .size(50.dp)
                    .clip(CircleShape)
                    .background(if (input.isBlank() || sending) MaterialTheme.colorScheme.surfaceVariant else OneForDoneColors.Accent)
                    .combinedClickable(onClick = { send() }, onLongClick = null),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Filled.Send,
                    contentDescription = "发送",
                    tint = if (input.isBlank() || sending) MaterialTheme.colorScheme.onSurfaceVariant else androidx.compose.ui.graphics.Color.White,
                    modifier = Modifier.size(21.dp),
                )
            }
        }
        Text(
            "OneForDone AI 只读取你的账号数据；新增、修改、删除都需要点击确认。",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
            modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
    }
}

@Composable
private fun MessageBubble(message: AiMessage, onExecute: () -> Unit, onCancel: () -> Unit) {
    if (message.role == "user") {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Text(
                message.text,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onPrimary,
                modifier = Modifier
                    .widthIn(max = 300.dp)
                    .clip(RoundedCornerShape(16.dp, 16.dp, 4.dp, 16.dp))
                    .background(OneForDoneColors.Accent)
                    .padding(horizontal = 13.dp, vertical = 10.dp),
            )
        }
    } else {
        Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.Start) {
            Row(verticalAlignment = Alignment.Top) {
                Box(
                    modifier = Modifier.size(28.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primaryContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.SmartToy, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
                }
                Spacer(Modifier.width(8.dp))
                MarkdownText(
                    text = message.text,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (message.error) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier
                        .widthIn(max = 310.dp)
                        .clip(RoundedCornerShape(4.dp, 16.dp, 16.dp, 16.dp))
                        .background(if (message.error) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.surface)
                        .padding(horizontal = 13.dp, vertical = 10.dp),
                )
            }
            if (message.proposal != null) {
                Spacer(Modifier.height(8.dp))
                ProposalCard(message.proposal, onExecute, onCancel, Modifier.padding(start = 36.dp))
            }
        }
    }
}

@Composable
private fun ProposalCard(proposal: AiProposal, onExecute: () -> Unit, onCancel: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .widthIn(max = 320.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surface)
            .padding(13.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.AutoAwesome, null, tint = OneForDoneColors.Accent, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("操作确认", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.weight(1f))
            Text(
                when (proposal.status) {
                    "pending" -> "等待确认"
                    "executing" -> "执行中"
                    "executed" -> "已执行"
                    "cancelled" -> "已取消"
                    "failed" -> "执行失败"
                    else -> proposal.status
                },
                style = MaterialTheme.typography.labelSmall,
                color = when (proposal.status) {
                    "executed" -> OneForDoneColors.Green
                    "failed" -> MaterialTheme.colorScheme.error
                    "cancelled" -> MaterialTheme.colorScheme.onSurfaceVariant
                    else -> OneForDoneColors.Accent
                },
            )
        }
        Spacer(Modifier.height(8.dp))
        proposal.actions.forEach { action ->
            Row(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.Top) {
                Box(modifier = Modifier.padding(top = 6.dp).size(4.dp).clip(CircleShape).background(OneForDoneColors.Accent))
                Spacer(Modifier.width(7.dp))
                Text(action.summary.ifBlank { action.name }, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
            }
        }
        if (proposal.result.isNotBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(proposal.result, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
        }
        when (proposal.status) {
            "pending" -> {
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(onClick = onCancel) { Text("取消", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    TextButton(onClick = onExecute) {
                        Icon(Icons.Outlined.CheckCircle, null, modifier = Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.width(4.dp))
                        Text("确认执行", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
            "executing" -> {
                Spacer(Modifier.height(8.dp))
                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
            }
            "executed" -> {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.CheckCircle, null, tint = OneForDoneColors.Green, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("已按你的确认执行", style = MaterialTheme.typography.labelSmall, color = OneForDoneColors.Green)
                }
            }
        }
    }
}

private val aiMarkdownPattern = Regex("\\*\\*(.+?)\\*\\*|`([^`]+)`")

@Composable
private fun MarkdownText(
    text: String,
    style: TextStyle,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val codeBackground = MaterialTheme.colorScheme.surfaceVariant
    val annotated = remember(text, codeBackground) {
        buildAnnotatedString {
            text.lines().forEachIndexed { index, raw ->
                if (index > 0) append('\n')
                val line = when {
                    raw.startsWith("- ") || raw.startsWith("* ") -> "• " + raw.drop(2)
                    raw.startsWith("### ") -> raw.removePrefix("### ")
                    raw.startsWith("## ") -> raw.removePrefix("## ")
                    raw.startsWith("# ") -> raw.removePrefix("# ")
                    else -> raw
                }
                var cursor = 0
                aiMarkdownPattern.findAll(line).forEach { match ->
                    if (match.range.first > cursor) append(line.substring(cursor, match.range.first))
                    val bold = match.groups[1]
                    if (bold != null) {
                        withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(bold.value) }
                    } else {
                        val code = match.groups[2]?.value.orEmpty()
                        withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = codeBackground, fontSize = 13.sp)) {
                            append(code)
                        }
                    }
                    cursor = match.range.last + 1
                }
                if (cursor < line.length) append(line.substring(cursor))
            }
        }
    }
    Text(annotated, style = style, color = color, modifier = modifier)
}
