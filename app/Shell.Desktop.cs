using System;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace OneForDone
{
    /// <summary>
    /// 桌面端专属能力：单实例、托盘、全局快捷键、开机自启、桌面小部件窗口。
    /// </summary>
    internal sealed partial class Shell
    {
        /* ---------------- Win32 ---------------- */

        private const int WM_HOTKEY = 0x0312;
        private const int MOD_CONTROL = 0x0002;
        private const int MOD_SHIFT = 0x0004;

        private const int HOTKEY_QUICKADD = 0xA001;
        private const int HOTKEY_TOGGLE = 0xA002;

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterHotKey(IntPtr hWnd, int id, int fsModifiers, int vk);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string cls, string title);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int cmd);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        private const int SW_RESTORE = 9;

        private NotifyIcon _tray;
        private WidgetForm _widget;

        /* ---------------- 单实例 ---------------- */

        /// <summary>已有实例在跑时，把它的主窗口叫到前台并返回 true。</summary>
        internal static bool ActivateExisting()
        {
            IntPtr h = FindWindow(null, "OneForDone — 自托管任务清单");
            if (h == IntPtr.Zero) return false;
            ShowWindow(h, SW_RESTORE);
            SetForegroundWindow(h);
            return true;
        }

        /* ---------------- 托盘 ---------------- */

        private void SetupTray()
        {
            _tray = new NotifyIcon();
            try { _tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
            catch { _tray.Icon = SystemIcons.Application; }
            _tray.Text = "OneForDone — 自托管任务清单";
            _tray.Visible = true;

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("显示主界面", null, (s, e) => RevealMain());
            menu.Items.Add("快速添加任务", null, (s, e) => { RevealMain(); SendToPage("hotkey:quickadd"); });
            menu.Items.Add("桌面小部件", null, (s, e) => ShowWidget("list"));
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出", null, (s, e) => QuitApp());
            _tray.ContextMenuStrip = menu;
            _tray.DoubleClick += (s, e) => RevealMain();

            _tray.BalloonTipTitle = "OneForDone 仍在后台运行";
            _tray.BalloonTipText = "点击托盘图标可重新打开主界面。";
        }

        private void QuitApp()
        {
            if (_tray != null) _tray.Visible = false;
            Close();
        }

        private void RevealMain()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            Activate();
            SetForegroundWindow(Handle);
        }

        /* ---------------- 全局快捷键 ---------------- */

        private void RegisterGlobalHotkeys()
        {
            // 快捷键设置里「全局」两行：快速添加 Ctrl+Shift+A、显示/隐藏主窗口 Ctrl+Shift+Q
            RegisterHotKey(Handle, HOTKEY_QUICKADD, MOD_CONTROL | MOD_SHIFT, (int)Keys.A);
            RegisterHotKey(Handle, HOTKEY_TOGGLE, MOD_CONTROL | MOD_SHIFT, (int)Keys.Q);
        }

        private void UnregisterGlobalHotkeys()
        {
            try
            {
                UnregisterHotKey(Handle, HOTKEY_QUICKADD);
                UnregisterHotKey(Handle, HOTKEY_TOGGLE);
            }
            catch { }
        }

        private void HandleHotkey(int id)
        {
            if (id == HOTKEY_QUICKADD)
            {
                RevealMain();
                SendToPage("hotkey:quickadd");
            }
            else if (id == HOTKEY_TOGGLE)
            {
                if (Visible && WindowState != FormWindowState.Minimized && ContainsFocus) Hide();
                else RevealMain();
            }
        }

        /* ---------------- 开机自启 ---------------- */

        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "OneForDone";

        private static bool IsAutoStartOn()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKeyPath, false))
                    return k != null && k.GetValue(RunValueName) != null;
            }
            catch { return false; }
        }

        private static void SetAutoStart(bool on)
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKeyPath))
                {
                    if (k == null) return;
                    if (on) k.SetValue(RunValueName, "\"" + Application.ExecutablePath + "\" --minimized");
                    else k.DeleteValue(RunValueName, false);
                }
            }
            catch { /* 无权限时忽略 */ }
        }

        /* ---------------- 桌面小部件 ---------------- */

        private void ShowWidget(string kind)
        {
            if (_widget != null && !_widget.IsDisposed) { _widget.Activate(); return; }
            _widget = new WidgetForm(kind);
            _widget.FormClosed += (s, e) => _widget = null;
            _widget.Show();
        }

        /// <summary>HTTP/1.0 单次请求（短连接），用于不兼容 keep-alive 的老式日历服务。</summary>
        private static string DownloadString10(string url)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.ProtocolVersion = HttpVersion.Version10;
            req.KeepAlive = false;
            req.UserAgent = "OneForDone/1.0 (Windows)";
            req.Accept = "text/calendar, text/plain, */*";
            if (IsLocalHost(url)) req.Proxy = null;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                return sr.ReadToEnd();
        }

        /// <summary>本机与内网地址（访问系统代理通常连不通），需要直连。</summary>
        private static bool IsLocalHost(string url)
        {
            Uri u;
            if (!Uri.TryCreate(url, UriKind.Absolute, out u)) return false;
            if (u.IsLoopback) return true;
            string host = u.Host;
            return host == "localhost"
                || host.StartsWith("127.", StringComparison.Ordinal)
                || host.StartsWith("10.", StringComparison.Ordinal)
                || host.StartsWith("192.168.", StringComparison.Ordinal)
                || host.StartsWith("172.16.", StringComparison.Ordinal)
                || host.StartsWith("172.17.", StringComparison.Ordinal)
                || host.StartsWith("172.18.", StringComparison.Ordinal)
                || host.StartsWith("172.19.", StringComparison.Ordinal);
        }

        /// <summary>抓取远程日历（ICS / 文本），结果用 Base64 回传，避免换行和引号破坏消息格式。</summary>
        private async Task FetchUrlAsync(string payload)
        {
            string seq = "0";
            bool ok = false;
            string text;
            try
            {
                int p = payload.IndexOf(':');
                seq = p > 0 ? payload.Substring(0, p) : "0";
                string b64 = p > 0 ? payload.Substring(p + 1) : payload;
                string url = Encoding.UTF8.GetString(Convert.FromBase64String(b64));
                /* net462 没有引用 System.Net.Http，WebClient 在 System.dll 里直接可用 */
                text = await Task.Run(() =>
                {
                    try
                    {
                        using (var wc = new WebClient())
                        {
                            wc.Encoding = Encoding.UTF8;
                            /* 本机/局域网地址绕过系统代理，远端仍按系统设置走 */
                            if (IsLocalHost(url)) wc.Proxy = null;
                            wc.Headers.Add("User-Agent", "OneForDone/1.0 (Windows)");
                            wc.Headers.Add("Accept", "text/calendar, text/plain, */*");
                            return wc.DownloadString(url);
                        }
                    }
                    catch (WebException)
                    {
                        /* 某些自建服务只回 HTTP/1.0 并立刻断连，WebClient 的 keep-alive 会报
                           「连接被意外关闭」；退回 HttpWebRequest + HTTP/1.0 再试一次。 */
                        return DownloadString10(url);
                    }
                }).ConfigureAwait(false);
                ok = true;
            }
            catch (Exception ex)
            {
                text = ex.GetType().Name + ": " + ex.Message;
            }
            string body = Convert.ToBase64String(Encoding.UTF8.GetBytes(text ?? ""));
            /* PostWebMessageAsString 只能在 UI 线程调用；ConfigureAwait(false) 之后已经在线程池线程上，
               必须 BeginInvoke 切回去，否则会抛 CrossThread 被 SendToPage 的 catch 静默吞掉（表现为前端超时）。 */
            string reply = "app:fetch:" + seq + ":" + (ok ? "1" : "0") + ":" + body;
            try { BeginInvoke(new Action(() => SendToPage(reply))); }
            catch { SendToPage(reply); }
        }

        /* ---------------- 页面消息 ---------------- */

        private void SendToPage(string msg)
        {
            if (_core == null) return;
            try { _core.PostWebMessageAsString(msg); } catch { }
        }

        /// <summary>OnWebMessage 里除窗口控制外新增的桌面指令。</summary>
        private bool HandleDesktopMessage(string msg)
        {
            if (msg == null) return false;

            if (msg.StartsWith("app:autostart:", StringComparison.Ordinal))
            {
                SetAutoStart(msg.EndsWith(":1", StringComparison.Ordinal));
                return true;
            }
            if (msg == "app:autostart?")
            {
                SendToPage("app:autostart:" + (IsAutoStartOn() ? "1" : "0"));
                return true;
            }
            /* 日历订阅抓取：app:fetch:<seq>:<base64(url)>
               回包 app:fetch:<seq>:<1|0>:<base64(正文|错误)>，前端据此解析 ICS */
            if (msg.StartsWith("app:fetch:", StringComparison.Ordinal))
            {
                _ = FetchUrlAsync(msg.Substring(10));
                return true;
            }
            if (msg == "app:quit") { QuitApp(); return true; }
            if (msg == "app:hide") { Hide(); return true; }
            if (msg.StartsWith("widget:", StringComparison.Ordinal))
            {
                ShowWidget(msg.Substring(7));
                return true;
            }
            return false;
        }
    }

    /// <summary>
    /// 桌面小部件：无边框、置顶、不占任务栏的独立窗口，内部同样是 WebView2，
    /// 走同一套前端（index.html?widget=&lt;kind&gt;）。
    /// </summary>
    internal sealed class WidgetForm : Form
    {
        private const string Host = "app.onefordone.local";
        private const int WM_NCLBUTTONDOWN = 0x00A1;
        private const int HTCAPTION = 0x0002;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        private CoreWebView2Controller _ctl;
        private CoreWebView2 _core;
        private readonly string _kind;

        public WidgetForm(string kind)
        {
            _kind = string.IsNullOrEmpty(kind) ? "list" : kind;
            Text = _kind == "mini" ? "专注计时" : "OneForDone · 小部件";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.White;
            /* 尺寸取 WidgetConstants.DefaultSizes（WidgetType → Size）：
               List 340×546 / Calendar 847×622 / Matrix 847×622 / CountdownList 340×159 /
               HabitList 320×226 / CountdownItem·HabitItem 164×164 / HabitWeekItem 340×164；
               Mini 专注窗口是 SizeToContent（rect 控件 70×36） */
            Size size;
            switch (_kind)
            {
                case "mini": size = new Size(70, 36); break;
                case "calendar":
                case "matrix": size = new Size(847, 622); break;
                case "habit": size = new Size(320, 226); break;
                case "countdown": size = new Size(340, 159); break;
                case "countdownItem":
                case "habitItem": size = new Size(164, 164); break;
                case "habitWeek": size = new Size(340, 164); break;
                default: size = new Size(340, 546); break;
            }
            Size = size;
            Location = _kind == "mini"
                ? new Point(Screen.PrimaryScreen.WorkingArea.Right - 110, 90)
                : new Point(Screen.PrimaryScreen.WorkingArea.Right - size.Width - 20, 120);
            Shown += async (s, e) => await BootAsync();
            Resize += (s, e) => { if (_ctl != null) _ctl.Bounds = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height); };
        }

        private async System.Threading.Tasks.Task BootAsync()
        {
            try
            {
                string exeDir = Path.GetDirectoryName(Application.ExecutablePath);
                string www = Path.Combine(exeDir, "www");
                if (!File.Exists(Path.Combine(www, "index.html")))
                    www = Path.Combine(exeDir, "..", "web");

                string userData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "OneForDone", "WebView2Widget");
                Directory.CreateDirectory(userData);

                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userData);
                _ctl = await env.CreateCoreWebView2ControllerAsync(Handle);
                _ctl.Bounds = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
                _core = _ctl.CoreWebView2;

                _core.SetVirtualHostNameToFolderMapping(Host, www, CoreWebView2HostResourceAccessKind.Allow);
                _core.Settings.AreDefaultContextMenusEnabled = false;
                _core.Settings.IsStatusBarEnabled = false;
                _core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                _core.WebMessageReceived += OnWidgetMessage;
                _core.Navigate("https://" + Host + "/index.html?widget=" + Uri.EscapeDataString(_kind));
            }
            catch { /* 小部件失败不影响主窗口 */ }
        }

        private void OnWidgetMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string msg;
            try { msg = e.TryGetWebMessageAsString(); } catch { return; }

            if (msg == "widget:close") Close();
            else if (msg == "widget:drag")
            {
                ReleaseCapture();
                SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
            }
        }
    }
}
