"use strict";

// ------------------------------------------------------------------ estado

const S = { club: null, index: null, evo: [], type: "all", cache: {}, charts: [] };
const TYPE_LABEL = { leagueMatch: "Liga", playoffMatch: "Playoff", friendlyMatch: "Amistoso" };
const POS_LABEL = { goalkeeper: "GOL", defender: "DEF", midfielder: "MEI", forward: "ATA" };
const RES_LABEL = { V: "Vitória", E: "Empate", D: "Derrota" };
const app = document.getElementById("app");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? "–" : Number(n).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "–");
const dateFmt = (ts, withTime = true) => new Date(ts * 1000).toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit",
  ...(withTime ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }),
});
const img = (src, cls = "") => src ? `<img src="${esc(src)}" class="${cls}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : "";
const ratingColor = (r) => r >= 8.5 ? "#4cc38a" : r >= 7.5 ? "#a6d96a" : r >= 6.5 ? "#e5b94a" : "#e5534b";
const ratingTag = (r) => r ? `<span class="rating" style="background:${ratingColor(r)}">${fmt(r, 1)}</span>` : "–";
const pill = (r) => `<span class="pill ${r}" title="${RES_LABEL[r]}">${r}</span>`;
const playerLink = (name) => `<a href="#/jogador/${encodeURIComponent(name)}">${esc(name)}</a>`;

async function getJSON(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

function matches() {
  const all = S.index?.matches ?? [];
  return S.type === "all" ? all : all.filter((m) => m.type === S.type);
}

// ------------------------------------------------------------------ cálculos

function playerTotals(list = matches()) {
  const by = {};
  for (const m of list) {
    for (const [name, p] of Object.entries(m.players)) {
      const t = (by[name] ??= { name, games: 0, ratingSum: 0, goals: 0, assists: 0, mom: 0, passesmade: 0,
        passattempts: 0, shots: 0, tacklesmade: 0, tackleattempts: 0, redcards: 0, saves: 0, wins: 0,
        pos: {}, events: {}, ratings: [] });
      t.games++; t.ratingSum += p.rating; t.ratings.push(p.rating);
      for (const k of ["goals", "assists", "mom", "passesmade", "passattempts", "shots", "tacklesmade", "tackleattempts", "redcards", "saves"]) t[k] += p[k] || 0;
      if (m.result === "V") t.wins++;
      t.pos[p.pos] = (t.pos[p.pos] || 0) + 1;
      for (const [k, v] of Object.entries(p.events || {})) t.events[k] = (t.events[k] || 0) + v;
    }
  }
  for (const t of Object.values(by)) {
    t.rating = t.ratingSum / t.games;
    t.mainPos = Object.entries(t.pos).sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  return Object.values(by);
}

function record(list = matches()) {
  const r = { V: 0, E: 0, D: 0, gf: 0, ga: 0, n: list.length };
  for (const m of list) { r[m.result]++; r.gf += m.gf; r.ga += m.ga; }
  return r;
}

// ------------------------------------------------------------------ gráficos

function chart(canvasId, config) {
  if (!window.Chart) return;
  const el = document.getElementById(canvasId);
  if (!el) return;
  Chart.defaults.color = "#b5b5b5";
  Chart.defaults.borderColor = "rgba(255,255,255,.12)";
  S.charts.push(new Chart(el, { ...config, options: { responsive: true, maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false }, ...config.options } }));
}

function movingAvg(values, n = 3) {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - n + 1), i + 1);
    return +(slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(2);
  });
}

// ------------------------------------------------------------------ páginas

function pageOverview() {
  const c = S.club ?? {};
  const list = matches();
  const r = record(list);
  const ov = c.overall, season = c.leaderboardSeason, all = c.leaderboardAllTime;
  // Números oficiais da EA (incluem jogos de antes do coletor) quando não há filtro de tipo.
  const members = S.club?.members?.members ?? [];
  const official = S.type === "all" && (season || all) && members.length;
  const eaRows = members.map((m) => ({ name: m.name, games: +m.gamesPlayed || 0, rating: +m.ratingAve || 0,
    goals: +m.goals || 0, assists: +m.assists || 0, mom: +m.manOfTheMatch || 0 }));
  const totals = official ? eaRows : playerTotals(list);
  const maxGames = Math.max(0, ...totals.map((t) => t.games));
  const top = (key, min = 1) => totals.filter((t) => t.games >= min && t[key] > 0).sort((a, b) => b[key] - a[key] || b.games - a.games)[0];
  const best = top("rating", Math.max(1, Math.ceil(maxGames / 3)));
  const scorer = top("goals"), assist = top("assists"), mvp = top("mom");
  const camp = official ? (season ?? all) : null;
  const cr = camp ? { V: +camp.wins || 0, E: +camp.ties || 0, D: +camp.losses || 0, gf: +camp.goals || 0, ga: +camp.goalsAgainst || 0 } : r;
  cr.n = cr.V + cr.E + cr.D;
  const kit = (colors) => colors?.length ? `<span class="kit">${colors.map((h) => `<span style="background:${h}"></span>`).join("")}</span>` : "";
  const last = list[0];

  app.innerHTML = `
    <section class="title-hero">
      <h1 class="wordmark">AI <span>CREDO</span></h1>
      <div class="sub">
        ${img(c.crest).replace("<img", '<img style="width:44px;height:44px;object-fit:contain"')}
        ${c.stadium ? `<span>🏟️ ${esc(c.stadium)}</span>` : ""}
        ${kit(c.kitColors?.home)} ${kit(c.kitColors?.away)} ${kit(c.kitColors?.third)}
        ${c.divisionCrest ? `<span title="Divisão ${c.division}">${img(c.divisionCrest).replace("<img", '<img style="height:40px"')}</span>` : ""}
        ${c.reputationIcon ? `<span title="Reputação ${c.reputationTier}">${img(c.reputationIcon).replace("<img", '<img style="height:40px"')}</span>` : ""}
      </div>
      <div class="stripe-bar"></div>
    </section>

    <div class="grid">
      ${stat(official ? "Campanha (EA)" : "Jogos salvos", cr.n, `${cr.V}V · ${cr.E}E · ${cr.D}D`)}
      ${stat("Aproveitamento", cr.n ? Math.round(((cr.V * 3 + cr.E) / (cr.n * 3)) * 100) + "%" : "–", "dos pontos possíveis")}
      ${stat("Gols", `${cr.gf} : ${cr.ga}`, `saldo ${cr.gf - cr.ga >= 0 ? "+" : ""}${cr.gf - cr.ga}`)}
      ${season ? stat("Temporada (EA)", `${season.points ?? "–"} pts`, `Divisão ${season.currentDivision ?? c.division ?? "–"} · ${season.cleanSheets ?? 0} jogos sem sofrer gol`) : ""}
      ${ov ? stat("Skill rating", ov.skillRating ?? "–", `invicto há ${ov.unbeatenstreak ?? 0} · ${ov.wstreak ?? 0} vitórias seguidas`) : ""}
      ${all ? stat("Histórico (EA)", `${all.gamesPlayed ?? "–"} jogos`, `${all.promotions ?? 0} acessos · ${all.relegations ?? 0} rebaix. · melhor div. ${all.bestDivision ?? "–"}`) : ""}
      ${official ? stat("Salvas no site", r.n, `${r.V}V · ${r.E}E · ${r.D}D · com detalhes`) : ""}
    </div>

    <h2>Forma recente</h2>
    <div class="card"><div class="form">${list.slice(0, 15).map((m) => `<a href="#/partida/${m.id}">${pill(m.result)}</a>`).join("") || '<span class="muted">Sem partidas ainda.</span>'}</div></div>

    <h2>Destaques <span class="muted" style="font-size:14px;font-family:system-ui">${official ? "(números oficiais da EA)" : "(partidas salvas)"}</span></h2>
    <div class="grid">
      ${best ? stat("Melhor nota média", fmt(best.rating, 2), playerLink(best.name)) : ""}
      ${scorer ? stat("Artilheiro", scorer.goals, playerLink(scorer.name)) : ""}
      ${assist ? stat("Garçom", assist.assists, playerLink(assist.name)) : ""}
      ${mvp?.mom ? stat("Mais MVPs", mvp.mom, playerLink(mvp.name)) : ""}
    </div>

    ${last ? `<h2>Última partida</h2><div class="card" style="padding:0">${matchRow(last)}</div>` : ""}

    <div class="grid wide" style="margin-top:28px">
      <div class="card"><h3>Nota média do time por partida</h3><div class="chart-box"><canvas id="ch-team"></canvas></div></div>
      <div class="card"><h3>Evolução (skill rating e pontos)</h3><div class="chart-box"><canvas id="ch-evo"></canvas></div></div>
    </div>`;

  const chrono = [...list].reverse();
  chart("ch-team", { type: "line", data: {
    labels: chrono.map((m) => dateFmt(m.ts)),
    datasets: [{ label: "Nota média", data: chrono.map((m) => avg(Object.values(m.players).map((p) => p.rating))),
      borderColor: "#ffffff", backgroundColor: "#ffffff", tension: .3 },
      { label: "Adversário", data: chrono.map((m) => m.opponent.avgRating), borderColor: "#7c7c7c", backgroundColor: "#7c7c7c", tension: .3 }] },
    options: { scales: { y: { suggestedMin: 5, suggestedMax: 10 } } } });
  const evo = S.evo.filter((e) => e.skillRating || e.points);
  if (evo.length) {
    chart("ch-evo", { type: "line", data: { labels: evo.map((e) => e.date.split("-").reverse().slice(0, 2).join("/")),
      datasets: [{ label: "Skill rating", data: evo.map((e) => e.skillRating), borderColor: "#ffffff", yAxisID: "y" },
        { label: "Pontos (temporada)", data: evo.map((e) => e.points), borderColor: "#e5b94a", yAxisID: "y1" }] },
      options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
  } else {
    document.getElementById("ch-evo").parentElement.innerHTML = '<p class="empty">Aparece depois que o coletor rodar em dias diferentes.</p>';
  }
}

const avg = (arr) => arr.length ? +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : null;
const stat = (label, value, sub = "") => `<div class="card stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;

