/* Ballistics lab · static bilingual content (2026-11-19, Claude).
   Intended-use statement (fixed wording), the five technical topics, the four-part design account, pinned sources,
   licences, contribution and code status. Every claim is limited to what the desktop project's README, validation
   records and the approved handoff state: no invented motivation, durations, originality, superiority, measured
   game agreement or hand-written-code claims. Source URLs and licences come from the project's frozen references
   and must be re-checked before each release. */

export const USAGE = Object.freeze({
  en: 'This code is intended only for human–AI or AI–AI scenarios within this offline simulator, educational demonstrations, and algorithm validation. It is not used in World of Warships matches against human players. It does not connect to the game client, read live match data, or send control inputs to the game, so it does not interfere with live matches or competitive balance. Ballistics, dispersion, and ship parameters combine community references with explicit simplifying assumptions; this is not a complete reproduction of the current game.',
  zh: '本代码仅用于本模拟器内的人机／AI 对战、教学演示与算法验证，不用于《战舰世界》真人对局。它不连接游戏客户端，不读取真人对局数据，也不向游戏发送控制指令，因此不会干预真人对局或破坏对局平衡。弹道、散布和舰体参数包含社区参考与明确的简化假设，不代表对游戏当前版本的完整复现。',
});

export const HEADINGS = Object.freeze({
  usage: { en: 'Intended use', zh: '用途说明' },
  topics: { en: 'Five techniques', zh: '五项技术' },
  problem: { en: 'Problem', zh: '问题' },
  method: { en: 'Model and method', zh: '模型与方法' },
  view: { en: 'Where to see it', zh: '在哪里看' },
  limits: { en: 'Validation and limits', zh: '验证与限制' },
  design: { en: 'Design and process', zh: '设计思路与过程' },
  sources: { en: 'Sources', zh: '参考来源' },
  licences: { en: 'Licences', zh: '许可' },
  contribution: { en: 'Who did what', zh: '贡献说明' },
  code: { en: 'Code', zh: '代码' },
  approximations: { en: 'Approximations in this lab', zh: '本实验室的近似' },
  close: { en: 'Close', zh: '关闭' },
  dialog: { en: 'Design, validation & sources', zh: '设计、验证与来源' },
  source_col: { en: 'Source (pinned commit)', zh: '来源（固定提交）' },
  use_col: { en: 'How it is used', zh: '实际用途' },
  licence_col: { en: 'Licence', zh: '许可' },
  downloads: { en: 'Downloads', zh: '下载' },
});

const L = (en, zh) => Object.freeze({ en, zh });

