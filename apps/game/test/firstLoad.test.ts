// What the game's first download is made of: everything main.tsx imports, and everything those import, but not what
// is fetched later with `import()`. One import in the wrong place would quietly bring the map screen and every
// fight's animations back into it.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const CLIENT = fileURLToPath(new URL("../src/client", import.meta.url));

/** The files one file brings with it: its imports and re-exports, leaving out types and other packages. */
function broughtBy(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  return source.statements.flatMap((s) => {
    if (!ts.isImportDeclaration(s) && !ts.isExportDeclaration(s)) return [];
    if (ts.isExportDeclaration(s) ? s.isTypeOnly : s.importClause?.isTypeOnly) return [];
    const names = ts.isImportDeclaration(s) && !s.importClause?.name && s.importClause?.namedBindings;
    if (names && ts.isNamedImports(names) && names.elements.length > 0 && names.elements.every((n) => n.isTypeOnly)) return [];
    const from = s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? s.moduleSpecifier.text : "";
    if (!from.startsWith(".")) return [];
    const at = resolve(dirname(file), from);
    return [at, `${at}.ts`, `${at}.tsx`, join(at, "index.ts")].filter((f) => /\.(tsx?|css)$/.test(f) && existsSync(f)).slice(0, 1);
  });
}

/** Every file of the client that comes with `start`, as paths from src/client. */
function allWith(start: string): Set<string> {
  const seen = new Set([join(CLIENT, start)]);
  for (const file of seen) if (!file.endsWith(".css")) for (const next of broughtBy(file)) seen.add(next);
  return new Set([...seen].map((f) => relative(CLIENT, f)));
}

describe("the first download", () => {
  const first = allWith("main.tsx");

  it("has the menu and the town", () => {
    for (const f of ["MainMenu.tsx", "HarborView.tsx", "PubView.tsx", "KeeperView.tsx"]) expect(first).toContain(f);
  });

  it("leaves the map screen, the atlas and the fights' moves for later", () => {
    const early = [...first].filter((f) => ["ZoneView.tsx", "atlas/AtlasView.tsx", "audio/fightSounds.ts"].includes(f) || /^render\/(moves|conditions)\//.test(f));
    expect(early).toEqual([]);
  });

  it("has every stylesheet of the screens that come later, so none is read after the rest", () => {
    const later = [...allWith("ZoneView.tsx"), ...allWith("atlas/AtlasView.tsx"), ...allWith("admin/AdminView.tsx")];
    expect(later.filter((f) => f.endsWith(".css") && !first.has(f))).toEqual([]);
  });
});
