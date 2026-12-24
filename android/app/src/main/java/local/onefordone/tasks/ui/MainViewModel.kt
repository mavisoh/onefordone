package local.onefordone.tasks.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import local.onefordone.tasks.OneForDoneApp
import local.onefordone.tasks.data.AiMessage
import local.onefordone.tasks.data.AiProposal
import local.onefordone.tasks.data.CountdownEntity
import local.onefordone.tasks.data.FocusSessionEntity
import local.onefordone.tasks.data.HabitEntity
import local.onefordone.tasks.data.ProjectEntity
import local.onefordone.tasks.data.RepeatRule
import local.onefordone.tasks.data.Session
import local.onefordone.tasks.data.Subtask
import local.onefordone.tasks.data.TaskDraft
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.data.TeamDetailDto
import local.onefordone.tasks.data.TeamDto
import local.onefordone.tasks.data.TeamInviteDto
import local.onefordone.tasks.util.DateUtils
import local.onefordone.tasks.util.SmartParser
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth

enum class MainTab { TASKS, CALENDAR, FOCUS, HABITS }

sealed interface TaskFilter {
    data object Today : TaskFilter
    data object Recent : TaskFilter
    data object All : TaskFilter
    data object Completed : TaskFilter
    data class Project(val id: String) : TaskFilter
    data class Tag(val name: String) : TaskFilter
}

enum class FocusMode { POMODORO, STOPWATCH }

