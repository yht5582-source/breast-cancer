// node tests.cjs — tests the engine block (/*ENGINE-START*/…/*ENGINE-END*/) in index.html
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const src = html.slice(html.indexOf('/*ENGINE-START*/'), html.indexOf('/*ENGINE-END*/'));
const BC = new Function('module', src + '\nreturn BC;')({});
let n = 0;
const t = (name, fn) => { fn(); n++; };

// classify
t('HR+/HER2-', () => { const r = BC.classify({ er: 85, pr: 60, ihc: 0, ish: 'unknown' }); assert.equal(r.key, 'hr'); assert.ok(r.nhi30); });
t('IHC 3+ is HER2+', () => assert.equal(BC.classify({ er: 0, pr: 0, ihc: 3 }).key, 'her2'));
t('IHC 2+ ISH unknown pending', () => { const r = BC.classify({ er: 50, pr: 0, ihc: 2, ish: 'unknown' }); assert.ok(!r.ok && r.pending); });
t('IHC 2+ ISH pos HER2+', () => assert.equal(BC.classify({ er: 50, pr: 0, ihc: 2, ish: 'pos' }).key, 'her2'));
t('IHC 2+ ISH neg HER2-low', () => { const r = BC.classify({ er: 0, pr: 0, ihc: 2, ish: 'neg' }); assert.equal(r.key, 'tnbc'); assert.ok(r.her2low); });
t('IHC 1+ ignores ISH pos', () => assert.equal(BC.classify({ er: 0, pr: 0, ihc: 1, ish: 'pos' }).key, 'tnbc'));
t('empty ER rejected', () => assert.ok(!BC.classify({ er: '', pr: 5, ihc: 0 }).ok));
t('ER >100 rejected', () => assert.ok(!BC.classify({ er: 120, pr: 5, ihc: 0 }).ok));
t('ER-low flagged, TNBC-like note', () => { const r = BC.classify({ er: 5, pr: 0, ihc: 0 }); assert.ok(r.erLow); assert.equal(r.key, 'hr'); assert.ok(r.notes.some(s => s.includes('TNBC'))); assert.ok(!r.nhi30); });
t('ER 10 is ER-low; ER 11 not', () => { assert.ok(BC.classify({ er: 10, pr: 0, ihc: 0 }).erLow); assert.ok(!BC.classify({ er: 11, pr: 0, ihc: 0 }).erLow); });
t('>30% threshold strict', () => { assert.ok(!BC.classify({ er: 30, pr: 30, ihc: 0 }).nhi30); assert.ok(BC.classify({ er: 0, pr: 31, ihc: 0 }).nhi30); });
t('HER2-low HR+ not T-DXd NHI', () => assert.ok(BC.classify({ er: 90, pr: 0, ihc: 1 }).nhi.some(s => s.includes('不符'))));
t('HER2-low HR- T-DXd NHI possible', () => assert.ok(BC.classify({ er: 0, pr: 0, ihc: 1 }).nhi.some(s => s.includes('9.115-2') && !s.includes('不符'))));

// options + plans
t('meta options are lines', () => assert.deepEqual(BC.options('meta').risk.map(r => r[0]), ['first', 'post', 'later']));
t('early has no crisis/brain', () => assert.ok(!BC.options('early').special.some(s => ['crisis', 'brain'].includes(s[0]))));
for (const setting of ['early', 'meta']) for (const subtype of ['hr', 'her2', 'tnbc']) for (const [risk] of BC.options(setting).risk) for (const [special] of BC.options(setting).special)
  t(`plan ${setting}/${subtype}/${risk}/${special}`, () => { const p = BC.plan({ setting, subtype, risk, special }); assert.ok(p.intl.length && p.tw.length); });
