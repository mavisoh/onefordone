package local.onefordone.tasks.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.DateRange
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.HourglassEmpty
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Label
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import local.onefordone.tasks.MainActivity
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.Session
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.data.TaskDraft
import local.onefordone.tasks.ui.components.Avatar
import local.onefordone.tasks.ui.components.QuickAddSheet
import local.onefordone.tasks.ui.components.TaskDetailDialog
import local.onefordone.tasks.ui.components.TextInputDialog
import local.onefordone.tasks.ui.screens.AiScreen
import local.onefordone.tasks.ui.screens.AuthScreen
import local.onefordone.tasks.ui.screens.CalendarScreen
import local.onefordone.tasks.ui.screens.CountdownScreen
import local.onefordone.tasks.ui.screens.FocusScreen
import local.onefordone.tasks.ui.screens.HabitsScreen
import local.onefordone.tasks.ui.screens.MatrixScreen
import local.onefordone.tasks.ui.screens.SearchScreen
import local.onefordone.tasks.ui.screens.SettingsScreen
import local.onefordone.tasks.ui.screens.TasksScreen
import local.onefordone.tasks.ui.screens.TeamsScreen
import local.onefordone.tasks.ui.theme.OneForDoneColors
import local.onefordone.tasks.ui.theme.projectColor
import local.onefordone.tasks.util.ConflictDetector
import local.onefordone.tasks.util.DateUtils
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private sealed interface Overlay {
    data object Search : Overlay
    data object Matrix : Overlay
    data object Countdown : Overlay
    data object AI : Overlay
    data object Teams : Overlay
    data object Settings : Overlay
}

private val OverlaySaver = Saver<Overlay?, String>(
    save = { overlay ->
        when (overlay) {
            Overlay.Search -> "search"
            Overlay.Matrix -> "matrix"
            Overlay.Countdown -> "countdown"
            Overlay.AI -> "ai"
            Overlay.Teams -> "teams"
            Overlay.Settings -> "settings"
            null -> ""
        }
    },
    restore = { value ->
        when (value) {
            "search" -> Overlay.Search
            "matrix" -> Overlay.Matrix
            "countdown" -> Overlay.Countdown
            "ai" -> Overlay.AI
            "teams" -> Overlay.Teams
            "settings" -> Overlay.Settings
            else -> null
        }
    },
)

private val TaskFilterSaver = Saver<TaskFilter, String>(
    save = { filter ->
        when (filter) {
            TaskFilter.Today -> "today"
            TaskFilter.Recent -> "recent"
            TaskFilter.All -> "all"
            TaskFilter.Completed -> "completed"
            is TaskFilter.Project -> "project:${filter.id}"
            is TaskFilter.Tag -> "tag:${filter.name}"
        }
    },
    restore = { value ->
        when {
            value == "today" -> TaskFilter.Today
            value == "recent" -> TaskFilter.Recent
            value == "all" -> TaskFilter.All
            value == "completed" -> TaskFilter.Completed
            value.startsWith("project:") -> TaskFilter.Project(value.removePrefix("project:"))
            value.startsWith("tag:") -> TaskFilter.Tag(value.removePrefix("tag:"))
            else -> TaskFilter.Today
        }
    },
)

@Composable
fun OneForDoneRoot(
    vm: MainViewModel,
    openTaskId: String? = null,
    onOpenTaskHandled: () -> Unit = {},
    quickAdd: Boolean = false,
    onQuickAddHandled: () -> Unit = {},
) {
    val session by vm.session.collectAsStateWithLifecycle()
    val authVisible by vm.authVisible.collectAsStateWithLifecycle()

    when {
        session == null -> {
            Box(
                modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(modifier = Modifier.size(26.dp), strokeWidth = 2.5.dp) }
        }
        !session!!.onboarded || authVisible -> {
            AuthScreen(
                session = session,
                busy = vm.authBusy.collectAsStateWithLifecycle().value,
                error = vm.authError.collectAsStateWithLifecycle().value,
                onSignIn = { server, username, password -> vm.signIn(server, username, password) },
                onSignUp = { server, username, password, email -> vm.signUp(server, username, password, email) },
                onOffline = { vm.enterOffline() },
                onBack = if (session!!.onboarded) ({ vm.hideLogin() }) else null,
            )
        }
        else -> Home(vm, session!!, openTaskId, onOpenTaskHandled, quickAdd, onQuickAddHandled)
    }
}