function matchRow(m) {
  const c = S.club ?? {};
  const ourAvg = avg(Object.values(m.players).map((p) => p.rating));
  const mvp = Object.entries(m.players).find(([, p]) => p.mom)?.[0];
  return `<a class="match-row" href="#/partida/${m.id}">
    <span class="date muted">${dateFmt(m.ts)}<br><span class="tag">${TYPE_LABEL[m.type] ?? m.type}</span></span>
    <span class="team right"><span>${esc(c.name ?? "AI CREDO FC")}</span>${img(c.crest)}</span>
    <span class="score">${pill(m.result)} ${m.gf} – ${m.ga}${m.dnf ? ' <span class="tag">abandono</span>' : ""}</span>
    <span class="team">${img(m.opponent.crest)}<span>${esc(m.opponent.name)}</span></span>
    <span class="extra num">${ratingTag(ourAvg)}${mvp ? `<br><span class="muted" style="font-size:12px">⭐ ${esc(mvp)}</span>` : ""}</span>
  </a>`;
}

function pageMatches() {
  const list = matches();
  const filter = S.resultFilter ?? "all";
  const shown = filter === "all" ? list : list.filter((m) => m.result === filter);
  app.innerHTML = `
    <h1>Partidas <span class="muted" style="font-size:16px">(${shown.length})</span></h1>
    <div class="toolbar">${["all", "V", "E", "D"].map((k) =>
      `<button data-res="${k}" class="${filter === k ? "on" : ""}">${k === "all" ? "Todas" : RES_LABEL[k] + "s"}</button>`).join("")}</div>
    <div class="card" style="padding:0">${shown.map(matchRow).join("") || '<p class="empty">Nenhuma partida.</p>'}</div>`;
  app.querySelectorAll("[data-res]").forEach((b) => b.onclick = () => { S.resultFilter = b.dataset.res; pageMatches(); });
}

