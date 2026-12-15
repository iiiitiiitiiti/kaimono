import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  allStores,
  checkedBySection,
  checkedItems,
  cleanName,
  cleanStore,
  cleanWebhook,
  customStores,
  findOpenDuplicate,
  groupBySection,
  guessSection,
  keyFromHash,
  LOG_DAYS,
  logByDay,
  NOTE_MAX,
  NAME_MAX,
  PERSON_MAX,
  personColor,
  SECTIONS,
  sortStores,
  STORE_MAX,
  suggestions,
  timeLabel,
  type AddLog,
  type HistoryEntry,
  type Item,
  type Section,
} from "./model";
import { flushSync } from "react-dom";
import {
  doneTodos,
  dueLabel,
  findOpenTodo,
  groupTodos,
  personChoices,
  isDue,
  quickDues,
  todoGroupKind,
  type Todo,
} from "./todo";
import { useKeyboardFirst } from "./keyboardFirst";
import { useList, type TodoFields } from "./useList";

/** 担当に選ぶ名前の候補。リストに出てくる名前を新しく出た順に（改名した人の古い名前は後ろへ回る） */
function recentNames(items: Item[], logs: AddLog[], todos: Todo[]): string[] {
  const seen: { name: string; at: number }[] = [
    ...logs.map((l) => ({ name: l.addedBy, at: l.at })),
    ...items.map((i) => ({ name: i.addedBy, at: i.createdAt })),
    ...todos.flatMap((t) => [
      { name: t.addedBy, at: t.createdAt },
      { name: t.assignee, at: t.createdAt },
    ]),
  ];
  return seen.sort((a, b) => b.at - a.at).map((x) => x.name);
}

/** お店の見出しの印の色。自分で入れたお店はどれも同じ色 */
function storeClass(s: Section): string {
  const i = (SECTIONS as readonly string[]).indexOf(s);
  return i >= 0 ? `sec-${i}` : "sec-custom";
}

const STORE_KEY = "kaimono:key";
const STORE_ME = "kaimono:me";
const STORE_TAB = "kaimono:tab";

type Tab = "shop" | "todo";

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 保存できない環境ではその場限りで使う */
  }
};

/**
 * 鍵は URL の #k=… から取り、端末にも覚える。
 * iPhone はホーム画面に置いたアプリと Safari で保存場所が別なので、URL からは消さない。
 * 覚えた鍵で開いたときは URL に戻し、そのままホーム画面に置けるようにする。
 */
function loadKey(): string | null {
  const fromHash = keyFromHash(window.location.hash);
  if (fromHash) {
    write(STORE_KEY, fromHash);
    return fromHash;
  }
  const stored = read(STORE_KEY);
  if (stored && /^[0-9a-f]{32}$/.test(stored)) {
    window.history.replaceState(null, "", `#k=${stored}`);
    return stored;
  }
  return null;
}

