# ChipRelay 1.2.0 · SOS 接入与验收

**SOS 已接入。**　团队版提供 SOS 连接器。企业启用时，分别核对本站许可、工程登记、工作区、受控修订和专用回执权限。以下步骤用于站点配置与验收，IC251 试点的实测结果见《SOS 验证记录》。

## 接入后，工程师能做什么

在团队服务的「SOS 版本库」选中芯片项目，点「核对工作区」。系统从 SOS 获取对象状态和签入历史，再把指定修订导出到临时目录，与工作区内容比对。负责人可以预览差异、确认基线、追踪受影响的模块。已批准的阶段可以按站点策略签入专用回执。

版本控制仍由 SOS 管理。设计师在 Virtuoso 和 SOS 客户端编辑、签出、签入和更新设计。ChipRelay 读取管理员列出的对象，在工程和阶段评审中校验版本。接入走 Linux 上的 soscmd，不依赖 Virtuoso 窗口或菜单。单机 HTML 仅展示接入步骤。

## 1　先核对客户端与服务

使用受信任的服务主机和专用系统账号。建议 Node.js 24、Linux Python 3.9 以上、站点已授权的 SOS 客户端和可读工作区。Windows 通过 WSL 调用已安装的 Linux 客户端。下文的主机、目录、用户、项目及对象均为示例，按本单位的实际配置替换。

在解压目录运行。Linux 主机可执行

    node sos/site.cjs --env /etc/relay/sos-environment.sh

Windows 主机可执行

    node sos/site.cjs --wsl Rocky9 --env /etc/relay/sos-environment.sh

- version 表示客户端能运行。virtuosoAdapter 表示找到厂商集成脚本。它无法确认某个 Virtuoso 会话的菜单是否加载。
- serverList 来自只读的 sosadmin list。empty 表示本次无返回条目，nonempty 表示有输出，unavailable 表示命令缺失、超时或有诊断。registryEntries 仅统计客户端本地登记目录中的条目。两项均无法证明项目可读。
- workareaVerified 在此步为 false。继续操作要有真实授权、已登记并可访问的服务器、已展开的工作区。服务、许可、站点脚本或客户端异常由 EDA 管理员按厂商流程处理。请勿在项目 JSON 内保存许可证、密码或令牌。
- IC251 使用独立的原厂适配器。管理员可在已批准的测试库核对 CLIOSOFT_DIR、scripts/cds_sosviadfII.il、库的 cdsinfo.tag 和启动日志。不要批量修改现有库的 DMTYPE。本工具不会写 .cdsinit 或更改库的 DM 类型。

### 读懂许可状态

0.19.0 的 site 和 health 使用与 soscmd 同目录的 lmutil，只查询受信任环境变量 CLIOLMD_LICENSE_FILE 指定的来源。没有配置该变量时不探测其他主机。结果只返回功能名、查询时间、状态和 checkoutVerified=false。即使主服务离线也会独立检查许可。服务端不会通过这个诊断接口返回地址、用户名或授权文件内容。

| 状态 | 现场处理 |
|---|---|
| advertised | 许可服务列出了空闲席位。继续由真实客户端签出并核对受控对象 |
| busy | 等待可用席位，再重新核对 |
| unreachable、timeout、daemon_down | 检查许可主服务、cliolmd、站点地址与网络 |
| no_feature、expired、rejected | 由企业许可管理员或厂商核对产品、有效期与授权文件 |
| not_configured、tool_missing | 核对管理员选择的环境脚本和配套 lmutil |
| ambiguous、unknown | 在站点核对多许可池或未知格式。界面不会推定可用 |

站点另有浮动许可时，用已有受信任脚本设置 CLIOLMD_LICENSE_FILE，在 --env 或 --env-file 指定该脚本。不要在工程、浏览器或分享文件中录入授权信息。对 site、health 的查询不会取得席位，配置了可用席位仍需实际核验工作区和版本。27018 记录的是最近一次客户端失败，时间与当前许可查询分开显示。

## 1.1　区分主服务、工程库和工作区

先用管理接口检查已经登记的实际服务器和工程。命令不创建服务或项目。

    node sos/site.cjs --env /etc/relay/sos-environment.sh --server EDA_SOS --project chip_a

