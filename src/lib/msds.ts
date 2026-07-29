/**
 * 공단 물질안전보건자료(MSDS) 조회 서비스 (data.go.kr 15157612). XML.
 * [단계 0 확정 필요] 엔드포인트 관례상 msdslist / chemdetail01~16 — 명세서(HWP) 확보 후 확정.
 * 검색·상세 모두 본문이 XML로 직접 반환됨 (파일 다운로드 없음).
 */
import { dataGoFetch } from "./datago.js";
import { pickList } from "./law.js";
import { ApiError } from "./http.js";

const BASE = "https://apis.data.go.kr/B552468/msds_api";

/** MSDS 표준 16개 항목 */
export const MSDS_SECTIONS: Record<number, string> = {
  1: "화학제품과 회사에 관한 정보",
  2: "유해성·위험성",
  3: "구성성분의 명칭 및 함유량",
  4: "응급조치요령",
  5: "폭발·화재시 대처방법",
  6: "누출사고시 대처방법",
  7: "취급 및 저장방법",
  8: "노출방지 및 개인보호구",
  9: "물리화학적 특성",
  10: "안정성 및 반응성",
  11: "독성에 관한 정보",
  12: "환경에 미치는 영향",
  13: "폐기시 주의사항",
  14: "운송에 필요한 정보",
  15: "법적규제 현황",
  16: "그 밖의 참고사항",
};

/** 항목 미지정 시 안전보건 실무 핵심 3개 항목만 (호출 수 절약) */
export const DEFAULT_SECTIONS = [2, 8, 15];

export async function searchMsds(query: string, byCas = false): Promise<Record<string, unknown>[]> {
  const raw = await dataGoFetch(
    `${BASE}/msdslist`,
    { searchWrd: query, searchCnd: byCas ? 1 : 0, pageNo: 1, numOfRows: 20 },
    "xml",
  );
  return pickList(raw);
}

/** 항목 텍스트 재귀 수집 — 상세 응답의 문자열 리프를 순서대로 모음 */
function collectStrings(node: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 8) return out;
  if (typeof node === "string") {
    const s = node.trim();
    if (s) out.push(s);
  } else if (Array.isArray(node)) {
    for (const item of node) collectStrings(item, out, depth + 1);
  } else if (typeof node === "object" && node !== null) {
    for (const value of Object.values(node)) collectStrings(value, out, depth + 1);
  }
  return out;
}

export async function getMsdsSection(chemId: string, section: number): Promise<string> {
  if (!(section >= 1 && section <= 16)) {
    throw new ApiError(`MSDS 항목은 1~16 범위입니다: ${section}`);
  }
  const path = `chemdetail${String(section).padStart(2, "0")}`;
  const raw = await dataGoFetch(`${BASE}/${path}`, { chemId, chemNo: chemId }, "xml");
  const items = pickList(raw);
  const texts = items.length > 0 ? items.flatMap((it) => collectStrings(it)) : collectStrings(raw);
  const body = texts.join("\n").trim();
  return `## ${section}. ${MSDS_SECTIONS[section]}\n${body || "(내용 없음)"}`;
}

export async function getMsds(chemId: string, section?: number): Promise<string> {
  const sections = section ? [section] : DEFAULT_SECTIONS;
  const parts: string[] = [];
  for (const s of sections) parts.push(await getMsdsSection(chemId, s));
  const note = section
    ? ""
    : `\n\n(항목 미지정 → 핵심 3개 항목만 조회. 다른 항목은 section 파라미터로: ${Object.entries(MSDS_SECTIONS).map(([n, t]) => `${n}=${t}`).join(", ")})`;
  return parts.join("\n\n") + note;
}
