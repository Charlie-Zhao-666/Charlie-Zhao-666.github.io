const papers=[
  {
    "author": "Cody, A. M., et al.",
    "year": 2014,
    "title": "CSI 2264: Simultaneous Optical and Infrared Light Curves of Young Disk-bearing Stars in NGC 2264 with CoRoT and Spitzer — Evidence for Multiple Origins of Variability",
    "journal": "The Astronomical Journal, 147, 82",
    "doi": "10.1088/0004-6256/147/4/82",
    "en": "Light-curve morphology and the physical origins of optical and infrared variability.",
    "zh": "光变形态分类，以及光学、红外变化的不同物理来源。"
  },
  {
    "author": "McGinnis, P. T., et al.",
    "year": 2015,
    "title": "CSI 2264: Probing the inner disks of AA Tau-like systems in NGC 2264",
    "journal": "Astronomy & Astrophysics, 577, A11",
    "doi": "10.1051/0004-6361/201425475",
    "en": "AA Tau-like variability, inner-disk occultation and accretion states.",
    "zh": "AA Tau 型光变、内盘遮挡，以及稳定与不稳定吸积状态。"
  },
  {
    "author": "Sousa, A. P., et al.",
    "year": 2016,
    "title": "CSI 2264: Accretion process in classical T Tauri stars in the young cluster NGC 2264",
    "journal": "Astronomy & Astrophysics, 586, A47",
    "doi": "10.1051/0004-6361/201526599",
    "en": "Links between light curves, accretion diagnostics and disk properties.",
    "zh": "光变形态与吸积诊断、盘性质及跨年份变化的联系。"
  },
  {
    "author": "Park, W., et al.",
    "year": 2021,
    "title": "Quantifying Variability of Young Stellar Objects in the Mid-infrared Over 6 Years with the Near-Earth Object Wide-field Infrared Survey Explorer",
    "journal": "The Astrophysical Journal, 920, 132",
    "doi": "10.3847/1538-4357/ac1745",
    "en": "Long-term NEOWISE mid-infrared variability and colour changes.",
    "zh": "NEOWISE 长期中红外光变分类，以及亮度和颜色变化的物理解释。"
  },
  {
    "author": "Zhang, J.-Y., et al.",
    "year": 2023,
    "title": "A Catalog of Young Stellar Objects from the LAMOST and ZTF Surveys",
    "journal": "The Astrophysical Journal Supplement Series, 267, 7",
    "doi": "10.3847/1538-4365/acd84b",
    "en": "YSO candidate identification, imbalanced classification and survey cross-matching.",
    "zh": "通过不平衡机器学习分类、巡天交叉匹配和光谱特征识别 YSO 候选体。"
  },
  {
    "author": "Zhang, J.-Y., et al.",
    "year": 2024,
    "title": "Young stellar objects from the LAMOST and ZTF surveys: Physical properties, classification, and light curve analysis",
    "journal": "Astronomy & Astrophysics, 686, A269",
    "doi": "10.1051/0004-6361/202349114",
    "en": "Q/M variability metrics, physical parameters and colour–magnitude behaviour.",
    "zh": "Q、M 光变分类指标、物理参数估计，以及颜色—星等变化与消光、吸积的联系。"
  },
  {
    "author": "Fan, Z., et al.",
    "year": 2023,
    "title": "The Stellar Abundances and Galactic Evolution Survey (SAGES). I. General Description and the First Data Release (DR1)",
    "journal": "The Astrophysical Journal Supplement Series, 268, 9",
    "doi": "10.3847/1538-4365/ace04a",
    "en": "Survey goals, photometric system, calibration and DR1 data quality.",
    "zh": "SAGES 的科学目标、测光系统、首批星表、定标和数据质量。"
  },
  {
    "author": "Zhang, Q., et al.",
    "year": 2026,
    "title": "The Stellar Abundances and Galactic Evolution Survey (SAGES). V. The First Data Release of the DDO51 Band",
    "journal": "arXiv:2605.08770v1",
    "url": "https://arxiv.org/abs/2605.08770v1",
    "en": "The supplied preprint: DDO51 photometry, calibration and surface-gravity sensitivity.",
    "zh": "阅读版本为所提供的预印本：DDO51 测光、定标、表面重力敏感性，以及矮星与巨星的区分。"
  }
];
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function naocReading(lang='en'){
 const zh=lang==='zh';
 const list=items=>'<ol>'+items.map(p=>'<li><a href="'+escape(p.url||'https://doi.org/'+p.doi)+'" target="_blank" rel="noopener noreferrer">'+escape(p.title)+'</a><p class="naoc-paper-meta">'+escape(p.author+' ('+p.year+'). '+p.journal)+'</p><p class="naoc-paper-focus">'+escape((zh?'阅读重点：':'Reading focus: ')+(zh?p.zh:p.en))+'</p></li>').join('')+'</ol>';
 return '<section class="naoc-reading"><h3>'+(zh?'我已阅读的论文':'Papers I have read')+'</h3><p class="detail">'+(zh?'6 篇 YSO 光变与候选体识别论文，另有 2 篇 SAGES 巡天数据论文。':'Six papers on YSO variability and candidate identification, plus two on SAGES survey data.')+'</p><h4>'+(zh?'YSO 光变与候选体识别':'YSO variability and candidate identification')+'</h4>'+list(papers.slice(0,6))+'<h4>'+(zh?'SAGES 巡天与数据':'SAGES survey and data')+'</h4>'+list(papers.slice(6))+'</section>';
}
