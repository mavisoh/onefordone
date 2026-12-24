#!/usr/bin/env bash
# 构建 Windows 桌面壳：编译宿主 + 同步 web/ 前端到 dist/OneForDone/www
# 前置：.NET SDK（Windows 上构建 net462 目标），以及 app/vendor/ 下的
#       Microsoft.Web.WebView2.Core.dll / WebView2Loader.dll（下载方式见 app/README.md）
# 用法：./build.sh [额外的 dotnet build 参数]
set -e
cd "$(dirname "$0")"
for dll in vendor/Microsoft.Web.WebView2.Core.dll vendor/WebView2Loader.dll; do
  [ -f "$dll" ] || { echo "缺少 $dll —— 请按 app/README.md 从 NuGet 包 Microsoft.Web.WebView2 下载后放到 app/vendor/"; exit 1; }
done
command -v dotnet >/dev/null || { echo "找不到 dotnet，请先安装 .NET SDK"; exit 1; }
echo "==> 使用 SDK: $(dotnet --version)"
dotnet build -c Release -o ../dist/OneForDone "$@"
echo "==> 产物：$(cd ../dist/OneForDone && pwd)"
ls -la ../dist/OneForDone/*.exe
echo "==> 前端：$(find ../dist/OneForDone/www -type f | wc -l) 个文件"