export const TOPICS = Object.freeze([
  {
    id: 'ballistics',
    title: L('Drag ballistics by numerical integration', '阻力弹道的数值积分'),
    body: L('With gravity and quadratic air drag a shell has no closed-form trajectory, yet range and flight time are needed many times a second.', '在重力和二次空气阻力下，炮弹轨迹没有解析解，而射程和飞行时间每秒都要用很多次。'),
    method: L('The Python core integrates each trajectory with RK4 under an ISA air-density profile and quadratic drag, using the locked community reference for a 460 mm AP shell (780 m/s, 1460 kg, 0.460 m, drag coefficient 0.292). It keeps the low-angle branch, locates the sea-level crossing and tabulates range and flight time by elevation; the table is bound to its configuration identity and interpolated during a run. Physical flight time is divided by the configured time scale of 2.75 exactly once.', 'Python 核心在 ISA 空气密度和二次阻力下用 RK4 积分每条轨迹，采用锁定的 460 mm 穿甲弹社区参考（780 m/s、1460 kg、0.460 m、阻力系数 0.292）。它保留低弹道支路，定位落水交点，按仰角制成射程和飞行时间表；该表绑定配置身份，运行时插值。物理飞行时间只除以一次配置的时间倍率 2.75。'),
    view: L('Ballistics tab: table range and flight time by elevation, the gun\'s current elevation, and the apex height of each table trajectory.', '“弹道”页：各仰角的射程和飞行时间、当前炮口仰角，以及弹道表每条轨迹的最高点。'),
    limits: L('RK4 is this project\'s integrator, not a statement about the game\'s solver. Step-size convergence and checks at ranges not used to build the table are recorded, with their dates, in the desktop project\'s validation reports. The game build is unknown.', 'RK4 是本项目使用的积分器，不代表游戏所用的求解器。步长收敛和未参与建表距离的对照，连同日期，记录在桌面项目的验收报告中。游戏构建版本未知。'),
  },
  {
    id: 'prediction',
    title: L('Predicting a moving target', '运动目标预测'),
    body: L('Fire control sees the target only through delayed, discrete observations and must estimate where it will be.', '射控只能通过有延迟、离散的观测看到靶舰，必须估计它将去哪里。'),
    method: L('The predictor fits recent observations with linear, constant-turn or acceleration models and falls back to simpler ones when samples are insufficient. Stale or out-of-order observations hold fire instead of being guessed. A separate conditional preview holds the current throttle and rudder; fire control never reads it, nor the AI\'s future commands.', '预测器用匀速直线、恒定转向或加速度模型拟合最近的观测，样本不足时退回更简单的模型。过期或乱序的观测会停火，而不是猜测。另有一条条件预览假设保持当前油门和舵；射控从不读取它，也不读取 AI 未来的指令。'),
    view: L('Sea map: thin solid actual track, hollow observation squares, purple dashed fire-control prediction, and the green conditional preview with its triangle aim point.', '海图：细实线为实际轨迹，空心方块为观测，紫色虚线为射控预测，绿色线和三角为条件预览及其瞄准点。'),
    limits: L('No prediction can foresee a future manoeuvre. The preview is an “if the input is held” forecast, not a forecast of everything the target might do.', '任何预测都无法预知未来的机动。预览是“保持当前输入”的条件预测，不是对靶舰一切行为的预测。'),
  },
  {
    id: 'intercept',
    title: L('Solving the intercept', '拦截求解'),
    body: L('Aiming where the target is now lands behind it: the shell has to meet the target after the launch wait plus the flight time.', '瞄准靶舰现在的位置会落在它身后：炮弹必须在“等待发射＋飞行”之后与靶舰相遇。'),
    method: L('The core looks for the time τ with F(τ) = TOF(D(τ)) − τ = 0, where D(τ) is the predicted range at that time. It scans a finite grid, bisects sign changes and refines near-tangent minima. Launch wait and flight time are kept separate.', '核心寻找满足 F(τ) = TOF(D(τ)) − τ = 0 的时间 τ，其中 D(τ) 是该时刻的预测距离。它在有限网格上扫描，对变号区间二分，并细化近相切的极小值。发射等待与飞行时间分开保存。'),
    view: L('Prediction tab: intercept range and flight time over time, solution status, residual and version. The gold diamond marks the intercept on the map and in the telescope.', '“预测与拦截”页：拦截距离和飞行时间随时间变化，以及解的状态、残差和版本。金菱形在海图和望远镜中标出拦截点。'),
    limits: L('A finite scan can miss an extreme tangent root. “No solution” and “out of range” are reported, never filled in. The original specification allowed Brent\'s method, but it is not what is implemented.', '有限扫描可能漏掉极端相切根。“无解”和“超程”会如实显示，不会填补。原规格允许 Brent 方法，但实际实现并不是它。'),
  },
  {
    id: 'loop',
    title: L('Closed loop under delay', '延迟下的闭环逼近'),
    body: L('The gun moves only through a delayed virtual input, and a correction is known to have worked only when its feedback returns.', '炮口只能通过有延迟的虚拟输入移动，一次修正是否生效要等反馈回来才知道。'),
    method: L('Each round measures the range error, sends one discrete correction, waits for it to be applied and stably acknowledged, matches the feedback to that input, then corrects again. Fixed 90% uses the estimated local slope; adaptive also discounts for delay, respects a disturbance budget, limits and quantises the step, and holds inside an error band. An overshoot triggers a new slope probe; a bracket allows bisection.', '每一轮测量距离误差，发出一次离散修正，等待执行并稳定确认，把反馈与这次输入配对，再继续修正。固定90%使用估计的局部斜率；自适应还按延迟打折、遵守扰动预算、限幅并量化步长，并在误差带内保持。过冲会触发重新探测斜率；形成包围区间后可以二分。'),
    view: L('Telescope: the white command cross, the blue gun-impact ring lagging behind it, and the current correction\'s arrow and phase. Closed-loop tab: range error over time and after each acknowledgement, from the controller\'s own log.', '望远镜：白色指令准星、落后于它的蓝色炮口落点圈，以及当前修正的箭头和阶段。“闭环与逼近”页：距离误差随时间及每次确认后的变化，来自控制器自己的日志。'),
    limits: L('“About 10% of the error left per round” holds only for an ideal linear, stationary case with a valid slope and no protective limit. The desktop validation\'s paired comparisons do not show adaptive winning at every delay; recovery at 200 ms is clearly slower.', '“每轮误差余量约为上一轮 10%”只适用于理想线性、固定目标、斜率有效且无保护截断的情况。桌面验收中的成对比较并不表明自适应在所有延迟下都更好；200 ms 时恢复明显更慢。'),
  },
  {
    id: 'hits',
    title: L('Dispersion and hit statistics', '散布与命中率统计'),
    body: L('Shells scatter, so a fair score has to separate aim from luck and from the target\'s size and angle.', '炮弹会散布，公平的成绩要把瞄准与运气、靶舰尺寸和角度区分开。'),
    method: L('Each landing point is drawn from the community sigma distribution (sigma 2.1, one uniform redraw beyond the edge) and judged against the target\'s capsule at impact time. Absolute hit rate is hits over all shells fired, including those in flight and invalid samples. Relative hit rate is the equal-weight mean of H_k/E_k over completed salvos, where E_k is that salvo\'s stationary-target expectation frozen at launch; it may exceed 100%.', '每个落点按社区 sigma 分布抽样（sigma 2.1，越界后均匀重抽一次），并按落水时刻的靶舰胶囊判定。绝对命中率是命中数除以全部发射数，包括在途和无效样本。相对命中率是已完成齐射 H_k/E_k 的等权平均，E_k 为该次发射时冻结的静止靶期望；它可以超过 100%。'),
    view: L('Dispersion & hits tab: the per-salvo table, impacts of the latest salvo with their nominal points, and both rates with their counts and reasons.', '“散布与命中”页：逐齐射表、最近一次齐射的弹着点及名义落点，以及两种命中率和对应计数、原因。'),
    limits: L('Two salvos at 1/2 and 1/1 of their expectation give a relative mean of 75%; pooling numerators and denominators gives about 66.7%, a different statistic shown separately. A geometric hit is not armour, penetration or damage. Confidence intervals that assume independent shots are not shown.', '两次齐射分别为期望的 1/2 和 1/1，相对均值是 75%；把分子分母合并则约为 66.7%，是另一种统计，单独显示。几何命中不代表装甲、穿深或伤害。不展示假设各发独立的置信区间。'),
  },
]);

