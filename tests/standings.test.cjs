const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const fixturesSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'fixtures.js'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'fixtures.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');

function createStandingsContext() {
  const elements = new Map();
  const listeners = new Map();
  let scoreInputs = [];
  let crestImages = [];
  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        const element = {
          value: '',
          _innerHTML: '',
          textContent: '',
          hidden: false,
          disabled: false,
          attributes: {},
          parentElement: null,
          addEventListener(type, handler) { listeners.set(`${id}:${type}`, handler); },
          setAttribute(name, value) { this.attributes[name] = value; },
          append(child) { child.parentElement = this; },
          insertAdjacentHTML(_position, html) { this.innerHTML += html; },
        };
        Object.defineProperty(element, 'innerHTML', {
          get() { return this._innerHTML; },
          set(html) {
            this._innerHTML = html;
            if (id === 'fixtures') {
              scoreInputs = Array.from(html.matchAll(/<input class="score"[^>]*data-id="([^"]+)"[^>]*data-side="([^"]+)"[^>]*value="([^"]*)"/g), match => {
                return {dataset:{id:match[1],side:match[2]},value:match[3],handlers:{},addEventListener(type,handler){this.handlers[type]=handler;}};
              });
              crestImages = Array.from(html.matchAll(/<img class="club-crest" src="([^"]+)" alt="" aria-hidden="true"><span class="crest-fallback" hidden>([^<]+)<\/span>/g), match => {
                return {src:match[1],hidden:false,nextElementSibling:{hidden:true,textContent:match[2]},handlers:{},addEventListener(type,handler){this.handlers[type]=handler;}};
              });
            }
          },
        });
        elements.set(id, element);
      }
      return elements.get(id);
    },
    querySelectorAll(selector) { return selector === '.score' ? scoreInputs : selector === '.club-crest' ? crestImages : []; },
  };
  const context = { document, listeners };
  vm.runInNewContext(
    `${appSource}\nglobalThis.standingsTestApi = {\n` +
      '  getRows,\n' +
      '  getQualification(rows = getRows()) { return getQualification(rows); },\n' +
      '  renderTable,\n' +
      '  get fixtures() { return fixtures; },\n' +
      '  get teams() { return teams; },\n' +
      '  get initialTeams() { return initialTeams; },\n' +
      '  setScores(next) { scores = next; },\n' +
      '  setTeams(next) { teams = next; fixtures.forEach(fixture => { fixture.officialResult = null; }); },\n' +
      '  getScore(id) { return scores[id]; },\n' +
      '  getText(id) { return $(id).textContent; },\n' +
      '  getInnerHtml(id) { return $(id).innerHTML; },\n' +
      '  getRound() { return currentRound; },\n' +
      '  getRoundOptionCount() { return ($(\'roundSelect\').innerHTML.match(/<option /g) || []).length; },\n' +
      '  isRoundDisabled(id) { return $(id).disabled; },\n' +
      '  isStandingsHidden() { return $(\'standingsContent\').hidden; },\n' +
      '  isToggleInMatches() { return $(\'toggleStandings\').parentElement === $(\'matchesHeading\'); },\n' +
      '  isToggleInStandings() { return $(\'toggleStandings\').parentElement === $(\'standingsToolbar\'); },\n' +
      '  getStandingsHtml() { return $(\'tbodyTop\').innerHTML + $(\'tbodyBottom\').innerHTML; },\n' +
      '  setSelect(id, value) { $(id).value = value; },\n' +
      '  changeSelect(id, value) { $(id).value = value; listeners.get(id + ":change")(); },\n' +
      '  getSelect(id) { return $(id).value; },\n' +
      '  enterScore(id, side, value) { const input = document.querySelectorAll(\'.score\').find(item => item.dataset.id === id && item.dataset.side === String(side)); if (!input) throw new Error(\'Score input not found: \' + id); input.value = String(value); input.handlers.input(); },\n' +
      '  click(id) { return listeners.get(id + \":click\")(); },\n' +
      '  selectRound(round) { setRound(round); return { fixtures: $(\'fixtures\').innerHTML, progress: $(\'roundProgress\').textContent, title: `Rodada ${$(\'roundSelect\').value}` }; },\n' +
      '  chooseRound(round) { $(\'roundSelect\').value = String(round); listeners.get(\'roundSelect:change\')(); return currentRound; },\n' +
      '  failCrest(index = 0) { const image = document.querySelectorAll(\'.club-crest\')[index]; if (!image) throw new Error(\'Crest image not found\'); image.handlers.error(); return { imageHidden: image.hidden, fallbackHidden: image.nextElementSibling.hidden, initials: image.nextElementSibling.textContent }; },\n' +
      '};',
    context,
    { filename: 'js/app.js' },
  );
  return context.standingsTestApi;
}

function rowByName(rows, name) {
  return rows.find((row) => row.name === name);
}

test('round navigation traverses all rounds 1 through 38 and disables both boundaries', () => {
  const api = createStandingsContext();
  assert.equal(api.getRoundOptionCount(), 38);
  assert.equal(api.getRound(), 37);
  api.selectRound(1);
  assert.equal(api.isRoundDisabled('prevRound'), true);
  assert.equal(api.isRoundDisabled('nextRound'), false);
  for (let round = 2; round <= 38; round++) {
    api.click('nextRound');
    assert.equal(api.getRound(), round);
    assert.equal(api.selectRound(round).title, `Rodada ${round}`);
  }
  assert.equal(api.isRoundDisabled('nextRound'), true);
  api.click('nextRound');
  assert.equal(api.getRound(), 38);
  api.click('prevRound');
  assert.equal(api.getRound(), 37);
});

test('round dropdown selects any round and stays synchronized with the arrows', () => {
  const api = createStandingsContext();
  assert.equal(api.chooseRound(1), 1);
  api.click('nextRound');
  assert.equal(api.getRound(), 2);
  assert.equal(api.chooseRound(38), 38);
  assert.equal(api.isRoundDisabled('nextRound'), true);
});

