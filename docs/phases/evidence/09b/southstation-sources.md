# 上海南站片区

## 对照资料

| 资料 | 核对内容 |
| --- | --- |
| 2026-03-21 南广场公交站现场照片，文件元数据含拍摄日期与坐标 | 轻薄金属站棚、红砖路缘、人行与公交分隔、站旁绿篱。三组照片覆盖南广场车道，站房屋面从以下影像核对。 [机场七线](https://commons.wikimedia.org/wiki/File:Airport_Bus_Route_7_at_Shanghainan_Railway_Station_in_China_20260321.jpg) · [上奉专线](https://commons.wikimedia.org/wiki/File:Shangfeng_Bus_Line_at_South_Square_of_Shanghainan_Railway_Station_in_China_20260321.jpg) · [860 路](https://commons.wikimedia.org/wiki/File:Shanghai_Bus_Route_860_at_South_Square_of_Shanghainan_Railway_Station_in_China_20260321.jpg) |
| Esri World Imagery 鲜明可辨的正射影像，查看范围 121.420–121.431°E、31.1517–31.1602°N，拍摄日期未标注 | 对照圆盖、中央采光顶、放射屋顶网格、西南及东北平行浅拱雨棚、站房上层环形落客路与两侧绿化布局。 [查看相同范围](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.420%2C31.1517%2C121.431%2C31.1602&bboxSR=4326&imageSR=4326&size=1100%2C850&format=jpg&f=image) |
| 2024-07-26 北入口与 2025 改造后现场照片 | 檐口百叶、红字、混凝土环层、站房玻璃、径向屋面构件、雨棚与站台柱位关系。照片只作结构参考。 [北入口](https://commons.wikimedia.org/wiki/File:Shanghainan_exterior_(north)_20240726134020.jpg) · [2025-03-22 金山线站台](https://commons.wikimedia.org/wiki/File:Shanghainan_Railway_Station_Platform_No._1_for_Jinshan_Line_20250322.jpg) · [2025-10-24 候车厅](https://commons.wikimedia.org/wiki/File:Interior_of_Shanghainan_Station_(54882220417).jpg) |
| 2026-12-01 Geofabrik OSM 冻结快照 | 站房屋面 way/95115662 保留 113 个边界点，投影足迹约 273.7 × 272.3 m。两翼轮廓使用 way/587685143、way/587685144，范围内的明线铁路和站台采用同一快照；六个主要客运站台是 ways 95117209、95117212、95117211、95117213、95117214、587672953。沪闵主线、落客道、公交接驳与人行步桥均沿用映射中心线。 [快照](https://download.geofabrik.de/asia/china/shanghai/shanghai-261201.osm.pbf) · [片区配置](../../../../tools/map/config/southstation-detail.json) |

## 游戏取舍

- 圆盖沿用 OSM 边界并细分出环带、径向缝、交错屋面构件、中央采光顶和薄檐；两翼雨棚保留原有伸出长度之差，按六个主要客运站台所在横向位置布置浅拱和柱列。西南侧一站台的柱位沿用经股道净空核对的偏移点。
- 主站房基面 4.8 m、屋盖约 45.7 m 相对场地、玻璃环层、两翼的拱棚与柱尺寸、匝道断面与净空均为观景估计。场地对三块相连屋盖采用统一基面，消除 DEM 把屋顶识别为地面的局部起伏。地面的近地碰撞使用两块分居铁路两侧的房体，保持雨棚与站场下方开敞。
- 沪闵高架仅展开南站接驳所需的双向主线、匝道和步桥，在相邻 OSM 线段端点回接既有桥面。环道、两侧连桥及地面道路分别建模。站前两侧树阵和南广场两段公交薄棚由游戏几何生成，树阵参考正射影像，树数与尺寸为观景估计。
- 图片与卫星图仅用于人工核对。游戏资源为项目生成的几何及依 OSM 构建的地理图层。尚未取得可核实拍摄日期为 2026 年并覆盖站顶的航拍，也未获得竣工图或实测匝道标高。

## 几何复核

| 项目 | 本地核对结果 |
| --- | --- |
| 主站房轮廓与体量 | OSM 轮廓面积约 58,526 m²。采光顶和放射缝可从东南斜视和近垂直俯视辨识。Chrome 独立渲染核对了主站房和两翼，三个模型共 17 个材质批次、25,406 个三角形，顶点均为有限值。 |
| 沪闵高架分层 | 沿原中心线分别生成 39 条高架、步桥及接驳路，分成 555 段。两条匝道与沪闵主线上下层在平面真实交叉。用构建器输出的三角桥面，在相交区域计算上层桥板底至下层面间距，最小为 4.86 m（69709342 × 69709343）和 4.88 m（69709344 × 69709343）。 |
| 站台棚及桥墩 | 西南和东北雨棚与匝道在平面有三处重叠。以 0.5 m 网格采样比较桥面与屋盖高度，最小实体间距约 0.57 m。另用附近铁路和建筑足迹复核局部构建的 462 根道路桥墩。 |
| 观景与证据边界 | 地图地标位于圆屋盖中心附近，飞行导航可选上海南站。独立模型验证使用东南侧约 650 m 斜距和俯视机位。路面净空基于游戏断面和 OSM 相对层级估算。整城瓦片加载、全屏地图及真实飞行回放以集成验收记录为准。 |
