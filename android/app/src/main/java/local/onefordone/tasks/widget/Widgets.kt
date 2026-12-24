package local.onefordone.tasks.widget

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import local.onefordone.tasks.OneForDoneApp
import local.onefordone.tasks.MainActivity
import local.onefordone.tasks.R
import local.onefordone.tasks.data.CountdownEntity
import local.onefordone.tasks.data.HabitEntity
import local.onefordone.tasks.data.SyncMapper
import local.onefordone.tasks.data.TaskEntity
import local.onefordone.tasks.util.DateUtils
import java.time.LocalDate
import java.time.YearMonth

object WidgetColors {
    val bg = ColorProvider(Color(0xFFF5F6F8), Color(0xFF1B1B1E))
    val card = ColorProvider(Color(0xFFFFFFFF), Color(0xFF26262B))
    val text = ColorProvider(Color(0xFF1B1D22), Color(0xFFF2F3F5))
    val muted = ColorProvider(Color(0xFF8A8F99), Color(0xFF9BA0AA))
    val accent = ColorProvider(Color(0xFF4772FA), Color(0xFF7294FF))
    val line = ColorProvider(Color(0xFFE8EAEE), Color(0xFF34343A))
    val red = ColorProvider(Color(0xFFE13E39), Color(0xFFFF7B75))
    val green = ColorProvider(Color(0xFF00A987), Color(0xFF42D3B4))
    val outline = ColorProvider(Color(0xFFB9BEC8), Color(0xFF5A5A63))
}

private fun taskKey(id: String) = actionParametersOf(TaskAction.taskIdKey to id)
private fun habitKey(id: String) = actionParametersOf(HabitAction.habitIdKey to id)

@Composable
private fun CheckCircle(checked: Boolean, onClick: androidx.glance.action.Action, size: Int = 20) {
    Box(
        modifier = GlanceModifier
            .size(size.dp)
            .cornerRadius((size / 2).dp)
            .background(
                if (checked) WidgetColors.accent else WidgetColors.card
            )
            .clickable(onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (checked) {
            Text(
                text = "✓",
                style = TextStyle(
                    color = ColorProvider(Color.White, Color.White),
                    fontSize = (size * 0.62f).sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
        } else {
            Text(
                text = "○",
                style = TextStyle(
                    color = WidgetColors.outline,
                    fontSize = (size * 0.8f).sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
        }
    }
}

@Composable
private fun WidgetHeader(context: Context, title: String, subtitle: String, showAdd: Boolean = true) {
    Row(
        modifier = GlanceModifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                text = title,
                style = TextStyle(color = WidgetColors.text, fontSize = 17.sp, fontWeight = FontWeight.Bold),
                maxLines = 1
            )
            if (subtitle.isNotBlank()) {
                Spacer(GlanceModifier.height(2.dp))
                Text(
                    text = subtitle,
                    style = TextStyle(color = WidgetColors.muted, fontSize = 11.sp),
                    maxLines = 1
                )
            }
        }
        if (showAdd) {
            Box(
                modifier = GlanceModifier
                    .size(30.dp)
                    .cornerRadius(15.dp)
                    .background(WidgetColors.accent)
                    .clickable(
                        actionStartActivity(
                            Intent(context, MainActivity::class.java)
                                .putExtra(MainActivity.EXTRA_QUICK_ADD, true)
                        )
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "+",
                    style = TextStyle(color = ColorProvider(Color.White, Color.White), fontSize = 20.sp, fontWeight = FontWeight.Medium),
                )
            }
        }
    }
}

@Composable
private fun TodayTaskRow(task: TaskEntity, projectName: String?) {
    val overdue = DateUtils.isOverdue(task.dueDate, task.dueTime, task.isAllDay)
    val meta = task.dueTime?.takeIf { it.isNotBlank() }
        ?: if (overdue) "已过期" else projectName?.takeIf { it.isNotBlank() }
    Row(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CheckCircle(checked = false, onClick = actionRunCallback<TaskAction>(taskKey(task.id)))
        Spacer(GlanceModifier.width(10.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                text = task.title,
                style = TextStyle(
                    color = WidgetColors.text,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
                maxLines = 1
            )
            if (meta != null) {
                Spacer(GlanceModifier.height(1.dp))
                Text(
                    text = meta,
                    style = TextStyle(
                        color = if (overdue) WidgetColors.red else WidgetColors.muted,
                        fontSize = 10.sp,
                    ),
                    maxLines = 1,
                )
            }
        }
    }
}

abstract class BaseTodayWidget(private val compact: Boolean) : GlanceAppWidget() {
    override val sizeMode: SizeMode = if (compact) {
        SizeMode.Responsive(setOf(DpSize(250.dp, 110.dp), DpSize(300.dp, 150.dp), DpSize(360.dp, 180.dp)))
    } else {
        SizeMode.Responsive(setOf(DpSize(250.dp, 250.dp), DpSize(300.dp, 300.dp), DpSize(360.dp, 360.dp)))
    }

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as OneForDoneApp
        val today = DateUtils.todayKey()
        val tasks = app.container.db.taskDao().active()
            .filter { !it.completed && it.dueDate != null && it.dueDate <= today }
            .sortedWith(compareBy<TaskEntity>({ !it.isOverdueToday() }, { it.dueTime ?: "99:99" }, { it.sortOrder }))
        val projectNames = app.container.db.projectDao().active().associate { it.id to it.name }
        provideContent {
            WidgetSurface {
                WidgetHeader(
                    context = context,
                    title = "今天",
                    subtitle = "${DateUtils.longDate()} · 待办 ${tasks.size}",
                )
                Spacer(GlanceModifier.height(8.dp))
                if (tasks.isEmpty()) {
                    EmptyText(context.getString(R.string.widget_empty_today))
                } else if (compact) {
                    tasks.take(3).forEach { TodayTaskRow(it, projectNames[it.projectId]) }
                } else {
                    LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                        items(tasks) { task ->
                            TodayTaskRow(task, projectNames[task.projectId])
                        }
                    }
                }
            }
        }
    }

    private fun TaskEntity.isOverdueToday(): Boolean {
        val date = DateUtils.date(dueDate) ?: return false
        return date.isBefore(DateUtils.today()) || (date == DateUtils.today() && DateUtils.isOverdue(dueDate, dueTime, isAllDay))
    }
}

@Composable
private fun WidgetSurface(content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(20.dp)
            .background(WidgetColors.bg)
            .padding(14.dp),
    ) {
        content()
    }
}

@Composable
private fun EmptyText(text: String) {
    Box(modifier = GlanceModifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text(
            text = text,
            style = TextStyle(color = WidgetColors.muted, fontSize = 12.sp),
        )
    }
}

class TodayWidget : BaseTodayWidget(compact = false)
class TodayCompactWidget : BaseTodayWidget(compact = true)

class TodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayWidget()
}

class TodayCompactWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayCompactWidget()
}

class TaskAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[taskIdKey] ?: return
        val app = context.applicationContext as OneForDoneApp
        val task = app.container.db.taskDao().get(id) ?: return
        app.container.repository.setCompleted(id, !task.completed)
        WidgetUpdater.updateAll(context)
    }

    companion object {
        val taskIdKey = ActionParameters.Key<String>("task_id")
    }
}

/* ------------------------------- month -------------------------------- */

private const val PREFS = "onefordone_widget_state"
private const val KEY_MONTH_OFFSET = "month_offset"

class MonthWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as OneForDoneApp
        val weekStart = app.container.prefs.current().weekStart
        val offset = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_MONTH_OFFSET, 0)
        val month = YearMonth.now().plusMonths(offset.toLong())
        val monthTasks = app.container.db.taskDao().active()
            .filter { DateUtils.date(it.dueDate)?.let { d -> d.year == month.year && d.monthValue == month.monthValue } == true }
        val marked = monthTasks.groupBy { DateUtils.date(it.dueDate) }.mapValues { it.value.size }
        val grid = DateUtils.monthGrid(month.year, month.monthValue, weekStart)
        provideContent {
            WidgetSurface {
                Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    MonthArrow("‹", -1)
                    Text(
                        text = "${month.year}年${month.monthValue}月",
                        modifier = GlanceModifier.defaultWeight(),
                        style = TextStyle(color = WidgetColors.text, fontSize = 16.sp, fontWeight = FontWeight.Bold),
                    )
                    MonthArrow("›", 1)
                }
                Spacer(GlanceModifier.height(8.dp))
                Row(modifier = GlanceModifier.fillMaxWidth()) {
                    DateUtils.weekdayHeaders(weekStart).forEach { label ->
                        Box(
                            modifier = GlanceModifier.defaultWeight(),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = TextStyle(
                                    color = WidgetColors.muted,
                                    fontSize = 10.sp,
                                    textAlign = TextAlign.Center,
                                ),
                            )
                        }
                    }
                }
                Spacer(GlanceModifier.height(4.dp))
                grid.chunked(7).forEach { week ->
                    Row(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
                        week.forEach { day ->
                            Box(
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (day != null) {
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Box(
                                            modifier = GlanceModifier
                                                .size(22.dp)
                                                .cornerRadius(11.dp)
                                                .background(if (day == LocalDate.now()) WidgetColors.accent else ColorProvider(Color.Transparent, Color.Transparent))
                                                .clickable(actionStartActivity(Intent(context, MainActivity::class.java))),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = day.dayOfMonth.toString(),
                                                style = TextStyle(
                                                    color = if (day == LocalDate.now()) ColorProvider(Color.White, Color.White) else WidgetColors.text,
                                                    fontSize = 10.sp,
                                                ),
                                            )
                                        }
                                        if (marked[day] != null) {
                                            Box(
                                                modifier = GlanceModifier
                                                    .size(3.dp)
                                                    .cornerRadius(1.5.dp)
                                                    .background(WidgetColors.accent),
                                            ) {}
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun MonthArrow(text: String, delta: Int) {
        Box(
            modifier = GlanceModifier
                .size(26.dp)
                .cornerRadius(13.dp)
                .background(WidgetColors.card)
                .clickable(actionRunCallback<MonthAction>(actionParametersOf(MonthAction.deltaKey to delta))),
            contentAlignment = Alignment.Center,
        ) {
            Text(text = text, style = TextStyle(color = WidgetColors.text, fontSize = 16.sp, fontWeight = FontWeight.Bold))
        }
    }
}

class MonthAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val delta = parameters[deltaKey] ?: 0
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val next = (prefs.getInt(KEY_MONTH_OFFSET, 0) + delta).coerceIn(-120, 120)
        prefs.edit().putInt(KEY_MONTH_OFFSET, next).apply()
        MonthWidget().updateAll(context)
    }

    companion object {
        val deltaKey = ActionParameters.Key<Int>("month_delta")
    }
}

class MonthWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = MonthWidget()
}

/* ----------------------------- countdown ------------------------------ */

class CountdownWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as OneForDoneApp
        val all = app.container.db.countdownDao().active()
        val nearest = all.filter { DateUtils.daysUntil(it.date) != null }
            .sortedBy { kotlin.math.abs(DateUtils.daysUntil(it.date) ?: Long.MAX_VALUE) }
            .take(2)
        provideContent {
            WidgetSurface {
                WidgetHeader(context, "倒数日", "最近的纪念日", showAdd = false)
                Spacer(GlanceModifier.height(10.dp))
                if (nearest.isEmpty()) {
                    EmptyText(context.getString(R.string.widget_empty_countdown))
                } else {
                    nearest.forEach { CountdownRow(it) }
                }
            }
        }
    }

    @Composable
    private fun CountdownRow(item: CountdownEntity) {
        val days = DateUtils.daysUntil(item.date)
        Row(
            modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    text = item.name,
                    style = TextStyle(color = WidgetColors.text, fontSize = 13.sp, fontWeight = FontWeight.Medium),
                    maxLines = 1
                )
                Text(text = item.date, style = TextStyle(color = WidgetColors.muted, fontSize = 10.sp))
            }
            Text(
                text = when {
                    days == null -> "—"
                    days == 0L -> "今天"
                    days > 0 -> "还有 ${days} 天"
                    else -> "${-days} 天前"
                },
                style = TextStyle(color = WidgetColors.accent, fontSize = 13.sp, fontWeight = FontWeight.Bold),
            )
        }
    }
}

class CountdownWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CountdownWidget()
}

/* ------------------------------- habit -------------------------------- */

class HabitWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as OneForDoneApp
        val habits = app.container.db.habitDao().active().take(4)
        val today = DateUtils.todayKey()
        provideContent {
            WidgetSurface {
                WidgetHeader(context, "今日习惯", "${habits.count { today in SyncMapper.habitLog(it) }} / ${habits.size} 已完成", showAdd = false)
                Spacer(GlanceModifier.height(6.dp))
                if (habits.isEmpty()) {
                    EmptyText(context.getString(R.string.widget_empty_habit))
                } else {
                    LazyColumn {
                        items(habits) { habit ->
                            HabitRow(habit, today in SyncMapper.habitLog(habit))
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun HabitRow(habit: HabitEntity, checked: Boolean) {
        Row(
            modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(text = habit.icon, style = TextStyle(fontSize = 14.sp, color = WidgetColors.text))
            Spacer(GlanceModifier.width(7.dp))
            Text(
                text = habit.name,
                modifier = GlanceModifier.defaultWeight(),
                style = TextStyle(color = WidgetColors.text, fontSize = 12.sp),
                maxLines = 1
            )
            CheckCircle(checked = checked, onClick = actionRunCallback<HabitAction>(habitKey(habit.id)), size = 22)
        }
    }
}

class HabitAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[habitIdKey] ?: return
        val app = context.applicationContext as OneForDoneApp
        app.container.repository.toggleHabit(id, DateUtils.todayKey())
        WidgetUpdater.updateAll(context)
    }

    companion object {
        val habitIdKey = ActionParameters.Key<String>("habit_id")
    }
}

class HabitWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = HabitWidget()
}

object WidgetUpdater {
    suspend fun updateAll(context: Context) {
        runCatching { TodayWidget().updateAll(context) }
        runCatching { TodayCompactWidget().updateAll(context) }
        runCatching { MonthWidget().updateAll(context) }
        runCatching { CountdownWidget().updateAll(context) }
        runCatching { HabitWidget().updateAll(context) }
    }
}
