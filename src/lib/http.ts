/**
 * 공통 HTTP 클라이언트.
 * 법제처 law.go.kr 알려진 지뢰 대응 (korean-law-mcp MIT에서 검증된 패턴 이식):
 * - Referer 없는 요청을 "사용자 정보 검증 실패"로 거부 → law.go.kr 계열에 Referer 자동 주입
 * - 간헐적 200 + 빈 본문/HTML 점검 페이지 → 일시 장애로 간주, exponential backoff 재시도
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly url?: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface FetchOptions {
  /** json/xml이면 빈 본문·HTML 응답을 재시도 대상으로 취급 */
  expect?: "json" | "xml" | "text" | "binary";
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

const LAW_HOST_RE = /(^|\.)law\.go\.kr$/;

function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 300).trimStart().toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchWithRetry(
  url: string,
  options: FetchOptions = {},
): Promise<{ text: string; bytes: Buffer }> {
  const { expect = "text", timeoutMs = 30_000, retries = 3 } = options;
  const headers: Record<string, string> = { ...options.headers };
  if (LAW_HOST_RE.test(new URL(url).hostname)) {
    headers["Referer"] ??= "https://www.law.go.kr";
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(500 * 2 ** (attempt - 1));
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status >= 500 || res.status === 429) {
        lastError = new ApiError(`HTTP ${res.status}`, url, res.status);
        continue;
      }
      if (!res.ok) throw new ApiError(`HTTP ${res.status}`, url, res.status);

      const bytes = Buffer.from(await res.arrayBuffer());
      if (expect === "binary") {
        if (bytes.length === 0) {
          lastError = new ApiError("빈 응답", url, res.status);
          continue;
        }
        return { text: "", bytes };
      }
      const text = bytes.toString("utf8");
      if (text.trim().length === 0) {
        lastError = new ApiError("빈 응답 (일시 장애 가능)", url, res.status);
        continue;
      }
      if ((expect === "json" || expect === "xml") && looksLikeHtml(text)) {
        lastError = new ApiError("HTML 응답 (점검 페이지/인증 실패 가능)", url, res.status);
        continue;
      }
      return { text, bytes };
    } catch (err) {
      if (err instanceof ApiError && err.status && err.status < 500 && err.status !== 429) throw err;
      lastError = err;
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new ApiError(`재시도 ${retries}회 소진: ${detail}`, url);
}

/** URL 조립. serviceKey는 Decoding 키 전제 — URLSearchParams가 1회만 인코딩 (§8.1) */
export function buildUrl(
  base: string,
  params: Record<string, string | number | undefined>,
): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  }
  return url.toString();
}
