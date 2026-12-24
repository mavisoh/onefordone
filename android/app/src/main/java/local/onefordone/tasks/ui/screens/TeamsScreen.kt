package local.onefordone.tasks.ui.screens

import androidx.activity.compose.BackHandler
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.GroupAdd
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.data.TeamDetailDto
import local.onefordone.tasks.data.TeamDto
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.ConfirmDialog
import local.onefordone.tasks.ui.components.EmptyState
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.projectColor

private val teamColors = listOf("#4772FA", "#00A987", "#FAA80C", "#8672D3", "#E13E39", "#00B8D9")
private fun roleLabel(role: String) = when (role) {
    "owner" -> "创建者"
    "admin" -> "管理员"
    else -> "成员"
}

@Composable
fun TeamsScreen(
    vm: MainViewModel,
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onOpenProject: (String) -> Unit,
) {
    val session by vm.session.collectAsStateWithLifecycle()
    val teams by vm.teams.collectAsStateWithLifecycle()
    val loading by vm.teamsLoading.collectAsStateWithLifecycle()
    val detail by vm.teamDetail.collectAsStateWithLifecycle()
    var showCreate by remember { mutableStateOf(false) }
    var showJoin by remember { mutableStateOf(false) }

    BackHandler(enabled = detail != null) { vm.closeTeamDetail() }

    LaunchedEffect(Unit) { vm.loadTeams() }

    if (detail != null) {
        TeamDetailView(
            vm = vm,
            detail = detail!!,
            currentUserId = session?.userId.orEmpty(),
            onBack = { vm.closeTeamDetail() },
            onLogin = onLogin,
            onOpenProject = onOpenProject,
        )
        if (showCreate) TeamCreateDialog({ showCreate = false }, { name, color -> vm.createTeam(name, color); showCreate = false })
        if (showJoin) TeamJoinDialog({ showJoin = false }, { code -> vm.joinTeam(code); showJoin = false })
        return
    }

    Column(modifier = Modifier.fillMaxSize().statusBarsPadding()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            Column(modifier = Modifier.weight(1f)) {
                Text("团队", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("共享清单、日程与进度", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (session?.loggedIn == true && teams.isNotEmpty()) {
                IconButton(onClick = { showJoin = true }) { Icon(Icons.Outlined.GroupAdd, "加入团队") }
                IconButton(onClick = { showCreate = true }) { Icon(Icons.Outlined.Add, "创建团队", tint = MaterialTheme.colorScheme.primary) }
            }
        }
        if (session?.loggedIn != true) {
            EmptyState("登录后使用团队", "团队需要一个账号来同步邀请和成员权限。", Icons.Outlined.Groups)
            Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                TextButton(onClick = onLogin) { Text("去登录") }
            }
        } else if (loading && teams.isEmpty()) {
            local.onefordone.tasks.ui.components.LoadingRow("正在读取团队…")
        } else if (teams.isEmpty()) {
            EmptyState("还没有团队", "创建一个团队，邀请成员一起管理任务和日程。", Icons.Outlined.Groups)
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.primary)
                        .combinedClickable(onClick = { showCreate = true }, onLongClick = null)
                        .padding(vertical = 13.dp),
                    contentAlignment = Alignment.Center,
                ) { Text("创建团队", color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.SemiBold) }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .combinedClickable(onClick = { showJoin = true }, onLongClick = null)
                        .padding(vertical = 13.dp),
                    contentAlignment = Alignment.Center,
                ) { Text("输入邀请码", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Medium) }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 32.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(teams, key = { it.id }) { team ->
                    TeamCard(team) { vm.openTeamDetail(team.id) }
                }
            }
        }
    }

    if (showCreate) TeamCreateDialog({ showCreate = false }, { name, color -> vm.createTeam(name, color); showCreate = false })
    if (showJoin) TeamJoinDialog({ showJoin = false }, { code -> vm.joinTeam(code); showJoin = false })
}