data class FocusUiState(
    val mode: FocusMode = FocusMode.POMODORO,
    val running: Boolean = false,
    val remainingSeconds: Int = 25 * 60,
    val elapsedSeconds: Int = 0,
    val lengthMinutes: Int = 25,
    val taskId: String? = null,
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as OneForDoneApp
    private val repo = app.container.repository

    val session: StateFlow<Session?> = repo.session.stateIn(viewModelScope, SharingStarted.Eagerly, null)
    val tasks = repo.tasks.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val projects = repo.projects.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val tags = repo.tags.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val habits = repo.habits.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val countdowns = repo.countdowns.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val focusSessions = repo.focusSessions.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())
    val syncing = repo.syncEngine.syncing

    private val _messages = MutableSharedFlow<String>(extraBufferCapacity = 12)
    val messages = _messages.asSharedFlow()

    private val _authVisible = MutableStateFlow(false)
    val authVisible = _authVisible.asStateFlow()
    private val _authBusy = MutableStateFlow(false)
    val authBusy = _authBusy.asStateFlow()
    private val _authError = MutableStateFlow("")
    val authError = _authError.asStateFlow()

    private val _calendarMonth = MutableStateFlow(YearMonth.now())
    val calendarMonth = _calendarMonth.asStateFlow()
    private val _selectedDate = MutableStateFlow(LocalDate.now())
    val selectedDate = _selectedDate.asStateFlow()

    private val _focus = MutableStateFlow(FocusUiState())
    val focus = _focus.asStateFlow()
    private var focusJob: Job? = null
    private var focusStartedAt: LocalTime? = null

    private val _teams = MutableStateFlow<List<TeamDto>>(emptyList())
    val teams = _teams.asStateFlow()
    private val _teamsLoading = MutableStateFlow(false)
    val teamsLoading = _teamsLoading.asStateFlow()
    private val _teamDetail = MutableStateFlow<TeamDetailDto?>(null)
    val teamDetail = _teamDetail.asStateFlow()

    private val _aiMessages = MutableStateFlow(
        listOf(
            AiMessage(
                role = "assistant",
                text = "你好，我可以帮你查看今天的安排、搜索任务，或者创建新的任务和清单。涉及新增、修改、删除的操作，我都会先给你一张确认卡片。",
            ),
        ),
    )
    val aiMessages = _aiMessages.asStateFlow()
    private val _aiSending = MutableStateFlow(false)
    val aiSending = _aiSending.asStateFlow()

    fun showMessage(text: String) {
        if (text.isBlank()) return
        viewModelScope.launch { _messages.emit(text) }
    }

    /* ------------------------------- account ------------------------------ */

    fun showLogin() {
        _authError.value = ""
        _authVisible.value = true
    }

    fun hideLogin() {
        _authVisible.value = false
    }

    fun enterOffline() {
        viewModelScope.launch {
            repo.markOnboarded()
            repo.enterOffline()
            _authVisible.value = false
        }
    }

    fun signIn(server: String, username: String, password: String) {
        if (_authBusy.value) return
        viewModelScope.launch {
            _authBusy.value = true
            _authError.value = ""
            try {
                repo.signIn(server, username, password)
                _authVisible.value = false
                showMessage("登录成功，正在同步")
            } catch (err: Exception) {
                _authError.value = err.message ?: "登录失败"
            } finally {
                _authBusy.value = false
            }
        }
    }

    fun signUp(server: String, username: String, password: String, email: String) {
        if (_authBusy.value) return
        viewModelScope.launch {
            _authBusy.value = true
            _authError.value = ""
            try {
                repo.signUp(server, username, password, email)
                _authVisible.value = false
                showMessage("账号已创建，正在同步")
            } catch (err: Exception) {
                _authError.value = err.message ?: "注册失败"
            } finally {
                _authBusy.value = false
            }
        }
    }

    fun signOut() {
        viewModelScope.launch {
            repo.signOut()
            _teams.value = emptyList()
            _teamDetail.value = null
            _authVisible.value = true
            showMessage("已退出账号，本地数据仍然保留")
        }
    }

    fun syncNow(manual: Boolean = true) {
        viewModelScope.launch {
            val outcome = repo.syncNow(initial = false)
            if (outcome.ok) loadTeams()
            if (manual || !outcome.ok) showMessage(outcome.message)
        }
    }

    fun setTheme(mode: String) {
        viewModelScope.launch { repo.setTheme(mode) }
    }

    fun setWeekStart(value: Int) {
        viewModelScope.launch { repo.setWeekStart(value) }
    }

    fun setNotifications(value: Boolean) {
        viewModelScope.launch { repo.setNotifications(value) }
    }

    fun setDefaultProject(id: String) {
        viewModelScope.launch { repo.setDefaultProject(id) }
    }

    /* -------------------------------- tasks ------------------------------- */

    fun addTask(draft: TaskDraft) {
        val project = projects.value.firstOrNull { it.id == draft.projectId }
        if (project?.teamId != null && !project.teamCanManage) {
            showMessage("普通成员不能添加团队任务")
            return
        }
        viewModelScope.launch {
            repo.addTask(draft)
            showMessage("已添加任务")
        }
    }

    fun quickAdd(raw: String, projectId: String, forcedDate: String? = null) {
        val parsed = SmartParser.parse(raw)
        if (parsed.title.isBlank()) return
        val tags = parsed.tags
        val repeat = parsed.repeat?.let { freq -> RepeatRule(freq = freq) }
        val (dueDate, dueTime) = if (forcedDate != null) {
            forcedDate to null
        } else {
            parsed.dueDate to parsed.dueTime
        }
        addTask(
            TaskDraft(
                title = parsed.title,
                projectId = projectId,
                dueDate = dueDate,
                dueTime = dueTime,
                allDay = dueTime == null,
                priority = parsed.priority,
                tags = tags,
                repeat = repeat,
            ),
        )
    }

    fun updateTask(task: TaskEntity) {
        val project = projects.value.firstOrNull { it.id == task.projectId }
        if (project?.teamId != null && !project.teamCanManage) {
            showMessage("普通成员不能修改团队任务")
            return
        }
        viewModelScope.launch {
            repo.updateTask(task)
            showMessage("已保存")
        }
    }

    fun completeTask(id: String, done: Boolean) {
        viewModelScope.launch { repo.setCompleted(id, done) }
    }

    fun deleteTask(id: String) {
        val task = tasks.value.firstOrNull { it.id == id }
        val project = task?.let { t -> projects.value.firstOrNull { it.id == t.projectId } }
        if (project?.teamId != null && !project.teamCanManage) {
            showMessage("普通成员不能删除团队任务")
            return
        }
        viewModelScope.launch {
            repo.deleteTask(id)
            showMessage("已移入回收站")
        }
    }

    fun postponeTask(id: String, days: Int) {
        viewModelScope.launch {
            val task = repo.task(id) ?: return@launch
            val project = projects.value.firstOrNull { it.id == task.projectId }
            if (project?.teamId != null && !project.teamCanManage) {
                showMessage("普通成员不能修改团队任务的时间")
                return@launch
            }
            val due = DateUtils.date(task.dueDate) ?: DateUtils.today()
            repo.updateTask(task.copy(dueDate = due.plusDays(days.toLong()).toString()))
            showMessage(if (days == 1) "已推迟到明天" else "已推迟 $days 天")
        }
    }

    fun addProject(name: String, color: String) {
        viewModelScope.launch {
            repo.addProject(name, color)
            showMessage("已创建清单")
        }
    }

    fun renameProject(project: ProjectEntity, name: String) {
        viewModelScope.launch { repo.updateProject(project.copy(name = name.trim().ifBlank { project.name })) }
    }

    fun deleteProject(project: ProjectEntity) {
        viewModelScope.launch {
            repo.deleteProject(project)
            showMessage("清单已删除，任务已移动到收集箱")
        }
    }

    fun saveTag(name: String) {
        viewModelScope.launch { repo.saveTag(name) }
    }

    fun addHabit(name: String, icon: String, color: String) {
        viewModelScope.launch {
            repo.addHabit(name, icon, color)
            showMessage("已添加习惯")
        }
    }

    fun toggleHabit(id: String, date: String = DateUtils.todayKey()) {
        viewModelScope.launch { repo.toggleHabit(id, date) }
    }

    fun updateHabit(id: String, name: String, icon: String, color: String) {
        viewModelScope.launch {
            repo.updateHabit(id, name, icon, color)
            showMessage("习惯已更新")
        }
    }

    fun deleteHabit(id: String) {
        viewModelScope.launch {
            repo.deleteHabit(id)
            showMessage("习惯已删除")
        }
    }

    fun addCountdown(name: String, date: String, color: String, repeat: String = "") {
        viewModelScope.launch {
            if (name.isBlank()) return@launch
            repo.addCountdown(name, date, color, repeat)
            showMessage("已添加倒数日")
        }
    }

    fun updateCountdown(id: String, name: String, date: String, color: String, repeat: String = "") {
        viewModelScope.launch {
            repo.updateCountdown(id, name, date, color, repeat)
            showMessage("倒数日已更新")
        }
    }

    fun deleteCountdown(id: String) {
        viewModelScope.launch { repo.deleteCountdown(id) }
    }

    /* ------------------------------- calendar ----------------------------- */

    fun previousMonth() {
        _calendarMonth.update { it.minusMonths(1) }
    }

    fun nextMonth() {
        _calendarMonth.update { it.plusMonths(1) }
    }

    fun selectDate(date: LocalDate) {
        _selectedDate.value = date
        _calendarMonth.value = YearMonth.from(date)
    }

    fun goToday() {
        _selectedDate.value = LocalDate.now()
        _calendarMonth.value = YearMonth.now()
    }

    /* -------------------------------- focus ------------------------------- */

    fun setFocusMode(mode: FocusMode) {
        if (_focus.value.mode == mode) return
        focusJob?.cancel()
        _focus.value = FocusUiState(
            mode = mode,
            remainingSeconds = _focus.value.lengthMinutes * 60,
            elapsedSeconds = 0,
            lengthMinutes = _focus.value.lengthMinutes,
            taskId = _focus.value.taskId,
        )
        focusStartedAt = null
    }

    fun setPomodoroLength(minutes: Int) {
        focusJob?.cancel()
        _focus.value = _focus.value.copy(
            mode = FocusMode.POMODORO,
            running = false,
            lengthMinutes = minutes,
            remainingSeconds = minutes * 60,
            elapsedSeconds = 0,
        )
        focusStartedAt = null
    }

    fun selectFocusTask(taskId: String?) {
        _focus.update { it.copy(taskId = taskId) }
    }

    fun toggleFocus() {
        val state = _focus.value
        if (state.running) {
            pauseFocus()
        } else {
            startFocus()
        }
    }

    private fun startFocus() {
        if (_focus.value.running) return
        if (focusStartedAt == null) focusStartedAt = LocalTime.now()
        if (_focus.value.mode == FocusMode.POMODORO && _focus.value.remainingSeconds <= 0) {
            _focus.value = _focus.value.copy(remainingSeconds = _focus.value.lengthMinutes * 60)
        }
        _focus.update { it.copy(running = true) }
        focusJob?.cancel()
        focusJob = viewModelScope.launch {
            while (isActive) {
                delay(1000)
                val current = _focus.value
                if (!current.running) break
                if (current.mode == FocusMode.POMODORO) {
                    val next = current.remainingSeconds - 1
                    if (next <= 0) {
                        _focus.value = current.copy(running = false, remainingSeconds = 0)
                        recordFocus(current.lengthMinutes)
                        focusStartedAt = null
                        showMessage("专注完成，休息一下")
                        break
                    } else {
                        _focus.value = current.copy(remainingSeconds = next)
                    }
                } else {
                    _focus.value = current.copy(elapsedSeconds = current.elapsedSeconds + 1)
                }
            }
        }
    }

    private fun pauseFocus() {
        focusJob?.cancel()
        _focus.update { it.copy(running = false) }
    }

    fun resetFocus() {
        focusJob?.cancel()
        focusStartedAt = null
        val state = _focus.value
        _focus.value = state.copy(
            running = false,
            remainingSeconds = if (state.mode == FocusMode.POMODORO) state.lengthMinutes * 60 else 0,
            elapsedSeconds = 0,
        )
    }

    fun finishFocus() {
        val state = _focus.value
        val hadSession = focusStartedAt != null
        val seconds = when (state.mode) {
            FocusMode.POMODORO -> state.lengthMinutes * 60 - state.remainingSeconds
            FocusMode.STOPWATCH -> state.elapsedSeconds
        }
        focusJob?.cancel()
        if (hadSession && seconds >= 60) recordFocus(seconds / 60)
        focusStartedAt = null
        _focus.value = state.copy(
            running = false,
            remainingSeconds = if (state.mode == FocusMode.POMODORO) state.lengthMinutes * 60 else 0,
            elapsedSeconds = 0,
        )
        showMessage("专注记录已保存")
    }

    private fun recordFocus(minutes: Int) {
        val state = _focus.value
        if (minutes <= 0) return
        val start = focusStartedAt ?: LocalTime.now()
        val end = LocalTime.now()
        viewModelScope.launch {
            repo.recordFocus(
                minutes = minutes,
                taskId = state.taskId,
                mode = if (state.mode == FocusMode.POMODORO) "countdown" else "stopwatch",
                start = start.toString().take(5),
                end = end.toString().take(5),
            )
        }
    }

    /* -------------------------------- teams ------------------------------- */

    fun loadTeams() {
        if (_teamsLoading.value) return
        viewModelScope.launch {
            _teamsLoading.value = true
            try {
                _teams.value = repo.teams()
            } catch (err: Exception) {
                showMessage(err.message ?: "读取团队失败")
            } finally {
                _teamsLoading.value = false
            }
        }
    }

    fun createTeam(name: String, color: String) {
        viewModelScope.launch {
            try {
                repo.createTeam(name, color)
                loadTeams()
                showMessage("团队已创建")
            } catch (err: Exception) {
                showMessage(err.message ?: "创建团队失败")
            }
        }
    }

    fun joinTeam(code: String) {
        viewModelScope.launch {
            try {
                repo.joinTeam(code)
                loadTeams()
                showMessage("已加入团队")
            } catch (err: Exception) {
                showMessage(err.message ?: "加入团队失败")
            }
        }
    }

    fun openTeamDetail(id: String) {
        viewModelScope.launch {
            try {
                _teamDetail.value = repo.teamDetail(id)
            } catch (err: Exception) {
                showMessage(err.message ?: "读取团队失败")
            }
        }
    }

    fun closeTeamDetail() {
        _teamDetail.value = null
    }

    fun refreshTeamDetail(id: String) {
        openTeamDetail(id)
    }

    fun createInvite(id: String, canManage: Boolean) {
        viewModelScope.launch {
            try {
                val invite = repo.createTeamInvite(id, canManage)
                _teamDetail.value = _teamDetail.value?.let { it.copy(invites = it.invites + invite) }
                showMessage("邀请码：${invite.code}")
            } catch (err: Exception) {
                showMessage(err.message ?: "生成邀请码失败")
            }
        }
    }

    fun addTeamMember(id: String, username: String, canManage: Boolean) {
        viewModelScope.launch {
            try {
                repo.addTeamMember(id, username.trim(), canManage)
                openTeamDetail(id)
                showMessage("成员已添加")
            } catch (err: Exception) {
                showMessage(err.message ?: "添加成员失败")
            }
        }
    }

    fun removeTeamMember(id: String, userId: String) {
        viewModelScope.launch {
            try {
                repo.removeTeamMember(id, userId)
                openTeamDetail(id)
            } catch (err: Exception) {
                showMessage(err.message ?: "移除成员失败")
            }
        }
    }

    fun setMemberCanManage(id: String, userId: String, canManage: Boolean) {
        viewModelScope.launch {
            try {
                repo.updateTeamMember(id, userId, canManage)
                openTeamDetail(id)
            } catch (err: Exception) {
                showMessage(err.message ?: "修改权限失败")
            }
        }
    }

    fun leaveTeam(id: String) {
        viewModelScope.launch {
            try {
                repo.leaveTeam(id)
                _teamDetail.value = null
                loadTeams()
                showMessage("已退出团队")
            } catch (err: Exception) {
                showMessage(err.message ?: "退出团队失败")
            }
        }
    }

    fun deleteTeam(id: String) {
        viewModelScope.launch {
            try {
                repo.deleteTeam(id)
                _teamDetail.value = null
                loadTeams()
                showMessage("团队已删除")
            } catch (err: Exception) {
                showMessage(err.message ?: "删除团队失败")
            }
        }
    }

    /* ---------------------------------- ai -------------------------------- */

    fun newAiChat() {
        if (_aiSending.value) return
        _aiMessages.value = listOf(
            AiMessage(
                role = "assistant",
                text = "你好，我可以帮你查看今天的安排、搜索任务，或者创建新的任务和清单。涉及新增、修改、删除的操作，我都会先给你一张确认卡片。",
            ),
        )
    }

    fun sendAi(message: String) {
        val text = message.trim()
        if (text.isBlank() || _aiSending.value) return
        _aiMessages.update { it + AiMessage("user", text) }
        viewModelScope.launch {
            _aiSending.value = true
            try {
                val reply = repo.aiChat(text)
                _aiMessages.update { it + reply }
            } catch (err: Exception) {
                _aiMessages.update {
                    it + AiMessage(role = "assistant", text = err.message ?: "AI 暂时不可用", error = true)
                }
            } finally {
                _aiSending.value = false
            }
        }
    }

    fun executeProposal(messageIndex: Int) {
        val message = _aiMessages.value.getOrNull(messageIndex) ?: return
        val proposal = message.proposal ?: return
        if (proposal.status != "pending") return
        viewModelScope.launch {
            try {
                updateProposalStatus(messageIndex, "executing")
                repo.aiExecute(proposal.id)
                updateProposalStatus(messageIndex, "executed")
                showMessage("操作已执行")
            } catch (err: Exception) {
                updateProposalStatus(messageIndex, "failed", err.message.orEmpty())
                showMessage(err.message ?: "执行失败")
            }
        }
    }

    fun cancelProposal(messageIndex: Int) {
        val message = _aiMessages.value.getOrNull(messageIndex) ?: return
        val proposal = message.proposal ?: return
        if (proposal.status != "pending") return
        viewModelScope.launch {
            try {
                repo.aiCancel(proposal.id)
                updateProposalStatus(messageIndex, "cancelled")
            } catch (err: Exception) {
                showMessage(err.message ?: "取消失败")
            }
        }
    }

    private fun updateProposalStatus(index: Int, status: String, result: String = "") {
        _aiMessages.update { list ->
            list.mapIndexed { i, msg ->
                if (i != index || msg.proposal == null) msg
                else msg.copy(proposal = msg.proposal.copy(status = status, result = result))
            }
        }
    }

    fun addSubtaskToDraft(subtasks: List<Subtask>): List<Subtask> = subtasks

    fun todayFocusMinutes(): Int = focusSessions.value.filter { it.date == DateUtils.todayKey() }.sumOf { it.minutes }

    fun focusMinutesForDate(date: String): Int = focusSessions.value.filter { it.date == date }.sumOf { it.minutes }

    fun focusSessionsFor(date: String): List<FocusSessionEntity> = focusSessions.value.filter { it.date == date }

    fun habitDone(habit: HabitEntity, date: String): Boolean = local.onefordone.tasks.data.SyncMapper.habitLog(habit).contains(date)

    fun countdownList(): List<CountdownEntity> = countdowns.value

    fun taskById(id: String): TaskEntity? = tasks.value.firstOrNull { it.id == id }

    fun projectById(id: String): ProjectEntity? = projects.value.firstOrNull { it.id == id }

    fun teamForProject(projectId: String): TeamDto? = teams.value.firstOrNull { it.projectId == projectId }
}
