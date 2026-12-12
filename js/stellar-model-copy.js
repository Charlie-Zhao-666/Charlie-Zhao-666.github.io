// Labels describe the equations selected by the structure controls.
const modelCopy = {
  'wd-nr': [
    ['Slow electrons', '低速电子近似'],
    ['Slow degenerate electrons give P ∝ ρ⁵ᐟ³. This low-density approximation grows less accurate as the central electron momentum approaches mₑc.', '低速简并电子给出 P ∝ ρ⁵ᐟ³。中心电子动量越接近 mₑc，低密度近似的误差越大。'],
  ],
  'wd-fermi': [
    ['Relativistic electrons', '相对论电子气'],
    ['The full zero-temperature electron gas connects slow and relativistic electrons. At high density its pressure grows more slowly with density, and the Newtonian mass approaches the Chandrasekhar limit.', '零温电子气的完整关系涵盖低速到相对论速度。高密度时压强随密度增长得更慢，牛顿模型的质量逐渐趋近钱德拉塞卡极限。'],
  ],
  'wd-ur': [
    ['Ultrarelativistic limit', '超相对论极限'],
    ['Extending P ∝ ρ⁴ᐟ³ all the way to the surface gives a formal limiting model. With Newtonian gravity its mass is independent of central density. Real surface electrons slow down.', '将 P ∝ ρ⁴ᐟ³ 一直外推到表面，可得到形式上的极限模型。在牛顿引力下，总质量与中心密度无关。真实表层的电子会变慢。'],
  ],
  'ns-nr': [
    ['Slow neutrons', '低速中子近似'],
    ['Pure, cold neutrons provide degeneracy pressure in the low-momentum approximation. The approximation loses accuracy as their Fermi momentum approaches mₙc.', '纯中子的低动量近似给出零温简并压。中子费米动量接近 mₙc 时，近似的误差增大。'],
  ],
  'ns-fermi': [
    ['Relativistic neutrons', '相对论中子气'],
    ['A cold, ideal neutron gas supplies pressure. The full gas law also covers slower particles near the surface. Extending the ultrarelativistic limit P = ε/3 to every radius would give no finite surface. Nuclear forces and charged particles are omitted.', '零温理想中子气提供压强。完整气体定律也适用于表层较慢的中子。若把超相对论极限 P = ε/3 用于全部半径，将无法得到有限半径的表面。模型忽略核力和带电粒子。'],
  ],
  'ns-npe': [
    ['Neutrons, protons & electrons', '中子、质子与电子'],
    ['Charge neutrality gives equal proton and electron number densities. Beta equilibrium sets the mixture, and the three ideal gases supply the pressure. At low density this model omits the nuclei and lattice of a real crust.', '电中性要求质子和电子的数密度相等。β 平衡决定组分，三种理想费米气的压强相加。低密度区忽略了真实中子星外壳中的原子核与晶格。'],
  ],
  'ns-fit': [
    ['Quadratic nuclear pressure fit (P ∝ ε²)', '核物质压强的二次拟合（P ∝ ε²）'],
    ['For pure neutron matter with nuclear interactions, the fit gives pressure P from total energy density ε (including rest energy). P = Kε², with K = 4.012 × 10⁻⁴ fm³/MeV and both P and ε in MeV/fm³. The fit covers a limited density range. At sufficiently high density it predicts a sound speed above the speed of light.', '对含核相互作用的纯中子物质，这个拟合由总能量密度 ε（含静能）给出压强 P。关系为 P = Kε²，其中 K = 4.012 × 10⁻⁴ fm³/MeV，P 和 ε 的单位均为 MeV/fm³。拟合只适用于有限的密度范围。外推到足够高的密度时，它会给出超过光速的声速。'],
  ],
  'ns-nuclear': [
    ['Nuclear interaction · C = 0', '核相互作用 · C = 0'],
    ['Pressure follows from the density derivative of the energy of pure neutron matter. The model uses the corrected symmetry energy with F(u) = u, where u is density divided by saturation density. Coefficients satisfy the paper’s saturation conditions at K = 400 MeV.', '由纯中子物质的能量对密度求导得到压强。采用论文勘误后的对称能，取 F(u) = u，u 是数密度与饱和数密度之比。系数按饱和条件和 K = 400 MeV 重新标定。'],
  ],
  'ns-causal': [
    ['Softened interaction · C = 0.2', '软化核相互作用 · C = 0.2'],
    ['C = 0.2 softens the high-density interaction in pure neutron matter. The corrected symmetry energy uses F(u) = u, with u the number density in saturation units. Coefficients satisfy the saturation conditions at K = 363.2 MeV. Check the maximum sound speed against c.', 'C = 0.2 软化了纯中子物质的高密度核相互作用。采用论文勘误后的对称能，取 F(u) = u，u 表示以饱和数密度为单位的数密度。系数按饱和条件和 K = 363.2 MeV 重新标定。可用全星最大声速检查是否越过光速。'],
  ],
};

export function stellarModelText(modelId, language, description=false) {
  return modelCopy[modelId][description ? 1 : 0][language === 'zh' ? 1 : 0];
}
