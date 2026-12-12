import {naocReading} from './naoc-reading.js?v=20261115reading';
import {galleryData} from './gallery-data.js?v=20261115translations';

const labels={
 naoc:['NAOC · observatory photographs','中科院 · 天文台影像'],
 school:['School memories','中学相簿'],university:['Eclipse observation','大学活动 · 日食观测'],
 tsinghua:['Tsinghua internship','清华实习相簿'],hkc:['HKC internship','惠科实习相簿'],
 hiking:['The Five Great Mountains','五岳徒步'],cycling:['Cycling','骑行'],
 astrophotography:['Astrophotography','星空摄影'],flying:['Flying','飞行'],
 modelmaking:['Model making','模型制作'],coilgun:['My Gauss coilgun','自制高斯线圈炮'],
 outdoors:['Personal interests','个人爱好'],superbubble:['Superbubble research','超泡研究材料']
};
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hobbies=['hiking','cycling','astrophotography','flying','modelmaking','coilgun'];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const title=(kind,lang)=>labels[kind]?.[lang==='zh'?1:0]||kind;
const itemsFor=kind=>galleryData[kind==='outdoors'?'hiking':kind];
const localizedMedia=(item,lang,thumbnail=false)=>lang==='en'&&item.srcEn?(thumbnail?(item.thumbEn||item.srcEn):item.srcEn):(thumbnail?item.thumb:item.src);

const naocCopy={"en": ["Research Assistant · July–December 2026 · Supervisors: Dr. Jingyi Zhang and Prof. Yanxia Zhang, National Astronomical Observatories, Chinese Academy of Sciences.", "I reviewed six studies of young stellar object (YSO) variability, covering light-curve morphology, occultation by the inner disk, accretion, and the physical origins of optical and infrared variations. I also examined survey cross-matching, Q and M classification metrics, and colour–magnitude variations for young stellar object (YSO) candidates.", "I reviewed two SAGES papers to understand its multi-band photometry, data releases, calibration and quality. With survey data provided by my supervisor, I learned the basic use of TOPCAT in preparation for observational analysis.", "I photographed the homepage image at Mingantu Observatory, Chinese Academy of Sciences. The night-time radio dish shown here was photographed at Bulaotun Observatory in Miyun, Beijing."], "zh": ["科研助理 · 2026 年 7–12 月 · 指导：Dr. Jingyi Zhang 与 Prof. Yanxia Zhang，中国科学院国家天文台。", "我阅读了六篇年轻恒星体（Young Stellar Objects，YSOs）光变研究，关注光变曲线形态、内盘遮掩、吸积，以及光学和红外变化的物理来源；同时学习巡天交叉匹配、Q 与 M 光变分类指标，以及年轻恒星体（YSO）候选体的颜色—星等变化分析。", "我还阅读了两篇 SAGES 巡天论文，梳理多波段测光系统、数据发布、定标流程与数据质量，并利用导师提供的巡天数据学习 TOPCAT 的基本操作，为后续观测分析做准备。", "首页照片由我本人摄于中国科学院明安图天文台。相簿中的夜间大型射电望远镜照片，摄于北京密云不老屯天文台。"]};

const researchCopy={
 en:[
  'In Professor James Wadsley’s fourth-year project at McMaster, I compare hyperbolic and parabolic thermal conduction in Gasoline simulations of supernova-driven superbubbles. I test 64³, 128³ and 256³ initial gas-particle resolutions, vary the dimensionless relaxation-time prefactor, and compare radial temperature profiles, hot-gas mass and shell motion.',
  'I also study an idealised model with radiative cooling disabled and thermal conduction retained, using classical Spitzer conduction as a reference and examining where heat-flux saturation limits its applicability.',
  'Following discussions with Nick Owens, I tested an evaporation coefficient √3 times the default. In the two 64³ runs, the mass above 10⁵ K at 55 Myr moved closer to the parabolic reference, while its hot region still extended farther out. Only 21 and 22 particles were above the threshold, versus 31 in the reference. This comparison does not establish agreement of the temperature structures.',
  'The animation and figures below come from my local research outputs. The animation is a separate 128³ parabolic run; the mass and temperature comparisons use 64³ runs. They are distinct from the simplified interactive SPH learning model on this website.'
 ],
 zh:[
  '在麦克马斯特大学 Professor James Wadsley 指导的大四项目中，我使用 Gasoline 比较超新星驱动超泡中的双曲热传导与传统抛物型热传导。我测试初始气体粒子数为 64³、128³ 和 256³ 的分辨率，改变控制弛豫时间的无量纲前因子，比较径向温度分布、热气体质量和壳层运动。',
  '我也研究了关闭辐射冷却、保留热传导的理想化模型，以经典 Spitzer 导热解提供理论参照，并考察热流饱和对其适用范围的限制。',
  '根据与 Nick Owens 的讨论，我把蒸发系数调至默认值的 √3 倍。在两组初始 64³ 粒子的测试中，演化到 55 Myr 时，温度高于 10⁵ K 的气体质量都更接近抛物型参照，但参照模型的高温区仍延伸得更远。两组仅有 21、22 个粒子超过温度门槛，参照组为 31 个，因此不能据此认定两种模型的温度结构一致。',
  '下方动画和图表来自我的本地科研输出。动画为另一组初始 128³ 粒子的抛物型导热模拟；质量和温度比较来自 64³ 测试。它们与本网站用于学习的简化 SPH 交互模型分别展示。'
 ]
};

