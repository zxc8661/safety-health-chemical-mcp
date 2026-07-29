#!/usr/bin/env node
/** she-mcp 서버 엔트리 — stdio 전송. 로그는 stderr 전용 (stdout은 JSON-RPC 채널). */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";
import { log } from "./log.js";
import "./env.js";

const server = new McpServer({ name: "she-mcp", version: "0.1.0" });
registerTools(server);

const missing = ["LAW_OC", "DATA_GO_KR_KEY"].filter((k) => !process.env[k]);
if (missing.length > 0) {
  log(`경고: ${missing.join(", ")} 미설정 — 해당 소스 도구 호출 시 오류가 반환됩니다`);
}

await server.connect(new StdioServerTransport());
log("she-mcp 서버 시작 (stdio)");
