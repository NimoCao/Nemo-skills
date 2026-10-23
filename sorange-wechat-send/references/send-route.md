# 已验证的微信发送入口

2026-10-21，1 号机原始分辨率为 1080×2400。以下是入口与定位线索，坐标仅帮助识别；操作前以当前截图为准。工具展示图片可能缩放，应按返回的原始尺寸换算。

## 文件

1. `stage /absolute/file.pptx --as-name 'SOrange-产品与解决方案-草稿版-v0.2.pptx'`。推送到 `/sdcard/Download/`，校验两端 SHA-256。名字已存在且内容相同则复用；内容不同会拒绝覆盖，换版本名即可。
2. 群聊天输入框为空时，右侧 `+` → 向左滑扩展面板一页 → **文件**。
3. **手机文件** → **选取** → Android 系统选择器，通常停在**下载**。
4. 用 `snapshot --xml` 读取完整附件名，在对应文件标题/卡片上点击，避开右上角的预览图标。
5. 回到微信会显示**已选中 1 个文件**，检查名称、大小和数量，点击绿色**发送**。这一步在已验证版本直接发送，无须等待另一个确认框。
6. 回到同一群核对文件气泡及发送状态，需要备注再发单独的文字。

当时的定位：底部 `+` 约 `(1016,2277)`；第二页**文件**约 `(415,2010)`；**手机文件**页签约 `(735,274)`；**选取**约 `(540,1276)`。这些控件会因键盘、草稿和系统栏变化而移动，不串联回放历史坐标。

## 图片

复用同一群定位及成功核验，图片选择路径需依据当前画面完成；本次只验证过相册入口，未实际发送图片。

1. `stage /absolute/image.png --image` 将图片传至 `/sdcard/Pictures/SOrange/` 并触发媒体扫描。校验返回的文件名和 SHA-256。
2. 聊天 `+` → **相册**。选择对应相册/新图片，打开预览确认实际内容、数量及方向；不能仅凭“第一张”推断。
3. 用户要求原图时选中微信**原图**选项。用户只要图片时走相册；若明确要求图片文件，则按文件流程发送。
4. 点击当前画面的发送按钮，在群内确认图片气泡且没有加载/失败标记。多张图片核对数量。
5. 如相册暂未索引，先看当前相册和媒体扫描结果，不通过多次盲选重试。必要时从系统图片选择器按文件名定位。

## 文字与附言

当前聊天输入框已聚焦后：

```bash
python3 /Users/nemo/.codex/skills/sorange-wechat-send/scripts/phone.py --session /absolute/session-dir text --text-file /absolute/message.txt --expect com.tencent.mm --tag message-draft
```

脚本首次输入前保存原输入法，切换并回读 UnicodeIME，支持中文、空格、换行、引号、`&`、字面量 `%s`。核对截图中的完整原文，再点击当前**发送**按钮。不会把编码串当作正文。

常用草稿说明按当前文件调整，例如：“这是 SOrange 产品与解决方案 PPT 的草稿版 v0.2，供内部讨论。”这只是参考，不是每次必发的固定消息。

```bash
python3 /Users/nemo/.codex/skills/sorange-wechat-send/scripts/phone.py --session /absolute/session-dir restore-ime
```

## 单步动作示例

```bash
python3 /Users/nemo/.codex/skills/sorange-wechat-send/scripts/phone.py --session /absolute/session-dir tap 1016 2277 --expect com.tencent.mm --tag menu
python3 /Users/nemo/.codex/skills/sorange-wechat-send/scripts/phone.py --session /absolute/session-dir swipe 940 1900 130 1900 --expect com.tencent.mm --tag menu-page2
```

`--expect` 可以写包名或精确 Activity，例如 `com.google.android.documentsui`。截图和前台结果已一并返回；只有系统选择器需要完整文件名等信息时再加 `--xml`。
