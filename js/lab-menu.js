import {WINDOWS_PORTABLE_URL,desktopDownloadText} from '../nbody-lab/js/desktop-release.js';
export function initLabMenu({getLanguage,onSelect}){
 const dialog=document.createElement('dialog');dialog.className='lab-menu';dialog.setAttribute('aria-labelledby','lab-menu-title');document.body.append(dialog);
 function render(){const zh=getLanguage()==='zh';dialog.innerHTML=`<button class="lab-menu-close" type="button" aria-label="${zh?'关闭实验室选择':'Close laboratory selector'}">×</button><h2 id="lab-menu-title">${zh?'选择一个模拟实验室':'Simulation labs'}</h2><p>${zh?'探索数值建模与交互实验。':'Explore numerical modelling and interactive experiments.'}</p><div class="lab-menu-options">${[
 ['lab','01',zh?'N 体模拟':'N-body dynamics',zh?'浏览器内 Python 计算 · 首次加载约 97 MB':'Python computation in your browser · first load about 97 MB'],
 ['sph','02',zh?'星风泡模拟实验室':'Superbubble lab',zh?'持续星风、超新星对照与气体冷却':'Continuous winds, supernova comparisons and gas cooling'],
 ['white-dwarf','03',zh?'致密星实验室':'Compact-star lab',zh?'白矮星、中子星与黑洞的质量和半径':'White dwarfs, neutron stars and black holes'],
 ['ballistics','04',zh?'运动目标预测与弹道实验室':'Moving-target tracking & ballistics',zh?'离线双舰 · 延迟反馈 · 望远镜与手动射控':'Offline two-ship simulation · delayed feedback · manual fire control']
 ].map(([id,no,title,note])=>`<button type="button" data-lab-target="${id}"><span class="lab-menu-number">${no}</span><span><strong>${title}</strong><small>${note}</small></span><span aria-hidden="true">↗</span></button>`).join('')}</div><div class="lab-menu-download"><a href="${WINDOWS_PORTABLE_URL}" target="_blank" rel="noopener noreferrer" type="application/zip" title="${desktopDownloadText(getLanguage()).instructions}">N-body Lab · ${desktopDownloadText(getLanguage()).label}</a><p>${desktopDownloadText(getLanguage()).note}</p></div>`;}
 dialog.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('.lab-menu-close')){dialog.close();return;}const choice=event.target.closest('[data-lab-target]');if(choice){const target=choice.dataset.labTarget;dialog.close();onSelect(target);}});
 return{open(){render();dialog.showModal();},setLanguage(){if(dialog.open)render();}};
}
