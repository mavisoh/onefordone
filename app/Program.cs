using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace OneForDone
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            // 单实例：已有窗口时激活它，避免多开抢同一份 localStorage
            bool isFirst;
            using (var mutex = new System.Threading.Mutex(true, @"Local\OneForDone.Single", out isFirst))
            {
                if (!isFirst)
                {
                    if (!Shell.ActivateExisting())
                        MessageBox.Show("OneForDone — 自托管任务清单已在运行。", "提示",
                            MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                try
                {
                    Application.Run(new Shell());
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        ex.ToString(),
                        "OneForDone — 自托管任务清单 — 启动失败",
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
        }
    }

    /// <summary>
    /// 无系统标题栏的原生外壳：把 web/ 这套前端当作应用界面，
    /// 窗口的最小化 / 最大化 / 拖动全部由页面里的自绘标题栏通过 WebMessage 驱动。
    /// </summary>
    internal sealed partial class Shell : Form
    {
        private const string Host = "app.onefordone.local";

        private const int WM_NCLBUTTONDOWN = 0x00A1;
        private const int WM_GETMINMAXINFO = 0x0024;
        private const int HTCAPTION = 0x0002;

        private const int WS_THICKFRAME = 0x00040000;
        private const int WS_MINIMIZEBOX = 0x00020000;
        private const int WS_MAXIMIZEBOX = 0x00010000;
        private const int WS_SYSMENU = 0x00080000;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        // Win10 1607+ 才有；缺失时回退到 Graphics.DpiX
        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);

        /* ---------------- 窗口圆角 ----------------
           Win11 走 DWM（DWMWA_WINDOW_CORNER_PREFERENCE = 33），由合成器做抗锯齿圆角；
           Win10 没有该属性，退化为 SetWindowRgn 的圆角裁剪（边缘会略糙，但至少不是直角）。
           无边框窗口不调用这段的话，四角永远是直角，跟系统窗口放在一起很突兀。 */

        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;
        /* Win11 默认会在窗口外沿画 1px 系统边框（浅色主题下就是白边）。
           无边框窗口把客户区铺满整窗后，这层边框会直接包在界面外面。
           DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE 让 DWM 不画边框；
           否则深色界面四周会挂一圈白/灰线。 */
        private const int DWMWA_BORDER_COLOR = 34;
        private const int DWMWA_COLOR_NONE = unchecked((int)0xFFFFFFFE);

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int w, int h);

        [DllImport("user32.dll")]
        private static extern int SetWindowRgn(IntPtr hwnd, IntPtr rgn, bool redraw);

        private bool _roundViaDwm;
        private bool _shapeDone;

        private void ApplyWindowShape()
        {
            if (!IsHandleCreated) return;

            if (!_shapeDone)
            {
                _shapeDone = true;
                if (Environment.OSVersion.Version.Build >= 22000)
                {
                    int pref = DWMWCP_ROUND;
                    try { _roundViaDwm = DwmSetWindowAttribute(Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int)) == 0; }
                    catch { _roundViaDwm = false; }

                    // 去掉 DWM 自带的 1px 边框（白边包裹的根因）
                    int noBorder = DWMWA_COLOR_NONE;
                    try { DwmSetWindowAttribute(Handle, DWMWA_BORDER_COLOR, ref noBorder, sizeof(int)); }
                    catch { /* 旧版 Win11 不支持该属性 */ }
                }
            }
            // 最大化时不裁（系统最大化本身是直角）。
            if (WindowState == FormWindowState.Maximized)
            {
                SetWindowRgn(Handle, IntPtr.Zero, true);
                return;
            }
            // Win11：交给 DWM 的 DWMWCP_ROUND 做抗锯齿圆角。
            // 再叠 SetWindowRgn 会让边缘变成 1 位锯齿（用户看到的“圆角有锯齿”），
            if (_roundViaDwm)
            {
                SetWindowRgn(Handle, IntPtr.Zero, true);
                return;
            }
            // Win10 没有 DWM 圆角，退化为 12 DIP 的 region 裁剪。
            // CreateRoundRectRgn 的后两个参数是椭圆宽高，要得到半径 12 DIP 需传 24×DPI 缩放。
            int r = Math.Max(2, (int)Math.Round(24 * CurrentDpiScale()));
            IntPtr rgn = CreateRoundRectRgn(0, 0, Width + 1, Height + 1, r, r);
            if (rgn != IntPtr.Zero) SetWindowRgn(Handle, rgn, true);
        }

        /* ---------------- 无边框窗口的边缘缩放 ----------------
           WM_NCCALCSIZE 返回 0 之后客户区铺满整窗，DefWindowProc 的 WM_NCHITTEST 再也不会命中边框；
           鼠标又全部落在 WebView2 的子 HWND 上。
           子类化这条路走不通：WebView2 的 Chrome_WidgetWin_1 / Chrome_RenderWidgetHostHWND 建在
           另一个线程，SetWindowSubclass 跨线程对它们一律返回 false（实测 ok=False）。
           所以改成在四边 + 四角各盖一条透明 Panel：Panel 是主线程建的 WinForms 控件，
           BringToFront 之后稳定压在 WebView2 之上；按下时把 WM_NCLBUTTONDOWN + HT* 丢给主窗体，
           由 DefWindowProc 进入系统缩放循环（和拖系统边框完全一样）。 */

        private const int HTLEFT = 10;
        private const int HTRIGHT = 11;
        private const int HTTOP = 12;
        private const int HTTOPLEFT = 13;
        private const int HTTOPRIGHT = 14;
        private const int HTBOTTOM = 15;
        private const int HTBOTTOMLEFT = 16;
        private const int HTBOTTOMRIGHT = 17;

        private Panel[] _edgePanels;

        /* WinForms 的 Color.Transparent 只是“让父窗口画背景”，父窗口 BackColor 是浅色，
           压在 WebView2 上就是一圈白边（用户看到的“白色包裹”）。
           Win8+ 允许子窗口设 WS_EX_LAYERED：把热区做成 alpha=1 的黑色图层，
           视觉上不可见（1/255 的黑），但仍参与命中测试，缩放逻辑不受影响。 */
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_LAYERED = 0x00080000;
        private const int LWA_ALPHA = 0x00000002;

        [DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        private static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);

        private static void MakeClickableOverlay(Panel p)
        {
            p.BackColor = Color.Black;
            IntPtr h = p.Handle;   // 强制建句柄后再改扩展样式
            int ex = GetWindowLong(h, GWL_EXSTYLE);
            SetWindowLong(h, GWL_EXSTYLE, ex | WS_EX_LAYERED);
            SetLayeredWindowAttributes(h, 0, 1, LWA_ALPHA);
        }

        /// <summary>建 8 条缩放热区（四角先加，四边后加会盖住角的中段，因此角放数组前面）。</summary>
        private void SetupResizeBorders()
        {
            int[] hits = { HTTOPLEFT, HTTOPRIGHT, HTBOTTOMLEFT, HTBOTTOMRIGHT,
                           HTLEFT, HTRIGHT, HTTOP, HTBOTTOM };
            _edgePanels = new Panel[hits.Length];
            for (int i = 0; i < hits.Length; i++)
            {
                var p = new Panel { TabStop = false };
                p.Tag = hits[i];
                p.Cursor = CursorOf(hits[i]);
                p.MouseDown += OnResizeBorderDown;
                _edgePanels[i] = p;
                Controls.Add(p);
                MakeClickableOverlay(p);
            }
            LayoutResizeBorders();
        }

        private static Cursor CursorOf(int ht)
        {
            switch (ht)
            {
                case HTLEFT:
                case HTRIGHT: return Cursors.SizeWE;
                case HTTOP:
                case HTBOTTOM: return Cursors.SizeNS;
                case HTTOPLEFT:
                case HTBOTTOMRIGHT: return Cursors.SizeNWSE;
                default: return Cursors.SizeNESW;
            }
        }

        private void OnResizeBorderDown(object sender, MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            Panel p = sender as Panel;
            if (p == null) return;
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)(int)p.Tag, IntPtr.Zero);
        }

        /// <summary>按当前客户区尺寸摆放 8 条热区；最大化时整体隐藏。</summary>
        private void LayoutResizeBorders()
        {
            if (_edgePanels == null || _edgePanels[0] == null) return;

            // 4 DIP ≈ 系统边框宽度（SM_CXSIZEFRAME），再宽就会盖住右侧滚动条的可点区域
            int L = 4;
            int w = ClientSize.Width, h = ClientSize.Height;
            bool max = WindowState == FormWindowState.Maximized;

            Put(_edgePanels[0], 0, 0, L, L);
            Put(_edgePanels[1], w - L, 0, L, L);
            Put(_edgePanels[2], 0, h - L, L, L);
            Put(_edgePanels[3], w - L, h - L, L, L);
            Put(_edgePanels[4], 0, L, L, h - 2 * L);
            Put(_edgePanels[5], w - L, L, L, h - 2 * L);
            Put(_edgePanels[6], L, 0, w - 2 * L, L);
            Put(_edgePanels[7], L, h - L, w - 2 * L, L);

            for (int i = 0; i < _edgePanels.Length; i++)
            {
                _edgePanels[i].Visible = !max;
                if (!max) _edgePanels[i].BringToFront();
            }
        }

        private static void Put(Panel p, int x, int y, int w, int h)
        {
            p.Bounds = new Rectangle(x, y, Math.Max(0, w), Math.Max(0, h));
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MINMAXINFO
        {
            public POINT ptReserved;
            public POINT ptMaxSize;
            public POINT ptMaxPosition;
            public POINT ptMinTrackSize;
            public POINT ptMaxTrackSize;
        }

        private CoreWebView2Controller _ctl;
        private CoreWebView2 _core;
        private bool _booted;
        private bool _restored;

        public Shell()
        {
            Text = "OneForDone — 自托管任务清单";
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(0xF7, 0xF7, 0xF8);
            // 用户参考图为 956×619，直接按该尺寸作为默认外框。
            // 450/400/350 的容器宽度收敛，允许缩到 400×400。
            Size = new Size(956, 619);
            MinimumSize = new Size(400, 400);
            KeyPreview = true;

            RestoreBoundsFromDisk();

            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
            catch { /* 无图标也能跑 */ }

            Shown += async (s, e) =>
            {
                // 不能再乘系统 DPI；否则 175% 缩放下 956 会变成 1673 物理像素，超出屏幕。
                MinimumSize = new Size(400, 400);

                // NC 区已归零；这里必须设置外框 Size，不能再设 ClientSize。
                // 设 ClientSize 时 WinForms 会先按 WS_THICKFRAME 加 14px 非客户区，
                // WM_NCCALCSIZE 再把非客户区归零，最终窗口会比设计值大一圈。
                if (!_restored)
                    Size = new Size(956, 619);

                SetupTray();
                ApplyWindowShape();
                await BootAsync();
            };
            Resize += OnShellResize;
            FormClosing += OnShellClosing;
            HandleCreated += (s, e) =>
            {
                RegisterGlobalHotkeys();
                ApplyWindowShape();
            };
            FormClosed += (s, e) =>
            {
                UnregisterGlobalHotkeys();
                if (_tray != null) { _tray.Visible = false; _tray.Dispose(); _tray = null; }
            };
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                // 无标题栏，但保留厚边框（可拖拽缩放）与系统菜单
                cp.Style |= WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU;
                return cp;
            }
        }

        /* ---------------- 启动 ---------------- */

        private async Task BootAsync()
        {
            if (_booted) return;
            _booted = true;

            string www = ResolveWebRoot();
            if (www == null)
            {
                Fail("找不到前端资源目录（需包含 index.html）。\n\n" +
                     "请确认 OneForDone.exe 同级的 www 文件夹存在。");
                return;
            }

            try
            {
                string userData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "OneForDone", "WebView2");
                Directory.CreateDirectory(userData);

                CoreWebView2Environment env =
                    await CoreWebView2Environment.CreateAsync(null, userData, BuildOptions());

                _ctl = await env.CreateCoreWebView2ControllerAsync(Handle);
                _ctl.Bounds = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);

                // WebView2 是子 HWND，鼠标命中的是它而不是主窗体，无边框窗口的
                // 边缘拖拽缩放要靠这层子类化才拿得到
                SetupResizeBorders();

                // 关键：WebView2 默认按 100% 光栅化，PerMonitor 下必须手动同步到窗口 DPI，
                // 否则 125%/150%/175% 缩放时页面按 100% 渲染，字体又小又糊。
                // 再抵消系统 DPI 对 WebView2 CSS 视口的放大，使 innerWidth 仍是 956。
                try {
                    _ctl.RasterizationScale = 1.0;
                    _ctl.ZoomFactor = 1.0 / Math.Max(1.0, CurrentDpiScale());
                } catch { }

                _core = _ctl.CoreWebView2;

                // 映射成 https 源，localStorage 才能稳定持久化
                _core.SetVirtualHostNameToFolderMapping(
                    Host, www, CoreWebView2HostResourceAccessKind.Allow);

                CoreWebView2Settings st = _core.Settings;
                st.AreDefaultContextMenusEnabled = false;
                st.IsStatusBarEnabled = false;
                st.IsZoomControlEnabled = false;
                st.IsGeneralAutofillEnabled = false;
                st.IsPasswordAutosaveEnabled = false;
                st.AreBrowserAcceleratorKeysEnabled = false;

                _core.WebMessageReceived += OnWebMessage;
                _core.NavigationCompleted += OnNavDone;

                _core.Navigate("https://" + Host + "/index.html");
            }
            catch (Exception ex)
            {
                Fail("WebView2 初始化失败：\n" + ex.Message +
                     "\n\n本程序需要 Microsoft Edge WebView2 Runtime，" +
                     "Windows 10/11 通常已内置。");
            }
        }

        /// <summary>
        /// 页面按 1020×680 的 CSS 像素设计，而 WinForms 尺寸是物理像素。
        /// 不按 DPI 换算的话，175% 缩放下页面的 CSS 视口只剩约 740px，
        /// 侧栏会把主区挤扁。
        /// </summary>
        private float CurrentDpiScale()
        {
            try
            {
                uint dpi = GetDpiForWindow(Handle);
                if (dpi >= 96) return dpi / 96f;
            }
            catch { /* 老系统没有这个 API */ }

            try
            {
                using (Graphics g = CreateGraphics())
                    return g.DpiX / 96f;
            }
            catch { return 1f; }
        }

        /// <summary>支持 --cdp=PORT 或 ONEFORDONE_WEBVIEW_ARGS 打开 WebView2 调试能力。</summary>
        private static CoreWebView2EnvironmentOptions BuildOptions()
        {
            string extra = null;

            foreach (string a in Environment.GetCommandLineArgs())
            {
                const string prefix = "--cdp=";
                if (a.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                    extra = "--remote-debugging-port=" + a.Substring(prefix.Length);
            }

            if (extra == null)
            {
                string fromEnv = Environment.GetEnvironmentVariable("ONEFORDONE_WEBVIEW_ARGS")
                    ?? Environment.GetEnvironmentVariable("DIDA_WEBVIEW_ARGS"); // 旧名兼容
                if (!string.IsNullOrEmpty(fromEnv)) extra = fromEnv;
            }

            if (extra == null) return null;

            CoreWebView2EnvironmentOptions opts = new CoreWebView2EnvironmentOptions();
            opts.AdditionalBrowserArguments = extra;
            return opts;
        }

        /// <summary>优先用 exe 同级的 www；开发时回退到仓库里的 web/。</summary>
        private static string ResolveWebRoot()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;

            string prod = Path.Combine(baseDir, "www");
            if (File.Exists(Path.Combine(prod, "index.html"))) return prod;

            DirectoryInfo d = new DirectoryInfo(baseDir);
            for (int i = 0; i < 6 && d != null; i++)
            {
                string cand = Path.Combine(d.FullName, "web");
                if (File.Exists(Path.Combine(cand, "index.html"))) return cand;
                d = d.Parent;
            }
            return null;
        }

        private async void OnNavDone(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess)
            {
                Fail("页面加载失败：" + e.WebErrorStatus);
                return;
            }

            PostState();
            await FitViewportAsync();

            // 页面就绪后重排一次热区，确保它们压在 WebView2 之上
            LayoutResizeBorders();
        }

        /// <summary>
        /// 以 WebView2 实际报告的 CSS 视口为准反向校准窗口尺寸。
        /// 只在首帧尺寸明显异常时校正；用户手动缩到 600 左右后不再强行放大。
        /// </summary>
        private async Task FitViewportAsync()
        {
            if (_restored) return;                    // 用户调过的尺寸不去覆盖
            if (WindowState != FormWindowState.Normal) return;

            for (int i = 0; i < 3; i++)
            {
                string raw = await _core.ExecuteScriptAsync("window.innerWidth");
                double w;
                if (!double.TryParse(raw.Trim('"'), out w) || w <= 0) return;

                if (w >= 400 && w <= 1600) return;    // 已落在合理区间，收工

                double k = 956.0 / w;
                if (k < 0.4 || k > 3.5) return;       // 比例离谱就放弃，避免失控

                Size = new Size(
                    (int)Math.Round(Size.Width * k),
                    (int)Math.Round(Size.Height * k));

                await Task.Delay(260);
            }
        }

        /* ---------------- 窗口控制（由页面驱动） ---------------- */

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string msg;
            try { msg = e.TryGetWebMessageAsString(); }
            catch { return; }

            if (HandleDesktopMessage(msg)) return;

            /* 视图相关最小尺寸（MainWindow.SetMainWindowsMinSize）：
               日历 680×462；清单类视图 390×400。页面每次切视图上报，本机只做去重。 */
            if (msg != null && msg.StartsWith("win:min-size:", StringComparison.Ordinal))
            {
                string[] parts = msg.Substring("win:min-size:".Length).Split(',');
                int w, h;
                if (parts.Length == 2 && int.TryParse(parts[0], out w) && int.TryParse(parts[1], out h) && w > 0 && h > 0)
                {
                    MinimumSize = new Size(w, h);
                    if (WindowState == FormWindowState.Normal && (Width < w || Height < h))
                    {
                        Size = new Size(Math.Max(Width, w), Math.Max(Height, h));
                    }
                }
                return;
            }

            /* 页面按当前主题上报窗口底色，宿主把 DWM 的 1px 边框也刷成同色。
               否则深色界面在浅色系统主题下会挂一圈白边。格式：win:border:rgb(r,g,b) 或 #rrggbb */
            if (msg != null && msg.StartsWith("win:border:", StringComparison.Ordinal))
            {
                string s = msg.Substring("win:border:".Length).Trim();
                int cr = -1, cg = -1, cb = -1;
                if (s.StartsWith("rgb", StringComparison.OrdinalIgnoreCase))
                {
                    int lp = s.IndexOf('('), rp = s.IndexOf(')');
                    if (lp >= 0 && rp > lp)
                    {
                        string[] p = s.Substring(lp + 1, rp - lp - 1).Split(',');
                        if (p.Length >= 3)
                        {
                            int.TryParse(p[0].Trim(), out cr);
                            int.TryParse(p[1].Trim(), out cg);
                            int.TryParse(p[2].Trim(), out cb);
                        }
                    }
                }
                else if (s.StartsWith("#", StringComparison.Ordinal) && s.Length >= 7)
                {
                    int v;
                    if (int.TryParse(s.Substring(1, 6), System.Globalization.NumberStyles.HexNumber,
                                     System.Globalization.CultureInfo.InvariantCulture, out v))
                    {
                        cr = (v >> 16) & 0xFF; cg = (v >> 8) & 0xFF; cb = v & 0xFF;
                    }
                }
                if (cr >= 0 && cg >= 0 && cb >= 0)
                {
                    // COLORREF = 0x00BBGGRR
                    int colorRef = cb << 16 | cg << 8 | cr;
                    try { DwmSetWindowAttribute(Handle, DWMWA_BORDER_COLOR, ref colorRef, sizeof(int)); }
                    catch { /* 旧系统不支持 */ }
                }
                // 先铺一层与页面同色的兜底边框，再尝试彻底关闭 DWM 边框。
                // 启动时窗口帧尚未建立，第一次设置会被系统覆盖；页面渲染完再设一次才真正生效。
                int none = DWMWA_COLOR_NONE;
                try { DwmSetWindowAttribute(Handle, DWMWA_BORDER_COLOR, ref none, sizeof(int)); }
                catch { /* 旧版 Win11 不支持 DWMWA_COLOR_NONE */ }
                return;
            }

            switch (msg)
            {
                case "win:min":
                    WindowState = FormWindowState.Minimized;
                    break;

                case "win:max":
                    WindowState = WindowState == FormWindowState.Maximized
                        ? FormWindowState.Normal
                        : FormWindowState.Maximized;
                    PostState();
                    break;

                case "win:close":
                    Close();
                    break;

                case "win:drag":
                    ReleaseCapture();
                    SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
                    break;
            }
        }

        private void PostState()
        {
            if (_core == null) return;
            try
            {
                _core.PostWebMessageAsString(
                    WindowState == FormWindowState.Maximized ? "state:max" : "state:normal");
            }
            catch { /* 页面尚未就绪 */ }
        }

        private void OnShellResize(object sender, EventArgs e)
        {
            ApplyWindowShape();
            if (_ctl == null) return;
            _ctl.Bounds = new Rectangle(0, 0, ClientSize.Width, ClientSize.Height);
            try {
                _ctl.RasterizationScale = 1.0;
                _ctl.ZoomFactor = 1.0 / Math.Max(1.0, CurrentDpiScale());
            } catch { }
            // WebView2 铺满后要把缩放热区重新盖到最上层
            LayoutResizeBorders();
            PostState();
        }

        protected override void WndProc(ref Message m)
        {
            const int WM_NCCALCSIZE = 0x0083;

            // 保留 WS_THICKFRAME 的拖拽缩放，但让客户区铺满整个窗口，
            // 否则四边会留出约 7px 的非客户区（深色主题下露出浅色底）。
            if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
            {
                m.Result = IntPtr.Zero;
                return;
            }

            if (m.Msg == WM_HOTKEY)
            {
                HandleHotkey(m.WParam.ToInt32());
                return;
            }

            if (m.Msg == WM_GETMINMAXINFO)
            {
                MINMAXINFO mmi = (MINMAXINFO)Marshal.PtrToStructure(m.LParam, typeof(MINMAXINFO));
                Screen scr = Screen.FromHandle(Handle);
                Rectangle wa = scr.WorkingArea;
                Rectangle mb = scr.Bounds;

                mmi.ptMaxPosition.X = wa.X - mb.X;
                mmi.ptMaxPosition.Y = wa.Y - mb.Y;
                mmi.ptMaxSize.X = wa.Width;
                mmi.ptMaxSize.Y = wa.Height;
                mmi.ptMinTrackSize.X = MinimumSize.Width;
                mmi.ptMinTrackSize.Y = MinimumSize.Height;

                Marshal.StructureToPtr(mmi, m.LParam, true);
                return;
            }

            base.WndProc(ref m);
        }

        /* ---------------- 窗口几何记忆 ---------------- */

        private string StateFile
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "OneForDone", "window.v2.txt");
            }
        }

        private void RestoreBoundsFromDisk()
        {
            try
            {
                if (!File.Exists(StateFile)) { CenterToScreen(); return; }
                string[] p = File.ReadAllText(StateFile).Split(',');
                if (p.Length < 4) { CenterToScreen(); return; }

                int x = int.Parse(p[0]);
                int y = int.Parse(p[1]);
                int w = int.Parse(p[2]);
                int h = int.Parse(p[3]);

                // 文件里存的是物理像素，这里只做异常值兜底，真正的下限由 MinimumSize 管
                Rectangle r = new Rectangle(x, y, Math.Max(w, 400), Math.Max(h, 400));
                bool visible = false;
                foreach (Screen s in Screen.AllScreens)
                {
                    if (s.WorkingArea.IntersectsWith(r)) { visible = true; break; }
                }

                if (visible) { StartPosition = FormStartPosition.Manual; Bounds = r; _restored = true; }
                else CenterToScreen();
            }
            catch { CenterToScreen(); }
        }

        private void OnShellClosing(object sender, FormClosingEventArgs e)
        {
            try
            {
                Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                Directory.CreateDirectory(Path.GetDirectoryName(StateFile));
                File.WriteAllText(StateFile, string.Format("{0},{1},{2},{3}", r.X, r.Y, r.Width, r.Height));
            }
            catch { /* 记不住就算了 */ }
        }

        private void Fail(string message)
        {
            MessageBox.Show(message, "OneForDone — 自托管任务清单",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
