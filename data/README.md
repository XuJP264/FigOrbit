# 数据与署名

只使用公开坐标和开放获取论文图。所有图片均为出版方提供的原始 PNG，保留原始分辨率。具体选区坐标、近似色相、显示色和分段在 [case.js](../src/case.js)。

## 论文图

Zhang, B. et al. (2019). [Two HEPN domains dictate CRISPR RNA maturation and target cleavage in Cas13d](https://doi.org/10.1038/s41467-019-10507-3). *Nature Communications* 10, 2544. © The Author(s) 2019. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。

- [fig1.png](https://media.springernature.com/full/springer-static/image/art%3A10.1038%2Fs41467-019-10507-3/MediaObjects/41467_2019_10507_Fig1_HTML.png) 是图 1，2023 × 1276 像素。图 1a 用于分段，图 1c、1d 各提供两个独立视图。
- [fig7.png](https://media.springernature.com/full/springer-static/image/art%3A10.1038%2Fs41467-019-10507-3/MediaObjects/41467_2019_10507_Fig7_HTML.png) 是图 7，1808 × 2035 像素。图 7b、7e 的标题给出 PDB 编号。

查看器和 README 截图裁取、缩放了子图并在原图浏览模式叠加可点击边框。右侧独立渲染模型及文字引线由程序生成。整篇 PDF 无需打包，浏览器测试可选用本地提供的论文。

## 坐标

[wwPDB 归档数据的使用说明](https://www.rcsb.org/pages/usage-policy)列明结构数据采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。请保留条目及原始研究署名。

| 文件与条目 | 结构来源 | 对应关系 |
| --- | --- | --- |
| [6iv9.cif](https://files.rcsb.org/download/6IV9.cif) · [6IV9](https://doi.org/10.2210/pdb6IV9/pdb) | Zhang, B., Ye, Y.M., Ye, W.W., OuYang, S.Y. · UrCas13d–crRNA | 图 7b 明示，图 1 根据同文二元复合物信息人工选定。数据可用性段另列 6IV8，未将其作为同一条目 |
| [6e9f.cif](https://files.rcsb.org/download/6E9F.cif) · [6E9F](https://doi.org/10.2210/pdb6E9F/pdb) | Zhang, C., Lyumkis, D. · EsCas13d–crRNA–target RNA | 图 7e 明示。结构域边界参考 Zhang, C. et al. (2018), [Cell](https://doi.org/10.1016/j.cell.2018.09.001) 图 1A，颜色参照 2019 年图 7e |

采用作者编号。结构域交界标号按上一段末位处理，这是可修改的可视化约定。仅显示有坐标的部分，HEPN-1 的两段使用同色。域名称由人工转录，三维坐标锚点由程序选择。

## 文件指纹

在仓库根目录运行 `sha256sum -c data/SHA256SUMS` 可核对当前样例。上游可能更新条目，更新时应同时检查编号、校验和与配准结果，避免静默替换。

## 0.3 三视图示例

[Vinayagam et al. (2018) · 图 2](https://elifesciences.org/articles/36615#fig2) 和 [6G1K](https://www.rcsb.org/structure/6G1K) 对应斑马鱼 TRPC4 四聚体。原图与像素选框见 [6G1K 记录](../benchmark/sets/b/6g1k.json)。网页使用原始 JPEG 和 2b 三幅裁图，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名。内置转角由图中箭头人工转录，浏览器实时估计相机以及每条链的颜色。[压缩坐标](6g1k.cif.gz) 来自 [RCSB 文件服务](https://files.rcsb.org/download/6G1K.cif.gz)，按 CC0 使用。
