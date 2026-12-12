import {albumCover} from './media-library.js?v=20261112entry';

const EXPERIENCES = {
  tsinghua: {
    en: {
      title: 'Tsinghua University', date: 'May 2024 · One month', role: 'Research assistant internship', organisation: 'Department of Mechanical Engineering',
      summary: 'Geometric error compensation for the spatial positioning of five-axis machining centres.',
      introduction: 'I spent one month as a research assistant intern in the Department of Mechanical Engineering at Tsinghua University.',
      work: 'I worked with a graduate student on a five-axis machining-centre project. He established the error-transfer matrices; I helped recalculate and check some of his calculations. This gave me a practical introduction to how errors along the machine axes propagate into positioning errors.',
      action: 'View my Tsinghua internship experience',
    },
    zh: {
      title: '清华大学', date: '2024 年 5 月 · 一个月', role: '研究助理实习', organisation: '机械工程系',
      summary: '参与五轴加工中心空间定位的几何误差补偿模型相关工作。',
      introduction: '我在清华大学机械工程系进行了为期一个月的研究助理实习。',
      work: '我跟随一位研究生参与五轴加工中心项目。误差传递矩阵由他建立，我协助复算和核对其中的计算。通过这些具体计算，我初步理解了机床各轴上的误差怎样传递到最终的加工位置。',
      action: '查看清华大学实习经历',
    },
  },
  hkc: {
    en: {
      title: 'HKC · Shenzhen', date: 'June 2026 · About one month', role: 'R&D internship', organisation: 'HKC Corporation Limited · Research & Development',
      summary: 'Assembly work on a 136-inch field-sequential display prototype.',
      introduction: 'In HKC’s R&D department in Shenzhen, I helped advance the assembly of a 136-inch field-sequential display prototype.',
      work: 'My work involved practical support during prototype assembly:',
      tasks: ['Assisting with prototype assembly and testing, including electronic-component soldering and parts finishing.', 'Designing some components using Pro/ENGINEER (Pro/E).', 'When a support surface was too low, I proposed building it up with filler or a hard-setting adhesive, then sanding it level. The team adopted the approach and completed the assembly before the next day’s visit.'],
      action: 'View my HKC internship experience',
    },
    zh: {
      title: '深圳惠科', date: '2026 年 6 月 · 约一个月', role: '研发部实习', organisation: 'HKC Corporation Limited · 研发部',
      summary: '协助推进 136 英寸场序显示技术原型机的组装。',
      introduction: '在深圳惠科研发部实习期间，我协助推进了 136 英寸场序显示技术原型机的组装工作。',
      work: '我参与的具体工作包括：',
      tasks: ['参与原型机组装与测试，包括电子元件焊接和零件打磨。', '使用 Pro/ENGINEER（Pro/E）设计部分零件。', '发现支撑面偏低、屏幕装好后不平时，我提出用补土或固化后较硬的胶填高，再打磨找平。团队采用了这一办法，并共同赶在次日来访前完成组装。'],
      action: '查看深圳惠科实习经历',
    },
  },
};

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';

export function internshipCards(lang = 'en') {
  const language = lang === 'zh' ? 'zh' : 'en';
  return `<div class="internship-group"><div class="internship-list">${Object.entries(EXPERIENCES).map(([kind, languages]) => {
    const d = languages[language];
    return `<section class="internship-entry" aria-labelledby="internship-${kind}-title"><p class="internship-date">${escape(d.date)}</p><h3 id="internship-${kind}-title">${escape(d.title)}</h3><p class="internship-role">${escape(d.role)}</p><p class="internship-summary">${escape(d.summary)}</p><button type="button" class="internship-link" data-media="${kind}" aria-label="${escape(d.action)}"><span>${language === 'zh' ? '查看实习经历' : 'View the experience'}</span>${arrow}</button></section>`;
  }).join('')}</div></div>`;
}

export function internshipDetail(kind, lang = 'en') {
  if (!Object.prototype.hasOwnProperty.call(EXPERIENCES, kind)) return null;
  const language = lang === 'zh' ? 'zh' : 'en', d = EXPERIENCES[kind][language];
  return `<article class="internship-detail"><header class="internship-detail-heading"><p class="internship-date">${escape(d.date)}</p><h3>${escape(d.title)}</h3><p class="internship-organisation">${escape(d.organisation)}</p></header><div class="internship-detail-layout"><div class="internship-detail-copy"><p class="internship-detail-role">${escape(d.role)}</p><p>${escape(d.introduction)}</p><p>${escape(d.work)}</p>${d.tasks ? `<ul>${d.tasks.map(task => `<li>${escape(task)}</li>`).join('')}</ul>` : ''}</div><figure class="internship-figure">${albumCover(kind,language,'chapter-album-cover',true)}<figcaption>${language==='zh'?'点击照片，查看完整实习相簿。':'Select the photograph to explore the internship album.'}</figcaption></figure></div></article>`;
}