export const DESIGN = Object.freeze([
  {
    id: 'why',
    title: L('Why build it', '为什么设计'),
    body: L('To study a prediction-and-feedback problem in a controllable offline setting: limited observations, a moving target, shells with a flight time, and control with delay and dispersion.', '在可控的离线环境里研究“预测＋反馈”问题：观测有限、目标在动、炮弹有飞行时间、控制存在延迟和散布。'),
  },
  {
    id: 'structure',
    title: L('How it is split', '怎样拆解'),
    body: L('Ship truth is kept apart from observations. A ballistic table supplies range and flight time; a predictor estimates the target\'s future state; the interceptor finds a valid meeting point in space and time; a controller approaches it through a simulated actuator; each shell is judged against the target\'s true position when it lands.', '舰体真值与观测分开。弹道表提供射程和飞行时间；预测器估计靶舰未来状态；拦截器求出有效的时空交点；控制器通过模拟执行器逐次逼近；每发炮弹按落水时刻的靶舰真值判定。'),
  },
  {
    id: 'process',
    title: L('How it developed', '实际开发过程'),
    body: L('The desktop project\'s plans, reviews and validation records show this order: offline reference model and contracts → two-ship core and statistics → camera and conditional preview → hit-rate definitions and speed control → English interface → telescope view, manual aim and fire, and this web lab (November 2026). No calendar durations are claimed.', '桌面项目的计划、审查和验收记录显示了这样的顺序：离线参考模型与契约 → 双舰核心与统计 → 镜头与条件预览 → 命中率口径与倍速 → 英文界面 → 望远镜、手动瞄准与开炮，以及本网页实验室（2026 年 11 月）。不声称具体开发耗时。'),
  },
  {
    id: 'validation',
    title: L('Validation and limits', '验证与限制'),
    body: L('Convergence, source comparison, deterministic replay, paired controller comparison and statistical boundaries are recorded in the desktop validation reports with their original dates and environment. Those historical records are not evidence for this web page, which is checked separately before release. A geometric hit is not an armour, penetration or damage model, and the game build is unknown.', '收敛、来源对照、确定性回放、控制器成对比较和统计边界，连同原始日期和环境，记录在桌面验收报告中。这些历史记录不能作为本网页的验收证据，网页在发布前单独检查。几何命中不是装甲、穿深或伤害模型，游戏构建版本未知。'),
  },
]);

