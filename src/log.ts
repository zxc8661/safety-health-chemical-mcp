/**
 * stderr 전용 로거.
 * stdio MCP 전송에서 stdout은 JSON-RPC 채널이므로 어떤 로그도 stdout에 쓰면 서버가 죽는다.
 * (§8.1 체크리스트: stdout 오염 금지 — console.log 사용 금지)
 */
export function log(...args: unknown[]): void {
  process.stderr.write(
    `[she-mcp] ${args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`,
  );
}
