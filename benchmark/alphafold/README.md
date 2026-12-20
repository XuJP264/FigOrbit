# 无 PDB 编号时，能自动找到对应的预测模型吗？

[在线逐图核对](https://xujp264.github.io/FigOrbit/alphafold-study/) · [使用说明](../../docs/reader.md) · [试验结果](results.json)

**最终独立测试与旧版持平，0/11。** 16 篇新论文有 8 篇提供了 11 个可核对视图。找对位置 8 个，正确编号进入候选 3 个，全部停在待确认。另一次按基因名检索找到了 E22 的 PPP1R12A 预测参考，原页是分子动力学分析，未算作复现。结果不能证明在任意新论文中有稳定提升。

| 样本 | 页数 | 预选视图 | 旧版正确 | 预测功能首测正确 | 发布版正确 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 开发组 23 篇 | 295 | 17 | 0 | 6 | 6 |
| 第二组 25 篇 | 338 | 14 | 0 | 0 | 8 |
| 第三组 16 篇 | 184 | 10 | 0 | 0 | 1 |
| 最终独立测试 16 篇 | 183 | 11 | 0 | 0 | 0 |

前三组用于调试，复测从 0/41 到 15/41（36.6%），其中 6 个来自同一篇 [Seq2Phase 论文](https://doi.org/10.1093/bioadv/vbad189)。80 篇合计 1,000 页，30 篇有预选参考。所有样本合并为 15/52（28.8%）。合并数字包含开发数据。旧版仅支持 PDB，本评测专门选取 AlphaFold 预测参考，无法与[先前的实验结构测试](../vision/README.md)相加或直接比较。

## 工作方式

初始扫描可离线。保留 PDB 证据，解析规范 UniProt 登录号、AF 编号、图注与子图关系。对多行图注，只有行、列数量及位置一致才尝试按编号顺序分配。对突变、模型叠合、同源建模和构象冲突保留待确认，但仍有误配风险。图中缺少结构编号时，只有部分能识别出唯一物种和基因符号的图会提供可选的 [UniProt](https://www.uniprot.org/) 查询。用户确认后发送基因符号与物种编号，要求唯一已审阅的主基因名匹配。

打开青色框时按编号查 [AlphaFold DB](https://alphafold.ebi.ac.uk/)，验证模型标识和下载地址后加载当前单体坐标。支持规范单体 F1，拒绝同名其他异构体替代及多分片条目。会列出物种、版本和可用的平均 pLDDT。平均 pLDDT 不能衡量图文匹配正确率。未运行序列预测，也不重建新突变或复合物。

## 抽样和评分

- 使用 Europe PMC 中有开放 PDF 的论文，按 DOI 与文件 SHA-256 对历史 77 篇及各组去重。检索条件包含排除 PDB 的关键词过滤，不能保证全文任何位置都没有 PDB。目标是没有可用于该图的明确实验编号的预测视图。
- [前两组](refs.json)中，开发组从 2024–2025 年 AlphaFold、UniProt、数据库名称及拟南芥检索中人工筛选。第二组收录同一数据库检索在 2022–2023 年和 2026 年上半年的 15 和 10 篇。后两组来自 2022 年至 2026 年上半年 AlphaFold、数据库名称和 predicted structure 或 wild type 的检索，排除旧论文后按检索返回顺序截取[前 16 篇](fresh.json)和[接下来 16 篇](final.json)。清单中保留无目标的论文、文章 DOI、PMCID、文件摘要和页数。检索结果随时间变化，以保存的清单为准。
- 首组用于开发。第二组首测后添加规则处理完整的多行多列图注、不同视角与图表误判。第三组首测后处理同源建模模板、图注明示的链接和多个异构体共存时的加载问题。最终组在发布版冻结后标注，没有再用它调参。各组首测不同步，不能把首测合并解释为同一模型的独立表现。没有第三方预注册。
- 单个 AI 评阅者查看原文和图注，预选具有可核对单体身份的视图，包括完整模型、局部视图和部分野生型对照。对文中只给出基因和物种的参考使用 UniProt 核对。未穷举所有图片，未将复合物、模拟轨迹和用模板另建的结构当作原始单体。标注缺少独立专家复核，尤其是细长结构和局部放大的边界存在主观性。
- 输入使用统一文件名 article.pdf。前两组只做本机扫描，后两组还在按钮出现时自动调用一次可选查询，无手工选择。初版 [f8ab19e](https://github.com/XuJP264/FigOrbit/tree/f8ab19e) 作为同批对照。按页一对一匹配，矩形交并比至少 0.50 后比较完整预测编号。待确认和漏检均算失败。模型版本、视角、配色和复合体状态未计分。
- [浏览器实际打开记录](opened.json)涵盖全部 17 个发布版自动关联。另有 E13 的植物蛋白示意图和 E22 的动力学分析两个框在预选范围外，均未计入正确数。能打开只表示坐标可用。真实案例可使用[橡胶草论文](https://doi.org/10.1111/pbi.70052)第 3 页图 1e，左右分别为 AF-M9PNN2-F1 和 AF-M9PNM7-F1。

## 复现

安装依赖后在仓库根目录运行。仅复算不需要原文或联网。

~~~sh
npm ci
npm run alphafold:study
npm test
node tests/alphafold-report.mjs
~~~

输出为 results.json 和 dist/alphafold-study/index.html。原文和下载的坐标未随报告分发。复跑需按清单的 key 字段命名 PDF，例如 A6.pdf。扫描脚本核对文件摘要。只在允许按基因名联网检索时设置 FIGORBIT_GENE=1。以下演示最终组和用于浏览器验证的开发组样例。

~~~sh
npx playwright install chromium
npm run build
export FIGORBIT_AF_DIR=/path/to/pdfs
node tests/alphafold-browser.mjs
FIGORBIT_GENE=1 node benchmark/alphafold/scan.mjs dist/FigOrbit.html "$FIGORBIT_AF_DIR" dist/scan.json benchmark/alphafold/final.json
FIGORBIT_GENE=1 node tests/alphafold-browser.mjs dist/scan.json dist/opened.json
~~~

baseline、initial、current 分别为前两组的旧版、预测功能首测与发布版记录。fresh 和 final 前缀对应第三和第四组。最终组首测即发布版。浏览器版本和 HTML 摘要记录在相应文件内。网络状态、数据库更新或不同字体可能改变结果。
