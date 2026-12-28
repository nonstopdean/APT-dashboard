// v333: 네이버 뉴스 검색 결과 읽기(NAVER API HUB). 순수 함수만.
// 약관: 결과를 저장(캐시)·가공·재정렬하거나 중간에 다른 내용을 끼우지 않는다. 받은 순서와 주소를 그대로 돌려준다.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// 응답의 <b> 표시와 HTML 문자 표기만 글자로 푼다(문구는 그대로).
export function plainText(s) {
  return String(s ?? '').replace(/<\/?b>/gi, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

// 검색어: 공백 정리, 1~50자. 아니면 null.
export function cleanQuery(q) {
  const t = String(q ?? '').replace(/\s+/g, ' ').trim();
  return t && t.length <= 50 ? t : null;
}

const httpUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : null);

export function parseNews(json) {
  if (!Array.isArray(json?.items)) return { error: 'BAD_RESPONSE' };
  return {
    total: Number(json.total) || 0,
    items: json.items.map((x) => {
      const t = Date.parse(x.pubDate);
      return {
        title: plainText(x.title), desc: plainText(x.description),
        url: httpUrl(x.link) || httpUrl(x.originallink), at: Number.isNaN(t) ? null : new Date(t).toISOString(),
      };
    }),
  };
}

// 한국 시각 "12.28 22:50"
export function kstLabel(iso) {
  if (!iso) return '';
  const d = new Date(Date.parse(iso) + 9 * 3600e3).toISOString();
  return `${d.slice(5, 7)}.${d.slice(8, 10)} ${d.slice(11, 16)}`;
}
