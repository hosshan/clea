const STORAGE_KEY = "clea.recentFiles";
const MAX_FILES = 8;

export function recentFiles(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((path) => typeof path === "string") : [];
  } catch {
    return [];
  }
}

function save(files: string[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(files.slice(0, MAX_FILES)));
}

export function rememberFile(path: string): void {
  save([path, ...recentFiles().filter((other) => other !== path)]);
}

export function forgetFile(path: string): void {
  save(recentFiles().filter((other) => other !== path));
}

/** パスからファイル名だけを取り出す */
export function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
