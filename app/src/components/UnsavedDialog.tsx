import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "./ui/Button";

interface UnsavedDialogProps {
  open: boolean;
  fileName: string;
  /** このあと何をするか（例: 「新しいファイルを作る」） */
  action: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
  /** 今のファイルを残したまま、別のウインドウで続ける */
  onNewWindow?: () => void;
}

/** 未保存の変更があるまま、ファイルを切り替えたり閉じたりするときの確認 */
export function UnsavedDialog({
  open,
  fileName,
  action,
  onSave,
  onDiscard,
  onCancel,
  onNewWindow,
}: UnsavedDialogProps) {
  const saveRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent
        className="max-w-lg"
        onOpenAutoFocus={(event) => {
          // Enter の連打で変更を捨てないよう、最初は「保存する」を選んでおく
          event.preventDefault();
          saveRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>「{fileName}」の変更を保存しますか？</DialogTitle>
          <DialogDescription>
            {action}前に保存しないと、これまでの変更は失われます。
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="outline" className="text-removed sm:mr-auto" onClick={onDiscard}>
            保存しない
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            キャンセル
          </Button>
          {onNewWindow && (
            <Button variant="outline" onClick={onNewWindow}>
              別のウインドウで開く
            </Button>
          )}
          <Button ref={saveRef} onClick={onSave}>保存する</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