@Composable
private fun TeamCard(team: TeamDto, onClick: () -> Unit) {
    val color = projectColor(team.color)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .combinedClickable(onClick = onClick, onLongClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(color.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Outlined.Groups, null, tint = color, modifier = Modifier.size(23.dp))
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(team.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.height(3.dp))
            Text("${roleLabel(team.role)} · ${team.memberCount} 位成员", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Text("进入", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
    }
}

@Composable
private fun TeamDetailView(
    vm: MainViewModel,
    detail: TeamDetailDto,
    currentUserId: String,
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onOpenProject: (String) -> Unit,
) {
    val context = LocalContext.current
    val team = detail.team
    val canManage = team.canManageTeam
    var showAddMember by remember { mutableStateOf(false) }
    var removeMemberId by remember { mutableStateOf<String?>(null) }
    var confirmLeave by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    val latestInvite = detail.invites.lastOrNull()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, "返回") }
            Column(modifier = Modifier.weight(1f)) {
                Text(team.name, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${roleLabel(team.role)} · ${detail.members.size} 位成员", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(onClick = { onOpenProject(team.projectId) }) { Icon(Icons.Outlined.Groups, "打开团队清单", tint = MaterialTheme.colorScheme.primary) }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.primaryContainer)
                .combinedClickable(onClick = { onOpenProject(team.projectId) }, onLongClick = null)
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("团队清单", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                Text("所有成员都能看到这里的任务和日程", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f))
            }
            Text("打开", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        }
        Spacer(Modifier.height(16.dp))
        if (canManage) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(14.dp),
            ) {
                Text("邀请成员", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                if (latestInvite != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                latestInvite.code,
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                if (latestInvite.canManage) "管理邀请码 · 成员可编辑任务" else "普通邀请码 · 成员只读",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        IconButton(onClick = {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("邀请码", latestInvite.code))
                            vm.showMessage("邀请码已复制")
                        }) { Icon(Icons.Outlined.ContentCopy, "复制", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                        IconButton(onClick = {
                            val share = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, "加入我的 OneForDone 团队「${team.name}」，邀请码：${latestInvite.code}")
                            }
                            context.startActivity(Intent.createChooser(share, "分享邀请码"))
                        }) { Icon(Icons.Outlined.Share, "分享", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = { vm.createInvite(team.id, false) }) { Text("生成普通邀请码") }
                    TextButton(onClick = { vm.createInvite(team.id, true) }) { Text("生成管理邀请码") }
                }
                Spacer(Modifier.height(4.dp))
                Text("管理邀请码加入的成员可以编辑团队任务。", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.height(12.dp))
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("成员", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.weight(1f))
            if (canManage) {
                TextButton(onClick = { showAddMember = true }) {
                    Icon(Icons.Outlined.PersonAdd, null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("添加")
                }
            }
        }
        detail.members.forEach { member ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Avatar(member.displayName.ifBlank { member.username }, 36)
                Spacer(Modifier.width(10.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(member.displayName.ifBlank { member.username }, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                    Text(
                        roleLabel(member.role) + if (member.canManage) " · 可管理任务" else "",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (canManage && member.userId != team.ownerId && member.userId != currentUserId) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            "可管理",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Switch(
                            checked = member.canManage,
                            onCheckedChange = { vm.setMemberCanManage(team.id, member.userId, it) },
                            modifier = Modifier.size(width = 42.dp, height = 26.dp),
                        )
                    }
                    IconButton(onClick = { removeMemberId = member.userId }) {
                        Icon(Icons.Outlined.DeleteOutline, "移除", tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (team.role != "owner") {
                TextButton(onClick = { confirmLeave = true }) {
                    Icon(Icons.Outlined.Logout, null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("退出团队", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (team.role == "owner") {
                TextButton(onClick = { confirmDelete = true }) {
                    Icon(Icons.Outlined.DeleteOutline, null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("删除团队", color = MaterialTheme.colorScheme.error)
                }
            }
        }
    }

    if (showAddMember) AddMemberDialog(
        onDismiss = { showAddMember = false },
        onAdd = { username, manage -> vm.addTeamMember(team.id, username, manage); showAddMember = false },
    )
    removeMemberId?.let { userId ->
        ConfirmDialog(
            title = "移除成员？",
            text = "该成员会立即失去团队清单的访问权限。",
            confirmText = "移除",
            destructive = true,
            onDismiss = { removeMemberId = null },
            onConfirm = { vm.removeTeamMember(team.id, userId) },
        )
    }
    if (confirmLeave) ConfirmDialog(
        title = "退出团队？",
        text = "退出后将看不到团队清单与任务。",
        confirmText = "退出",
        destructive = true,
        onDismiss = { confirmLeave = false },
        onConfirm = { vm.leaveTeam(team.id) },
    )
    if (confirmDelete) ConfirmDialog(
        title = "删除团队？",
        text = "团队清单和成员权限会一并删除，且无法恢复。",
        confirmText = "删除团队",
        destructive = true,
        onDismiss = { confirmDelete = false },
        onConfirm = { vm.deleteTeam(team.id) },
    )
}

@Composable
private fun TeamCreateDialog(onDismiss: () -> Unit, onCreate: (String, String) -> Unit) {
    var name by remember { mutableStateOf("") }
    var color by remember { mutableStateOf(teamColors.first()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("创建团队") },
        text = {
            Column {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("团队名称") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                )
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    teamColors.forEach {
                        val selected = color == it
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .background(projectColor(it))
                                .then(if (selected) Modifier.background(projectColor(it)) else Modifier)
                                .combinedClickable(onClick = { color = it }, onLongClick = null),
                        ) {
                            if (selected) Text("✓", color = androidx.compose.ui.graphics.Color.White, modifier = Modifier.align(Alignment.Center))
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { if (name.isNotBlank()) onCreate(name.trim(), color) }, enabled = name.isNotBlank()) { Text("创建") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

@Composable
private fun TeamJoinDialog(onDismiss: () -> Unit, onJoin: (String) -> Unit) {
    var code by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("加入团队") },
        text = {
            OutlinedTextField(
                value = code,
                onValueChange = { code = it },
                label = { Text("邀请码") },
                placeholder = { Text("粘贴团队邀请码") },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
            )
        },
        confirmButton = {
            TextButton(onClick = { if (code.isNotBlank()) onJoin(code.trim()) }, enabled = code.isNotBlank()) { Text("加入") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}

@Composable
private fun AddMemberDialog(onDismiss: () -> Unit, onAdd: (String, Boolean) -> Unit) {
    var username by remember { mutableStateOf("") }
    var canManage by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("添加成员") },
        text = {
            Column {
                OutlinedTextField(
                    value = username,
                    onValueChange = { username = it },
                    label = { Text("用户名") },
                    placeholder = { Text("对方注册时的用户名") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                )
                Spacer(Modifier.height(10.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("可管理任务", style = MaterialTheme.typography.bodyMedium)
                        Text("允许编辑和删除团队任务", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(checked = canManage, onCheckedChange = { canManage = it })
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { if (username.isNotBlank()) onAdd(username.trim(), canManage) }, enabled = username.isNotBlank()) { Text("添加") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } },
    )
}