export function App() {
  const [listKey, setListKey] = useState<string | null>(loadKey);
  const [me, setMe] = useState<string | null>(() => read(STORE_ME));

  useEffect(() => {
    const onHash = () => {
      const k = keyFromHash(window.location.hash);
      if (k) {
        write(STORE_KEY, k);
        setListKey(k);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const saveMe = (name: string) => {
    const v = name.normalize("NFKC").trim().slice(0, PERSON_MAX);
    write(STORE_ME, v);
    setMe(v);
  };

  const useLink = (key: string) => {
    write(STORE_KEY, key);
    window.history.replaceState(null, "", `#k=${key}`);
    setListKey(key);
  };

  if (!listKey) return <NoKey onKey={useLink} />;
  if (me === null) return <NameSetup onDone={saveMe} />;
  return <ListScreen listKey={listKey} me={me} onMe={saveMe} onKey={useLink} />;
}

/* ---------- 鍵が無いとき ---------- */

function LinkInput({ onKey }: { onKey: (k: string) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const hashPart = text.includes("#") ? text.slice(text.indexOf("#")) : `#k=${text.trim()}`;
    const key = keyFromHash(hashPart);
    if (!key) {
      setError("リンクの形が違います。届いたリンクをそのまま貼ってください");
      return;
    }
    onKey(key);
  };
  return (
    <form className="link-form" onSubmit={submit}>
      <label htmlFor="link">届いたリンクを貼る</label>
      <div className="row">
        <input id="link" value={text} onChange={(e) => setText(e.target.value)} inputMode="url" autoComplete="off" />
        <button className="btn primary" type="submit">
          開く
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function NoKey({ onKey, denied = false }: { onKey: (k: string) => void; denied?: boolean }) {
  return (
    <main className="center-screen">
      <Logo />
      <h1>{denied ? "このリンクでは開けません" : "ふたりの買い物リスト"}</h1>
      <p>{denied ? "届いたリンクをもう一度開いてください。" : "一緒に使う人から届いたリンクを開いてください。"}</p>
      <LinkInput onKey={onKey} />
    </main>
  );
}

function NameSetup({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <main className="center-screen">
      <Logo />
      <h1>あなたの呼び名</h1>
      <p>足した物の横とやることの担当に出ます。</p>
      <form
        className="link-form"
        onSubmit={(e) => {
          e.preventDefault();
          onDone(name);
        }}
      >
        <label htmlFor="me" className="sr-only">
          呼び名
        </label>
        <div className="row">
          <input id="me" value={name} maxLength={PERSON_MAX} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className="btn primary" type="submit" disabled={!name.trim()}>
            はじめる
          </button>
        </div>
        <button className="btn ghost" type="button" onClick={() => onDone("")}>
          名前なしではじめる
        </button>
      </form>
    </main>
  );
}

/* ---------- リスト ---------- */

interface ToastState {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

function ListScreen({
  listKey,
  me,
  onMe,
  onKey,
}: {
  listKey: string;
  me: string;
  onMe: (v: string) => void;
  onKey: (k: string) => void;
}) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const showToast = useCallback((message: string, action?: ToastState["action"]) => {
    setToast({ id: Date.now(), message, action });
  }, []);
  const clearToast = useCallback(() => setToast(null), []);
  // 保存の失敗は別に出す（同じ枠だと「取り消す」の案内を消してしまう）
  const [error, setError] = useState<ToastState | null>(null);
  const clearError = useCallback(() => setError(null), []);
  const onWriteError = useCallback(
    () => setError({ id: Date.now(), message: "保存できませんでした。つながってからもう一度試してください" }),
    [],
  );
  const { items, todos, history, logs, stores: savedStores, webhook, state, actions } = useList(listKey, onWriteError);
  const storeChoices = allStores(savedStores, items);

  // 買う物とやることの切り替え。最後に見た方を端末に覚える（どちらの残りの数もタブに出すので、隠れて気づかないことはない）
  const [tab, setTabState] = useState<Tab>(() => (read(STORE_TAB) === "todo" ? "todo" : "shop"));
  const setTab = (t: Tab) => {
    if (t === tab) return;
    write(STORE_TAB, t);
    setSwiped(null);
    setTabState(t);
    // 2つのリストで同じ欄をスクロールしているので、切り替えたら先頭から見せる
    document.querySelector(".list-area")?.scrollTo({ top: 0 });
  };
  // 期限の「今日」。開いたまま日をまたいでも合うよう、画面に戻ったときと1分ごとに取り直す
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(tick, 60000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
  const todoGroups = groupTodos(todos, now);
  const todoDone = doneTodos(todos);
  const todoCount = todos.filter((t) => !t.done).length;
  const people = personChoices(me, recentNames(items, logs, todos));
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);

  const [editing, setEditing] = useState<Item | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<string | null>(null);
  // 左になぞってボタンを出している行（同時に開くのは1行だけ）
  const [swiped, setSwiped] = useState<string | null>(null);
  useEffect(() => {
    if (!swiped) return;
    // ほかの場所に触れたら閉じる
    const close = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(`#item-${CSS.escape(swiped)}`)) setSwiped(null);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [swiped]);
  const inputRef = useRef<HTMLInputElement>(null);
  const proxyRef = useRef<HTMLInputElement>(null);

  // お店で絞る。選んだお店は覚えない（家で開いたときに品物が隠れていると、足し忘れや二重に足す元になる）
  const [store, setStore] = useState<Section | null>(null);
  const stores = sortStores(items.map((i) => i.section));
  // 選んだお店の品物が無くなったら（お店が1つだけになったときも）全部に戻す
  const shown = store && stores.length > 1 && stores.includes(store) ? store : null;
  const inShown = (i: Item) => !shown || i.section === shown;

  const groups = groupBySection(items.filter(inShown));
  const basket = checkedItems(items.filter(inShown));
  const basketGroups = checkedBySection(items.filter(inShown));
  const openCount = items.filter((i) => !i.checked).length;

  // かごに入れる（やることを終える）ときは、行を縮めてから移す（並びが一瞬で飛ばないように）
  const checkRow = (id: string, checked: boolean, toggle: () => void) => {
    if (checked) {
      toggle();
      return;
    }
    // 押した行が消えてもキーボード操作の位置を見失わないよう、次の行（無ければ前の行）へ移す
    const checks = Array.from(document.querySelectorAll<HTMLButtonElement>(".group:not(.basket) .check"));
    const at = checks.findIndex((b) => b.closest("li")?.id === `item-${id}`);
    const nextBtn = checks[at + 1] ?? checks[at - 1] ?? null;
    const hadFocus = document.activeElement === checks[at];
    setLeaving((s) => new Set(s).add(id));
    window.setTimeout(() => {
      if (hadFocus) (nextBtn ?? document.querySelector<HTMLElement>(".list-area"))?.focus({ preventScroll: true });
      toggle();
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }, 320);
  };
  const check = (item: Item) => checkRow(item.id, item.checked, () => actions.toggle(item));
  const checkTodo = (todo: Todo) => checkRow(todo.id, todo.done, () => actions.toggleTodo(todo));

  const removeTodosWithUndo = (list: Todo[], message: string) => {
    if (list.length === 0) return;
    actions.removeTodos(list);
    showToast(message, { label: "取り消す", run: () => actions.restoreTodos(list) });
  };
  const todoRow = (t: Todo): RowView => {
    const kind = todoGroupKind(t.due, now);
    const date = dueLabel(t.due, now);
    return {
      id: t.id,
      name: t.title,
      note: t.note,
      checked: t.done,
      who: t.assignee,
      // 「今日まで」「明日まで」の見出しの中では日付を繰り返さない
      due:
        date && (t.done || kind === "overdue" || kind === "later")
          ? { text: `${date}まで`, tone: !t.done && kind === "overdue" ? "overdue" : "plain" }
          : undefined,
    };
  };

  const removeWithUndo = (list: Item[], message: string) => {
    if (list.length === 0) return;
    actions.remove(list);
    showToast(message, { label: "取り消す", run: () => actions.restore(list) });
  };

  const highlight = (id: string) => {
    // 絞っていて隠れている行なら、先に全部へ戻してから光らせる
    const target = items.find((i) => i.id === id);
    if (target && !inShown(target)) flushSync(() => setStore(null));
    setFlash(id);
    document.getElementById(`item-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
  };

  if (state === "denied") return <NoKey onKey={onKey} denied />;

  return (
    <div className="app">
      {/*
        指で足す欄を押したとき、先にキーボードを出すための見えない欄（keyboardFirst.ts）。
        画面の上端に置くため .app の直下に置く（足す欄の中だと足す欄の上端になる）。キーボードの種類は本物と揃える
      */}
      {/* 読み上げで選ばれると本物へ移れないので、読み上げからは隠す */}
      <input ref={proxyRef} className="keyboard-proxy" tabIndex={-1} aria-hidden="true" autoComplete="off" enterKeyHint="done" />
      <header className="top">
        <div className="top-inner">
          <h1 className="title">
            <Logo small check={tab === "todo"} />
            {tab === "todo" ? "やること" : "かいもの"}
          </h1>
          <p className="count" aria-live="polite">
            {state === "ready"
              ? tab === "shop"
                ? openCount > 0
                  ? `あと ${openCount} 品`
                  : ""
                : todoCount > 0
                  ? `あと ${todoCount} 件`
                  : ""
              : ""}
          </p>
          <button className="icon-btn" type="button" onClick={() => setMenuOpen(true)} aria-label="メニュー" aria-haspopup="dialog">
            <MenuIcon />
          </button>
        </div>
        <div className="tabs" role="tablist" aria-label="リスト">
          {(
            [
              ["shop", "買うもの", openCount],
              ["todo", "やること", todoCount],
            ] as const
          ).map(([t, label, n]) => (
            <button
              key={t}
              id={`tab-${t}`}
              className="tab"
              type="button"
              role="tab"
              aria-selected={tab === t}
              aria-controls="list-panel"
              onClick={() => setTab(t)}
            >
              {label}
              {state === "ready" && n > 0 && <span className="tab-count">{n}</span>}
            </button>
          ))}
        </div>
      </header>

      <main className="list-area" tabIndex={-1} id="list-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "todo" ? (
          <div className="list-content" key="todo">
            {state === "loading" && <p className="status">読み込み中…</p>}
            {state === "offline-timeout" && (
              <div className="status">
                <p>つながりません。電波のよい所で開き直してください。</p>
                <button className="btn" type="button" onClick={() => window.location.reload()}>
                  開き直す
                </button>
              </div>
            )}
            {state === "ready" && todoGroups.length === 0 && todoDone.length === 0 && <p className="empty">やることはありません</p>}
            {state === "ready" && todoGroups.length === 0 && todoDone.length > 0 && <p className="empty">全部終わりました</p>}
            {todoGroups.map((g) => (
              <section key={g.kind} className="group" aria-labelledby={`todo-h-${g.kind}`}>
                <h2 id={`todo-h-${g.kind}`} className={`sec todo-${g.kind}`}>
                  {g.label}
                </h2>
                <ul className="items">
                  {g.todos.map((t) => (
                    <ItemRow
                      key={t.id}
                      item={todoRow(t)}
                      leaving={leaving.has(t.id)}
                      flash={flash === t.id}
                      swiped={swiped === t.id}
                      onSwipe={(open) => setSwiped(open ? t.id : null)}
                      onCheck={() => checkTodo(t)}
                      onEdit={() => setEditingTodo(t)}
                      onDelete={() => removeTodosWithUndo([t], `「${t.title}」を消しました`)}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {todoDone.length > 0 && (
              <details className="group basket">
                <summary className="basket-head">
                  <h2 className="sec">
                    終わった <span className="badge">{todoDone.length}</span>
                  </h2>
                </summary>
                <button
                  className="basket-clear"
                  type="button"
                  onClick={() => removeTodosWithUndo(todoDone, `${todoDone.length}件をリストから消しました`)}
                >
                  まとめて消す
                </button>
                <ul className="items">
                  {todoDone.map((t) => (
                    <ItemRow
                      key={t.id}
                      item={todoRow(t)}
                      leaving={false}
                      flash={flash === t.id}
                      swiped={swiped === t.id}
                      onSwipe={(open) => setSwiped(open ? t.id : null)}
                      onCheck={() => checkTodo(t)}
                      onEdit={() => setEditingTodo(t)}
                      onDelete={() => removeTodosWithUndo([t], `「${t.title}」を消しました`)}
                    />
                  ))}
                </ul>
              </details>
            )}
          </div>
        ) : (
          <div className="list-content" key="shop">
            {state === "loading" && <p className="status">読み込み中…</p>}
            {state === "offline-timeout" && (
              <div className="status">
                <p>つながりません。電波のよい所で開き直してください。</p>
                <button className="btn" type="button" onClick={() => window.location.reload()}>
                  開き直す
                </button>
              </div>
            )}
            {state === "ready" && stores.length > 1 && (
              <details className="fold filter">
                <summary>
                  お店で絞る
                  {shown && <span className="filter-now">{shown}</span>}
                </summary>
                <div className="filter-chips" role="group" aria-label="お店で絞る">
                  <button className="chip" type="button" aria-pressed={!shown} onClick={() => setStore(null)}>
                    全部
                  </button>
                  {stores.map((s) => (
                    <button key={s} className="chip" type="button" aria-pressed={shown === s} onClick={() => setStore(s)}>
                      {s}
                      <span className="chip-count">{items.filter((i) => i.section === s && !i.checked).length}</span>
                    </button>
                  ))}
                </div>
              </details>
            )}
            {state === "ready" && groups.length === 0 && basket.length === 0 && <p className="empty">買うものはありません</p>}
            {state === "ready" && groups.length === 0 && basket.length > 0 && <p className="empty">全部買いました</p>}

            {groups.map((g, gi) => (
              <section key={g.section} className="group" aria-labelledby={`sec-h-${gi}`}>
                <h2 id={`sec-h-${gi}`} className={`sec ${storeClass(g.section)}`}>
                  {g.section}
                </h2>
                <ul className="items">
                  {g.items.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={itemRow(item)}
                      leaving={leaving.has(item.id)}
                      flash={flash === item.id}
                      swiped={swiped === item.id}
                      onSwipe={(open) => setSwiped(open ? item.id : null)}
                      onCheck={() => check(item)}
                      onEdit={() => setEditing(item)}
                      onDelete={() => removeWithUndo([item], `「${item.name}」を消しました`)}
                    />
                  ))}
                </ul>
              </section>
            ))}

            {basket.length > 0 && (
              // 買った物はふだん畳んでおく。「まとめて消す」は見出しの右に置く（見出しと品物の間を空けないため）
              <details className="group basket">
                <summary className="basket-head">
                  <h2 className="sec">
                    購入済み <span className="badge">{basket.length}</span>
                  </h2>
                </summary>
                <button className="basket-clear" type="button" onClick={() => removeWithUndo(basket, `${basket.length}品をリストから消しました`)}>
                  まとめて消す
                </button>
                {basketGroups.map((g, gi) => (
                  <section key={g.section} className="basket-group" aria-labelledby={`done-h-${gi}`}>
                    <h3 id={`done-h-${gi}`} className="sec">
                      {g.section}
                    </h3>
                    <ul className="items">
                      {g.items.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={itemRow(item)}
                          leaving={false}
                          flash={flash === item.id}
                          swiped={swiped === item.id}
                          onSwipe={(open) => setSwiped(open ? item.id : null)}
                          onCheck={() => check(item)}
                          onEdit={() => setEditing(item)}
                          onDelete={() => removeWithUndo([item], `「${item.name}」を消しました`)}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </details>
            )}
          </div>
        )}
      </main>

      {tab === "todo" ? (
        <TodoAdder
          inputRef={inputRef}
          proxyRef={proxyRef}
          people={people}
          now={now}
          onAdd={(f) => {
            const dup = findOpenTodo(todos, f.title);
            if (dup) {
              highlight(dup.id);
              showToast(`「${dup.title}」はもう入っています`);
            } else {
              actions.addTodo(f, me);
            }
          }}
        />
      ) : (
        <Adder
          inputRef={inputRef}
          proxyRef={proxyRef}
          items={items}
          history={history}
          stores={storeChoices}
          onAdd={(name, section, note) => {
            const dup = findOpenDuplicate(items, name);
            if (dup) {
              highlight(dup.id);
              showToast(`「${dup.name}」はもう入っています`);
            } else {
              actions.add(name, section, note, me);
              // 絞っているお店と違う物を足したら、足した物が見えるよう全部に戻す
              if (shown && section !== shown) setStore(null);
            }
            return true;
          }}
          onQuickAdd={(h) => {
            const id = actions.add(h.name, h.section, "", me);
            if (shown && h.section !== shown) setStore(null);
            showToast(`「${h.name}」を足しました`, {
              label: "取り消す",
              run: () => actions.remove([{ id } as Item]),
            });
          }}
        />
      )}

      {editing && (
        <EditDialog
          item={items.find((i) => i.id === editing.id) ?? editing}
          stores={storeChoices}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            actions.edit(editing, next);
            setEditing(null);
          }}
          onDelete={() => {
            const target = items.find((i) => i.id === editing.id) ?? editing;
            setEditing(null);
            removeWithUndo([target], `「${target.name}」を消しました`);
          }}
        />
      )}

      {editingTodo && (
        <TodoEditDialog
          todo={todos.find((t) => t.id === editingTodo.id) ?? editingTodo}
          people={people}
          now={now}
          onClose={() => setEditingTodo(null)}
          onSave={(next) => {
            actions.editTodo(editingTodo, next);
            setEditingTodo(null);
          }}
          onDelete={() => {
            const target = todos.find((t) => t.id === editingTodo.id) ?? editingTodo;
            setEditingTodo(null);
            removeTodosWithUndo([target], `「${target.title}」を消しました`);
          }}
        />
      )}

      {menuOpen && (
        <MenuDialog
          me={me}
          onMe={onMe}
          history={history}
          logs={logs}
          items={items}
          customStores={customStores(savedStores, items)}
          webhook={webhook}
          onSetWebhook={(url) => actions.setWebhook(url)}
          onTestWebhook={(url) => actions.testNotify(url)}
          onForget={(h) => actions.forgetHistory(h)}
          onRemoveStore={(name) => {
            actions.removeStore(name, items, history);
            showToast(`「${name}」を消しました`);
          }}
          onClose={() => setMenuOpen(false)}
          onToast={showToast}
        />
      )}

      <div className="toast-area" aria-live="polite">
        {error && <Toast key={`error-${error.id}`} toast={error} onDone={clearError} />}
        {toast && <Toast key={toast.id} toast={toast} onDone={clearToast} />}
      </div>
    </div>
  );
}

/** 左になぞったときに出すボタンの幅の合計 */
const SWIPE_W = 144;

/** 行に出す中身。買う物とやることで共用する */
interface RowView {
  id: string;
  name: string;
  note: string;
  checked: boolean;
  /** 右端に出す名前（買う物は足した人、やることは担当） */
  who: string;
  /** 名前の下に出す期限 */
  due?: { text: string; tone: "overdue" | "plain" };
}

const itemRow = (i: Item): RowView => ({ id: i.id, name: i.name, note: i.note, checked: i.checked, who: i.addedBy });

function ItemRow({
  item,
  leaving,
  flash,
  swiped,
  onSwipe,
  onCheck,
  onEdit,
  onDelete,
}: {
  item: RowView;
  leaving: boolean;
  flash: boolean;
  swiped: boolean;
  onSwipe: (open: boolean) => void;
  onCheck: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const checked = item.checked || leaving;
  const rowRef = useRef<HTMLDivElement>(null);
  const gesture = useRef({ id: -1, x: 0, y: 0, base: 0, offset: 0, mode: "idle" as "idle" | "pending" | "drag", eatClick: false });

  const place = (x: number, animate: boolean) => {
    const el = rowRef.current;
    if (!el) return;
    el.classList.toggle("dragging", !animate);
    el.style.transform = x ? `translateX(${x}px)` : "";
  };
  useEffect(() => {
    if (gesture.current.mode !== "drag") place(swiped ? -SWIPE_W : 0, true);
  }, [swiped]);

  const onPointerDown = (e: React.PointerEvent) => {
    const g = gesture.current;
    g.eatClick = false;
    if (leaving || (e.pointerType === "mouse" && e.button !== 0)) return;
    Object.assign(g, { id: e.pointerId, x: e.clientX, y: e.clientY, base: swiped ? -SWIPE_W : 0, mode: "pending" });
    g.offset = g.base;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (e.pointerId !== g.id || g.mode === "idle") return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (g.mode === "pending") {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        g.mode = "idle"; // 縦になぞった＝スクロール
        return;
      }
      if (Math.abs(dx) <= 8) return;
      g.mode = "drag";
      rowRef.current?.setPointerCapture(e.pointerId);
    }
    let x = Math.min(0, g.base + dx);
    if (x < -SWIPE_W) x = -SWIPE_W + (x + SWIPE_W) / 3; // 出しきったあとは重くする
    g.offset = x;
    place(x, false);
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (e.pointerId !== g.id) return;
    const wasDrag = g.mode === "drag";
    g.mode = "idle";
    g.id = -1;
    if (wasDrag) {
      // なぞったあとの「押した」は行の中のボタンに渡さない
      g.eatClick = true;
      const open = g.offset < -SWIPE_W / 2;
      place(open ? -SWIPE_W : 0, true);
      if (open !== swiped) onSwipe(open);
    } else if (swiped && e.type === "pointerup") {
      // 開いている行を押したら、閉じるだけにする
      g.eatClick = true;
      onSwipe(false);
    }
  };

  return (
    <li id={`item-${item.id}`} className={`item-wrap${leaving ? " leaving" : ""}`}>
      <div className="swipe">
        <div className="swipe-actions" aria-hidden={!swiped}>
          <button
            type="button"
            className="swipe-edit"
            tabIndex={swiped ? 0 : -1}
            onClick={() => {
              onSwipe(false);
              onEdit();
            }}
          >
            直す
          </button>
          <button
            type="button"
            className="swipe-delete"
            tabIndex={swiped ? 0 : -1}
            onClick={() => {
              onSwipe(false);
              onDelete();
            }}
          >
            消す
          </button>
        </div>
        <div
          ref={rowRef}
          className={`item${checked ? " checked" : ""}${flash ? " flash" : ""}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={(e) => {
            if (!gesture.current.eatClick) return;
            gesture.current.eatClick = false;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <button
            className="check"
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={item.name}
            onClick={onCheck}
            disabled={leaving}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M7 12.5l3.2 3.2L17 9" />
            </svg>
          </button>
          <button className="item-body" type="button" onClick={onEdit} aria-label={`${item.name}を直す`}>
            <span className="name">{item.name}</span>
            {item.due && <span className={`due due-${item.due.tone}`}>{item.due.text}</span>}
            {item.note && <span className="note">{item.note}</span>}
          </button>
          {item.who && <span className={`who who-${personColor(item.who)}`}>{item.who}</span>}
        </div>
      </div>
    </li>
  );
}

/* ---------- 足す欄 ---------- */

function Adder({
  inputRef,
  proxyRef,
  items,
  history,
  stores,
  onAdd,
  onQuickAdd,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  proxyRef: React.RefObject<HTMLInputElement | null>;
  items: Item[];
  history: HistoryEntry[];
  stores: Section[];
  onAdd: (name: string, section: Section, note: string) => boolean;
  onQuickAdd: (h: HistoryEntry) => void;
}) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Section | null>(null);
  const [focused, setFocused] = useState(false);
  const [picking, setPicking] = useState(false);
  // 「ほかのお店」を押したら、お店の名前を打つ欄を出す
  const [typingStore, setTypingStore] = useState(false);
  const [storeDraft, setStoreDraft] = useState("");
  const storeInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // お店を選んだあと、さっきまで打っていた欄へ戻す
  const lastFieldRef = useRef<HTMLInputElement | null>(null);
  useKeyboardFirst(formRef, proxyRef);

  const cleaned = cleanName(name);
  const section = picked ?? (cleaned ? guessSection(cleaned, history) : "その他");
  const chips = suggestions(history, items, name);
  const showPicker = picking && focused && !!cleaned;
  // 打ちかけのお店の名前があれば、それで足す
  const draftStore = typingStore ? cleanStore(storeDraft, stores) : null;
  const chosen = draftStore ?? section;
  const pickerStores = sortStores([...stores, section]);

  // お店のボタンを押しても入力欄からフォーカスを外さない（キーボードを閉じさせない）
  const keepFocus = (e: React.PointerEvent | React.MouseEvent) => {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement && formRef.current?.contains(a)) e.preventDefault();
  };
  const closeStoreInput = () => {
    setTypingStore(false);
    setStoreDraft("");
  };
  const confirmStore = () => {
    if (draftStore) setPicked(draftStore);
    closeStoreInput();
    backToField();
  };
  const backToField = () => {
    const f = lastFieldRef.current;
    if (f && document.contains(f) && document.activeElement !== f) f.focus({ preventScroll: true });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!cleaned) return;
    if (onAdd(cleaned, chosen, note.normalize("NFKC").trim().slice(0, NOTE_MAX))) {
      setName("");
      setNote("");
      setPicked(null);
      setPicking(false);
      closeStoreInput();
    }
    inputRef.current?.focus();
  };

  return (
    <form
      ref={formRef}
      className={`adder${focused ? " open" : ""}`}
      onSubmit={submit}
      onFocus={(e) => {
        setFocused(true);
        // お店の名前を打つ欄は戻り先にしない（決めたら品名か数量の欄へ戻る）
        if (e.target instanceof HTMLInputElement && e.target !== storeInputRef.current) lastFieldRef.current = e.target;
      }}
      onBlur={(e) => {
        if (!formRef.current?.contains(e.relatedTarget as Node)) {
          setFocused(false);
          setPicking(false);
          closeStoreInput();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      {/* 一覧は足す欄の外に重ねる（足す欄の大きさが変わると、iPhone は入力中のカーソルを古い位置に描く） */}
      {showPicker && (
        <div id="section-picker" className="section-picker" role="group" aria-label="お店">
          <div className="section-picker-inner">
            {pickerStores.map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                aria-pressed={!draftStore && s === section}
                onPointerDown={keepFocus}
                onMouseDown={keepFocus}
                onClick={() => {
                  // 選んでも一覧は閉じない（選び直しやすくする。閉じるのはお店のボタンか、足したとき）
                  setPicked(s);
                  closeStoreInput();
                  backToField();
                }}
              >
                {s}
              </button>
            ))}
            {typingStore ? (
              <div className="store-input">
                <label htmlFor="new-store" className="sr-only">
                  お店の名前
                </label>
                <input
                  id="new-store"
                  ref={storeInputRef}
                  value={storeDraft}
                  maxLength={STORE_MAX}
                  onChange={(e) => setStoreDraft(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter は品物を足さず、お店を決めるだけにする
                    if (e.key === "Enter") {
                      e.preventDefault();
                      confirmStore();
                    }
                  }}
                  placeholder="お店の名前"
                  autoComplete="off"
                  enterKeyHint="done"
                />
                <button className="chip" type="button" disabled={!draftStore} onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={confirmStore}>
                  決める
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="chip chip-add"
                onPointerDown={keepFocus}
                onMouseDown={keepFocus}
                onClick={() => {
                  flushSync(() => setTypingStore(true));
                  storeInputRef.current?.focus({ preventScroll: true });
                }}
              >
                ＋ ほかのお店
              </button>
            )}
          </div>
        </div>
      )}
      <div className="adder-inner">
        {focused && chips.length > 0 && (
          <div className="chips" role="group" aria-label="よく買うもの">
            {chips.map((h) => (
              <button
                key={h.id}
                type="button"
                className="chip"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onQuickAdd(h);
                  setName("");
                  setPicked(null);
                  inputRef.current?.focus();
                }}
              >
                ＋ {h.name}
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <label htmlFor="new-name" className="sr-only">
            買うもの
          </label>
          <input
            id="new-name"
            ref={inputRef}
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => {
              setName(e.target.value);
              if (!e.target.value) {
                setPicked(null);
                setPicking(false);
              }
            }}
            placeholder="買うものを足す"
            autoComplete="off"
            enterKeyHint="done"
          />
          {/* 押しても入力欄から離れない。離れるとキーボードが閉じて足す欄が下へ動き、指を離す前にボタンが逃げる（2026-11-04 ユーザー指摘） */}
          <button className="btn primary add-btn" type="submit" disabled={!cleaned} onPointerDown={keepFocus} onMouseDown={keepFocus}>
            足す
          </button>
        </div>
        {cleaned && (
          <div className="row extra">
            <button
              type="button"
              className="section-btn"
              aria-label={`お店: ${chosen}`}
              aria-expanded={showPicker}
              aria-controls="section-picker"
              onPointerDown={keepFocus}
              onMouseDown={keepFocus}
              onClick={() => {
                setPicking((p) => !p);
                backToField();
              }}
            >
              <span>{chosen}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={showPicker ? "M7 14l5-5 5 5" : "M7 10l5 5 5-5"} />
              </svg>
            </button>
            <label htmlFor="new-note" className="sr-only">
              数量・メモ
            </label>
            <input id="new-note" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="数量・メモ" autoComplete="off" />
          </div>
        )}
      </div>
    </form>
  );
}

/* ---------- やることの足す欄 ---------- */

/** やることの足す欄。買う物の足す欄と同じくキーボードを閉じさせない作り（期限と担当は画面の中のボタンで選ぶ） */
function TodoAdder({
  inputRef,
  proxyRef,
  people,
  now,
  onAdd,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  proxyRef: React.RefObject<HTMLInputElement | null>;
  people: string[];
  now: number;
  onAdd: (f: TodoFields) => void;
}) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState("");
  const [focused, setFocused] = useState(false);
  const [picking, setPicking] = useState<"due" | "who" | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const lastFieldRef = useRef<HTMLInputElement | null>(null);
  useKeyboardFirst(formRef, proxyRef);

  const cleaned = cleanName(title);
  const quick = quickDues(now);
  const dueText = due ? (quick.find((q) => q.due === due)?.label ?? dueLabel(due, now)) : "期限なし";
  const whoText = assignee || "どちらでも";
  const showPicker = picking !== null && focused && !!cleaned;

  // ボタンを押しても入力欄からフォーカスを外さない（キーボードを閉じさせない）
  const keepFocus = (e: React.PointerEvent | React.MouseEvent) => {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement && formRef.current?.contains(a)) e.preventDefault();
  };
  const backToField = () => {
    const f = lastFieldRef.current;
    if (f && document.contains(f) && document.activeElement !== f) f.focus({ preventScroll: true });
  };
  const choose = (apply: () => void) => {
    apply();
    backToField();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!cleaned) return;
    onAdd({ title: cleaned, note: note.normalize("NFKC").trim().slice(0, NOTE_MAX), due, assignee });
    setTitle("");
    setNote("");
    setDue("");
    setAssignee("");
    setPicking(null);
    inputRef.current?.focus();
  };

  return (
    <form
      ref={formRef}
      className={`adder${focused ? " open" : ""}`}
      onSubmit={submit}
      onFocus={(e) => {
        setFocused(true);
        if (e.target instanceof HTMLInputElement) lastFieldRef.current = e.target;
      }}
      onBlur={(e) => {
        if (!formRef.current?.contains(e.relatedTarget as Node)) {
          setFocused(false);
          setPicking(null);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      {/* 一覧は足す欄の外に重ねる（足す欄の大きさが変わると、iPhone は入力中のカーソルを古い位置に描く） */}
      {showPicker && (
        <div id="todo-picker" className="section-picker" role="group" aria-label={picking === "due" ? "期限" : "担当"}>
          <div className="section-picker-inner">
            {picking === "due"
              ? [{ label: "期限なし", due: "" }, ...quick].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    className="chip"
                    aria-pressed={q.due === due}
                    onPointerDown={keepFocus}
                    onMouseDown={keepFocus}
                    onClick={() => choose(() => setDue(q.due))}
                  >
                    {q.label}
                  </button>
                ))
              : ["", ...people].map((p) => (
                  <button
                    key={p || "-"}
                    type="button"
                    className="chip"
                    aria-pressed={p === assignee}
                    onPointerDown={keepFocus}
                    onMouseDown={keepFocus}
                    onClick={() => choose(() => setAssignee(p))}
                  >
                    {p || "どちらでも"}
                  </button>
                ))}
            {picking === "due" && <p className="picker-hint">ほかの日は、足したあと「直す」で選べます</p>}
          </div>
        </div>
      )}
      <div className="adder-inner">
        <div className="row">
          <label htmlFor="new-todo" className="sr-only">
            やること
          </label>
          <input
            id="new-todo"
            ref={inputRef}
            value={title}
            maxLength={NAME_MAX}
            onChange={(e) => {
              setTitle(e.target.value);
              if (!e.target.value) setPicking(null);
            }}
            placeholder="やることを足す"
            autoComplete="off"
            enterKeyHint="done"
          />
          {/* 押しても入力欄から離れない（買う物の足す欄と同じ。2026-11-04 ユーザー指摘） */}
          <button className="btn primary add-btn" type="submit" disabled={!cleaned} onPointerDown={keepFocus} onMouseDown={keepFocus}>
            足す
          </button>
        </div>
        {cleaned && (
          <div className="row extra">
            {(
              [
                ["due", "期限", dueText],
                ["who", "担当", whoText],
              ] as const
            ).map(([kind, label, text]) => (
              <button
                key={kind}
                type="button"
                className="section-btn"
                aria-label={`${label}: ${text}`}
                aria-expanded={showPicker && picking === kind}
                aria-controls="todo-picker"
                onPointerDown={keepFocus}
                onMouseDown={keepFocus}
                onClick={() => {
                  setPicking((p) => (p === kind ? null : kind));
                  backToField();
                }}
              >
                <span>{text}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={showPicker && picking === kind ? "M7 14l5-5 5 5" : "M7 10l5 5 5-5"} />
                </svg>
              </button>
            ))}
            <label htmlFor="new-todo-note" className="sr-only">
              メモ
            </label>
            <input id="new-todo-note" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder="メモ" autoComplete="off" />
          </div>
        )}
      </div>
    </form>
  );
}

/* ---------- ダイアログ ---------- */

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const d = ref.current;
    d?.showModal();
    return () => {
      // 閉じたら開く前の場所へ戻す。その要素が消えていればリストへ
      if (opener && document.contains(opener)) opener.focus();
      else document.querySelector<HTMLElement>(".list-area")?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="dlg-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-inner">
        <div className="sheet-head">
          <h2 id="dlg-title">{title}</h2>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="閉じる">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** 直す画面の選択肢で「ほかのお店」を表す値（お店の名前に使えない長さにして重ならないようにする） */
const NEW_STORE = "\u0000".repeat(STORE_MAX + 1);

function EditDialog({
  item,
  stores,
  onClose,
  onSave,
  onDelete,
}: {
  item: Item;
  stores: Section[];
  onClose: () => void;
  onSave: (next: { name: string; section: Section; note: string }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [section, setSection] = useState<Section>(item.section);
  // 「ほかのお店」を選んだら、お店の名前を打つ欄を出す
  const [typingStore, setTypingStore] = useState(false);
  const [storeDraft, setStoreDraft] = useState("");
  const [note, setNote] = useState(item.note);
  const cleaned = cleanName(name);
  const draftStore = cleanStore(storeDraft, stores);
  const chosen = typingStore ? draftStore : section;
  return (
    <Dialog title="直す" onClose={onClose}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (cleaned && chosen) onSave({ name: cleaned, section: chosen, note: note.normalize("NFKC").trim().slice(0, NOTE_MAX) });
        }}
      >
        <label>
          <span>品名</span>
          <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </label>
        <label>
          <span>お店</span>
          <select
            value={typingStore ? NEW_STORE : section}
            onChange={(e) => {
              if (e.target.value === NEW_STORE) {
                setTypingStore(true);
              } else {
                setTypingStore(false);
                setSection(e.target.value);
              }
            }}
          >
            {stores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={NEW_STORE}>＋ ほかのお店</option>
          </select>
        </label>
        {typingStore && (
          <label>
            <span>お店の名前</span>
            <input value={storeDraft} maxLength={STORE_MAX} onChange={(e) => setStoreDraft(e.target.value)} autoComplete="off" autoFocus />
          </label>
        )}
        <label>
          <span>数量・メモ</span>
          <input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        </label>
        {item.addedBy && <p className="muted">{item.addedBy}が足しました</p>}
        <div className="actions">
          <button className="btn danger" type="button" onClick={onDelete}>
            消す
          </button>
          <button className="btn primary" type="submit" disabled={!cleaned || !chosen}>
            保存
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** やることを直す画面 */
function TodoEditDialog({
  todo,
  people,
  now,
  onClose,
  onSave,
  onDelete,
}: {
  todo: Todo;
  people: string[];
  now: number;
  onClose: () => void;
  onSave: (next: TodoFields) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(todo.title);
  const [due, setDue] = useState(todo.due);
  const [assignee, setAssignee] = useState(todo.assignee);
  const [note, setNote] = useState(todo.note);
  const cleaned = cleanName(title);
  // 相手が名前を変えたあとも、今の担当の名前は選べるように残す
  const choices = todo.assignee && !people.includes(todo.assignee) ? [...people, todo.assignee] : people;
  return (
    <Dialog title="直す" onClose={onClose}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (cleaned) onSave({ title: cleaned, note: note.normalize("NFKC").trim().slice(0, NOTE_MAX), due: isDue(due) ? due : "", assignee });
        }}
      >
        <label>
          <span>やること</span>
          <input value={title} maxLength={NAME_MAX} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
        </label>
        <div className="field">
          <label htmlFor="todo-due">期限</label>
          <div className="row">
            <input id="todo-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            <button className="btn" type="button" onClick={() => setDue("")} disabled={!due}>
              なし
            </button>
          </div>
          {isDue(due) && <p className="muted small">{dueLabel(due, now)}まで</p>}
        </div>
        <label>
          <span>担当</span>
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">どちらでも</option>
            {choices.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>メモ</span>
          <input value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} autoComplete="off" />
        </label>
        {todo.addedBy && <p className="muted">{todo.addedBy}が足しました</p>}
        <div className="actions">
          <button className="btn danger" type="button" onClick={onDelete}>
            消す
          </button>
          <button className="btn primary" type="submit" disabled={!cleaned}>
            保存
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** メニューの「Discord に知らせる」。入れた URL は2人で共有する */
function NotifyFold({
  webhook,
  onSet,
  onTest,
  onToast,
}: {
  webhook: string | null;
  onSet: (url: string | null) => void;
  onTest: (url: string) => Promise<boolean>;
  onToast: (m: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const cleaned = cleanWebhook(draft);
  const send = async (url: string) => {
    setBusy(true);
    const ok = await onTest(url);
    setBusy(false);
    return ok;
  };

  return (
    <details className="fold">
      <summary>Discord に知らせる{webhook ? "（オン）" : ""}</summary>
      {webhook ? (
        <>
          <p className="muted">足した買うものを Discord に知らせています</p>
          <div className="row">
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={async () => onToast((await send(webhook)) ? "Discord に送りました" : "送れませんでした")}
            >
              試しに送る
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => {
                onSet(null);
                onToast("知らせを止めました");
              }}
            >
              止める
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!cleaned) return;
            // 届くと分かってから2人の設定にする
            if (await send(cleaned)) {
              onSet(cleaned);
              setDraft("");
              onToast("Discord に知らせを始めました");
            } else {
              onToast("送れませんでした。URL を確かめてください");
            }
          }}
        >
          <p className="muted small">足した人の名前と品物が、Discord のチャンネルに届きます</p>
          <ol className="steps">
            <li>Discord で知らせたいチャンネルの設定を開く</li>
            <li>「連携サービス」から「ウェブフック」を作る</li>
            <li>「ウェブフック URL をコピー」を押して下に貼る</li>
          </ol>
          <label>
            <span>ウェブフック URL</span>
            <div className="row">
              <input
                type="url"
                inputMode="url"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="https://discord.com/api/webhooks/…"
              />
              <button className="btn" type="submit" disabled={!cleaned || busy}>
                始める
              </button>
            </div>
          </label>
          {draft.trim() !== "" && !cleaned && <p className="muted small">Discord のウェブフック URL を貼ってください</p>}
        </form>
      )}
    </details>
  );
}

function MenuDialog({
  me,
  onMe,
  history,
  logs,
  items,
  customStores,
  webhook,
  onSetWebhook,
  onTestWebhook,
  onForget,
  onRemoveStore,
  onClose,
  onToast,
}: {
  me: string;
  onMe: (v: string) => void;
  history: HistoryEntry[];
  logs: AddLog[];
  items: Item[];
  customStores: Section[];
  webhook: string | null;
  onSetWebhook: (url: string | null) => void;
  onTestWebhook: (url: string) => Promise<boolean>;
  onForget: (h: HistoryEntry) => void;
  onRemoveStore: (name: Section) => void;
  onClose: () => void;
  onToast: (m: string) => void;
}) {
  const [name, setName] = useState(me);
  const sorted = [...history].filter((h) => h.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"));
  const days = logByDay(logs, Date.now());
  const logCount = days.reduce((n, d) => n + d.entries.length, 0);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: "ふたりの買い物リスト", url });
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      onToast("リンクをコピーしました");
    } catch {
      onToast("コピーできませんでした");
    }
  };

  return (
    <Dialog title="メニュー" onClose={onClose}>
      <div className="fields">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onMe(name);
            onToast("呼び名を変えました");
          }}
        >
          <label>
            <span>あなたの呼び名</span>
            <div className="row">
              <input value={name} maxLength={PERSON_MAX} onChange={(e) => setName(e.target.value)} autoComplete="off" />
              <button className="btn" type="submit" disabled={name.trim() === me}>
                変える
              </button>
            </div>
          </label>
        </form>

        <button className="btn wide" type="button" onClick={share}>
          一緒に使う人へリンクを送る
        </button>

        <NotifyFold webhook={webhook} onSet={onSetWebhook} onTest={onTestWebhook} onToast={onToast} />

        <details className="fold">
          <summary>買うものの追加履歴（{logCount}）</summary>
          {days.length === 0 ? (
            <p className="muted">まだありません。足した買うものがここに残ります</p>
          ) : (
            <div className="log">
              {days.map((day) => (
                <section key={day.label}>
                  <h3 className="log-day">{day.label}</h3>
                  <ul>
                    {day.entries.map((l) => (
                      <li key={l.id}>
                        <span className="muted small log-time">{timeLabel(l.at)}</span>
                        <span className="log-body">
                          <span className="log-name">{l.name}</span>
                          <span className="log-meta">
                            <span className="muted small">{l.section}</span>
                            {l.addedBy && <span className={`who who-${personColor(l.addedBy)}`}>{l.addedBy}</span>}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <p className="muted small">{LOG_DAYS}日より前の分は消えます</p>
            </div>
          )}
        </details>

        <details className="fold">
          <summary>ホーム画面に置くには</summary>
          <ol className="steps">
            <li>このページを Safari で開く（LINE で開いたときは右下のメニューから「Safari で開く」）</li>
            <li>下の共有ボタンを押す</li>
            <li>「ホーム画面に追加」を選ぶ</li>
          </ol>
        </details>

        {customStores.length > 0 && (
          <details className="fold">
            <summary>お店の整理（{customStores.length}）</summary>
            <ul className="history">
              {customStores.map((s) => {
                const n = items.filter((i) => i.section === s).length;
                return (
                  <li key={s}>
                    <span>{s}</span>
                    {n > 0 && <span className="muted small">{n}品</span>}
                    <button
                      className="btn small"
                      type="button"
                      onClick={(e) => {
                        // 消した行のボタンが無くなっても、次の行（無ければ見出し）へ移る
                        const li = e.currentTarget.closest("li");
                        const next = (li?.nextElementSibling ?? li?.previousElementSibling)?.querySelector("button");
                        const summary = e.currentTarget.closest("details")?.querySelector("summary");
                        onRemoveStore(s);
                        window.setTimeout(() => (next && document.contains(next) ? next : summary)?.focus(), 0);
                      }}
                      aria-label={`${s}を消す`}
                    >
                      消す
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="muted small">消したお店の品物は「その他」へ移ります</p>
          </details>
        )}

        <details className="fold">
          <summary>よく買うものの整理（{sorted.length}）</summary>
          {sorted.length === 0 ? (
            <p className="muted">よく買うものはまだありません</p>
          ) : (
            <ul className="history">
              {sorted.map((h) => (
                <li key={h.id}>
                  <span>{h.name}</span>
                  <span className="muted small">{h.count}回</span>
                  <button
                    className="btn small"
                    type="button"
                    onClick={(e) => {
                      // 消した行のボタンが無くなっても、次の行（無ければ見出し）へ移る
                      const li = e.currentTarget.closest("li");
                      const next = (li?.nextElementSibling ?? li?.previousElementSibling)?.querySelector("button");
                      const summary = e.currentTarget.closest("details")?.querySelector("summary");
                      onForget(h);
                      window.setTimeout(() => (next && document.contains(next) ? next : summary)?.focus(), 0);
                    }}
                    aria-label={`${h.name}を候補から消す`}
                  >
                    消す
                  </button>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </Dialog>
  );
}

/* ---------- トースト ---------- */

function Toast({ toast, onDone }: { toast: ToastState; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, toast.action ? 6000 : 3000);
    return () => window.clearTimeout(t);
  }, [toast, onDone]);
  return (
    <div className="toast">
      <span>{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.action!.run();
            onDone();
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

/* ---------- アイコン ---------- */

function Logo({ small = false, check = false }: { small?: boolean; check?: boolean }) {
  return (
    <svg className={small ? "logo small" : "logo"} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--accent)" />
      {check ? (
        <path
          d="M19 33l9 9 17-19"
          fill="none"
          stroke="var(--accent-text)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path d="M17 24h30l-3 22a4 4 0 0 1-4 3.5H24A4 4 0 0 1 20 46z" fill="var(--accent-text)" />
          <path d="M25 24a7 7 0 0 1 14 0" fill="none" stroke="var(--accent-text)" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

const MenuIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