service 为 running 仅表示原厂主服务应答。repository 为 verified 表示 SOS Manager 返回了指定服务下的同名工程和仓库目录。未传工作区时会显示 missing。团队版进入「SOS 版本库 → 连接诊断」，能看到工作区是否可定位。只有「核对工作区」成功后才能确认具体修订。诊断显示的 27018 来自最近一轮客户端日志，不能替代下一次签出验证。原始日志、主机绝对路径及许可数据不会通过此接口返回。

使用非标准仓库目录时，给第 2 节的生成命令同时增加 --server EDA_SOS --project chip_a。生成器会将核对过的服务与路径摘要写入 repoId，并启用 verifyManager。此后服务端会核对 Manager 当前登记、历史中的实际项目路径和对象内容。手工配置也可指定这两个字段。只有传统的 <服务器>.rep/<项目> 路径可在不查询 Manager 的模式下使用。

    node sos/connector.cjs ./chip-a.sos.json CHIP_A health

返回码 3 表示管理服务、工程或工作区尚未全部就绪。返回码 0 表示管理端和工作区定位正常，仍需通过 inspect 核对受控版本。

## 2　生成只读配置

先在 ChipRelay 团队项目中建立模块和依赖，确认项目编号、负责人账号和 M1、M2 等模块编号。使用已有的 SOS 工作区，明确列出设计文件、测试台和需要受控的模型清单。服务端会核对每个对象的仓库身份，无法识别时停止。

    node sos/site.cjs --env /etc/relay/sos-environment.sh --root /srv/relay-wa/chip_a --object M1=design/clock.cir --object M1=verification/clock_test.scs --object M2=design/divider.cir --pid CHIP_A --owner design_lead --save ./chip-a.sos.json

Windows 在命令中追加 --wsl Rocky9。环境脚本和工作区仍使用 Linux 绝对路径，--save 使用 Node 主机路径。工作区应是 findwaroot 指向的根目录。生成器只创建新配置，拒绝覆盖。它只读取受控对象，不会修改项目数据库或写入 SOS。

也可从 sos/config.example.json 复制配置，按项目编号合并到 projects 下。Windows 将 transport 改为 wsl 并设置顶层 distribution。envFile 是服务端信任且可执行的环境脚本。配置和脚本都应限制为管理员可写。服务账号需要工作区读取权限、临时目录和可写的 HOME/.cache/ 或 XDG_CACHE_HOME，以保存进程锁。集群所有副本使用相同配置、数据库和服务账号，建议在同一主机运行。启用 systemd 的 ProtectHome 时请把环境和缓存移到服务可访问的受管目录。

    node sos/connector.cjs ./chip-a.sos.json CHIP_A version
    node sos/connector.cjs ./chip-a.sos.json CHIP_A inspect

inspect 读取状态、历史和摘要，输出含项目内信息，请留在企业内网。返回码 0 表示已核对，2 表示工作区存在阻断项，1 表示配置或读取失败。建议先在隔离项目验收。

## 3　接入团队服务

管理员将配置保存在站点私有目录。Linux 新测试服务的启动示例

    RELAY_SOS_CONFIG=/etc/relay/site-sos.json RELAY_DATA=/var/lib/chiprelay/pilot RELAY_PORT=15736 node server.cjs

Windows PowerShell 新测试服务的启动示例

    $env:RELAY_SOS_CONFIG = (Resolve-Path ./chip-a.sos.json).Path
    $env:RELAY_DATA = Join-Path $env:LOCALAPPDATA ChipRelay-SOS-Pilot
    $env:RELAY_PORT = '15736'
    node server.cjs

可用 http://127.0.0.1:15736 打开测试服务。已有团队数据库接入前请按企业运维手册制作并验证快照。企业集群在服务环境设置 RELAY_SOS_CONFIG，配置在启动时加载。不要将已有数据库降级到无法识别 SOS 工程事件的旧版本。

## 4　冻结与复验