// ---- elenco

const SQUAD_SOURCES = {
  hist: "Histórico salvo",
  season: "Temporada (EA)",
  career: "Carreira (EA)",
};

function squadRows(source) {
  if (source === "season") {
    return (S.club?.members?.members ?? []).map((m) => ({ name: m.name, sub: m.proName, overall: +m.proOverall || null,
      games: +m.gamesPlayed, rating: +m.ratingAve, goals: +m.goals, assists: +m.assists, mom: +m.manOfTheMatch,
      passPct: +m.passSuccessRate, passes: +m.passesMade, shotPct: +m.shotSuccessRate, tackles: +m.tacklesMade,
      tacklePct: +m.tackleSuccessRate, winRate: +m.winRate, red: +m.redCards, pos: m.favoritePosition }));
  }
  if (source === "career") {
    return (S.club?.career?.members ?? []).map((m) => ({ name: m.name, games: +m.gamesPlayed, rating: +m.ratingAve,
      goals: +m.goals, assists: +m.assists, mom: +m.manOfTheMatch, pos: m.favoritePosition }));
  }
  return playerTotals().map((t) => ({ name: t.name, games: t.games, rating: +t.rating.toFixed(2), goals: t.goals,
    assists: t.assists, mom: t.mom, passPct: t.passattempts ? Math.round((t.passesmade / t.passattempts) * 100) : null,
    passes: t.passesmade, shots: t.shots, tackles: t.tacklesmade,
    tacklePct: t.tackleattempts ? Math.round((t.tacklesmade / t.tackleattempts) * 100) : null,
    winRate: Math.round((t.wins / t.games) * 100), red: t.redcards, pos: t.mainPos,
    ga: +((t.goals + t.assists) / t.games).toFixed(2) }));
}

