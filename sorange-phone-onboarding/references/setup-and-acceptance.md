# 安装、设置与验收细节

## 本机入口与基线

优先读当前运行进程、LaunchAgent 和节点配置的非敏感字段，不扫描缓存选最新包。已知位置仅供定位，执行时重新核对：

- ADB：`/Users/nemo/.local/share/talentcontrol-android-sdk/platform-tools/adb`，其次 PATH。沿用节点正在使用的版本，不默认升级或 `adb kill-server`。
- 节点配置：`/Users/nemo/Documents/ChatGPT/SOrange/.local/phone-node.json`。只读取所需 `nodeId`、`baseUrl`、`adbPath`、`stateDirectory`；不打印 token，不复制登录态。
- 当前源码：`/Users/nemo/Documents/ChatGPT/Meeseeks`；服务端：相邻 `Meeseeks-cloud`。位置以当前环境为准。
- 当前事实入口：`docs/features/2026-10-23-meeseeks-phone-workbench.md`、`docs/features/2026-10-17-android-device-control.md`；虚拟屏机制为 `packages/dsh-sorange-tool-android/resources/UI-DUMP.md`。先读最新状态，再与真实运行身份核对，阶段候选记录不能代替现网。

建立本次私有证据目录，保存 before／after JSON、包摘要、管理 requestId／终态、实际画面和验收结果。保留原亮度、音量／勿扰、超时、常亮、默认／启用输入法值。不采集无关聊天，不将报告存入本 Skill。

```sh
# 指向本次实际加载的 Skill 目录：仓库副本或 Codex 安装副本均可。
SKILL_DIR=/absolute/path/to/sorange-phone-onboarding
python3 "$SKILL_DIR/scripts/inspect_phone.py" \
  --serial HARDWARE_SERIAL --transport CURRENT_ADB_TRANSPORT \
  --out /absolute/private-task-dir/before.json
```

脚本只读，不安装、配对、重连、设置或创建屏幕。核验序列号并保存精简系统事实；不证明云端注册、独占、登录或虚拟屏能力。

## USB／无线调试

优先在已有节点管理入口做配对／连接。已授权且需本机 ADB 时用同一个节点的 ADB server 用户与密钥；不另开 server 或覆盖 `adbkey`。

1. USB 连线、手机解锁，开启开发者选项／USB 调试，并由用户在手机上允许该电脑。读 `adb devices -l`，拒绝把 unauthorized/offline 当成功。
2. 无线调试需手机与节点可互通。最新配对弹窗给出 `IP:PAIR_PORT` 和六位码；无线调试主页面／`adb mdns services` 的 `_adb-tls-connect._tcp` 给的是 **CONNECT_PORT**。不能混用，也不能把缺端口 IP 当有效配对地址。
3. `adb pair IP:PAIR_PORT` 通过 stdin／交互输入当前码，避免进入命令历史、日志或长期文件。成功后用 `adb connect IP:CONNECT_PORT`，或由原节点发现连接。TLS 配对不等于调试已连接。
4. 用当前 transport 的 `getprop ro.serialno`／`ro.boot.serialno` 确认目标。IP 与 mDNS 两条 transport 可指向同一手机，只注册一次。
5. 失败时读取一次原管理终态、mDNS 和连接状态。端口关闭而弹窗还在，不断言用户关了弹窗；区分节点网络、当前端口、过期码与服务可达性。已配对却无连接服务，可请用户关弹窗再重开无线调试，不重复索码。只请求当前缺少的信息。

不用随机扫整网端口、反复过期配对或重启全部手机来恢复一台新手机。

## 安装包、输入法与版本

记录型号、Android release／API、固件 fingerprint、`wm size`／`wm density`。版本号不证明虚拟屏可用，也不自动触发 OTA／刷机。固件变化后重验相关能力。

### 自动化输入法

目标包 `io.appium.settings`，组件 `io.appium.settings/.UnicodeIME`。先查 `pm path`、`dumpsys package`、`ime list -a -s`、`settings get secure default_input_method` 和 `enabled_input_methods`；已满足则跳过安装。

优先已有核验包。需新下载时从 Appium 官方 `io.appium.settings` 发布源核对，记录版本、签名证书和 SHA-256，不从不明 APK 站下载。历史验证包在 `/Users/nemo/Documents/ChatGPT/SOrange/.local/unicode-ime-apple-20261103/appium-settings-peer-8.4.1.apk`，版本 8.4.1／code 199，SHA-256 `9f80de249464b2c8ebde081ec194390af6d9cddc42d831e3f39b1efe90f9b4c1`；这是既有样本，不是升级目标。使用前实查文件及兼容性，不向 Skill 复制 APK。

