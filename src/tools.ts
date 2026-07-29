/** 도구 12종 등록 (계획서 §4) */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { GRADE, formatResult } from "./lib/grade.js";
import { lawSearch, lawService, formatItems, formatLawBody } from "./lib/law.js";
import { smartSearch } from "./lib/srch.js";
import { getAnnex } from "./lib/annex.js";
import { listGuides, getGuide } from "./lib/kosha.js";
import { searchMsds, getMsds } from "./lib/msds.js";

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function ok(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}
function fail(err: unknown): ToolResult {
  const msg = err instanceof Error ? err.message : String(err);
  return { content: [{ type: "text", text: `오류: ${msg}` }], isError: true };
}

export function registerTools(server: McpServer): void {
  // 1. smart_search — 1차 진입점
  server.registerTool(
    "smart_search",
    {
      description:
        "안전보건 질의의 1차 진입점. 산업안전보건법·령·규칙, 안전보건기준에 관한 규칙, 고시·훈령·예규, 중대재해처벌법, KOSHA GUIDE를 횡단 검색. AI 유의어 매칭 지원(예: '스카이'→고소작업대). 화학 법령(화관법·화평법·위험물법)은 커버하지 않으므로 search_law 사용.",
      inputSchema: { query: z.string().describe("검색어 (자연어 가능)"), page: z.number().optional() },
    },
    async ({ query, page }) => {
      try {
        const { items } = await smartSearch(query, page ?? 1);
        return ok(formatResult(GRADE.mixed, formatItems(items)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 2. search_law — 화학 법령 + 시행예정 폴백
  server.registerTool(
    "search_law",
    {
      description:
        "법제처 법령 검색. 스마트검색 커버리지 밖(화관법·화평법·위험물안전관리법 등 화학 법령)과 시행예정 개정 감지에 사용. 약칭 자동 확장(산안법·중처법·화관법 등).",
      inputSchema: {
        query: z.string(),
        scope: z.enum(["title", "body"]).optional().describe("title=법령명(기본), body=본문 검색"),
        upcoming: z.boolean().optional().describe("true면 시행예정 법령(eflaw) 검색"),
      },
    },
    async ({ query, scope, upcoming }) => {
      try {
        const items = await lawSearch({
          query,
          target: upcoming ? "eflaw" : "law",
          scope: scope === "body" ? 2 : 1,
        });
        const label = upcoming ? "시행예정 법령 검색 결과 (아직 효력 없음 주의)" : "현행 법령 검색 결과";
        return ok(formatResult(GRADE.law, `${label}\n${formatItems(items)}`));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 3. get_law
  server.registerTool(
    "get_law",
    {
      description: "법령 조문 본문 조회. mst는 search_law 결과의 법령일련번호(MST). article로 특정 조 지정(예: 제36조, 제10조의2) — 미지정 시 전체(대형 법령은 절단됨).",
      inputSchema: { mst: z.string(), article: z.string().optional() },
    },
    async ({ mst, article }) => {
      try {
        const json = await lawService({ target: "law", id: mst, article });
        return ok(formatResult(GRADE.law, formatLawBody(json)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 4. search_admrule
  server.registerTool(
    "search_admrule",
    {
      description: "고시·훈령·예규(행정규칙) 검색. 스마트검색 결과의 고시명을 법제처 ID로 매핑할 때 사용.",
      inputSchema: { query: z.string() },
    },
    async ({ query }) => {
      try {
        const items = await lawSearch({ query, target: "admrul" });
        return ok(formatResult(GRADE.admrule, formatItems(items)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 5. get_admrule
  server.registerTool(
    "get_admrule",
    {
      description: "행정규칙(고시·훈령·예규) 본문 조회. id는 search_admrule 결과의 행정규칙ID.",
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      try {
        const json = await lawService({ target: "admrul", id });
        return ok(formatResult(GRADE.admrule, formatLawBody(json)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 6. search_interpretation
  server.registerTool(
    "search_interpretation",
    {
      description: "법령해석례 검색 (부처 질의회시 상당). 조문 해석이 갈리는 쟁점 확인용.",
      inputSchema: { query: z.string() },
    },
    async ({ query }) => {
      try {
        const items = await lawSearch({ query, target: "expc" });
        return ok(formatResult(GRADE.interpretation, formatItems(items)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 7. get_interpretation
  server.registerTool(
    "get_interpretation",
    {
      description: "법령해석례 본문 조회. id는 search_interpretation 결과의 법령해석례일련번호.",
      inputSchema: { id: z.string() },
    },
    async ({ id }) => {
      try {
        const json = await lawService({ target: "expc", id });
        return ok(formatResult(GRADE.interpretation, formatLawBody(json)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 8. get_annex
  server.registerTool(
    "get_annex",
    {
      description:
        "법령 별표·서식 본문 조회. 산안법 실무 기준의 핵심(교육시간=시행규칙 별표4·5, 특수건강진단 주기=별표23 등). 추출 실패 시 파일 링크 반환.",
      inputSchema: {
        lawName: z.string().describe("법령명 (약칭 가능: 산안법 시행규칙)"),
        annexNo: z.string().optional().describe("별표 번호 (예: 별표4, 별표4의2)"),
      },
    },
    async ({ lawName, annexNo }) => {
      try {
        const r = await getAnnex(lawName, annexNo);
        const body = r.text
          ? `${r.title} (${r.lawName})\n\n${r.text}`
          : `${r.title} (${r.lawName})\n${r.note}\n파일: ${r.fileUrl ?? "없음"}`;
        return ok(formatResult(GRADE.law, body));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 9. search_kosha_guide (조건부 — 스마트검색 명세 확정 후 흡수 여부 판정)
  server.registerTool(
    "search_kosha_guide",
    {
      description: "KOSHA GUIDE 기술지침 목록 검색. 규정번호·규정명·공표일자·PDF 링크·캐시 보유 여부 반환.",
      inputSchema: { keyword: z.string().optional().describe("규정명/번호 키워드. 생략 시 전체") },
    },
    async ({ keyword }) => {
      try {
        const guides = await listGuides(keyword);
        const lines = guides
          .slice(0, 30)
          .map((g, i) => `${i + 1}. ${g.guideNo} | ${g.name} | 공표 ${g.publishedAt || "?"} | 캐시 ${g.cached ? "있음" : "없음"}`)
          .join("\n");
        return ok(formatResult(GRADE.guide, lines || "(결과 없음)"));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 10. get_kosha_guide
  server.registerTool(
    "get_kosha_guide",
    {
      description: "KOSHA GUIDE 본문(md) 조회. 로컬 캐시 우선(§3.1), 미스/개정 시에만 PDF 다운로드 후 추출. 스캔본 등 추출 실패 시 PDF 링크 반환.",
      inputSchema: { guideNo: z.string().describe("규정번호 (예: P-140-2020)") },
    },
    async ({ guideNo }) => {
      try {
        const g = await getGuide(guideNo);
        const body = g.markdown ?? `본문 추출 실패 — PDF 원문: ${g.url}`;
        const source = g.fromCache ? "(로컬 캐시)" : "(신규 추출)";
        return ok(formatResult(GRADE.guide, `${source}\n${body}`));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 11. search_msds
  server.registerTool(
    "search_msds",
    {
      description: "MSDS 화학물질 검색 (물질명 또는 CAS번호). 결과의 chemId로 get_msds 호출.",
      inputSchema: {
        query: z.string().describe("물질명(국문) 또는 CAS번호"),
        byCas: z.boolean().optional().describe("true면 CAS번호로 검색"),
      },
    },
    async ({ query, byCas }) => {
      try {
        const items = await searchMsds(query, byCas ?? /^\d{2,7}-\d{2}-\d$/.test(query));
        return ok(formatResult(GRADE.msds, formatItems(items)));
      } catch (e) {
        return fail(e);
      }
    },
  );

  // 12. get_msds
  server.registerTool(
    "get_msds",
    {
      description:
        "MSDS 항목 본문 조회. section 1~16 (2=유해성·위험성, 8=노출방지·개인보호구, 15=법적규제 현황). 미지정 시 핵심 3개(2·8·15)만.",
      inputSchema: {
        chemId: z.string().describe("search_msds 결과의 chemId"),
        section: z.number().min(1).max(16).optional(),
      },
    },
    async ({ chemId, section }) => {
      try {
        return ok(formatResult(GRADE.msds, await getMsds(chemId, section)));
      } catch (e) {
        return fail(e);
      }
    },
  );
}
