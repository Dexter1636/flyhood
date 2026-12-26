# 长期技术决策

下列选择已由项目负责人确认作为实施起点。标为待验证的行为与性能由对应阶段提供证据。现行接口与依赖见 [总体架构](ARCHITECTURE.md)。

| 决策 | 依据、取舍与重评条件 |
| --- | --- |
| Three.js 与 WebGL 2 | 单城可控场景需要灵活的模型、材质和镜头。Three.js 具备 GLB 加载、批量绘制和资源回收能力。CesiumJS 的地球模型、坐标精度和 3D Tiles 适用于全球或多源场景，会扩大当前地理空间集成范围。基线以真实 Chromium 的 GPU 渲染验证，只有代表场景的瓶颈可复现且可归因于渲染选型时才重评渲染器。 [Three.js](https://threejs.org/docs/#api/en/renderers/WebGLRenderer) · [CesiumJS](https://cesium.com/platform/cesiumjs/) |
| TypeScript、Vite、pnpm 与 DOM UI | Vite 负责本地开发和静态构建，类型检查单独执行。DOM 承载少量菜单和 HUD，Three.js 渲染场景，Web Audio 为音频方案。纯 TypeScript 飞行核心使用 Node.js 内置测试运行器，可直接在固定版本的 Node.js 中执行。浏览器验证使用 Playwright 与实际 Chrome。 [Vite 指南](https://vite.dev/guide/features.html#typescript) |
| 独立 TypeScript 飞行模型 | 单机型与轻度模拟可用小型、可调和可测的模型满足。JSBSim 提供更通用的动力学，但浏览器集成、机型配置和调校成本更高。若 02 的滑翔、转弯、起降证据表明当前模型存在难以修复的结构缺陷，重新比较方案。 [JSBSim](https://github.com/JSBSim-Team/jsbsim) |
| 离线构建与同源资产 | Python 处理地理数据，运行时消费分块产物。原创飞机及独立地标使用 GLB 候选格式，普通建筑与地表可用合并几何，重复式样可测试实例化。OSM 优先，测得关键缺口后比较一次 Overture 样本。01B 样本采用 1 km 瓦片、gzip JSON、按块合批及 2 个并发请求。Phase 04 版本 2 延用该传输格式，加入连续地形网格、瓦片局部顶点和格网索引。以小样本和后续全城包实测决定是否增加远景 LOD 或更换编码。 [地图契约](MAP_PIPELINE.md#phase-04-资源契约) |
| Cloudflare Pages Free 与 Direct Upload | 地图离线生成，检查后上传静态产物，可由项目负责人控制发布时间。Cloudflare 官方资料列明 Free 每站最多 20,000 文件、单个资源 25 MiB、每月 500 次托管构建，静态请求免费且不限量。选择 Direct Upload 后若要改成 Git 集成，需要新建 Pages 项目。部署前复核当前配额，实际站点和目标网络仍待验证。 [平台限制](https://developers.cloudflare.com/pages/platform/limits/) · [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [静态请求计费](https://developers.cloudflare.com/pages/functions/pricing/) |
