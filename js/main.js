import {WINDOWS_PORTABLE_URL,desktopDownloadText} from '../nbody-lab/js/desktop-release.js';
import {naocReading} from './naoc-reading.js?v=20261115reading';
import {profileDetail} from './profile-details.js?v=20261218reports';
import {albumCover,researchCover,watchResearchCovers,createMediaLibrary} from './media-library.js?v=20261115research';
import {mountPhotoAtmosphere} from './photo-atmosphere.js?v=20261111mass';
import {momentumReadout} from './home-momentum.js';
import {initCameraControls} from './camera-controls.js';
import {initPhotoLayout} from './photo-layout.js?v=20261028finalb';
import {internshipCards,internshipDetail} from './internships.js?v=20261112entry';
import {createJourneyCamera} from './journey-camera.js?v=20261111guide';
import {OrbitScene,BODY_COLORS} from './scene.js?v=20261108audit2';
import {createState,step,diagnostics,sampleOrbit} from './physics.js';
import {initLabMenu} from './lab-menu.js?v=20261130desktop';
import {chapters,mediaLabels,placeholderSvg,readingQuotes,ballisticsCard} from './content.js?v=20261119ballistics';
import {createHomeSystem} from './home-system.js';
import {createPhotoIntro} from './intro.js?v=20261028core1';
import {initJourneySnap} from './journey-snap.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const mediaLibrary=createMediaLibrary($('#mediaDialog'),$('#mediaContent'));
let stopResearchCovers=()=>{};
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const ease=x=>1-Math.pow(1-clamp(x),4);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const labMenu=initLabMenu({getLanguage:()=>lang,onSelect:target=>{if(target==='lab')openLab();else if(target==='sph')openSphLab();else if(target==='white-dwarf')openWhiteDwarfLab();else if(target==='ballistics')openBallisticsLab();}});
// Every visit starts in English; language switches apply only to the current page.
let lang='en',mode='photo',state,orbit,frames,scene,stopPhotoAtmosphere;
let introStart=Infinity,introDuration=reduced?500:6200,selected=-1,paused=reduced,vectors=true,energy0=0,momentum0=[0,0,0];
let last=performance.now(),history=[],lastRecord=0,journeyStart=0,journeyProgress=0,journeyTarget=0,lastChapter=-1,returnMode='simulation';
let orbits=[],isReady=false,accumulator=0,softening=.65,intro,snap,homeSystem;
let systemHistory=[],systemLastRecord=-Infinity,journeySpan=4.8,cameraControls,journeyCamera,sphLab,whiteDwarfLab,simulationSpeed=3;
let siteAnalytics=null,leavingForLab=false;
const icon=(kind)=>`<svg viewBox="0 0 24 24" aria-hidden="true">${({arrow:'<path d="M6 18L18 6M6 6h12v12"/>',down:'<path d="M7 7l10 10M7 17h10V7"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="M8 5l11 7-11 7z"/>',reset:'<path d="M4 10a8 8 0 1 1 1 8M4 4v6h6"/>'})[kind]}</svg>`;
$('#homePause').innerHTML=icon('pause');$('#homeReset').innerHTML=icon('reset');$$('.close-button').forEach(el=>el.innerHTML=icon('close'));$('.journey-button>span:last-child').innerHTML=icon('down');
// Remove decorative labels; identity, imagery and functional controls carry the hierarchy.
$$('.eyebrow').forEach(el=>el.remove());$('.hero-copy h1 em').outerHTML='Zhao.';

