/**
 * 공공데이터포털(apis.data.go.kr) 공통 처리.
 * §8.1: 에러가 HTTP 200 + returnReasonCode/resultCode로 오므로 반드시 코드 파싱.
 */
import { XMLParser } from "fast-xml-parser";
import { buildUrl, fetchWithRetry, ApiError } from "./http.js";
import { requireEnv } from "../env.js";

const xml = new XMLParser({ ignoreAttributes: false, parseTagValue: false, trimValues: true });

const CODE_MESSAGES: Record<string, string> = {
  "22": "일일 트래픽 초과(LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS) — 내일 재시도하거나 활용사례 등록 후 운영계정 증설",
  "30": "서비스키 미등록(SERVICE_KEY_IS_NOT_REGISTERED) — ① Decoding 키인지 확인, ② 해당 API에 활용신청 했는지 확인, ③ 방금 발급했다면 반영까지 수십 분~수 시간 걸릴 수 있음",
  "31": "활용기간 만료(DEADLINE_HAS_EXPIRED) — 공공데이터포털에서 연장 신청 필요",
  "20": "서비스 접근 거부(SERVICE_ACCESS_DENIED)",
  "01": "어플리케이션 에러(APPLICATION_ERROR) — 파라미터 확인",
};

/** 응답 트리에서 result/return 코드·메시지를 재귀 탐색 */
function findGatewayError(node: unknown, depth = 0): string | undefined {
  if (typeof node !== "object" || node === null || depth > 5) return undefined;
  const obj = node as Record<string, unknown>;
  let code: string | undefined;
  let msg: string | undefined;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" || typeof v === "number") {
      if (/^(returnReasonCode|resultCode|errorCode)$/i.test(k)) code = String(v).trim();
      if (/^(returnAuthMsg|resultMsg|errMsg|errorMessage)$/i.test(k)) msg = String(v).trim();
    }
  }
  if (code !== undefined && code !== "00" && code !== "0" && !/^(00|0|NORMAL)/i.test(code)) {
    return `공공데이터포털 오류 코드 ${code}: ${CODE_MESSAGES[code] ?? msg ?? "알 수 없는 오류"}`;
  }
  for (const v of Object.values(obj)) {
    const found = findGatewayError(v, depth + 1);
    if (found) return found;
  }
  return undefined;
}

export async function dataGoFetch(
  base: string,
  params: Record<string, string | number | undefined>,
  format: "json" | "xml",
): Promise<unknown> {
  const url = buildUrl(base, { serviceKey: requireEnv("DATA_GO_KR_KEY"), ...params });
  const { text } = await fetchWithRetry(url, { expect: format });
  let parsed: unknown;
  if (format === "json") {
    try {
      parsed = JSON.parse(text);
    } catch {
      // 게이트웨이 에러는 JSON 요청에도 XML로 오는 경우가 있음
      parsed = xml.parse(text);
    }
  } else {
    parsed = xml.parse(text);
  }
  const gatewayError = findGatewayError(parsed);
  if (gatewayError) throw new ApiError(gatewayError, base);
  return parsed;
}