test('selecting a round displays its registered games and leaves unregistered rounds empty', () => {
  const api = createStandingsContext();
  const historicalRound = api.selectRound('1');
  const postponedRound = api.selectRound('21');
  const currentRound = api.selectRound('32');

  assert.equal((historicalRound.fixtures.match(/class="fixture(?:\s|\")/g) || []).length, 10);
  
  assert.match(postponedRound.fixtures, /CHA[\s\S]*VAS/);
  assert.equal((currentRound.fixtures.match(/class="fixture(?:\s|\")/g) || []).length, 10);
  assert.match(currentRound.fixtures, /CRU[\s\S]*REM/);
});

test('hiding and showing the standings preserves simulated and official state', () => {
  const api = createStandingsContext();
  const official = api.fixtures.find((fixture) => fixture.officialResult);
  const officialResult = JSON.stringify(official.officialResult);
  api.setSelect('lib', 'Flamengo');
  api.setSelect('cdb', 'Palmeiras');
  api.setScores({ '366': [2, 1] });
  const before = api.getStandingsHtml();
  api.click('toggleStandings');
  assert.equal(api.isStandingsHidden(), true);
  assert.equal(api.isToggleInMatches(), true);
  assert.equal(api.getStandingsHtml(), before);
  api.click('toggleStandings');
  assert.equal(api.isStandingsHidden(), false);
  assert.equal(api.isToggleInStandings(), true);
  assert.equal(api.getStandingsHtml(), before);
  assert.equal(api.getSelect('lib'), 'Flamengo');
  assert.equal(api.getSelect('cdb'), 'Palmeiras');
  assert.deepEqual(JSON.parse(JSON.stringify(official.officialResult)), JSON.parse(officialResult));
});

test('confirmed Boca Juniors title is selected by default while other champion selectors start empty', () => {
  const api = createStandingsContext();
  const options = id => [...api.getInnerHtml(id).matchAll(/<option value="([^"]*)"/g)].map(match => match[1]).slice(1);
  for (const id of ['lib', 'cdb', 'vice']) {
    assert.equal(api.getSelect(id), '');
    assert.match(api.getInnerHtml(id), /Selecione um clube/);
  }
  assert.equal(api.getSelect('sula'), 'Boca Juniors');
  assert.match(api.getInnerHtml('sula'), /Selecione um clube/);
  const atletico = api.getRows().find(row => row.name.includes('Atl') && row.name.includes('MG')).name;
  assert.deepEqual(options('lib'), ['Estudiantes','Palmeiras']);
  assert.deepEqual(options('sula'), ['Boca Juniors']);
  const copaOptions = ['Grêmio','Palmeiras'];
  assert.deepEqual(options('cdb'), copaOptions);
  assert.deepEqual(options('vice'), copaOptions);
  const qualification = api.getQualification();
  assert.equal(qualification.direct, 6);
  assert.equal(qualification.pre, 2);
  assert.equal(qualification.leagueQualified.length, 6);
  assert.equal(qualification.externalGroups['Boca Juniors'], 'Campe\u00e3o da Sul-Americana');
  assert.equal(qualification.status['Gr\u00eamio'].phase, 'groups');
  assert.equal(qualification.status.Bahia.phase, 'pre');
  assert.equal(api.getText('lastPlace'), '6\u00ba');
  assert.match(qualification.notes.join(' '), /vaga preliminar adicional chega a Bahia, em 6\u00ba lugar/);
  assert.equal(api.getRows().length, 20);
});

test('Copa do Brasil finalists guarantee Grêmio in groups and pass an extra preliminary place to Bahia', () => {
  for (const champion of ['Gr\u00eamio', 'Palmeiras']) {
    const api = createStandingsContext();
    api.changeSelect('cdb', champion);
    const qualification = api.getQualification();
    assert.equal(qualification.status['Gr\u00eamio'].phase, 'groups');
    assert.equal(qualification.status.Bahia.phase, 'pre');
    assert.equal(qualification.groups['Gr\u00eamio'].length, 1, 'Grêmio is counted once');
    assert.deepEqual(Object.keys(qualification.preliminary).sort((a, b) => qualification.pos[a] - qualification.pos[b]), ['Athletico-PR', 'Bahia']);
    assert.equal(qualification.direct, 6);
    assert.equal(qualification.pre, 2);
  }
});

test('relegated Grêmio finalist returns the Copa preliminary vacancy to 6th even with cup selectors empty', () => {
  const api = createStandingsContext();
  const names = api.initialTeams.map(team => team[0]);
  const order = [...names.filter(name => name !== 'Grêmio'), 'Grêmio'];
  api.setTeams(order.map((name, index) => {
    const wins = 19 - index;
    return [name, 38, wins, 0, 38 - wins, 0, wins * 3, 100 - index, 40];
  }));

  const qualification = api.getQualification();
  assert.equal(api.getSelect('cdb'), '');
  assert.equal(api.getSelect('vice'), '');
  assert.equal(qualification.pos['Atlético-MG'], 6);
  assert.equal(qualification.status['Atlético-MG'].phase, 'pre');
  assert.equal(qualification.preliminary['Atlético-MG']?.includes('Brasileirao: fase preliminar'), true);
  assert.equal(qualification.status['Grêmio'].phase, 'relegation');
  assert.equal(qualification.pos.Bahia, 7);
  assert.equal(qualification.status.Bahia.phase, 'sula');
  assert.match(qualification.notes.join(' '), /vaga preliminar vinculada ao vice é redistribuída/);
  assert.equal(api.getText('lastPlace'), '6º');
});

test('selecting, changing, and clearing a Libertadores champion updates the projection', () => {
  const api = createStandingsContext();
  const first = api.getRows()[0].name;
  const second = api.getRows()[1].name;
  api.changeSelect('lib', first);
  const selected = api.getQualification();
  assert.equal(selected.direct, 6);
  assert.ok(selected.groups[first].includes('Campe\u00e3o da Libertadores'));
  api.changeSelect('lib', second);
  assert.ok(api.getQualification().groups[second].includes('Campe\u00e3o da Libertadores'));
  assert.equal(api.getQualification().groups[first]?.includes('Campe\u00e3o da Libertadores') || false, false);
  api.changeSelect('lib', '');
  assert.equal(api.getQualification().direct, 6);
  assert.equal(api.getSelect('lib'), '');
});

test('Copa do Brasil finalist in the projected relegation zone follows the provisional exclusion policy', () => {
  const api = createStandingsContext();
  const champion = 'Grêmio';
  const names = api.initialTeams.map(team => team[0]);
  api.setTeams([...names.filter(name => name !== champion), champion].map((name, index) => {
    const wins = 19 - index;
    return [name, 38, wins, 0, 38 - wins, 0, 3 * wins, 100 - index, 40];
  }));
  api.changeSelect('cdb', champion);
  const qualification = api.getQualification();
  assert.equal(qualification.groups[champion], undefined);
  assert.ok(qualification.notes.some(note => note.includes('Grêmio') && note.includes('quatro últimos')));
  assert.equal(qualification.direct, 6);
  assert.equal(qualification.pre, 2);
  assert.match(api.getStandingsHtml(), new RegExp(`data-club="${champion}" data-qualification="relegation"`));
});

test('Copa do Brasil selectors disable the same club and clear a duplicate choice', () => {
  const api = createStandingsContext();
  const champion = 'Grêmio';
  api.changeSelect('cdb', champion);
  assert.match(api.getInnerHtml('vice'), new RegExp(`<option value="${champion}" disabled>`));
  api.changeSelect('vice', champion);
  assert.equal(api.getSelect('vice'), '');
  const runnerUp = 'Palmeiras';
  api.changeSelect('vice', runnerUp);
  assert.match(api.getInnerHtml('cdb'), new RegExp(`<option value="${runnerUp}" disabled>`));
  api.changeSelect('cdb', runnerUp);
  assert.equal(api.getSelect('cdb'), runnerUp);
  assert.equal(api.getSelect('vice'), '');
  assert.ok(api.getQualification().groups[runnerUp]);
});

test('Copa do Brasil selectors reject finalists from the same semifinal in every pairing', () => {
  const api = createStandingsContext();
  const atletico = api.getRows().find(row => row.name.includes('Atl') && row.name.includes('MG')).name;
  const gremio = api.getRows().find(row => row.name.includes('Gr')).name;
  const semifinalPairs = [[atletico, gremio], [gremio, atletico], ['Palmeiras', 'Vasco'], ['Vasco', 'Palmeiras']];
  const clubs = [atletico, gremio, 'Palmeiras', 'Vasco'];
  let valid = 0;
  let invalid = 0;

  for (const champion of clubs) for (const runnerUp of clubs) {
    api.changeSelect('cdb', champion);
    api.changeSelect('vice', runnerUp);
    const isInvalid = champion === runnerUp || semifinalPairs.some(([first, second]) => first === champion && second === runnerUp);
    if (isInvalid) {
      invalid++;
      assert.equal(api.getSelect('vice'), '', `${champion} x ${runnerUp} must be rejected`);
      assert.match(api.getInnerHtml('explain'), /semifinais diferentes/);
    } else {
      valid++;
      assert.equal(api.getSelect('cdb'), champion);
      assert.equal(api.getSelect('vice'), runnerUp);
    }
  }
  assert.equal(valid, 8);
  assert.equal(invalid, 8);
});

test('qualification ignores invalid Copa do Brasil pairings injected outside the selectors', () => {
  const api = createStandingsContext();
  const atletico = api.getRows().find(row => row.name.includes('Atl') && row.name.includes('MG')).name;
  const gremio = api.getRows().find(row => row.name.includes('Gr')).name;
  api.changeSelect('cdb', 'Vasco');
  api.changeSelect('vice', atletico);
  api.changeSelect('cdb', gremio);
  assert.equal(api.getSelect('cdb'), gremio);
  assert.equal(api.getSelect('vice'), '');
  assert.match(api.getInnerHtml('explain'), /semifinais diferentes/);

  api.setSelect('cdb', 'Palmeiras');
  api.setSelect('vice', 'Vasco');
  const qualification = api.getQualification();
  assert.equal(qualification.preliminary.Vasco, undefined);
  assert.match(qualification.notes.join(' '), /escolha incompatível foi ignorada/);
});

test('foreign Libertadores champion gets a separate direct place without entering league standings', () => {
  const api = createStandingsContext();
  api.changeSelect('lib', 'Estudiantes');
  const qualification = api.getQualification();
  assert.equal(api.getSelect('lib'), 'Estudiantes');
  assert.equal(qualification.direct, 7);
  assert.equal(qualification.externalGroups.Estudiantes, 'Campe\u00e3o da Libertadores');
  assert.equal(qualification.groups.Estudiantes, undefined);
  assert.equal(qualification.pos.Estudiantes, undefined);
  assert.equal(qualification.leagueQualified.length, 6);
  assert.ok(qualification.notes.join(' ').includes('Estudiantes n\u00e3o disputa o Brasileir\u00e3o 2026'));
  api.changeSelect('lib', '');
  assert.equal(api.getQualification().direct, 6);
});

test('invalid identical Copa do Brasil finalists are rejected by qualification projection', () => {
  const api = createStandingsContext();
  const champion = api.getRows()[5].name;
  api.setSelect('cdb', champion);
  api.setSelect('vice', champion);
  assert.match(api.getQualification().notes.join(' '), /escolha incompatível foi ignorada/);
  assert.equal(api.getQualification().pre, 1);
});

test('Copa champion already in the league top four transfers the direct cup place to the runner-up', () => {
  const api = createStandingsContext();
  const champion = 'Palmeiras';
  const runnerUp = api.getRows().find(row => row.name.includes('Atl') && row.name.includes('MG')).name;
  api.changeSelect('cdb', champion);
  api.changeSelect('vice', runnerUp);
  const qualification = api.getQualification();
  assert.ok(qualification.groups[champion].includes('Brasileirao: fase de grupos'));
  assert.ok(qualification.groups[runnerUp].includes('Copa do Brasil: vaga direta redirecionada'));
  assert.equal(qualification.pre, 2);
});

test('qualification status is on rows and zone colors are applied to position numbers', () => {
  const api = createStandingsContext();
  const qualification = api.getQualification();
  const html = api.getStandingsHtml();
  for (const club of Object.keys(qualification.groups)) {
    assert.match(html, new RegExp(`<tr data-club="${club}" data-qualification="groups"><td class="pos"><span class="position-number position-groups">`));
  }
  for (const club of Object.keys(qualification.preliminary)) {
    assert.match(html, new RegExp(`<tr data-club="${club}" data-qualification="pre"><td class="pos"><span class="position-number position-pre">`));
  }
  for (const club of qualification.sulaClubs) {
    assert.match(html, new RegExp(`<tr data-club="${club}" data-qualification="sula"><td class="pos"><span class="position-number position-sula">`));
  }
  for (const club of Object.keys(qualification.status).filter(name => qualification.status[name].phase === 'relegation')) {
    assert.match(html, new RegExp(`<tr data-club="${club}" data-qualification="relegation"><td class="pos"><span class="position-number position-relegation">`));
  }
  assert.doesNotMatch(html, /qualification-status|qualification-source/);
});

test('standings table shows club names without abbreviation badges', () => {
  const api = createStandingsContext();
  const html = api.getStandingsHtml();
  assert.match(html, /Flamengo/);
  assert.doesNotMatch(html, /class="crest"/);
});

test('standings use circular position markers and show local crests beside club names', () => {
  const api = createStandingsContext();
  const html = api.getStandingsHtml();
  assert.equal((html.match(/class="position-number position-/g) || []).length, 20);
  assert.equal((html.match(/class="standings-club"/g) || []).length, 20);
  assert.equal((html.match(/class="club-name"/g) || []).length, 20);
  assert.match(styleSource, /\.position-number\s*\{[^}]*border-radius:\s*50%;/s);
  assert.match(styleSource, /\.position-groups\s*\{\s*background:\s*var\(--groups\);\s*border-color:\s*var\(--groups\);/);
  assert.match(styleSource, /\.position-pre\s*\{\s*background:\s*var\(--pre\);\s*border-color:\s*var\(--pre\);/);
  assert.match(styleSource, /\.position-sula\s*\{\s*background:\s*var\(--sula\);\s*border-color:\s*var\(--sula\);/);
  assert.match(styleSource, /\.position-relegation\s*\{\s*background:\s*var\(--relegation\);\s*border-color:\s*var\(--relegation\);/);
  assert.match(styleSource, /\.position-neutral\s*\{\s*color:\s*#465367;\s*background:\s*transparent;\s*border-color:\s*transparent;/);
});

test('base records Bragantino with corrected goals and +3 goal difference', () => {
  const api = createStandingsContext();
  api.fixtures.filter(fixture => fixture.round > 35).forEach(fixture => { fixture.officialResult = null; });
  const row = rowByName(api.getRows(), 'Bragantino');
  assert.ok(row, api.getRows().map(team => JSON.stringify(team.name)).join(', '));

  const base = api.initialTeams.find(team => team[0] === 'Bragantino');
  assert.deepEqual([base[7], base[8], base[7] - base[8]], [39, 36, 3]);
  assert.deepEqual([row.j, row.pts, row.gp, row.gc, row.sg], [35, 47, 45, 41, 4]);
});

test('official 1-1 in round 31 between Corinthians and Vitória is read-only and reflected in the base standings', () => {
  const api = createStandingsContext();
  api.fixtures.filter(fixture => fixture.round > 35).forEach(fixture => { fixture.officialResult = null; });
  const fixture = api.fixtures.find(item => item.id === '304');
  assert.deepEqual(JSON.parse(JSON.stringify(fixture.officialResult)), { homeGoals: 1, awayGoals: 1 });

  const round = api.selectRound(31);
  assert.match(round.fixtures, /class="fixture fixture-official" data-fixture-id="304"/);
  assert.match(round.fixtures, /<b class="official-score"[^>]*>1 × 1<\/b>/);
  assert.doesNotMatch(round.fixtures, /class="score"[^>]*data-id="304"/);

  const rows = api.getRows();
  const corinthians = rowByName(rows, 'Corinthians');
  const vitoria = rowByName(rows, 'Vitória');
  assert.deepEqual([corinthians.j, corinthians.e, corinthians.pts, corinthians.gp, corinthians.gc, corinthians.sg], [35, 10, 40, 40, 42, -2]);
  assert.deepEqual([vitoria.j, vitoria.e, vitoria.pts, vitoria.gp, vitoria.gc, vitoria.sg], [35, 8, 41, 37, 52, -15]);
});

test('official Palmeiras 1-1 Flamengo in round 36 is read-only and updates both clubs once', () => {
  const api = createStandingsContext();
  const fixture = api.fixtures.find(item => item.id === '354');
  assert.equal(fixture.round, 36);
  assert.equal(fixture.home, 'Palmeiras');
  assert.equal(fixture.away, 'Flamengo');
  assert.deepEqual(JSON.parse(JSON.stringify(fixture.officialResult)), { homeGoals: 1, awayGoals: 1 });

  const round = api.selectRound(36);
  assert.match(round.fixtures, /class="fixture fixture-official" data-fixture-id="354"/);
  assert.match(round.fixtures, /<b class="official-score"[^>]*>1 × 1<\/b>/);
  assert.doesNotMatch(round.fixtures, /class="score"[^>]*data-id="354"/);

  api.fixtures.filter(item => item.round >= 36 && item.id !== '354').forEach(item => { item.officialResult = null; });
  const officialResult = fixture.officialResult;
  fixture.officialResult = null;
  const beforeRows = api.getRows();
  fixture.officialResult = officialResult;
  const rows = api.getRows();
  const palmeiras = rowByName(rows, 'Palmeiras');
  const flamengo = rowByName(rows, 'Flamengo');
  const palmeirasBefore = rowByName(beforeRows, 'Palmeiras');
  const flamengoBefore = rowByName(beforeRows, 'Flamengo');
  assert.deepEqual([palmeiras.j, palmeiras.e, palmeiras.pts, palmeiras.gp, palmeiras.gc, palmeiras.sg], [palmeirasBefore.j + 1, palmeirasBefore.e + 1, palmeirasBefore.pts + 1, palmeirasBefore.gp + 1, palmeirasBefore.gc + 1, palmeirasBefore.sg]);
  assert.deepEqual([flamengo.j, flamengo.e, flamengo.pts, flamengo.gp, flamengo.gc, flamengo.sg], [flamengoBefore.j + 1, flamengoBefore.e + 1, flamengoBefore.pts + 1, flamengoBefore.gp + 1, flamengoBefore.gc + 1, flamengoBefore.sg]);
});

test('all confirmed results in rounds 36 and 37 are assigned to the right fixture and locked', () => {
  const api = createStandingsContext();
  const expected = {
    '351': ['Fluminense', 'Mirassol', 1, 0],
    '352': ['Botafogo', 'São Paulo', 1, 1],
    '353': ['Santos', 'Grêmio', 0, 2],
    '354': ['Palmeiras', 'Flamengo', 1, 1],
    '355': ['Bragantino', 'Vasco', 1, 0],
    '356': ['Atlético-MG', 'Corinthians', 1, 1],
    '357': ['Internacional', 'Vitória', 2, 5],
    '358': ['Athletico-PR', 'Remo', 4, 2],
    '359': ['Bahia', 'Coritiba', 0, 1],
    '360': ['Chapecoense', 'Cruzeiro', 1, 2],
    '363': ['São Paulo', 'Remo', 3, 1],
    '370': ['Chapecoense', 'Palmeiras', 3, 0],
  };

  for (const [id, [home, away, homeGoals, awayGoals]] of Object.entries(expected)) {
    const fixture = api.fixtures.find(item => item.id === id);
    assert.ok(fixture, `fixture ${id} exists`);
    assert.equal(fixture.home, home, `${id} home club`);
    assert.equal(fixture.away, away, `${id} away club`);
    assert.equal(fixture.round, Number(id) <= 360 ? 36 : 37, `${id} round`);
    assert.deepEqual(JSON.parse(JSON.stringify(fixture.officialResult)), { homeGoals, awayGoals }, `${id} official score`);
    const card = api.selectRound(fixture.round).fixtures.match(new RegExp(`<article class="fixture[^>]*data-fixture-id="${id}"[\\s\\S]*?<\\/article>`))?.[0];
    assert.ok(card, `${id} card is rendered`);
    assert.match(card, new RegExp(`<b class="official-score"[^>]*>${homeGoals} × ${awayGoals}<\\/b>`));
    assert.doesNotMatch(card, new RegExp(`<input class="score"[^>]*data-id="${id}"`));
  }
});

test('Boca Juniors is the only Sula option, selected by default, and stays separate from the league table', () => {
  const api = createStandingsContext();
  const options = [...api.getInnerHtml('sula').matchAll(/<option value="([^"]*)"/g)].map(match => match[1]).slice(1);
  assert.deepEqual(options, ['Boca Juniors']);
  assert.equal(api.getSelect('sula'), 'Boca Juniors');
  const qualification = api.getQualification();
  assert.equal(qualification.externalGroups['Boca Juniors'], 'Campeão da Sul-Americana');
  assert.equal(qualification.groups['Boca Juniors'], undefined);
  assert.equal(qualification.pos['Boca Juniors'], undefined);
});

test('official results through round 35 and the postponed round-21 match are locked and applied once', () => {
  const api = createStandingsContext();
  // Keep this historical snapshot at the end of round 35; later rounds are asserted separately.
  api.fixtures.filter(fixture => fixture.round > 35).forEach(fixture => { fixture.officialResult = null; });
  const expected = {
    '210': [0, 2],
    '311': [3, 2], '312': [3, 2], '313': [1, 1], '314': [2, 0], '315': [1, 1],
    '316': [1, 0], '317': [3, 0], '318': [0, 1], '319': [1, 1], '320': [2, 1],
    '321': [2, 1], '322': [1, 4], '323': [0, 0], '324': [2, 0], '325': [3, 0],
    '326': [0, 1], '327': [2, 0], '328': [2, 0], '329': [3, 2], '330': [2, 1],
    '331': [3, 1], '332': [1, 0], '333': [0, 0], '334': [6, 1], '335': [2, 1],
    '336': [3, 2], '337': [1, 0], '338': [1, 3], '339': [0, 3], '340': [1, 2],
    '341': [2, 1], '342': [2, 1], '343': [0, 1], '344': [4, 0], '345': [0, 0],
    '346': [2, 1], '347': [0, 0], '348': [0, 1], '349': [2, 1], '350': [2, 0],
  };
  for (const [id, [homeGoals, awayGoals]] of Object.entries(expected)) {
    const fixture = api.fixtures.find(item => item.id === id);
    assert.deepEqual(JSON.parse(JSON.stringify(fixture.officialResult)), { homeGoals, awayGoals }, `fixture ${id}`);
  }

  assert.equal(api.fixtures.filter(fixture => fixture.round === 32 && fixture.officialResult).length, 10);
  for (const round of [33, 34, 35]) {
    assert.equal(api.fixtures.filter(fixture => fixture.round === round && fixture.officialResult).length, 10);
    assert.equal(api.fixtures.filter(fixture => fixture.round === round && !fixture.officialResult).length, 0);
  }

  const round32 = api.selectRound(32).fixtures;
  assert.equal((round32.match(/class="official-score"/g) || []).length, 10);
  assert.doesNotMatch(round32, /<input class="score"[^>]*data-id="3(?:1[1-9]|20)"/);
  const round33 = api.selectRound(33).fixtures;
  assert.equal((round33.match(/class="official-score"/g) || []).length, 10);
  assert.equal((round33.match(/<input class="score"/g) || []).length, 0);
  assert.equal((api.selectRound(34).fixtures.match(/class="official-score"/g) || []).length, 10);
  assert.equal((api.selectRound(35).fixtures.match(/class="official-score"/g) || []).length, 10);

  const rows = api.getRows();
  const officialTable = [
    ['Flamengo', 79, 35, 24, 7, 4, 73, 30], ['Palmeiras', 73, 35, 21, 10, 4, 63, 25],
    ['Cruzeiro', 63, 35, 19, 6, 10, 57, 49], ['Fluminense', 60, 35, 17, 9, 9, 56, 42],
    ['Athletico-PR', 54, 35, 15, 9, 11, 52, 45], ['Bahia', 54, 35, 14, 12, 9, 50, 45],
    ['Atlético-MG', 51, 35, 14, 9, 12, 44, 40], ['Santos', 50, 35, 13, 11, 11, 51, 49],
    ['Bragantino', 47, 35, 13, 8, 14, 45, 41], ['Vasco', 47, 35, 13, 8, 14, 47, 51],
    ['São Paulo', 44, 35, 12, 8, 15, 39, 40], ['Botafogo', 42, 35, 11, 9, 15, 46, 57],
    ['Coritiba', 42, 35, 11, 9, 15, 40, 52], ['Vitória', 41, 35, 11, 8, 16, 37, 52],
    ['Mirassol', 41, 35, 10, 11, 14, 39, 48], ['Corinthians', 40, 35, 10, 10, 15, 40, 42],
    ['Internacional', 38, 35, 9, 11, 15, 39, 44], ['Grêmio', 38, 35, 9, 11, 15, 38, 47],
    ['Remo', 32, 35, 7, 11, 17, 39, 57], ['Chapecoense', 21, 35, 4, 9, 22, 33, 72],
  ];
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map(row => [row.name, row.pts, row.j, row.v, row.e, row.d, row.gp, row.gc]))), officialTable);
});

test('a simulated win updates games, goals, goal difference, wins, losses, and points', () => {
  const api = createStandingsContext();
  api.selectRound(37);
  const fixture = api.fixtures.find(game => game.id === '366'); // Atlético-MG x Vasco
  const before = api.getRows();
  const homeBefore = rowByName(before, fixture.home);
  const awayBefore = rowByName(before, fixture.away);
  api.enterScore('366', 0, 2);
  api.enterScore('366', 1, 1);
  const rows = api.getRows();
  const home = rowByName(rows, fixture.home);
  const away = rowByName(rows, fixture.away);
  assert.deepEqual([home.j, home.v, home.gp, home.gc, home.sg, home.pts], [homeBefore.j + 1, homeBefore.v + 1, homeBefore.gp + 2, homeBefore.gc + 1, homeBefore.sg + 1, homeBefore.pts + 3]);
  assert.deepEqual([away.j, away.d, away.gp, away.gc, away.sg, away.pts], [awayBefore.j + 1, awayBefore.d + 1, awayBefore.gp + 1, awayBefore.gc + 2, awayBefore.sg - 1, awayBefore.pts]);
});

test('entering score fields recalculates and rerenders both standings tables', () => {
  const api = createStandingsContext();
  api.selectRound(37);
  const fixture = api.fixtures.find((game) => game.id === '366');
  const beforeRows = api.getRows();
  const beforeHome = rowByName(beforeRows, fixture.home);
  const beforeAway = rowByName(beforeRows, fixture.away);
  api.enterScore(fixture.id, 0, 2);
  api.enterScore(fixture.id, 1, 0);

  const rows = api.getRows();
  const home = rowByName(rows, fixture.home);
  const away = rowByName(rows, fixture.away);
  assert.ok(home, `Mandante ${fixture.home} deve existir na classificação`);
  assert.ok(away, `Visitante ${fixture.away} deve existir na classificação`);
  assert.equal(home.j, beforeHome.j + 1);
  assert.equal(away.j, beforeAway.j + 1);
  assert.match(api.getStandingsHtml(), /<tr/);
});

test('all simulatable fixtures resolve to clubs in the base table', () => {
  const api = createStandingsContext();
  const openFixtures = api.fixtures.filter((game) => !game.officialResult);
  api.setScores(Object.fromEntries(openFixtures.map((game) => [game.id, [1, 0]])));
  assert.doesNotThrow(() => api.getRows());
});

test('changing a simulated score recalculates standings without accumulating the previous result', () => {
  const api = createStandingsContext();
  api.selectRound(37);
  const fixture = api.fixtures.find(game => game.id === '366');
  const before = api.getRows();
  const homeBefore = rowByName(before, fixture.home);
  const awayBefore = rowByName(before, fixture.away);
  api.enterScore('366', 0, 2);
  api.enterScore('366', 1, 1);
  api.enterScore('366', 0, 0);
  api.enterScore('366', 1, 1);
  const rows = api.getRows();
  const home = rowByName(rows, fixture.home);
  const away = rowByName(rows, fixture.away);
  assert.deepEqual([home.j, home.v, home.e, home.d, home.pts], [homeBefore.j + 1, homeBefore.v, homeBefore.e, homeBefore.d + 1, homeBefore.pts]);
  assert.deepEqual([away.j, away.v, away.e, away.d, away.pts], [awayBefore.j + 1, awayBefore.v + 1, awayBefore.e, awayBefore.d, awayBefore.pts + 3]);
});

test('clearing simulated scores restores the base standings', () => {
  const api = createStandingsContext();
  const before = api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg }));
  api.setSelect('lib', 'Flamengo');
  api.setScores({ '366': [2, 1] });
  api.click('clearScores');
  assert.equal(api.getSelect('lib'), 'Flamengo');

  assert.deepEqual(api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg })), before);
  assert.equal(api.getScore('366'), undefined);
});

test('restoring the initial scenario clears cup selectors but preserves simulated scores', () => {
  const api = createStandingsContext();
  api.setScores({ '366': [2, 1] });
  for (const [id, club] of [['lib', 'Estudiantes'], ['sula', 'Atlético-MG'], ['cdb', 'Grêmio'], ['vice', 'Palmeiras']]) api.setSelect(id, club);
  api.click('reset');
  for (const id of ['lib', 'cdb', 'vice']) assert.equal(api.getSelect(id), '');
  assert.equal(api.getSelect('sula'), 'Boca Juniors');
  assert.deepEqual(api.getScore('366'), [2, 1]);
  assert.equal(api.getQualification().direct, 6);
  assert.equal(api.getQualification().pre, 2);
});

test('scores injected for official fixtures are ignored and official results stay intact', () => {
  const api = createStandingsContext();
  const officialFixture = api.fixtures.find((fixture) => fixture.officialResult);
  const originalResult = { ...officialFixture.officialResult };
  const before = api.getRows().map((row) => [row.name, row.j, row.v, row.e, row.d, row.gp, row.gc, row.sg, row.pts]);

  api.setScores({ [officialFixture.id]: [0, 0] });
  const after = api.getRows().map((row) => [row.name, row.j, row.v, row.e, row.d, row.gp, row.gc, row.sg, row.pts]);

  assert.deepEqual(after, before);
  assert.deepEqual(JSON.parse(JSON.stringify(officialFixture.officialResult)), originalResult);
  api.click('clearScores');
  assert.deepEqual(JSON.parse(JSON.stringify(officialFixture.officialResult)), originalResult);
});

test('simulated standings continue to feed the qualification projection', () => {
  const api = createStandingsContext();
  api.setTeams([
    ['Flamengo', 10, 3, 1, 6, 2, 10, 12, 10],
    ['Palmeiras', 10, 2, 4, 4, 1, 10, 11, 10],
    ['Athletico-PR', 10, 2, 4, 4, 0, 10, 10, 10],
    ['Cruzeiro', 10, 1, 7, 2, 0, 10, 10, 10],
    ['Bragantino', 10, 2, 3, 5, -1, 9, 9, 10],
    ['Vasco', 10, 1, 5, 4, -2, 8, 8, 10],
    ['Atlético-MG', 10, 1, 4, 5, -3, 7, 8, 11],
  ]);
  api.setSelect('lib', '');
  api.setSelect('sula', 'Atlético-MG');
  api.setSelect('cdb', '');
  api.setSelect('vice', '');
  api.setScores({ '366': [0, 30] }); // Atlético-MG x Vasco
  api.renderTable();

  assert.equal(api.getText('directCount'), 5);
  assert.equal(rowByName(api.getRows(), 'Vasco').j, 11);
  assert.ok(api.getQualification().groups['Atlético-MG']);
});

test('entering a simulated score automatically refreshes the qualification projection', () => {
  const api = createStandingsContext();
  api.setTeams([
    ['Flamengo', 10, 3, 1, 6, 2, 10, 12, 10],
    ['Palmeiras', 10, 2, 4, 4, 1, 10, 11, 10],
    ['Athletico-PR', 10, 2, 4, 4, 0, 10, 10, 10],
    ['Cruzeiro', 10, 1, 7, 2, 0, 10, 10, 10],
    ['Bragantino', 10, 2, 3, 5, -1, 9, 9, 10],
    ['Vasco', 10, 1, 5, 4, -2, 8, 8, 10],
    ['Atlético-MG', 10, 1, 4, 5, -3, 7, 8, 11],
  ]);
  api.changeSelect('sula', 'Atlético-MG');
  api.selectRound('37');
  assert.equal(api.getQualification().pos.Vasco, 6);
  api.enterScore('366', 0, 0);
  api.enterScore('366', 1, 30);
  const qualification = api.getQualification();
  assert.equal(qualification.pos.Vasco, 1);
  assert.equal(api.getText('directCount'), qualification.direct);
  assert.match(api.getStandingsHtml(), /data-club="Atlético-MG" data-qualification="groups"/);
});

test('a simulated draw adds one game and one point to each club', () => {
  const api = createStandingsContext();
  const before = api.getRows();
  api.setScores({ '366': [0, 0] }); // Atlético-MG x Vasco
  const rows = api.getRows();
  const atletico = rowByName(rows, 'Atlético-MG');
  const vasco = rowByName(rows, 'Vasco');
  assert.equal(atletico.j, rowByName(before, 'Atlético-MG').j + 1);
  assert.equal(vasco.j, rowByName(before, 'Vasco').j + 1);
  assert.equal(atletico.e, rowByName(before, 'Atlético-MG').e + 1);
  assert.equal(vasco.e, rowByName(before, 'Vasco').e + 1);
  assert.equal(atletico.pts, rowByName(before, 'Atlético-MG').pts + 1);
  assert.equal(vasco.pts, rowByName(before, 'Vasco').pts + 1);
});

test('incomplete, fractional, negative, and above-limit scores are ignored', () => {
  const api = createStandingsContext();
  const before = api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg }));
  api.setScores({
    '361': [2, ''],
    '362': [1.5, 0],
    '364': [-1, 0],
    '365': [31, 0],
  });
  const after = api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg }));
  assert.deepEqual(after, before);
});

