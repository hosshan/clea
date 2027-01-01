import { useEffect, useRef, useState } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, Regex, WholeWord, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusGrid } from "@/lib/focus";
import { useCsvStore } from "../store/csvStore";
import { Button } from "./ui/Button";
import { Input } from "./ui/input";

interface InlineSearchBarProps {
  mode: "search" | "replace";
  /** 開くたびに変わる番号。すでに開いているときも、入力欄にフォーカスし直すために使う */
  openedAt: number;
  onModeChange: (mode: "search" | "replace") => void;
  onClose: () => void;
}

const OPTIONS = [
  { key: "caseSensitive", label: "大文字と小文字を区別", Icon: CaseSensitive },
  { key: "wholeWord", label: "単語単位で一致", Icon: WholeWord },
  { key: "regex", label: "正規表現", Icon: Regex },
] as const;

/** 検索・置換バー。入力するとすぐに一致箇所を強調する */
export function InlineSearchBar({ mode, openedAt, onModeChange, onClose }: InlineSearchBarProps) {
  const { searchQuery, searchResults, currentSearchIndex, searchOptions } = useCsvStore();
  const store = useCsvStore.getState();
  const [query, setQuery] = useState(searchQuery);
  const [replaceText, setReplaceText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.select();
    inputRef.current?.focus();
  }, [openedAt]);

  // 入力のたびに全行を調べると重いので、手が止まってから検索する
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query === useCsvStore.getState().searchQuery) return;
      store.setSearchQuery(query);
      store.performSearch();
    }, 200);
    return () => clearTimeout(timer);
  }, [query, store]);

  const close = () => {
    store.clearSearch();
    onClose();
    // バーが消えてから表に戻す
    requestAnimationFrame(focusGrid);
  };

  const move = (backward: boolean) => {
    if (query !== useCsvStore.getState().searchQuery) {
      store.setSearchQuery(query);
      store.performSearch();
    } else if (searchResults.length > 0) {
      if (backward) store.previousSearchResult();
      else store.nextSearchResult();
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const hasResults = searchResults.length > 0;

  return (
    <div
      role="search"
      onKeyDown={onKeyDown}
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border bg-muted/40 px-3 py-1.5"
    >
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            move(e.shiftKey);
          }}
          placeholder="検索"
          aria-label="検索する文字"
          className="h-8 w-56 bg-background"
        />
        {OPTIONS.map(({ key, label, Icon }) => (
          <Button
            key={key}
            variant="ghost"
            size="sm"
            title={label}
            aria-label={label}
            aria-pressed={searchOptions[key]}
            className={cn("px-2", searchOptions[key] && "bg-selection/15 text-selection")}
            onClick={() => {
              store.setSearchQuery(query, { [key]: !searchOptions[key] });
              store.performSearch();
            }}
          >
            <Icon />
          </Button>
        ))}
        <span className="min-w-20 text-center text-xs tabular-nums text-muted-foreground">
          {!searchQuery
            ? ""
            : hasResults
              ? `${currentSearchIndex + 1} / ${searchResults.length.toLocaleString()}件`
              : "見つかりません"}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="px-2"
          disabled={!hasResults}
          onClick={() => move(true)}
          title="前へ（⇧Enter）"
          aria-label="前の検索結果"
        >
          <ChevronUp />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="px-2"
          disabled={!hasResults}
          onClick={() => move(false)}
          title="次へ（Enter）"
          aria-label="次の検索結果"
        >
          <ChevronDown />
        </Button>
      </div>

      {mode === "replace" ? (
        <div className="flex items-center gap-1">
          <Input
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="置換後の文字"
            aria-label="置換後の文字"
            className="h-8 w-56 bg-background"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={!hasResults}
            onClick={() => store.replaceCurrentResult(replaceText)}
          >
            置換
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!hasResults}
            onClick={() => store.replaceAllResults(replaceText)}
          >
            すべて置換
          </Button>
        </div>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => onModeChange("replace")}>
          置換も行う
        </Button>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="ml-auto px-2"
        onClick={close}
        title="閉じる（Esc）"
        aria-label="検索を閉じる"
      >
        <X />
      </Button>
    </div>
  );
}
