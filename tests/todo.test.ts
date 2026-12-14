import { describe, expect, it } from "vitest";
import {
  dateKey,
  doneTodos,
  dueLabel,
  findOpenTodo,
  groupTodos,
  isDue,
  personChoices,
  quickDues,
  todoGroupKind,
  type Todo,
} from "../src/todo";

// 2026-12-16（水）の昼
const NOW = new Date(2026, 11, 16, 12, 0).getTime();

const todo = (title: string, p: Partial<Todo> = {}): Todo => ({
  id: title,
  title,
  note: "",
  due: "",
  assignee: "",
  addedBy: "たろう",
  done: false,
  createdAt: 0,
  doneAt: null,
  ...p,
});

describe("isDue", () => {
  it("YYYY-MM-DD の実在する日だけ通す", () => {
    expect(isDue("2026-12-16")).toBe(true);
    expect(isDue("2026-02-30")).toBe(false);
    expect(isDue("2026-1-5")).toBe(false);
    expect(isDue("")).toBe(false);
    expect(isDue(null)).toBe(false);
  });
});

describe("dueLabel", () => {
  it("今年なら月日と曜日", () => {
    expect(dueLabel("2026-12-19", NOW)).toBe("12/19（土）");
  });
  it("ほかの年なら年も付ける", () => {
    expect(dueLabel("2027-01-05", NOW)).toBe("2027/1/5（火）");
  });
  it("形が違えば空", () => {
    expect(dueLabel("あした", NOW)).toBe("");
  });
});

describe("quickDues", () => {
  it("平日は今日・明日・次の土曜", () => {
    expect(quickDues(NOW)).toEqual([
      { label: "今日", due: "2026-12-16" },
      { label: "明日", due: "2026-12-17" },
      { label: "今週末", due: "2026-12-19" },
    ]);
  });
  it("金曜は今週末が明日と同じなので出さない", () => {
    const fri = new Date(2026, 11, 18, 9).getTime();
    expect(quickDues(fri).map((q) => q.label)).toEqual(["今日", "明日"]);
  });
  it("土日は今週末が今日と同じなので出さない", () => {
    const sun = new Date(2026, 11, 20, 9).getTime();
    expect(quickDues(sun).map((q) => q.label)).toEqual(["今日", "明日"]);
  });
  it("月末をまたいでも日付が合う", () => {
    const end = new Date(2026, 11, 31, 23, 30).getTime();
    expect(quickDues(end)[1]).toEqual({ label: "明日", due: "2027-01-01" });
  });
});

describe("todoGroupKind", () => {
  it("期限で見出しを分ける", () => {
    expect(todoGroupKind("2026-12-15", NOW)).toBe("overdue");
    expect(todoGroupKind("2026-12-16", NOW)).toBe("today");
    expect(todoGroupKind("2026-12-17", NOW)).toBe("tomorrow");
    expect(todoGroupKind("2026-12-25", NOW)).toBe("later");
    expect(todoGroupKind("", NOW)).toBe("none");
  });
  it("夜遅くでも端末の暦日で比べる", () => {
    const late = new Date(2026, 11, 16, 23, 59).getTime();
    expect(dateKey(late)).toBe("2026-12-16");
    expect(todoGroupKind("2026-12-16", late)).toBe("today");
  });
});

describe("groupTodos", () => {
  it("期限の近い順に見出しでまとめ、終わったものは入れない", () => {
    const list = [
      todo("期限なしA", { createdAt: 2 }),
      todo("来週", { due: "2026-12-23" }),
      todo("昨日", { due: "2026-12-15" }),
      todo("今週", { due: "2026-12-19" }),
      todo("期限なしB", { createdAt: 1 }),
      todo("今日", { due: "2026-12-16" }),
      todo("済み", { due: "2026-12-16", done: true }),
    ];
    const groups = groupTodos(list, NOW);
    expect(groups.map((g) => [g.label, g.todos.map((t) => t.title)])).toEqual([
      ["期限を過ぎた", ["昨日"]],
      ["今日まで", ["今日"]],
      ["これから", ["今週", "来週"]],
      ["期限なし", ["期限なしB", "期限なしA"]],
    ]);
  });
});

describe("doneTodos", () => {
  it("終えたのが新しい順", () => {
    const list = [todo("a", { done: true, doneAt: 1 }), todo("b", { done: true, doneAt: 3 }), todo("c")];
    expect(doneTodos(list).map((t) => t.title)).toEqual(["b", "a"]);
  });
});

describe("findOpenTodo", () => {
  it("まだ終わっていない同じやることを見つける（全角半角・カタカナひらがなは同じ扱い）", () => {
    const list = [todo("ゴミ出し", { done: true }), todo("ごみだし")];
    expect(findOpenTodo(list, "ゴミダシ")?.title).toBe("ごみだし");
    expect(findOpenTodo([todo("ゴミ出し", { done: true })], "ゴミ出し")).toBeUndefined();
  });
});

describe("personChoices", () => {
  it("自分を先頭に、空と重なりを除いて4人まで", () => {
    expect(personChoices("たろう", ["はなこ", "", "たろう", "はなこ", "a", "b", "c"])).toEqual(["たろう", "はなこ", "a", "b"]);
  });
  it("自分が名前なしで相手もいなければ空", () => {
    expect(personChoices("", ["", ""])).toEqual([]);
  });
});