1. 项目成员在「SOS 版本库」点「核对工作区」。看清来源、相对路径、RSO、Item ID、修订号、Rev ID 和摘要。签入历史从「查看历史」进入。页面显示核验时刻，查看存档不会触发实时连接。
2. 有签出、其他工作区锁定、本地改动、更新修订、RSO 偏离或导出内容不一致时，先由设计人员在 SOS 处理。平台不会强制覆盖、自动解锁或替用户切换修订。
3. 项目负责人审阅变更和上下游影响，填写理由并确认。服务端再次读取现场。首次绑定也需要复验。历史测量和评审保留在工程日志中，相关模块的旧验收计划、验证单和证据将按版本失效。无关模块保留原有效结果。
4. 按上游到下游的顺序重新导出模板、执行验证、回传数据和独立复核。提交证据、批准阶段和推进里程碑前会重新核对。连接中断或移除配置时，已绑定项目仍保留历史，暂停涉及新证据和放行的操作。
5. 如果只需要查看版本，保持 allowDownload 为 false。管理员开启后，项目负责人和设计成员可取回已配置文件的历史副本，每份最大 8 MB。只读成员和独立复核角色不能直接下载。包对象只核验内容，不提供浏览器整包下载。

## 5　可选回写

默认关闭。仅在独立工作区为每个项目预先纳管一个专用 JSON 文件，例如 review/chip-a.chiprelay.json。在该项目配置增加以下两项，并由管理员授予服务账号对该回执的签出、签入权限。

    "dedicated": true,
    "receiptPath": "review/chip-a.chiprelay.json"

当前基线须完成独立阶段审批。负责人再次核对工作区后明确点击「回写审批回执」。回执包含工程和管理版本、阶段、基线摘要、复核人、时间、模块状态及结果摘要。程序先核对现有回执，使用 co -Novr 签出，写入后用 ci 签入，再用 exportrev 重新核对。不会将设计文件、原始测量、全部日志或 AI 对话写入回执。

### 签入后断线或回执未确认

出现超时、连接中断或签入未确认时，项目负责人打开「SOS 版本库 → 查看存档 → 回执签入记录」，点击对应条目的「只读核对」。本操作只读取 SOS，确认成功时会将 ChipRelay 本地回执记录更新为已核验。服务恢复后仍可执行。正常发送中的请求保留 15 分钟保护期，避免两个副本同时写入。

| 核对结果 | 负责人如何处理 |
|---|---|
| 已核验 Rn | 最新受控修订与审批摘要相符。保留当前修订，不再签出 |
| 尚未签入本次内容 | 核实当前仍是签入前的同一修订。需继续时选择「重新确认签入」。系统会复查工程基线、独立审批、受控对象及回执原版本 |
| 来源、修订、RSO 或内容不符 | 请在 SOS 查看变更人和历史。不能覆盖第三方新修订，也不要手工修改数据库让状态通过 |
| 签出、锁或本地改动 | 由持锁人和管理员处理现有工作区，完成后重新核对。ChipRelay 不会自动解锁或撤销改动 |
| 连接器中止、异常退出、无响应内容或响应不完整 | 对照报错阶段排查服务环境与主机状态。回写中断先核对记录，系统不会自动重发写请求 |

核对对象为专用文件的当前受控修订。若已被后续修订取代，需在 SOS 原厂历史中复查。服务端校验项目、仓库、回执路径、Item ID、RSO、修订号、Rev ID 和导出内容摘要。签入前快照随团队数据库备份，恢复时校验摘要及记录关联。0.19.0 和更早的历史回执仍可查看，缺少签入前快照的记录需人工核实，不能自动补写或按新流程恢复。

该功能仍要求专用工作区、已启用回写且由项目负责人操作。只读核对不审批工程，不会签入设计。管理员可用 node qa/sos-transport.cjs 验证连接器异常，使用 npm run test:sos 执行临时工作区测试。

## 6　企业试点验收清单