@Composable
private fun Home(
    vm: MainViewModel,
    session: Session,
    openTaskId: String?,
    onOpenTaskHandled: () -> Unit,
    quickAdd: Boolean = false,
    onQuickAddHandled: () -> Unit = {},
) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val projects by vm.projects.collectAsStateWithLifecycle()
    val teams by vm.teams.collectAsStateWithLifecycle()
    val syncing by vm.syncing.collectAsStateWithLifecycle()
    var tab by rememberSaveable { mutableStateOf(MainTab.TASKS) }
    var filter by rememberSaveable(stateSaver = TaskFilterSaver) { mutableStateOf<TaskFilter>(TaskFilter.Today) }
    var overlay by rememberSaveable(stateSaver = OverlaySaver) { mutableStateOf<Overlay?>(null) }
    var selectedTaskId by rememberSaveable { mutableStateOf<String?>(null) }
    var quickAddOpen by rememberSaveable { mutableStateOf(false) }
    var quickAddDate by rememberSaveable { mutableStateOf<String?>(null) }
    var showAddProject by remember { mutableStateOf(false) }
    val drawerState = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val lifecycleOwner = LocalLifecycleOwner.current

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                vm.syncNow(manual = false)
                vm.loadTeams()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(openTaskId) {
        if (!openTaskId.isNullOrBlank()) {
            selectedTaskId = openTaskId
            onOpenTaskHandled()
        }
    }
    LaunchedEffect(quickAdd) {
        if (quickAdd) {
            quickAddDate = null
            quickAddOpen = true
            onQuickAddHandled()
        }
    }
    LaunchedEffect(Unit) {
        vm.messages.collect { snackbar.showSnackbar(it) }
    }
    val projectMap = remember(projects) { projects.associateBy { it.id } }
    val selectedProject = (filter as? TaskFilter.Project)?.let { projectMap[it.id] }
    val canAddInSelectedProject = selectedProject == null ||
        (selectedProject.teamId == null || selectedProject.teamCanManage)

    BackHandler(
        enabled = drawerState.isOpen || overlay != null || quickAddOpen,
    ) {
        if (BackGuard.consumeRepeat()) return@BackHandler
        BackGuard.markHandled()
        when {
            quickAddOpen -> quickAddOpen = false
            overlay != null -> overlay = null
            drawerState.isOpen -> scope.launch { drawerState.close() }
        }
    }

    fun selectFilter(next: TaskFilter) {
        tab = MainTab.TASKS
        filter = next
        overlay = null
        scope.launch { drawerState.close() }
    }

    fun openOverlay(next: Overlay) {
        overlay = next
        scope.launch { drawerState.close() }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = overlay == null && selectedTaskId == null,
        drawerContent = {
            DrawerContent(
                session = session,
                tasks = tasks,
                projects = projects,
                teams = teams,
                activeFilter = if (tab == MainTab.TASKS) filter else null,
                activeTab = tab,
                syncing = syncing,
                onClose = { scope.launch { drawerState.close() } },
                onFilter = ::selectFilter,
                onTab = { next -> tab = next; overlay = null; scope.launch { drawerState.close() } },
                onOverlay = ::openOverlay,
                onAddProject = { showAddProject = true },
            )
        },
    ) {
        Scaffold(
            modifier = Modifier.fillMaxSize(),
            containerColor = MaterialTheme.colorScheme.background,
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            snackbarHost = {
                SnackbarHost(
                    snackbar,
                    modifier = Modifier.padding(start = 12.dp, end = 12.dp, bottom = 80.dp),
                ) { data ->
                    val darkTheme = MaterialTheme.colorScheme.background.luminance() < 0.5f
                    Snackbar(
                        snackbarData = data,
                        containerColor = if (darkTheme) MaterialTheme.colorScheme.surfaceContainerHighest
                        else MaterialTheme.colorScheme.inverseSurface,
                        contentColor = if (darkTheme) MaterialTheme.colorScheme.onSurface
                        else MaterialTheme.colorScheme.inverseOnSurface,
                        shape = RoundedCornerShape(12.dp),
                    )
                }
            },
            bottomBar = {
                if (overlay == null) {
                    OneForDoneBottomBar(tab = tab, onTab = { next -> tab = next })
                }
            },
        ) { padding ->
            Box(
                modifier = Modifier.fillMaxSize().padding(bottom = padding.calculateBottomPadding()),
                contentAlignment = Alignment.TopCenter,
            ) {
                Box(modifier = Modifier.widthIn(max = 640.dp).fillMaxWidth().fillMaxHeight()) {
                if (overlay == null) {
                    when (tab) {
                        MainTab.TASKS -> TasksScreen(
                            vm = vm,
                            filter = filter,
                            onOpenDrawer = { scope.launch { drawerState.open() } },
                            onSearch = { overlay = Overlay.Search },
                            onOpenTask = { selectedTaskId = it },
                            onFilterChange = { filter = it },
                        )
                        MainTab.CALENDAR -> CalendarScreen(
                            vm = vm,
                            onOpenDrawer = { scope.launch { drawerState.open() } },
                            onOpenTask = { selectedTaskId = it },
                            onQuickAdd = { date -> quickAddDate = date; quickAddOpen = true },
                        )
                        MainTab.FOCUS -> FocusScreen(vm, onOpenDrawer = { scope.launch { drawerState.open() } })
                        MainTab.HABITS -> HabitsScreen(vm, onOpenDrawer = { scope.launch { drawerState.open() } })
                    }
                } else {
                    Box(modifier = Modifier.fillMaxSize().navigationBarsPadding()) {
                        when (overlay) {
                            Overlay.Search -> SearchScreen(
                                vm = vm,
                                onBack = { overlay = null },
                                onOpenTask = { selectedTaskId = it },
                            )
                            Overlay.Matrix -> MatrixScreen(
                                vm = vm,
                                onBack = { overlay = null },
                                onOpenTask = { selectedTaskId = it },
                                onQuickAdd = { quickAddDate = null; quickAddOpen = true },
                            )
                            Overlay.Countdown -> CountdownScreen(vm, onBack = { overlay = null })
                            Overlay.AI -> AiScreen(vm, onBack = { overlay = null })
                            Overlay.Teams -> TeamsScreen(
                                vm = vm,
                                onBack = { overlay = null },
                                onLogin = { overlay = null; vm.showLogin() },
                                onOpenProject = { projectId ->
                                    overlay = null
                                    tab = MainTab.TASKS
                                    filter = TaskFilter.Project(projectId)
                                },
                            )
                            Overlay.Settings -> SettingsScreen(
                                vm = vm,
                                onBack = { overlay = null },
                                onLogin = { overlay = null; vm.showLogin() },
                            )
                            null -> Unit
                        }
                    }
                }
                if (overlay == null) {
                    when {
                        tab == MainTab.TASKS && canAddInSelectedProject -> FloatingActionButton(
                            onClick = {
                                quickAddDate = null
                                quickAddOpen = true
                            },
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                            shape = CircleShape,
                            modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 10.dp),
                        ) {
                            Icon(Icons.Filled.Add, "添加任务", modifier = Modifier.size(27.dp))
                        }
                        tab == MainTab.CALENDAR -> {
                            val selectedDate by vm.selectedDate.collectAsStateWithLifecycle()
                            FloatingActionButton(
                                onClick = {
                                    quickAddDate = selectedDate.toString()
                                    quickAddOpen = true
                                },
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                                shape = CircleShape,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(end = 16.dp, bottom = 10.dp),
                            ) {
                                Icon(Icons.Filled.Add, "在所选日期添加", modifier = Modifier.size(27.dp))
                            }
                        }
                    }
                }
                }
            }
        }
    }

    val task = selectedTaskId?.let { id -> tasks.firstOrNull { it.id == id } }
    if (task != null) {
        val project = projectMap[task.projectId]
        val conflictPairs = remember(task.id, tasks) {
            ConflictDetector.forTask(task, tasks)
        }
        TaskDetailDialog(
            task = task,
            project = project,
            projects = projects,
            conflicts = conflictPairs,
            weekStart = session.weekStart,
            onDismiss = { selectedTaskId = null },
            onSave = { updated -> vm.updateTask(updated); selectedTaskId = null },
            onComplete = { done -> vm.completeTask(task.id, done) },
            onDelete = { vm.deleteTask(task.id); selectedTaskId = null },
        )
    } else if (selectedTaskId != null) {
        LaunchedEffect(selectedTaskId) { selectedTaskId = null }
    }

    if (quickAddOpen) {
        val defaultProject = when (filter) {
            is TaskFilter.Project -> (filter as TaskFilter.Project).id
            else -> projects.firstOrNull { it.isInbox }?.id ?: session.defaultProjectId
        }
        QuickAddSheet(
            projects = projects,
            defaultProjectId = defaultProject,
            initialProjectId = if (tab == MainTab.TASKS) (filter as? TaskFilter.Project)?.id else null,
            initialDate = quickAddDate,
            initialTags = (filter as? TaskFilter.Tag)?.name.orEmpty(),
            weekStart = session.weekStart,
            onDismiss = { quickAddOpen = false; quickAddDate = null },
            onAdd = { draft -> vm.addTask(draft) },
        )
    }
    if (showAddProject) {
        TextInputDialog(
            title = "新建清单",
            hint = "清单名称",
            onDismiss = { showAddProject = false },
            onConfirm = { name -> vm.addProject(name, "#4772FA") },
        )
    }
}

