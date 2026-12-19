# 1.0 公开预览版的验证记录

运行环境为 Node.js 24.19.0、Python 3.13、Playwright Chromium。Windows 完成构建与浏览器测试，Ubuntu 运行初始配准与独立 PyMOL 评测。Chrome 和 Edge 的商店发布、用户浏览器配置、真实读者试验均未执行。

| 核验 | 本地结果 |
| --- | --- |
| node --test tests/*.test.js | 32 项通过。包括旋转约定、配色、选区检查、标识符、候选排序与 MVS 校验 |
| Python unittest | 6 项通过。覆盖批量、多视图、离线文件、失败输入和覆盖保护 |
| tests/browser.mjs 与 tests/v3-browser.mjs | 模型旋转、复位、显示、配色、候选、冲突处理、PNG / JSON / MVSJ 导出。另用两份真实 PDF 检查五个编号与存档线索 |
| tests/product.mjs | 重载后恢复手动颜色、名字、视角与视图，项目文件重开，损坏编号拒绝，移除收藏，窄屏布局 |
| tests/extension.mjs | 隔离 Chromium 工具栏授权、跨域截取、缩放、真实结构和沙箱下载。另验证沙箱内 PDF 读取 |
| tests/report.mjs | 13 个模型、33 对图、两侧选图、复位、切换、导出与离线行为 |
| tests/cameras.mjs | 40 对图、92 个面板资源、数据导出、4 种屏幕宽度 |
| benchmark/cameras/analyze.py | 独立角度核算、关键代码散列、逐对数据表及成对分组重采样均通过 |

## 本地打包

在仓库根目录执行下列命令，打包脚本只需 Python 3.10 以上的标准库。在完整的 Git 工作副本中运行，脚本使用已跟踪的源文件清单。首次安装 npm 依赖需要网络或已有完整缓存。重建真实论文交互评测需要 13 个坐标文件，源码已在 benchmark/coordinates/ 中附带可复现的坐标快照。重新测量文本抽取才需要额外获取 PDF。

~~~sh
npm ci --ignore-scripts
npm run release
python scripts/archive.py
~~~

打包脚本只选取项目目录和指定构建产物，包含原始测试渲染、示例、许可证和坐标，不包含论文全文、工作区收藏或 node_modules。解压后可用 SHA256SUMS.txt 核对包内文件。