function toast(text){const el=$('#statusMessage');el.textContent=text;el.classList.add('visible');setTimeout(()=>el.classList.remove('visible'),4200);}
document.addEventListener('site-language-change',event=>{if(['en','zh'].includes(event.detail))setLanguage(event.detail);});
window.addEventListener('pageshow',event=>{if(event.persisted){leavingForLab=false;restoreLabReturn();}});
function syncHomeLabels(){const zh=lang==='zh';$('#homeModel').textContent=(zh?'Plummer 引力软化':'Plummer-softened gravity')+' · ε = '+softening+' · RK4';$('#homePause').setAttribute('aria-label',paused?(zh?'播放模拟':'Play simulation'):(zh?'暂停模拟':'Pause simulation'));$('#homeReset').setAttribute('aria-label',zh?'重置模拟':'Reset simulation');}
function setLanguage(next){lang=next;document.documentElement.lang=lang==='zh'?'zh-CN':'en';$$('[data-en]').forEach(el=>el.innerHTML=el.dataset[lang]);$('#language').textContent=lang==='en'?'中文':'EN';$('#language').setAttribute('aria-label',lang==='en'?'Switch to Chinese':'切换为英文');cameraControls?.setLanguage();labMenu.setLanguage();renderChapters();mediaLibrary.setLanguage(lang);if($('#mediaDialog').open&&$('#mediaContent [data-profile-kind="nbody-study"]')){const top=$('#mediaDialog').scrollTop;$('#mediaContent').innerHTML=profileDetail('nbody-study',lang);$('#mediaDialog').scrollTop=top;}$('#homeReadings').innerHTML=readingQuotes(lang);syncHomeLabels();sphLab?.setLanguage(lang);whiteDwarfLab?.setLanguage(lang);$('.journey-button>span:last-child').innerHTML=icon('down');snap?.refresh();if(mode==='journey')updateJourney();}
function renderChapters(){lastChapter=-1;const n=lang==='zh'?1:0;$('#chapters').innerHTML=chapters.map((c,i)=>`<article class="chapter" id="chapter-${i}" data-index="${i}"><div class="chapter-year">${c.year[n]}</div><h2 tabindex="-1">${c.title[n]}</h2>${c.favorites?'':`<p>${c.text[n]}</p>`}${c.detail?`<p class="detail">${c.detail[n]}</p>`:''}${c.favorites?readingQuotes(lang,'journey'):''}${c.facts?`<div class="facts">${c.facts.map(f=>`<div><strong>${f[0]}</strong><span>${f[n+1]}</span></div>`).join('')}</div>`:''}${c.photo?albumCover('outdoors',lang):''}${c.school?albumCover('school',lang):''}${c.sph?researchCover(lang):''}${c.naoc?albumCover('naoc',lang):''}${c.contact?`<button class="portrait-open" data-media="portrait" aria-label="${n?'查看个人照片':'View portrait'}"><img src="assets/siheng-portrait.jpg" alt="${n?'赵思衡个人照片':'Siheng Zhao'}" loading="lazy"></button>`:''}${c.internships?internshipCards(lang):''}<div class="chapter-actions">${c.favorites?`<button data-media="origin">${n?'兴趣如何开始':'The story behind my interest'}</button>`:''}${c.tutoring?`<button data-media="tutoring">${n?'大学期间的家教经历':'Tutoring alongside university'}</button>`:''}${c.skills?`<button data-media="skills">${n?'我掌握的技能':'My skills'}</button>`:''}${c.media&&!c.photo?`<button data-media="${c.media}">${c.mediaText[n]}</button>`:''}${c.photo?`<button data-media="hiking">${n?'五岳徒步':'Hiking'}</button><button data-media="cycling">${n?'骑行':'Cycling'}</button><button data-media="astrophotography">${n?'星空摄影':'Astrophotography'}</button><button data-media="modelmaking">${n?'模型制作':'Model making'}</button><button data-media="coilgun">${n?'自制高斯线圈炮':'My Gauss coilgun'}</button><button data-media="flying">${n?'飞行相簿':'Flying album'}</button>`:''}${c.extra==='ap'?`<button data-media="ap">${n?'AP 成绩':'AP results'}</button>`:''}${c.school?`<button data-media="preuniversity">${n?'大学前兼职经历':'Before university · part-time work'}</button>`:''}${c.reviewSummary?`<a href="assets/Siheng_Zhao_4L03_Review_Summary.pdf?v=20261113review" target="_blank" rel="noreferrer">${n?'中期 Summary PDF · 2026-11-06':'Interim summary PDF · 6 Nov 2026'}</a>`:''}${c.whiteDwarf?`<button class="primary" data-action="white-dwarf">${n?'进入白矮星实验室':'Explore the white-dwarf lab'}</button>`:''}${c.sph?`<a href="assets/Siheng-Zhao-Superbubble-Summary.pdf" target="_blank" rel="noreferrer">${n?'阶段总结 PDF · 2026-11-06 提交版':'Project summary PDF · submitted 6 Nov 2026'}</a><button class="primary" data-action="sph">${n?'进入星风泡模拟实验室':'Explore the Superbubble lab'}</button>`:''}${c.lab?`<button data-media="nbody-reports">${n?'报告、补充材料与数据':'Report, supplement & data'}</button><button data-media="nbody-study">${n?'原创算法与测试':'My algorithms & tests'}</button><button class="primary" data-action="lab">${n?'在线体验 N 体实验室':'Try the N-body lab online'}</button><a class="desktop-download-link" href="${WINDOWS_PORTABLE_URL}" target="_blank" rel="noopener noreferrer" type="application/zip" title="${desktopDownloadText(lang).instructions}">${desktopDownloadText(lang).label}</a><a href="${c.github}" target="_blank" rel="noreferrer">GitHub</a>`:''}${c.contact?`<a class="primary" href="mailto:sihengz2026@163.com">${n?'与我联系':'Get in touch'}</a><a href="assets/Siheng_Zhao_CV.pdf?v=20261214ias15" download>${n?'英文简历 PDF':'English CV PDF'}</a><a href="assets/Siheng_Zhao_CV_ZH.pdf?v=20261215ias15zh" download>${n?'中文简历 PDF':'Chinese CV PDF'}</a>`:''}</div>${c.lab?`<p class="desktop-download-note">${desktopDownloadText(lang).note}</p>`:''}${c.contact?'<p class="detail">sihengz2026@163.com</p>':''}${c.naoc?naocReading(lang):''}${c.photo?ballisticsCard(lang):''}</article>`).join('');
 stopResearchCovers();stopResearchCovers=watchResearchCovers($('#chapters'));
 $('#chapterNav').setAttribute('aria-label',n?'经历章节导航':'Journey chapters');$('#chapterNav').innerHTML=chapters.map((c,i)=>`<button data-chapter="${i}" aria-label="${c.nav?.[n]||c.year[n]}" title="${c.nav?.[n]||c.year[n]}"><span>${c.nav?.[n]||c.year[n]}</span></button>`).join('');
}
function showProfileDetail(kind){
 const internship=internshipDetail(kind,lang);if(internship){$('#mediaContent').innerHTML=internship;$('#mediaDialog').showModal();return true;}
 const personal=profileDetail(kind,lang);if(personal){$('#mediaContent').innerHTML=personal;$('#mediaDialog').showModal();return true;}
 const zh=lang==='zh';if(!['skills','preuniversity','ap'].includes(kind))return false;
 if(kind==='skills'){
  const skills=[['Python · C++ · MATLAB',zh?'编程':'Programming'],['Unix',zh?'操作系统与计算环境':'Operating systems & computing environments'],['SolidWorks',zh?'三维建模':'3D modelling'],['Word · PowerPoint · Excel',zh?'文档、演示与数据处理；包括 VLOOKUP':'Documents, presentations & data, including VLOOKUP'],[zh?'英语':'English',zh?'流利使用':'Fluent']];
  $('#mediaContent').innerHTML=`<h3>${zh?'我掌握的技能':'My skills'}</h3><dl class="profile-skills">${skills.map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
 }else if(kind==='ap'){
  const scores=[['Calculus BC','微积分 BC',5,'2023'],['Calculus AB subscore','微积分 AB 分项成绩',5,'2023'],['Physics C: Mechanics','物理 C：力学',5,'2023'],['Physics C: Electricity & Magnetism','物理 C：电磁学',5,'2023'],['Chemistry','化学',4,'2023'],['Computer Science Principles','计算机科学原理',3,'2021']];
  $('#mediaContent').innerHTML=`<h3>${zh?'我的 AP 成绩':'My AP results'}</h3><p class="ap-achievement">${zh?'我在高中同届学生中取得了当年最高的 AP 成绩。':'I earned the highest AP scores in my graduating class that year.'}</p><p><strong>AP Scholar with Distinction · 2023</strong></p><dl class="ap-results">${scores.map(([en,cn,score,year])=>`<div><dt>${zh?cn:en} · ${year}</dt><dd>${score}<span> / 5</span></dd></div>`).join('')}</dl><p class="detail">${zh?'微积分 AB 为微积分 BC 考试的分项成绩。':'Calculus AB is a subscore of the Calculus BC exam.'}</p><p class="chapter-actions"><a href="assets/Siheng_Zhao_AP_Score_Report.pdf?v=20261115apreport" target="_blank" rel="noopener noreferrer">${zh?'查看 AP 成绩报告 PDF':'View AP score report PDF'}</a></p>`;

 }else{
  $('#mediaContent').innerHTML=`<h3>${zh?'大学前兼职经历':'Part-time work before university'}</h3><div class="experience-detail"><p class="experience-year">${zh?'2021 年暑期':'Summer 2021'}</p><h4>${zh?'武术教练':'Martial arts instructor'}</h4><p>Zhangsan Martial Arts Academy</p><p>${zh?'2021 年暑期，我在 Zhangsan Martial Arts Academy 担任武术教练，为小学生和初中生教授武术，帮助他们锻炼体能。':'In summer 2021, I worked as a martial arts instructor at Zhangsan Martial Arts Academy. I taught primary- and middle-school students and helped them build physical fitness.'}</p></div>`;
 }
 $('#mediaDialog').showModal();return true;
}
function showMedia(kind){if(['tsinghua','hkc'].includes(kind)){mediaLibrary.reset();showProfileDetail(kind);return;}if(mediaLibrary.open(kind,lang))return;mediaLibrary.reset();if(showProfileDetail(kind))return;const d=mediaLabels[kind],zh=lang==='zh';if(kind==='portrait'){$('#mediaContent').innerHTML=`<figure><img src="assets/siheng-portrait.jpg" alt="${zh?'赵思衡个人照片':'Portrait of Siheng Zhao'}"><figcaption>${zh?'拍摄于 2026 年 8 月，北京紫禁城。':'Photographed in August 2026 at the Forbidden City, Beijing.'}</figcaption></figure>`;$('#mediaDialog').showModal();return;}if(!d)return;$('#mediaContent').innerHTML=`<h3>${zh?d.zh:d.en}</h3><img src="${placeholderSvg(kind,lang)}" alt="${zh?d.zh+'暂未上传，上传后将会替代此位置':d.en+' not uploaded yet; the image will replace this placeholder'}">`;$('#mediaDialog').showModal();}
function selectBody(i){if(mode!=='simulation')return;selected=i;history=[];document.body.classList.add('body-selected');$('#bodyInspector').hidden=false;$('#bodyNumber').textContent=String(i+1).padStart(2,'0');$('#bodyColor').style.background=BODY_COLORS[i];$$('[data-body]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.body)===i));}
function closeInspector(){document.body.classList.remove('body-selected');selected=-1;$('#bodyInspector').hidden=true;$$('[data-body]').forEach(b=>b.classList.remove('selected'));}
function beginIntro(immediate=false){
 if(!isReady){toast(lang==='zh'?'正在准备模拟，请稍候。':'Preparing the simulation. Please wait.');return;}
 if(mode!=='photo')return;
 if(!scene){labMenu.open();return;}
 stopPhotoAtmosphere?.();stopPhotoAtmosphere=null;
 mode='transition';scene.setCameraOffset(0,0);intro.begin({immediate});
}
function updateIntro(now){intro?.update(now);}
function frameAt(time){
 const span=frames.at(-1).time-frames[0].time,x=clamp((time-frames[0].time)/span)*(frames.length-1),i=Math.floor(x),a=frames[i];
 const sampled=createState({...a,masses:orbit.masses});const target=frames[0].time+x/(frames.length-1)*span;
 // Continue the physical state from a nearby true sample; independently blending
 // position and velocity would inject energy when returning to live integration.
 while(target-sampled.time>1e-12)step(sampled,Math.min(orbit.dt,target-sampled.time),'rk4',softening);
 return sampled;
}
function enterJourney(){
 if(!isReady)return;
 if(!scene){
   stopPhotoAtmosphere?.();stopPhotoAtmosphere=null;mode='journey';
   document.body.classList.remove('photo-mode');document.body.classList.add('journey-mode');
   $('#journey').hidden=false;window.scrollTo(0,0);snap.enter(0);updateJourney();return;
 }
 if(mode==='photo'){beginIntro(true);updateIntro(performance.now());}
 if(mode==='transition')updateIntro(performance.now()+6000);
 if(mode==='journey')return;
 const follow=selected>=0?selected:0;
 const sampled=createState(state);frames=[];const frame=()=>({time:sampled.time,positions:sampled.positions.map(p=>[...p]),velocities:sampled.velocities.map(v=>[...v])});
 frames.push(frame());for(let j=0;j<1200;j++){step(sampled,orbit.dt,'rk4',softening);frames.push(frame());}
 journeyStart=state.time;journeySpan=frames.at(-1).time-journeyStart;journeyProgress=journeyTarget=0;
 journeyCamera.start(state,frames,follow);closeInspector();scene.autoFrame=false;scene.verticalBias=0;
 mode='journey';document.body.classList.remove('photo-mode','transition-mode','simulation-mode');$('#journey').hidden=false;document.body.classList.add('journey-mode');$('#space').style.opacity='1';window.scrollTo(0,0);history=[];snap.enter(0);updateJourney();
}
function enterResearch(){
 if(!isReady){toast(lang==='zh'?'正在准备研究项目，请稍候。':'Preparing research projects. Please wait.');return;}
 enterJourney();
 const index=chapters.findIndex(chapter=>chapter.sph);
 snap.goTo(index);
 $('#chapter-'+index+' h2')?.focus({preventScroll:true});
}
function updateJourney(){const max=Math.max(1,document.documentElement.scrollHeight-innerHeight);journeyTarget=clamp(scrollY/max);const articles=$$('.chapter');let closest=0,best=Infinity;for(let i=0;i<articles.length;i++){const r=articles[i].getBoundingClientRect(),d=Math.abs(r.top+r.height*.45-innerHeight*.5);if(d<best){best=d;closest=i;}}if(closest!==lastChapter){lastChapter=closest;$('#chapterCounter').innerHTML=`${String(closest+1).padStart(2,'0')} <span>/ ${String(chapters.length).padStart(2,'0')}</span>`;$$('#chapterNav button').forEach((b,i)=>{b.classList.toggle('active',i===closest);if(i===closest)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});}$('#journeyProgress').style.width=(journeyTarget*100)+'%';}
function leaveJourney(){
 if(!scene){
   snap.exit();document.body.classList.remove('journey-mode');document.body.classList.add('photo-mode');
   $('#journey').hidden=true;mode='photo';window.scrollTo(0,0);
   stopPhotoAtmosphere=mountPhotoAtmosphere($('#photoAtmosphere'));return;
 }
 scene.resumeTrails(frames,state.time,state);
 snap.exit();journeyCamera.startReturn(state,()=>{mode='simulation';document.body.classList.remove('journey-mode');document.body.classList.add('simulation-mode');$('#journey').hidden=true;window.scrollTo(0,0);$('#simulationUI').hidden=false;});
 scene.autoFrame=true;scene.verticalBias=0;
 history=[];systemHistory=[];systemLastRecord=-Infinity;accumulator=0;
}
// A separate document owns the Python worker, styles and playback lifecycle.
// Merely browsing the personal website never imports or starts that laboratory.
function captureLabReturn(){
 const chapter=Math.max(0,lastChapter),article=$('#chapter-'+chapter);
 return {mode:['photo','simulation','journey'].includes(mode)?mode:'photo',lang,chapter,y:scrollY,offset:article?scrollY-(article.getBoundingClientRect().top+scrollY):0};
}
function restoreLabPosition(point){
 if(mode==='journey')snap?.enter(point.chapter);
 const article=mode==='journey'?$('#chapter-'+point.chapter):null;
 const top=article?article.getBoundingClientRect().top+scrollY+point.offset:point.y;
 window.scrollTo({top:Math.max(0,top),left:0,behavior:'instant'});snap?.refresh();if(mode==='journey')updateJourney();
}
function restoreLabReturn(){
 let point;try{point=JSON.parse(new URL(location.href).searchParams.get('labReturn'));}catch{return false;}
 if(!point||!['photo','simulation','journey'].includes(point.mode)||!['en','zh'].includes(point.lang)||!Number.isInteger(point.chapter)||point.chapter<0||point.chapter>=chapters.length||!Number.isFinite(point.y)||!Number.isFinite(point.offset))return false;
 if(lang!==point.lang)setLanguage(point.lang);
 if(point.mode==='journey'&&mode!=='journey')enterJourney();
 else if(point.mode==='simulation'&&mode==='photo'){beginIntro(true);updateIntro(performance.now()+6000);}
 restoreLabPosition(point);return true;
}
function openBallisticsLab(){
 const point=captureLabReturn(),returnURL=new URL(location.href),target=new URL('./ballistics-lab/',document.baseURI);
 returnURL.searchParams.set('labReturn',JSON.stringify(point));window.history.replaceState(window.history.state,'',returnURL.href);
 target.searchParams.set('returnTo',returnURL.href);target.searchParams.set('lang',lang);snap?.exit();leavingForLab=true;
 if(!siteAnalytics?.navigate?.(target.href))location.assign(target.href);
}
function openLab(){
 const point=captureLabReturn(),returnURL=new URL(location.href),target=new URL('./nbody-lab/',document.baseURI);
 returnURL.searchParams.set('labReturn',JSON.stringify(point));window.history.replaceState(window.history.state,'',returnURL.href);
 target.searchParams.set('returnTo',returnURL.href);snap?.exit();leavingForLab=true;
 if(!siteAnalytics?.navigate?.(target.href))location.assign(target.href);
}
async function openSphLab(){
 if(!isReady||mode==='sph')return;
 rememberLabReturn();
 closeInspector();mode='sph';document.body.classList.add('lab-mode');const container=$('#sphLabContainer');container.hidden=false;
 try{
  if(!sphLab){const {initSphLab}=await import('./sph-lab.js?v=20261115return');sphLab=initSphLab({container,lang,onClose:closeSphLab});}
  sphLab.open();
 }catch(error){console.error(error);closeSphLab();toast(lang==='zh'?'星风泡模拟实验室暂时无法加载，请重试。':'The Superbubble lab could not load. Please try again.');}
}
let inlineLabReturn=null;
function rememberLabReturn(){
 inlineLabReturn=captureLabReturn();returnMode=inlineLabReturn.mode;
 if(mode==='journey')snap?.exit();
 if(mode==='photo'){stopPhotoAtmosphere?.();stopPhotoAtmosphere=null;}
}
function returnFromStandaloneLab(container){
 mode=returnMode;document.body.classList.remove('lab-mode');container.hidden=true;
 if(scene)scene.resize();
 if(mode==='photo')stopPhotoAtmosphere=mountPhotoAtmosphere($('#photoAtmosphere'));
 if(inlineLabReturn)restoreLabPosition(inlineLabReturn);
}
function closeSphLab(){returnFromStandaloneLab($('#sphLabContainer'));}
async function openWhiteDwarfLab(entry){
 if(!isReady||mode==='white-dwarf')return;
 rememberLabReturn();
 closeInspector();mode='white-dwarf';document.body.classList.add('lab-mode');
 try{
  if(!whiteDwarfLab){const {initWhiteDwarfLab}=await import('./white-dwarf-lab.js?v=20261115return');whiteDwarfLab=initWhiteDwarfLab({container:$('#whiteDwarfLabContainer'),lang,onClose:closeWhiteDwarfLab});}
  whiteDwarfLab.open(entry);
 }catch(error){console.error(error);closeWhiteDwarfLab();toast(lang==='zh'?'白矮星实验室暂时无法加载，请重试。':'The white-dwarf laboratory could not load. Please try again.');}
}
function closeWhiteDwarfLab(){returnFromStandaloneLab($('#whiteDwarfLabContainer'));}
function updateInspector(){if(selected<0||mode!=='simulation')return;const d=diagnostics(state,softening),b=d.perBody[selected];$('#kineticValue').textContent=b.kinetic.toFixed(4);$('#potentialValue').textContent=b.potential.toFixed(4);$('#totalValue').textContent=b.total.toFixed(4);$('#speedValue').textContent=b.speed.toFixed(3);$('#forceValue').textContent=Math.hypot(...b.force).toFixed(3);$('#energyError').textContent=((d.total-energy0)/Math.max(Math.abs(energy0),1e-12)).toExponential(2);if(state.time-lastRecord>.05||history.length===0){lastRecord=state.time;history.push([b.kinetic,b.potential,b.total]);if(history.length>150)history.shift();drawEnergy();}}
function drawEnergy(){const c=$('#energyChart');c.width=Math.round(c.clientWidth*2);c.height=Math.round(c.clientHeight*2);const ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);if(history.length<2)return;const vals=history.flat(),min=Math.min(...vals),max=Math.max(...vals),range=max-min||1,left=72;ctx.font='24px Manrope, sans-serif';ctx.fillStyle='#b6bcc8';ctx.fillText(max.toFixed(2),0,26);ctx.fillText(min.toFixed(2),0,h-10);ctx.strokeStyle='#354153';ctx.lineWidth=1;for(const y of[18,h-18]){ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w,y);ctx.stroke();}for(let k=0;k<3;k++){ctx.beginPath();ctx.strokeStyle=BODY_COLORS[k];ctx.lineWidth=2.5;history.forEach((v,i)=>{const x=left+i/(history.length-1)*(w-left-4),y=h-18-(v[k]-min)/range*(h-36);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();}}
function resetSystemDiagnostics(){const d=diagnostics(state,softening);energy0=d.total;momentum0=[...d.momentum];}
function updateSystemEnergy(){
 const d=diagnostics(state,softening);
 $('#systemTotal').textContent=d.total.toFixed(4);$('#systemPotential').textContent=d.potential.toFixed(4);$('#systemTime').textContent='t = '+state.time.toFixed(2);
 const momentum=momentumReadout(d.momentum,momentum0);
 $('#systemMomentum').textContent=momentum.magnitude.toExponential(2);$('#systemMomentumDrift').textContent=momentum.absoluteDrift.toExponential(2);
 ['X','Y','Z'].forEach((axis,i)=>$('#systemMomentum'+axis).textContent=momentum.components[i].toExponential(2));
 const drift=$('#systemDrift');if(drift)drift.textContent=((d.total-energy0)/Math.max(Math.abs(energy0),1e-12)).toExponential(2);
 const c=$('#systemEnergyChart'),cw=Math.round(c.clientWidth*2),ch=Math.round(c.clientHeight*2),resized=c.width!==cw||c.height!==ch;
 if(state.time-systemLastRecord<.04&&systemHistory.length&&!resized)return;
 if(state.time-systemLastRecord>=.04||!systemHistory.length){systemLastRecord=state.time;systemHistory.push([state.time,d.total,d.potential]);if(systemHistory.length>240)systemHistory.shift();}
 if(resized){c.width=cw;c.height=ch;}
 const ctx=c.getContext('2d'),w=c.width,h=c.height,left=70,right=w-14,top=12,bottom=h-32;
 ctx.clearRect(0,0,w,h);const vals=systemHistory.flatMap(p=>[p[1],p[2]]),lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max(.04,(hi-lo)*.12),min=lo-pad,max=hi+pad;
 ctx.font='24px Manrope, sans-serif';ctx.fillStyle='#b6bcc8';ctx.fillText(max.toFixed(2),0,top+10);ctx.fillText(min.toFixed(2),0,bottom+5);ctx.fillText(systemHistory[0][0].toFixed(1),left,h-4);ctx.textAlign='right';ctx.fillText(state.time.toFixed(1),right,h-4);ctx.textAlign='left';
 ctx.strokeStyle='#354153';ctx.lineWidth=1;for(const y of [top,bottom]){ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();}
 for(let k=1;k<=2;k++){ctx.strokeStyle=k===1?BODY_COLORS[0]:BODY_COLORS[1];ctx.lineWidth=3;ctx.beginPath();systemHistory.forEach((p,i)=>{const x=left+i/Math.max(1,systemHistory.length-1)*(right-left),y=bottom-(p[k]-min)/(max-min)*(bottom-top);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();}
}
function loop(now){
 const elapsed=Math.min((now-last)/1000,.05);last=now;snap?.update(now);cameraControls?.update(elapsed);
 if(scene&&isReady&&mode!=='sph'&&mode!=='white-dwarf'){
  if(mode==='transition')updateIntro(now);
  // Playback speed changes how many fixed physical steps are taken, not their size.
  if((mode==='simulation'||mode==='transition'&&intro.released)&&!paused&&!document.hidden){accumulator+=elapsed*.46*simulationSpeed;const dt=orbit.dt,n=Math.min(60,Math.floor(accumulator/dt));for(let i=0;i<n;i++)step(state,dt,'rk4',softening);accumulator-=n*dt;}
  if(mode==='journey'){journeyProgress=reduced?journeyTarget:journeyProgress+(journeyTarget-journeyProgress)*(1-Math.exp(-elapsed*8));if(Math.abs(journeyTarget-journeyProgress)<1e-5)journeyProgress=journeyTarget;state=frameAt(journeyStart+journeyProgress*journeySpan);journeyCamera.update(now,elapsed,state);scene.setPathProgress(1);}
  if(mode==='simulation'&&journeyCamera.returning)journeyCamera.update(now,elapsed,state);
  scene.update(state,{vectors:vectors&&selected>=0,selected:mode==='journey'||journeyCamera?.returning?journeyCamera.tracked:selected,selectionBlend:mode==='journey'?journeyCamera.selectionBlend:journeyCamera?.returning?1-smooth(journeyCamera.progress):1,trail:mode==='simulation'||mode==='transition'&&intro.released,retainTrail:mode==='journey',historyBlend:mode==='journey'?smooth(journeyCamera.progress):0,softening});
  if(mode==='simulation'){updateInspector();updateSystemEnergy();}
 }
 requestAnimationFrame(loop);
}

document.addEventListener('click',e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='research-projects')enterResearch();if(action==='journey')enterJourney();if(action==='lab')openLab();if(action==='ballistics')openBallisticsLab();if(action==='simulation-labs')labMenu.open();if(action==='sph')openSphLab();if(action==='white-dwarf')openWhiteDwarfLab();const body=e.target.closest('[data-body]');if(body)selectBody(Number(body.dataset.body));const album=e.target.closest('[data-open-album]');if(album)mediaLibrary.open(album.dataset.openAlbum,lang);const media=e.target.closest('[data-media]');if(media)showMedia(media.dataset.media);const chapter=e.target.closest('[data-chapter]');if(chapter){snap.goTo(Number(chapter.dataset.chapter));}if(e.target.closest('[data-photo]')){$('#mediaContent').innerHTML=`<img src="assets/mingantu-milky-way.webp" alt="Milky Way above Mingantu Observatory"><p>${lang==='zh'?'明安图天文台 · 赵思衡 摄。拍摄时间、器材与曝光参数待补充。':'Mingantu Observatory · Photograph by Siheng Zhao. Date, equipment and exposure details to be added.'}</p>`;$('#mediaDialog').showModal();}});
$('#skipIntro').addEventListener('click',()=>beginIntro());$('#language').addEventListener('click',()=>setLanguage(lang==='en'?'zh':'en'));$('#closeInspector').addEventListener('click',closeInspector);$('#showVectors').addEventListener('change',e=>vectors=e.target.checked);$('#backToSimulation').addEventListener('click',leaveJourney);$('#closeMedia').addEventListener('click',()=>$('#mediaDialog').close());$('#mediaDialog').addEventListener('click',e=>{if(e.target===$('#mediaDialog'))$('#mediaDialog').close();});$('#homePause').addEventListener('click',()=>{paused=!paused;$('#homePause').innerHTML=icon(paused?'play':'pause');syncHomeLabels();});$('#homeReset').addEventListener('click',()=>{state=createState(orbit);scene.setOrbit(orbit);scene.autoFrame=true;history=[];systemHistory=[];systemLastRecord=-Infinity;lastRecord=0;accumulator=0;resetSystemDiagnostics();});$('.wordmark').addEventListener('click',e=>{e.preventDefault();if(mode==='journey')leaveJourney();else beginIntro(true);});$('.skip-link').addEventListener('click',e=>{e.preventDefault();enterJourney();$('#chapter-0 h2')?.focus({preventScroll:true});});
addEventListener('scroll',()=>{if(mode==='journey')updateJourney();},{passive:true});document.addEventListener('click',e=>{if(mode==='photo'&&!e.target.closest('button,a,input,dialog,.cv-menu'))beginIntro();});addEventListener('pointermove',e=>{if(!scene)return;if(reduced||mode!=='simulation'||journeyCamera?.returning)return;const r=scene.container.getBoundingClientRect();scene.setCameraOffset(clamp((e.clientX-r.left)/r.width*2-1,-1,1),clamp(1-(e.clientY-r.top)/r.height*2,-1,1));});addEventListener('resize',()=>{scene?.resize();if(scene&&mode!=='journey')scene.verticalBias=0;snap?.refresh();if(mode==='journey')updateJourney();});document.addEventListener('keydown',e=>{if(mode==='photo'&&(e.key==='Enter'||e.key===' ')&&!e.target.closest('button,a,input,summary,.cv-menu')){e.preventDefault();beginIntro();}if(e.key==='Escape'){if(document.querySelector('dialog[open],.cv-menu[open]'))return;closeInspector();if(mode==='journey')leaveJourney();}});

async function prepare(){
 // Replace legacy deep links before loading home orbits, photographs or fonts.
 // Keeping this redirect in history could send Back straight into the lab again.
 if(new URLSearchParams(location.search).get('view')==='lab'){leavingForLab=true;location.replace(new URL('./nbody-lab/',document.baseURI).href);return;}
 setLanguage(lang);$('#homePause').innerHTML=icon(paused?'play':'pause');syncHomeLabels();
 try{
  const response=await fetch('data/orbits.json?v=20261108audit2');if(!response.ok)throw new Error('Orbit catalogue unavailable');orbits=await response.json();
  const loadingOrbit=orbits.find(o=>o.id==='figure-eight');const loaderData=await fetch(loadingOrbit.trajectory).then(r=>r.json());animateLoader(loaderData.frames);
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const seedText=new URLSearchParams(location.search).get('seed');homeSystem=createHomeSystem(seedText===null?undefined:Number(seedText));
  orbit=homeSystem.orbit;frames=homeSystem.frames;softening=homeSystem.softening;state=createState(orbit);resetSystemDiagnostics();
  try {
    scene=new OrbitScene($('#space'),{onSelect:selectBody,cameraMotion:11.2,autoFrame:true});
  } catch(error) {
    if(!/webgl/i.test(String(error.message)))throw error;
    // The photo, SPH and compact-star labs each have independent renderers.
    console.warn('Home WebGL unavailable. Opening laboratories from the photograph.');
  }
  if(scene){
    scene.stars.material.opacity=.9;scene.stars.material.size=.065;scene.stars.material.color.set(0xc4d3e4);scene.setOrbit(orbit);scene.verticalBias=0;
    journeyCamera=createJourneyCamera(scene,{reducedMotion:reduced});
    scene.update(state,{trail:false,softening});scene.frameExtent=scene.baseExtent;scene.distance=scene.baseExtent*Math.max(4.5,3.8/scene.camera.aspect);
    intro=createPhotoIntro({scene,orbit,reducedMotion:reduced,onComplete:()=>{mode='simulation';document.body.classList.remove('photo-mode','transition-mode');document.body.classList.add('simulation-mode');}});
  }
  snap=initJourneySnap({getEnabled:()=>mode==='journey',getBlocked:()=>!!document.querySelector('dialog[open]'),getChapters:()=>$$('.chapter'),reducedMotion:reduced});
  $('#homeModel').textContent=(lang==='zh'?'Plummer 引力软化':'Plummer-softened gravity')+' · ε = '+softening+' · RK4';
  await Promise.all([$('#heroPhoto').decode().catch(()=>{}),document.fonts.ready]);isReady=true;stopPhotoAtmosphere=mountPhotoAtmosphere($('#photoAtmosphere'));$('#loader').classList.add('fade');setTimeout(()=>$('#loader').hidden=true,300);
  if(restoreLabReturn())return;
  const view=new URLSearchParams(location.search).get('view');if(view==='simulation'){beginIntro(true);updateIntro(performance.now());}if(view==='journey')enterJourney();if(view==='research')enterResearch();if(view==='sph')openSphLab();if(view==='white-dwarf')openWhiteDwarfLab();if(view==='mass')openWhiteDwarfLab('mass');
 }catch(err){console.error(err);$('#loader').hidden=true;$('#photoHint').innerHTML=`<p>${lang==='zh'?'模拟暂时无法加载。请刷新重试，或查看简历。':'The simulation could not load. Please refresh, or view the résumé.'}</p>`;toast(err.message);}
}
function animateLoader(fs){const c=$('#loaderOrbit'),ctx=c.getContext('2d');let tick=0;const extent=Math.max(...fs.flatMap(f=>f.positions.flat().map(Math.abs)));const draw=()=>{if($('#loader').hidden)return;ctx.clearRect(0,0,200,100);for(let i=0;i<3;i++){ctx.strokeStyle=BODY_COLORS[i]+'65';ctx.lineWidth=.8;ctx.beginPath();fs.forEach((f,j)=>{const [x,y]=f.positions[i],px=100+x/extent*70,py=50-y/extent*70;j?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.stroke();const p=fs[Math.floor(tick)%fs.length].positions[i];ctx.fillStyle=BODY_COLORS[i];ctx.beginPath();ctx.arc(100+p[0]/extent*70,50-p[1]/extent*70,3,0,Math.PI*2);ctx.fill();}tick+=6;requestAnimationFrame(draw);};draw();}
function updatePlaybackSpeed(){
 const input=$('#simulationSpeed'),value=Number(input.value);
 simulationSpeed=Number.isFinite(value)?clamp(value,1,5):3;
 const formatted=simulationSpeed.toFixed(2)+'×',output=$('#simulationSpeedValue');
 output.value=formatted;output.textContent=formatted;input.setAttribute('aria-valuetext',formatted);
 input.style.setProperty('--range-progress',((simulationSpeed-1)/4*100)+'%');
}
$('#simulationSpeed').addEventListener('input',updatePlaybackSpeed);updatePlaybackSpeed();
initPhotoLayout();cameraControls=initCameraControls({getScene:()=>scene,getLanguage:()=>lang,getEnabled:()=>mode==='simulation'});prepare();requestAnimationFrame(loop);
window.__siteDebug={get mode(){return mode;},get state(){return state;},get orbitCount(){return orbits.length;},get homeSystem(){return homeSystem;},get introProgress(){return intro?.progress;},get scene(){return scene;},get snap(){return snap;},get simulationSpeed(){return simulationSpeed;},enterJourney,openLab,selectBody};

// Reuse the original visibility tracker; GitHub collection uses its public ingest endpoint.
if(!leavingForLab){
 import('./analytics.js?v=20261217githubnav').then(({initAnalytics,getAnalyticsPage})=>{
  if(!leavingForLab)siteAnalytics=initAnalytics({getPage:()=>getAnalyticsPage({mode,chapterIndex:lastChapter,chapters,orbits})});
 }).catch(()=>{});
}

// Compact header document menus: close siblings, clicked downloads and outside clicks.
document.addEventListener('click',e=>{for(const menu of document.querySelectorAll('.cv-menu'))if(!menu.contains(e.target)||e.target.closest('.cv-menu a'))menu.removeAttribute('open');});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const menu of document.querySelectorAll('.cv-menu'))menu.removeAttribute('open');});
