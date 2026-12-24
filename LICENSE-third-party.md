# 第三方组件许可 / Third-party licenses

OneForDone 本体以 AGPL-3.0 发布（见 [LICENSE](LICENSE)）。以下第三方组件保留其各自许可：

## Lucide 图标（ISC / MIT）

`web/assets/icons.js` 与 `web/assets/habit-stat-icons.js` 中的图标矢量数据来自
[Lucide](https://lucide.dev) 1.96.0（`lucide-static`），由 `tools/generate-icons.py`
按 `tools/icon-map.json` 的映射生成。Lucide 以 ISC 许可发布；其中源自 Feather
项目的图标以 MIT 许可发布。

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

Feather 派生图标（calendar、check、clock、code、download、info、italic、
link、loader、lock、minus、percent、plus、rss、search、server、share、
smartphone、smile、square、tag、trash-2、type、upload、x、zoom-in 等）：

```
The MIT License (MIT)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Inter 字体（SIL OFL 1.1）

`web/assets/fonts/Inter-Regular.ttf`、`Inter-Bold.ttf` 为
[Inter](https://rsms.me/inter/) 字体，以 SIL Open Font License 1.1 发布，
可自由使用、修改与再分发（不得单独出售字体本身）。

## 节假日数据（MIT）

`web/assets/holidays.js` 的中国法定节假日/调休数据导出自
[lunar-javascript](https://github.com/6tail/lunar-javascript) 1.7.7 的
HolidayUtil（作者 6tail，MIT 许可）。

## 服务端依赖（MIT）

`server/` 运行时依赖 Fastify、`@fastify/cors`、`@fastify/helmet`、`ws`，
均为 MIT 许可，通过 npm 安装，不随仓库分发源码。

## Microsoft WebView2（专有，构建时自备）

Windows 壳 `app/` 构建时需要 Microsoft WebView2 SDK 的
`Microsoft.Web.WebView2.Core.dll` 与 `WebView2Loader.dll`。这两个 DLL
不随本仓库分发，请按 [app/README.md](app/README.md) 从 NuGet 自行下载，
其使用受 Microsoft 的许可条款约束。

## 自制素材

主题预览图、头像、布局示意图、提示音（`web/assets/sounds/*.wav`，代码合成
正弦提示音）与 `docs/` 宣传图均为本项目自制，随 AGPL-3.0 发布。