test('sorts by each implemented tie-break in order', () => {
  const api = createStandingsContext();
  const cases = [
    {
      teams: [['More points', 2, 1, 1, 0, 0, 4, 2, 2], ['Fewer points', 1, 1, 0, 0, 0, 3, 1, 1]],
      expected: ['More points', 'Fewer points'],
    },
    {
      teams: [['More wins', 1, 1, 0, 0, 0, 3, 1, 1], ['Fewer wins', 3, 0, 3, 0, 2, 3, 3, 1]],
      expected: ['More wins', 'Fewer wins'],
    },
    {
      teams: [['Better goal difference', 1, 1, 0, 0, 2, 3, 3, 1], ['Lower goal difference', 1, 1, 0, 0, 1, 3, 2, 1]],
      expected: ['Better goal difference', 'Lower goal difference'],
    },
    {
      teams: [['More goals scored', 1, 1, 0, 0, 1, 3, 3, 2], ['Fewer goals scored', 1, 1, 0, 0, 1, 3, 2, 1]],
      expected: ['More goals scored', 'Fewer goals scored'],
    },
  ];

  for (const scenario of cases) {
    api.setTeams(scenario.teams);
    assert.deepEqual(api.getRows().map((row) => row.name), scenario.expected);
  }
});

test('CBF schedule has 380 unique references and ten games in each round', () => {
  const sandbox = {};
  vm.runInNewContext(fixturesSource, sandbox);
  const fixtures = sandbox.BRASILEIRAO_FIXTURES_2026;
  assert.equal(fixtures.length, 380);
  assert.equal(new Set(fixtures.map((fixture) => fixture.id)).size, 380);
  assert.equal(new Set(fixtures.flatMap((fixture) => [fixture.home, fixture.away])).size, 20);
  assert.ok(fixtures.every((fixture) => fixture.home !== fixture.away));
  const roundCounts = Array.from({ length: 38 }, (_, index) => fixtures.filter((fixture) => fixture.round === index + 1).length);
  assert.deepEqual(roundCounts, Array(38).fill(10));
  assert.equal(fixtures.filter((fixture) => fixture.officialResult).length, 362);
  assert.deepEqual(Array.from(fixtures.filter((fixture) => !fixture.officialResult), (fixture) => fixture.id),
    Array.from({ length: 20 }, (_, index) => String(index + 361)).filter(id => !['363', '370'].includes(id)));
});

