export const WHITE_DWARF_TUTORIAL_GROUPS = {
  view:{selectors:'.wd-scene',mode:'inert'},
  viewControls:['.wd-reset','.wd-colour-key'],
  shell:['.wd-shell-control','.wd-shell-heading','.wd-shell-values','.wd-stage-hint'],
  density:['.wd-density-control','.wd-presets'],
  profile:'.wd-profile-panel', sequence:'.wd-sequence-panel',
  physics:'.wd-physics', gravityLaw:'.wd-gravity-row', family:'.wd-family-row',
  materialOptions:['.wd-composition-row','.wd-lambda-row','.wd-lambda-note'],
  model:['.wd-model','.wd-scope','.wd-intro'],
};

const copy=(en,zh)=>({en,zh});
const cue=(kind,en,zh)=>({kind,en,zh});
export const WHITE_DWARF_TUTORIAL_STEPS = [
  {
    id:'intro', title:copy('Start at the centre','从星体中心看起'),
    body:copy('Gravity pulls inward. Pressure decreases outward, so the net pressure force on a shell points outward. The bright centre of this white dwarf is its densest region.','引力向内。内侧压强高于外侧，让壳层受到向外的净压力。白矮星最亮的中心也最致密。'),
    unlock:[], target:'.wd-scene', cue:cue('inspect','Look at the bright centre','观察明亮的中心'),
  },{
    id:'view', title:copy('Turn the cutaway','转动星体剖面'),
    body:copy('Drag the star sideways and watch its cut face turn. The mass and radius stay fixed. The arrow keys also rotate the view.','在星体上左右拖动，观察剖面转向。质量与半径保持不变。方向键也可旋转。'),
    unlock:['view','viewControls'], target:'.wd-scene', action:'rotate-view', cue:cue('drag','Drag across the star','在星体上左右拖'),
  },{
    id:'shell', title:copy('Move the gold shell','移动金色壳层'),
    body:copy('Slide toward the surface. Read the density at the ring and the mass enclosed inside it. r/R is the distance from the centre divided by the stellar radius.','向表面移动滑块，读取金环处的密度和环内的包围质量。r/R 是距中心的距离除以整颗星的半径。'),
    unlock:['shell'], target:'.wd-radius', action:'inspect-shell', cue:cue('slide','Move the radius slider','拖动壳层半径滑块'),
  },{
    id:'density', title:copy('Build a denser white dwarf','计算一颗中心更致密的白矮星'),
    body:copy('Move the central-density slider right. With slow electrons, fixed composition and Newtonian gravity, a denser centre gives a smaller radius and greater mass.','将中心密度滑块向右移动。在低速电子、固定组分和牛顿引力条件下，中心越密，平衡星体的半径越小、质量越大。'),
    unlock:['density'], target:'.wd-central', action:'change-density', cue:cue('slide','Slide the central density','拖动中心密度滑块'),
  },{
    id:'profile-field', title:copy('Choose what the curve measures','选择要读取的剖面量'),
    body:copy('Choose pressure or enclosed mass. The vertical axis shows the quantity and its unit. The horizontal axis runs from the centre (0) to the surface (1). Both axes are linear.','选择压强或包围质量。纵轴标明了物理量与单位，横轴从中心（0）到表面（1），两轴均为线性刻度。'),
    unlock:['profile'], target:'.wd-field', action:'choose-field', cue:cue('select','Choose another quantity','展开菜单并换一个量'),
  },{
    id:'profile-shell', title:copy('Drag the line along the curve','沿曲线拖动指示线'),
    body:copy('Hover over the plot to read r/R, kilometres and the curve value. Press and drag sideways. The gold line, cutaway ring and shell values move together while you hold. ← and → also work.','悬停可读出 r/R、实际半径和曲线纵值。按住并水平拖动，金线、剖面圆环和壳层读数会在拖动时同步更新。也可按 ← 和 →。'),
    unlock:[], target:'.wd-profile', action:'inspect-profile', cue:cue('drag','Hold and drag across the plot','按住图表并横向拖动'),
  },{
    id:'sequence', title:copy('Select an entire star','选择一颗模型星'),
    body:copy('Hover to preview the mass and radius of a point. Drag along the curve or tap another point. The gold point, cutaway and central density update together. Each point is a separate star with the same pressure and gravity laws and a different central density. You can also use ← and →.','悬停可预览一个点的质量与半径。沿曲线拖动或点选另一点，金色模型点、星体剖面与中心密度会同步更新。每个点代表独立的一颗星，压强和引力定律相同，中心密度不同。也可按 ← 和 → 切换。'),
    unlock:['sequence'], target:'.wd-sequence', action:'choose-model', cue:cue('drag','Drag along the curve or tap a point','沿曲线拖动或点选模型'),
  },{
    id:'eos', title:copy('Change how electrons supply pressure','改变电子提供压强的方式'),
    body:copy('Choose relativistic electrons. The pressure law uses the full momentum–energy relation. At the same central momentum, compare the mass and radius before and after the change.','选择“相对论电子气”。压强计算会使用完整的动量—能量关系。在相同中心动量下，可比较切换前后的质量和半径。'),
    unlock:['physics'], target:'.wd-eos', action:'choose-eos', cue:cue('select','Choose relativistic electrons','选择相对论电子气'),
  },{
    id:'gravity', title:copy('Change the law of gravity','更换静力平衡方程'),
    body:copy('Switch gravity. General relativity (TOV) includes the energy density, pressure and curvature of spacetime. At low white-dwarf densities the changes can be tiny.','更换引力选项。广义相对论（TOV）计入能量密度、压强和时空曲率。在低密度白矮星中，数值变化可能很小。'),
    unlock:['gravityLaw'], target:'.wd-gravity', action:'choose-gravity', cue:cue('select','Switch the gravity law','切换引力模型'),
  },{
    id:'family', title:copy('Build a neutron star','计算一颗中子星'),
    body:copy('Choose neutron star. Start with a cold neutron gas, then explore protons and electrons in beta equilibrium or nuclear interactions. The central control now sets baryon number density.','选择“中子星”。从冷中子气出发，可探索 β 平衡的中子、质子和电子，或加入核相互作用。中心滑块现在调节重子数密度。'),
    unlock:['family'], target:'.wd-family', action:'choose-family', cue:cue('select','Choose a neutron star','选择中子星'),
  },{
    id:'model', title:copy('Check the physical assumptions','查看所用的物理假设'),
    body:copy('Open the calculation details. Read the selected matter and gravity laws and compare the maximum sound speed with the speed of light. The links lead to the paper and its erratum.','展开计算说明，查看当前物态方程和引力模型，并比较全星最大声速与光速。文末可打开论文和勘误。'),
    unlock:['model','materialOptions'], target:'.wd-model summary', action:'open-model', cue:cue('tap','Open calculation details','点开模型与计算方式'),
  },{
    id:'complete', title:copy('Try a controlled comparison','试着只改变一个条件'),
    body:copy('Keep central density fixed and switch between a free neutron gas and interacting matter. Predict which gives a larger radius, then check both readouts.','固定中心参数，把自由中子气切换为含核相互作用的物质。先预测哪一种半径更大，再查看两组读数。'),
    unlock:[], target:'.wd-eos', cue:cue('inspect','Compare the model choices','观察可比较的物态方程'),
  },
];
const actions={view:'rotate-view',shell:'inspect-shell',density:'change-density',field:'choose-field',profile:'inspect-profile',sequence:'choose-model',model:'open-model',eos:'choose-eos',gravity:'choose-gravity',family:'choose-family'};
export function whiteDwarfActionToken(source,before,after) {
  if(!actions[source] || Object.is(before,after)) return null;
  if(typeof before==='number' && (!Number.isFinite(before) || !Number.isFinite(after))) return null;
  if(source==='model' && after!==true) return null;
  return actions[source];
}
