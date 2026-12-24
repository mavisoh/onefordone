#!/usr/bin/env python3
"""Generate web/assets/icons.js from Lucide (ISC) SVGs, keeping the app's icon keys.
Usage: npm pack lucide-static && tar xzf lucide-static-*.tgz && python3 tools/generate-icons.py package/icons
"""
import json, re, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LUCIDE = sys.argv[1] if len(sys.argv) > 1 else "/tmp/lucide/package/icons"  # path to lucide-static icons/ dir
avail = {f[:-4] for f in os.listdir(LUCIDE) if f.endswith(".svg")}

# suffix (last segment) -> lucide name; category overrides below
S = {
 "About":"info","Abandon":"ban","AbandonNoBorder":"ban","Add":"plus","AddFocusRec":"plus",
 "AddGroupBottom":"plus","AddGroupLeft":"plus","AddGroupRight":"plus","AddGroupTop":"plus",
 "AddMember":"user-plus","AddTag":"tag","Adjust":"sliders-horizontal","AIFunction":"sparkles",
 "AI":"sparkles","All":"layout-grid","AllTag":"tags","Anniversary":"cake","Appearance":"palette",
 "Archive":"archive","AssignTo":"user-check","AssignToMe":"user-check","AssignToOther":"user-round-plus",
 "Attachment":"paperclip","Audio":"mic","BackSound":"audio-lines","BatchEdit":"list-checks",
 "Birthday":"cake","Body":"align-left","Bold":"bold","Boiling":"cooking-pot","Cafe":"coffee",
 "Caldav":"calendar-sync","Calendar":"calendar","CalendarFreeTasks":"calendar-days",
 "CalendarNoDate":"calendar-off","CalendarNoToday":"calendar","CalendarSubscribe":"calendar-rss",
 "CancelConnect":"unlink","CancelImmerse":"minimize-2","CancelTopmost":"pin-off","CardStyle":"layout-grid",
 "Category":"shapes","CheckUpdate":"refresh-cw","Checked":"square-check-big","CheckedInside":"check",
 "Checkitem":"square-check-big","CheckitemTitle":"list-checks","Checkbox":"square-check-big",
 "Chirp":"bird","Clear":"eraser","Clone":"copy","Collapse":"chevron-up","CollapseSide":"panel-left-close",
 "CollapseUpdown":"chevrons-up-down","Comment":"message-circle","Complete":"circle-check-big",
 "CompleteSuggest":"sparkles","Completed":"circle-check-big","CompletedLinear":"circle-check",
 "CompletedNoBorder":"circle-check","ConvertToNote":"notebook-pen","ConvertToSchedule":"calendar-plus",
 "ConvertToTask":"square-check-big","Copy":"copy","CopyText":"clipboard-copy","Countdown":"hourglass",
 "Course":"graduation-cap","CurrentStreak":"flame","Custom":"wrench","Cut":"scissors",
 "Date":"calendar","DateNone":"calendar-off","DateRemind":"bell-ring","DateTime":"calendar-clock",
 "DayOff":"calendar-off","DayView":"calendar-day-first","Deadline":"alarm-clock","Declined":"circle-x",
 "DeepSea":"waves","Delete":"trash-2","DeleteForever":"trash-2","DesertSound":"sun",
 "Detail":"panel-right","DisableFolder":"folder-x","Dissolve":"users-round","Divider":"minus",
 "DownArrow":"chevron-down","Download":"download","Drag":"grip-vertical","Edit":"pencil",
 "EditCompleteTime":"clock","EditFocus":"timer","EditLink":"link","EditPomo":"timer",
 "Emoji":"smile","EmptyConversation":"message-square-dashed","Event":"calendar-days",
 "Exchange":"mail","Exit":"log-out","ExpandFolder":"folder-open","ExpandSide":"panel-left-open",
 "ExpandUpdown":"chevrons-up-down","Export":"upload","ExportMarkdown":"file-up",
 "Far":"calendar-range","FeedBack":"message-square-heart","Festival":"party-popper",
 "Filter":"list-filter","FilterCondition":"list-filter","Finish":"check-check","Floating":"sparkles",
 "Focus":"timer","FocusRoom":"timer","Folder":"folder","Forest":"trees","FullScreen":"maximize",
 "FuncModule":"blocks","Generating":"loader-circle","GlobalAdd":"plus","Google":"globe",
 "Group":"folder","Habit":"repeat-2","HabitAbandon":"ban","HabitComplete":"circle-check-big",
 "HasTag":"tag","Header":"heading","Header1":"heading-1","Header2":"heading-2","Header3":"heading-3",
 "Header4":"heading-4","Header5":"heading-5","Header6":"heading-6","Help":"circle-help",
 "HideCompleted":"eye-off","HideDetail":"eye-off","HideLeft":"panel-left-close",
 "HideRight":"panel-right-close","HideTaskLevel":"eye-off","HighPriority":"flag",
 "Highlight":"highlighter","History":"history","Home":"house","HotKey":"keyboard",
 "ICloud":"cloud","Image":"image","Import":"download","Inbox":"inbox","Info":"info",
 "Italic":"italic","KanbanView":"square-kanban","KeepScreenOn":"monitor-up","LargeWarning":"triangle-alert",
 "LeftArrow":"chevron-left","Link":"link","LinkToTask":"link","List":"list","ListView":"list",
 "Locate":"locate-fixed","Lock":"lock","LogoCheck":"check","LogoCircle":"circle",
 "Logout":"log-out","ManageGroup":"users","Markdown":"file-text","Martix":"layout-grid",
 "Matrix":"layout-grid","MCPServer":"server","Merge":"merge","MiddlePriority":"flag",
 "Minus":"minus","MonthView":"calendar-days","More":"ellipsis","MoreSetting":"settings-2",
 "MoreVertical":"ellipsis-vertical","Morning":"sunrise","MoveTo":"folder-input","MusicBox":"music",
 "Mute":"volume-x","NewConversation":"message-square-plus","NextMonth":"calendar-arrow-right",
 "NextWeek":"calendar-arrow-right","No":"circle-off","NoAssign":"user-x","NoDate":"calendar-off",
 "NoTag":"tag","Note":"sticky-note","NoteMember":"sticky-note","Notification":"bell",
 "NotificationPart":"bell-dot","OrderedList":"list-ordered","Outlook":"mail",
 "PartiallySelect":"square-minus","PartiallySelectLinear":"square-minus","Pause":"pause",
 "Picture":"image","Pin":"pin","Pinned":"pin","Plus":"plus","Pomo":"timer","PomoPlay":"play",
 "PopupWindow":"app-window","Premium":"crown","Print":"printer","Priority":"flag",
 "PriorityFill":"flag","Rain":"cloud-rain","Readonly":"eye","RecommendTask":"sparkles",
 "Record":"circle-dot","Recover":"archive-restore","RecoverDelete":"archive-restore",
 "Refer":"quote","Refuse":"circle-x","Refresh":"refresh-cw","Remind":"bell","Repeat":"repeat",
 "Restore":"archive-restore","RightArrow":"chevron-right","SaveAndClone":"copy-plus",
 "SaveAsTemplate":"layout-template","ScanFile":"scan-text","ScanText":"scan-text",
 "Schedule":"calendar-clock","Search":"search","SearchTemplate":"search","Self":"user-round",
 "SetTaskParent":"list-tree","Setting":"settings","SettingLinear":"settings","Share":"share-2",
 "SharedList":"users","Sharing":"users","SharingCanComment":"message-circle",
 "SharingEditable":"pencil-line","SharingReadOnly":"eye","ShowCompleted":"eye",
 "ShowDetail":"eye","ShowTaskLevel":"eye","SideBarTag":"tag","Skip":"skip-forward",
 "SkipCalendar":"calendar-x","SmartTime":"wand-sparkles","Sort":"arrow-down-wide-narrow",
 "SortGroup":"arrow-down-wide-narrow","Statistics":"chart-column","Status":"circle-dot",
 "StickyNote":"sticky-note","Stopwatch":"timer","Storm":"cloud-lightning","Stream":"waves",
 "StreetTraffic":"car","SubTask":"list-tree","Subscribe":"calendar-rss","Summary":"layout-list",
 "Sync":"refresh-cw","Tag":"tag","TakePhoto":"camera","TaskActivities":"activity",
 "Team":"users","TeamMember":"users","TeamSetting":"settings-2","Telephone":"phone",
 "Template":"layout-template","ThreeDayView":"calendar-range","Time":"clock",
 "TimelineView":"chart-gantt","TimeZone":"globe","Title":"type","Today":"calendar-check",
 "TodayAfternoon":"sun","TodayDelay":"clock","TodayEvening":"sunset","TodayMorning":"sunrise",
 "TodayNight":"moon","TodayPlan":"sparkles","Tomorrow":"calendar-arrow-right",
 "TomorrowMorning":"sunrise","Topmost":"pin","TransferList":"arrow-right-left",
 "Unarchive":"archive-restore","Uncompleted":"circle","Undo":"undo-2","UnorderedList":"list",
 "UpArrow":"chevron-up","UpdateTime":"clock","UpgradeLog":"scroll-text","Url":"link",
 "UserGuide":"book-open","VIP":"crown","Video":"video","ViewSetting":"sliders-horizontal",
 "Warning":"triangle-alert","Wave":"waves","WeekView":"calendar-range","Whitelist":"shield-check",
 "Widget":"layout-grid","YearView":"calendar-range","ZoomIn":"zoom-in",
 "Clock":"clock","Stove":"audio-lines","SummerDay":"audio-lines","TempleBlock":"audio-lines",
 "ConvertToPomo":"timer","Code":"code","Strikethrough":"strikethrough","UnderLine":"underline",
 "TitleArrow":"heading","Timetable":"calendar-range","CanComment":"message-circle",
 "Editable":"pencil-line","ExitTeam":"log-out","RawText":"file-text","RepeatEnd":"repeat",
 "HideCheckItem":"list-checks","ShowCheckItem":"list-checks","SkipThisCircle":"skip-forward",
 "ListActivities":"activity",
 "AccountSetting":"user-round-cog","ByAssignTo":"user-round","ByCreateTime":"clock",
 "ByCustom":"sliders-horizontal","ByDate":"calendar","ByList":"list","ByPriority":"flag",
 "ByStatus":"circle-dot","ByTag":"tag","ByTaskTime":"timer","ByTitle":"type",
 "ByUpdateTime":"history","FollowUs":"heart","LowPriority":"flag","Close":"x",
 "Delete2":"trash-2","SwitchToBlockWeek":"calendar-range","SwitchToList":"list",
 "SwitchToTimeLine":"chart-gantt","SwitchToTimeView":"clock","SideBySide":"columns-2",
 "HideLeft2":"panel-left-close",
}
CAT = {"AI":"sparkles","BatchEdit":"list-checks","CalendarOM":"calendar","CalendarType":"calendar",
 "Common":"circle","Countdown":"hourglass","Focus":"timer","Habit":"repeat-2","HotKey":"keyboard",
 "MarkdownEditor":"file-text","MarkdownOM":"file-text","Matrix":"layout-grid","ProjectList":"list",
 "Schedule":"calendar-clock","ScheduleDetail":"calendar-clock","Search":"search","Setting":"settings",
 "Sharing":"users","SortGroup":"arrow-down-wide-narrow","Tabbar":"layout-grid","Tag":"tag",
 "TaskDetail":"panel-right","TaskList":"list","TaskOM":"square-check-big","TaskType":"circle"}
