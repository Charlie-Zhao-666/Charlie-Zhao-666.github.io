// A secondary personal project, kept after the research material in the journey.
export function ballisticsCard(lang='en'){
 const zh=lang==='zh';
 return `<aside class="personal-project-card"><h3>${zh?'运动目标预测与弹道实验室':'Moving-Target Tracking & Ballistics Lab'}</h3><p class="project-category">${zh?'个人技术项目 · 离线模拟':'Personal technical project · offline simulation'}</p><p>${zh?'在可控制的双舰环境中，观察阻力弹道、运动预测、提前量、延迟反馈与逐次逼近，也可以通过望远镜手动瞄准和开炮。':'Explore drag ballistics, motion prediction, interception and delayed feedback in a controlled two-ship environment. Watch each correction, or aim and fire through the telescope.'}</p><p>${zh?'受《战舰世界》启发，仅用于本模拟器内的人机／AI 教学与验证；不连接游戏客户端或真人对局。':'Inspired by World of Warships, for teaching and human–AI/AI–AI validation inside this simulator. It does not connect to the game client or live matches.'}</p><button type="button" data-action="ballistics">${zh?'进入弹道实验室':'Explore the ballistics lab'}</button></aside>`;
}
// Short excerpts use the user's supplied wording; English rendering is labelled.
export function readingQuotes(lang='en',context='home'){
 const zh=lang==='zh';
 const threeBody=`<blockquote cite="https://us.macmillan.com/books/9780765386694/thedarkforest/"><p>${zh?'“通过忠实的映射宇宙来隐藏自我，是融入永恒的唯一途径。”':'“Hiding the self through a faithful mapping of the universe is the only path into eternity.”'}</p><footer class="quote-attribution">${zh?'—— 刘慈欣《三体》系列':'— Liu Cixin, The Three-Body Problem trilogy · English rendering'}</footer></blockquote>`;
 if(context==='journey')return `<div class="literary-origin"><p>${zh?'读完《三体》以后，我开始对计算物理产生兴趣，尤其想亲手模拟少体引力系统：同样遵循一条引力定律，为什么几个天体的运动会如此难以预测？我想把它们的轨迹一步步算出来。':'After reading The Three-Body Problem, I became interested in computational physics, especially simulating few-body gravitational systems. How could a few bodies obeying the same law of gravity move in ways so difficult to predict? I wanted to calculate their trajectories myself.'}</p><p>${zh?'到了大学，我把这个兴趣写成了程序。课程结束后，我仍在研究近距离相遇中的能量误差，想判断屏幕上的轨道究竟能不能相信。这种从好奇出发、自己建模，再设计测试检验结果的过程，让我希望继续攻读博士。':'At university, I turned that interest into a program. After the coursework ended, I kept investigating energy errors during close encounters, asking whether I could trust the orbit on the screen. Following a question through modelling and tests is what makes me want to pursue a PhD.'}</p>${threeBody}</div>`;
 return `<div class="literary-origin"><p>${zh?'读完《三体》以后，我对计算物理，尤其是少体引力系统模拟产生了兴趣。':'Reading The Three-Body Problem sparked my interest in computational physics, especially few-body gravitational simulations.'}</p>${threeBody}</div><div class="literary-origin"><p>${zh?'阿西莫夫的《最后的问题》，也同样让我久久难忘。':'Isaac Asimov’s The Last Question has stayed with me, too.'}</p><blockquote cite="https://synsab.com/archive/stories/the-last-question-isaac-asimov.pdf#page=15"><p>${zh?'“他说要有光，于是便有了第一束光。”':'And AC said, “LET THERE BE LIGHT!”<br>And there was light.'}</p><footer class="quote-attribution">${zh?'—— 艾萨克·阿西莫夫《最后的问题》· 中文转述':'— Isaac Asimov, The Last Question'}</footer></blockquote></div>`;
}