export const SOURCES = Object.freeze([
  { name: 'jcw780/wows_shell', url: 'https://github.com/jcw780/wows_shell/tree/3221ac840196d3d6459d0816a697af9c19569afe', licence: 'MIT', use: L('Reference ballistics and dispersion, configuration examples and comparisons; original copyright and licence kept.', '参考弹道与散布、配置示例和对照；保留原版权与许可。') },
  { name: 'wows_shell · structParamTest.py', url: 'https://github.com/jcw780/wows_shell/blob/3221ac840196d3d6459d0816a697af9c19569afe/src/Python/examples/structParamTest.py', licence: 'MIT', use: L('460 mm AP and dispersion parameters used as the community reference; not current official in-game measurements.', '作为社区参考的 460 mm 穿甲弹与散布参数；不是当前官方实测数据。') },
  { name: 'landaire/wows-toolkit', url: 'https://github.com/landaire/wows-toolkit/tree/e40199a4f73aa15095659a90762a086b7dea23ae', licence: 'MIT', use: L('ISA, RK4 and time-scale comparison; attribution kept.', 'ISA、RK4 与时间换算对照；保留归属。') },
  { name: 'wows-toolkit · docs/BALLISTICS.md', url: 'https://github.com/landaire/wows-toolkit/blob/e40199a4f73aa15095659a90762a086b7dea23ae/docs/BALLISTICS.md', licence: 'MIT', use: L('Community reverse-engineering notes, kept apart from this project\'s own facts and from official facts.', '社区逆向分析笔记，与本项目自身事实及官方事实分开。') },
  { name: 'wows-toolkit · ballistics.rs', url: 'https://github.com/landaire/wows-toolkit/blob/e40199a4f73aa15095659a90762a086b7dea23ae/crates/wowsunpack/src/ballistics.rs', licence: 'MIT', use: L('Algorithm comparison at a pinned commit.', '固定提交下的算法对照。') },
  { name: 'Tz-WIND/8111_for_wows', url: 'https://github.com/Tz-WIND/8111_for_wows/tree/28470b6ff0c05bac8aa41bd7d986daa6814242e2', licence: 'MIT', use: L('Frozen local samples and offline contract research for the desktop telemetry adapter. This web lab has no live bridge.', '桌面遥测适配器的冻结本地样例与离线契约研究。本网页实验室没有实时桥接。') },
  { name: '8111_for_wows · server/sample_data', url: 'https://github.com/Tz-WIND/8111_for_wows/tree/28470b6ff0c05bac8aa41bd7d986daa6814242e2/server/sample_data', licence: 'MIT', use: L('Explains where the interface research came from; not validation against real matches.', '说明接口研究的来源；不代表真实对局验证。') },
]);

export const SOURCES_NOTE = L('URLs and licences come from the project\'s frozen reference records and are re-checked before each release. Upstream features are not counted as features of this project.', '链接和许可来自项目冻结的参考记录，每次发布前重新核验。上游项目的功能不计为本项目已实现的功能。');
export const LICENCES = L('The upstream projects listed are MIT-licensed; their copyright notices are reproduced in THIRD_PARTY_NOTICES.md, which ships with the source package.', '上面列出的上游项目使用 MIT 许可；其版权声明收录于随源码包发布的 THIRD_PARTY_NOTICES.md。');
export const CONTRIBUTION = L('The site owner set the problem and the requirements and approved the design. The code was written with AI coding agents: in the desktop project Codex implemented the simulation, fire control, statistics and interface, and Claude contributed the reference ballistics, the offline telemetry adapter and the translation catalogue; for the telescope extension and this web lab Codex wrote the shared core and the browser adapter, and Claude wrote the interfaces and tutorials. Independent agents review the work; their reports are kept in the project logs. The numerical methods used (RK4, grid scanning with bisection, discrete feedback control) are standard techniques, not original inventions.', '网站作者提出问题与需求，并确认设计。代码由 AI 编程代理编写：桌面项目中，Codex 实现仿真、射控、统计与界面，Claude 实现参考弹道、离线遥测适配器与翻译目录；望远镜扩展和本网页实验室中，Codex 编写共享核心与浏览器适配层，Claude 编写界面与教程。独立代理负责审查，审查报告保存在项目日志中。所用数值方法（RK4、网格扫描加二分、离散反馈控制）是标准技术，并非原创发明。');
export const CODE = L('This project\'s own public repository has not been confirmed yet, so no GitHub link is given. A cleaned source package (Python core, web adapter and interface, instructions, contribution notes and licences, without accounts, caches, private logs or machine paths) is listed below once it is published.', '本项目自己的公开仓库尚未确认，因此不提供 GitHub 链接。清理后的源码包（Python 核心、网页适配与界面、启动说明、贡献说明和许可，不含账号、缓存、私有日志或机器路径）发布后会列在下方。');
export const NO_DOWNLOADS = L('The source package has not been published yet.', '源码包尚未发布。');
export const APPROXIMATIONS = Object.freeze([
  L('Telescope: an adjustable pinhole approximation from ship 1 with original simplified hull geometry; not calibrated against the game camera.', '望远镜：从一号舰出发的可调针孔近似，舰体为原创简化几何；未与游戏镜头校准。'),
  L('Zooming the telescope changes only the view and input sensitivity, never range, ballistics or dispersion.', '望远镜缩放只改变视角和输入灵敏度，不改变射程、弹道或散布。'),
  L('Ship 1 is fixed at the origin with zero muzzle height, an unrestricted virtual turret, an 8 s demonstration reload and nine shells per salvo; ship 2 is a synthetic 260 × 38 m capsule.', '一号舰固定在原点，炮口高度为零，虚拟炮塔不受限，演示装填 8 秒，每次齐射 9 发；二号舰是合成的 260 × 38 m 胶囊。'),
  L('Dispersion axes scale linearly from a 15 km snapshot and are projected onto the sea as a declared approximation, not the full GameParams curves.', '散布半轴从 15 km 快照线性缩放，并以声明的近似投影到海面，不是完整的 GameParams 曲线。'),
  L('Shells in flight on the sea map are drawn by display interpolation between launch and impact; their impact points come from Python.', '海图上的在途炮弹在发射点与落点之间按显示插值绘制；落点来自 Python。'),
]);

