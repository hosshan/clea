import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: "入力",
    items: [
      ["そのまま入力", "選んだセルを書き換える"],
      ["Enter / F2", "今の値を残して編集する"],
      ["Enter / ⇧Enter", "確定して下 / 上へ"],
      ["Tab / ⇧Tab", "確定して右 / 左へ"],
      ["⌥Enter", "セルの中で改行"],
      ["Esc", "編集をやめて元の値に戻す"],
      ["⌫", "選んだセルの内容を消す"],
      ["⌘D", "上の値を下へコピー"],
    ],
  },
  {
    title: "選択と移動",
    items: [
      ["↑ ↓ ← →", "移動"],
      ["⇧ + 矢印", "選択範囲を広げる"],
      ["⌘ + 矢印", "端まで移動"],
      ["⌘A", "すべて選択"],
    ],
  },
  {
    title: "編集",
    items: [
      ["⌘C / ⌘X / ⌘V", "コピー / 切り取り / 貼り付け"],
      ["⌘Z / ⌘⇧Z", "元に戻す / やり直す"],
      ["⌘⇧I", "下に行を挿入"],
      ["⌘-", "選んだ行または列を削除"],
    ],
  },
  {
    title: "ファイルと検索",
    items: [
      ["⌘N / ⌘O", "新規 / 開く"],
      ["⌘S / ⌘⇧S", "保存 / 名前を付けて保存"],
      ["⌘F / ⌘R", "検索 / 置換"],
      ["⌘,", "起動の設定"],
      ["⌘/", "この一覧"],
    ],
  },
];

export function ShortcutHelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-3xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>ショートカット一覧</DialogTitle>
        </DialogHeader>
        <div className="grid gap-x-8 gap-y-5 py-2 sm:grid-cols-2">
          {GROUPS.map(({ title, items }) => (
            <section key={title}>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{title}</h3>
              <dl className="space-y-1.5 text-[13px]">
                {items.map(([keys, description]) => (
                  <div key={keys} className="flex items-baseline gap-3">
                    <dt className="w-32 shrink-0 font-medium">{keys}</dt>
                    <dd className="text-muted-foreground">{description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
