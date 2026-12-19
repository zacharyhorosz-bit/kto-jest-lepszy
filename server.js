// Ślepe porównanie piłkarzy – serwer (Node 18+, bez zależności)
// Uruchom: node server.js  →  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const CACHE_FILE = path.join(__dirname, 'cache.json');
const CACHE_TTL = 6 * 60 * 60 * 1000; // 6 h
const MIN_MINUTES = 450;

const LEAGUES = [
  { id: 47, name: 'Premier League', country: 'ENG' },
  { id: 87, name: 'LaLiga', country: 'ESP' },
  { id: 54, name: 'Bundesliga', country: 'GER' },
  { id: 55, name: 'Serie A', country: 'ITA' },
  { id: 53, name: 'Ligue 1', country: 'FRA' },
];

// Statystyki FotMob (nazwy plików data.fotmob.com/stats/<liga>/season/<sezon>/<stat>.json)
const STATS = {
  goals: { label: 'Gole' },
  goal_assist: { label: 'Asysty' },
  _goals_and_goal_assist: { label: 'Gole + asysty' },
  expected_goals: { label: 'xG', dec: 2 },
  expected_assists: { label: 'xA', dec: 2 },
  won_contest: { label: 'Udane dryblingi', p90: true, subPct: 'skut.' },
  total_att_assist: { label: 'Stworzone sytuacje' },
  big_chance_created: { label: 'Stworzone wielkie szanse' },
  big_chance_missed: { label: 'Zmarnowane wielkie szanse', lowerBetter: true },
  ontarget_scoring_att: { label: 'Strzały celne', p90: true },
  total_scoring_att: { label: 'Strzały', p90: true },
  touches_in_opp_box: { label: 'Kontakty w polu karnym rywala', p90: true, subTotal: true },
  accurate_pass: { label: 'Celne podania', p90: true, subPct: 'celność' },
  accurate_long_balls: { label: 'Celne długie podania', p90: true, subPct: 'celność' },
  total_tackle: { label: 'Odbiory', p90: true, subTotal: true },
  interception: { label: 'Przechwyty', p90: true, subTotal: true },
  ball_recovery: { label: 'Odzyskane piłki', p90: true, subTotal: true },
  defensive_contributions: { label: 'Akcje defensywne', p90: true, subTotal: true },
  effective_clearance: { label: 'Wybicia', p90: true, subTotal: true },
  outfielder_block: { label: 'Zablokowane strzały', p90: true, subTotal: true },
  saves: { label: 'Obrony', p90: true, subTotal: true },
  _save_percentage: { label: '% obronionych strzałów', pct: true, dec: 1 },
  clean_sheet: { label: 'Czyste konta' },
  _goals_prevented: { label: 'Gole zapobiegnięte', dec: 2 },
  goals_conceded: { label: 'Stracone gole', lowerBetter: true, p90: true, subTotal: true },
  total_high_claim: { label: 'Wyłapane dośrodkowania', p90: true, subTotal: true },
  rating: { label: 'Ocena FotMob', dec: 2 },
};

// 7 statystyk dla każdej pozycji (+ zawsze minuty)
const POSITIONS = {
  GK: { label: 'Bramkarz', stats: ['saves', '_save_percentage', '_goals_prevented', 'clean_sheet', 'goals_conceded', 'total_high_claim', 'accurate_pass'] },
  CB: { label: 'Środkowy obrońca', stats: ['total_tackle', 'interception', 'effective_clearance', 'outfielder_block', 'ball_recovery', 'accurate_pass', 'accurate_long_balls'] },
  FB: { label: 'Boczny obrońca / wahadłowy', stats: ['total_tackle', 'interception', 'defensive_contributions', 'total_att_assist', 'goal_assist', 'expected_assists', 'won_contest'] },
  CM: { label: 'Środkowy pomocnik', stats: ['accurate_pass', 'accurate_long_balls', 'total_att_assist', 'total_tackle', 'interception', 'ball_recovery', '_goals_and_goal_assist'] },
  AM: { label: 'Ofensywny pomocnik', stats: ['goals', 'goal_assist', 'total_att_assist', 'big_chance_created', 'expected_goals', 'expected_assists', 'won_contest'] },
  W: { label: 'Skrzydłowy', stats: ['goals', 'goal_assist', 'won_contest', 'total_att_assist', 'big_chance_created', 'expected_goals', 'expected_assists'] },
  ST: { label: 'Napastnik', stats: ['goals', 'expected_goals', 'ontarget_scoring_att', 'total_scoring_att', 'goal_assist', 'big_chance_missed', 'touches_in_opp_box'] },
};

// Kody pozycji FotMob: dziesiątki = linia (1 bramka, 3 obrona, 6 def. pomoc, 7 pomoc, 8 ofens. pomoc, 10-11 atak),
// jedności = miejsce w poprzek boiska (niskie = prawa strona, wysokie = lewa)
function positionGroup(id) {
  id = Number(id);
  if (!id) return null;
  if (id < 20) return 'GK';
  const line = Math.floor(id / 10), lane = id % 10;
  if (line <= 5) return (lane <= 2 || lane >= 8) ? 'FB' : 'CB';
  if (line === 6) return (lane <= 2 || lane >= 8) ? 'FB' : 'CM';
  if (line === 7) return (lane <= 2 || lane >= 8) ? 'W' : 'CM';
  if (line === 8 || line === 9) return (lane <= 3 || lane >= 7) ? 'W' : 'AM';
  if (line === 10) return (lane <= 3 || lane >= 7) ? 'W' : 'ST';
  return 'ST';
}

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
  'Accept': 'application/json, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'pl,en;q=0.8',
};

