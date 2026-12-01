const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(require.resolve('playwright', { paths: [__dirname, process.cwd()] }));

const html = path.join(__dirname, '..', 'Satisfactory_Mobile_Modeler_Offline.html');
const original = process.argv[3] || html;
const appUrl = process.argv[4] || pathToFileURL(html).href;

async function download(page, capture) {
  if (await page.locator('#overlay').isVisible()) await page.evaluate(() => closeSheet());
  await page.locator('#btnMenu').click();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#overlay [data-action="export"]').click(),
  ]);
  const bytes = await fs.readFile(await file.path());
  if (capture) await fs.writeFile(capture, bytes, { flag: 'wx' });
  return JSON.parse(bytes.toString('utf8'));
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.argv[2], headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    assert.equal((await page.locator('#appVersionBadge').textContent()).trim(), 'v0.4.27');
    const ids = await page.evaluate(() => {
      project = emptyProject('Contrato de integração');
      projects.unshift(project);
      const item = ITEM_BY_KEY['iron-ore'];
      const source = createNode({ kind: 'source', item }, 0, 0);
      Object.assign(source, { sourceMode: 'manual', sourceMachine: 'external', limit: 60 });
      const recipe = createNode({ kind: 'recipe', rid: recs.find(r => r.key === 'iron-ingot').id }, 300, 0);
      recipe.clock = 150;
      const target = createNode({ kind: 'util', key: 'output' }, 600, 0);
      Object.assign(target, { item: ITEM_BY_KEY['iron-ingot'], target: 60 });
      const edge = (from, to, tier) => ({ id: id(), board: 'root', from: from.id, fi: 0, to: to.id, ti: 0, tier });
      project.nodes.push(source, recipe, target);
      project.edges.push(edge(source, recipe, 1), edge(recipe, target, null));
      project.settings.calc = 'manual';
      normalizeProject();
      recompute(true);
      return { source: source.id, recipe: recipe.id, target: target.id, link: project.edges[0].id };
    });
    const manual = await download(page);
    assert.deepEqual(manual.project, await page.evaluate(() => clone(project)));
    assert.equal(manual.app, '0.4.27');
    assert.equal(manual.version, 1);
    assert.equal(manual.project.schema, 5);
    assert.equal(manual.calculated.status, 'complete');
    assert.equal(manual.calculated.sources[0].actualPerMin, 60);
    assert.equal(manual.calculated.sources[0].capacityPerMin, 60);
    const recipe = manual.calculated.nodes.find(n => n.nodeId === ids.recipe);
    assert.equal(recipe.inputs[0].actualPerMin, 60);
    assert.equal(recipe.outputs[0].actualPerMin, 60);
    assert.equal(recipe.machines.count, 2);
    assert.deepEqual(recipe.machines.clocks.map(group => group.count), [1, 1]);
    assert.ok(Math.abs(recipe.machines.clocks[0].percent - 150) < 1e-9);
    assert.ok(Math.abs(recipe.machines.clocks[1].percent - 50) < 1e-9);
    const edge = manual.calculated.connections.find(e => e.edgeId === ids.link);
    assert.equal(edge.item, 'iron-ore');
    assert.equal(edge.actualPerMin, 60);
    assert.deepEqual(edge.transport.selected, { tier: 1, capacityPerMin: 60 });
    assert.equal(edge.transport.requiredForDemand.tier, 1);
    assert.equal(manual.calculated.products[0].actualPerMin, 60);
    assert.equal(manual.calculated.power.consumptionMW, recipe.consumptionMW);
    console.log('Manual: 60/min, clocks de 150% e 50%, Mk.1 e potência do motor.');

    const stale = await page.evaluate(({ source, target }) => {
      Object.assign(nBy(source), { sourceMode: 'auto', limit: null });
      nBy(target).target = 90;
      project.edges[0].tier = null;
      recompute();
      return { stale: calculated.stale, oldFlow: calculated.edgeFlows[project.edges[0].id] };
    }, ids);
    assert.deepEqual(stale, { stale: true, oldFlow: 60 });
    const automatic = await download(page);
    assert.equal(automatic.calculated.status, 'complete');
    assert.equal(automatic.calculated.sources[0].mode, 'auto');
    assert.equal(automatic.calculated.sources[0].capacityPerMin, null);
    assert.equal(automatic.calculated.sources[0].actualPerMin, 90);
    assert.equal(automatic.calculated.products[0].actualPerMin, 90);
    assert.equal(automatic.calculated.connections[0].transport.selected, null);
    assert.equal(automatic.calculated.connections[0].transport.requiredForDemand.tier, 2);
    console.log('Automática: exportação atualiza 60 → 90/min com cálculo manual e sugere Mk.2.');

    await page.evaluate(({ source }) => Object.assign(nBy(source), { sourceMode: 'manual', limit: 45 }), ids);
    const shortage = await download(page);
    assert.equal(shortage.calculated.status, 'incomplete');
    assert.equal(shortage.calculated.products[0].actualPerMin, 45);
    assert.equal(shortage.calculated.products[0].deficitPerMin, 45);
    await page.evaluate(({ source, target }) => {
      nBy(source).limit = 90;
      nBy(target).target = 60;
    }, ids);
    const excess = await download(page);
    assert.equal(excess.calculated.sources[0].unusedCapacityPerMin, 30);
    await page.evaluate(({ source, recipe }) => {
      nBy(source).limit = 60;
      nBy(recipe).target = 120;
    }, ids);
    const blockedRecipe = await download(page);
    assert.equal(blockedRecipe.calculated.status, 'incomplete');
    assert.ok(blockedRecipe.calculated.balances.some(entry =>
      entry.kind === 'node-target-deficit' && entry.nodeId === ids.recipe && entry.perMin === 60));
    await page.evaluate(() => { project.settings.calc = 'none'; });
    const disabled = await download(page);
    assert.equal(disabled.calculated.status, 'incomplete');
    assert.equal(disabled.calculated.power, null);
    assert.deepEqual(disabled.calculated.connections, []);
    await page.evaluate(() => {
      project.settings.calc = 'manual';
      project.edges[0].to = 'ausente';
    });
    const invalid = await download(page);
    assert.equal(invalid.calculated.status, 'inconsistent');
    assert.ok(invalid.calculated.issues.some(issue => issue.edgeId === ids.link));
    console.log('Diagnósticos: déficit, sobra de disponibilidade, cálculo desativado e conexão inválida.');

    const legacy = await browser.newPage();
    await legacy.goto(pathToFileURL(original).href);
    const read = payload => legacy.evaluate(data => {
      importProjectText(JSON.stringify(data), 'teste.factory.json');
      return { nodes: clone(project.nodes), edges: clone(project.edges), settings: clone(project.settings) };
    }, payload);
    const { calculated: _ignored, ...oldFormat } = automatic;
    assert.deepEqual(await read(automatic), await read(oldFormat));
    console.log('O importador anterior reabre os mesmos nós, conexões e configurações.');

    const fixture = await fs.readFile(path.join(__dirname, 'fixtures', 'Minha_fabrica_v0.4.23.factory.json'), 'utf8');
    await page.evaluate(text => importProjectText(text, 'Minha_fabrica.factory.json'), fixture);
    const mixed = await download(page, process.argv[5]);
    const native = await page.evaluate(() => ({
      project: clone(project), sources: Object.fromEntries(project.nodes.filter(n => n.type === 'source')
        .map(n => [n.id, calculated.nodes[n.id].actualOuts[0]])),
      flows: calculated.edgeFlows, power: calculated.stats.projectPower,
    }));
    assert.deepEqual(mixed.project, native.project);
    assert.ok(['complete', 'incomplete'].includes(mixed.calculated.status), JSON.stringify(mixed.calculated.issues));
    assert.ok(mixed.calculated.sources.some(n => n.mode === 'manual'));
    assert.ok(mixed.calculated.sources.some(n => n.mode === 'auto' && n.actualPerMin > 0));
    assert.deepEqual(Object.fromEntries(mixed.calculated.sources.map(n => [n.nodeId, n.actualPerMin])), native.sources);
    assert.deepEqual(Object.fromEntries(mixed.calculated.connections.map(e => [e.edgeId, e.actualPerMin])), native.flows);
    assert.equal(mixed.calculated.power.consumptionMW, native.power);
    console.log('Fixture mista v0.4.23: fontes, todas as conexões e potência iguais ao cálculo real.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
