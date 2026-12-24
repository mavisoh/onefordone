package local.onefordone.tasks.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Login
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import local.onefordone.tasks.ui.MainViewModel
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.ConfirmDialog
import local.onefordone.tasks.ui.BackGuard
import local.onefordone.tasks.ui.components.PickerOption
import local.onefordone.tasks.ui.components.PickerSheet
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.util.DateUtils
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun SettingsScreen(
    vm: MainViewModel,
    onBack: () -> Unit,
    onLogin: () -> Unit,
) {
    val session by vm.session.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val syncing by vm.syncing.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var confirmLogout by remember { mutableStateOf(false) }
    var showDefaultProject by remember { mutableStateOf(false) }
    var showWeekStart by remember { mutableStateOf(false) }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        vm.setNotifications(granted)
        vm.showMessage(if (granted) "已开启任务提醒" else "通知权限未开启，任务提醒不会显示")
    }
    val s = session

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
            Text("设置", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(MaterialTheme.colorScheme.surface)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Avatar(s?.displayName?.takeIf { it.isNotBlank() } ?: "离", 52)
            Spacer(Modifier.width(13.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    if (s?.loggedIn == true) (s.displayName.ifBlank { s.username }) else "离线用户",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(3.dp))
                Text(
                    if (s?.loggedIn == true) "@${s.username}" else "数据只保存在本机",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (s?.loggedIn == true && s.email.isNotBlank()) {
                    Text(s.email, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (s?.loggedIn != true) {
                TextButton(onClick = onLogin) {
                    Icon(Icons.Outlined.Login, null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("登录")
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        SettingsSection("同步") {
            SettingsRow(Icons.Outlined.Sync, "立即同步", if (syncing) "同步中…" else lastSyncLabel(s?.lastSyncAt ?: 0)) {
                vm.syncNow()
            }
            SettingsRow(
                if (s?.lastSyncError.isNullOrBlank()) Icons.Outlined.CloudDone else Icons.Outlined.CloudOff,
                "同步状态",
                when {
                    s?.loggedIn != true -> "未登录，离线保存"
                    !s.lastSyncError.isNullOrBlank() -> s.lastSyncError
                    s.lastSyncAt > 0 -> "一切正常"
                    else -> "等待首次同步"
                },
                valueColor = if (!s?.lastSyncError.isNullOrBlank()) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (s?.loggedIn == true) {
                SettingsRow(Icons.Outlined.Dns, "服务器", s.server)
            }
        }
        Spacer(Modifier.height(12.dp))
        SettingsSection("外观") {
            SettingsRow(Icons.Outlined.Palette, "主题", when (s?.theme) {
                "light" -> "浅色"
                "dark" -> "深色"
                else -> "跟随系统"
            }) { }
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf("system" to "跟随系统", "light" to "浅色", "dark" to "深色").forEach { (value, label) ->
                    val active = (s?.theme ?: "system") == value
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant)
                            .combinedClickable(onClick = { vm.setTheme(value) }, onLongClick = null)
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            label,
                            style = MaterialTheme.typography.labelMedium,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            SettingsRow(Icons.Outlined.Today, "每周起始日", if ((s?.weekStart ?: 0) == 1) "周一" else "周日") { showWeekStart = true }
        }
        Spacer(Modifier.height(12.dp))
        SettingsSection("任务") {
            SettingsRow(Icons.Outlined.Inbox, "默认清单", projects.firstOrNull { it.id == (s?.defaultProjectId ?: "inbox") }?.name ?: "收集箱") {
                showDefaultProject = true
            }
            SettingsRow(Icons.Outlined.NotificationsNone, "任务提醒", if (s?.notifications == true) "已开启" else "已关闭", trailingSwitch = true) {
                val enabled = s?.notifications == true
                if (!enabled) {
                    if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    } else {
                        vm.setNotifications(true)
                    }
                } else {
                    vm.setNotifications(false)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        SettingsSection("关于") {
            SettingsRow(Icons.Outlined.Info, "版本", "0.1.0 · Android") { }
        }
        if (s?.loggedIn == true) {
            Spacer(Modifier.height(16.dp))
            TextButton(
                onClick = { confirmLogout = true },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            ) {
                Icon(Icons.Outlined.Logout, null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(6.dp))
                Text("退出登录", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (confirmLogout) ConfirmDialog(
        title = "退出登录？",
        text = "本地数据会保留；下次登录同一账号时可以继续同步。",
        confirmText = "退出",
        destructive = true,
        onDismiss = { confirmLogout = false },
        onConfirm = { vm.signOut() },
    )
    if (showDefaultProject) PickerSheet(
        title = "默认清单",
        options = projects.filter { it.teamId == null }.map { project ->
            PickerOption(
                value = project.id,
                label = project.name,
                color = local.onefordone.tasks.ui.theme.projectColor(project.color),
            )
        },
        selected = s?.defaultProjectId ?: "inbox",
        onDismiss = { showDefaultProject = false; BackGuard.markHandled() },
        onSelect = { vm.setDefaultProject(it) },
    )
    if (showWeekStart) PickerSheet(
        title = "每周起始日",
        options = listOf(
            PickerOption("0", "周日", detail = "日历与习惯周视图从周日开始"),
            PickerOption("1", "周一", detail = "日历与习惯周视图从周一开始"),
        ),
        selected = (s?.weekStart ?: 0).toString(),
        onDismiss = { showWeekStart = false; BackGuard.markHandled() },
        onSelect = { vm.setWeekStart(it.toIntOrNull() ?: 0) },
    )
}

@Composable
private fun SettingsSection(title: String, content: @Composable () -> Unit) {
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Text(title, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 6.dp, bottom = 6.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface),
        ) { content() }
    }
}

@Composable
private fun SettingsRow(
    icon: ImageVector,
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color = MaterialTheme.colorScheme.onSurfaceVariant,
    trailingSwitch: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(onClick = { onClick?.invoke() }, onLongClick = null)
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(19.dp))
        Spacer(Modifier.width(12.dp))
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.weight(1f))
        Text(
            value,
            style = MaterialTheme.typography.labelMedium,
            color = valueColor,
            maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            modifier = Modifier.width(if (trailingSwitch) 64.dp else 190.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
        if (trailingSwitch) {
            Spacer(Modifier.width(4.dp))
            Switch(checked = value == "已开启", onCheckedChange = { onClick?.invoke() })
        }
    }
}

private fun lastSyncLabel(at: Long): String {
    if (at <= 0) return "尚未同步"
    val fmt = SimpleDateFormat("HH:mm", Locale.CHINA)
    val day = SimpleDateFormat("M月d日", Locale.CHINA).format(Date(at))
    val sameDay = SimpleDateFormat("yyyyMMdd", Locale.CHINA).format(Date(at)) ==
        SimpleDateFormat("yyyyMMdd", Locale.CHINA).format(Date())
    return if (sameDay) "今天 ${fmt.format(Date(at))}" else "$day ${fmt.format(Date(at))}"
}
