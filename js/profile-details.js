import {eebFlowchart} from './eeb-flowchart.js?v=20261217';
const stories={
 origin:{
  title:['How my interest began','兴趣如何开始'],
  en:[
   'My connection with the night sky began with my mother. She had loved astronomy when she was young. During evening walks when I was a child, she would point out the stars, tell me their names, and share stories of studying astronomy and going out to observe. Later, reading Liu Cixin’s The Three-Body Problem drew me towards computational physics, especially simulations of few-body gravitational systems: how could a simple law of gravity produce motion that was so difficult to predict?',
   'In high school, my father’s influence led me to photography, and I soon became interested in photographing the night sky. From high school through university, I sometimes drove hundreds of kilometres, or more than a thousand, to reach darker skies. At university, I finally wrote my own two- and three-body programs. Making an orbit appear was exciting; checking whether it could be trusted gave me a reason to keep working after the coursework ended.'
  ],
  zh:[
   '我对星空的亲近感，最早来自母亲。她年轻时很喜欢天文。小时候晚上一起散步，她会指着星星告诉我它们的名字，也会给我讲自己学习天文、外出观测的故事。后来读完刘慈欣的《三体》，我开始对计算物理，尤其是少体引力系统模拟产生兴趣：一条看起来简单的引力定律，为什么会让几个天体产生如此难以预测的运动？',
   '高中时，受父亲影响，我开始学摄影，并很快迷上星空摄影。从高中到大学，为了找到光污染较少的夜空，我有时会驱车数百公里，甚至上千公里。到了大学，我终于把二体和三体问题写成自己的程序。让轨道出现在屏幕上令我兴奋，而检验这条轨道是否可信，又让我在课程结束以后继续投入其中。'
  ]
 },
 tutoring:{
  title:['Tutoring alongside university','大学期间的家教经历'],
  en:[
   'Throughout university, I have continued part-time tutoring for middle- and high-school students in physics, mathematics, calculus and chemistry.',
   'One of my most memorable results involved a student at a key high school in Beijing who had consistently failed physics exams. After one to two months of tutoring, the student reached the top 30 in their grade in physics.'
  ],
  zh:[
   '大学期间，我一直在做兼职家教，为初高中学生辅导物理、数学、微积分和化学。',
   '其中一次让我印象很深的经历，是辅导北京一所重点高中的学生。他此前的物理考试常年不及格；经过一到两个月的辅导，他的物理成绩进入了年级前 30 名。'
  ]
 },
 'nbody-study':{
  "title": [
    "My algorithm explorations · EB + Taylor 45",
    "我的原创算法探索 · EB + Taylor 45"
  ],
  "emphasis": [
    0,
    2
  ],
  "en": [
    "My recent focus is EB (Energy Error Band), a step energy-error band controller that I designed, implemented and tested with the 45th-order Taylor integrator (Taylor 45). My contribution is the controller and its evaluation; the underlying Taylor integrator is an established method.",
    "EB measures the numerical energy-conservation defect of each trial step and adjusts the step toward a prescribed band. A rejected trial is recomputed from the same accepted starting state. With Taylor 45, this allows larger steps away from encounters and smaller steps when an encounter demands them, directing computation toward the parts of the orbit that need it.",
    "In four matched-target benchmark problems, Taylor 45 + EB was 1.90–3.44 times faster than the tested native DOP853 implementation with no subsequent step-size cap. Both methods had to pass the same joint position, endpoint-position and energy-error thresholds; the achieved errors were not identical.",
    "For Butterfly I over one period, median runtime fell from 55.664 ms with DOP853 to 22.265 ms with Taylor 45 + EB, a 2.50-fold speedup. In this case, position RMS also fell from 6.995 × 10⁻¹² to 1.502 × 10⁻¹², and energy RMS from 3.202 × 10⁻¹² to 1.666 × 10⁻¹³, in code length and energy units respectively.",
    "The other matched-target speedups were 1.90 times for an eccentricity-0.99 equal-mass binary over one period, 3.44 times for the figure-eight over ten continuous periods, and 2.53 times for the binary over ten continuous periods. These are medians of three timed runs per configuration, using the fastest qualifying point among three preset parameter points per method family.",
    "The shared C1 target was position RMS and endpoint RMS at most 10⁻¹⁰ code length units, and energy RMS at most 10⁻¹¹ code energy units. These EB comparisons used Taylor 45 with cumulative energy protection disabled. They establish an efficiency advantage at that target on these problems and implementations; they do not show universal superiority or prove long-term stability. Small energy error alone cannot certify an accurate orbit, and Butterfly II still has unresolved failures.",
    "Before EB, I developed a dimensionless work-scale criterion and encounter pre-probing to avoid restoring a large step too early during a close encounter. These experiments led me from a physical proxy for energy exchange to direct measurement of numerical conservation defects. The manuscript documents related prior work on invariant-band control, my specific implementation, and its limitations. See Table 1 of the research report and the extended appendix for the full comparison."
  ],
  "zh": [
    "我近期的重点是 EB（Energy Error Band，单步能量误差区间控制）：我设计、实现并测试了这套步长控制器，将它与 45 阶 Taylor 积分器（Taylor 45）结合。我的工作集中在控制器的具体设计、实现与验证；Taylor 积分器本身是已有方法。",
    "EB 直接测量每个试算步的数值能量守恒缺陷，并据此调整步长，使读数朝预设区间靠近。不接受的试算会从同一个已接受起点重新计算。配合 Taylor 45，它可以在远离近遇处采用更大步长，在近遇要求时缩步，把计算集中在轨道中需要精细分辨的部分。",
    "在四组双方均达到同一联合误差门槛的测试中，Taylor 45 + EB 相对所测的原生 DOP853 实现，耗时中位数加速比为 1.90–3.44 倍。对照中的 DOP853 没有后续步长上限；双方都必须同时满足位置、终点位置和能量误差要求，但实际达到的误差不完全相同。",
    "以 Butterfly I 的一个周期为例：耗时中位数从 DOP853 的 55.664 毫秒降到 Taylor 45 + EB 的 22.265 毫秒，加速比为 2.50 倍；全程位置 RMS 由 6.995 × 10⁻¹² 降至 1.502 × 10⁻¹²，能量 RMS 由 3.202 × 10⁻¹² 降至 1.666 × 10⁻¹³，分别采用代码长度单位和代码能量单位。这个算例同时取得了更低耗时与更低误差。",
    "其余三组同门槛加速比分别为：偏心率 0.99 等质量双星的一个周期 1.90 倍、8 字形轨道连续十个周期 3.44 倍、同一双星连续十个周期 2.53 倍。每个配置正式计时三次，以中位数比较；各方法族取三个预设参数点中达到要求的最快点。",
    "共同的 C1 门槛是：全程位置 RMS 与终点位置 RMS 均不超过 10⁻¹⁰ 代码长度单位，能量 RMS 不超过 10⁻¹¹ 代码能量单位。这组 EB 对照关闭了累计能量保护。优势对应上述算例、实现、参数和误差目标，并不代表对所有问题都占优或已经证明长期稳定；能量误差小也不能单独保证轨道准确，Butterfly II 仍有未解决的失败配置。",
    "在 EB 之前，我还探索了无量纲做功尺度判据和近距离相遇预探测，避免近遇尚未结束时过早恢复大步长。这些实验让我从估计物理能量交换规模，进一步转向直接测量数值守恒缺陷。研究稿说明了守恒量区间控制的已有文献先例、我的具体实现与局限；完整对照见研究报告表 1 和扩展实验附录。"
  ]
}
};
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function nbodyReports(lang){
 const zh=lang==='zh';
 const editions={
  en:{name:zh?'英文':'English',lang:'en',report:zh?'英文研究稿':'Research manuscript',file:'Report1_Research_Draft_English.pdf',pages:6},
  zh:{name:zh?'中文':'Chinese',lang:'zh-CN',report:zh?'中文研究稿':'Chinese research manuscript',file:'Report1_Research_Draft_Chinese.pdf',pages:7}
 };
 const pdfLink=(file,label,pages)=>`<li><a href="/reports/et/${file}?v=${file==='Report1_Scientific_Supplement.pdf'?'20261214':'20261215-1511'}" target="_blank" rel="noopener noreferrer" type="application/pdf"><span>${label} · PDF</span><small>${pages} ${zh?'页':'pages'}</small></a></li>`;
 const groups=(zh?['zh','en']:['en','zh']).map(code=>{
  const edition=editions[code];
  return `<section class="nbody-report-edition" lang="${edition.lang}" aria-labelledby="nbody-report-${code}"><h4 id="nbody-report-${code}">${edition.name}</h4><ul class="nbody-report-links">${pdfLink(edition.file,edition.report,edition.pages)}</ul></section>`;
 }).join('');
 const supplements=`<section class="nbody-report-edition" aria-labelledby="nbody-report-support"><h4 id="nbody-report-support">${zh?'补充材料与数据':'Supplement & data'}</h4><ul class="nbody-report-links">${pdfLink('Report1_Scientific_Supplement.pdf',zh?'科学补充材料（英文）':'Scientific Supplement (English)',5)}<li><a href="/reports/et/Report1_Comparison_Data.csv?v=20261212" download type="text/csv"><span>${zh?'比较数据附录':'Comparison data appendix'} · CSV</span><small>${zh?'32 行 · 14 列':'32 rows · 14 columns'}</small></a></li></ul></section>`;
 return `<article class="profile-story nbody-reports" aria-labelledby="profile-story-title"><h3 id="profile-story-title">${zh?'研究报告、补充材料与数据':'Research report, supplement & data'}</h3><p>${zh?'少体系统中的能量区间控制与高阶 Taylor 积分：精度、成本与漂移':'Energy-band control with high-order Taylor integration: accuracy, cost and drift in few-body systems'}</p><p class="nbody-report-version">${zh?'研究稿 · 2026-12-15；科学补充材料 · 2026-12-14；CSV 数据 · 2026-12-12。PDF 在新标签页打开。':'Research draft · 15 Dec 2026; scientific supplement · 14 Dec 2026; CSV data · 12 Dec 2026. PDFs open in a new tab.'}</p>${groups}${supplements}</article>`;
}
export function profileDetail(kind,lang='en'){
 if(kind==='nbody-reports')return nbodyReports(lang);
 const d=stories[kind];if(!d)return null;
 return `<article class="profile-story" data-profile-kind="${escape(kind)}" aria-labelledby="profile-story-title"><h3 id="profile-story-title">${escape(d.title[lang==='zh'?1:0])}</h3>${d[lang].map((p,i)=>`<p>${d.emphasis?.includes(i)?'<strong>':''}${escape(p)}${d.emphasis?.includes(i)?'</strong>':''}</p>${kind==='nbody-study'&&i===1?eebFlowchart(lang):''}`).join('')}</article>`;
}