export function albumCover(kind,lang='en',className='chapter-album-cover',direct=false){
 const preferred={naoc:'naoc-01',outdoors:'hiking-04',university:'university-04',tsinghua:'tsinghua-02',hkc:'hkc-07'}[kind];
 const items=itemsFor(kind),item=items?.find(p=>p.id===preferred)||items?.[0];if(!item)return '';
 return `<button type="button" class="${className}" ${direct?'data-open-album':'data-media'}="${kind}" aria-label="${escape(title(kind,lang))}"><img src="${localizedMedia(item,lang,true)}" width="${item.width}" height="${item.height}" alt="${escape(item.caption[lang])}" loading="lazy"><span>${escape(title(kind,lang))} <span aria-hidden="true">↗</span></span></button>`;
}

export function researchCover(lang='en'){
 const zh=lang==='zh',item=galleryData.superbubble[0];
 return `<figure class="research-cover"><button type="button" class="research-cover-open" data-media="superbubble" aria-label="${zh?'查看真实超泡模拟与研究图表':'View the research simulation and figures'}"><img src="${item.poster}" data-research-animation="${item.src}" data-poster="${item.poster}" width="768" height="660" alt="${escape(item.caption[lang])}" loading="lazy"></button><figcaption><span>${zh?'真实科研模拟 · 气体面密度':'Research simulation · gas surface density'}</span><button type="button" data-research-toggle aria-pressed="${!reduced()}">${zh?(reduced()?'播放动图':'暂停动图'):(reduced()?'Play animation':'Pause animation')}</button></figcaption></figure>`;
}

export function watchResearchCovers(root=document){
 const records=new Map();
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{const record=records.get(entry.target);record.visible=entry.isIntersecting;sync(entry.target,record);}),{threshold:.1});
 function sync(img,r){const src=r.play&&r.visible?img.dataset.researchAnimation:img.dataset.poster;if(img.getAttribute('src')!==src)img.src=src;}
 for(const img of root.querySelectorAll('[data-research-animation]')){
  const r={play:!reduced(),visible:false};records.set(img,r);observer.observe(img);
  const button=img.closest('figure').querySelector('[data-research-toggle]');
  button.onclick=()=>{r.play=!r.play;const zh=document.documentElement.lang.startsWith('zh');button.textContent=zh?(r.play?'暂停动图':'播放动图'):(r.play?'Pause animation':'Play animation');button.setAttribute('aria-pressed',String(r.play));sync(img,r);};
 }
 return ()=>observer.disconnect();
}

