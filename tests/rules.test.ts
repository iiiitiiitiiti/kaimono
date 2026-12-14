import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NAME_MAX, NOTE_MAX, PERSON_MAX, STORE_MAX, WEBHOOK_PATTERN } from "../src/model";
import { DUE_PATTERN } from "../src/todo";

const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");

describe("firestore.rules", () => {
  it("お店の名前の長さの上限がアプリと揃っている", () => {
    const m = rules.match(/function validSection\(v\) \{\s*return shortString\(v, 1, (\d+)\);/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBe(STORE_MAX);
  });

  it("Discord のウェブフック URL の形がアプリと揃っている", () => {
    expect(rules).toContain(`d.discord.matches("${WEBHOOK_PATTERN}")`);
  });

  it("やることの期限の形と長さの上限がアプリと揃っている", () => {
    const m = rules.match(/function validTodo\(d\) \{[\s\S]*?\n    \}/);
    expect(m).not.toBeNull();
    const body = m![0];
    expect(body).toContain(`d.due.matches("${DUE_PATTERN}")`);
    expect(body).toContain(`shortString(d.title, 1, ${NAME_MAX})`);
    expect(body).toContain(`shortString(d.note, 0, ${NOTE_MAX})`);
    expect(body).toContain(`shortString(d.assignee, 0, ${PERSON_MAX})`);
  });
});
