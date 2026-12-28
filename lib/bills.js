// v332: 부동산·세법 법안 진행 단계(열린국회정보 TVBPMBILL11). 순수 함수만, 다른 lib를 import하지 않는다.
// 법 이름으로만 찾으므로 소득세법·지방세법에는 부동산과 무관한 법안도 섞인다(화면에 안내).
export const LAWS = [
  { id: 'dojeong', q: '도시 및 주거환경정비법', short: '도시정비법', group: '정비' },
  { id: 'small', q: '빈집 및 소규모주택 정비에 관한 특례법', short: '소규모정비법', group: '정비' },
  { id: 'newtown', q: '노후계획도시 정비 및 지원에 관한 특별법', short: '노후계획도시법', group: '정비' },
  { id: 'excess', q: '재건축초과이익 환수에 관한 법률', short: '재초환법', group: '정비' },
  { id: 'renewal', q: '도시재정비 촉진을 위한 특별법', short: '도시재정비법', group: '정비' },
  { id: 'report', q: '부동산 거래신고 등에 관한 법률', short: '거래신고법(토허)', group: '거래' },
  { id: 'housing', q: '주택법', short: '주택법', group: '거래' },
  { id: 'lease', q: '주택임대차보호법', short: '임대차보호법', group: '거래' },
  { id: 'jongbu', q: '종합부동산세법', short: '종부세법', group: '세금' },
  { id: 'income', q: '소득세법', short: '소득세법(양도세)', group: '세금', broad: true },
  { id: 'local', q: '지방세법', short: '지방세법(취득·재산세)', group: '세금', broad: true },
];

export const STAGES = {
  received: '접수', committee: '위원회 심사', law: '법사위', floor: '본회의 대기',
  passed: '본회의 통과', merged: '대안에 반영', dropped: '폐기·철회',
};

const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : null);

export function billStage(r) {
  const res = String(r.PROC_RESULT_CD || '').trim();
  if (res) {
    if (res === '대안반영폐기') return 'merged';
    return /가결/.test(res) ? 'passed' : 'dropped';
  }
  const cmt = String(r.CMT_PROC_RESULT_CD || '').trim();
  if (cmt === '대안반영폐기') return 'merged';
  if (/철회|폐기|부결/.test(cmt)) return 'dropped';
  if (day(r.LAW_PROC_DT)) return 'floor';
  if (day(r.LAW_SUBMIT_DT) || day(r.CMT_PROC_DT)) return 'law';
  if (day(r.COMMITTEE_DT)) return 'committee';
  return 'received';
}

const safeLink = (u) => (/^https?:\/\/likms\.assembly\.go\.kr\//.test(String(u || '')) ? String(u).replace(/^http:/, 'https:') : null);

export function normalizeBill(r, lawId) {
  const dates = [r.PROPOSE_DT, r.COMMITTEE_DT, r.CMT_PROC_DT, r.LAW_SUBMIT_DT, r.LAW_PROC_DT, r.PROC_DT].map(day).filter(Boolean).sort();
  return {
    no: String(r.BILL_NO || ''), law: lawId, name: String(r.BILL_NAME || ''), by: String(r.PROPOSER || ''),
    committee: String(r.CURR_COMMITTEE || ''), stage: billStage(r), proposed: day(r.PROPOSE_DT),
    moved: dates[dates.length - 1] || null, result: String(r.PROC_RESULT_CD || '') || null, url: safeLink(r.LINK_URL),
  };
}

// 응답 → { total, bills } 또는 { error: 코드 }. 자료 없음(INFO-200)은 빈 목록.
export function parseBills(json, law) {
  const body = json?.TVBPMBILL11;
  const code = String(json?.RESULT?.CODE || body?.[0]?.head?.find((h) => h.RESULT)?.RESULT?.CODE || '');
  if (code === 'INFO-200') return { total: 0, bills: [] };
  if (!Array.isArray(body)) return { error: /^[A-Z]+-\d+$/.test(code) ? code : 'BAD_RESPONSE' };
  if (code && code !== 'INFO-000') return { error: /^[A-Z]+-\d+$/.test(code) ? code : 'BAD_RESPONSE' };
  const rows = body.find((x) => Array.isArray(x.row))?.row || [];
  const total = Number(body[0]?.head?.find((h) => h.list_total_count != null)?.list_total_count) || rows.length;
  return { total, bills: rows.filter((r) => String(r.BILL_NAME || '').startsWith(law.q)).map((r) => normalizeBill(r, law.id)) };
}

export function countStages(bills) {
  const c = {};
  for (const b of bills) c[b.stage] = (c[b.stage] || 0) + 1;
  return c;
}

const byDate = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || '')) || b.no.localeCompare(a.no);

// 화면용 세 묶음: near = 위원회를 넘은 것(법사위·본회의 대기), passed = since 이후 통과, fresh = 최근 발의(법마다 perLaw건)
export function pickBills(bills, { since, perLaw = 10 }) {
  const near = bills.filter((b) => b.stage === 'law' || b.stage === 'floor').sort(byDate('moved'));
  const passed = bills.filter((b) => b.stage === 'passed' && b.moved >= since).sort(byDate('moved'));
  const seen = {};
  const fresh = bills.filter((b) => b.stage === 'received' || b.stage === 'committee').sort(byDate('proposed'))
    .filter((b) => { seen[b.law] = (seen[b.law] || 0) + 1; return seen[b.law] <= perLaw; });
  return { near, passed, fresh };
}
