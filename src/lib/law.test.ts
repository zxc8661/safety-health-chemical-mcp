import { test } from "node:test";
import assert from "node:assert/strict";
import { expandAlias, toJoParam, pickList, collectContents, isRelatedHit } from "./law.js";

test("expandAlias: 약칭 → 정식 법령명", () => {
  assert.equal(expandAlias("산안법"), "산업안전보건법");
  assert.equal(expandAlias("산안법 시행령"), "산업안전보건법 시행령");
  assert.equal(expandAlias("중처법 제4조"), "중대재해 처벌 등에 관한 법률 제4조");
  assert.equal(expandAlias("화관법"), "화학물질관리법");
  assert.equal(expandAlias("안전보건규칙 별표"), "산업안전보건기준에 관한 규칙 별표");
});

test("expandAlias: 정식명 이미 포함 시 미변경 + 긴 약칭 우선", () => {
  assert.equal(expandAlias("산업안전보건법"), "산업안전보건법");
  assert.equal(expandAlias("중대재해처벌법"), "중대재해 처벌 등에 관한 법률");
  assert.equal(
    expandAlias("중대재해 처벌 등에 관한 법률"),
    "중대재해 처벌 등에 관한 법률",
  );
});

test("toJoParam: 조번호 4자리 + 가지번호 2자리", () => {
  assert.equal(toJoParam("제36조"), "003600");
  assert.equal(toJoParam("제10조의2"), "001002");
  assert.equal(toJoParam("36조"), "003600");
  assert.equal(toJoParam("제 175 조"), "017500");
  assert.equal(toJoParam("별표4"), undefined);
});

test("pickList: 결과 1건 단일 객체 응답 정규화 (§8.1)", () => {
  const many = { LawSearch: { law: [{ 법령명한글: "A" }, { 법령명한글: "B" }] } };
  assert.equal(pickList(many).length, 2);
  const single = { LawSearch: { law: { 법령명한글: "산업안전보건법", 법령일련번호: "1" } } };
  const picked = pickList(single);
  assert.equal(picked.length, 1);
  assert.equal(picked[0]["법령명한글"], "산업안전보건법");
  assert.equal(pickList({}).length, 0);
});

test("collectContents: 조·항·호 내용 수집", () => {
  const json = {
    법령: {
      조문: {
        조문단위: [
          { 조문내용: "제36조(위험성평가)", 항: [{ 항내용: "① 사업주는…", 호: [{ 호내용: "1. 내용" }] }] },
        ],
      },
    },
  };
  assert.deepEqual(collectContents(json), ["제36조(위험성평가)", "① 사업주는…", "1. 내용"]);
});

test("isRelatedHit: 검색어 무시 응답 가드 (§8.1)", () => {
  assert.equal(isRelatedHit({ 법령명한글: "산업안전보건법" }, "산업안전보건법 위험성평가"), true);
  assert.equal(isRelatedHit({ 법령명한글: "농지법" }, "산업안전보건법"), false);
  assert.equal(isRelatedHit({ 기타필드: "값" }, "산업안전보건법"), true); // 이름 필드 없으면 통과
});