| 检查项 | 验收要求 |
|---|---|
| 现场身份 | 用目标客户端核对工作区、服务、项目、对象 ID、RSO、修订和导出摘要 |
| 选择性复验 | M1 改版后，依赖它的 M2 需复验，独立的 M3 保留有效复核。旧模板和未更新阶段不能放行 |
| 权限与断线 | 只读不能取回源文件，工程师不能确认基线，撤权后的在途请求不返回数据，现场断开时不能放行 |
| 回执 | 在经授权的专用测试库由独立人员审批，核对签出、签入、新修订、重复确认和中断恢复 |
| 备份 | 恢复后重放工程、核对回执和版本映射。篡改影响范围或回执正文必须被检测 |
| 真实设计包 | 在本企业的 Virtuoso、OA 和 SOS 组合上确认打包、导出路径和内容一致后再扩大范围 |

当前适配英语客户端的 8.x / 9.x 命令格式。实际测试范围见随包验证记录。每个项目配置 1 至 128 个不同对象，单文件核对上限 512 MB，拒绝符号链接和无法识别的文件。多个 SOS 项目需分别绑定。当前采用保守策略，有更新版本即阻断，包括仍由 RSO 指向较早修订的情况。项目映射由企业维护，系统无法自动推断全部 OA 层次、PDK 或测试台依赖。阶段批准不代替企业签核。

## 7　复跑固定 RC 试点

以下 Linux 命令仅面向专门建立的 CR18LAB / rc_frontend 测试库。先由 EDA 管理员确认该库与工作区位于当前用户独立的 ChipRelay_IC251_Pilot 目录内。测试不会自动创建或重置公司站点。先加载本单位的受信任 SOS 环境。

    python3 -B sos/bench.py "$HOME/ChipRelay_IC251_Pilot"
    python3 -B sos/pilot.py diagnose --owner lead

第一条命令生成两版固定设计，在临时目录运行 ngspice，写入新的测量目录。第二条命令只读检查服务、项目和工作区，首次运行工作区尚未建立时返回 3。可用以下命令将新实验导出为 ChipRelay 单机档案。实际测量目录以 bench.py 打印结果为准。

    node sos/records.cjs "$HOME/ChipRelay_IC251_Pilot/bench-示例编号" ./新的试点档案.json

取得合法的 clio_sos 授权后，才可在该试点中初始化设计、测试台和回执。命令需要与团队项目匹配的负责人账号。专用项目编号为 IC251_RC。请先在团队项目建立 M1、M2、M3，M2 依赖 M1。下列命令会执行实际纳管。若发现部分签入、既有对象或其他异常，先核实库状态。

    python3 -B sos/pilot.py initialize --owner lead --env-file /etc/relay/sos-environment.sh --confirm IC251_RC

核验成功后，两个工作区分别位于 design-wa 和 review-wa，团队配置在 config/pilot.json。完成首版基线确认和独立复核后，下一条命令只会修改指定试点的滤波输入电阻，签入第二版，核实另一工作区识别到更新，再更新该对象并核验内容。

    python3 -B sos/pilot.py advance --owner lead --env-file /etc/relay/sos-environment.sh --confirm IC251_RC

最后由负责人在团队版确认变更和复验范围。回执仍默认关闭，需要按第 5 节单独配置。试点初始化和改版命令尚待有效授权现场验收。请勿用在生产项目上。

### 两个工作区的一致性复核

initialize 完成后运行第一条命令。完成受控改版与工作区更新后运行第二条。命令只读，失败时不更新工作区。--env-file 在查找 soscmd 和调用 Manager 前生效。

    python3 -B sos/pilot.py qualify --experiment 1 --owner lead --env-file /etc/relay/sos-environment.sh
    python3 -B sos/pilot.py qualify --experiment 2 --owner lead --env-file /etc/relay/sos-environment.sh

仅在两个工作区完整读回六项固定输入、内容符合预期且对象编号、修订、Rev ID、RSO 和摘要逐项相符时返回 verified=true。该检查不含人工审批和专用回执。真实回执仍按第 5 节单独验收。双工作区脚本已通过隔离测试，待有可用授权的现场执行。

## 8　复跑隔离测试

Linux 使用 npm run test:sos。Windows 先将 RELAY_TEST_WSL 设为测试发行版名称。测试程序在临时目录生成独立命令替身，不调用现有 SOS 工作区。额外设置 RELAY_SOS_UI=1 可在安装 playwright-core 和 Chrome 的主机上运行浏览器检查。npm test 执行原有回归测试。
