# 贡献指南

最有帮助的贡献是一张有原始出处、可以验证成功或失败的结构图。项目使用中文界面，可用中英文提交说明。

## 贡献样例

1. 提供论文 DOI、子图编号、PDB ID、模型或组装体、可见链，以及证明它们相互对应的图注位置。如果没有可再分发的授权，只提交定位信息和本地复现步骤。
2. 核对结构编号与颜色图例的出处。记录作者残基编号或标准残基编号，明确非连续分段、缺失坐标及不确定处。不要将示意图里的箭头当作确定的原子位置。
3. 参考 [现有样例](src/case.js) 记录矩形和分段。如要增加离线样例，需同时更新 [构建资源](scripts/build.mjs)、[界面入口](src/main.js) 和 [来源记录](data/README.md)。若只验证搜索算法，可以直接向 `register` 提供图像、代表点和色相。
4. 优先提交论文明确列出的相对旋转，或用独立已知的相机参数验证。测试中的预期角度不传入搜索器。保留同一张图上出现的失败和并列候选。
5. 请勿提交个人 PDF、私有研究数据、缓存、凭据或未获许可的图片。

## 改代码

- `npm ci --ignore-scripts` 安装锁定依赖，`npm start` 构建并预览。
- `npm run format` 整理格式，`npm test` 验证算法和输出格式。
- 安装 Playwright Chromium 后运行 `npm run test:browser`。变更匹配器时记录原有样例的角度差、退化与新增案例。变更界面时检查窄屏、键盘和标注是否仍然跟随结构。
- 提交信息说明输入、预期、实测结果和不足。无需外部服务或 API 密钥。

## 代码入口

`src/import.js` 管理本地文件与选区，`src/pdb.js` 负责编号证据，`src/detect.js` 提议彩色区域。`src/match.js` 不依赖 DOM，在 Worker 和 Node 测试中运行相同实现。`src/viewer.js` 把右手旋转矩阵转换为 NGL 视图，`src/export.js` 负责 MVSJ 与 PNG。

## 贡献评测图

参考[来源索引](benchmark/README.md)，在 `benchmark/sets` 的一级子目录中加入同名的原图与 JSON。核实授权、编号和旋转箭头，标明密度视图。确保每个视图参与至少一对标注，并记录装配体与未建模部分。运行 `npm run benchmark`、`npm test` 和 `npm run test:report`。算法变化时保留此前的对照结果，分别报告不同测试集的结果。新增存档识别规则位于 `src/deposits.js`。

0.3 涉及的变更另外运行 `npm run test:v3`。更新取色、质量检查或联合算法后运行 `npm run analyze`，重建 `benchmark/v3-results.json`。若独立搜索或输入数据有变，先重跑 `npm run benchmark`。报告联合残差时明确标注角度已被用作输入，绝对相机验证见[合成检查](docs/v03.md)。
