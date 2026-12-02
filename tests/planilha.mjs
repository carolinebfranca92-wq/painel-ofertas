import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

test("histórico conserva linhas antigas e repetições mantêm o menor preço", () => {
  const rows = [["item", "dia", "preço"], ["antigo", "2020-01-01", 25], ["repetido", "2026-01-01", 12]];
  const sheet = {
    getLastRow: () => rows.length, getMaxRows: () => 100,
    getRange: (r,c,h,w) => ({
      getValues: () => rows.slice(r-1,r-1+h).map(row => row.slice(c-1,c-1+w)),
      setValue: v => { rows[r-1][c-1] = v; },
      setNumberFormat: () => {},
      setValues: values => values.forEach((row, i) => { rows[r-1+i] = Array.from(row); })
    })
  };
  const ctx = {};
  runInNewContext(readFileSync(new URL("../apps-script/Config.gs", import.meta.url), "utf8"), ctx);
  runInNewContext(readFileSync(new URL("../apps-script/Planilha.gs", import.meta.url), "utf8"), ctx);
  ctx.obterAba_ = () => sheet;
  for (const preco of [11, 15]) {
    const pos = {}, mapa = ctx.lerHistorico_("2026-01-01", pos);
    ctx.gravarHistorico_(mapa, { repetido: preco, novo: 7 }, "2026-01-01", pos);
  }
  assert.equal(rows.length,4);
  assert.deepEqual(rows.slice(1), [["antigo","2020-01-01",25],["repetido","2026-01-01",11],["novo","2026-01-01",7]]);
  assert.equal(ctx.valorLiteral_("=1"), "'=1");
});
