# 素材与数据来源

第一版以自用和本地验证优先。从开始使用时登记实际输入的获取地址、快照或版本、校验值、许可证据、署名文字、发布限制和派生方式。首表记录 Phase 00 候选及核查状态。

| 来源与用途 | 已核查 | 使用前或发布前待核查 |
| --- | --- | --- |
| OSM 数据与 Overpass 小样本 | 数据许可为 ODbL，OSMF 提供署名与 Produced Work 指引。Overpass 聚合探测结果见 [地图构建](MAP_PIPELINE.md)。 | 锁定可重建的快照及提取路径，遵守下载服务的访问限制。识别运行时瓦片和构建产物是否为衍生数据库或由其生成的作品。 [版权](https://www.openstreetmap.org/copyright) · [OSMF 署名](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) · [Produced Work](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) |
| OurAirports 机场参考 | 下载页面声明公有领域、无准确性保证，两机场有公开跑道条目。 | 核对冻结数据的更新时间、运行状态和位置。OSM 与机场来源各自保留来源链。 [下载及说明](https://ourairports.com/data/) · [虹桥](https://ourairports.com/airports/ZSSS/runways.html) · [浦东](https://ourairports.com/airports/ZSPD/runways.html) |
| Copernicus DEM GLO-30 Public / GLO-90 | 已查到产品描述和公开分发说明。GLO-30 Public 有少量区域公开瓦片缺失。 | 确认所需上海瓦片及数据版本。核对所选产品许可、修改后的署名文字和再分发条款。 [产品说明](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) · [分发及许可入口](https://registry.opendata.aws/copernicus-dem/) |
| Overture Buildings 备选 | 有按主题及来源列出的归属信息。 | 仅在实际缺口需补证时比较，核对快照、逐来源权利和与 OSM 混合后的发布义务。 [归属说明](https://docs.overturemaps.org/attribution/) |
| 模型、纹理、字体、声音 | 计划优先用原创模型、几何和材质，原型优先用系统字体。 | 保存原创来源与生成方式。采用第三方资源时确认修改、再分发、网页使用和署名权利，需要时将授权文件与资源一起交付。 |

## 本地验证与公开交付

- 地标和机场建模可以查阅合法的参考资料。游戏包只包含项目可自托管的资源，运行时字体、模型、贴图、声音和解码器均走同源。
- 使用 OSM 的场景显示可见署名并提供归属入口。公开使用衍生数据库或从衍生数据库产生的作品时，根据 ODbL §4.6 向接收者提供适用的机器可读数据库，或全部改动与生成方式。把数据发布告知与运行时加载分开安排。 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- 自用原型阶段以来源记录为主。实际公开上海地图前，核查采用数据的公开许可，以及地图内容呈现、审核或服务要求的适用性。Phase 00 未确认游戏场景的具体适用结论。 [国家法律法规数据库](https://flk.npc.gov.cn/)

## 01A 实际使用

以下输入在当地时间 2026-12-26 获取（UTC 2026-12-25）。实际 SHA-256、范围与 OSM 元素最近编辑时间见 [地图报告](phases/evidence/01a/map.json) 及 [机场和高程报告](phases/evidence/01a/airports.json)。

| 本地原始文件 | 获取方式 |
| --- | --- |
| `core-west.osm` | OSM map XML，bbox 为 `121.480,31.224,121.500,31.248`。[获取](https://api.openstreetmap.org/api/0.6/map?bbox=121.480,31.224,121.500,31.248) |
| `core-east.osm` | OSM map XML，bbox 为 `121.500,31.224,121.520,31.248`。[获取](https://api.openstreetmap.org/api/0.6/map?bbox=121.500,31.224,121.520,31.248) |
| `core-water.osm` | 补取水面关系 16334990 的缺失外环成员。[获取](https://api.openstreetmap.org/api/0.6/relation/16334990/full) |
| `neighborhood.osm` | OSM map XML，bbox 为 `121.435,31.226,121.444,31.231`。[获取](https://api.openstreetmap.org/api/0.6/map?bbox=121.435,31.226,121.444,31.231) |
| `airports.json` | Overpass Private Coffee 的虹桥与浦东跑道 way，记录底库时间 `2026-12-25T17:09:06Z`。[接口](https://overpass.private.coffee/api/interpreter) |
| `runways.csv` | OurAirports 跑道 CSV，取 ZSSS、ZSPD 作离线对照。[获取](https://ourairports.com/data/runways.csv) |
| `shanghai-dem.tif` | 公开 GLO-30 瓦片 N31 E121，分发对象 Last-Modified 为 2022-05-09。[获取](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N31_00_E121_00_DEM/Copernicus_DSM_COG_10_N31_00_E121_00_DEM.tif) |

```overpass
[out:json][timeout:15];
(
  way[aeroway=runway](31.175,121.320,31.215,121.360);
  way[aeroway=runway](31.105,121.775,31.184,121.840);
);
out geom;
```

- 场景署名为 © OpenStreetMap contributors。OSM 轮廓、道路和水系经裁剪、投影后写入样本。窗口外地表为占位平面，建筑推算来源逐部件保留。
- 东方明珠由项目用 Three.js 基本几何原创搭建，位置从 OSM way 40778038 的轮廓质心取得。模型参考公开总高 468 米，部件尺寸为近似值。场景使用系统字体和程序化材质。 [东方明珠条目](https://en.wikipedia.org/wiki/Oriental_Pearl_Tower)
- 上海中心大厦、上海环球金融中心和金茂大厦用原创几何近似外形和朝向。位置取 OSM way 165792123、10691100、376075961 的轮廓质心，总高分别采用这些要素所记录的 632、492 和 420.5 米。 [锚点与输入校验值](phases/evidence/01a/map.json)
- 09B 精修沿用四座地标的 OSM 锚点与总高。东方明珠的球体分色、斜撑和小球布局参考 Wikimedia Commons 外景照。三座高楼的幕墙和塔冠参考 Gensler、KPF 和 SOM 的项目说明与外景照片。照片用于本地参考。发布模型和纹理由代码生成，细部比例、颜色及幕墙分格为观景估算。 [东方明珠实拍](https://commons.wikimedia.org/wiki/File:Oriental_Pearl_Tower_2012.jpg) · [上海中心](https://www.gensler.com/projects/shanghai-tower) · [环球金融中心](https://www.kpf.com/project/shanghai-world-financial-center) · [金茂大厦](https://www.som.com/projects/jin-mao-tower/)
- 东方明珠日景材质按 2025 年 11 月 26 日近景和 2026 年 10 月 21 日北外滩实拍校色。照片用于比对分色和材质，色值按游戏光照估算。 [2025 年近景](https://commons.wikimedia.org/wiki/File:Oriental_Pearl_Tower_20251126.jpg) · [2026 年北外滩视角](https://commons.wikimedia.org/wiki/File:Oriental_Pearl_Tower_view_from_the_North_Bund,_Oct._21st,_2026.jpg)

## 02 实际使用

- 试飞场地面、轻型机和螺旋桨均为原创程序化几何与材质，跑道标线由 Canvas 绘制到同一张纹理。界面沿用系统字体。 [场景源代码](../src/flight/scene.ts)

## 03 实际使用

- 天空渐变、驾驶舱几何与六联仪表为程序化原创，沿用系统字体。发动机脉冲、气流噪声及接地反馈由 Web Audio 在运行时生成。 [驾驶舱](../src/flight/cockpit.ts) · [仪表](../src/flight/instruments.ts) · [声音](../src/flight/audio.ts)

## 04 实际使用

- 版本 2 样本复用 01A 冻结的 `core-west.osm`、`core-east.osm`、`core-water.osm` 和 N31 E121 高程瓦片。构建报告提供逐文件校验值。Copernicus DEM 使用 EGM2008 高程基准，样本进行了投影、平均重采样、中值滤波和分块。保留同一项目 OSM 署名及四个原创地标。公开分发按本页发布要求复核。 [Copernicus DEM 产品说明](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM)

## 05 实际使用

- 上海 OSM 采用 Geofabrik 有日期的 `shanghai-261201.osm.pbf`，数据同步时间为 `2026-12-01T20:58:13Z`，序号 863。下载后与发布方 MD5 比对，SHA-256 见阶段构建证据。提取范围以该快照的边界多边形对照，交付包仅保留游戏图层。沿用场景内 OSM 署名。 [快照](https://download.geofabrik.de/asia/china/shanghai/shanghai-261201.osm.pbf) · [校验文件](https://download.geofabrik.de/asia/china/shanghai/shanghai-261201.osm.pbf.md5) · [区域页面](https://download.geofabrik.de/asia/china/shanghai.html)
- 高程继续使用 01A 的 `shanghai-dem.tif`（Copernicus GLO-30 N31 E121，EGM2008）。沿用 04 的重采样和滤波。保持地理真比例，基础机场铺面和水面随地表网格。 [输入登记](#01a-实际使用)
- 跑道、滑行道和停机坪来自 OSM。宽度优先采用合理的 OSM 标注，缺失时分别以 45 m 和 22 m 表现跑道与滑行道。机场观测机位按地理位置配置，各跑道准确的阈值、高程和运行资料留待机场阶段核验。

## 06 实际使用

- 上海沿用 Phase 05 的冻结输入及 OSM 署名。五座新地标采用冻结足迹定位，基于标志性轮廓手工构造原创几何。数据缺失的构件尺寸按外形估算。 [要素编号与建模配置](../tools/map/config/shanghai-visuals.json)
- 外滩三座地标采用冻结 OSM 的外墙轮廓、内院与临江边线，加上海关钟楼的轮廓中心。外立面细节、原汇丰大楼穹顶和和平饭店塔冠的位置与高度仍为视觉近似。 [外滩对位证据](phases/evidence/06/bund-fit.json)
- 外滩及世博五座地标的用地标高基于周边地表样本估算，用于校正 DSM 中建筑造成的地面凸起。原始高程来源见 Phase 05 记录。
- 南浦、杨浦和延安东路立交使用冻结的 OSM 道路和匝道中心线。桥塔、缆索、桥墩、桥面高度与厚度是视觉估算。地标模型、桥塔、水面与天空均由项目生成。场景运行时资源继续同源托管。
- 后续优化沿用同一快照。会议中心、震旦国际大楼、上海大厦、浦江饭店和上海邮政总局的平面位置及朝向来自 OSM 足迹，外白渡桥和三条高架主线来自 OSM 中心线。照片与视频供观察外形、材质和相对比例，发布包使用原创几何。 [参考资料及使用范围](phases/06-city-visuals.md#实拍对照与主线高架扩展)
- 中环高架主线、外滩沿街足迹、人民英雄纪念塔广场、信号台和陈毅像沿用同一 OSM 快照。外滩景区航拍和纪念塔实拍用于校对临江轮廓与广场造型。石材、窗列、冠顶和估算高程为原创观景近似。 [外滩与中环增补](phases/06-city-visuals.md#外滩建筑群与中环高架)

- 体育场馆、虹桥站及其两片雨棚、国家会展中心与迪士尼地标均按同一 OSM 快照的足迹摆放。虹桥股道和站台来自站区 OSM 中心线和多边形。参考图和官方展馆平面只用于校对外形。模型由项目生成，构件尺寸与地坪标高为观景估算。 [本轮参考资料](phases/06-city-visuals.md#体育场馆虹桥枢纽与迪士尼)


## 07A 实际使用

- 虹桥机场边界、两条跑道轴线、滑行道、停机坪和航站楼沿用 05 冻结的上海 PBF。OSM 虹桥机场关系的 `ele=3` 用于估算跑道平整标高。端点、宽度和编号沿用冻结 OSM，OurAirports 对照仅作为早期数据勘察。航站楼外观、跑道标线和灯光为原创几何与程序化纹理。 [机场配置](../tools/map/config/shanghai-city.json) · [早期对照](phases/evidence/01a/airports.json)

- 补充细节使用同一冻结 PBF 的停车点、停车引导线、等待点、登机口及空管塔锚点。跑道宽度、阈值和末端偏移核对 2026 年 CAAC 机场图。已查阅的实拍用于核对 T1、T2 与塔台。视觉灯具及登机桥几何为近似，参考图与航图仅供建模对照。 [来源和推定范围](phases/07a-hongqiao.md#虹桥细节补充)

## 07B 实际使用

- 浦东机场复用冻结 PBF 与 GLO-30 DSM。跑道编号、长度、宽度、灯光类型和机场标高参考 2026 年 CAAC 机场图，跑道端点、铺面、引导线及建筑平面取冻结 OSM。航站楼造型查阅 2024 航拍，运行时使用原创几何和程序纹理。 [浦东来源与估算范围](phases/07b-pudong.md#数据与场景)
- 09B 的机场接驳道路、磁浮北侧进站段、停车楼和航站楼平面继续使用冻结 PBF。用机场集团楼层图、停车指南、磁浮指南及公开航拍和站房照片校对空间关系。实际游戏仅包含离线生成的几何，桥面标高、停车楼通道剖面、雨棚净空和磁浮梁截面均为观景估算。 [核对来源和数据细节](phases/09b-release.md#两场陆侧路网与接驳)
- 发布前补充两机场高架与市区塔楼使用相同的冻结 PBF。太古地产前滩太古里项目页的照片用于对照裙房与周边塔楼相对体量。照片仅供参考，未纳入游戏包。 [太古地产项目页](https://www.swireproperties.com/en/portfolio/current-developments/taikoo-li-qiantan/) · [地图配置](../tools/map/config/shanghai-visuals.json)
- 卢浦、徐浦的桥面与引桥沿用同一冻结 PBF。原创几何按 OSM 桥体轮廓和桥型标签定位，并参考卢浦钢拱和徐浦 A 形塔的公开照片。桥塔、拱肋、桥面标高和结构细节是观景估算。 [卢浦照片](https://commons.wikimedia.org/wiki/File:View_of_Lupu_Bridge_from_Pudong_in_Shanghai,_China_20260711_01.jpg) · [徐浦照片](https://commons.wikimedia.org/wiki/File:The_Xupu_Bridge.jpg) · [桥梁配置](../tools/map/config/shanghai-visuals.json)

- 前滩、西岸、上海南站和爱博三村沿用冻结 OSM 足迹及中心线。公开实拍、建筑方资料和 Esri 影像用于人工核对屋面、立面、道路层级和绿化，照片及影像文件未随游戏分发。构件尺寸、部分楼高、道路标高和树冠为观景近似。 [前滩](phases/evidence/09b/qiantan-sources.md) · [西岸](phases/evidence/09b/westbund-sources.md) · [上海南站](phases/evidence/09b/southstation-sources.md) · [爱博三村](phases/evidence/09b/aibo-sources.md)

## 陆家嘴与外滩核心景观

- 市中心塔楼平面、可用高度及楼层标签取自 [05 冻结的上海 OSM 与高程数据](#05-实际使用)。「陆家嘴」范围覆盖金融城、浦东南路附近楼群至东昌、汤臣滨江附近住宅，「外滩」覆盖苏州河口至南外滩及历史沿街建筑背后一带。精修范围、单栋楼高补全及模型配置均在 [市中心场景配置](../tools/map/config/central-shanghai-detail.json)。
- 交银楼体部件 `447130387`、`447130389`，中银大厦塔身 `164957792`，浦东美术馆足迹 `803292747`，正大广场 `40779113`、陆家嘴绿地 `40779542`、复星艺术中心 `520214798` 及 BFC 双塔 `447024809`、`447024817` 取自同版 OSM。交银斜顶按 OSM 屋顶朝向与高度标签构造。裙楼精修沿同一快照的整体轮廓和塔身部件，包含国金中心商场 `526005642`、上海中心两侧的商业轮廓 `967281057`、`967281058`、环球金融中心配楼 `165591946` 和 BFC 商业轮廓 `520214805`、`520214806`。上海中心和金茂大厦的首层立面为原创几何。幕墙、柱列、入口雨棚、未标注的裙房高度和接地标高为观景近似。
- 两岸岸线取黄浦江水面 way `71118583`，外滩铺装和东岸绿道沿同版 OSM 步道及面。明珠环廊以 `48876367` 为外轮廓，接入 `104439072` 等步行设施，其余岸墙断面、屋顶轮廓、楼面材质、平台宽度、局部建筑基座标高与植被分布按观景尺度估算。码头步桥沿 PBF 样本所列岸侧节点定位。发布包提供自托管的瓦片和原创三维几何，地理数据沿用现有署名与下载方式。
- 两岸精修参考 2026 年 7 月 23 日在外滩拍摄的两张陆家嘴全景、2025 年 6 月 18 日陆家嘴全景、2025 年 5 月 1 日海关大楼近景。浦东美术馆的镜厅玻璃比例和屋顶构筑物用 2021 年日间近照补证。上海市文化和旅游局 2025 年 2 月 21 日发布的外滩专题提供上海总会及和平饭店南北楼外景，配图拍摄日期未标明。照片仅作人工对照。 [2026 年陆家嘴一](https://commons.wikimedia.org/wiki/File:Lujiazui_from_the_Bund_(1).jpg) · [2026 年陆家嘴二](https://commons.wikimedia.org/wiki/File:Lujiazui_from_the_Bund_(2).jpg) · [2025 年陆家嘴](https://commons.wikimedia.org/wiki/File:Shanghai_skyline_Pudong.jpg) · [海关大楼](https://commons.wikimedia.org/wiki/File:Customs_House,_Shanghai_20250501-1.jpg) · [美术馆江面](https://commons.wikimedia.org/wiki/File:Museum_of_Art_Pudong_from_the_Bund.jpg) · [美术馆屋顶](https://commons.wikimedia.org/wiki/File:Rooftop_Museum_of_Art_Pudong.jpg) · [上海市文旅局外滩专题](https://whlyj.sh.gov.cn/gqfc/20250221/db645ed1893344389e44078b95440bdd.html)
- 浦东美术馆专用模型按原 OSM 足迹和两个临江节点定向，美术馆与广场之间的边界按实拍估算。国金中心双塔及临江白框塔楼沿用 OSM 高度或楼层换算值。两岸车行面随全城道路数据按统一样式构建，立面尺寸、树冠和滨水铺装为观景估算。 [市中心场景配置](../tools/map/config/central-shanghai-detail.json)

## 首页画面

- 首页使用游戏的陆家嘴实景。复拍时在 Chrome 以 4388 × 2160 的视口和 DPR 1 打开 `/?map=city&measure=1`，待默认机位的 `flyhoodMeasure()` 显示瓦片就绪且无待加载或失败项。隐藏页眉、页脚和加载提示，从左上角原生截取 3840 × 2160 的 PNG，让主要建筑落在菜单右侧。用 Chrome Canvas 将原尺寸图以 0.92 质量编码为 WebP，再将同一张 PNG 高质量缩小到 1920 × 1080，以 0.88 质量编码为 WebP。首页按铺满画面所需的像素宽度选图，画面沿用冻结上海数据和原创地标。 [1080p 图像](../src/game/shanghai-cover-1920.webp) · [4K 图像](../src/game/shanghai-cover-3840.webp)

## 09B 发布告知

- 全屏飞行地图的水系来自同一上海地图包的 OSM 派生瓦片，可用地图工具再生。全屏视图沿用同源数据来源链接。 [地图构建](MAP_PIPELINE.md#phase-04-资源契约)

- 首页、地图观察页和上海飞行 HUD 的可见 OSM 署名链接到同源告知页。该页提供三套实际发布的地图索引、瓦片下载方式及随附告知。每套索引和其列出的完整 gzip JSON 瓦片提供游戏使用的机器可读地图数据库，落实 ODbL §4.2、§4.3 及 §4.6 的告知与数据获取方式。 [发布告知](../public/credits.html) · [随地图下载的告知](../public/maps/NOTICE.txt) · [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)
- GitHub Release 单 HTML 的「数据来源」提供相同的署名、许可和三套实际随包地图。点击「导出地图数据（ZIP）」可取出原始索引、gzip 瓦片和地图授权告知。 [离线游玩包](phases/09b-release.md#github-release-离线游玩包)
- 已核对 Copernicus GLO-30 Free & Open 许可第 4 至 6 条，允许复制、分发、公开传播、修改及组合，附带署名、责任告知及后续分发要求。发布告知页和下载告知均采用修改后高程的署名和责任文字。模型、机场图和实拍资料的使用范围见其阶段登记。Three.js `0.188.0` 的 MIT 全文作为静态文件提供。 [Copernicus 官方许可](https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf) · [Three.js 授权](../public/licenses/three.txt)
- Release 离线游玩包随附同一份地图、告知及 Three.js 许可。启动器仅使用 Go 标准库，打包时从实际工具链复制 Go 的许可证、专利声明以及随标准库使用的 `golang.org/x` 许可证。 [Go 许可证](https://go.dev/LICENSE) · [打包脚本](../tools/offline/build.py)