export const chapters=[
  {
    "nav": [
      "How it began",
      "兴趣的起点"
    ],
    "year": [
      "The beginning",
      "兴趣的起点"
    ],
    "title": [
      "Where my<br>interest began.",
      "一切兴趣的<br>起点。"
    ],
    "text": [
      "",
      ""
    ],
    "favorites": true
  },
  {
    "nav": [
      "Secondary school",
      "中学"
    ],
    "year": [
      "2020 — 2023",
      "2020 — 2023"
    ],
    "title": [
      "Building<br>the foundations.",
      "打下<br>基础。"
    ],
    "text": [
      "I attended Beijing Concord College of Sino-Canada (BCCSC), graduating in 2023 after three years. I studied an AP curriculum and earned the highest AP scores in my graduating class.",
      "我于 2020–2023 年就读北京中加学校（BCCSC），学习 AP 课程。我在同届毕业生中取得了最高的 AP 成绩。"
    ],
    "school": true,
    "media": "school",
    "mediaText": [
      "Open the school album",
      "打开中学相簿"
    ],
    "extra": "ap"
  },
  {
    "nav": [
      "University",
      "大学"
    ],
    "skills": true,
    "year": [
      "2023 — 2027",
      "2023 — 2027"
    ],
    "title": [
      "Studying<br>astrophysics.",
      "学习<br>天体物理。"
    ],
    "text": [
      "I am an Honours Astrophysics undergraduate at McMaster University. My coursework spans classical mechanics, electromagnetism, quantum and statistical mechanics, mathematics, and astrophysics.",
      "我目前在麦克马斯特大学攻读天体物理荣誉学士学位。学习内容涵盖经典力学、电磁学、量子力学、统计力学、数学与天体物理。"
    ],
    "detail": [
      "My interests are increasingly centred on computational astrophysics and numerical methods.",
      "我的兴趣逐渐聚焦于计算天体物理与数值方法。"
    ],
    "facts": [
      [
        "10.3 / 12",
        "GPA · 3.65 / 4.0 equivalent",
        "GPA · 四分制 3.65 / 4.0"
      ],
      [
        "B.Sc.",
        "Honours Astrophysics",
        "天体物理荣誉学士"
      ]
    ],
    "media": "university",
    "mediaText": [
      "Eclipse observation & university activities",
      "日食观测与大学活动"
    ],
    "tutoring": true
  },
  {
    "nav": [
      "Superbubble",
      "超泡研究"
    ],
    "sph": true,
    "year": [
      "Research in progress",
      "进行中的研究"
    ],
    "title": [
      "How a<br>superbubble evolves.",
      "超泡<br>如何演化。"
    ],
    "text": [
      "With Professor James Wadsley at McMaster, I compare hyperbolic and parabolic thermal conduction in Gasoline simulations of supernova-driven superbubbles. I vary the relaxation-time prefactor and particle resolution, comparing temperature structure, hot-gas mass and shell motion.",
      "在麦克马斯特大学 Professor James Wadsley 指导的项目中，我使用 Gasoline 比较超新星驱动超泡的双曲与抛物型热传导，改变弛豫时间前因子和粒子分辨率，检查温度结构、热气体质量与壳层运动。"
    ],
    "detail": [
      "The animation below is from my research output. The separate interactive SPH lab is a simplified learning model. Open the research material for the actual comparisons and their limitations.",
      "下方动图来自我的真实科研输出；独立入口中的 SPH 交互实验室是简化学习模型。研究材料中列出实际对照、个人工作与结果局限。"
    ],
    "media": "superbubble",
    "mediaText": [
      "Research material",
      "研究材料"
    ]
  },
  {
    "nav": [
      "My N-body project",
      "个人 N 体项目"
    ],
    "year": [
      "From coursework to an independent project",
      "从课程项目到独立探索"
    ],
    "title": [
      "Gravity,<br>computed.",
      "计算<br>引力。"
    ],
    "text": [
      "Reading The Three-Body Problem led me to few-body gravitational simulations. What began as coursework has become an independent N-body project in which I also explore algorithms of my own, including energy-error band control (EB) with Taylor 45, a dimensionless work-scale criterion and encounter pre-probing.",
      "从《三体》引发的少体引力模拟兴趣出发，我把课程项目逐步发展成独立的 N 体平台，并持续尝试自己提出的算法，包括与 Taylor 45 配合的能量误差区间控制（EB）、无量纲做功尺度步长判据与近距离相遇预探测。"
    ],
    "detail": [
      "Some controlled tests have shown strong gains in efficiency while meeting the chosen accuracy target. Explore the lab and my algorithm study below, or read the research manuscript and extended experimental appendix in English or Chinese.",
      "其中一些同条件测试取得了很好的效率与精度表现。下方可以进入实验室、查看我的算法探索与具体测试，或阅读中英两版的研究稿正文与扩展实验附录。"
    ],
    "lab": true,
    "github": "https://github.com/Charlie-Zhao-666/N-Body-Simulation"
  },
  {
    "nav": [
      "NAOC · research internship",
      "中科院 · 科研实习"
    ],
    "year": [
      "July — December 2026 · Research Assistant",
      "2026 年 7–12 月 · 科研助理"
    ],
    "title": [
      "Learning from<br>stellar variability.",
      "从恒星的变化中<br>寻找线索。"
    ],
    "text": [
      "At the National Astronomical Observatories, Chinese Academy of Sciences (NAOC), I am studying variability in young stellar objects (YSOs) under Dr. Jingyi Zhang and Prof. Yanxia Zhang. This internship focuses on preparing for observational data analysis through literature study and survey-data familiarisation.",
      "在中国科学院国家天文台（NAOC），我在 Dr. Jingyi Zhang 与 Prof. Yanxia Zhang 指导下，开展年轻恒星体（Young Stellar Objects，YSOs）光变的前期研究，通过文献阅读、巡天资料学习与数据工具练习，为后续观测数据分析做准备。"
    ],
    "detail": [
      "I reviewed light-curve classification, inner-disk occultation and accretion, explored YSO selection and Q/M variability metrics, and studied SAGES photometry and calibration. After receiving SAGES survey data, I began learning TOPCAT for subsequent processing and analysis.",
      "我阅读了光变曲线分类、内盘遮掩与吸积相关研究，学习年轻恒星体（YSO）候选体筛选及 Q/M 光变分类指标，并梳理 SAGES 巡天的多波段测光、定标与数据质量。收到导师提供的 SAGES 数据后，我开始学习 TOPCAT，为后续处理与分析做准备。"
    ],
    "naoc": true,
    "media": "naoc",
    "mediaText": [
      "Observatory photographs & internship details",
      "天文台影像与实习详情"
    ]
  },
  {
    "nav": [
      "White dwarfs & neutron stars",
      "白矮星与中子星"
    ],
    "whiteDwarf": true,
    "year": [
      "Year-long course · literature review in progress",
      "年课项目 · 论文综述进行中"
    ],
    "title": [
      "Inside<br>compact stars.",
      "走进<br>致密星内部。"
    ],
    "text": [
      "My year-long course project is a literature review of compact-star structure, with a focus on neutron-star equations of state and hydrostatic equilibrium. Alongside the reading, I use numerical modelling to explore how degeneracy pressure supports a star against gravity.",
      "这是一项年课中的论文综述项目，重点研究中子星的状态方程与流体静力平衡。我结合文献阅读与数值建模，探索简并压如何支撑恒星、与引力达到平衡。"
    ],
    "detail": [
      "The final literature review is due at the end of next semester, as the course’s final assignment. My 6 November 2026 summary is available below as an interim output. The interactive lab explores both white-dwarf and neutron-star models.",
      "这门课为年课，最终的大作业是论文综述，将在下学期结束时完成。下方先提供我于 2026 年 11 月 6 日提交的 summary，作为中期成果；交互实验室可探索白矮星与中子星模型。"
    ],
    "reviewSummary": true
  },
  {
    "nav": [
      "Engineering internships",
      "工程实习"
    ],
    "internships": true,
    "year": [
      "2024 — 2026",
      "2024 — 2026"
    ],
    "title": [
      "Engineering<br>&amp; industry.",
      "工程与<br>工业实习。"
    ],
    "text": [
      "Two internships brought me into mechanical engineering and display-prototype development.",
      "两段实习让我接触了机械工程建模和显示原型机开发。"
    ]
  },
  {
    "nav": [
      "Personal interests",
      "个人爱好"
    ],
    "year": [
      "Beyond the desk",
      "走出书桌之外"
    ],
    "title": [
      "Under<br>the open sky.",
      "在开阔的<br>天空之下。"
    ],
    "text": [
      "Beyond astrophysics, I enjoy astrophotography, hiking, cycling, flying and model making. My workbench is another place where I like making things with my hands, from detailed scale models to a self-built Gauss coilgun. In 2025, I independently planned and completed a five-day trip to China’s Five Great Mountains; my longest single-day ride was 150 km, from Beijing to Tianjin.",
      "天体物理之外，我也喜欢星空摄影、徒步、骑行、飞行和模型制作。工作台是我动手做东西的另一个地方：从精细的比例模型，到自己制作的高斯线圈炮。2025 年，我独立规划并完成了五天登五岳的行程；单日最长骑行是从北京到天津的 150 公里。"
    ],
    "photo": true,
    "media": "outdoors",
    "mediaText": [
      "Explore my interests",
      "查看个人爱好"
    ]
  },
  {
    "nav": [
      "What comes next",
      "下一程"
    ],
    "year": [
      "What comes next",
      "下一程"
    ],
    "title": [
      "More questions<br>to explore.",
      "继续<br>探索。"
    ],
    "text": [
      "I hope to pursue a PhD in computational astrophysics, with an interest in cosmological simulations and the formation of the first galaxies. I want to learn to build physical models, design controlled numerical comparisons, and judge which predictions can be tested against observations.",
      "我希望攻读计算天体物理方向的博士，尤其对宇宙学模拟与第一批星系的形成感兴趣。我想学习独立建立物理模型、设计数值对照，并判断哪些预测能够与观测比较。"
    ],
    "contact": true,
    "media": "portrait",
    "mediaText": [
      "Portrait",
      "个人照片"
    ]
  }
];