@Composable
private fun OneForDoneBottomBar(tab: MainTab, onTab: (MainTab) -> Unit) {
    Column {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, thickness = 0.7.dp)
        Box(
            modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface),
            contentAlignment = Alignment.Center,
        ) {
        NavigationBar(
            modifier = Modifier.widthIn(max = 640.dp),
            containerColor = MaterialTheme.colorScheme.surface,
            tonalElevation = 0.dp,
        ) {
            NavigationBarItem(
                selected = tab == MainTab.TASKS,
                onClick = { onTab(MainTab.TASKS) },
                icon = { Icon(Icons.Outlined.Checklist, null) },
                label = { Text("任务", fontSize = 11.sp) },
                colors = bottomColors(),
            )
            NavigationBarItem(
                selected = tab == MainTab.CALENDAR,
                onClick = { onTab(MainTab.CALENDAR) },
                icon = { Icon(Icons.Outlined.CalendarMonth, null) },
                label = { Text("日历", fontSize = 11.sp) },
                colors = bottomColors(),
            )
            NavigationBarItem(
                selected = tab == MainTab.FOCUS,
                onClick = { onTab(MainTab.FOCUS) },
                icon = { Icon(Icons.Outlined.Timer, null) },
                label = { Text("专注", fontSize = 11.sp) },
                colors = bottomColors(),
            )
            NavigationBarItem(
                selected = tab == MainTab.HABITS,
                onClick = { onTab(MainTab.HABITS) },
                icon = { Icon(Icons.Outlined.CheckCircle, null) },
                label = { Text("习惯", fontSize = 11.sp) },
                colors = bottomColors(),
            )
        }
        }
    }
}

