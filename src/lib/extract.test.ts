import { test } from "node:test";
import assert from "node:assert/strict";
import { detectKind, passesQualityGate } from "./extract.js";
import { zipSync, strToU8 } from "fflate";
import { extractText } from "./extract.js";

test("detectKind: 매직바이트 판별 (§8.1)", () => {
  assert.equal(detectKind(Buffer.from("%PDF-1.7 rest")), "pdf");
  assert.equal(detectKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])), "hwpx");
  assert.equal(detectKind(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])), "hwp");
  assert.equal(detectKind(Buffer.from("plain text here")), "unknown");
});

test("passesQualityGate: 빈/깨진 추출 검출 (§8.1)", () => {
  assert.equal(passesQualityGate(""), false);
  assert.equal(passesQualityGate("abc ".repeat(100)), false); // 한글 비율 미달
  const hangul = "밀폐공간 작업 시 산소농도를 측정하여야 한다 ".repeat(20);
  assert.equal(passesQualityGate(hangul), true);
});

test("extractText: HWPX(zip) 섹션 텍스트 추출", async () => {
  const body = "밀폐공간 보건작업 프로그램 시행에 관한 기술지침 ".repeat(30);
  const xml = `<?xml version="1.0"?><hml><hp:p><hp:t>${body}</hp:t></hp:p></hml>`;
  const zipped = zipSync({ "Contents/section0.xml": strToU8(xml) });
  const result = await extractText(Buffer.from(zipped));
  assert.equal(result.kind, "hwpx");
  assert.ok(result.text?.includes("밀폐공간 보건작업 프로그램"));
});

test("extractText: HWP(OLE)는 추출 불가 → undefined (링크 폴백)", async () => {
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(64)]);
  const result = await extractText(ole);
  assert.equal(result.kind, "hwp");
  assert.equal(result.text, undefined);
});
