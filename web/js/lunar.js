
(function (global) {
  "use strict";

  var LUNAR_INFO = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, 0x04ae0, 0x0a5b6,   /* 1900-1911 */
    0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, 0x04970, 0x0a4b0, 0x0b4b5, 0x06a50,   /* 1912-1923 */
    0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, 0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60,   /* 1924-1935 */
    0x186e3, 0x092e0, 0x1c8d7, 0x0c950, 0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2,   /* 1936-1947 */
    0x0a950, 0x0b557, 0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,   /* 1948-1959 */
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, 0x096d0, 0x04dd5,   /* 1960-1971 */
    0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, 0x095b0, 0x049b0, 0x0a974, 0x0a4b0,   /* 1972-1983 */
    0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, 0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58,   /* 1984-1995 */
    0x05ac0, 0x0ab60, 0x096d5, 0x092e0, 0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0,   /* 1996-2007 */
    0x092d0, 0x0cab5, 0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,   /* 2008-2019 */
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, 0x05aa0, 0x076a3,   /* 2020-2031 */
    0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, 0x0b5a0, 0x056d0, 0x055b2, 0x049b0,   /* 2032-2043 */
    0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, 0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6,   /* 2044-2055 */
    0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, 0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0,   /* 2056-2067 */
    0x0a6d0, 0x055d4, 0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,   /* 2068-2079 */
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d260, 0x0e968, 0x0d520,   /* 2080-2091 */
    0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a4d0, 0x0d150, 0x0f252, 0x0d520,   /* 2092-2100 */
  ];

  var BASE = Date.UTC(1900, 0, 31);   /* 1900-01-31 = 农历 1900 年正月初一 */

  var MONTH_NAME = ["", "正月", "二月", "三月", "四月", "五月", "六月",
    "七月", "八月", "九月", "十月", "冬月", "腊月"];
  var DAY_NAME = ["", "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
    "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
    "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"];

  
  var SOLAR_TERM = ["小寒", "大寒", "立春", "雨水", "惊蛰", "春分", "清明", "谷雨", "立夏", "小满",
    "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降",
    "立冬", "小雪", "大雪", "冬至"];
  var TERM_INFO = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551,
    218072, 240693, 263303, 285989, 308563, 330313, 353350, 375494, 397447, 419210,
    440795, 462224, 483652, 504758];
  var TERM_BASE = Date.UTC(1900, 0, 6, 2, 5, 0);

  
  var SOLAR_HOLIDAY = [
    [1, 1, "元旦"], [2, 14, "情人节"], [3, 8, "妇女节"], [4, 1, "愚人节"],
    [5, 1, "劳动节"], [6, 1, "儿童节"], [7, 1, "建党节"], [8, 1, "建军节"],
    [9, 10, "教师节"], [10, 1, "国庆节"], [10, 31, "万圣夜"],
    [12, 24, "平安夜"], [12, 25, "圣诞节"],
  ];
  
  var LUNAR_HOLIDAY = [
    [1, 1, "春节"], [1, 15, "元宵节"], [5, 5, "端午节"], [7, 7, "七夕"],
    [7, 15, "中元节"], [8, 15, "中秋节"], [9, 9, "重阳节"], [12, 8, "腊八节"],
    [12, 23, "北方小年"], [12, 24, "南方小年"],
  ];
  
  var WEEK_HOLIDAY = [
    [5, 2, 1, "母亲节"], [6, 3, 1, "父亲节"], [11, 4, 5, "感恩节"],
  ];

  function leapMonth(y) { return LUNAR_INFO[y - 1900] & 0xf; }
  function leapDays(y) { return leapMonth(y) ? ((LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29) : 0; }
  function monthDays(y, m) { return (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29; }
  function yearDays(y) {
    var sum = 348;                       /* 12 * 29 */
    for (var i = 0x8000; i > 0x8; i >>= 1) if (LUNAR_INFO[y - 1900] & i) sum++;
    return sum + leapDays(y);
  }

  var cache = {};

  /* 该农历年的月份序列（含闰月），按时间顺序 */
  function monthSeq(y) {
    var leap = leapMonth(y), list = [];
    for (var m = 1; m <= 12; m++) {
      list.push({ m: m, isLeap: false, days: monthDays(y, m) });
      if (leap === m) list.push({ m: m, isLeap: true, days: leapDays(y) });
    }
    return list;
  }

  function solar2lunar(date) {
    var key = date.getFullYear() + "-" + (date.getMonth() + 1) + "-" + date.getDate();
    if (cache[key]) return cache[key];
    var offset = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - BASE) / 86400000);
    var y = 1900;
    while (y < 2100) {
      var yd = yearDays(y);
      if (offset < yd) break;
      offset -= yd;
      y++;
    }
    var list = monthSeq(y), i = 0;
    while (i < list.length - 1 && offset >= list[i].days) {
      offset -= list[i].days;
      i++;
    }
    var cur = list[i] || list[list.length - 1];
    var out = { y: y, m: cur.m, d: offset + 1, isLeap: cur.isLeap };
    cache[key] = out;
    return out;
  }

  
  function lunar2solar(y, m, d, isLeap) {
    if (!(y >= 1900 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 30)) return null;
    var offset = 0, yy;
    for (yy = 1900; yy < y; yy++) offset += yearDays(yy);
    var list = monthSeq(y), at = -1, i;
    for (i = 0; i < list.length; i++) {
      if (list[i].m === m && (!!list[i].isLeap === !!isLeap)) { at = i; break; }
    }
    if (at < 0) {                                   /* 该年无此闰月 → 退回普通月 */
      for (i = 0; i < list.length; i++) if (list[i].m === m && !list[i].isLeap) { at = i; break; }
    }
    if (at < 0) return null;
    for (i = 0; i < at; i++) offset += list[i].days;
    var day = Math.min(d, list[at].days);
    var t = new Date(BASE + (offset + day - 1) * 86400000);
    return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  }

  
  function addLunarMonths(y, m, isLeap, n) {
    var seq = monthSeq(y), at = -1, i;
    for (i = 0; i < seq.length; i++) {
      if (seq[i].m === m && (!!seq[i].isLeap === !!isLeap)) { at = i; break; }
    }
    if (at < 0) return { y: y, m: m, isLeap: !!isLeap };
    at += n;
    var yy = y;
    while (yy <= 2100 && at >= monthSeq(yy).length) { at -= monthSeq(yy).length; yy++; }
    while (yy >= 1900 && at < 0) { yy--; at += monthSeq(yy).length; }
    if (yy < 1900 || yy > 2100) return null;
    var s = monthSeq(yy)[at];
    return { y: yy, m: s.m, isLeap: s.isLeap };
  }

  function keyOf(input) {
    if (typeof input === "string") return input.slice(0, 10);
    var t = input instanceof Date ? input : new Date(input);
    if (isNaN(t.getTime())) return "";
    return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" +
      String(t.getDate()).padStart(2, "0");
  }

  /* 表外年份（2027+）的兜底：只认日期固定、不会被调成工作日的公历法定节日。
     国务院每年 11-12 月才公布次年放假安排，在此之前至少不让元旦/劳动节/国庆被当成工作日；
     不猜调休，避免把「调休上班日」误判成假期导致重复任务错位。 */
  var FIXED_OFF = [
    ["01-01", "元旦"], ["05-01", "劳动节"],
    ["10-01", "国庆节"], ["10-02", "国庆节"], ["10-03", "国庆节"],
  ];

  
  function holidayOf(input) {
    var k = keyOf(input);
    if (!k) return null;
    var data = global.HOLIDAY_DATA;
    if (data) {
      if (data.work && data.work[k] != null) return { key: k, name: data.work[k], work: true };
      if (data.off && data.off[k] != null) return { key: k, name: data.off[k], work: false };
    }
    var mmdd = k.slice(5);
    for (var i = 0; i < FIXED_OFF.length; i++) {
      if (FIXED_OFF[i][0] === mmdd) return { key: k, name: FIXED_OFF[i][1], work: false, fixed: true };
    }
    return null;
  }

  function isWorkday(input) {
    var h = holidayOf(input);
    if (h) return h.work;
    var d = input instanceof Date ? input : new Date(keyOf(input) + "T00:00:00");
    if (isNaN(d.getTime())) return true;
    var w = d.getDay();
    return w >= 1 && w <= 5;
  }

  /* 法定节假日（type 0）。注意与 isWorkday 不同：调休上班日不算节假日。 */
  function isHoliday(input) {
    var h = holidayOf(input);
    return !!(h && !h.work);
  }

  
  function solarTermName(date) {
    var doy = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) / 86400000) + 1;
    for (var i = 0; i < 24; i++) {
      var t = new Date(TERM_BASE + (525948.76 * (date.getFullYear() - 1900) + TERM_INFO[i]) * 60000);
      var tdoy = Math.floor((Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000) + 1;
      if (tdoy === doy) return SOLAR_TERM[i];
    }
    return "";
  }

  function sameDate(date, mo, d) {
    return date.getMonth() + 1 === mo && date.getDate() === d;
  }

  
  function lunarHoliday(l) {
    if (l.isLeap) return "";
    for (var i = 0; i < LUNAR_HOLIDAY.length; i++) {
      if (LUNAR_HOLIDAY[i][0] === l.m && LUNAR_HOLIDAY[i][1] === l.d) return LUNAR_HOLIDAY[i][2];
    }
    if (l.m === 12 && l.d === monthDays(l.y, 12)) return "除夕";
    return "";
  }

  
  function weekHoliday(date) {
    for (var i = 0; i < WEEK_HOLIDAY.length; i++) {
      var mo = WEEK_HOLIDAY[i][0], nth = WEEK_HOLIDAY[i][1], wd = WEEK_HOLIDAY[i][2];
      if (date.getMonth() + 1 === mo && Math.floor((date.getDate() - 1) / 7) + 1 === nth && date.getDay() === wd) {
        return WEEK_HOLIDAY[i][3];
      }
    }
    return "";
  }

  function solarHoliday(date) {
    for (var i = 0; i < SOLAR_HOLIDAY.length; i++) {
      if (sameDate(date, SOLAR_HOLIDAY[i][0], SOLAR_HOLIDAY[i][1])) return SOLAR_HOLIDAY[i][2];
    }
    return "";
  }

  
  function text(input, opts) {
    var o = opts || {};
    var showLunar = o.lunar !== false;
    var showHoliday = o.holiday !== false;
    var date = input instanceof Date ? input : new Date(input + "T00:00:00");
    if (!date || isNaN(date.getTime())) return "";
    var l = solar2lunar(date);
    var big = lunarHoliday(l);
    if (big && !(date.getMonth() === 9 && date.getDate() === 1)) {
      if (big.indexOf("除夕") >= 0 || big.indexOf("春节") >= 0 ||
          big.indexOf("中秋") >= 0 || big.indexOf("端午") >= 0) return big;
    }
    if (showHoliday) {
      var dh = solarHoliday(date);
      if (dh) return dh;
      var wh = weekHoliday(date);
      if (wh) return wh;
    }
    if (big) return big;
    var term = solarTermName(date);
    if (term && (showLunar || (showHoliday && term.indexOf("清明") >= 0))) return term;
    if (!showLunar) return "";
    if (l.d === 1) return (l.isLeap ? "闰" : "") + MONTH_NAME[l.m];
    return DAY_NAME[l.d];
  }

  global.Lunar = {
    solar2lunar: solar2lunar,
    lunar2solar: lunar2solar,
    addLunarMonths: addLunarMonths,
    text: text,
    monthDays: monthDays,
    yearDays: yearDays,
    monthName: function (m) { return MONTH_NAME[m]; },
    dayName: function (d) { return DAY_NAME[d]; },
    solarTerm: solarTermName,
    holiday: holidayOf,
    isWorkday: isWorkday,
    isHoliday: isHoliday,
    keyOf: keyOf,
  };
})(typeof window !== "undefined" ? window : globalThis);
