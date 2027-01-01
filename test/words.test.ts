// Every language says everything. That no text is missing is checked by the types already.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { wordsFor } from "../src/words.ts";

const LANGUAGES = { en: wordsFor("en"), zh: wordsFor("zh"), ja: wordsFor("ja") };
const HAN = /[\u3400-\u9fff]/;
const KANA = /[\u3040-\u30ff]/;
/** All texts with their place. Functions are called with arguments that can be found again. */
function* texts(words: object): Generator<[string, string, unknown[]]> {
  for (const [key, v] of Object.entries(words)) {
    if (typeof v === "string") yield [key, v, []];
    else if (typeof v === "function") yield [key, v(41), [41]];
    else for (const [i, text] of (v as string[]).entries()) yield [`${key}.${i}`, text, []];
  }
}

test("Obsidian's language decides, and everybody else gets English", () => {
  for (const [code, language] of [["zh", "zh"], ["zh-TW", "zh"], ["ja", "ja"], ["en", "en"], ["en-GB", "en"], ["de", "en"], ["", "en"]] as const) {
    assert.equal(wordsFor(code), LANGUAGES[language], code);
  }
});

test("no text is empty, in the wrong language or loses what it is given", () => {
  for (const [language, words] of Object.entries(LANGUAGES)) {
    for (const [at, text, given] of texts(words)) {
      assert.notEqual(text.trim(), "", `${language} ${at}`);
      for (const value of given) assert.ok(text.includes(String(value)), `${language} ${at}: ${text}`);
      if (language === "en") assert.ok(!HAN.test(text) && !KANA.test(text), `en ${at}: ${text}`);
      if (language === "zh") assert.ok(!KANA.test(text), `zh ${at}: ${text}`);
      if (language === "ja" && !at.includes("Aliases") && text.length > 8) assert.ok(KANA.test(text), `ja ${at}: ${text}`);
    }
  }
});

test("no other file of the plugin speaks a fixed language", () => {
  for (const file of readdirSync("src").filter((f) => f !== "words.ts")) {
    const line = readFileSync(`src/${file}`, "utf8").split("\n").find((l) => HAN.test(l) || KANA.test(l));
    assert.equal(line, undefined, file);
  }
});

const terms = (language: string) => readFileSync(`docs/terms.${language}.md`, "utf8").replaceAll("\r", "");

test("the terms say the same in every language, and use the names of the settings", () => {
  const shape = (text: string) => text.split("\n").map((l) => /^(#+ |- |\d+\. |\*\*)/.exec(l)?.[1] ?? (l === "" ? "" : "text"));
  const links = (text: string) => text.match(/https:[^)\s]+/g);
  const en = terms("en");
  for (const [language, words] of Object.entries(LANGUAGES)) {
    const text = terms(language);
    assert.match(text, /^# .+\n\n/);
    assert.deepEqual(shape(text), shape(en), language);
    assert.deepEqual(links(text), links(en), language);
    assert.ok(text.includes(words.startup[0]), language);
    assert.match(text, /512 KB/);
    assert.match(text, /tray-safe-main\.log/);
  }
  assert.match(readFileSync("src/host.ts", "utf8"), /LARGEST_LOG = 512 \* 1024/);
});

test("what the texts promise is what the program does", () => {
  const host = readFileSync("src/host.ts", "utf8");
  assert.match(host, /MOST_RELOADS = 3;/);
  assert.match(host, /RELOADS_WITHIN = 10 \* 60_000;/);
  const all = readdirSync("src").map((f) => readFileSync(`src/${f}`, "utf8")).join("\n");
  assert.ok(!/requestUrl|fetch\(|XMLHttpRequest|WebSocket|node:https?|node:net/.test(all), "the plugin does not connect to the internet");
  assert.ok(!/\.hide\(\)/.test(host.replace("this.hide()", "").replace(/this\.hide\(\)|\?\.hide\(\)/g, "")), "a window is never hidden, only minimized");
});
