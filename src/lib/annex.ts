/**
 * 법령 별표·서식 조회 (도구 get_annex).
 * 법제처 lawSearch.do target=licbyl 로 별표서식을 검색해 첨부파일을 받고
 * HWPX/PDF면 텍스트 추출, HWP(OLE)·실패 시 파일 링크 폴백 (계획서 §4).
 */
import { buildUrl, fetchWithRetry, ApiError } from "./http.js";
import { requireEnv } from "../env.js";
import { expandAlias, pickList } from "./law.js";
import { extractText } from "./extract.js";

const SEARCH_URL = "https://www.law.go.kr/DRF/lawSearch.do";
const LAW_HOST = "https://www.law.go.kr";

export interface AnnexResult {
  title: string;
  lawName: string;
  text?: string;
  fileUrl?: string;
  note: string;
}

function toAbsolute(link: string): string {
  if (/^https?:\/\//i.test(link)) return link;
  return LAW_HOST + (link.startsWith("/") ? "" : "/") + link;
}

/** "별표4", "별표 4", "별표4의2" → 숫자부 비교용 정규화 */
function normalizeAnnexNo(no: string): string {
  return no.replace(/\s+/g, "").replace(/^별표/, "").replace(/^서식/, "");
}

export async function getAnnex(lawName: string, annexNo?: string): Promise<AnnexResult> {
  const query = expandAlias(lawName);
  const url = buildUrl(SEARCH_URL, {
    OC: requireEnv("LAW_OC"),
    target: "licbyl",
    type: "JSON",
    query,
    display: 100,
  });
  const { text } = await fetchWithRetry(url, { expect: "json" });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ApiError(`법제처 별표 검색 응답이 JSON이 아닙니다: ${text.slice(0, 200)}`);
  }
  const items = pickList(json);
  if (items.length === 0) {
    throw new ApiError(`"${query}"의 별표·서식 검색 결과가 없습니다. 법령명을 정확히 입력하세요.`);
  }

  // 별표번호 매칭 (미지정 시 첫 항목)
  const wanted = annexNo ? normalizeAnnexNo(annexNo) : undefined;
  const pick =
    (wanted &&
      items.find((it) =>
        Object.values(it).some(
          (v) => typeof v === "string" && normalizeAnnexNo(v) === wanted,
        ),
      )) ||
    (wanted &&
      items.find((it) =>
        Object.entries(it).some(
          ([k, v]) => /별표|서식/.test(k) && typeof v === "string" && v.replace(/\s+/g, "").includes(wanted),
        ),
      )) ||
    items[0];

  const title =
    Object.entries(pick).find(([k, v]) => /명$|제목/.test(k) && typeof v === "string")?.[1] as string ??
    JSON.stringify(pick).slice(0, 100);
  const link = Object.entries(pick).find(
    ([k, v]) => typeof v === "string" && (/링크|link|url/i.test(k) || /^https?:|^\/LSW/i.test(v as string)),
  )?.[1] as string | undefined;

  if (!link) {
    return { title, lawName: query, note: "첨부파일 링크 필드를 찾지 못함 — 원본 항목: " + JSON.stringify(pick).slice(0, 500) };
  }

  const fileUrl = toAbsolute(link);
  const { bytes } = await fetchWithRetry(fileUrl, { expect: "binary", timeoutMs: 60_000 });
  const { kind, text: extracted } = await extractText(bytes);
  if (extracted) {
    return { title, lawName: query, text: extracted, fileUrl, note: `형식 ${kind}, 텍스트 추출 성공` };
  }
  return {
    title,
    lawName: query,
    fileUrl,
    note: `형식 ${kind} — 텍스트 추출 불가(HWP 구형식 또는 스캔본). 파일 링크로 원문 확인 필요`,
  };
}
