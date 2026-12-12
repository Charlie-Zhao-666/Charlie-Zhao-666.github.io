const step = (id, target, kind, en, zh, why, reason) => ({
  id, target, action:id, unlock:[id], title:{en,zh}, cue:{kind,en,zh},
  body:{en:why,zh:reason}
});

export const massGroups = {
  section:'.cm-cut-buttons', ns:'.cm-slider-block',
  flow:'.bh-flow-control', tilt:'.bh-tilt-control', distance:'.bh-distance-control',
  sky:'.bh-source-control:not(.bh-distance-control)',
  other:['.wd-mode-switch','.cm-shortcuts',
    '.cm-density-controls','.cm-model','.bh-offer','.bh-actions',
    '.bh-check:not(.bh-flow-control)','.bh-model']
};
export const massSteps = [
  step('section','.cm-cut-buttons','tap','Change the white dwarf cut','切换白矮星剖面','Expose the interior to see how density varies with radius.','剖面显示密度怎样随半径变化。'),
  step('ns','.cm-mass','slide','Drag right to form a neutron star','向右拖动质量滑块，形成中子星','Cross the first mass marker and watch the white dwarf collapse.','越过第一个质量标记，观察白矮星坍缩成中子星。'),
  step('bh','.cm-mass','slide','Drag farther to form a black hole','继续向右拖动，形成黑洞','Cross the second mass marker to see the neutron star collapse.','越过第二个质量标记，观察中子星坍缩成黑洞。'),
  step('move','.bh-image','drag','Drag the black hole','拖动黑洞','Watch the grid bend as the hole moves. Arrow keys also move it.','观察网格随黑洞移动而弯曲。方向键也可以移动。'),
  step('distance','.bh-image','wheel','Scroll to zoom','在观测图上滚动滚轮','Scroll over the image to move the camera. You can also use the distance slider.','在图上滚动滚轮拉近或拉远，也可以拖动相机距离滑块。'),
  step('flow','.bh-flow-control','tap','Toggle disk flow','开关亮纹流动','Follow a bright patch along the disk. Inner material orbits faster. Toggle again to compare.','沿盘面追踪一段亮纹。内圈转得更快，再点一次可比较动静效果。'),
  step('tilt','.bh-tilt','slide','Tilt the disk','拖动吸积盘倾角','Compare the near-side band with the lensed image of the far side.','比较近侧亮带和远侧光线绕过黑洞后形成的弧。'),
  step('sky','.bh-bg','select','Choose the photograph','切换到星空照片','Use the Milky Way as a reference for bending light.','用银河纹理辨认光线弯曲的位置。'),

];
