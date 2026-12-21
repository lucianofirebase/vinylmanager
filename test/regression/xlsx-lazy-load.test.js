/**
 * La librería de Excel (861 KB) ya no se carga al abrir la app: se pide recién al analizar un .xlsx.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const XLSX = require(path.resolve(__dirname, '../../discogs-match-extension/xlsx.full.min.js'));
const { openDashboard } = require('../helpers/load-dashboard');

describe('librería de Excel a pedido', () => {
  let ctx;
  before(async () => { ctx = await openDashboard({ mode: 'extension' }); });
  after(async () => { if (ctx) await ctx.close(); });

  test('no está al abrir y se carga al analizar un .xlsx', async () => {
    const atStart = await ctx.page.evaluate(() => typeof XLSX);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Nombre', 'Precio (UYU)', 'Link'], ['Banda - Disco', 1200, 'https://www.discogs.com/release/111-x']]), 'Hoja');
    const buffer = Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
    await ctx.page.evaluate(() => openLocalSheetModal());
    await ctx.page.setInputFiles('#local-sheet-file-input', { name: 'stock.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
    await ctx.page.evaluate(() => { document.getElementById('local-sheet-paste-area').value = ''; handleAnalyzeLocalSheet(); });
    await ctx.page.waitForFunction(() => document.querySelectorAll('.col-mapper-select').length > 0, null, { timeout: 10000 });
    const r = await ctx.page.evaluate(() => ({ lib: typeof XLSX, maps: [...document.querySelectorAll('.col-mapper-select')].map(s => s.value) }));
    assert.strictEqual(atStart, 'undefined');
    assert.strictEqual(r.lib, 'object');
    assert.deepStrictEqual(r.maps, ['title', 'price', 'discogs_id']);
  });
});