WEEKDAYS = {"Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"}

old = open(os.path.join(ROOT,"web/assets/icons.js")).read()
keys = sorted(set(re.findall(r'"(Ic\.[^"]+)"\s*:', old)))
extras = ["Ic.Calendar.Event","Ic.Common.Delete","Ic.Common.Minus","Ic.Common.Plus",
 "Ic.Common.Warning","Ic.Common.Close","Ic.ProjectList.Sort","Ic.Tabbar.CheckUpdate",
 "Ic.Tabbar.HotKey","Ic.Tabbar.UpgradeLog","Ic.Task.Priority","icon_set_safeGeometry"]
keys = sorted(set(keys+extras))

def pick(key):
    if key == "icon_set_safeGeometry": return "shield-check", "explicit"
    parts = key.split("."); cat, suf = parts[1], parts[-1]
    if re.fullmatch(r"Date\d+", suf): return "calendar-days", "date-number"
    if suf in WEEKDAYS: return "calendar-days", "weekday"
    if suf in S: return S[suf], "suffix-map"
    return CAT.get(cat, "circle"), "category-fallback"

mapping, fallbacks, missing = {}, [], []
for k in keys:
    name, how = pick(k)
    if name not in avail:
        missing.append((k, name)); name = CAT.get(k.split(".")[1], "circle") if k.startswith("Ic.") else "circle"
        if name not in avail: name = "circle"
        how = "missing-lucide-fallback"
    mapping[k] = name
    if how != "suffix-map": fallbacks.append((k, name, how))

