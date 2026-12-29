# Flyhood

*Your city. Your sky.*

Flyhood（`flyhood`）是一款桌面浏览器 3D 飞行游戏。V1.0 让玩家驾驶轻型螺旋桨飞机，以真实地理比例飞过上海，在虹桥、浦东起降，或自由探索熟悉的城市。

## 本地运行

当前提供上海自由飞行、虹桥与浦东的起降挑战、上海全图和地标观景。使用 Node.js `22.18.0`、pnpm `10.28.0` 与桌面 Chrome。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的本地地址，选择「自由飞行」「起飞挑战」或「降落挑战」。默认从黄浦江上空出发。挑战可选虹桥或浦东，结算显示分项成绩和改进建议。按 V 切换视角，按住左键拖动环视，松手后自动回中。点击右下角小地图可暂停并查看全屏地图。右上角可暂停或切换 1×、5×、10×，重新开始和设置位于底部「菜单」。 [玩法与操作](docs/PRD.md)

首页的「上海全图」提供观景、地标机位和机场路线。左键拖动旋转，滚轮缩放。观景页保留 [虹桥试飞](docs/phases/07a-hongqiao.md#人工复验)、[浦东试飞](docs/phases/07b-pudong.md#人工复验) 和平地试飞入口，供独立复验。 [地标验收](docs/phases/06-city-visuals.md)

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1
```

生产产物输出到 `dist/`。地图开发环境使用 Python `3.14.3` 和 uv `0.9.8`，依赖以 `tools/map/uv.lock` 为准。使用 `/?map=pipeline` 打开含地形的上海构建样本。 [Phase 04 样本](docs/phases/04-map-pipeline.md) · [上海全图重建](docs/phases/07b-pudong.md#重建与浏览器回放)

## 离线游玩包

从已发布版本的 GitHub Release **Assets** 下载适合设备的 `Flyhood-<版本>-<平台>.zip`。完整解压后，macOS 双击 `Launch Flyhood.command`，Windows 双击 `Flyhood.exe`。启动器会打开浏览器，游戏和上海全图均从硬盘读取。游玩期间保留启动窗口，关闭窗口或按 Ctrl+C 可退出。推荐桌面 Chrome 或 Edge。

维护者可用 `python3 tools/offline/build.py v1.0.0` 构建 ZIP 和配套校验文件。打包需要 Go 1.24+、Python 3.9+、上述 Node.js 和 pnpm 环境。产物写入 `output/releases/`。各平台发布前的实机复验和上传说明见 [离线包发布交接](docs/phases/09b-release.md#github-release-离线游玩包)。

## 部署

项目负责人通过 GitHub 的 `main` 分支连接 Cloudflare Pages Free。生产构建直接使用仓库内的地图包。Pages 配置、上线后验收步骤及发布状态见 [V1.0 发布交接](docs/phases/09b-release.md)。 [数据来源与许可证](public/credits.html)

## 项目入口

- [当前进度](docs/PROGRESS.md) 与 [协作规范](AGENTS.md) 提供跨会话恢复入口。
- [产品需求](docs/PRD.md)、[总体架构](docs/ARCHITECTURE.md) 和 [开发路线](docs/ROADMAP.md) 记录 V1.0 的范围、设计和阶段依赖。
