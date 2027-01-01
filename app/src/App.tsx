import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { FileDown, Loader2 } from "lucide-react";
import { Toolbar } from "./components/layout/Toolbar";
import { Sidebar, type SidebarTab } from "./components/layout/Sidebar";
import { CsvTable } from "./components/csv/CsvTable";
import { EditBar } from "./components/csv/EditBar";
import { FilterBar } from "./components/filtering/FilterBar";
import { InlineSearchBar } from "./components/InlineSearchBar";
import { LaunchSettingsDialog } from "./components/LaunchSettingsDialog";
import { SaveDialog } from "./components/SaveDialog";
import { ShortcutHelpDialog } from "./components/ShortcutHelpDialog";
import { StatusBar } from "./components/StatusBar";
import { Toast } from "./components/Toast";
import { UnsavedDialog } from "./components/UnsavedDialog";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { errorMessage, tauriAPI, type SaveOptions } from "./hooks/useTauri";
import { fileNameOf, forgetFile, rememberFile } from "./lib/recentFiles";
import { selectIsDirty, useCsvStore } from "./store/csvStore";

/** 今のファイルを手放す操作。未保存の変更があれば、確認してから実行する */
type LeaveAction =
  | { kind: "open"; path: string }
  | { kind: "new" }
  | { kind: "paste" }
  | { kind: "close"; quit: boolean };

const LEAVE_LABELS: Record<LeaveAction["kind"], string> = {
  open: "別のファイルを開く",
  new: "新しいファイルを作る",
  paste: "コピーした表を開く",
  close: "閉じる",
};

const ENCODING_NAMES = { utf8: "UTF-8", shift_jis: "Shift_JIS", euc_jp: "EUC-JP" };

const SIDEBAR_KEY = "clea.sidebar";

function savedSidebar(): { open: boolean; tab: SidebarTab } {
  const [state, tab] = (localStorage.getItem(SIDEBAR_KEY) ?? "").split(":");
  return {
    open: state === "open",
    tab: tab === "info" || tab === "ai" ? tab : "changes",
  };
}