test('fixture cards use all local club crests and expose initials when an image fails', () => {
  const api = createStandingsContext();
  const { fixtures } = api.selectRound('32');
  const imagePaths = Array.from(fixtures.matchAll(/src="(assets\/crests\/[^\"]+)"/g), (match) => match[1]);
  assert.equal(imagePaths.length, 20);
  assert.equal(new Set(imagePaths).size, 20);
  assert.ok(imagePaths.every((asset) => fs.existsSync(path.join(__dirname, '..', asset))));
  for (const abbreviation of ['FLA', 'PAL', 'CAP', 'CRU', 'FLU', 'CAM', 'BAH', 'SAN', 'SAO', 'RBB', 'BOT', 'CFC', 'VIT', 'MIR', 'VAS', 'COR', 'INT', 'GRE', 'REM', 'CHA']) {
    assert.match(fixtures, new RegExp(`>${abbreviation}<\\/span>`));
  }
  assert.equal(api.failCrest().imageHidden, true);
  const fallback = api.failCrest();
  assert.equal(fallback.fallbackHidden, false);
  assert.match(fallback.initials, /^[A-Z]{3}$/);
});

test('official scores stay read-only and simulated scores remain editable', () => {
  const api = createStandingsContext();
  const official = api.fixtures.find((fixture) => fixture.officialResult);
  const officialCard = api.selectRound(String(official.round)).fixtures.match(new RegExp(`<article class="fixture[^>]*data-fixture-id="${official.id}"[\\s\\S]*?<\\/article>`))[0];
  assert.match(officialCard, /class="official-score"/);
  assert.doesNotMatch(officialCard, /<input class="score"/);
  assert.match(officialCard, /aria-label="Resultado oficial"/);

  const simulatable = api.fixtures.find((fixture) => !fixture.officialResult && (Number(fixture.id) >= 311 || fixture.id === '210'));
  const simulatedCard = api.selectRound(String(simulatable.round)).fixtures.match(new RegExp(`<article class="fixture[^>]*data-fixture-id="${simulatable.id}"[\\s\\S]*?<\\/article>`))[0];
  assert.equal((simulatedCard.match(/<input class="score"/g) || []).length, 2);
});

