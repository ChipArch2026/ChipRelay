# 用真实原理图核对一次调参

先在 ChipRelay 根目录运行下面的只读命令。需要 Python 3.9 或更新版本，只用标准库。随包数据可在 Windows 或 Linux 上复核，无需连接模型或启动 EDA。

```bash
python3 -B native/recheck.py native/sample
python3 -B native/recheck.py native/sample/r03
```

Windows 若安装了 Python Launcher，可将 `python3` 换成 `py -3`。三轮分别应有 0、3、3 档负载通过。程序会校验源图快照、候选改动、导出网表、测试台、文件摘要、采样点和各项指标。它从每轮的 1,801 个交流点和 3,101 个瞬态点复算。完整本地工作区还会对照原始 PSF 数据。命令不写文件，不执行样例中的网表。摘要可发现内容变化，无法证明发布者身份。

| 轮次 | 输入管宽度 µm | 偏置 µA | 补偿 pF | 最大功耗 µW | 16 pF 带宽 MHz | 16 pF 相位裕度 | 16 pF 过冲 |
|---|---:|---:|---:|---:|---:|---:|---:|
| r01 | 16 | 24 | 2 | 435.607 | 19.386 | 57.469° | 6.622% |
| r02 | 12 | 12 | 3 | 218.160 | 8.581 | 67.499° | 0.862% |
| r03 | 8 | 12 | 2 | 218.147 | 10.251 | 64.872° | 2.115% |

r01 的三档功耗都超限。r02 达标，r03 在重载下多获得约 1.67 MHz 带宽，同时损失约 2.63° 相位裕度。真实仿真结果只适用于本例，三个样本无法证明全局最优。

## 从 Virtuoso 启动新一轮

在已配置 Cadence 的 Linux 登录 shell 中进入 ChipRelay 根目录。本机实测环境为 WSL 的 ROCKY9_WSL2、Virtuoso IC25.1、Spectre 25.1 和 Python 3.9。需能访问 `cds_root`、`virtuoso`、`spectre`、analogLib、basic 及相应合法许可。随包不提供商用程序、授权或工艺包。

```bash
work=$(mktemp -d "$HOME/ChipRelay.XXXXXXXX")
python3 -B native/bridge.py run --workspace "$work" --id r01 --w 16 --ib 24 --cc 2
python3 -B native/bridge.py run --workspace "$work" --id r02 --w 12 --ib 12 --cc 3
python3 -B native/bridge.py run --workspace "$work" --id r03 --w 8 --ib 12 --cc 2
python3 -B native/recheck.py "$work"
```

用 Linux 原生磁盘上的空目录和英文绝对路径。一个工作区依次运行，每次给出新的 id。id 为字母开头，允许字母、数字和下划线，最多 24 位。每轮均保留原始作业，重复 id 会被拒绝。使用 `result.json` 中的 `candidateLib`、`candidate` 与本轮 `cds.lib` 可定位保存的候选原理图。失败时先检查本轮的 `virtuoso.log` 和 `spectre.log`，再改用新 id 重试。原始日志、OA 库和自有电路资料请留在获准的本地环境。

## 只读查看自有电路或复制改参

以下示例用上一步的 r03 模拟另一个源项目。切换到自己的工程时，分别替换 `--cds-lib`、`--lib`、`--cell`，并只加载可信且已获授权的库。源视图固定为 `schematic`。先保存工程，避免在读取期间编辑源图。

```bash
other=$(mktemp -d "$HOME/ChipRelayCopy.XXXXXXXX")
lib=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["candidateLib"])' "$work/r03/result.json")
src=(--cds-lib "$work/r03/cds.lib" --lib "$lib" --cell CR_r03)
python3 -B native/bridge.py snapshot --workspace "$other" --id inspect "${src[@]}"
python3 -B native/bridge.py copy --workspace "$other" --id variant "${src[@]}" --set M1.w=10u --set M2.w=10u --set CC.c=3p
python3 -B native/bridge.py run --workspace "$other" --id trial "${src[@]}" --w 10 --ib 12 --cc 2
```

- `snapshot` 以只读模式打开并重读原理图，在新工作区生成两次快照和 `evidence.json`。快照列出顶层器件、端口、已存实例属性及连网。它不导出仿真网表。
- `copy` 用 `dbCopyCellView` 复制到工作区新库，按数值设置 CDF 属性，执行 `schCheck`、`dbSave`，关闭并重新读取，再用 OCEAN 导出原生网表。已验证的是 analogLib 无回调的简单数值属性。使用形如 `M1.w=10u` 的非负十进制值，支持后缀 f、p、n、u、m、k、M、G、T。同一属性只写一次。复杂 CDF 联动、表达式、层级和 PDK 器件需另做工艺适配，不能据副本生成成功判定有效电性。
- `run` 在复制改参后要求八管结构、名称、端口、极性、体端连接、参数和模型与本例完全相符。支持 w 取 6、8、10、12、16，ib 取 12、16、20、24，cc 取 2、3、4、5、6。不满足映射就停止，禁止套用教学测试台。
- `ok` 表示所请求操作完成。未执行或不支持的检查返回 `null`。检查 `netlistMatched` 和 `spectre` 后再解释测量结果。源图不变的判断范围是两次顶层电气快照，未比较图形字节或所有下级单元。

## 测量口径与证据

测试台使用 1.8 V、27 ℃ 和公开 MOS1 教学模型。它在独立的 `harness.spectre` 中原样嵌入 `netlist` 的器件语句，分别接入 5、8、16 pF。交流测试以低通反馈建立直流工作点，检查交流反馈隔离后寻找唯一向下的 0 dB 交越。瞬态采用单位增益跟随，输入在 10 至 11 ns 从 0.9 V 升至 1.0 V。

| 指标 | 判据 |
|---|---|
| 1 Hz 增益、单位增益频率、相位裕度 | ≥ 50 dB、≥ 5 MHz、≥ 60° |
| 10 至 300 ns 正过冲 | 相对 100 mV 阶跃 ≤ 6% |
| 200 至 300 ns 最大绝对目标误差 | 相对 100 mV 阶跃 ≤ 0.1% |
| 5 ns 静态功耗、初始输出偏差 | ≤ 400 µW、≤ 5 mV |

优化器另以 250 µW 为目标。测量结果不包含工艺角、温度范围、失配、版图寄生或可靠性签核。

每轮 `request.json` 记录改动，`source.tsv`、`source-after.tsv`、`candidate.tsv` 为读回值，`evidence.json` 汇总结构，`ac.csv` 和 `waveforms.csv` 保存波形，`metrics.json` 保存原始测量，`result.json` 包含指标、通过数及源文件摘要。公开样本保留原始摘要，剔除了日志、OA 库及环境文件。