async function get(url, asText = false) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: HEADERS });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return asText ? await r.text() : await r.json();
    } catch (e) {
      if (attempt === 2) throw new Error(`${url}: ${e.message}`);
      await new Promise(res => setTimeout(res, 600 * (attempt + 1)));
    }
  }
}

// Znajdź ID bieżącego sezonu ligi (API, a jeśli wymaga podpisu – strona HTML)
async function resolveSeason(leagueId) {
  const re = new RegExp(`stats/${leagueId}/season/([0-9]+(?:-[A-Za-z0-9]+)?)/`, 'g');
  const sources = [
    `https://www.fotmob.com/api/leagues?id=${leagueId}&ccode3=POL`,
    `https://www.fotmob.com/api/data/leagues?id=${leagueId}&ccode3=POL`,
    `https://www.fotmob.com/leagues/${leagueId}/stats`,
    `https://www.fotmob.com/leagues/${leagueId}/overview`,
  ];
  for (const url of sources) {
    try {
      const txt = await get(url, true);
      if (!txt) continue;
      const ids = [...txt.matchAll(re)].map(m => m[1]);
      if (ids.length) {
        const count = {};
        ids.forEach(i => (count[i] = (count[i] || 0) + 1));
        return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
      }
    } catch (e) { /* następne źródło */ }
  }
  throw new Error(`Nie udało się ustalić sezonu dla ligi ${leagueId}`);
}

async function pool(items, limit, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx]); }
  }));
  return out;
}

async function loadLeague(league) {
  const season = await resolveSeason(league.id);
  const players = new Map();
  const statNames = Object.keys(STATS);
  const sizes = {};
  await pool(statNames, 6, async stat => {
    const url = `https://data.fotmob.com/stats/${league.id}/season/${season}/${stat}.json`;
    let data;
    try { data = await get(url); } catch (e) { console.warn('  ! ' + e.message); return; }
    const list = data?.TopLists?.[0]?.StatList || [];
    sizes[stat] = list.length;
    for (const e of list) {
      const id = e.ParticiantId ?? e.ParticipantId;
      if (!id) continue;
      let p = players.get(id);
      if (!p) {
        p = { id, name: e.ParticipantName, team: e.TeamName, teamId: e.TeamId, country: e.ParticipantCountryCode,
              league: league.name, leagueId: league.id, minutes: 0, matches: 0, positions: [], stats: {} };
        players.set(id, p);
      }
      // Sprowadź wszystko do sum sezonowych (część list FotMob podaje wartość na 90 min)
      const def = STATS[stat], val = Number(e.StatValue) || 0, sub = Number(e.SubStatValue) || 0;
      if (def.p90) p.stats[stat] = def.subTotal ? sub : Math.round(val * (e.MinutesPlayed || 0) / 90);
      else p.stats[stat] = val;
      if (def.subPct) (p.sub ||= {})[stat] = sub;
      if (e.MinutesPlayed > p.minutes) p.minutes = e.MinutesPlayed;
      if (e.MatchesPlayed > p.matches) p.matches = e.MatchesPlayed;
      if (Array.isArray(e.Positions) && e.Positions.length && !p.positions.length) p.positions = e.Positions;
      if (e.TeamName) p.team = e.TeamName;
    }
  });
  const result = []; let skipped = 0;
  for (const p of players.values()) {
    let group = positionGroup(p.positions[0]);
    if (!group && p.stats.saves !== undefined) group = 'GK';
    if (!group || p.stats.rating === undefined || p.minutes < MIN_MINUTES) continue;
    // listy „na 90” mają progi kwalifikacji – brak na liście to brak danych, a nie zero
    if (POSITIONS[group].stats.some(st => (STATS[st].p90 || STATS[st].pct || st === '_goals_prevented') && p.stats[st] === undefined)) { skipped++; continue; }
    p.group = group;
    result.push(p);
  }
  console.log(`  ${league.name}: sezon ${season}, ${result.length} zawodników (pominięto ${skipped} z niepełnymi danymi)`);
  if (process.env.DEBUG) console.log('   ', JSON.stringify(sizes));
  return { season, players: result };
}

let cache = null, loading = null;
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch {}

async function getData(force = false) {
  if (!force && cache && Date.now() - cache.time < CACHE_TTL) return cache;
  if (loading) return loading;
  loading = (async () => {
    console.log('Pobieranie danych z FotMob…');
    const players = [], seasons = {}, errors = [];
    for (const lg of LEAGUES) {
      try { const r = await loadLeague(lg); seasons[lg.id] = r.season; players.push(...r.players); }
      catch (e) { errors.push(`${lg.name}: ${e.message}`); console.warn('  ! ' + e.message); }
    }
    if (!players.length) throw new Error('Brak danych z FotMob. ' + errors.join(' | '));
    cache = { time: Date.now(), seasons, errors, players };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
    return cache;
  })().finally(() => (loading = null));
  return loading;
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/data') {
      const d = await getData(url.searchParams.get('refresh') === '1');
      return send(res, 200, { time: d.time, seasons: d.seasons, errors: d.errors, leagues: LEAGUES,
        positions: POSITIONS, stats: STATS, players: d.players });
    }
    const file = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
    const fp = path.join(__dirname, 'public', file);
    if (fs.existsSync(fp)) {
      const ext = path.extname(fp);
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
      return send(res, 200, fs.readFileSync(fp, 'utf8'), types[ext] || 'text/plain');
    }
    send(res, 404, { error: 'Nie znaleziono' });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(PORT, () => {
  console.log(`Ślepe porównanie piłkarzy → http://localhost:${PORT}`);
  getData().catch(e => console.warn(e.message));
});