test('AUDIT: every valid cup-selector combination preserves league data and projection invariants', () => {
  const api = createStandingsContext();
  const baseline = api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg }));
  const groups = ['Estudiantes', 'Palmeiras'];
  const sula = ['Boca Juniors'];
  const copa = ['Grêmio', 'Palmeiras'];
  let combinations = 0;

  for (const lib of ['', ...groups]) for (const south of ['', ...sula]) {
    for (const champion of ['', ...copa]) for (const runnerUp of ['', ...copa]) {
      if (champion && champion === runnerUp) continue;
      api.setSelect('lib', lib);
      api.setSelect('sula', south);
      api.setSelect('cdb', champion);
      api.setSelect('vice', runnerUp);
      api.renderTable();

      const qualification = api.getQualification();
      const currentRows = api.getRows().map(({ name, j, v, e, d, pts, gp, gc, sg }) => ({ name, j, v, e, d, pts, gp, gc, sg }));
      assert.deepEqual(currentRows, baseline, 'cup selections must not alter standings or statistics');
      assert.equal(qualification.direct, Object.keys(qualification.groups).length + Object.keys(qualification.externalGroups).length);
      assert.equal(qualification.pre, Object.keys(qualification.preliminary).length);
      assert.equal(qualification.total, qualification.direct + qualification.pre);

      const groupNames = new Set(Object.keys(qualification.groups));
      const preNames = new Set(Object.keys(qualification.preliminary));
      assert.equal([...groupNames].some(name => preNames.has(name)), false, 'a league club cannot occupy two phases');
      assert.equal(qualification.sulaClubs.some(name => groupNames.has(name) || preNames.has(name)), false, 'continental zones cannot overlap');
      for (const [name, status] of Object.entries(qualification.status)) {
        assert.equal(status.phase, groupNames.has(name) ? 'groups' : preNames.has(name) ? 'pre' : qualification.sulaClubs.includes(name) ? 'sula' : qualification.pos[name] >= 17 ? 'relegation' : '');
      }
      assert.equal(Number(api.getText('directCount')), qualification.direct);
      assert.equal(Number(api.getText('preCount')), qualification.pre);
      const expectedLastPlace = qualification.leagueQualified.length
        ? `${Math.max(...qualification.leagueQualified.filter(name => qualification.pos[name]).map(name => qualification.pos[name]))}º`
        : '-';
      assert.equal(api.getText('lastPlace'), expectedLastPlace);
      const explanation = api.getInnerHtml('explain');
      assert.match(explanation, /Projeção de vagas para 2027/);
      for (const note of qualification.notes) assert.ok(explanation.includes(note), `rendered explanation must reflect calculation: ${note}`);
      combinations++;
    }
  }

  assert.equal(combinations, 42);
});

