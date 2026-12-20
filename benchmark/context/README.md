# 正文和图注能认出蛋白质吗？

[在线逐图报告](https://xujp264.github.io/FigOrbit/context-study/) · [冻结协议](protocol.md) · [评分明细](results.json) · [阅读器指南](../../docs/reader.md)

**最终独立留出的 20 篇论文中，自动打开正确预测参考的比例由 0/25 提高至 2/25（8%）。** 两次命中来自同一篇论文。7 个额外链接没有通过定位和身份联合核验。尚不能据此声称可准确还原任意 PDF。

| 样本 | 版本 | 框准 | 有正确候选 | 自动编号正确 | 正确并打开 | 框外或额外关联 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 上一版独立测试 16 篇 | 旧版 | 8 | 3 | 0 | 0/11 | 1 |
| 同上，已用于训练 | 发布版复测 | 11 | 11 | 11 | 11/11 | 1 |
| 新增 30 篇 | 旧版 | 25 | 5 | 1 | 1/41 | 1 |
| 同上 | 初版盲测 | 25 | 16 | 5 | 3/41 | 4 |
| 同上，已用于改进 | 发布版复测 | 25 | 25 | 13 | 13/41 | 1 |
| 另 20 篇 | 旧版 | 16 | 1 | 0 | 0/25 | 0 |
| 同上 | 发布版盲测 | 16 | 11 | 2 | 2/25 | 7 |

## 失败原因与改进

- [上一版](../alphafold/README.md)的 11 个视图中，三个没有定位达标（细浅色带、上下放大框、黑底细长蛋白），五个定位达标但没提出正确编号，另三个已有候选却因混合图注或变体对照而停下。现在使用正文图号、基因与物种线索、子图和方位词、缩略图颜色与边缘信息。复测的 12 个自动关联还包括一处测序图误判。
- [首轮 30 篇](refs.json)共 274 页，22 篇有预选目标。[初版](https://github.com/XuJP264/FigOrbit/tree/d54e67a)首次测试 3/41（7.3%）。FAT3 的两个编号正确却未打开，[数据库查询](https://alphafold.ebi.ac.uk/api/prediction/Q8TDW7)当时只返回其他异构体。新版对索引里的 185 个长蛋白（超过 2700 残基）检查完整规范模型，180 个未通过，不给出自动链接。打开时仍实时检查条目。更新图号独占一行、侧边图注、成组野生型与局部图的解析后，同批复测 13/41（31.7%），另有一个额外链接覆盖了序列和模型。首轮已用于改进。
- [最终 20 篇](confirm.json)共 243 页，16 篇有预选目标。9 个视图漏检或框偏，5 个框准却没有正确候选，9 个正确候选未获自动选择。两次成功均来自 [N076 的 SERCA2 全长前后视图](https://doi.org/10.1111/exd.70070)。正确候选覆盖率从 1/25 到 11/25。即使解决全部选择问题，这次的定位也只能覆盖 16/25。要超过 90% 至少需成功 23 个。
- 额外关联单独审查。9 个自动链接都能加载，但只有 2 个与预选框严格匹配。N076 另有四处把突变体连到完整参考。N080 第 5 页是非结构区域。N083 第 4 页图 3A 编号正确，框偏小，IoU 约 0.41。N105 第 9 页的三链结构只连到一个单体。没有对任意非目标图做穷尽标注，2/9 仅为本轮与预选目标的严格配对比例。
- 可复现的成功案例为 [COL11A1 论文](https://pmc.ncbi.nlm.nih.gov/articles/PMC12411211/)第 6 页图 5A 第一行。a1、a2 和 a3 均打开 AF-P12107-F1，点编号可看原文依据。此例来自首轮复测。

## 方法与局限

1. 使用 [Europe PMC](https://europepmc.org/RestfulWebService) 检索开放 PDF。[检索式和标题筛选](selection.txt)按原始返回顺序执行，取前 350 条，排除无 DOI、无 PMCID 及历史 DOI，先取 30 篇再取 20 篇。按 DOI 和 PDF SHA-256 与历史样本去重。检索顺序会变化，以保存的清单为准。主要为变异主题的论文，排除 PDB 关键词不能保证全文不含 PDB。样本不代表所有生物学论文。
2. 两次分别冻结 HTML 后再检查图，先保存参考答案，后运行新旧阅读器。由同一个 AI 开发者阅读图注、正文和页面图像，按物种、基因和 [UniProtKB](https://www.uniprot.org/) 已审阅记录或论文给出的编号核对身份。属于内部留出评测，没有独立专家复核或对外预注册。每篇按页码与子图次序选最多三个可识别的单体参考，包括局部和野生型对照。对数据库未收录的全长模型也保留目标。含零目标的论文全部扫描。不同视图可能来自同一篇、同一蛋白。局部和嵌套视图的边界存在主观性。
3. Chromium 统一用 article.pdf 导入。两边如有可选基因查询则点击一次，无人工更改。先按同页和 IoU ≥ 0.50 一对一匹配，再核对完整 AF 编号，最后要求实际点击并加载到 3D 就绪状态。未命中、待确认、错配、打不开都计入分母。额外链接不计为目标成功。只衡量参考身份和能否打开。未评估视角、颜色、局部裁切、突变构象或作者采用的具体坐标版本。相同蛋白的 AlphaFold 3 示意图与 AlphaFold DB 单体坐标可以有显著差异。
4. [本地模型](../../src/paper-context.js)使用 25 个图文特征的正则化逻辑回归排序，再按证据与几何条件决定是否自动关联。此前 80 篇作为开发池，50 篇生成 428 条候选样本，75 条正例，包含原参考裁切和历史检测框。未匹配的候选是弱负例，具有噪声。分数未校准。基因符号、编号、文件名、DOI 和页码均不直接进入回归。模型不调用外部大语言模型。索引使用经筛选的 [UniProt 数据](../../UNIPROT.md)，7 个物种、70,054 对符号与登录号。默认离线扫描。查询与下载按需联网。

## 复现

使用仓库约定的 Node 版本安装依赖。评分和静态报告不需要论文。逐篇记录只保存元数据、选框、编号、状态和摘要，不含全文或页面截图。

```sh
npm ci
npm run build
npm test
npm run context:study
node tests/context-report.mjs
```

在各自独立的工作目录构建 04a077a（旧版）、d54e67a（首轮）、当前发布版本。阅读器摘要见协议。重新获取与 refs.json、confirm.json 或 ../alphafold/final.json 的摘要相同的公开 PDF，分别存成忽略目录下的 KEY.pdf。示例为第二轮发布版，网络与数据库变化可能影响打开结果。

```sh
mkdir -p .work/confirm
export FIGORBIT_AF_DIR=.work/confirm FIGORBIT_CONTEXT=1 FIGORBIT_GENE=1
node benchmark/context/scan.mjs dist/FigOrbit.html .work/confirm .work/confirm-new.json benchmark/context/confirm.json
node tests/alphafold-browser.mjs .work/confirm-new.json .work/confirm-new-open.json
```

切换到旧版 HTML 时同步设置 FIGORBIT_READER_URL 为对应的绝对 file URL。旧题、首轮、最终组分别对应 previous、revised、confirm-new，初次首轮为 current。所有打开状态对应同名加 -open 的文件。测试代码检查首轮和最终轮的标签摘要、相同 HTML、输入顺序与一对一配对。

训练复现使用 d54e67a 的图注解析与原索引。使用 Python 3.13、PyMuPDF 和 scikit-learn 1.10，前 80 篇按原清单放在 .work/af。缓存包含论文数据，请留在本机。

```sh
node benchmark/context/text.mjs .work/af .work/private
python benchmark/context/crops.py .work/af .work/private
node benchmark/context/features.mjs .work/private .work/private .work/private/rows.json
python benchmark/context/train.py .work/private/rows.json .work/private/weights.json
```

dictionary.py 输出新的 UniProt 映射，long.py 接受映射文件和输出文件两个路径，查询长蛋白的 AlphaFold DB 条目。线上数据库会变动，复算请使用仓库中冻结的 JSON。
