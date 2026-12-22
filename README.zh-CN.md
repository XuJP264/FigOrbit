# FigOrbit · 论文里的蛋白质，转起来看

**[打开蛋白质结构工作台](https://xujp264.github.io/FigOrbit/?lang=zh#cas13) · [打开论文作图工作台](https://xujp264.github.io/FigOrbit/?lang=zh#figure) · [下载示例 PDF](https://xujp264.github.io/FigOrbit/studio/Cas13d.pdf)**

**[打开 PDF 阅读器](https://xujp264.github.io/FigOrbit/?lang=zh#reader)** · 1.4 版默认从论文自身定位结构图、识别图注并查找存档编号。图号索引、本机匹配记录和 DOI 查询默认关闭。拖入[这篇论文](https://pmc-oa-opendata.s3.amazonaws.com/PMC8216464.1/PMC8216464.1.pdf)，点第 5 页的 1C、1D 和 1E，分别旋转 7AX1、4B8C 和两者叠合。点击「导出子图坐标与匹配」可核对每个框的像素坐标和实际打开的编号。

**自动匹配仍在实验阶段。** 10 篇新论文的 27 个目标视图中，25 个定位到图框，7 个一次打开正确，5 个打开错误，13 个需核对。开启 DOI 查询后命中 8 个。正式使用前请核对编号和构象。[评测方法与逐图结果](benchmark/panels/)。

1.3 版保留原阅读器。从论文中的 3D 窗口点图层按钮，或直接拖入一至两个 PDB、mmCIF 文件。单个复合物可查看链间接触，两个模型可叠合蛋白链。点击列表放大查看距离，选择「将视图加入作图」后可编辑图题和图注，导出 PNG、SVG 或 PDF。排图项目保存视图快照和标注，重新旋转需要原坐标。查看[方法和限制](docs/studio.md)。

点击「生成 Cas13d 四联图」即可复现 6IV9 和 6E9F 的示例。两者是不同的同源蛋白，整体差异不能归因于靶 RNA 结合。接触只表示同一模型内的几何邻近。此次更新未改动论文自动匹配算法。

[**查询结构图索引**](https://xujp264.github.io/FigOrbit/?lang=zh#atlas) · [下载浏览器插件](https://xujp264.github.io/FigOrbit/FigOrbit-extension.zip) · [安装说明](extension/README.md) · [数据库与来源](registry/) · [逐图评测](https://xujp264.github.io/FigOrbit/atlas/?lang=zh)

**[1.2 版逐图评测](https://xujp264.github.io/FigOrbit/orbit/?lang=zh)**。发布版在额外 8 篇新论文中找到了 29/30 个图框，点一次能打开正确实验结构的有 **4/30（13.3%）**。9 次打开中有 5 次选错，科研使用前请核对配体和构象。[查看评测方法](benchmark/orbit/)。

打开阅读器，勾选「用论文 DOI 补查 RCSB 实验结构」，拖入[小鼠 Ces2c 论文 PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC9655854.1/PMC9655854.1.pdf)，点第 5 页 Figure 2 左侧的 3D 框，拖动旋转 [8AXC](https://www.rcsb.org/structure/8AXC)。这篇论文来自修复后回放组。

阅读器综合子图字母、图注片段、正文引用和存档名称，在有多个候选时最多取 5 个模型，将不同方向的投影与原图做三种尺度的轮廓比较。轮廓分数不能证明结构身份。启用索引复用并打开模型后，符合条件的匹配会绑定到该文件指纹，保存在当前浏览器。可在「结构图索引」中查询、导出和清空。每个站点最多存 750 条，内容包括 DOI、SHA-256 指纹、页码、图号、相对图框、PDB 编号、依据类别、匹配分数和时间。手动更正会移除原记录。清除站点数据也会删除记录。导出文件可能透露阅读历史。插件有单独的开关和存储空间。自动记录不会写入公开库。

1.1 版已收录 196 篇论文的 532 个视图，涉及 172 个 PDB 编号和 102 个预测蛋白参考编号。勾选「使用已有图号索引和本机匹配记录」，试试[这篇 IRG1 论文](https://doi.org/10.1371/journal.pone.0242383)的原始 PDF，点第 6 页图 2a 即可旋转 7BR9。使用网页插件时先点工具栏图标，再点击蛋白质。多数模型需联网加载公开坐标。

[18 篇新论文盲测](benchmark/atlas/)中，网页首次打开正确模型的比例是 **14/46（30.4%）**，本机 AI 为 **18/46（39.1%）**。收录同一批文件后为 **43/46（93.5%）**。含多结构叠合时依次是 14/53、18/53、48/53。收录后成绩仅衡量已知文件的查找与显示。

[点开两页 PDF 试读](https://xujp264.github.io/FigOrbit/?lang=zh#paper) · [打开自己的论文](https://xujp264.github.io/FigOrbit/?lang=zh) · [31 秒整篇 PDF 演示](https://xujp264.github.io/FigOrbit/demo/FigOrbit-PDF.mp4) · [离线下载](https://xujp264.github.io/FigOrbit/FigOrbit-reader.zip) · [English](README.md) · [14 篇新论文盲测](https://xujp264.github.io/FigOrbit/vision-study/)

[本机 AI 阅读器](docs/local-ai.md)可结合页面、图注、正文和数据库记录推测结构，支持多结构叠合。[查看 18 篇论文的同卷盲测](benchmark/multimodal/README.md)。公开网页仍使用基础模式。

阅读器首次打开默认显示英文。点右上角的 **中文** 或 **EN** 可随时切换，无须重新打开论文。首页的 **复制示例链接** 会复制当前语言的 Cas13d 示例地址，链接不包含你自己的 PDF、标注或项目。

**拖入 PDF → 点原图里的 3D 框 → 拖动旋转。** 紫色打开 PDB 实验结构，青色打开 AlphaFold 预测模型。橙色「试看 3D」会自动尝试最符合图注和图像的候选，并标明「推测匹配」。点编号可查看图注、核对依据或更正。只有线索时可以跳过，漏掉的图可以框选。

用[这篇 TLDc 论文](https://pmc.ncbi.nlm.nih.gov/articles/PMC8329711/)的 PDF 试试。第 5 页图 2b 的三列按图注从左到右分别打开 4ACJ、7OBP、6R82。若同一条目含多份相同蛋白，阅读器可根据图注和外形选取一条代表链，点下方的链名可以切换到全部链。

两页试读版由已有的图 1 和图 7 裁剪、重新编排并配文。视频使用原论文。

| 想做什么 | 从这里开始 |
| --- | --- |
| 在网页论文中点选图片 | [扩展安装说明](extension/README.md) |
| 导入 PDF 或截图，修改标注后保存 | [阅读器指南](docs/reader.md) |
| 使用自己的坐标文件或批量处理 | [Python 和命令行](python/README.md) |
| 查看含 55 个视图的真实论文集 | [交互评测](https://xujp264.github.io/FigOrbit/benchmark/) |
| 查看 40 对已知相机角度的独立渲染 | [相机评测](https://xujp264.github.io/FigOrbit/cameras/) · [原始数据](benchmark/cameras/README.md) |

**如何解读结果**　10 个独立选取的结构上，完整相对旋转在 15° 内的图对由 32/40 升至 38/40，单图绝对朝向在两种方案中均为 69/80。这只代表白底 PyMOL 图像的受控测试。给定相对角度不能保证绝对方向正确。

![FigOrbit 中的图 1c 和可旋转的 Cas13d](docs/reader.png)

截图来自 [Zhang 等人（2019）图 1](https://doi.org/10.1038/s41467-019-10507-3)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可裁剪和缩放，三维视图由 6IV9 坐标渲染。

## 用正文和图注定位预测参考

拖入[这篇论文](https://pmc.ncbi.nlm.nih.gov/articles/PMC12411211/)的 PDF，在第 6 页图 5A 点第一行青色框，再点编号查看依据。阅读器结合图注、正文图号、蛋白名、物种和缩略图特征，在本机对候选排序。使用 [UniProt 派生索引](UNIPROT.md)。突变体、复合物及同页的其他图表仍可能误配，请核对原图。

[50 篇新论文评测](https://xujp264.github.io/FigOrbit/context-study/) · [逐图记录与复现方法](benchmark/context/README.md)。最终 20 篇独立留出集，25 个预选视图中 16 个框准，11 个有正确候选，自动打开正确预测参考 2 个（8%，旧版 0/25），来自同一篇。另有 7 个链接未配对。首轮 30 篇首测为 3/41，复测为 13/41。旧题复测 11/11。复测包含调试数据。

## 没有 PDB 编号的 PDF

试试[橡胶草论文](https://pmc.ncbi.nlm.nih.gov/articles/PMC12120880/)的原版 PDF。打开第 3 页图 1e，左右两幅图分别对应 M9PNN2 和 M9PNM7。点击青色框旋转，再点编号查看物种、版本、平均 pLDDT 和原文依据。点编号或「查看线索与其他编号」可输入 UniProt 编号或 AF-P69905-F1 等完整编号。预测单体仅供参考，无法保证原图中的突变、配体、复合物和构象一致。

[上一版 80 篇评测](https://xujp264.github.io/FigOrbit/alphafold-study/) · [方法和可复算记录](benchmark/alphafold/README.md)。最终 16 篇独立测试命中 0/11，与旧版持平。前三组 64 篇参与了开发和复测，命中 15/41，不能用来估计新论文表现。

## 多视图快速试用

打开 `dist/FigOrbit.html`，在左侧「论文原图」旁选择「TRPC4 · 三视图」。切换 A、B、C，在「联合推荐」和「独立首选」之间比较，再切换自动取色与默认色。打开「已取色」查看颜色来源。点击「导入论文」里的「试用 TRPC4 原图」可亲自框选。

![TRPC4 三视图联动和自动链配色](docs/v03.png)

截图包含 [Vinayagam 等人（2018）图 2b](https://elifesciences.org/articles/36615#fig2) 的裁剪图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。右侧是公开的 6G1K 坐标。

- **多视图匹配**　固定 A 后选择 B，可继续添加 C。支持同页、跨页和从另一个文件添加。手动输入相邻视图的标注转角，程序共同选择一组相机。独立单图仍可直接使用。
- **自动配色**　按链或已知结构域收集可见颜色。颜色冲突、样本不足时保留默认色。可查看各组采样数，导出当前配色和相机。
- **错误识别**　提交前检查示意图、空白、截断、中央缺失、重复框和局部编号冲突。匹配后显示多解或转角偏差提醒。

阅读[使用方法、实现与验证](docs/v03.md)。联合匹配使用已知标注角度，绝对朝向仍需核对。真实模型组的 18 对中，残差不超过 15° 的从 12 对变为 15 对。模型与表面组中，87 个链分组有 53 个取得足够颜色证据。其余保留默认色。

## Cas13d 示例

已经拿到 `FigOrbit.html` 时，用支持 WebGL 的现代桌面浏览器直接打开。示例可离线运行，无需账号、API 密钥或 GPU 服务器。

1. 点击「论文原图」右上角的展开图标，再点原图中任一虚线框。试试 1c 的两个方向和 1d 的分子表面。
2. 拖动旋转，滚轮缩放，右键平移。点结构域名称高亮，点原图恢复起始朝向。也可以在模型上用方向键、加减号和 Home。
3. 将左上角的「Cas13d · 图 1」切到「Cas13d · 图 7」。选择 7b 或 7e，在两个不同的 Cas13d 结构之间切换。
4. 点「导出视图」保存 PNG、MVSJ 或匹配记录 JSON。MVSJ 可以拖入 [Mol* Viewer](https://molstar.org/viewer/)，会重新请求公开坐标。不同渲染器的表面、圆柱、骨架和标签布局会有差别。

**试一篇真实的论文。** 下载 [Zhang et al. 的开放获取 PDF](https://www.nature.com/articles/s41467-019-10507-3.pdf)，拖到阅读器，点第 3 页图 1c 左边的结构，拖动旋转。点模型上方的 6IV9 可查看第 9 页图 7b 的依据。需要联合匹配或导出时选「转到手动选图」。

## 跨论文离线评测

打开单独的 `FigOrbit-Benchmark.html`，用 13 篇论文中的 55 个视图检查匹配效果。可以切换 A、B、试选候选、拖动真实结构、查看原始整图与导出当前相机。首次打开会展示一个偏差很大的案例。点「联合推荐」查看新版结果，点「评测方法」检查 6 张示意图反例。下列数据对应独立匹配基线。

- 30 张模型与表面视图组成 18 对，12 对的首选转角与论文标注相差不超过 15°，中位误差 9.9°。已提供正确的 PDB、选框及表示类别。绝对相机朝向仍待验证。
- 25 张明确的冷冻电镜密度视图另列，达到同一阈值的有 6/15 对。旧匹配器给 6 张彩色示意图都返回了候选。新版默认拦截这 6 张原始示意图，压缩后仍可能漏检。
- [一键打开回归测试](benchmark/vision/click-replay.json)重新使用了参与调试的 14 篇论文。30 个有唯一编号的预选视图均打开了参考编号，其中 15 个为推测匹配。测试未计入无唯一编号的视图和额外检出框，不能用来估计新论文准确率。
- 此前的盲测在当时未参加训练的 14 篇论文上定位了 30 个可判定预选视图中的 21 个。同批论文上，旧版正确关联 2 个，新版本地扫描正确关联 4 个，开启投影比对后为 6 个，全流程命中率 **20.0%**。另查全篇 37 个自动关联，16 个可确认，7 个错误，14 个无唯一参考。请核对原文。[逐图查看](https://xujp264.github.io/FigOrbit/vision-study/) · [方法、模型与复算](benchmark/vision/README.md)。
- 上一轮整篇 PDF 扫描在原有 162 个区域中自动关联了 78 个，覆盖率从 36.4% 提至 48.1%。当时另有 14 篇盲测论文，28 个有唯一参考编号的预选视图中，成功定位 9 个，正确关联 5 个，全流程命中率为 17.9%。[查看原有 103 个待确认区域](https://xujp264.github.io/FigOrbit/reader-study/#review) · [方法与局限](benchmark/reader/README.md)。

[评测方法与失败样例](docs/benchmark.md) · [图源与许可](benchmark/README.md) · [逐项结果](benchmark/results.json)

## 哪些步骤已自动完成

| 环节 | 现在能做什么 | 仍需核对的部分 |
| --- | --- | --- |
| 识别子图 | 通过彩色区域的连通性提出可点击选区，也支持拖框 | 文字、示意图和相邻分子可能粘连 |
| 找 PDB | 优先考虑选区和图注，另标出 PDF 存档线索和页码 | 局部 OCR 识别子图字母和短标签。无法通读扫描件。相似投影和冲突证据仍需人工核对 |
| 找视角 | 为当前 PDB 搜索 15,360 个朝向，细化旋转、比例、平移 | 仅用轮廓时有反面或对称歧义，可在「匹配详情」切换候选 |
| 恢复配色与标签 | 按链或已有结构域投影取色，将标注绑定到已建模坐标 | 其他结构按链显示。未自动理解任意图例、箭头或残基标注 |
| 显示与导出 | 本地运行 NGL，导出 PNG、MVSJ 与匹配记录 | 使用文件中第一个模型的蛋白质与核酸，未自动展开生物学组装体或显示离子、配体 |

Cas13d 的选区、默认色和分段在 [src/case.js](src/case.js) 可审阅，三视图示例引用 [6G1K 标注](benchmark/sets/b/6g1k.json)。**相机方向由程序每次首次打开子图时计算。** 导入文件时，程序按彩色覆盖率初选表面或丝带，可手动调整。匹配分数只用于排序，不代表正确概率。

适合白底、彩色、整体视图和已知结构编号。不适合局部放大、多个结构叠合、密度图、不同构象的拼图。显示的坐标来自 PDB 或 AlphaFold DB，无法从单张图补全未知坐标。默认在本机扫描。要使用 DOI 查询，可在打开 PDF 前勾选「用论文 DOI 补查 RCSB 实验结构」。浏览器会把首页识别出的论文 DOI 发送给 [RCSB](https://search.rcsb.org/)，在侧栏列出将该文列为主要引用的实验结构。结合图注中的蛋白名称或构建体标签，阅读器可以自动给出带提示的三维预览。打开未内置的结构时，浏览器按编号访问 RCSB 或 AlphaFold DB。点击「试看 3D」可按编号请求最多 5 个 PDB 候选进行比对。也可主动启动批量比对。可选的「查询 UniProt」发送列出的基因名和物种编号，再按登录号访问 AlphaFold DB。论文、截图和图注留在本机。

## 从源码运行

源码仓库不跟踪 dist。下方的 release 命令生成独立版、扩展和两份交互评测。

需要 Node.js 22.14 或以上版本。仓库含可重现示例所需的原图、坐标和依赖锁文件。

```bash
npm ci --ignore-scripts
npm test
npm run test:paper
npm run release
```

用浏览器打开 `dist/FigOrbit.html` 即可。也可运行 `npm start` 在 [127.0.0.1:4173](http://127.0.0.1:4173) 预览。修改代码后重新构建。单文件约 7.3 MiB，内含 PDF.js、NGL、视角搜索 Worker、图源和坐标。

另运行 `npm run report` 可从已记录的结果生成 `dist/FigOrbit-Benchmark.html`。仓库包含运行评测所用的坐标快照。要重新在完整论文上测量，请先运行 `npm run benchmark`，首次运行还需下载 13 份公开 PDF。

## 可复现检查

[1.0 验证与本地打包步骤](docs/release.md)。

```bash
npx playwright install chromium
npm run test:browser
npm run test:v3
npm run test:report
npm run test:product
npm run test:extension
npm run test:cameras
```

在 Linux 上可根据 Playwright 的提示安装浏览器系统依赖。通过 `FIGORBIT_PDF` 环境变量提供上述原始 PDF 的本地路径，可额外检查第 9 页五个结构的自动编号。将 FIGORBIT_EVIDENCE_PDF 设为 benchmark/cache/7ADO.pdf，还可以检查存档页码和原文。浏览器测试本身不下载论文。

- [产品与技术路线](docs/product.md) 说明优先做什么、Agent 如何参与和怎样检验价值。
- [验证记录](docs/validation.md) 包含实测角度、失败案例、输入范围与复现方式。
- [数据来源](data/README.md) 记录文献、编号选择、原始文件和许可。
- [贡献指南](CONTRIBUTING.md) 介绍如何增加一张可验证的论文图。

## 许可

项目代码使用 [MIT](LICENSE)。论文图片保留作者的 CC BY 4.0 许可，PDB 数据遵循 wwPDB 的 CC0 条款。第三方库的许可文本随单文件网页附带。
