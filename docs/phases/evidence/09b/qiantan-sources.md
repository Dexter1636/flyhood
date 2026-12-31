# 前滩中心、太古里、晶耀前滩与滨江

## 参考资料

| 资料 | 影像时间 | 对照内容 |
| --- | --- | --- |
| City Soundwalks 前滩太古里步行实拍 | 作者注明 2026-10-20 傍晚拍摄，页面同日发布。 | 查阅封面、公开缩略帧与章节说明。核对中央广场下沉台阶、不同高度的连廊、深木与浅石两区立面、上部露台。说明列出约 450 m 的天空环道及约 80 m 的悦目桥。 [视频](https://www.youtube.com/watch?v=OMYyRdY68BI) |
| Tour Walking 前滩太古里与前滩汇步行实拍 | 2026-09-27 发布，具体拍摄日期未知。 | 封面可见多层开口、延伸出外墙的楼板和木区、石区的质感差异。背后的前滩中心幕墙提供竖向肋和横向带的近景对照。 [视频](https://www.youtube.com/watch?v=Excal8tJTKc) |
| 前滩杨思西路实拍 | EXIF 为 2026-07-11 17:55:21。 | 核对外围道路有标线、人行道与低矮绿篱的空间关系。模型的道路、步道位置由冻结 OSM 定位。 [照片](https://commons.wikimedia.org/wiki/File:S9G-109_at_Yangsi_Rd._(W.)_in_Qiantan,_Pudong,_Shanghai,_China_20260711.jpg) |
| 太古地产项目俯视和街景照片 | 项目相册未标注拍摄日期。 | 核对浅石材楼板与玻璃开口、木区深色柱列、屋顶绿化、红色环道和邻近晶耀前滩的折面玻璃。项目页给出约 450 m 的天空环道。 [太古地产项目页](https://www.swireproperties.com/en/portfolio/current-developments/taikoo-li-qiantan/) |
| KPF 前滩中心项目实拍和设计说明 | 项目页初次发布于 2020-09-09，2025-10-23 更新。照片拍摄日期未知。 | 核对 3 m 间距的竖肋、塔冠交织格栅和酒店冠部水平带起伏。KPF 记为 270 m 办公塔，冻结 OSM 的主塔部件标为 280 m。 [KPF](https://www.kpf.com/project/qiantan-center) · [OSM 部件](https://www.openstreetmap.org/way/1540167631) |
| 前滩中心西侧全高照片 | EXIF 为 2024-02-18 16:52:17。 | 核对塔身比例、主塔与香格里拉酒店的相对关系。图片说明记为 280 m。 [照片](https://commons.wikimedia.org/wiki/File:Qiantan_Center,_Shanghai,_China.jpg) |
| Esri World Imagery 卫星图及覆盖元数据 | 太古里位置的元数据记为 2025-04-07，Vantor Vivid Advanced，原分辨率 0.34 m。 | 对照沿江道路、体育场馆与水体、前滩公园与东岸绿道、太古里局部环道平面。斜视透视与屋顶高度造成屋顶相对地面足迹偏移，逐栋定位采用 OSM。 [局部影像](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.4753%2C31.153%2C121.4788%2C31.1568&bboxSR=4326&imageSR=4326&size=760%2C820&format=jpg&f=image) · [采集元数据](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify?geometry=121.4768%2C31.1550&geometryType=esriGeometryPoint&sr=4326&mapExtent=121.4618%2C31.150%2C121.4845%2C31.1645&imageDisplay=1300%2C950%2C96&tolerance=1&layers=all&returnGeometry=false&f=json) |

参考图像供观察形状和空间关系。运行时使用原创几何和材质。楼栋足迹、正面轴线、道路和桥梁中心线沿用 2026-12-01 冻结的上海 OSM PBF。 [地图输入登记](../../../ASSETS.md#05-实际使用)

## 模型与尺寸

- 前滩中心沿用主塔 280 m 总高，采用约 270 m 主体和约 10 m 露出主体顶部的格栅冠。该拆分用于协调设计页与 OSM 标签，尺寸未做现场测量。香格里拉沿用本项目原估高 108 m。两栋采用不同幕墙与冠顶造型。共用裙房后续按实拍重建。 [模型](../../../../src/shanghai-qiantan.ts) · [裙房资料](#前滩中心与香格里拉裙房)
- 太古里七个冻结建筑足迹演绎木区、石区、分层店面、屋顶花园和楼间连桥。楼体按冻结 OSM 的 20 m，屋顶盆栽、连接平台、环道宽度和支承为观景估算。环道根据卫星图所示双回环造型与项目相册近似布置。冻结底图对局部高架平台覆盖不足，跨建筑段采用连续铺面与估算桥墩。
- 晶耀前滩六处冻结楼栋足迹采用折面幕墙、斜屋面和浅色折线。上部高度约 61–94 m，塔楼估高、对角折面和裙房高度来自外形与相对体量判断。片区保留原有水系、道路及外围建筑。
- 前滩公园、东岸绿道和场馆周边补入 13 条慢行道、5 段步骑或机动车桥、93 株程序化树木。步道与桥梁在冻结 OSM 的原中心线上，桥面宽度、厚度、净空、树木位置和近地模型平整标高为观景估算。 [区域配置](../../../../tools/map/config/qiantan-detail.json)

## 本地验证

- 独立区域小样用 `tools/map/build.py` 构建，读入冻结 PBF、同一 Copernicus GLO-30 高程及前滩配置片段。15 处建筑足迹均生成，5 段桥生成 55 段 deck。支承与树木完成后的最终四区瓦片验证见阶段复验。
- 本机 Chrome 1440 × 900 通过观景下拉切换前滩天际线和太古里近景。前滩两块核心瓦片 `-3_8`、`-3_9` 在截图前均已加载且无等待。近景可辨前滩中心的格栅冠、酒店幕墙横带、晶耀折面及屋顶红色环道。浏览器截图是在独立区域小样与真游戏观景入口上取得。最终飞行体验待负责人试飞。

## 信德中心、前滩 31 演艺中心与上海纽约大学

| 资料 | 日期与用途 |
| --- | --- |
| 天华建筑的前滩 31 项目复盘 | 2025-03-21 发布。实拍包括办公塔顶、剧场斜俯视与广场入口，拍摄日期未标明。天华负责方案深化、施工图与 BIM，文中说明办公、剧场、酒店和商业围绕中央广场的布置。用航拍核对塔楼与剧场的前后关系，用沿街照片核对剧场双层椭圆、格栅顶、底部拱券及广场连廊。 [项目复盘](https://www.thape.com/news/868) |
| 信德集团开业公告及 RGB 工程案例 | 信德集团于 2023-10-27 公布开业，确认综合体的功能组成。RGB 工程案例列出办公塔 31 层和酒店 19 层，竣工高度没有在这两处资料中标注。 [开业公告](https://cms1.shuntak.com.hk/en/2023/10/27/shun-taks-first-cultural-and-commercial-landmark-new-bund-31-celebrates-grand-opening/) · [工程案例](https://www.rgb.com.cn/content/?689.html) |
| 上海纽约大学 2026 届毕业典礼 | 校方报道记录 2026-05-16 在前滩校园举行的毕业典礼。现场照片可见内院、树冠及玻璃柱廊。 [校方实拍](https://shanghai.nyu.edu/cn/news/nyu-shanghai-celebrates-class-2026-graduation) |
| 上海建筑设计研究院、KPF 和校方十周年专页 | 上海院提供已建外景、航拍、东西剖面、首层总平面和 39.5 m 西入口跨距。KPF 的项目说明核对四翼风车式布置、立面错动和院内外的不同材质。校方十周年专页确认地上九层。 [上海院](https://mp.weixin.qq.com/s?__biz=MzI2OTQzNTgxMA==&mid=2247537472&idx=1&sn=c9ae2610fdfa44584f12fe95078a0ecd) · [KPF](https://www.kpf.com/project/nyu-shanghai) · [校方](https://10years.shanghai.nyu.edu/cn/qiantan-campus-updates) |
| Esri World Imagery | 2025-04-07 采集，原分辨率 0.34 m，覆盖元数据声明的平面精度为 8.47 m。用来校对剧场长轴、办公塔位置和校园庭院。冻结 OSM 用于地面定位，影像中的高层屋顶存在离轴偏移。 [卫星图](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.4757%2C31.14985%2C121.4822%2C31.1535&bboxSR=4326&imageSR=4326&size=1250%2C821&format=jpg&f=image) · [采集元数据](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify?geometry=121.4806%2C31.1523&geometryType=esriGeometryPoint&sr=4326&mapExtent=121.4757%2C31.14985%2C121.4822%2C31.1535&imageDisplay=1250%2C821%2C96&tolerance=1&layers=all&returnGeometry=false&f=json) |

- 冻结 OSM 将剧场、酒店与沿街基座合绘为一个轮廓。模型按航拍拆分弧面剧场、格栅顶、酒店和裙房，复用分别绘出的办公楼和北侧商业楼足迹，按实拍建造相连的广场与连廊。办公塔、剧场和酒店高度分别按约 152 m、36.5 m 和 83 m 估算。信德中心和剧场采用可辨识的建成外景，照片尚无可确认的 2026 年拍摄日期。 [综合体轮廓](https://www.openstreetmap.org/way/1203106016) · [办公塔足迹](https://www.openstreetmap.org/way/1332566822) · [北侧商业楼足迹](https://www.openstreetmap.org/way/1332566823)
- 上纽大按首层总平与斜俯实拍拆分四翼，恢复低层开口、上层连廊、围合内院和独立庭院亭。西侧入口以 39.5 m 跨距为形态依据，楼顶至最高设备约 44 m 为估算。树冠和设备屏按观景尺度近似。 [校区足迹](https://www.openstreetmap.org/way/1164785875) · [庭院亭足迹](https://www.openstreetmap.org/way/1546451605)
- 五个模型足迹采用 4.2 m 游戏接地标高，沿用前滩相邻区域的基准。剧场和校园分别按有高度范围的体块接入碰撞，庭院、架空入口及连廊下方保留空间。运行时使用原创几何与材质。 [模型](../../../../src/shanghai-qiantan.ts) · [配置](../../../../tools/map/config/qiantan-detail.json)

## 前滩 31 街区连廊复核

| 资料 | 对照内容 |
| --- | --- |
| 前滩 31 三周年活动现场 | 报道于 2026-10-25 发布，画面中的市集标牌标明 2026-10-22 至 25。夜景可辨北侧商业楼与剧场之间的露天二层连桥、桥下柱和首层通道。草坪朝商业楼的日景可辨屋顶金属格栅雨篷、圆形木色格栅体及下方的玻璃转角。 [活动报道](https://hn.china.com/gundong/2026-10/25/content_10202610682.html) · [连桥夜景](https://mjpic25private.oss-cn-hangzhou.aliyuncs.com/Uploadfiles/20261025/6392854157926781567329472.jpg) · [商业楼日景](https://mjpic25private.oss-cn-hangzhou.aliyuncs.com/Uploadfiles/20261025/6392854150877264627467619.jpg) |
| 天华建筑竣工项目复盘 | 2025-03-21 发布，外景照片的拍摄日未知。广场不同方向的实拍显示北入口玻璃连廊的两层楼面和敞开的顶层、剧场侧弧形挑台、信德中心沿广场的裙房、沿楼步道和下地台阶。用于判断相对高度、玻璃分格和柱下开口。 [项目复盘](https://www.thape.com/news/868) · [二层朝北](https://thape-upload.oss-cn-shanghai.aliyuncs.com/uploads/picture/image/8671/5.webp) · [北入口下方](https://thape-upload.oss-cn-shanghai.aliyuncs.com/uploads/picture/image/8674/8.webp) · [广场步道](https://thape-upload.oss-cn-shanghai.aliyuncs.com/uploads/picture/image/8676/10.webp) |
| 地产设计大奖公开项目资料 | 天华为施工图设计单位、巴马丹拿为建筑设计单位。文字明确办公、酒店、演艺和商业有连廊环通，并说明项目与地铁和 BRT 的立体联系。鸟瞰为设计效果图，用于辨认建筑关系，建成细节以实拍和卫星图为准。 [项目案例](https://www.credaward.com/zh/project/284039) |
| 2025-04-07 Esri 影像和冻结 OSM 足迹 | 以道路与低层边线配准商业楼、剧场、酒店裙房、内广场、草坪及步道的位置。高层屋顶存在离轴位移。模型沿用原瓦片的三个锚点及约 4.2 m 的地形基准。 [卫星图](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=121.4757%2C31.14985%2C121.4822%2C31.1535&bboxSR=4326&imageSR=4326&size=1250%2C821&format=jpg&f=image) · [办公塔足迹](https://www.openstreetmap.org/way/1332566822) · [北侧商业楼足迹](https://www.openstreetmap.org/way/1332566823) · [剧场与酒店足迹](https://www.openstreetmap.org/way/1203106016) |

以游戏地面为基准，北入口至商业楼的玻璃连廊采用约 8.4 m 宽，二层、三层和屋顶步道面分别取约 5.65、11.15、16.7 m。北商业楼至剧场的露天桥与剧场侧步道连续，沿弧墙接入雅辰酒店裙房。信德中心沿广场侧步道接回地面台阶。标高、宽度及酒店裙房接点由图像与足迹估算，公开资料没有给出逐层竣工尺寸或内部通行条件。模型范围为街区内可从外部观察的衔接，地铁和 BRT 的内部路径待图纸核实。

照片和设计图用作建模参考。游戏材质、铺地、幕墙与连廊均由程序网格生成。 [场景模型](../../../../src/shanghai-qiantan.ts)

## 前滩中心与香格里拉裙房

| 资料 | 核对内容 |
| --- | --- |
| KPF 项目说明与采光口仰拍 | KPF 明确两塔通过裙房的有盖通行空间和高架步道相接，采光口向低层引光。仰拍可见椭圆孔的玻璃内壁和金属肋。照片拍摄日期未知。 [项目说明](https://www.kpf.com/project/qiantan-center) · [采光口实拍](https://e1.nmcdn.io/assets/kpf2024/wp-content/uploads/imported-files/2227_1_000_N342_large-scaled.webp) |
| 香格里拉开业报道外景 | 2021-11-06 发布，照片拍摄日期未知。朝海阳西路的视角可见浅色屋面压边、波形竖肋、草坪、低矮种植带、圆形绿顶小亭和椭圆采光口。另图可辨门厅玻璃和石材门框，入口雨棚尺寸与位置按外景及建筑占地估算。 [报道](https://www.sohu.com/a/499511107_121123864) · [裙房外景](https://p0.itc.cn/q_70/images03/20211106/8c884ae7759c4968ae400e8f33ddcd2c.jpeg) · [门厅照片](https://p2.itc.cn/q_70/images03/20211106/b47b87d46ae04953af83e377a9ec63a3.jpeg) |
| 冻结 OSM 和 Esri World Imagery | OSM 的基座外轮廓、长边朝向及两塔足迹用于定位，海阳西路和钱家滩路用于核对朝向。Esri 19 级影像检查路界与屋顶，主塔顶部出现明显离轴位移。沿用同一覆盖区记录的 2025-04-07 元数据。 [裙房 OSM](https://www.openstreetmap.org/way/1546451607) · [办公塔 OSM](https://www.openstreetmap.org/way/1540167631) · [酒店塔 OSM](https://www.openstreetmap.org/way/1546451606) · [Esri 影像](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/19/214357/439057) |

- 两塔共用裙房沿原轮廓重建。屋面约高 22.1 m，模型连廊步行面高 11.2 m，椭圆孔约 25.4 × 23.6 m，入口及桥下保留开口。上述尺寸、北侧开口与连廊接入细节采用影像和设计文字估算。实际通行条件及精确尺寸仍待实测或竣工图核实。
- 地面沿用两塔统一的 4.2 m 局部标高。开业图和 KPF 图库用于确认裙房外观。2026 年 11 月 20 日酒店活动报道可查，当前可读的例图不足以核对裙房外部。 [2026 年活动报道](https://blog.sina.cn/dpool/blog/s/blog_617921730102zqvu.html?md=gd)
