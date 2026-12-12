const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>{x=clamp(x);return x*x*x*(x*(x*6-15)+10);};
const $=s=>document.querySelector(s);

// The photo and the real meshes share one projection throughout the handoff.
// Only the camera is choreographed; no fabricated force or body displacement.
export function createPhotoIntro({scene,orbit,reducedMotion=false,onRelease=()=>{},onComplete=()=>{}}){
  const photo=$('#heroPhoto'),stage=$('#photoStage'),stars=[...document.querySelectorAll('#handoffStars i')];
  let start=null,released=false,finished=false,compactViewport=null,photoGeometry=null,scrollSettled=false,galleryFrame=null;
  const duration=5600;
  let originalCenter=[.49,.31],photoUnits=.065;
  function measurePhoto(){
    // Measure the untransformed image box, including contain letterboxing.
    const bounds=galleryFrame||stage.getBoundingClientRect(),w=bounds.width,h=bounds.height;
    const iw=photo.naturalWidth||1539,ih=photo.naturalHeight||1022,style=getComputedStyle(photo);
    const fit=style.objectFit==='contain'?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih),rw=iw*fit,rh=ih*fit;
    const obj=style.objectPosition.split(' ').map(parseFloat),ox=(w-rw)*(obj[0]/100),oy=(h-rh)*(obj[1]/100);
    const localOrigin=[ox+rw*originalCenter[0],oy+rh*originalCenter[1]];
    return{rw,localOrigin,origin:[bounds.left+localOrigin[0],bounds.top+localOrigin[1]],viewportWidth:innerWidth,viewportHeight:innerHeight};
  }
  function begin({immediate=false}={}){
    if(start!==null)return;
    const gallery=document.documentElement.dataset.photoLayout==='gallery';
    // Gallery enters the bright Galactic bulge above the telescope, rather
    // than the higher, darker dust lane. Smaller source spacing makes the
    // photographic push-in deeper while keeping the final three-body framing.
    originalCenter=gallery?[.465,.565]:[.49,.31];
    photoUnits=gallery?.04:.065;
    // Keep the visible image crop across the mode change. Save
    // its viewport origin so a later, invisible scroll reset cannot move stars.
    photoGeometry=measurePhoto();
    if(gallery){
      const box=photo.getBoundingClientRect();
      galleryFrame={left:box.left,top:box.top,width:box.width,height:box.height,viewportWidth:innerWidth,viewportHeight:innerHeight};
      // Leave the gallery's clipping/scrolling frame without moving any pixels.
      // The same image can now follow the three anchors across the viewport.
      $('#home').before(stage);
      Object.assign(stage.style,{position:'fixed',inset:'0',width:'100vw',height:'100svh',margin:'0',zIndex:'0'});
      Object.assign(photo.style,{position:'absolute',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
    }
    document.body.classList.remove('photo-mode');document.body.classList.add('transition-mode');
    const rect=scene.container.getBoundingClientRect();
    if(rect.top>0||rect.bottom<innerHeight){
      compactViewport={top:rect.top,bottom:innerHeight-rect.bottom};
      scene.container.style.top='0px';scene.container.style.bottom='0px';scene.resize();
    }
    start=performance.now()-(immediate?duration:0);
  }
  function update(now){
    if(start===null||finished)return;
    const p=reducedMotion?1:clamp((now-start)/duration);
    // Gallery first brings the shared three-point centre to the handoff centre.
    // Zoom then holds that centre still, including throughout the crossfade.
    const focus=galleryFrame?ease(p/.30):ease(p/.78);
    const zoom=galleryFrame?ease((p-.30)/.48):focus;
    // On phones the image first fills the screen. Only after it has faded do we
    // settle the live canvas into the space between the heading and energy plot.
    if(compactViewport){const settle=ease((p-.84)/.16);scene.container.style.top=(compactViewport.top*settle)+'px';scene.container.style.bottom=(compactViewport.bottom*settle)+'px';scene.resize();}
    if(photoGeometry.viewportWidth!==innerWidth||photoGeometry.viewportHeight!==innerHeight){
      if(galleryFrame){
        const sx=innerWidth/galleryFrame.viewportWidth,sy=innerHeight/galleryFrame.viewportHeight;
        galleryFrame={left:galleryFrame.left*sx,top:galleryFrame.top*sy,width:galleryFrame.width*sx,height:galleryFrame.height*sy,viewportWidth:innerWidth,viewportHeight:innerHeight};
        Object.assign(photo.style,{left:galleryFrame.left+'px',top:galleryFrame.top+'px',width:galleryFrame.width+'px',height:galleryFrame.height+'px'});
      }
      photoGeometry=measurePhoto();
    }
    const {rw,localOrigin,origin}=photoGeometry;
    const rect=scene.container.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
    // Gallery targets the final simulation viewport from the start, rather
    // than zooming to the temporary full-height canvas and shrinking again.
    const targetHeight=galleryFrame&&compactViewport?Math.max(1,innerHeight-compactViewport.top-compactViewport.bottom):rect.height;
    const targetY=galleryFrame&&compactViewport?compactViewport.top+targetHeight/2:cy;
    const distance=scene.baseExtent*Math.max(4.5,3.8/(rect.width/targetHeight));
    const focal=targetHeight/(2*Math.tan(scene.camera.fov*Math.PI/360)*distance),endScale=focal/(rw*photoUnits);
    const scale=1+(endScale-1)*zoom,translation=[(cx-origin[0])*focus,(targetY-origin[1])*focus];
    photo.style.transformOrigin=`${localOrigin[0]}px ${localOrigin[1]}px`;
    photo.style.transform=`translate(${translation[0]}px,${translation[1]}px) scale(${scale})`;
    const factor=rw*photoUnits*scale,center=[origin[0]+translation[0],origin[1]+translation[1]];
    const travel=ease((p-.82)/.18),look=[(cx-center[0])/factor,(center[1]-cy)/factor+scene.verticalBias*scene.baseExtent*travel,0];
    const d=rect.height/(2*Math.tan(scene.camera.fov*Math.PI/360)*factor),pitch=.1*travel;
    scene.setPresentationCamera({position:[look[0],look[1]+d*Math.sin(pitch),d*Math.cos(pitch)],target:look});
    // Keep the Galactic core visible deeper into the push-in. A/B retain their
    // earlier crossfade; C reveals the rendered stars through the enlarged core.
    const fade=galleryFrame
      ?Math.max(ease((p-.55)/.23),ease((scale-2.2)/1.2))
      :Math.max(ease((p-.26)/.36),ease((scale-1.10)/.50));
    photo.style.filter=`blur(${.8*fade}px)`;
    document.body.style.setProperty('--photo-side-opacity',String(1-fade));
    stage.style.opacity=String(1-fade);$('#space').style.opacity=String(fade);
    $('#heroCopy').style.opacity=String(1-ease(p/.2));$('#heroCopy').style.transform=`translateY(${-18*ease(p/.25)}px)`;
    $('#heroAside').style.opacity=String(1-ease(p/.2));$('#homeReadings').style.opacity=String(1-ease(p/.2));$('#photoHint').style.opacity=String(1-ease(p/.18));
    if(fade===1&&!scrollSettled){$('#home').scrollTop=0;scrollSettled=true;}
    const overlay=$('#handoffStars').getBoundingClientRect();
    stars.forEach((el,i)=>{const pos=orbit.positions[i];el.style.left=(center[0]+pos[0]*factor-overlay.left)+'px';el.style.top=(center[1]-pos[1]*factor-overlay.top)+'px';el.style.opacity=String(ease((p-.035)/.14)*(1-fade));el.style.width=el.style.height=(3+7*zoom)+'px';});
    if(p>=.83&&!released){released=true;onRelease();}
    if(p===1){
      finished=true;
      if(compactViewport){scene.container.style.top='';scene.container.style.bottom='';scene.resize();}
      // Hand over the displayed scale, not autoFrame's stale photo-mode cache.
      // Subsequent framing may adapt to real motion without a one-frame reset.
      scene.distance=d;scene.frameExtent=d/(Math.max(4.5,3.8/scene.camera.aspect)*scene.zoomFactor);scene.look.fromArray(look);
      scene.setPresentationCamera(null);
      for(const id of ['photoStage','heroCopy','heroAside','homeReadings','photoHint','handoffStars'])$('#'+id).hidden=true;
      $('#simulationUI').hidden=false;$('#space').style.opacity='1';onComplete();
    }
    return p;
  }
  return{begin,update,get released(){return released;},get active(){return start!==null&&!finished;},get progress(){return start===null?0:clamp((performance.now()-start)/duration);}};
}
