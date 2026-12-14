// やること（2人で共有する ToDo）の決まりごと。画面と保存先には依存しない
import { nameKey } from "./model";

export interface Todo {
  id: string;
  title: string;
  note: string;
  /** 期限の日付（YYYY-MM-DD）。無ければ空 */
  due: string;
  /** やる人の呼び名。空なら「どちらでも」 */
  assignee: string;
  addedBy: string;
  done: boolean;
  createdAt: number; // ミリ秒
  doneAt: number | null;
}

/**
 * 期限の日付の形。firestore.rules の validTodo も同じ文字列で確かめる
 * （rules に書き写しやすいよう、バックスラッシュを使わない書き方にしている）
 */
export const DUE_PATTERN = "^[0-9]{4}-[0-9]{2}-[0-9]{2}$";
const DUE_RE = new RegExp(DUE_PATTERN);

/** 期限の日付として正しい形か（存在しない日も弾く） */
export function isDue(v: unknown): v is string {
  if (typeof v !== "string" || !DUE_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** 端末の暦日で YYYY-MM-DD を作る */
export function dateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(ms: number, days: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** 期限の表示。「12/20（土）」。今年でなければ年も付ける */
export function dueLabel(due: string, now: number): string {
  if (!isDue(due)) return "";
  const [y, m, d] = due.split("-").map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const md = `${m}/${d}（${w}）`;
  return y === new Date(now).getFullYear() ? md : `${y}/${md}`;
}

/** 足す欄ですぐ選べる期限。今週末は次の土曜（土日は今日） */
export function quickDues(now: number): { label: string; due: string }[] {
  const day = new Date(now).getDay();
  const weekend = day === 6 || day === 0 ? now : addDays(now, 6 - day);
  const list = [
    { label: "今日", due: dateKey(now) },
    { label: "明日", due: dateKey(addDays(now, 1)) },
    { label: "今週末", due: dateKey(weekend) },
  ];
  // 土日は今週末が今日、金曜は明日と同じ日になるので、同じ日は1つだけ出す
  return list.filter((q, i) => list.findIndex((x) => x.due === q.due) === i);
}

export type TodoGroupKind = "overdue" | "today" | "tomorrow" | "later" | "none";

export interface TodoGroup {
  kind: TodoGroupKind;
  label: string;
  todos: Todo[];
}

const GROUP_LABELS: Record<TodoGroupKind, string> = {
  overdue: "期限を過ぎた",
  today: "今日まで",
  tomorrow: "明日まで",
  later: "これから",
  none: "期限なし",
};

/** 期限からどの見出しに入るかを決める */
export function todoGroupKind(due: string, now: number): TodoGroupKind {
  if (!isDue(due)) return "none";
  const today = dateKey(now);
  if (due < today) return "overdue";
  if (due === today) return "today";
  if (due === dateKey(addDays(now, 1))) return "tomorrow";
  return "later";
}

/** まだ終わっていないやることを期限の見出しごとにまとめる。期限の近い順、同じ日なら足した順 */
export function groupTodos(todos: Todo[], now: number): TodoGroup[] {
  const open = todos
    .filter((t) => !t.done)
    .sort((a, b) => {
      const ad = isDue(a.due) ? a.due : "9999";
      const bd = isDue(b.due) ? b.due : "9999";
      return ad < bd ? -1 : ad > bd ? 1 : a.createdAt - b.createdAt;
    });
  const kinds: TodoGroupKind[] = ["overdue", "today", "tomorrow", "later", "none"];
  return kinds
    .map((kind) => ({ kind, label: GROUP_LABELS[kind], todos: open.filter((t) => todoGroupKind(t.due, now) === kind) }))
    .filter((g) => g.todos.length > 0);
}

/** 終わったやること。終えたのが新しい順 */
export function doneTodos(todos: Todo[]): Todo[] {
  return todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? b.createdAt) - (a.doneAt ?? a.createdAt));
}

/** 同じやることがまだ終わらずにあれば返す */
export function findOpenTodo(todos: Todo[], title: string): Todo | undefined {
  const key = nameKey(title);
  return todos.find((t) => !t.done && nameKey(t.title) === key);
}

/**
 * 担当に選べる名前。自分を先頭に、リストに出てくる名前（足した人・担当）を新しく出た順に。
 * 相手が名前を付けていなければ、自分だけになる
 */
export function personChoices(me: string, names: string[], limit = 4): string[] {
  const out: string[] = [];
  for (const n of [me, ...names]) {
    const v = n.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out.slice(0, limit);
}