export function createMediaLibrary(dialog,content){
 let album=null,index=null,language='en',motion=!reduced();
 let lastTrigger=null;
 function stopPlayback(){for(const video of content.querySelectorAll('video')){video.pause();video.removeAttribute('src');for(const source of video.querySelectorAll('source'))source.removeAttribute('src');video.load();}}
 function render(){
  const zh=language==='zh',items=itemsFor(album);if(!items)return;
  stopPlayback();
  dialog.classList.add('gallery-dialog');
  if(index!==null){
   const item=items[index],src=item.animated&&!motion?item.poster:localizedMedia(item,language);
   const isVideo=item.type==='video';
   const media=isVideo?`<video controls playsinline preload="metadata" poster="${item.poster}" width="${item.width}" height="${item.height}" aria-label="${escape(item.caption[language])}"><source src="${src}" type="video/mp4">${zh?'浏览器无法播放此视频，可使用下方链接下载。':'Your browser cannot play this video. Use the download link below.'}</video>`:`<img src="${src}" width="${item.width}" height="${item.height}" alt="${escape(item.caption[language])}">`;
   const details=item.captureDetails?.[language];
   const metadata=`${details?`<dl class="photo-capture-details">${details.map(([key,value])=>`<div><dt>${escape(key)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>`:''}${item.captureNote?`<p class="photo-capture-note">${escape(item.captureNote[language])}</p>`:''}`;
   const nextLabel=isVideo?(zh?'下一段':'Next video'):(zh?'下一张':'Next');
   const previousLabel=isVideo?(zh?'上一段':'Previous video'):(zh?'上一张':'Previous');
   const openLink=isVideo?`<a href="${item.src}" download>${zh?'下载视频':'Download video'}</a>`:`<a href="${src}" target="_blank" rel="noreferrer">${zh?'打开完整图片':'Open full image'}</a>`;
   content.innerHTML=`<section class="album-view" aria-labelledby="album-title"><div class="album-toolbar"><button type="button" data-album-back>${zh?'← 返回相簿':'← Back to album'}</button><span aria-live="polite">${index+1} / ${items.length}</span></div><h3 id="album-title">${escape(title(album,language))}</h3><figure class="album-stage">${media}<figcaption>${escape(item.caption[language])}</figcaption></figure>${metadata}<div class="album-pagination"><button type="button" data-album-step="-1" ${index===0?'disabled':''}>${previousLabel}</button>${item.animated?`<button type="button" data-album-motion aria-pressed="${motion}">${zh?(motion?'暂停动图':'播放动图'):(motion?'Pause animation':'Play animation')}</button>`:''}${openLink}<button type="button" data-album-step="1" ${index===items.length-1?'disabled':''}>${nextLabel}</button></div></section>`;
   return;
  }
  const groups=hobbies.includes(album)?`<nav class="album-categories" aria-label="${zh?'个人爱好分类':'Personal interests'}">${hobbies.map(kind=>`<button type="button" data-album-category="${kind}" aria-current="${kind===album?'page':'false'}">${escape(title(kind,language))}</button>`).join('')}</nav>`:'';
  const story=album==='naoc'?`<div class="research-story">${naocCopy[language].map(p=>`<p>${escape(p)}</p>`).join('')}</div>${naocReading(language)}`:album==='superbubble'?`<div class="research-story"><p><a class="summary-download" href="assets/Siheng-Zhao-Superbubble-Summary.pdf" target="_blank" rel="noreferrer">${zh?'阶段总结 PDF · 2026-11-06 提交版':'Project summary PDF · submitted 6 Nov 2026'}</a></p>${researchCopy[language].map(p=>`<p>${escape(p)}</p>`).join('')}</div>`:album==='university'?`<p class="album-introduction">${zh?'2024 年 4 月 8 日，我与同学在哈密尔顿观测日食，并用小孔投影观察太阳轮廓的变化。':'On 8 April 2024, I watched the eclipse with classmates in Hamilton and used pinhole projection to follow the changing outline of the Sun.'}</p>`:'';
  const videos=items.every(item=>item.type==='video');
  const countLabel=videos?(zh?'段视频 · 点击播放':'videos · Select a video to play'):(zh?'张图片 · 点击查看大图':'images · Select an image to view it in full');
  content.innerHTML=`<section class="photo-album" aria-labelledby="album-title"><h3 id="album-title">${escape(title(album,language))}</h3>${groups}${story}<p class="album-count">${items.length} ${countLabel}</p><div class="album-grid">${items.map((item,i)=>`<button type="button" data-album-index="${i}" aria-label="${escape(item.caption[language])}"><img src="${localizedMedia(item,language,true)}" width="${item.width}" height="${item.height}" alt="" loading="lazy"><span>${escape(item.caption[language])}${item.type==='video'?` · ${zh?'播放视频':'Play video'} · ${Math.round(item.duration)} s`:item.animated?` · ${zh?'播放动图':'Play animation'}`:''}</span></button>`).join('')}</div></section>`;
 }
 content.addEventListener('click',event=>{
  const target=event.target.closest('button');if(!target||!album)return;
  if(target.hasAttribute('data-album-index'))index=Number(target.dataset.albumIndex);
  else if(target.hasAttribute('data-album-step'))index=Math.max(0,Math.min(itemsFor(album).length-1,index+Number(target.dataset.albumStep)));
  else if(target.hasAttribute('data-album-back'))index=null;
  else if(target.hasAttribute('data-album-category')){album=target.dataset.albumCategory;index=null;}
  else if(target.hasAttribute('data-album-motion'))motion=!motion;
  else return;
  const focusKey=target.hasAttribute('data-album-step')?`[data-album-step="${target.dataset.albumStep}"]`:target.hasAttribute('data-album-motion')?'[data-album-motion]':null;
  render();dialog.scrollTop=0;
  const focusTarget=focusKey&&content.querySelector(focusKey);(focusTarget&&!focusTarget.disabled?focusTarget:content.querySelector('button,a'))?.focus({preventScroll:true});
 });
 dialog.addEventListener('keydown',event=>{
  if(!album||index===null||event.target.closest('video')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();const change=event.key==='ArrowRight'?1:-1;index=Math.max(0,Math.min(itemsFor(album).length-1,index+change));render();content.querySelector('[data-album-back]')?.focus({preventScroll:true});
 });
 dialog.addEventListener('close',()=>{stopPlayback();album=null;index=null;content.innerHTML='';dialog.classList.remove('gallery-dialog');lastTrigger?.focus({preventScroll:true});lastTrigger=null;});
 return {
  open(kind,lang='en'){if(!itemsFor(kind))return false;album=kind==='outdoors'?'hiking':kind;index=null;language=lang;motion=!reduced();lastTrigger=document.activeElement;render();if(!dialog.open)dialog.showModal();dialog.scrollTop=0;content.querySelector('button,a')?.focus({preventScroll:true});return true;},
  setLanguage(lang){language=lang;if(album&&dialog.open)render();},
  reset(){stopPlayback();album=null;index=null;dialog.classList.remove('gallery-dialog');}
 };
}