export const mediaLabels={
 preuniversity:{en:'Pre-university work photographs',zh:'大学前兼职经历照片',uploadEn:'Photographs or records of summer 2021 martial arts teaching',uploadZh:'2021 年暑期武术教学的照片或工作记录'},
 portrait:{en:'Portrait photograph',zh:'个人照片',uploadEn:'A portrait for your academic profile',uploadZh:'用于学术个人简介的个人肖像照片'},
 school:{en:'School photographs',zh:'中学经历照片',uploadEn:'School photographs and activity records',uploadZh:'初高中照片与活动记录'},
 ap:{en:'AP score report',zh:'AP 成绩图片',uploadEn:'An official AP score report screenshot or scan',uploadZh:'AP 官方成绩报告截图或扫描件'},
 university:{en:'University photographs',zh:'大学经历图片',uploadEn:'Campus photographs, coursework or an academic transcript',uploadZh:'校园照片、课程材料或成绩单'},
 tsinghua:{en:'Tsinghua internship photographs',zh:'清华实习照片',uploadEn:'Internship photographs and project materials',uploadZh:'实习照片与项目材料'},
 hkc:{en:'HKC internship photographs',zh:'惠科实习照片',uploadEn:'Internship photographs and project materials',uploadZh:'实习照片与项目材料'},
 superbubble:{en:'Superbubble research figures',zh:'超泡研究图片',uploadEn:'Simulation figures, plots and captions',uploadZh:'模拟结果图、分析图表与说明'},
 outdoors:{en:'Outdoor photographs',zh:'户外活动照片',uploadEn:'Hiking or cycling photographs, place and date',uploadZh:'徒步、骑行照片及地点与日期'}
};