const SQUAD_COLS = {
  hist: [["games", "J"], ["rating", "Nota"], ["goals", "Gols"], ["assists", "Assist."], ["ga", "G+A/J"], ["mom", "MVP"],
    ["passPct", "% Passe"], ["shots", "Chutes"], ["tackles", "Desarmes"], ["tacklePct", "% Des."], ["winRate", "% Vit."], ["red", "🟥"]],
  season: [["overall", "OVR"], ["games", "J"], ["rating", "Nota"], ["goals", "Gols"], ["assists", "Assist."], ["mom", "MVP"],
    ["passPct", "% Passe"], ["shotPct", "% Chute"], ["tackles", "Desarmes"], ["tacklePct", "% Des."], ["winRate", "% Vit."], ["red", "🟥"]],
  career: [["games", "J"], ["rating", "Nota"], ["goals", "Gols"], ["assists", "Assist."], ["mom", "MVP"]],
};

function pageSquad() {
  const source = S.squadSource ?? (S.club?.members?.members?.length ? "season" : "hist");
  const sortKey = S.squadSort ?? "rating";
  const rows = squadRows(source).sort((a, b) => (b[sortKey] ?? -1) - (a[sortKey] ?? -1));
  const cols = SQUAD_COLS[source];
  app.innerHTML = `
    <h1>Elenco</h1>
    <div class="toolbar">${Object.entries(SQUAD_SOURCES).map(([k, v]) =>
      `<button data-src="${k}" class="${k === source ? "on" : ""}">${v}</button>`).join("")}
      <span class="muted" style="font-size:13px">${source === "hist" ? "Calculado das partidas salvas (respeita o filtro de tipo)." : "Números oficiais da EA, incluem jogos de antes do coletor."}</span></div>
    <div class="table-wrap"><table>
      <thead><tr><th>Jogador</th><th>Pos.</th>${cols.map(([k, l]) =>
        `<th class="num sortable ${k === sortKey ? "sorted" : ""}" data-sort="${k}">${l}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr class="link" data-name="${esc(r.name)}">
        <td><strong>${esc(r.name)}</strong>${r.sub ? ` <span class="muted">${esc(r.sub)}</span>` : ""}</td>
        <td>${POS_LABEL[r.pos] ?? "–"}</td>
        ${cols.map(([k]) => `<td class="num">${k === "rating" ? ratingTag(r[k]) : k.endsWith("Pct") || k === "winRate" ? (r[k] == null ? "–" : r[k] + "%") : fmt(r[k], k === "ga" ? 2 : 0)}</td>`).join("")}
      </tr>`).join("") || `<tr><td colspan="${cols.length + 2}" class="empty">Sem dados ainda.</td></tr>`}</tbody>
    </table></div>`;
  app.querySelectorAll("[data-src]").forEach((b) => b.onclick = () => { S.squadSource = b.dataset.src; pageSquad(); });
  app.querySelectorAll("[data-sort]").forEach((th) => th.onclick = () => { S.squadSort = th.dataset.sort; pageSquad(); });
  app.querySelectorAll("tr[data-name]").forEach((tr) => tr.onclick = () => location.hash = `#/jogador/${encodeURIComponent(tr.dataset.name)}`);
}

// ---- jogador

function eventsBlock(events, games = 1) {
  const groups = (window.EVENT_GROUPS ?? []).map(([title, labels]) => {
    const items = Object.entries(labels).filter(([k]) => events[k]);
    if (!items.length) return "";
    return `<div><h3>${title}</h3><dl>${items.map(([k, l]) =>
      `<dt>${l}</dt><dd>${fmt(events[k])}</dd><dd class="avg">${games > 1 ? fmt(events[k] / games, 1) + "/j" : ""}</dd>`).join("")}</dl></div>`;
  }).join("");
  return `<div class="events">${groups || '<p class="muted">Sem eventos registrados.</p>'}</div>`;
}

