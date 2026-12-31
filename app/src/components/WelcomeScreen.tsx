import { useEffect, useState } from "react";
import { ClipboardPaste, FilePlus, FileSpreadsheet, FolderOpen, type LucideIcon } from "lucide-react";
import { formatShortcut } from "@/lib/shortcut";
import { fileNameOf, recentFiles } from "@/lib/recentFiles";
import { tauriAPI, type LaunchStatus } from "../hooks/useTauri";

interface WelcomeScreenProps {
  onOpen: () => void;
  onNew: () => void;
  onPaste: () => void;
  onOpenRecent: (path: string) => void;
  onLaunchSettings: () => void;
}

/** 何も開いていないときの画面 */
export function WelcomeScreen({
  onOpen,
  onNew,
  onPaste,
  onOpenRecent,
  onLaunchSettings,
}: WelcomeScreenProps) {
  const [files] = useState(recentFiles);
  const [launch, setLaunch] = useState<LaunchStatus | null>(null);

  useEffect(() => {
    tauriAPI
      .getLaunchSettings()
      .then(setLaunch)
      .catch(() => setLaunch(null));
  }, []);

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto bg-muted/30 p-8">
      <div className="w-full max-w-xl">
        <h1 className="text-xl font-semibold">CSV を開いて編集する</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          ファイルをこのウインドウにドロップしても開けます。
        </p>

        <div className="mt-6 grid grid-cols-3 gap-3">
          <Start icon={FolderOpen} label="ファイルを開く" hint="⌘O" onClick={onOpen} />
          <Start icon={FilePlus} label="新しく作る" hint="⌘N" onClick={onNew} />
          <Start icon={ClipboardPaste} label="コピーした表を貼る" hint="⌘V" onClick={onPaste} />
        </div>

        {files.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-2 text-xs font-semibold text-muted-foreground">最近使ったファイル</h2>
            <ul className="overflow-hidden rounded-lg border border-border bg-background">
              {files.map((path) => (
                <li key={path} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent"
                    onClick={() => onOpenRecent(path)}
                  >
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{fileNameOf(path)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{path}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {launch && (
          <button
            type="button"
            className="mt-6 text-left text-xs text-muted-foreground hover:text-foreground"
            onClick={onLaunchSettings}
          >
            {launch.shortcutEnabled && !launch.shortcutError ? (
              <>
                ほかのアプリの操作中でも{" "}
                <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-sans font-semibold tracking-wider">
                  {formatShortcut(launch.shortcut)}
                </kbd>{" "}
                で Clea を呼び出せます。
              </>
            ) : (
              "ショートカットで Clea を呼び出せるようにする"
            )}
            <span className="ml-1 underline">設定</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Start({
  icon: Icon,
  label,
  hint,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-3 rounded-lg border border-border bg-background p-4 text-left hover:border-selection hover:bg-selection/5"
    >
      <Icon className="h-5 w-5 text-selection" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
