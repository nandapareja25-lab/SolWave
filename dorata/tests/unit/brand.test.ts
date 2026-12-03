import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** La marca es Maxlo. Ningún texto visible puede volver a decir D'ORATA ni Mariafer. */
const OLD = /D['’]ORATA|D&apos;ORATA|Mariafer/;
// El enlace de Instagram (@mariafer_joyeria) va en minúscula y lo cambia la dueña cuando tenga la cuenta nueva.

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|json|css)$/.test(f) ? [p] : [];
  });
}

describe("marca", () => {
  it("no quedan nombres anteriores en el código de la tienda ni en los textos", () => {
    const hits = [...walk("src"), "supabase/seed.sql"].filter((f) => OLD.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
