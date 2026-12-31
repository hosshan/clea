import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatShortcut, recordShortcut } from "@/lib/shortcut";
import {
  errorMessage,
  tauriAPI,
  type LaunchSettings,
  type LaunchStatus,
} from "../hooks/useTauri";
import { Checkbox } from "./ui/checkbox";
import { Label } from "./ui/label";

/** どこからでも Clea を呼び出すショートカットと、ログイン時の起動の設定 */
export function LaunchSettingsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<LaunchStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    tauriAPI
      .getLaunchSettings()
      .then((loaded) => {
        setStatus(loaded);
        setError(loaded.shortcutError);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [open]);

  // 記録中は今のショートカットを止める。押した瞬間にウインドウが隠れてしまうため
  useEffect(() => {
    if (!recording) return;
    void tauriAPI.pauseGlobalShortcut(true);
    return () => {
      void tauriAPI.pauseGlobalShortcut(false);
    };
  }, [recording]);

  const update = async (changes: Partial<LaunchSettings>) => {
    if (!status) return;
    const { shortcutEnabled, shortcut, launchAtLogin } = { ...status, ...changes };
    try {
      const saved = await tauriAPI.updateLaunchSettings({
        shortcutEnabled,
        shortcut,
        launchAtLogin,
      });
      setStatus(saved);
      setError(saved.shortcutError);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onRecorderKeyDown = (event: React.KeyboardEvent) => {
    if (!recording) return;
    event.preventDefault();
    event.stopPropagation();
    const { ctrlKey, altKey, shiftKey, metaKey } = event;
    if (event.code === "Escape" && !ctrlKey && !altKey && !shiftKey && !metaKey) {
      setRecording(false);
      return;
    }
    const result = recordShortcut(event.nativeEvent);
    if ("pending" in result) return;
    if ("error" in result) return setError(result.error);
    setRecording(false);
    void update({ shortcut: result.shortcut, shortcutEnabled: true });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-w-md"
        onEscapeKeyDown={(e) => recording && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>起動の設定</DialogTitle>
          <DialogDescription>
            ほかのアプリを使っているときでも、ショートカットで Clea を呼び出せます。
          </DialogDescription>
        </DialogHeader>

        {status && (
          <div className="space-y-5 py-2">
            <div className="flex items-start gap-3">
              <Checkbox
                id="shortcut-enabled"
                className="mt-0.5"
                checked={status.shortcutEnabled}
                onCheckedChange={(checked) => void update({ shortcutEnabled: checked === true })}
              />
              <div className="flex-1 space-y-2">
                <Label htmlFor="shortcut-enabled">ショートカットで呼び出す</Label>
                <p className="text-xs leading-5 text-muted-foreground">
                  もう一度押すと隠れます。オンの間は、ウインドウを閉じても Clea
                  はメニューバーで待機します。
                </p>
                <button
                  ref={recorderRef}
                  type="button"
                  disabled={!status.shortcutEnabled}
                  onClick={() => {
                    setError(null);
                    setRecording(true);
                    // Safari はボタンを押してもフォーカスしないため、明示的に当てる
                    recorderRef.current?.focus();
                  }}
                  onKeyDown={onRecorderKeyDown}
                  onBlur={() => setRecording(false)}
                  className={cn(
                    "flex h-10 w-full items-center justify-between rounded-md border px-3 text-sm outline-none disabled:opacity-50",
                    recording
                      ? "border-selection ring-2 ring-selection/30"
                      : "border-input hover:bg-accent"
                  )}
                >
                  {recording ? (
                    <span className="text-muted-foreground">新しいキーを押してください…</span>
                  ) : (
                    <span className="text-base font-semibold tracking-widest">
                      {formatShortcut(status.shortcut)}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {recording ? "Esc で中止" : "クリックして変更"}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Checkbox
                id="launch-at-login"
                className="mt-0.5"
                checked={status.launchAtLogin}
                onCheckedChange={(checked) => void update({ launchAtLogin: checked === true })}
              />
              <div className="space-y-2">
                <Label htmlFor="launch-at-login">ログイン時に起動して待機する</Label>
                <p className="text-xs leading-5 text-muted-foreground">
                  ウインドウは出さずに起動します。再起動したあとも、すぐにショートカットを使えます。
                </p>
              </div>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-md bg-removed/10 px-3 py-2 text-xs leading-5 text-removed">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
