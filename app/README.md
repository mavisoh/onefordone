# OneForDone Windows 桌面壳

.NET Framework 4.6.2 + WebView2 的原生外壳：把 `../web/` 前端装进一个
Windows 窗口，带托盘、全局快捷键、小部件与本地提醒。前端资源构建时
自动同步到输出目录的 `www/`。

## 前置：WebView2 SDK DLL（不随仓库分发）

仓库里不包含 Microsoft 的 DLL。构建前请下载 NuGet 包
[`Microsoft.Web.WebView2`](https://www.nuget.org/packages/Microsoft.Web.WebView2)，
解压后把下面两个文件放到 `app/vendor/`：

| 文件 | 在包里的位置 |
| --- | --- |
| `Microsoft.Web.WebView2.Core.dll` | `lib/net462/Microsoft.Web.WebView2.Core.dll` |
| `WebView2Loader.dll` | `runtimes/win-x64/native/WebView2Loader.dll` |

也可以用任意 NuGet 客户端拉取后拷贝。运行时目标机器需要安装
[WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)
（Windows 11 与较新的 Windows 10 已自带）。

## 构建

需要 Windows + .NET SDK（net462 目标依赖 Windows 参考程序集）：

```bash
./build.sh            # 输出到 ../dist/OneForDone/，含 OneForDone.exe 与 www/
```

或直接 `dotnet build -c Release`。`dist/` 不进仓库，发布走 GitHub Releases。