2026-11-07 的只读脚本实测又发现 OnePlus 8／IN2010 为 Android 13／API 33、已安装 IME 8.5.3／code 207。它说明实际版本会演进，不能拿上述 8.4.1 样本去降级；安装目标应与本次认可且适配的包匹配，不以版本号最大为选择依据。

```sh
# ADB、TRANSPORT、APK 必须为本次核验值；逐条执行并核对。
"$ADB" -s "$TRANSPORT" install -r "$APK"
"$ADB" -s "$TRANSPORT" shell ime enable io.appium.settings/.UnicodeIME
"$ADB" -s "$TRANSPORT" shell ime list -a -s
"$ADB" -s "$TRANSPORT" shell settings get secure default_input_method
```

保持原默认输入法与正常软键盘，不永久选择 UnicodeIME／EmptyIME。手机安装确认按当前截图处理。签名冲突、降级或不兼容时停止该安装，不卸载清数据来绕过。

主屏文字用产品 `android.input_text` 临时切 UnicodeIME、等编辑连接、按 modified UTF-7 输入并 finally 恢复；不用原始 `input text 中文` 替代。App 虚拟屏用本 App 步骤 `input`、该屏正常软键盘或已授权剪贴板，全局主屏 IME 输入不能证明虚拟屏输入成功。小红书标题沿当前 App 说明只粘贴。

### 虚拟屏和投屏组件

虚拟屏不是另一个普通用户 APK。节点 Artifact 自带 `resources/ui-dump.jar`（PhoneExecutor／PhoneScreen／PhoneDisplay）和 `scrcpy-server-*`，原 Host 在租约与物理锁内按内容摘要部署，JAR 设备路径为 `/data/local/tmp/sorange-ui-<sha256>.jar`。沿原 `run_apps`／观看入口使用，不复制任意 JAR 启动第二控制进程。

核对实际节点进程的 Artifact 路径／清单摘要、云端 runtime 心跳与可信目录，检查资源存在。Node 版本以该包要求为准；当前文档记录 `^22.19` 或 `>=24`，不是无条件升级指令。

节点已支持这台手机就不更新共享节点。确需更新，先完成原维护准入、排空与授权，再用 `node_upgrade`；离线包沿 `scripts/package-phone-node-upgrade.mjs --artifact <明确包> --output <新目录>`，包内 `node-install.py` 只接原受权 `--receipt` 或 `--bootstrap`。保留旧包／配置与回退证据，安装器成功还须有目标真实心跳。不可直接运行源码 resources 的安装器当完整安装包，不顺带重启用户桌面 App。

普通接入不安装 `phone-policy.apk` 或登记 device owner。该组件仅为另行授权、固件匹配并实测的 C 业务保护，不是虚拟屏依赖。

## 最低亮度、静音和常亮

以下命令只在新手机已获得维护／控制独占后使用。先保留原值，逐台核对固件支持与实际响应。

### 亮度

先读该固件亮度范围，确定 `MIN_BRIGHTNESS`；只在已验证会归一到有效最小值的固件上使用 0。

```sh
"$ADB" -s "$TRANSPORT" shell dumpsys display
"$ADB" -s "$TRANSPORT" shell settings put system screen_brightness_mode 0
"$ADB" -s "$TRANSPORT" shell settings put system screen_brightness "$MIN_BRIGHTNESS"
"$ADB" -s "$TRANSPORT" shell settings get system screen_brightness
"$ADB" -s "$TRANSPORT" shell dumpsys display
```

从屏幕配置／读回确定实际最小值。本用户两台 OnePlus 曾把请求 0 归一为 16；该固件读回 16 可为最低，不要求所有 Android 必须 16 或 0。确认自动亮度为 0，并查看实际屏幕状态。

### 声音

用系统支持的命令／设置页关闭媒体、铃声、通知、系统、闹钟等适用声音，并按要求启用勿扰（已验证固件 `zen_mode=2`）。例如当前固件支持时：

```sh
"$ADB" -s "$TRANSPORT" shell media volume --stream 3 --set 0
"$ADB" -s "$TRANSPORT" shell settings put global zen_mode 2
"$ADB" -s "$TRANSPORT" shell dumpsys audio
"$ADB" -s "$TRANSPORT" shell settings get global zen_mode
```