def inner(name):
    svg = open(os.path.join(LUCIDE, name + ".svg")).read()
    body = re.search(r">\s*(.*?)\s*</svg>", svg, re.S).group(1)
    return re.sub(r"\s+", " ", body).strip()

icons = {k: {"s": inner(v), "bb": [0,0,24,24]} for k, v in mapping.items()}
header = ("/* OneForDone icon set: Lucide icons (ISC license, some icons MIT via Feather) — see LICENSE-third-party.md.\n"
          "   Keys keep the app's internal icon names; values are Lucide SVG inner markup (24x24, stroke). */\n")
out = header + "window.ICONS = " + json.dumps(icons, ensure_ascii=False, separators=(",",":")) + ";\n"
open(os.path.join(ROOT,"web/assets/icons.js"),"w").write(out)
os.makedirs(os.path.join(ROOT,"tools"), exist_ok=True)
json.dump({"lucideVersion":"1.96.0","mapping":mapping}, open(os.path.join(ROOT,"tools/icon-map.json"),"w"), indent=1, ensure_ascii=False)
json.dump({"total":len(keys),"fallbacks":fallbacks,"missingLucide":missing,
           "distinctLucide":len(set(mapping.values()))}, open("/tmp/icon_report.json","w"), indent=1, ensure_ascii=False)
print("total",len(keys),"distinct lucide",len(set(mapping.values())),"fallbacks",len(fallbacks),"missing",missing)
print("fallbacks:", fallbacks[:60])
print("size", len(out))
