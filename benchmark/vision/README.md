# 真实论文盲测 · 从 PDF 视图到 PDB

[逐图检查](https://xujp264.github.io/FigOrbit/vision-study/) · [核对全篇自动关联](https://xujp264.github.io/FigOrbit/vision-study/#links) · [试用阅读器](https://xujp264.github.io/FigOrbit/#paper)

**14 篇新论文、204 页，30 个有唯一参考的预选视图中有 6 个自动定位且编号正确。** 开启坐标比对后全流程命中率为 20.0%，未达 90%。本批论文中有 5 篇至少命中一次。样本较小，参考标注由一名 AI 评阅者完成，尚无独立领域专家复核。

## 新阅读器的一键打开回归测试

原盲测结果保留在下方。此后使用了这批论文调试图注识别、图像解码和分图，因此本次重放仅检查已知问题。14 篇论文的 46 个预选视图中，30 个有唯一参考编号，其中 15 个直接打开，15 个显示推测匹配。30 个打开的编号均与预选参考一致。未验证其他检出框的准确性、装配、链、颜色或视角。

[逐视图记录及坐标摘要](click-replay.json) · [浏览器脚本](click.mjs)

在仓库根目录构建阅读器并安装 Playwright Chromium。下列命令中的两个目录分别存放与 targets.json 文件摘要相同的本机 PDF 和按大写编号命名的 RCSB 坐标文件（例如 7OBP.cif）。

~~~sh
npm run build
node benchmark/vision/click.mjs .work/vision/blind .work/vision/cache .work/click-results.json
~~~

脚本把文件匿名命名为 article.pdf。扫描时禁止联网。扫描后脚本按下方同一定位标准选取点击位置，仅在点击后允许按编号从缓存返回坐标。成功要求浏览器进入就绪状态、显示三维画布、没有弹出选编号窗口，并且实际打开的编号与参考值一致。这个口径包含了推测预览，与最初只统计自动关联的盲测口径不同。

## 原盲测在同一批原文上的对照

| 模式 | 成功定位 | 自动给出编号 | 正确 | 全流程命中率 |
| --- | ---: | ---: | ---: | ---: |
| 旧版 [b885306](https://github.com/XuJP264/FigOrbit/tree/b885306) | 9 | 2 | 2 | 6.7% |
| 新版本地检测和图文识别 | 21 | 4 | 4 | 13.3% |
| 新版再开启坐标比对 | 21 | 7 | 6 | 20.0% |

- 接续此前的 Europe PMC 检索结果，按[抽样方案和排除记录](sampling.md)收录 8 篇晶体学论文及 6 篇 eLife 论文。按 DOI 及 PDF 文件摘要对照历史 63 篇并去重。训练和调试允许使用此前的 A–F 组，因而[旧报告](../reader/README.md)的测试样本不能继续用作新版盲测。
- 冻结阅读器和权重后，查看论文原图及图注，在看到预测前圈定每篇最先出现的至多四个完整主图视图。46 个预选视图中，16 个缺少唯一可确认的 PDB，保留记录并单列。其中 H28 的三个预选视图都缺少唯一编号，该论文仍保留在全篇评测中。模型只收到名为 article.pdf 的原始文件，不接收文献编号、标注框或参考答案。
- 按页先匹配方框，交并比至少 0.50，一对一配对后再比较编号。命中数除以全部 30 个有唯一参考的预选视图。9 个漏检、14 个待确认和 1 个误配均计入失败。按论文整体有放回重采样 5,000 次，百分位法 95% 区间为 6.1% 至 40.0%。同一篇的相邻视图可能高度相关。
- 评测止于框与 PDB 编号，未验证相机、颜色、组装形式、图中残基或三维标注。既有 PDB 的论文也不能代表任意 PDF。冻结是本次实验内部执行的步骤，没有第三方预注册或双盲裁定。

## 失败在哪一步

事后检查发现 21 个已定位视图中，20 个的正确编号出现在投影候选中。14 个待确认视图里有 13 个包含正确编号，但若强制采用阅读器排在第一位的候选，只能多答对 4 个，还会新增 10 个错误。这个假设结果没有计入命中率。即使把所有已定位的视图都选对，定位率也只有 70%。

例如 [G68 的图 2b](https://doi.org/10.1107/s2053230x21006853) 左下角应为 4ACJ，程序选了 6R82。三个候选轮廓相似，图注里的列位置对判断至关重要。[H19 的图 1](https://doi.org/10.7554/eLife.87616) 有四个预选视图全部漏检。改进重点包括多列图注与子图列位置的对应、相邻视图分割，以及识别非结构图。

## 读者会遇到多少错误

单独复核全篇出现的每一个自动关联。预选视图以外的 30 个关联按程序检出的矩形裁定，复核时隐藏预测编号。两种统计有重叠，不能相加。其余未自动关联的框未逐一审阅，无法估算所有插图的召回率。

| 范围 | 自动关联 | 可确认正确 | 编号错误 | 无唯一依据 |
| --- | ---: | ---: | ---: | ---: |
| 本地 | 28 | 13 | 6 | 9 |
| 坐标比对新增 | 9 | 3 | 1 | 5 |
| 合计 | 37 | 16 | 7 | 14 |

16/37 即 43.2% 的关联能确认正确。仅计可判断编号的 23 个时，精确率为 69.6%。14 个无唯一依据的关联包括 7 个图表、序列或示意图，5 个多结构图，2 个来源不确定的视图。这些关联均不能直接采信。

## 在阅读器中复查

1. 拖入原文。首轮在本机从像素纹理和颜色找图，再结合 PDF 文字层、子图字母、图内短标签、图注及作者存档记录找候选。局部 OCR 不能转录整份扫描件。
2. 点击「联网比对候选 PDB」。浏览器按文中编号通过 [RCSB 下载服务](https://www1.rcsb.org/docs/programmatic-access/file-download-services)获取公开坐标。文件、截图和图注留在本机。每个框最多比较 5 个编号，一次最多加载 16 个不同的结构。后台搜索骨架方向，将投影与原图比较，再结合标题和图注排序。图形分数只度量相似性。
3. 点击编号或问号查看投影，核对图注中的对象和状态。证据不足时可以自己选编号。盲测全程未手选。程序检出 200 个候选框，在其中 190 个完成至少一次投影，137 个比较了多个候选。共记录 42 个坐标文件摘要和 489 个投影分数。

## 复算与复测

在仓库根目录执行。复算使用固定记录，不需要原文、联网或 GPU。依赖已安装后可跳过 npm ci。

~~~sh
npm ci
npm run vision:study
npm test
~~~

输出为 [results.json](results.json) 和本机 dist/vision-study/index.html。输入包括 [targets.json](targets.json) 中的出处、页码和归一化矩形、[review.json](review.json) 中的额外裁定、[baseline.json](baseline.json) 及 [current.json](current.json) 中的浏览器原始检测记录。预选参考文件 SHA-256 为 dbb5b7b475cfe9a84a8053b1b9846bfe03c6b73d86608ab6bee003159f982d5a，受测新版 HTML 为 c64ccb0bde67ba1f01232fb69a18f49e8b645d36141d784e460ead4cb700e2aa。

要从头跑浏览器，按 targets.json 的 file 字段准备相同版本的 14 份 PDF，单独放在一个目录。以下命令需要 Playwright Chromium、WebGL 和首次坐标下载。整篇 PDF 不随仓库分发。

~~~sh
npx playwright install chromium
npm run test:vision
node benchmark/vision/scan.mjs dist/FigOrbit.html dist/new.json dist/cif-cache /path/to/14-pdfs/*.pdf
node benchmark/vision/score.mjs dist/new.json dist/new-results.json dist/new-data.json
~~~

浏览器、字体或坐标修订均可能改变检测。对比文件摘要后再解释差异。额外裁定仅适用于相同页面和框，几何发生变化的自动关联必须重新复核。阅读器后续版本须另取未参与开发的新样本。

## 重训本地视觉模型

训练输入为[历史 63 篇的标注](../reader/references.json)及对应的原文，按 file 字段放在同一目录。渲染每篇的前两页及所有标注页，共 305 页。由 486 个历史区域和历史预选框生成弱监督样本，忽略标为 other 的区域，框外可能存在未标出的视图。199,916 个图块各提取 39 个特征，另用 11,880 个合成字符训练局部 OCR。读者无需 Python 或额外模型下载。

复现实验使用 Linux、Python 3.13.7、PyMuPDF 2.3、NumPy 2.5.5、scikit-learn 1.10.0、Pillow 13.0.0 和系统 DejaVu 字体。固定随机种子及迭代上限，两个网络均达到迭代上限，训练拟合分数不能作为论文命中率。下列流程在本次环境中重新生成了与发行版逐字节一致的权重。

~~~sh
python benchmark/vision/render.py /path/to/63-pdfs dist/train
node benchmark/vision/features.mjs dist/train dist/tiles.bin
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python benchmark/vision/train.py dist/tiles.bin dist/weights.json
cmp dist/weights.json src/paper-weights.json
~~~