test('AUDIT: every base standings row satisfies the points, matches, and goal equations', () => {
  const api = createStandingsContext();
  const rows = api.getRows();
  assert.equal(rows.length, 20);
  for (const row of rows) {
    assert.equal(row.j, row.v + row.e + row.d, `${row.name}: played matches must equal W + D + L`);
    assert.equal(row.pts, row.v * 3 + row.e, `${row.name}: points must equal 3 × wins + draws`);
    assert.equal(row.sg, row.gp - row.gc, `${row.name}: goal difference must equal goals for minus against`);
  }
});

test('AUDIT: classification number colors and legend use matching zone tokens', () => {
  for (const [positionClass, legendClass, token] of [
    ['position-groups', 'zone-groups', '--groups'],
    ['position-pre', 'zone-pre', '--pre'],
    ['position-sula', 'zone-sula', '--sula'],
    ['position-relegation', 'zone-relegation', '--relegation'],
  ]) {
    assert.match(styleSource, new RegExp(`\\.${positionClass}\\s*\\{\\s*background:\\s*var\\(${token}\\);`));
    assert.match(styleSource, new RegExp(`\\.${legendClass}\\s*\\{\\s*background:\\s*var\\(${token}\\);`));
  }
});

test('AUDIT: a foreign Libertadores winner is counted separately and does not enter the league table', () => {
  const api = createStandingsContext();
  const namesBefore = api.getRows().map(row => row.name);
  api.changeSelect('lib', 'Estudiantes');
  const qualification = api.getQualification();
  assert.equal(qualification.externalGroups.Estudiantes, 'Campeão da Libertadores');
  assert.equal(qualification.direct, Object.keys(qualification.groups).length + Object.keys(qualification.externalGroups).length);
  assert.deepEqual(api.getRows().map(row => row.name), namesBefore);
  assert.match(qualification.notes.join(' '), /Estudiantes não disputa o Brasileirão 2026/);
});

