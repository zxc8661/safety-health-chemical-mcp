/**
 * 공단 안전보건법령 스마트검색 (data.go.kr 15123696) — 1차 검색 진입점.
 * Base: https://apis.data.go.kr/B552468/srch/smartSearch  (JSON, 10,000건/일)
 * 커버리지: 산안법·령·규칙, 안전보건기준규칙, 고시·훈령·예규, 중처법·령, KOSHA GUIDE, 취업제한규칙
 *
 * [단계 0 확정 필요] 검색어 파라미터 정식 명칭이 비공개 명세(활용가이드 docx)에 있음.
 * 흔한 명칭 3종(searchValue/searchWrd/query)을 동시에 전송한다 — 게이트웨이는 미지의
 * 파라미터를 무시하므로 무해하며, smoke 실행 시 실응답으로 확정 후 정리할 것.
 */
import { dataGoFetch } from "./datago.js";
import { pickList } from "./law.js";

const BASE = "https://apis.data.go.kr/B552468/srch/smartSearch";

export interface SmartSearchResult {
  items: Record<string, unknown>[];
  raw: unknown;
}

export async function smartSearch(query: string, page = 1, rows = 20): Promise<SmartSearchResult> {
  const raw = await dataGoFetch(
    BASE,
    {
      searchValue: query,
      searchWrd: query,
      query,
      pageNo: page,
      numOfRows: rows,
    },
    "json",
  );
  return { items: pickList(raw), raw };
}
