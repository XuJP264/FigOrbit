# 用 Python 和命令行运行 FigOrbit

在自己的电脑上将 1–3 幅结构图与现有坐标配准。Python 客户端通过标准输入调用与浏览器共用的 JavaScript 匹配、质检和取色代码。可在没有浏览器和 GPU 的环境中运行。每批复用一个 Node 进程。

## 直接试跑

在仓库根目录执行下列命令。需要 Python 3.10+ 和 Node.js 22.14+。保留 npm 开发依赖，其中包含图像解码器和 Mol* 校验器。若已运行过 npm ci，可跳过第一行。

~~~sh
npm ci
PYTHONPATH=python python -m figorbit batch python/example.json -o results.json
PYTHONPATH=python python -m unittest discover -s python/tests -v
~~~

PowerShell 下先执行一次 `$env:PYTHONPATH = 'python'`，再运行不含环境变量前缀的命令。也可在虚拟环境中执行 `python -m pip install -e ./python`，然后直接用 `figorbit` 代替 `python -m figorbit`。客户端运行时只用 Python 标准库，需保留源码目录和 node_modules。独立 wheel 未包含前端引擎。

[示例任务](example.json) 从仓库自带的 [Vinayagam 等人（2018）图 2b](https://elifesciences.org/articles/36615#fig2) 中按像素裁取三个视图，配准到 6G1K。示例图片采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[原始子图坐标与出处](../benchmark/sets/b/6g1k.json) 随仓库提供。完成 npm 安装后，此例可离线运行。

## 命令行

以下命令使用你已裁好的 PNG 或 JPEG 文件。按图片顺序重复 `--angle`，每相邻两幅图输入一个 0–180° 的夹角。三视图表示 A→B、B→C。选取同一构象、同一模型的完整结构图。

~~~sh
python -m figorbit match --pdb 6G1K left.png middle.png right.png \
  --angle 90 --angle 180 -o fit.json --mvsj first.mvsj
python -m figorbit match --cif own.cif.gz --style surface surface.png
python -m figorbit batch jobs.json --fetch -o batch-results.json
~~~

- 默认从仓库 data 和 benchmark/cache 读取坐标。仅显式指定 `--fetch` 时，缺失的公共 PDB 条目才会从 RCSB 下载到内存。请求只包含条目编号，不上传图像、任务文件或本地坐标。
- `--cif` 接受 mmCIF 或 gzip 压缩的 mmCIF，加载首个模型，按链分组，结果标识为 LOCAL。已知 6IV9、6E9F 的结构域模板通过 `--pdb` 启用。
- `--mvsj` 保存首幅图选择的相机朝向与整组配色，导出前使用 Mol* 严格校验结构。打开场景会向 RCSB 请求公共坐标，因此该功能仅适用于 PDB 编号。视野按骨架包围球自动取景，显示细节和裁剪边界可能与论文不同。
- 默认拒绝空白、彩色像素不足、像素完全相同的重复视图和疑似示意图。确认是三维结构后，可用 `--allow-schematic` 放行疑似示意图，输出仍保留质检结果。空白图无法放行。
- 不指定 `-o` 时向标准输出写 UTF-8 JSON。已有文件不会覆盖。全部成功返回 0，批次含失败项返回 1，单次失败或输入和环境错误返回 2。

## Python 示例

示例使用 [Zhang 等人（2019）图 1c](https://doi.org/10.1038/s41467-019-10507-3) 的两个视图。[图像和坐标来源](../data/README.md) 见数据说明。

~~~python
import json
from pathlib import Path
from figorbit import match, match_many

views = [
    {"path": "data/fig1.png", "rect": [0, 358, 529, 477]},
    {"path": "data/fig1.png", "rect": [600, 381, 425, 449]},
]
result = match(views, pdb="6IV9", angles=[90], style="cylinder", scene=True)
print(result["warning"])
for view in result["views"]:
    candidate = view["candidates"][view["selected"]]
    print(view["id"], view["quality"]["code"], candidate["r"])

jobs = json.loads(Path("python/example.json").read_text(encoding="utf-8"))
for record in match_many(jobs):
    print(record["result"]["angles"] if record["ok"] else record["error"])
~~~

单次调用也接受一个路径或多个路径。失败时抛出 `figorbit.FigOrbitError`。`scene=True` 在结果中新添 `scene` 对象。单次默认超时 120 秒，批次总超时 600 秒，可传入 `timeout` 调整。

## 批处理与结果解读

输入为 1–100 个对象组成的 JSON 数组，文件最多 1 MiB。只运行可信任务文件。所有相对路径均从命令所在工作目录解析，单文件上限 35 MiB，坐标解压后仍受此限制。图片上限为 2400 万像素，选区最长边缩放至最多 1800 像素。

| 字段 | 内容 |
| --- | --- |
| pdb 或 cif | 二选一。公共编号或本地坐标路径 |
| panels | 1–3 个图片路径，也可以是含 path、可选 rect 和 style 的对象 |
| rect | 选区在解码图像中的左上角 x、y、宽和高，按像素计，原点为左上角 |
| angles | 相邻视图夹角数组，单图可省略 |
| style | 默认 cartoon，也支持 cylinder、backbone 和 surface。单个视图可覆盖此值。surface 使用表面模式匹配 |

网络、质检放行与场景导出选项均由调用方指定。批处理按输入顺序返回 `{ok, result}` 或 `{ok, error}`。单图命令和 match 直接返回分析对象，沿用浏览器的分析数据格式。

- views 中 selected 是从零开始的候选序号。r 是行优先旋转矩阵，三行依次对应屏幕向右、向上和朝向观察者的方向。score 只用于候选排序。
- angles 给出输入转角、所选相机间转角和绝对偏差。输入角度参与联合排序，偏差小不能证明绝对朝向正确。对称结构需人工核对。
- groups 中 shown 为采用的颜色，estimate 含采样量和一致性指标。reliable 为假时使用默认色。置信指标未经概率校准。
- 质检仅针对图像内容。需自行确认 PDB、构象与裁图范围。结果中的 warning 汇总需要复核的项目。
