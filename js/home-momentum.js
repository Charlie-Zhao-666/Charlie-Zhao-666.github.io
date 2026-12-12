// Absolute drift stays meaningful when the initial total momentum is zero.
export function momentumReadout(momentum,initial){
  const components=[...momentum];
  return {components,magnitude:Math.hypot(...components),absoluteDrift:Math.hypot(...components.map((p,i)=>p-initial[i]))};
}
