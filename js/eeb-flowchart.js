export function eebFlowchart(lang='en'){
 const zh=lang==='zh',code=zh?'zh':'en';
 const title=zh?'EEB + Taylor45：控制流程':'EEB + Taylor45: control flow';
 const alt=zh?'流程图：在已接受起点计算 Taylor 系数，试算并测量能量变化。高于上界则缩步，低于下界且不是末步则放大；同起点重试复用系数。满足区间或末步下界例外后接受，推进时间，直到积分结束。':'Flowchart: build Taylor coefficients at the accepted start, evaluate a trial and measure its energy change. Shrink above the upper bound; grow below the lower bound unless this is the final step. Retries reuse the same coefficients and starting state. Accept within the band or under the final-step lower-bound exception, advance time, and repeat until complete.';
 const note=zh?'核心流程：累计能量保护关闭。裁剪末步仍须通过上界检查；异常数值、重试次数耗尽或时间无法推进由保护逻辑处理。':'Core flow with cumulative energy protection off. A clipped final step must still pass the upper-bound check; safeguards handle invalid values, exhausted retries and failure to advance time.';
 return `<figure class="eeb-flowchart" data-eeb-flowchart aria-labelledby="eeb-flow-title"><h4 id="eeb-flow-title">${title}</h4><picture><source media="(max-width:800px)" width="320" height="1340" srcset="assets/eeb-flowchart-${code}-mobile.svg?v=20261217"><img src="assets/eeb-flowchart-${code}.svg?v=20261217" width="820" height="1100" alt="${alt}"></picture><figcaption>${note}</figcaption></figure>`;
}
