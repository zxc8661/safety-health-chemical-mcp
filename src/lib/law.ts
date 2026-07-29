/**
 * 법제처 국가법령정보 Open API 클라이언트.
 * - 검색: lawSearch.do  (target: law | eflaw | admrul | expc | licbyl)
 * - 조회: lawService.do (MST 또는 ID, 선택적 JO)
 * 인증: OC 파라미터 (open.law.go.kr 회원 이메일 ID)
 */
import { buildUrl, fetchWithRetry, ApiError } from "./http.js";
import { requireEnv } from "../env.js";

const SEARCH_URL = "https://www.law.go.kr/DRF/lawSearch.do";
const SERVICE_URL = "https://www.law.go.kr/DRF/lawService.do";

/** 안전·보건·화학 도메인 약칭 → 정식 법령명 */
export const LAW_ALIASES: Record<string, string> = {
  산안법: "산업안전보건법",
  중처법: "중대재해 처벌 등에 관한 법률",
  중대재해처벌법: "중대재해 처벌 등에 관한 법률",
  화관법: "화학물질관리법",
  화평법: "화학물질의 등록 및 평가 등에 관한 법률",
  산재법: "산업재해보상보험법",
  산재보험법: "산업재해보상보험법",
  연구실안전법: "연구실 안전환경 조성에 관한 법률",
  시설물안전법: "시설물의 안전 및 유지관리에 관한 특별법",
  위험물법: "위험물안전관리법",
  고압가스법: "고압가스 안전관리법",
  안전보건규칙: "산업안전보건기준에 관한 규칙",
};

export function expandAlias(query: string): string {
  let expanded = query;
  // 긴 약칭부터 치환 (중대재해처벌법 → 중처법 순서 역전 방지)
  const entries = Object.entries(LAW_ALIASES).sort((a, b) => b[0].length - a[0].length);
  for (const [alias, full] of entries) {
    if (expanded.includes(full)) continue; // 이미 정식명 포함 시 건드리지 않음
    expanded = expanded.split(alias).join(full);
  }
  return expanded;
}

/** "제36조" → "003600", "제10조의2" → "001002" (조번호 4자리 + 가지번호 2자리) */
export function toJoParam(article: string): string | undefined {
  const m = article.match(/제?\s*(\d{1,4})\s*조(?:\s*의\s*(\d{1,2}))?/);
  if (!m) return undefined;
  return m[1].padStart(4, "0") + (m[2] ?? "0").padStart(2, "0");
}

/**
 * 응답 루트 키가 target마다 다르고(LawSearch/AdmRulSearch/Expc…),
 * 결과 1건이면 배열 대신 단일 객체로 오는 경우가 있어(§8.1) 깊이 4까지 첫 배열을 찾고
 * 배열이 없으면 리프의 객체 컬렉션을 단일 항목으로 취급한다.
 */
export function pickList(node: unknown, depth = 0): Record<string, unknown>[] {
  if (Array.isArray(node)) {
    return node.filter(
      (x): x is Record<string, unknown> => typeof x === "object" && x !== null,
    );
  }
  if (typeof node === "object" && node !== null && depth < 4) {
    for (const value of Object.values(node)) {
      const found = pickList(value, depth + 1);
      if (found.length > 0) return found;
    }
    if (depth >= 2) return [node as Record<string, unknown>];
  }
  return [];
}

/** 조문 JSON에서 "…내용" 키 값을 문서 순서대로 수집 (조문내용/항내용/호내용/목내용) */
export function collectContents(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) collectContents(item, out);
  } else if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key.endsWith("내용")) {
        if (typeof value === "string") out.push(value.trim());
        else if (Array.isArray(value)) {
          for (const v of value) {
            if (typeof v === "string") out.push(v.trim());
            else collectContents(v, out);
          }
        } else collectContents(value, out);
      } else {
        collectContents(value, out);
      }
    }
  }
  return out;
}

/**
 * 검색어 무시 응답 가드 (§8.1): 법제처가 쿼리와 무관한 법령을 무더기 반환하는 케이스 차단.
 * 결과 항목의 이름류 필드에 쿼리 토큰(2자 이상)이 하나라도 포함되면 관련 있다고 본다.
 */
export function isRelatedHit(item: Record<string, unknown>, query: string): boolean {
  const tokens = query.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return true;
  const names = Object.entries(item)
    .filter(([k, v]) => typeof v === "string" && /명|약칭/.test(k))
    .map(([, v]) => v as string)
    .join(" ");
  if (!names) return true; // 이름 필드가 없으면 판단 보류(통과)
  return tokens.some((t) => names.includes(t) || t.includes(names));
}

export type SearchTarget = "law" | "eflaw" | "admrul" | "expc" | "licbyl";

export interface LawSearchParams {
  query: string;
  target: SearchTarget;
  /** 1=제목 검색, 2=본문 검색 */
  scope?: 1 | 2;
  display?: number;
  page?: number;
}

async function getJson(url: string): Promise<unknown> {
  const { text } = await fetchWithRetry(url, { expect: "json" });
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(`법제처 응답이 JSON이 아닙니다: ${text.slice(0, 200)}`, url);
  }
}

export async function lawSearch(params: LawSearchParams): Promise<Record<string, unknown>[]> {
  const query = expandAlias(params.query);
  const url = buildUrl(SEARCH_URL, {
    OC: requireEnv("LAW_OC"),
    target: params.target,
    type: "JSON",
    query,
    search: params.scope ?? 1,
    display: params.display ?? 20,
    page: params.page ?? 1,
  });
  const json = await getJson(url);
  const items = pickList(json);
  const related = items.filter((it) => isRelatedHit(it, query));
  // 전부 걸러지면(이름 필드 구조가 예상 밖) 원본을 반환하되, 일부만 걸러지면 관련 항목만
  return related.length > 0 ? related : items;
}

export interface LawServiceParams {
  target: "law" | "admrul" | "expc";
  /** 법령은 MST(법령일련번호), 행정규칙·해석례는 ID */
  id: string;
  /** 법령 조회 시 조 지정: "제36조" 등 */
  article?: string;
}

export async function lawService(params: LawServiceParams): Promise<unknown> {
  const jo = params.article ? toJoParam(params.article) : undefined;
  if (params.article && !jo) {
    throw new ApiError(`조문 표기를 해석할 수 없습니다: "${params.article}" (예: 제36조, 제10조의2)`);
  }
  const url = buildUrl(SERVICE_URL, {
    OC: requireEnv("LAW_OC"),
    target: params.target,
    type: "JSON",
    ...(params.target === "law" ? { MST: params.id, JO: jo } : { ID: params.id }),
  });
  return getJson(url);
}

/** 검색 결과 항목을 LLM이 읽기 좋은 compact 라인으로 (원 키 이름 유지, 긴 값 절단) */
export function formatItems(items: Record<string, unknown>[], limit = 20): string {
  if (items.length === 0) return "(검색 결과 없음)";
  return items
    .slice(0, limit)
    .map((item, i) => {
      const fields = Object.entries(item)
        .filter(([, v]) => typeof v === "string" || typeof v === "number")
        .map(([k, v]) => `${k}=${String(v).slice(0, 120)}`)
        .join(" | ");
      return `${i + 1}. ${fields}`;
    })
    .join("\n");
}

/** 본문 응답에서 기본정보 + 조문 텍스트 조립 */
export function formatLawBody(json: unknown): string {
  const contents = collectContents(json);
  if (contents.length > 0) return contents.join("\n");
  // 내용 키가 없으면 원본 JSON 축약 반환 (구조 확인용)
  return JSON.stringify(json).slice(0, 4000);
}