function pagePlayer(name) {
  const list = matches().filter((m) => m.players[name]);
  const t = playerTotals(list).find((x) => x.name === name);
  const season = S.club?.members?.members?.find((m) => m.name === name);
  const career = S.club?.career?.members?.find((m) => m.name === name);
  if (!t && !season) { app.innerHTML = `<p class="empty">Jogador “${esc(name)}” sem dados.</p>`; return; }
  const chrono = [...list].reverse();
  const games = t?.games ?? 0;
  const best = [...list].sort((a, b) => b.players[name].rating - a.players[name].rating);

  app.innerHTML = `
    <section class="hero"><div>
      <h1>${esc(name)}</h1>
      <div class="badges muted">${season?.proName ? `<span>${esc(season.proName)}</span>` : ""}
        ${season?.proOverall ? `<span class="tag">OVR ${esc(season.proOverall)}</span>` : ""}
        ${season?.proHeight ? `<span>${esc(season.proHeight)} cm</span>` : ""}
        <span>${POS_LABEL[t?.mainPos ?? season?.favoritePosition] ?? ""}</span></div>
    </div></section>

    <div class="grid">
      ${stat("Jogos salvos", games, t ? `${t.wins} vitórias` : "")}
      ${stat("Nota média", t ? fmt(t.rating, 2) : "–", season ? `temporada EA: ${season.ratingAve}` : "")}
      ${stat("Gols / Assist.", t ? `${t.goals} / ${t.assists}` : "–", season ? `temporada EA: ${season.goals} / ${season.assists}` : "")}
      ${stat("MVPs", t?.mom ?? "–", career ? `carreira: ${career.gamesPlayed} jogos · ${career.goals} gols` : "")}
      ${stat("% Passe", t ? pct(t.passesmade, t.passattempts) : "–", t ? `${t.passesmade} certos` : "")}
      ${stat("Desarmes", t?.tacklesmade ?? "–", t ? pct(t.tacklesmade, t.tackleattempts) + " de sucesso" : "")}
    </div>

    <div class="grid wide" style="margin-top:20px">
      <div class="card"><h3>Nota por partida</h3><div class="chart-box"><canvas id="ch-rating"></canvas></div></div>
      <div class="card"><h3>Gols e assistências por partida</h3><div class="chart-box"><canvas id="ch-ga"></canvas></div></div>
      <div class="card"><h3>Evolução do overall (OVR)</h3><div class="chart-box"><canvas id="ch-ovr"></canvas></div></div>
      <div class="card"><h3>Posse: recuperadas x perdidas por terço</h3><div class="chart-box"><canvas id="ch-poss"></canvas></div></div>
    </div>

    <h2>Estatísticas detalhadas <span class="muted" style="font-size:13px">(total e média por jogo)</span></h2>
    <div class="card" style="padding:0">${eventsBlock(t?.events ?? {}, games)}</div>

    <h2>Partidas</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Data</th><th>Adversário</th><th>Placar</th><th>Pos.</th><th class="num">Nota</th><th class="num">G</th><th class="num">A</th><th class="num">Passes</th><th class="num">Chutes</th><th class="num">Desarmes</th></tr></thead>
      <tbody>${list.map((m) => { const p = m.players[name]; return `<tr class="link" data-id="${m.id}">
        <td>${dateFmt(m.ts)}</td><td>${esc(m.opponent.name)}</td><td>${pill(m.result)} ${m.gf}–${m.ga}</td>
        <td>${POS_LABEL[p.pos] ?? ""}</td><td class="num">${ratingTag(p.rating)}${p.mom ? " ⭐" : ""}</td>
        <td class="num">${p.goals}</td><td class="num">${p.assists}</td><td class="num">${p.passesmade}/${p.passattempts}</td>
        <td class="num">${p.shots}</td><td class="num">${p.tacklesmade}/${p.tackleattempts}</td></tr>`; }).join("")}</tbody>
    </table></div>
    ${best.length > 1 ? `<p class="muted">Melhor partida: ${fmt(best[0].players[name].rating, 1)} vs ${esc(best[0].opponent.name)} · Pior: ${fmt(best.at(-1).players[name].rating, 1)} vs ${esc(best.at(-1).opponent.name)}</p>` : ""}`;

  app.querySelectorAll("tr[data-id]").forEach((tr) => tr.onclick = () => location.hash = `#/partida/${tr.dataset.id}`);
  const labels = chrono.map((m) => dateFmt(m.ts));
  const ratings = chrono.map((m) => m.players[name].rating);
  chart("ch-rating", { type: "line", data: { labels, datasets: [
    { label: "Nota", data: ratings, borderColor: "#ffffff", backgroundColor: ratings.map(ratingColor), pointRadius: 5, tension: .25 },
    { label: "Média móvel (3)", data: movingAvg(ratings), borderColor: "#7c7c7c", borderDash: [5, 4], pointRadius: 0 }] },
    options: { scales: { y: { suggestedMin: 5, suggestedMax: 10 } } } });
  chart("ch-ga", { type: "bar", data: { labels, datasets: [
    { label: "Gols", data: chrono.map((m) => m.players[name].goals), backgroundColor: "#ffffff" },
    { label: "Assistências", data: chrono.map((m) => m.players[name].assists), backgroundColor: "#7c7c7c" }] },
    options: { scales: { x: { stacked: true }, y: { stacked: true, ticks: { stepSize: 1 } } } } });
  const evo = S.evo.filter((e) => e.members?.[name]?.overall);
  if (evo.length) {
    chart("ch-ovr", { type: "line", data: { labels: evo.map((e) => e.date.split("-").reverse().slice(0, 2).join("/")),
      datasets: [{ label: "OVR", data: evo.map((e) => e.members[name].overall), borderColor: "#ffffff", stepped: true }] } });
  } else document.getElementById("ch-ovr").parentElement.innerHTML = '<p class="empty">Sem snapshots ainda.</p>';
  const ev = t?.events ?? {};
  chart("ch-poss", { type: "bar", data: { labels: ["Defesa", "Meio", "Ataque"], datasets: [
    { label: "Recuperadas", data: ["Defensive", "Middle", "Attacking"].map((z) => ev[`possessionWon${z}Third`] || 0), backgroundColor: "#4cc38a" },
    { label: "Perdidas", data: ["Defensive", "Middle", "Attacking"].map((z) => ev[`possessionLost${z}Third`] || 0), backgroundColor: "#e5534b" }] } });
}