t('stale risk falls back', () => assert.ok(BC.plan({ setting: 'meta', subtype: 'hr', risk: 'pcr', special: 'none' }).intl.length));
t('TNBC pCR: NHI no adjuvant pembro', () => assert.ok(BC.plan({ setting: 'early', subtype: 'tnbc', risk: 'pcr', special: 'none' }).tw.join().includes('non-pCR')));
t('early olaparib not listed', () => assert.ok(BC.plan({ setting: 'early', subtype: 'hr', risk: 'high', special: 'brca' }).tw.join().includes('自費')));
t('meta TNBC pembro not listed', () => assert.ok(BC.plan({ setting: 'meta', subtype: 'tnbc', risk: 'first', special: 'none' }).tw.join().includes('不在 9.69')));
t('meta HR+ PARP not covered', () => assert.ok(BC.plan({ setting: 'meta', subtype: 'hr', risk: 'post', special: 'brca' }).tw.join().includes('HR+/HER2− gBRCA 不給付')));
t('CKD: ICI eGFR rule', () => assert.ok(BC.plan({ setting: 'early', subtype: 'tnbc', risk: 'high', special: 'ckd' }).tw.join().includes('eGFR >60')));

// abemaciclib 9.107
const ab = o => BC.abema({ er: 90, pr: 50, her2neg: true, paln: 5, size: 3.6, grade: '2', chemoRT: true, etWeeks: 4, months: 6, ...o });
t('abema eligible pALN>=4', () => assert.equal(ab().status, 'ok'));
t('abema ER/PR <=30 fails', () => assert.equal(ab({ er: 10, pr: 0 }).status, 'no'));
t('abema pALN 2 + G2 + 3cm fails', () => assert.equal(ab({ paln: 2 }).status, 'no'));
t('abema pALN 2 + G3 ok', () => assert.equal(ab({ paln: 2, grade: '3' }).status, 'ok'));
t('abema pALN 2 + 5cm ok', () => assert.equal(ab({ paln: 2, size: 5 }).status, 'ok'));
t('abema N0 fails', () => assert.equal(ab({ paln: 0 }).status, 'no'));
t('abema ET 13 wk fails', () => assert.equal(ab({ etWeeks: 13 }).status, 'no'));
t('abema 17 mo fails', () => assert.equal(ab({ months: 17 }).status, 'no'));
t('abema 16 mo ok', () => assert.equal(ab({ months: 16 }).status, 'ok'));
t('abema no chemoRT fails', () => assert.equal(ab({ chemoRT: false }).status, 'no'));
t('abema HER2+ fails', () => assert.equal(ab({ her2neg: false }).status, 'no'));
t('abema missing months -> na', () => assert.equal(ab({ months: '' }).status, 'na'));

// T-DM1 9.87
const td = o => BC.tdm1({ chemo: 6, taxane: 4, trast: 6, residual: true, nodes: 1, er: 10, size: 3, weeks: 4, lvef: 63, hf: false, ...o });
t('tdm1 eligible N+', () => assert.equal(td().status, 'ok'));
t('tdm1 5 chemo fails', () => assert.equal(td({ chemo: 5 }).status, 'no'));
t('tdm1 2 taxane fails', () => assert.equal(td({ taxane: 2 }).status, 'no'));
t('tdm1 2 trastuzumab fails', () => assert.equal(td({ trast: 2 }).status, 'no'));
t('tdm1 pCR fails', () => assert.equal(td({ residual: false }).status, 'no'));
t('tdm1 N0 ER+ fails', () => assert.equal(td({ nodes: 0, er: 10 }).status, 'no'));
t('tdm1 N0 ER- 2cm fails', () => assert.equal(td({ nodes: 0, er: 0, size: 2 }).status, 'no'));
t('tdm1 N0 ER- 2.5cm ok', () => assert.equal(td({ nodes: 0, er: 0, size: 2.5 }).status, 'ok'));
t('tdm1 13 wk fails', () => assert.equal(td({ weeks: 13 }).status, 'no'));
t('tdm1 LVEF 44 fails', () => assert.equal(td({ lvef: 44 }).status, 'no'));
t('tdm1 LVEF 45 ok', () => assert.equal(td({ lvef: 45 }).status, 'ok'));
t('tdm1 HF fails', () => assert.equal(td({ hf: true }).status, 'no'));