const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeHref = url => (/^(https:\/\/|\.\/|\.\.\/)/.test(url) ? url : '#');

/** Markup for the “Design, validation & sources” dialog body. downloads: [{label, href, sha256?, bytes?}] from the source manifest. */
export function sourcesHTML(lang, downloads = []) {
  const h = key => esc(HEADINGS[key][lang]);
  const topics = TOPICS.map(topic => `<section class="blab-topic" id="topic-${topic.id}"><h3>${esc(topic.title[lang])}</h3><dl><dt>${h('problem')}</dt><dd>${esc(topic.body[lang])}</dd><dt>${h('method')}</dt><dd>${esc(topic.method[lang])}</dd><dt>${h('view')}</dt><dd>${esc(topic.view[lang])}</dd><dt>${h('limits')}</dt><dd>${esc(topic.limits[lang])}</dd></dl></section>`).join('');
  const design = DESIGN.map(item => `<details class="blab-design"><summary>${esc(item.title[lang])}</summary><p>${esc(item.body[lang])}</p></details>`).join('');
  const rows = SOURCES.map(source => `<tr><td><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.name)}</a></td><td>${esc(source.use[lang])}</td><td>${esc(source.licence)}</td></tr>`).join('');
  const files = downloads.length
    ? `<ul class="blab-downloads">${downloads.map(d => `<li><a href="${esc(safeHref(d.href))}" download>${esc(d.label || d.href)}</a>${d.bytes ? ` · ${(d.bytes / 1048576).toFixed(1)} MB` : ''}${d.sha256 ? ` · <span class="blab-hash">SHA-256 ${esc(d.sha256)}</span>` : ''}</li>`).join('')}</ul>`
    : `<p class="blab-muted">${esc(NO_DOWNLOADS[lang])}</p>`;
  return `<section><h2>${h('usage')}</h2><p class="blab-usage-text">${esc(USAGE[lang])}</p></section>
<section><h2>${h('topics')}</h2>${topics}</section>
<section><h2>${h('design')}</h2>${design}</section>
<section><h2>${h('approximations')}</h2><ul>${APPROXIMATIONS.map(a => `<li>${esc(a[lang])}</li>`).join('')}</ul></section>
<section><h2>${h('sources')}</h2><div class="blab-table-wrap"><table class="blab-table"><thead><tr><th>${h('source_col')}</th><th>${h('use_col')}</th><th>${h('licence_col')}</th></tr></thead><tbody>${rows}</tbody></table></div><p class="blab-muted">${esc(SOURCES_NOTE[lang])}</p></section>
<section><h2>${h('licences')}</h2><p>${esc(LICENCES[lang])} <a href="./THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">THIRD_PARTY_NOTICES.md</a></p></section>
<section><h2>${h('contribution')}</h2><p>${esc(CONTRIBUTION[lang])}</p></section>
<section><h2>${h('code')}</h2><p>${esc(CODE[lang])}</p><h3>${h('downloads')}</h3>${files}</section>`;
}
