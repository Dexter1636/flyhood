# Phase 09B V1.0 发布交接

项目负责人已验收 09A，并指定由自己推送 GitHub、连接 Cloudflare Pages Free 和上线。09B 以 `58d0ade` 为质量基线，交付静态发布包验证、许可告知和线上验收步骤。玩法、地图范围和模型继续使用 09A 验收基线。预算及检查点沿用 [路线图](../ROADMAP.md) 的默认 12 美元目标，实时 API 费用不可见。

## Cloudflare Pages 配置

负责人推送发布提交后，在 Cloudflare 的 **Workers & Pages** 中创建 **Pages** 项目并连接 GitHub 仓库。使用以下生产设置。 [Git 集成](https://developers.cloudflare.com/pages/get-started/git-integration/) · [构建设置](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [构建镜像](https://developers.cloudflare.com/pages/configuration/build-image/)

| 字段 | 值 |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | 留空，使用仓库根目录 |
| Build command | `pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build` |
| Build output directory | `dist` |
| Build system | v3 |
| 环境变量 | `NODE_VERSION=22.18.0`、`PNPM_VERSION=10.28.0`、`SKIP_DEPENDENCY_INSTALL=1` |

环境变量固定本地已验证的版本，由构建命令按 lockfile 安装一次。预览分支如启用，使用相同变量。地图瓦片已纳入 Git，云端构建只需要 Node.js 和 pnpm。首次使用项目的 `pages.dev` 地址即可。当前官方 Free 配额为每站 20,000 个静态文件、单文件 25 MiB、每月 500 次构建。静态资源请求免费且不限量。 [平台限制](https://developers.cloudflare.com/pages/platform/limits/) · [静态请求计费](https://developers.cloudflare.com/pages/functions/pricing/)

## 本地复验

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm preview --host 127.0.0.1 --port 4199
```

生产预览中打开 `/?measure=1`，按 [09A 回放](09a-quality.md#复跑) 使用 `tools/browser/phase-08.js` 复跑三种玩法、两机场起降、设置和瓦片恢复。首次可操作传输按 [质量标准](../QUALITY.md) 度量。数据告知、地图包下载与当前素材授权见 [发布告知](../ASSETS.md#09b-发布告知)。

## 本地验证结果

- **干净构建通过** 从 Git 跟踪文件加本阶段变更构建，使用本地缓存执行锁定依赖的离线安装。类型检查、37 项 TypeScript 测试、15 项 Python 地图测试和生产构建通过。
- **静态包通过** 共 2,591 个文件、35,961,174 B。最大文件 627,679 B，低于项目和 Pages Free 单文件上限。上海全图 34,397,684 B，三套地图共 2,574 块瓦片均与索引匹配且可解码。构建仍提示共享三维代码超过默认 500 kB 阈值。
- **本地 Chrome 回放通过** Apple M3、Chrome 159、1920 × 1080、DPR 1。三种玩法、两机场四项挑战、设置与成绩恢复、出生瓦片失败重试通过。黄浦江首飞同源传输 578,749 B，零第三方请求与应用异常。 [本地证据](evidence/09b/local-release.json)
- **站内告知通过** Chrome 从首页、观景页和飞行 HUD 均能打开数据来源页。三套索引和抽样瓦片、地图告知及 Three.js 许可均可在同源生产预览中读取。 [本地证据](evidence/09b/local-release.json)

## 上线验收

1. 在 Pages 日志核对生产分支、提交号、构建退出状态和已发布的 `dist`。使用隐身窗口访问真实 HTTPS 站点，检查首页和黄浦江自由飞行正常进入。
2. 在浏览器 Network 检查站点初次加载及进入场景的请求。资源应全部同源，地图索引应返回 JSON，瓦片应成功加载。可用下方命令校验托管交付的瓦片正文。Chrome 无报错，驾驶舱和小地图可用。
3. 从菜单各跑一次虹桥和浦东的起飞与降落挑战，确认可进入、可结算、可重试。检查数据来源页、地图索引、授权告知与 Three.js 许可的站内链接。
4. 记录上线提交、站点地址、浏览器、设备、网络及首飞结果。邀请朋友从实际可用的网络打开链接并进入自由飞行。大陆普通网络直连按 [产品要求](../PRD.md) 记录结果。

```sh
site='https://你的项目.pages.dev'
curl --compressed -fsS "$site/maps/shanghai-city-v2/0_-1.tile" -o /tmp/flyhood-release.tile
gzip -t /tmp/flyhood-release.tile
```

Cloudflare 构建、正式站点访问及朋友网络均待上线后验证。若云端构建失败、地图无法加载或朋友无法进入首飞，先在本页留下失败证据，待修正并复验后再确认 V1.0 发布。Windows Chromium 实机沿用 09A 的待验证记录。数据许可和站内告知已核查，中国境内公开地图相关要求对本游戏的具体适用性仍待确认。 [地理资源发布记录](../ASSETS.md#本地验证与公开交付)