export function placeholderSvg(kind,lang='en'){
 const d=mediaLabels[kind]||mediaLabels.school,zh=lang==='zh';
 const title=zh?d.zh+'暂未上传':d.en+' not uploaded yet';
 const line=zh?'上传后将会替代此位置':'Your uploaded image will replace this space.';
 const detail=zh?'请上传：'+d.uploadZh:'Upload: '+d.uploadEn;
 const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const wrap=(text,max)=>{if(zh){const a=[];for(let i=0;i<text.length;i+=max)a.push(text.slice(i,i+max));return a;}const a=[''];for(const word of text.split(' ')){if((a[a.length-1]+' '+word).trim().length>max)a.push(word);else a[a.length-1]=(a[a.length-1]+' '+word).trim();}return a;};
 const lines=(text,y,size,color,max)=>`<text x="300" y="${y}" text-anchor="middle" fill="${color}" font-family="Arial,Microsoft YaHei,sans-serif" font-size="${size}">${wrap(text,max).map((l,i)=>`<tspan x="300" dy="${i?size*1.4:0}">${esc(l)}</tspan>`).join('')}</text>`;
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="480" viewBox="0 0 600 480"><rect width="600" height="480" fill="#19222f"/><rect x="269" y="55" width="62" height="46" rx="4" fill="none" stroke="#8fa8c0" stroke-width="2"/><path d="M274 95l16-18 13 13 11-10 13 15" fill="none" stroke="#8fa8c0" stroke-width="2"/><circle cx="315" cy="68" r="4" fill="#8fa8c0"/>${lines(title,185,30,'#f3f0e9',zh?17:32)}${lines(line,290,25,'#d0d8e4',zh?22:40)}${lines(detail,390,24,'#b7c9db',zh?21:42)}</svg>`);
}