// ---- partida

async function pageMatch(id) {
  app.innerHTML = '<p class="muted">Carregando partida…</p>';
  let m;
  try { m = S.cache[id] ??= await getJSON(`data/partidas/${id}.json`); }
  catch (e) { app.innerHTML = `<p class="empty">Partida não encontrada.</p>`; return; }
  const our = String(S.index.clubId);
  const oppId = Object.keys(m.clubs).find((k) => k !== our);
  const sum = (S.index.matches.find((x) => x.id === id)) ?? {};
  const side = (cid) => ({ club: m.clubs[cid] ?? {}, players: m.players?.[cid] ?? {}, agg: m.aggregate?.[cid] ?? {},
    events: m.events?.[cid] ?? {}, crest: m.crests?.[cid] });
  const A = side(our), B = side(oppId);
  const team = (s) => Object.entries(s.players).map(([pid, p]) => ({ pid, ...p, ev: s.events[pid] ?? {} }))
    .sort((a, b) => +b.rating - +a.rating);
  const teamEvents = (s) => Object.values(s.events).reduce((acc, e) => { for (const [k, v] of Object.entries(e)) acc[k] = (acc[k] || 0) + v; return acc; }, {});
  const evA = teamEvents(A), evB = teamEvents(B);
  const avgRating = (s) => avg(Object.values(s.players).map((p) => +p.rating));
  const compareRows = [
    ["Nota média", avgRating(A), avgRating(B), 1],
    ["Finalizações", +A.agg.shots, +B.agg.shots],
    ["Passes certos", +A.agg.passesmade, +B.agg.passesmade],
    ["% de passe", Math.round((A.agg.passesmade / A.agg.passattempts) * 100) || 0, Math.round((B.agg.passesmade / B.agg.passattempts) * 100) || 0],
    ["Desarmes", +A.agg.tacklesmade, +B.agg.tacklesmade],
    ["Interceptações", evA.interceptions || 0, evB.interceptions || 0],
    ["Dribles certos", evA.dribblesCompleted || 0, evB.dribblesCompleted || 0],
    ["Faltas", evA.foulsConceded || 0, evB.foulsConceded || 0],
    ["Jogadores", Object.keys(A.players).length, Object.keys(B.players).length],
  ];
  const playerTable = (s, isOurs) => `<div class="table-wrap"><table>
    <thead><tr><th>Jogador</th><th>Pos.</th><th class="num">Nota</th><th class="num">G</th><th class="num">A</th><th class="num">Passes</th><th class="num">Chutes</th><th class="num">Desarmes</th><th class="num">Defesas</th><th></th></tr></thead>
    <tbody>${team(s).map((p) => `<tr class="link" data-toggle="${s === A ? "a" : "b"}-${p.pid}">
      <td>${isOurs ? playerLink(p.playername) : esc(p.playername)}${+p.mom ? " ⭐" : ""}${+p.redcards ? " 🟥" : ""}</td>
      <td>${POS_LABEL[p.pos] ?? esc(p.pos)}</td><td class="num">${ratingTag(+p.rating)}</td>
      <td class="num">${p.goals}</td><td class="num">${p.assists}</td><td class="num">${p.passesmade}/${p.passattempts}</td>
      <td class="num">${p.shots}</td><td class="num">${p.tacklesmade}/${p.tackleattempts}</td><td class="num">${p.saves}</td>
      <td class="muted">▾</td></tr>
      <tr hidden id="ev-${s === A ? "a" : "b"}-${p.pid}"><td colspan="10" style="white-space:normal">${eventsBlock(p.ev)}</td></tr>`).join("")}</tbody>
  </table></div>`;

  app.innerHTML = `
    <p class="muted"><a href="#/partidas">← Partidas</a> · ${dateFmt(m.timestamp)} · ${TYPE_LABEL[m.matchType] ?? ""}${sum.dnf ? " · terminou por abandono" : ""}</p>
    <div class="card scoreboard">
      <div>${img(A.crest)}<h2 style="margin:8px 0 0">${esc(A.club.details?.name)}</h2></div>
      <div><div class="big">${A.club.goals} – ${B.club.goals}</div>${sum.result ? pill(sum.result) : ""}</div>
      <div>${img(B.crest)}<h2 style="margin:8px 0 0"><a href="#/confrontos/${oppId}">${esc(B.club.details?.name)}</a></h2></div>
    </div>
    <h2>Comparativo</h2>
    <div class="card">${compareRows.map(([label, a, b, d = 0]) => {
      const total = (a || 0) + (b || 0) || 1;
      return `<div class="compare"><div class="name">${label}</div><strong>${fmt(a, d)}</strong>
        <div class="bar"><div class="a" style="width:${((a || 0) / total) * 100}%"></div><div class="b" style="width:${((b || 0) / total) * 100}%"></div></div>
        <strong class="num">${fmt(b, d)}</strong></div>`; }).join("")}</div>
    <h2>${esc(A.club.details?.name)}</h2>${playerTable(A, true)}
    <h2>${esc(B.club.details?.name)}</h2>${playerTable(B, false)}
    <p class="muted" style="font-size:13px">Clique num jogador para ver as estatísticas detalhadas da partida.</p>`;
  app.querySelectorAll("[data-toggle]").forEach((tr) => tr.onclick = (e) => {
    if (e.target.closest("a")) return;
    const row = document.getElementById(`ev-${tr.dataset.toggle}`);
    row.hidden = !row.hidden;
  });
}