function App() {
  const hasData = useCsvStore((s) => s.data !== null);
  const currentFilePath = useCsvStore((s) => s.currentFilePath);
  const isLoading = useCsvStore((s) => s.isLoading);
  // 入力途中の値も、閉じると失われるので未保存に含める
  const isDirty = useCsvStore(
    (s) => selectIsDirty(s) || (s.editingCell !== null && s.editDraft !== s.editingCell.value)
  );
  const store = useCsvStore.getState();

  const [leaving, setLeaving] = useState<LeaveAction | null>(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  /** 名前を付けて保存したあとに続ける操作 */
  const afterSave = useRef<LeaveAction | null>(null);
  const [search, setSearch] = useState<{ mode: "search" | "replace"; openedAt: number } | null>(
    null
  );
  const [launchSettingsOpen, setLaunchSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [sidebar, setSidebar] = useState(savedSidebar);
  const [isDropTarget, setIsDropTarget] = useState(false);

  const fileName = currentFilePath ? fileNameOf(currentFilePath) : "無題";

  const reportError = useCallback(
    (message: string, error: unknown) =>
      useCsvStore.getState().notify(`${message}: ${errorMessage(error)}`, { tone: "error" }),
    []
  );

  // ---- ファイルを開く・閉じる ----

  const leave = useCallback(
    async (action: LeaveAction) => {
      const store = useCsvStore.getState();
      setLeaving(null);
      switch (action.kind) {
        case "open":
          store.setLoading(true);
          try {
            const data = await tauriAPI.openCsvFile(action.path);
            setSearch(null);
            await store.loadFile(data, action.path);
            rememberFile(action.path);
          } catch (error) {
            forgetFile(action.path);
            reportError("ファイルを開けませんでした", error);
          } finally {
            store.setLoading(false);
          }
          return;
        case "new":
          setSearch(null);
          store.createNewCsv();
          return;
        case "paste": {
          const text = await tauriAPI.readClipboardText();
          if (!text.trim()) return store.notify("クリップボードに表がありません");
          try {
            const data = await tauriAPI.parseCsvFromText(text);
            setSearch(null);
            store.loadPasted(data);
          } catch (error) {
            reportError("貼り付けた内容を表として読めませんでした", error);
          }
          return;
        }
        case "close":
          return tauriAPI.finishClose(action.quit);
      }
    },
    [reportError]
  );

  const requestLeave = useCallback(
    (action: LeaveAction) => {
      const store = useCsvStore.getState();
      store.commitEditing();
      if (selectIsDirty(useCsvStore.getState())) setLeaving(action);
      else void leave(action);
    },
    [leave]
  );

  const openFile = useCallback(async () => {
    const path = await tauriAPI.openFileDialog();
    if (path) requestLeave({ kind: "open", path });
  }, [requestLeave]);

  const openInNewWindow = useCallback(
    async (path: string | null) => {
      if (!path) return;
      try {
        await tauriAPI.openFileInNewWindow(path);
        rememberFile(path);
      } catch (error) {
        reportError("新しいウインドウで開けませんでした", error);
      }
    },
    [reportError]
  );

  // ---- 保存 ----

  const askSaveLocation = useCallback((next: LeaveAction | null) => {
    useCsvStore.getState().commitEditing();
    afterSave.current = next;
    setSaveDialogOpen(true);
  }, []);

  const save = useCallback(
    async (next: LeaveAction | null = null) => {
      const store = useCsvStore.getState();
      store.commitEditing();
      const { data, currentFilePath: path } = useCsvStore.getState();
      setLeaving(null);
      if (!data) return;
      if (!path) return askSaveLocation(next);
      try {
        await tauriAPI.saveCsvFile(path, data);
        store.markSaved(data, path);
        if (next) await leave(next);
        else store.notify("保存しました");
      } catch (error) {
        reportError("保存できませんでした", error);
      }
    },
    [askSaveLocation, leave, reportError]
  );

  const saveAs = async (options: SaveOptions) => {
    const { data, currentFilePath: current } = useCsvStore.getState();
    if (!data) return;
    const next = afterSave.current;
    const format = options.format ?? "csv";
    const baseName = current ? fileNameOf(current).replace(/\.[^.]+$/, "") : "無題";
    try {
      const path = await tauriAPI.saveFileDialog(`${baseName}.${format}`, format);
      if (!path) return;
      setSaveDialogOpen(false);
      await tauriAPI.saveCsvFileAs(path, data, options);
      store.markSaved(data, path, {
        path,
        filename: fileNameOf(path),
        delimiter: format === "tsv" ? "\t" : ",",
        encoding: ENCODING_NAMES[options.encoding ?? "utf8"],
      });
      rememberFile(path);
      if (next) await leave(next);
      else store.notify("保存しました");
    } catch (error) {
      reportError("保存できませんでした", error);
    }
  };

  // ---- アプリ本体とのやり取り ----

  useEffect(() => {
    const appWindow = getCurrentWebviewWindow();
    const openPending = async () => {
      const paths = await tauriAPI.takePendingFiles();
      const path = paths.pop();
      if (path) requestLeave({ kind: "open", path });
    };
    const listeners = [
      appWindow.listen("open-file", () => void openPending()),
      appWindow.listen<{ quit: boolean }>("confirm-close", ({ payload }) =>
        requestLeave({ kind: "close", quit: payload.quit })
      ),
      appWindow.listen("open-launch-settings", () => setLaunchSettingsOpen(true)),
      appWindow.onDragDropEvent(({ payload }) => {
        setIsDropTarget(payload.type === "enter" || payload.type === "over");
      }),
    ];
    // 画面の準備ができる前に届いていたファイルを開く
    void Promise.all(listeners).then(openPending);
    return () => {
      listeners.forEach((listener) => void listener.then((unlisten) => unlisten()));
    };
  }, [requestLeave]);

  useEffect(() => {
    void tauriAPI.setUnsaved(isDirty);
  }, [isDirty]);

  useEffect(() => {
    const title = hasData ? `${isDirty ? "● " : ""}${fileName} — Clea` : "Clea";
    void getCurrentWebviewWindow().setTitle(title);
  }, [hasData, isDirty, fileName]);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_KEY, `${sidebar.open ? "open" : "closed"}:${sidebar.tab}`);
  }, [sidebar]);

  // ---- 画面全体のショートカット ----

  const isDialogOpen = leaving !== null || saveDialogOpen || launchSettingsOpen || helpOpen;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || isDialogOpen) return;
      if (document.querySelector('[role="dialog"]')) return;
      const actions: Record<string, () => void> = {
        s: () => (event.shiftKey ? askSaveLocation(null) : void save()),
        o: () => void openFile(),
        n: () => requestLeave({ kind: "new" }),
        f: () => setSearch({ mode: "search", openedAt: Date.now() }),
        r: () => setSearch({ mode: "replace", openedAt: Date.now() }),
        ",": () => setLaunchSettingsOpen(true),
        "/": () => setHelpOpen(true),
      };
      if (!hasData) {
        delete actions.s;
        delete actions.f;
        delete actions.r;
        actions.v = () => requestLeave({ kind: "paste" });
      }
      const action = actions[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [askSaveLocation, hasData, isDialogOpen, openFile, requestLeave, save]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <Toolbar
        isDirty={isDirty}
        onNew={() => requestLeave({ kind: "new" })}
        onOpen={() => void openFile()}
        onOpenInNewWindow={() => void tauriAPI.openFileDialog().then(openInNewWindow)}
        onSave={() => void save()}
        onSaveAs={() => askSaveLocation(null)}
        onSearch={() => setSearch({ mode: "search", openedAt: Date.now() })}
        onShowChanges={() =>
          setSidebar((s) =>
            s.open && s.tab === "changes" ? { ...s, open: false } : { open: true, tab: "changes" }
          )
        }
        onLaunchSettings={() => setLaunchSettingsOpen(true)}
        onShortcutHelp={() => setHelpOpen(true)}
        sidebarOpen={sidebar.open}
        onToggleSidebar={() => setSidebar((s) => ({ ...s, open: !s.open }))}
      />

      {hasData ? (
        <>
          <div className="flex min-h-0 flex-1">
            <main className="flex min-w-0 flex-1 flex-col">
              <EditBar />
              <FilterBar />
              {search && (
                <InlineSearchBar
                  mode={search.mode}
                  openedAt={search.openedAt}
                  onModeChange={(mode) => setSearch({ ...search, mode })}
                  onClose={() => setSearch(null)}
                />
              )}
              <CsvTable />
            </main>
            <Sidebar
              open={sidebar.open}
              tab={sidebar.tab}
              onTabChange={(tab) => setSidebar({ open: true, tab })}
              onClose={() => setSidebar((s) => ({ ...s, open: false }))}
            />
          </div>
          <StatusBar onShowChanges={() => setSidebar({ open: true, tab: "changes" })} />
        </>
      ) : (
        <WelcomeScreen
          onOpen={() => void openFile()}
          onNew={() => requestLeave({ kind: "new" })}
          onPaste={() => requestLeave({ kind: "paste" })}
          onOpenRecent={(path) => requestLeave({ kind: "open", path })}
          onLaunchSettings={() => setLaunchSettingsOpen(true)}
        />
      )}

      {isLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center gap-3 bg-background/80 text-sm">
          <Loader2 className="h-5 w-5 animate-spin" />
          読み込んでいます…
        </div>
      )}
      {isDropTarget && (
        <div className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center gap-3 rounded-xl border-2 border-dashed border-selection bg-selection/10 text-lg font-medium">
          <FileDown className="h-6 w-6 text-selection" />
          ドロップして開く
        </div>
      )}
      <Toast />

      <UnsavedDialog
        open={leaving !== null}
        fileName={fileName}
        action={leaving ? LEAVE_LABELS[leaving.kind] : ""}
        onSave={() => void save(leaving)}
        onDiscard={() => leaving && void leave(leaving)}
        onCancel={() => setLeaving(null)}
        onNewWindow={
          leaving?.kind === "open"
            ? () => {
                void openInNewWindow(leaving.path);
                setLeaving(null);
              }
            : undefined
        }
      />
      <SaveDialog
        isOpen={saveDialogOpen}
        onClose={() => setSaveDialogOpen(false)}
        onSave={(options) => void saveAs(options)}
      />
      <LaunchSettingsDialog
        open={launchSettingsOpen}
        onClose={() => setLaunchSettingsOpen(false)}
      />
      <ShortcutHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

export default App;
