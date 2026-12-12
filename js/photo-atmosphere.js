// Positions are pixel centres of bright stars in Siheng's 1539 × 1022 PNG.
// Draw only the variable diffraction light; the steady stars remain in the photograph.
const glints = [
  [425,257,12,3.6], [550,182,14,4.2], [559,511,12,3.8], [624,484,14,4.8],
  [659,258,12,3.9], [763,439,16,4.6], [862,302,12,3.5], [893,95,18,4.1],
  [1013,621,15,3.7], [1070,391,18,4.7], [1177,197,13,3.8], [1139,563,13,4.4],
  [109,222,15,4.1], [355,59,13,3.5], [604,65,14,4.4], [726,187,16,3.7],
  [958,117,13,4.6], [1340,331,16,4.3]
];
const svgNS='http://www.w3.org/2000/svg';
const range=(lo,hi)=>lo+Math.random()*(hi-lo);

export function mountPhotoAtmosphere(layer){
  const svg=document.createElementNS(svgNS,'svg');
  svg.setAttribute('viewBox','0 0 1539 1022');svg.setAttribute('focusable','false');
  const defs=document.createElementNS(svgNS,'defs');
  for(const [name,colour] of [['cool','#e1efff'],['warm','#ffe8c9']]){
    const gradient=document.createElementNS(svgNS,'radialGradient');gradient.id='photo-glint-'+name;
    for(const [offset,opacity] of [[0,1],[.28,.86],[.7,.47],[1,0]]){
      const stop=document.createElementNS(svgNS,'stop');
      stop.setAttribute('offset',offset);stop.setAttribute('stop-color',colour);
      stop.setAttribute('stop-opacity',opacity);gradient.append(stop);
    }
    defs.append(gradient);
  }
  svg.append(defs);
  glints.forEach(([x,y,r,period],i)=>{
    const anchor=document.createElementNS(svgNS,'g'),star=document.createElementNS(svgNS,'path');
    anchor.setAttribute('transform','translate('+x+' '+y+') rotate(-12)');
    const s=1.35,h=r*.82;
    star.setAttribute('d',`M0 ${-r} L${s} ${-s} ${h} 0 ${s} ${s} 0 ${r} ${-s} ${s} ${-h} 0 ${-s} ${-s}Z`);
    star.setAttribute('fill',i===3||i===8?'url(#photo-glint-warm)':'url(#photo-glint-cool)');
    star.style.animationDuration=period+'s';star.style.animationDelay=-(i*.917%period)+'s';
    anchor.append(star);svg.append(anchor);
  });
  const meteor=document.createElement('i');meteor.className='photo-meteor';
  layer.replaceChildren(svg,meteor);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let timer=0,flight=null,disposed=false;
  function schedule(){
    if(disposed||document.hidden||reduced.matches)return;
    timer=setTimeout(shoot,range(1400,3300));
  }
  function shoot(first=false){
    if(disposed||document.hidden||reduced.matches)return;
    const r=layer.getBoundingClientRect(),lo=Math.max(0,-r.left),hi=Math.min(r.width,innerWidth-r.left);
    const width=hi-lo;
    if(width<30||!r.height||!meteor.animate){schedule();return;}
    // Sample inside the *visible* sky: a phone crops both sides of the wide photograph.
    const dir=Math.random()<.52?1:-1,travel=Math.min(width*.62,range(240,410));
    const dx=dir*travel,dy=Math.min(r.height*.17,travel*range(.28,.55));
    const freeWidth=width-travel;
    const x=lo+freeWidth*(first?range(.34,.66):Math.random())+(dir<0?travel:0);
    const y=r.height*(first?range(.12,.19):range(.12,.31));
    const angle=Math.atan2(dy,dx)*180/Math.PI,tail=Math.min(118,travel*.36);
    meteor.style.left=x+'px';meteor.style.top=y+'px';meteor.style.width=tail+'px';
    const pose=f=>`translate(${dx*f}px,${dy*f}px) rotate(${angle}deg) translateX(-100%)`;
    const anim=meteor.animate([{transform:pose(0),opacity:0},{offset:.10,transform:pose(.10),opacity:.94},
      {offset:.70,transform:pose(.70),opacity:1},{transform:pose(1),opacity:0}],
      {duration:range(900,1200),easing:'linear'});
    flight=anim;
    anim.onfinish=()=>{if(flight===anim){flight=null;schedule();}};
  }
  function pause(){clearTimeout(timer);if(flight){flight.onfinish=null;flight.cancel();flight=null;}}
  function refresh(){pause();const active=!document.hidden&&!reduced.matches;layer.hidden=!active;
    if(active)shoot(true);}
  document.addEventListener('visibilitychange',refresh);reduced.addEventListener('change',refresh);refresh();
  return ()=>{disposed=true;pause();document.removeEventListener('visibilitychange',refresh);
    reduced.removeEventListener('change',refresh);layer.hidden=true;layer.replaceChildren();};
}