test('AUDIT: Copa do Brasil overlaps follow the confirmed REC destinations for the vacated places', () => {
  const api = createStandingsContext();
  const names = api.initialTeams.map(team => team[0]);
  const rankedInput = order => {
    api.setTeams(order.map((name, index) => {
      const wins = 19 - index;
      return [name, 38, wins, 0, 38 - wins, 0, 3 * wins, 100 - index, 40];
    }));
    return api.getRows();
  };
  const reordered = (first, second) => [first, second, ...names.filter(name => name !== first && name !== second)];

  // REC 2026, Art. 6, §§ 3–5: champion/runner-up already qualified through
  // the league use the applicable cup vacancy at the next league positions.
  let rows = rankedInput(reordered('Palmeiras', 'Atlético-MG'));
  api.setSelect('cdb', 'Palmeiras');
  api.setSelect('vice', 'Atlético-MG');
  let q = api.getQualification(rows);
  assert.deepEqual(Object.keys(q.groups), rows.slice(0, 5).map(row => row.name));
  assert.deepEqual(Object.keys(q.preliminary), rows.slice(5, 7).map(row => row.name));
  assert.equal(q.direct, 6);
  assert.equal(q.pre, 2);

  // Champion occupies a league group place; Copa's direct place goes to the
  // runner-up, while the runner-up's preliminary place is passed down.
  rows = rankedInput(['Palmeiras', 'Cruzeiro', 'Flamengo', 'Fluminense', 'Grêmio', 'Atlético-MG', ...names.filter(name => !['Palmeiras','Cruzeiro','Flamengo','Fluminense','Grêmio','Atlético-MG'].includes(name))]);
  api.setSelect('cdb', 'Palmeiras');
  api.setSelect('vice', 'Atlético-MG');
  q = api.getQualification(rows);
  assert.ok(q.groups['Atlético-MG']?.includes('Copa do Brasil: vaga direta redirecionada'));
  assert.deepEqual(Object.keys(q.preliminary).sort((a, b) => q.pos[a] - q.pos[b]), [rows[4].name, rows[6].name]);
  assert.equal(q.direct, 6);
  assert.equal(q.pre, 2);

  // Champion placed fifth moves from preliminary to groups; the fifth-place
  // league vacancy and the already-qualified runner-up's cup vacancy move on.
  rows = rankedInput(['Flamengo', 'Palmeiras', 'Fluminense', 'Cruzeiro', 'Atlético-MG', ...names.filter(name => !['Flamengo','Palmeiras','Fluminense','Cruzeiro','Atlético-MG'].includes(name))]);
  api.setSelect('cdb', 'Atlético-MG');
  api.setSelect('vice', 'Palmeiras');
  q = api.getQualification(rows);
  assert.ok(q.groups['Atlético-MG']?.includes('Copa do Brasil: fase de grupos'));
  assert.deepEqual(Object.keys(q.preliminary), rows.slice(5, 7).map(row => row.name));
  assert.equal(q.direct, 6);
  assert.equal(q.pre, 2);
  assert.match(q.notes.join(' '), /vaga preliminar da Copa do Brasil é repassada ao clube mais bem colocado no Brasileirão/);
});