不能只设媒体流就宣布全机静音。逐个检查 SYSTEM／RING／MUSIC／ALARM／NOTIFICATION 及其他适用输出流的音量／`Muted`。出现 `WRITE_SETTINGS` 拒绝时，不凭退出码宣告成功；改走该机设置页或支持的命令后回读。保存各流原音量／勿扰以便恢复。关闭声音不等于封禁麦克风，不混入 C 策略。

### 常亮

```sh
"$ADB" -s "$TRANSPORT" shell svc power stayon true
"$ADB" -s "$TRANSPORT" shell settings get global stay_on_while_plugged_in
"$ADB" -s "$TRANSPORT" shell dumpsys power
```

确认 `mIsPowered=true`、当前电源类型涵盖在 bitmask、`mStayOn=true`。已验证固件可能为 7 或 15，不要求二者相等。超时可设固件接受的最长值／设置页“永不”，再回读；不把 `2147483647` 当所有设备可靠的永不息屏。交付说明接电常亮；断电不保证永不息屏，不为此移除密码或锁屏策略。

## SOrange 注册与命名

优先现有业务总控 UI／CLI。需 API 时先核对当前服务路由。以下为 2026-11-07 源码入口，前缀 `/api/sorange`，走原账号认证及管理权限，不直接改数据库：

- `GET /super-control/teams-workspaces`：节点／设备目录。
- `POST /super-control/phone-nodes/{nodeId}/operations`：原管理请求，用稳定唯一 `requestId`。`operation=node_pair` payload `{address,code}`；`node_connect` 为 `{address}`；`node_refresh` 为 `{}`。用 `GET /super-control/phone-operations/{requestId}` 查原终态，unknown 不算成功。
- `POST /super-control/phone-nodes/{nodeId}/devices`：源码注册 body `{serialNumber,name?}`。若现网协议不同，读取同服务当前契约和最新 discovery，不猜另一套 body 或并行创建两条记录。
- `PATCH /super-control/phones/{deviceId}` body `{name}`：纠正自动组合名；保留 ID／绑定，不删除重建。

查目录去重，水果或动物单选，例如“山竹”“水獭”，不用“山竹考拉”“石榴水獭”。用户指定现有名字优先，不顺带改其他设备。最后回读云端节点／serial／deviceId／名字／在线心跳。

只要求注册时可交付“已注册、未出租”。目标账号、工作台、权限、期限已获授权才分配租约；不复制他人租约、提升权限或开放 C。

## 验收与交付

| 项目 | 必须看到的事实 |
| --- | --- |
| 身份与版本 | serial、型号、Android/API/固件；IME APK；实际节点 Artifact；桌面 App 和实际 android-control 版本 |
| 连接／注册 | ADB device；目标节点同一 serial 只有一个资产；稳定 ID 和单一水果／动物名；在线心跳 |
| 输入法 | UnicodeIME 安装启用，原默认保持；主屏中文实际回读并恢复 |
| 设备偏好 | 手动最低亮度；适用流静音；接电且 mStayOn=true；超时值与限制准确记录 |
| 主屏观看 | 正确账号与设备的当前主屏出画，非旧截图或他机画面 |
| App 虚拟屏 | 原控制 API 创建实际 package/display，原图、尺寸和操作目标一致；中文出现在本屏 |
| 多 App（如需） | 两个实际不同 display，逐屏观察与定向操作、不串屏；系统键盘段按当前约束执行 |
| 收尾 | 只清本次文字、还原旧草稿；恢复原 IME；释放本次控制和 App 屏，核对资源退场 |

使用可丢弃输入框或保留旧草稿，不靠发消息、发帖、清数据或登录其他账号验收。观看不自动取得控制或创建虚拟屏；关闭观看不等于 App 资源已释放。不关闭别人屏幕，不把一小时兜底回收当即时释放验证。

`ADD_TRUSTED_DISPLAY` 表示该系统未提供所需可信屏能力；历史一台 Android 12 失败不能推导全版本必败，也不能凭版本号宣布支持。`NoSuchMethodError` 核对 helper 与 API 兼容；`screen_not_created` 后不继续坐标输入。主屏可用而虚拟屏失败时分别报告；在已授权范围处理升级／修复，之后重验。

按台列出结果与未完成项。未实际执行手机验收时，只能说流程／Skill 已整理验证，不能说手机配置已再次完成。