// ---- confrontos

function pageRivals(oppId) {
  const groups = {};
  for (const m of matches()) (groups[m.opponent.id] ??= { ...m.opponent, list: [] }).list.push(m);
  if (oppId) {
    const g = groups[oppId];
    if (!g) { app.innerHTML = '<p class="empty">Sem jogos contra esse clube (veja o filtro de tipo).</p>'; return; }
    const r = record(g.list);
    app.innerHTML = `<p class="muted"><a href="#/confrontos">← Confrontos</a></p>
      <section class="hero">${img(g.crest, "crest")}<div><h1>${esc(g.name)}</h1>
      <div class="badges">${stat("Jogos", r.n, `${r.V}V · ${r.E}E · ${r.D}D`)}${stat("Gols", `${r.gf} : ${r.ga}`)}</div></div></section>
      <div class="card" style="padding:0">${g.list.map(matchRow).join("")}</div>`;
    return;
  }
  const rows = Object.values(groups).map((g) => ({ ...g, r: record(g.list), last: g.list[0].ts }))
    .sort((a, b) => b.r.n - a.r.n || b.last - a.last);
  app.innerHTML = `<h1>Confrontos</h1>
    <div class="table-wrap"><table>
      <thead><tr><th>Adversário</th><th class="num">J</th><th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">Gols</th><th class="num">Nota média deles</th><th>Último jogo</th></tr></thead>
      <tbody>${rows.map((g) => `<tr class="link" data-opp="${esc(g.id)}">
        <td><span style="display:inline-flex;gap:8px;align-items:center">${img(g.crest).replace("<img", '<img style="width:22px;height:22px"')}${esc(g.name)}</span></td>
        <td class="num">${g.r.n}</td><td class="num">${g.r.V}</td><td class="num">${g.r.E}</td><td class="num">${g.r.D}</td>
        <td class="num">${g.r.gf}:${g.r.ga}</td><td class="num">${ratingTag(avg(g.list.map((m) => m.opponent.avgRating).filter(Boolean)))}</td>
        <td>${dateFmt(g.last)}</td></tr>`).join("") || '<tr><td colspan="8" class="empty">Sem partidas.</td></tr>'}</tbody>
    </table></div>`;
  app.querySelectorAll("tr[data-opp]").forEach((tr) => tr.onclick = () => location.hash = `#/confrontos/${tr.dataset.opp}`);
}

// ------------------------------------------------------------------ roteador

