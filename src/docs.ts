// The longer text. The same files are read here and on GitHub.
import termsEn from "../docs/terms.en.md";
import termsJa from "../docs/terms.ja.md";
import termsZh from "../docs/terms.zh.md";

export const REPOSITORY = "https://github.com/Antisubmissivist/obsidian-tray-safe";

export interface Page { title: string; text: string }

/** In the same language as `wordsFor`. The first line of each file is its title. */
export function termsFor(language: string): Page {
  const file = language.startsWith("zh") ? termsZh : language.startsWith("ja") ? termsJa : termsEn;
  const end = file.indexOf("\n");
  return { title: file.slice(0, end).replace(/^# /, "").trim(), text: file.slice(end + 1) };
}