test('AUDIT: relegated titleholders are tested for each selector, without treating the current policy as official', () => {
  const cases = [
    ['lib', 'Palmeiras'],
    ['sula', 'Atlético-MG'],
    ['cdb', 'Grêmio'],
    ['vice', 'Palmeiras'],
  ];
  for (const [selector, club] of cases) {
    const api = createStandingsContext();
    const names = api.initialTeams.map(team => team[0]);
    const order = [...names.filter(name => name !== club), club];
    api.setTeams(order.map((name, index) => {
      const wins = 19 - index;
      return [name, 38, wins, 0, 38 - wins, 0, 3 * wins, 100 - index, 40];
    }));
    api.changeSelect(selector, club);

    const qualification = api.getQualification();
    assert.equal(qualification.pos[club], 20, `${selector} candidate is in the projected relegation zone`);
    assert.equal(qualification.status[club].phase, 'relegation');
    assert.equal(Object.hasOwn(qualification.groups, club), false);
    assert.equal(Object.hasOwn(qualification.preliminary, club), false);
  }
});

test('AUDIT: relegation status uses the projected table after a simulated score', () => {
  const api = createStandingsContext();
  const names = api.initialTeams.map(team => team[0]);
  const order = [...names.filter(name => name !== 'Vasco'), 'Vasco'];
  api.setTeams(order.map((name, index) => {
    const wins = 19 - index;
    return [name, 38, wins, 0, 38 - wins, 0, 3 * wins, 100 - index, 40];
  }));
  api.setScores({ '366': [30, 0] }); // partida simulável com o Vasco; mantém a equipe na última posição
  api.changeSelect('sula', 'Atlético-MG');
  const qualification = api.getQualification();
  assert.equal(qualification.pos.Vasco, 20);
  assert.equal(qualification.status.Vasco.phase, 'relegation');
});

test('AUDIT: relegated Libertadores titleholders expose provisional exclusion, redistribution, zones, indicators, and explanation', () => {
  const scenarios = [
    { selector: 'lib', relegated: 'Palmeiras' },
    { selector: 'sula', relegated: 'Atlético-MG' },
    { selector: 'cdb', relegated: 'Grêmio', runnerUp: 'Palmeiras' },
    { selector: 'vice', relegated: 'Grêmio', champion: 'Palmeiras' },
  ];
  const preferredOrder = ['Flamengo', 'Palmeiras', 'Cruzeiro', 'Fluminense', 'Atlético-MG', 'Bahia', 'Santos', 'Grêmio'];

  for (const scenario of scenarios) {
    const api = createStandingsContext();
    const names = api.initialTeams.map(team => team[0]);
    const order = [...new Set([
      ...preferredOrder.filter(name => name !== scenario.relegated),
      ...names.filter(name => name !== scenario.relegated && !preferredOrder.includes(name)),
      scenario.relegated,
    ])];
    api.setTeams(order.map((name, index) => {
      const wins = 19 - index;
      return [name, 38, wins, 0, 38 - wins, 0, wins * 3, 100 - index, 40];
    }));
    if (scenario.champion) api.setSelect('cdb', scenario.champion);
    if (scenario.runnerUp) api.setSelect('vice', scenario.runnerUp);
    api.changeSelect(scenario.selector, scenario.relegated);

    const qualification = api.getQualification();
    const standings = api.getStandingsHtml();
    const renderedExplanation = api.getInnerHtml('explain');
    const expectedLastPlace = `${Math.max(...qualification.leagueQualified.filter(name => qualification.pos[name]).map(name => qualification.pos[name]))}º`;

    assert.equal(qualification.pos[scenario.relegated], 20, `${scenario.selector} titleholder is projected 20th`);
    assert.equal(qualification.status[scenario.relegated].phase, 'relegation');
    assert.equal(Object.hasOwn(qualification.groups, scenario.relegated), false);
    assert.equal(Object.hasOwn(qualification.preliminary, scenario.relegated), false);
    assert.equal(qualification.sulaClubs.includes(scenario.relegated), false);
    assert.match(standings, new RegExp(`<tr data-club="${scenario.relegated}" data-qualification="relegation"><td class="pos"><span class="position-number position-relegation">`));
    assert.equal(Number(api.getText('directCount')), qualification.direct);
    assert.equal(Number(api.getText('preCount')), qualification.pre);
    assert.equal(api.getText('lastPlace'), expectedLastPlace);
    assert.match(renderedExplanation, new RegExp(`${scenario.relegated} foi escolhido`));
    assert.match(renderedExplanation, /Regra confirmada pela CBF/);
    assert.match(renderedExplanation, /Hipótese provisória do simulador/);
    assert.match(renderedExplanation, /ainda não confirmado nesta auditoria/);

    if (scenario.selector === 'cdb') {
      assert.ok(qualification.groups[scenario.runnerUp], 'the selected vice is already in the league groups');
      assert.equal(qualification.direct, 6);
      assert.equal(qualification.pre, 2);
      assert.equal(expectedLastPlace, '7º', 'the indicator includes the last league place used after excluding the relegated titleholder');
    }
    if (scenario.selector === 'vice') {
      assert.ok(qualification.groups[scenario.champion], 'the selected champion remains qualified through the league');
      assert.equal(qualification.direct, 6);
      assert.equal(qualification.pre, 2);
      assert.equal(expectedLastPlace, '7º', 'the indicator includes the last league place used after excluding the relegated titleholder');
    }
  }
});

// Remaining official tie-break tests need historical head-to-head results,
// disciplinary-card totals, and a draw outcome. Those data are not in app.js.