function route() {
  S.charts.forEach((c) => c.destroy()); S.charts = [];
  const [, page = "", arg, arg2] = location.hash.split("/");
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active",
    a.getAttribute("href") === `#/${page === "jogador" ? "elenco" : page === "partida" ? "partidas" : page}`));
  const name = arg ? decodeURIComponent(arg) : undefined;
  if (page === "elenco") pageSquad();
  else if (page === "jogador") pagePlayer(name);
  else if (page === "partidas") pageMatches();
  else if (page === "partida") pageMatch(name);
  else if (page === "confrontos") pageRivals(name);
  else if (page === "recordes") pageRecords();
  else if (page === "comparar") pageCompare(name, arg2 ? decodeURIComponent(arg2) : undefined);
  else if (page === "analise") pageAnalysis();
  else pageOverview();
  window.scrollTo(0, 0);
}

// ------------------------------------------------------------------ fundo

// Coloque fotos da torcida em docs/img/torcida/ e liste os nomes em fotos.json,
// ex.: ["1.jpg", "2.jpg"]. Sem fotos, usa uma arquibancada desenhada.
function crowdSVG(seed = 1) {
  let x = seed * 9301 + 49297;
  const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const parts = ['<rect width="1600" height="900" fill="#111"/>',
    '<radialGradient id="l" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>',
    '<rect width="1600" height="900" fill="url(#l)"/>'];
  for (let row = 0; row < 14; row++) {
    const y = 180 + row * 55, size = 14 + row * 1.6;
    for (let px = -20; px < 1620; px += size * 2.1 + rnd() * 8) {
      const g = Math.floor(30 + rnd() * 90 + row * 4), shade = `rgb(${g},${g},${g})`;
      parts.push(`<ellipse cx="${px}" cy="${y + size * 1.6}" rx="${size * 1.1}" ry="${size * 1.2}" fill="${shade}"/>`,
        `<circle cx="${px}" cy="${y}" r="${size * .62}" fill="${shade}"/>`);
      if (rnd() < .16) parts.push(`<line x1="${px}" y1="${y + size}" x2="${px + (rnd() - .5) * size * 2}" y2="${y - size * 1.6}" stroke="${shade}" stroke-width="${size * .35}" stroke-linecap="round"/>`);
      if (rnd() < .03) parts.push(`<g transform="translate(${px},${y - size * 3}) rotate(${(rnd() - .5) * 30})">${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${i * size * .5}" width="${size * .5}" height="${size * 1.8}" fill="${i % 2 ? "#000" : "#fff"}"/>`).join("")}</g>`);
    }
  }
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">${parts.join("")}</svg>`);
}

async function initBackground() {
  const bg = document.getElementById("bg");
  let photos = [];
  try { photos = (await getJSON("img/torcida/fotos.json")).map((f) => `img/torcida/${f}`); } catch { /* sem fotos */ }
  const sources = photos.length ? photos : [crowdSVG(1), crowdSVG(7)];
  const layers = sources.map((src) => {
    const el = document.createElement("div");
    el.className = "layer";
    el.style.backgroundImage = `url("${src.replace(/"/g, "%22")}")`;
    bg.appendChild(el);
    return el;
  });
  let i = 0;
  layers[0].classList.add("show");
  if (layers.length > 1) setInterval(() => {
    layers[i].classList.remove("show");
    i = (i + 1) % layers.length;
    layers[i].classList.add("show");
  }, 12000);
}

async function init() {
  initBackground();
  try {
    const [club, index, evo, opponents, status] = await Promise.all([
      getJSON("data/clube.json").catch(() => null),
      getJSON("data/indice.json"),
      getJSON("data/evolucao.json").catch(() => []),
      getJSON("data/adversarios.json").catch(() => ({})),
      getJSON("data/status.json").catch(() => null),
    ]);
    Object.assign(S, { club, index, evo, opponents, status });
  } catch (e) {
    app.innerHTML = `<p class="empty">Não consegui carregar os dados (${esc(e.message)}).<br>Se abriu o arquivo direto do disco, rode <code>python -m http.server</code> na pasta docs.</p>`;
    return;
  }
  if (S.club?.crest) document.getElementById("brand-crest").src = S.club.crest;
  const updated = S.index.updatedAt ? new Date(S.index.updatedAt).toLocaleString("pt-BR") : "–";
  document.getElementById("footer").textContent = `${S.index.matches.length} partidas salvas · atualizado em ${updated} · dados: EA Sports FC Pro Clubs (API não oficial)`;
  const sel = document.getElementById("type-filter");
  sel.onchange = () => { S.type = sel.value; route(); };
  window.addEventListener("hashchange", route);
  renderStatus();
  route();
}

init();
