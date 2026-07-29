/**
 * KOSHA GUIDE — 목록: 공단 코샤가이드 API (15144147), 본문: PDF 다운로드 → md 추출 (§3.1).
 * 응답 필드명이 명세 미공개라 관대한 파싱(값 기반 탐지)으로 처리 — 단계 0 실응답으로 확정.
 */
import { dataGoFetch } from "./datago.js";
import { fetchWithRetry, ApiError } from "./http.js";
import { pickList } from "./law.js";
import { extractText } from "./extract.js";
import * as cache from "./cache.js";

const BASE = "https://apis.data.go.kr/B552468/koshaguide/getKoshaGuide";

const GUIDE_NO_RE = /\b([A-Z]{1,2})\s*-\s*(\d{1,4})\s*-\s*(\d{4})\b/;

export interface GuideItem {
  guideNo: string;
  name: string;
  publishedAt: string;
  url: string;
  cached: boolean;
  raw: Record<string, unknown>;
}

function fieldByValue(
  item: Record<string, unknown>,
  match: (value: string, key: string) => boolean,
): string {
  for (const [k, v] of Object.entries(item)) {
    if (typeof v !== "string" && typeof v !== "number") continue;
    const s = String(v).trim();
    if (s && match(s, k)) return s;
  }
  return "";
}

function normalizeItem(item: Record<string, unknown>, index: cache.CacheIndex): GuideItem {
  const guideNoRaw = fieldByValue(item, (v) => GUIDE_NO_RE.test(v));
  const guideNo = (guideNoRaw.match(GUIDE_NO_RE)?.[0] ?? guideNoRaw).replace(/\s+/g, "").toUpperCase();
  const url = fieldByValue(item, (v) => /^https?:\/\//i.test(v));
  const publishedAt = fieldByValue(item, (v, k) => /일자|date/i.test(k) || /^\d{4}[-.]?\d{2}[-.]?\d{2}$/.test(v));
  const name = fieldByValue(
    item,
    (v, k) => (/명|제목|title|nm/i.test(k) && !GUIDE_NO_RE.test(v)) || (v.length >= 6 && /[가-힣]/.test(v) && !/^https?:/.test(v)),
  );
  return { guideNo, name, publishedAt, url, cached: guideNo in index, raw: item };
}

export async function listGuides(keyword?: string, maxPages = 4): Promise<GuideItem[]> {
  const index = cache.readIndex();
  const all: GuideItem[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const raw = await dataGoFetch(BASE, { pageNo: page, numOfRows: 500 }, "json");
    const items = pickList(raw);
    if (items.length === 0) break;
    for (const item of items) {
      const g = normalizeItem(item, index);
      if (g.guideNo && g.publishedAt) cache.markStaleIfNewer(g.guideNo, g.publishedAt);
      all.push(g);
    }
    if (items.length < 500) break;
  }
  if (!keyword) return all;
  const kw = keyword.replace(/\s+/g, "");
  return all.filter((g) => JSON.stringify(g.raw).replace(/\s+/g, "").includes(kw));
}

export interface GuideBody {
  guideNo: string;
  name: string;
  markdown?: string;
  /** 추출 실패 시 폴백 링크 */
  url?: string;
  fromCache: boolean;
}

export async function getGuide(guideNo: string): Promise<GuideBody> {
  const key = guideNo.replace(/\s+/g, "").toUpperCase();

  // 1) 캐시 히트 & !stale → 즉시 반환 (API·다운로드 0회)
  const entry = cache.getEntry(key);
  if (entry && !entry.stale) {
    const md = cache.readMarkdown(entry);
    if (md) return { guideNo: key, name: entry.name, markdown: md, fromCache: true };
  }

  // 2) 미스/stale → 목록 API에서 항목 특정
  const guides = await listGuides(key);
  const found = guides.find((g) => g.guideNo === key) ?? guides[0];
  if (!found || !found.url) {
    throw new ApiError(`KOSHA GUIDE "${guideNo}"를 목록에서 찾지 못했습니다. search_kosha_guide로 규정번호를 먼저 확인하세요.`);
  }

  // 3) PDF 다운로드 → md 추출 → 캐시 저장 (PDF 미보관)
  const { bytes } = await fetchWithRetry(found.url, { expect: "binary", timeoutMs: 60_000 });
  const { kind, text } = await extractText(bytes);
  if (!text) {
    return { guideNo: key, name: found.name, url: found.url, fromCache: false,
      markdown: undefined };
  }
  const markdown = `# ${key} ${found.name}\n\n> 공표일자: ${found.publishedAt || "미상"} | 형식: ${kind} | 원문: ${found.url}\n\n${text}`;
  cache.putEntry(
    { guideNo: key, name: found.name, publishedAt: found.publishedAt, file: "", extractedAt: new Date().toISOString() },
    markdown,
  );
  return { guideNo: key, name: found.name, markdown, fromCache: false };
}