@Composable
private fun bottomColors() = NavigationBarItemDefaults.colors(
    selectedIconColor = MaterialTheme.colorScheme.primary,
    selectedTextColor = MaterialTheme.colorScheme.primary,
    indicatorColor = MaterialTheme.colorScheme.primaryContainer,
    unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
)

@Composable
private fun DrawerContent(
    session: Session,
    tasks: List<local.onefordone.tasks.data.TaskEntity>,
    projects: List<ProjectEntity>,
    teams: List<local.onefordone.tasks.data.TeamDto>,
    activeFilter: TaskFilter?,
    activeTab: MainTab,
    syncing: Boolean,
    onClose: () -> Unit,
    onFilter: (TaskFilter) -> Unit,
    onTab: (MainTab) -> Unit,
    onOverlay: (Overlay) -> Unit,
    onAddProject: () -> Unit,
) {
    val today = DateUtils.today()
    val counts = remember(tasks) {
        mapOf(
            "today" to tasks.count { !it.completed && DateUtils.date(it.dueDate)?.let { d -> !d.isAfter(today) } == true },
            "recent" to tasks.count {
                !it.completed && DateUtils.date(it.dueDate)?.let { d -> !d.isBefore(today) && !d.isAfter(today.plusDays(7)) } == true
            },
            "all" to tasks.count { !it.completed },
            "completed" to tasks.count { it.completed },
        )
    }
    val inbox = projects.firstOrNull { it.isInbox }
    val regularProjects = projects.filter { !it.isInbox && it.teamId == null }
    val activeTag = (activeFilter as? TaskFilter.Tag)?.name
    val tagCounts = remember(tasks) {
        tasks.filter { !it.completed }
            .flatMap { SyncMapper.tags(it) }
            .filter { it.isNotBlank() }
            .groupingBy { it }
            .eachCount()
            .entries
            .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
    }

    ModalDrawerSheet(
        drawerContainerColor = MaterialTheme.colorScheme.background,
        modifier = Modifier.width(310.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 18.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Avatar(session.displayName.takeIf { it.isNotBlank() } ?: if (session.loggedIn) session.username else "离", 44, onClose)
                Spacer(Modifier.width(11.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        session.displayName.takeIf { it.isNotBlank() } ?: if (session.loggedIn) session.username else "离线用户",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        when {
                            !session.loggedIn -> "离线模式 · 本机保存"
                            syncing -> "正在同步…"
                            !session.lastSyncError.isNullOrBlank() -> session.lastSyncError
                            session.lastSyncAt > 0 -> "已同步 · ${timeLabel(session.lastSyncAt)}"
                            else -> "等待首次同步"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = if (!session.lastSyncError.isNullOrBlank()) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                IconButton(onClick = { onOverlay(Overlay.Settings); onClose() }) {
                    Icon(Icons.Outlined.Settings, "设置", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            DrawerRow(Icons.Outlined.Today, "今天", counts["today"], activeFilter is TaskFilter.Today && activeTab == MainTab.TASKS) {
                onFilter(TaskFilter.Today); onClose()
            }
            DrawerRow(Icons.Outlined.DateRange, "最近 7 天", counts["recent"], activeFilter is TaskFilter.Recent) {
                onFilter(TaskFilter.Recent); onClose()
            }
            DrawerRow(Icons.Outlined.TaskAlt, "所有任务", counts["all"], activeFilter is TaskFilter.All) {
                onFilter(TaskFilter.All); onClose()
            }
            DrawerRow(Icons.Outlined.CheckCircle, "已完成", counts["completed"], activeFilter is TaskFilter.Completed) {
                onFilter(TaskFilter.Completed); onClose()
            }
            DrawerRow(Icons.Outlined.Search, "搜索", null, false) { onOverlay(Overlay.Search); onClose() }
            Spacer(Modifier.height(10.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(horizontal = 18.dp), thickness = 0.7.dp)
            Spacer(Modifier.height(10.dp))
            if (inbox != null) {
                DrawerRow(
                    Icons.Outlined.Inbox,
                    "收集箱",
                    tasks.count { !it.completed && it.projectId == inbox.id },
                    activeFilter is TaskFilter.Project && (activeFilter as TaskFilter.Project).id == inbox.id,
                ) { onFilter(TaskFilter.Project(inbox.id)); onClose() }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 10.dp, bottom = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("清单", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { onAddProject(); onClose() }, modifier = Modifier.size(26.dp)) {
                    Icon(Icons.Filled.Add, "新建清单", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
                }
            }
            regularProjects.forEach { project ->
                DrawerProjectRow(
                    project = project,
                    count = tasks.count { !it.completed && it.projectId == project.id },
                    selected = activeFilter is TaskFilter.Project && (activeFilter as TaskFilter.Project).id == project.id,
                ) { onFilter(TaskFilter.Project(project.id)); onClose() }
            }
            if (tagCounts.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(horizontal = 18.dp), thickness = 0.7.dp)
                Spacer(Modifier.height(10.dp))
                Text(
                    "标签",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.fillMaxWidth().padding(start = 20.dp, bottom = 2.dp),
                )
                tagCounts.forEach { (tag, count) ->
                    DrawerRow(Icons.Outlined.Label, "#$tag", count, activeTag == tag) {
                        onFilter(TaskFilter.Tag(tag)); onClose()
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(horizontal = 18.dp), thickness = 0.7.dp)
            Spacer(Modifier.height(10.dp))
            if (session.loggedIn) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 20.dp, top = 3.dp, end = 12.dp, bottom = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("团队", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = { onOverlay(Overlay.Teams); onClose() }, modifier = Modifier.size(26.dp)) {
                        Icon(Icons.Filled.Add, "团队中心", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
                    }
                }
                if (teams.isEmpty()) {
                    Text(
                        "创建或加入一个团队",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 7.dp),
                    )
                }
                teams.forEach { team ->
                    val teamProject = projects.firstOrNull { it.id == team.projectId }
                    DrawerProjectRow(
                        project = ProjectEntity(
                            id = team.projectId,
                            name = team.name,
                            color = team.color,
                            icon = "team",
                            teamId = team.id,
                            teamRole = team.role,
                            teamCanManage = team.canManageTeam,
                            teamMemberCount = team.memberCount,
                        ),
                        count = tasks.count { !it.completed && it.projectId == team.projectId },
                        selected = activeFilter is TaskFilter.Project && (activeFilter as TaskFilter.Project).id == team.projectId,
                        icon = Icons.Outlined.Groups,
                    ) {
                        if (teamProject != null) onFilter(TaskFilter.Project(team.projectId))
                        else { onOverlay(Overlay.Teams); onClose() }
                        onClose()
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(horizontal = 18.dp), thickness = 0.7.dp)
            Spacer(Modifier.height(10.dp))
            Text(
                "更多",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.fillMaxWidth().padding(start = 20.dp, bottom = 2.dp),
            )
            DrawerRow(Icons.Outlined.HourglassEmpty, "倒数日", null, false) { onOverlay(Overlay.Countdown); onClose() }
            DrawerRow(Icons.Outlined.GridView, "艾森豪威尔矩阵", null, false) { onOverlay(Overlay.Matrix); onClose() }
            DrawerRow(Icons.Outlined.AutoAwesome, "AI 助手", null, false) { onOverlay(Overlay.AI); onClose() }
            DrawerRow(Icons.Outlined.Settings, "设置", null, false) { onOverlay(Overlay.Settings); onClose() }
        }
    }
}

@Composable
private fun DrawerRow(
    icon: ImageVector,
    label: String,
    count: Int?,
    selected: Boolean,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 1.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(19.dp))
        Spacer(Modifier.width(12.dp))
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            fontWeight = if (selected) FontWeight.Medium else FontWeight.Normal,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (count != null && count > 0) {
            Text(count.toString(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun DrawerProjectRow(
    project: ProjectEntity,
    count: Int,
    selected: Boolean,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 1.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent)
            .combinedClickable(onClick = onClick, onLongClick = null)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = projectColor(project.color), modifier = Modifier.size(19.dp))
        } else {
            Box(Modifier.size(9.dp).clip(CircleShape).background(projectColor(project.color)))
        }
        Spacer(Modifier.width(12.dp))
        Text(
            project.name,
            style = MaterialTheme.typography.bodyMedium,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (count > 0) {
            Text(count.toString(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

private fun timeLabel(at: Long): String {
    if (at <= 0) return ""
    val now = System.currentTimeMillis()
    val sameDay = SimpleDateFormat("yyyyMMdd", Locale.CHINA).format(Date(at)) ==
        SimpleDateFormat("yyyyMMdd", Locale.CHINA).format(Date(now))
    val fmt = SimpleDateFormat(if (sameDay) "HH:mm" else "M月d日 HH:mm", Locale.CHINA)
    return fmt.format(Date(at))
}