// mind map: leaves restate rules on this page
const mapSrc = html.slice(html.indexOf('/*MAP-START*/'), html.indexOf('/*MAP-END*/'));
const MAP = new Function(mapSrc + '\nreturn BC_MAP;')();
const leaf = (side, title, k, n) => { const b = MAP[side].find(x => x.t === title); assert.ok(b, title); const l = b.l.find(x => x.k === k && (!n || x.n === n)); assert.ok(l, k); return l.x; };
const planText = (setting, subtype, risk, special = 'none') => { const p = BC.plan({ setting, subtype, risk, special }); return p.intl.concat(p.tw).join('\n'); };
t('map shape', () => {
  assert.equal(MAP.dx.length, 5); assert.equal(MAP.tx.length, 8);
  [...MAP.dx, ...MAP.tx].forEach(b => { assert.ok(b.t && b.s, b.t); assert.ok(b.l.length >= 2, b.t); b.l.forEach(x => { assert.ok(x.k && x.x, b.t); assert.ok(x.n === undefined || x.n === 'i' || x.n === 't', x.k); }); });
});
t('map has tab, panel and targets', () => ['data-tab="map"', 'id="map"', 'id="mmWrap"', 'id="mmDx"', 'id="mmTx"', 'id="mmCenter"', 'id="mmLinks"', 'id="mmOpen"', 'id="mmClose"'].forEach(s => assert.equal(html.split(s).length, 2, s)));
t('map cites only verified clauses', () => {
  const verified = html.match(/本頁核對條號：([^<]*)/)[1];
  const codes = JSON.stringify(MAP).match(/9\.\d+(\.\d+)?/g);
  assert.ok(codes.length > 10);
  codes.forEach(c => assert.ok(new RegExp(c.replace('.', '\\.') + '(、|$)').test(verified), c));
});
t('map subtype definitions match classify', () => {
  assert.ok(leaf('dx', '分子亞型', 'HER2+').includes('IHC 3+ 或 2+/ISH 陽性'));
  assert.equal(BC.classify({ er: 0, pr: 0, ihc: 2, ish: 'pos' }).key, 'her2');
  assert.ok(leaf('dx', '分子亞型', 'HR+/HER2−').includes('≥1%'));
  assert.equal(BC.classify({ er: 1, pr: 0, ihc: 0 }).key, 'hr');
  assert.ok(leaf('dx', '分子亞型', 'TNBC').includes('<1%'));
  assert.equal(BC.classify({ er: 0.5, pr: 0.5, ihc: 0 }).key, 'tnbc');
  assert.ok(leaf('dx', '分子亞型', 'ER-low').includes('1–10%'));
  assert.ok(BC.classify({ er: 10, pr: 0, ihc: 0 }).erLow);
  assert.ok(leaf('dx', '分子亞型', 'HER2-low').includes('2+/ISH−'));
  assert.ok(BC.classify({ er: 0, pr: 0, ihc: 2, ish: 'neg' }).her2low);
  assert.ok(leaf('dx', '分子亞型', '門檻差異', 't').includes('>30%'));
  assert.ok(!BC.classify({ er: 30, pr: 30, ihc: 0 }).nhi30);
  assert.ok(leaf('dx', '病理報告', 'IHC 2+').includes('ISH'));
  assert.ok(BC.classify({ er: 50, pr: 0, ihc: 2, ish: 'unknown' }).pending);
});
t('map 9.107 matches abema()', () => {
  const x = leaf('tx', '早期 HR+/HER2−', '9.107 Abemaciclib', 't');
  ['ER 或 PR >30%', 'pALN ≥4', 'pALN 1–3', '≥5 cm', 'Grade 3', '≤12 週', '16 個月'].forEach(s => assert.ok(x.includes(s), s));
  assert.equal(ab({ er: 30, pr: 30 }).status, 'no'); assert.equal(ab({ paln: 4 }).status, 'ok'); assert.equal(ab({ paln: 1, size: 5 }).status, 'ok'); assert.equal(ab({ paln: 1, grade: '3' }).status, 'ok');
  assert.equal(ab({ etWeeks: 12 }).status, 'ok'); assert.equal(ab({ months: 16 }).status, 'ok');
});
t('map 9.87 matches tdm1()', () => {
  const x = leaf('tx', '早期 HER2+', '9.87 T-DM1', 't');
  ['≥6 療程化療', '≥3 taxane', '≥3 療程 trastuzumab', 'N0 + ER− + 腫瘤 >2 cm', '12 週', 'LVEF ≥45%'].forEach(s => assert.ok(x.includes(s), s));
  assert.equal(td({ chemo: 6, taxane: 3, trast: 3, weeks: 12, lvef: 45 }).status, 'ok');
});
t('map treatment leaves match plan()', () => {
  const has = (leafText, phrase, plan) => { assert.ok(leafText.includes(phrase), 'leaf: ' + phrase); assert.ok(plan.includes(phrase), 'plan: ' + phrase); };
  has(leaf('tx', '早期 TNBC', '9.69(7)', 't'), 'cT1c N1–2 或 T2–4 N0–2', planText('early', 'tnbc', 'high'));
  has(leaf('tx', '早期 TNBC', '共同條件', 't'), 'Cr <1.5 且 eGFR >60', planText('early', 'tnbc', 'high'));
  assert.ok(planText('early', 'tnbc', 'pcr').includes('pCR 者術後部分不給付')); assert.ok(leaf('tx', '早期 TNBC', '與國際不同', 't').includes('pCR 者術後 pembrolizumab 不給付'));
  has(leaf('tx', '早期 TNBC', '高風險', 'i'), '不論 pCR', planText('early', 'tnbc', 'high'));
  has(leaf('tx', '早期 HER2+', 'cT1a–b N0', 'i'), 'weekly paclitaxel ×12', planText('early', 'her2', 'low'));
  has(leaf('tx', '早期 HER2+', '術後', 'i'), 'T-DM1 14 療程', planText('early', 'her2', 'residual'));
  has(leaf('tx', '轉移 HR+/HER2−', '9.72 CDK4/6', 't'), '終生合計 24 個月', planText('meta', 'hr', 'first'));
  has(leaf('tx', '轉移 HR+/HER2−', '內分泌抗性', 'i'), '12 個月內復發', planText('meta', 'hr', 'first'));
  has(leaf('tx', '轉移 HR+/HER2−', '9.129／9.135', 't'), 'CDK4/6 後惡化', planText('meta', 'hr', 'post'));
  has(leaf('tx', '轉移 HER2+', '擇一', 't'), 'T-DXd、T-DM1、lapatinib 僅能擇一', planText('meta', 'her2', 'post'));
  assert.ok(leaf('tx', '轉移 HER2+', '9.115-1／9.87-2', 't').includes('T-DM1 ≤13 療程')); assert.ok(planText('meta', 'her2', 'post').includes('上限 13 療程'));
  has(leaf('tx', '轉移 TNBC', '第一線', 'i'), 'CPS ≥10', planText('meta', 'tnbc', 'first'));
  has(leaf('tx', '轉移 TNBC', '9.106-1', 't'), '≥2 次全身治療無效', planText('meta', 'tnbc', 'post'));
  has(leaf('tx', '轉移 TNBC', '9.115-2', 't'), 'ER、PR 皆陰性', planText('meta', 'tnbc', 'post'));
  has(leaf('tx', '特殊狀況', 'CKD／透析', 't'), 'Cr <1.5 且 eGFR >60', planText('early', 'tnbc', 'high', 'ckd'));
  has(leaf('tx', '特殊狀況', 'CKD／透析', 'i'), 'CrCl <30 禁用', planText('meta', 'tnbc', 'first', 'ckd'));
});
t('map not-listed leaves stay not listed', () => {
  assert.ok(leaf('tx', '轉移 TNBC', '未列', 't').includes('pembrolizumab')); assert.ok(planText('meta', 'tnbc', 'first').includes('不在 9.69'));
  assert.ok(leaf('tx', '轉移 HER2+', '未列', 't').includes('T-DXd 第一線')); assert.ok(planText('meta', 'her2', 'first').includes('T-DXd 第一線未列'));
  assert.ok(leaf('tx', '早期 HR+/HER2−', '未列', 't').includes('olaparib')); assert.ok(planText('early', 'hr', 'high').includes('早期術後輔助未列'));
  assert.ok(leaf('tx', '早期 HER2+', '未列', 't').includes('Neratinib')); assert.ok(planText('early', 'her2', 'residual').includes('Neratinib 第九節未列'));
});

console.log(`ok — ${n} tests passed`);
