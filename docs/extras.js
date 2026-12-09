"use strict";
// Páginas extras: Recordes, Comparar jogadores, Análise (força do adversário e
// tendências) e o aviso de coletor parado. Usa os helpers de app.js.

// ------------------------------------------------------------------ recordes

function recordCard(title, rows, fmtValue = (v) => fmt(v)) {
  if (!rows.length) return "";
  const [first, ...rest] = rows;
  const line = (r) => `${r.who ? playerLink(r.who) + " · " : ""}<a href="#/partida/${r.m.id}">vs ${esc(r.m.opponent.name)}</a> · ${dateFmt(r.m.ts)}`;
  return `<div class="card record">
    <div class="label">${title}</div>
    <div class="value">${fmtValue(first.v)}</div>
    <div class="sub">${line(first)}</div>
    ${rest.length ? `<ol class="runners">${rest.map((r) => `<li><strong>${fmtValue(r.v)}</strong> · ${line(r)}</li>`).join("")}</ol>` : ""}
  </div>`;
}

function topPlayerRows(list, valueFn, n = 3) {
  const rows = [];
  for (const m of list) for (const [who, p] of Object.entries(m.players)) {
    const v = valueFn(p);
    if (v > 0) rows.push({ v, who, m });
  }
  return rows.sort((a, b) => b.v - a.v || b.m.ts - a.m.ts).slice(0, n);
}

function topMatchRows(list, valueFn, filter = () => true, n = 3) {
  return list.filter(filter).map((m) => ({ v: valueFn(m), m }))
    .filter((r) => r.v != null).sort((a, b) => b.v - a.v || b.m.ts - a.m.ts).slice(0, n);
}

function streaks(list) {
  const chrono = [...list].sort((a, b) => a.ts - b.ts);
  const best = { unbeaten: 0, wins: 0, winless: 0, scoring: 0 };
  const cur = { unbeaten: 0, wins: 0, winless: 0, scoring: 0 };
  for (const m of chrono) {
    cur.unbeaten = m.result !== "D" ? cur.unbeaten + 1 : 0;
    cur.wins = m.result === "V" ? cur.wins + 1 : 0;
    cur.winless = m.result !== "V" ? cur.winless + 1 : 0;
    cur.scoring = m.gf > 0 ? cur.scoring + 1 : 0;
    for (const k in best) best[k] = Math.max(best[k], cur[k]);
  }
  return { best, cur };
}

function pageRecords() {
  const list = matches();
  if (!list.length) { app.innerHTML = '<h1>Recordes</h1><p class="empty">Sem partidas ainda.</p>'; return; }
  const teamAvg = (m) => avg(Object.values(m.players).map((p) => p.rating));
  const { best, cur } = streaks(list);
  const ev = (k) => (p) => p.events?.[k] || 0;
  const hatTricks = topPlayerRows(list, (p) => (p.goals >= 3 ? p.goals : 0), 50);
  const tens = {};
  for (const m of list) for (const [who, p] of Object.entries(m.players)) if (p.rating >= 10) tens[who] = (tens[who] || 0) + 1;

  app.innerHTML = `
    <h1>Recordes</h1>
    <p class="muted">Calculados das ${list.length} partidas salvas${S.type !== "all" ? " (filtro: " + TYPE_LABEL[S.type] + ")" : ""}.</p>

    <h2>Do time</h2>
    <div class="grid wide">
      ${recordCard("Maior vitória", topMatchRows(list, (m) => m.gf - m.ga, (m) => m.result === "V"), (v) => `+${v}`)}
      ${recordCard("Pior derrota", topMatchRows(list, (m) => m.ga - m.gf, (m) => m.result === "D"), (v) => `−${v}`)}
      ${recordCard("Mais gols marcados", topMatchRows(list, (m) => m.gf))}
      ${recordCard("Jogo com mais gols", topMatchRows(list, (m) => m.gf + m.ga))}
      ${recordCard("Melhor nota média do time", topMatchRows(list, teamAvg), (v) => fmt(v, 2))}
    </div>
    <div class="grid" style="margin-top:14px">
      ${stat("Maior invencibilidade", best.unbeaten, `atual: ${cur.unbeaten}`)}
      ${stat("Mais vitórias seguidas", best.wins, `atual: ${cur.wins}`)}
      ${stat("Mais jogos sem vencer", best.winless, `atual: ${cur.winless}`)}
      ${stat("Mais jogos marcando", best.scoring, `atual: ${cur.scoring}`)}
      ${stat("Jogos sem sofrer gol", list.filter((m) => m.ga === 0).length, `de ${list.length}`)}
    </div>

    <h2>Individuais (numa partida)</h2>
    <div class="grid wide">
      ${recordCard("Maior nota", topPlayerRows(list, (p) => p.rating), (v) => fmt(v, 1))}
      ${recordCard("Mais gols", topPlayerRows(list, (p) => p.goals))}
      ${recordCard("Mais assistências", topPlayerRows(list, (p) => p.assists))}
      ${recordCard("Mais participações em gol (G+A)", topPlayerRows(list, (p) => p.goals + p.assists))}
      ${recordCard("Mais passes certos", topPlayerRows(list, (p) => p.passesmade))}
      ${recordCard("Mais desarmes", topPlayerRows(list, (p) => p.tacklesmade))}
      ${recordCard("Mais finalizações", topPlayerRows(list, (p) => p.shots))}
      ${recordCard("Mais dribles certos", topPlayerRows(list, ev("dribblesCompleted")))}
      ${recordCard("Mais interceptações", topPlayerRows(list, ev("interceptions")))}
    </div>

    <h2>Hall da fama</h2>
    <div class="grid wide">
      <div class="card"><h3>Hat-tricks</h3>${hatTricks.length ? `<ol class="runners">${hatTricks.map((r) =>
        `<li><strong>${r.v} gols</strong> · ${playerLink(r.who)} · <a href="#/partida/${r.m.id}">vs ${esc(r.m.opponent.name)}</a> · ${dateFmt(r.m.ts)}</li>`).join("")}</ol>` : '<p class="muted">Ninguém ainda. 👀</p>'}</div>
      <div class="card"><h3>Notas 10</h3>${Object.keys(tens).length ? `<ol class="runners">${Object.entries(tens).sort((a, b) => b[1] - a[1]).map(([who, n]) =>
        `<li><strong>${n}×</strong> ${playerLink(who)}</li>`).join("")}</ol>` : '<p class="muted">Ninguém tirou 10 ainda.</p>'}</div>
      <div class="card"><h3>MVPs</h3>${(() => { const t = playerTotals(list).filter((x) => x.mom).sort((a, b) => b.mom - a.mom);
        return t.length ? `<ol class="runners">${t.map((x) => `<li><strong>${x.mom}×</strong> ${playerLink(x.name)}</li>`).join("")}</ol>` : '<p class="muted">Nenhum MVP ainda.</p>'; })()}</div>
    </div>`;
}

// ------------------------------------------------------------------ comparar

const RADAR_AXES = [
  ["Nota", (t) => t.rating, "abs10"],
  ["Gols/jogo", (t) => t.goals / t.games],
  ["Criação", (t) => (t.assists + (t.events.secondAssists || 0) + (t.events.throughPasses || 0)) / t.games],
  ["% Passe", (t) => (t.passattempts ? (t.passesmade / t.passattempts) * 100 : 0), "pct"],
  ["Drible", (t) => (t.events.dribblesCompleted || 0) / t.games],
  ["Defesa", (t) => (t.tacklesmade + (t.events.interceptions || 0)) / t.games],
  ["Posicionamento", (t) => { const i = t.events.inPosition || 0, o = t.events.outOfPosition || 0; return i + o ? (i / (i + o)) * 100 : 0; }, "pct"],
];

const COMPARE_ROWS = [
  ["Jogos", (t) => t.games, 0],
  ["Nota média", (t) => t.rating, 2],
  ["Gols", (t) => t.goals, 0],
  ["Assistências", (t) => t.assists, 0],
  ["G+A por jogo", (t) => (t.goals + t.assists) / t.games, 2],
  ["MVPs", (t) => t.mom, 0],
  ["% de passe", (t) => (t.passattempts ? (t.passesmade / t.passattempts) * 100 : 0), 0, "%"],
  ["Passes certos/jogo", (t) => t.passesmade / t.games, 1],
  ["Finalizações/jogo", (t) => t.shots / t.games, 1],
  ["Dribles certos/jogo", (t) => (t.events.dribblesCompleted || 0) / t.games, 1],
  ["Desarmes/jogo", (t) => t.tacklesmade / t.games, 1],
  ["Interceptações/jogo", (t) => (t.events.interceptions || 0) / t.games, 1],
  ["Bolas recuperadas/jogo", (t) => ["Defensive", "Middle", "Attacking"].reduce((s, z) => s + (t.events[`possessionWon${z}Third`] || 0), 0) / t.games, 1],
  ["Bolas perdidas/jogo", (t) => ["Defensive", "Middle", "Attacking"].reduce((s, z) => s + (t.events[`possessionLost${z}Third`] || 0), 0) / t.games, 1, "", true],
  ["% de vitórias", (t) => (t.wins / t.games) * 100, 0, "%"],
];

function pageCompare(a, b) {
  const totals = playerTotals().filter((t) => t.games > 0).sort((x, y) => y.games - x.games || y.rating - x.rating);
  if (totals.length < 2) { app.innerHTML = '<h1>Comparar</h1><p class="empty">Precisa de pelo menos 2 jogadores com partidas salvas.</p>'; return; }
  const names = totals.map((t) => t.name);
  a = names.includes(a) ? a : names[0];
  b = names.includes(b) && b !== a ? b : names.find((n) => n !== a);
  const A = totals.find((t) => t.name === a), B = totals.find((t) => t.name === b);
  const maxOf = (fn) => Math.max(...totals.map(fn), 0.0001);
  const radar = (t) => RADAR_AXES.map(([, fn, kind]) => {
    const v = fn(t);
    if (kind === "abs10") return Math.max(0, Math.min(100, ((v - 5) / 5) * 100));
    if (kind === "pct") return Math.round(v);
    return Math.round((v / maxOf(fn)) * 100);
  });
  const select = (id, cur) => `<select id="${id}">${names.map((n) => `<option ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;

  app.innerHTML = `
    <h1>Comparar jogadores</h1>
    <div class="toolbar">${select("cmp-a", a)} <strong>vs</strong> ${select("cmp-b", b)}
      <span class="muted" style="font-size:13px">Partidas salvas${S.type !== "all" ? " · " + TYPE_LABEL[S.type] : ""}</span></div>
    <div class="compare-grid">
      <div class="card"><h3>Perfil (0–100)</h3><div class="chart-box" style="height:340px"><canvas id="ch-radar"></canvas></div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">Gols, criação, drible e defesa são relativos ao melhor do elenco (100 = o melhor). Nota: 5→0, 10→100. Passe e posicionamento em %.</p></div>
      <div class="table-wrap"><table>
        <thead><tr><th></th><th class="num">${playerLink(a)}</th><th class="num">${playerLink(b)}</th></tr></thead>
        <tbody>${COMPARE_ROWS.map(([label, fn, d, unit = "", lowerBetter]) => {
          const va = fn(A), vb = fn(B);
          const winA = lowerBetter ? va < vb : va > vb, winB = lowerBetter ? vb < va : vb > va;
          return `<tr><td class="muted">${label}</td>
            <td class="num ${winA ? "better" : ""}">${fmt(va, d)}${unit}</td>
            <td class="num ${winB ? "better" : ""}">${fmt(vb, d)}${unit}</td></tr>`; }).join("")}</tbody>
      </table></div>
    </div>`;

  const go = () => { location.hash = `#/comparar/${encodeURIComponent(document.getElementById("cmp-a").value)}/${encodeURIComponent(document.getElementById("cmp-b").value)}`; };
  document.getElementById("cmp-a").onchange = go;
  document.getElementById("cmp-b").onchange = go;
  chart("ch-radar", { type: "radar", data: { labels: RADAR_AXES.map(([l]) => l), datasets: [
    { label: a, data: radar(A), borderColor: "#ffffff", backgroundColor: "rgba(255,255,255,.18)", pointBackgroundColor: "#fff" },
    { label: b, data: radar(B), borderColor: "#e5b94a", backgroundColor: "rgba(229,185,74,.18)", pointBackgroundColor: "#e5b94a" }] },
    options: { interaction: { mode: "nearest" }, scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 25 },
      grid: { color: "rgba(255,255,255,.12)" }, angleLines: { color: "rgba(255,255,255,.12)" }, pointLabels: { color: "#ddd", font: { size: 12 } } } } } });
}

// ------------------------------------------------------------------ análise

function pointsPct(list) {
  return list.length ? Math.round(((list.filter((m) => m.result === "V").length * 3 + list.filter((m) => m.result === "E").length) / (list.length * 3)) * 100) : null;
}

/** Agrupa partidas em "noites de jogo": intervalo de mais de 90 min abre uma sessão nova. */
function sessions(list) {
  const chrono = [...list].sort((a, b) => a.ts - b.ts);
  const out = [];
  for (const m of chrono) {
    const last = out.at(-1);
    if (last && m.ts - last.at(-1).ts <= 90 * 60) last.push(m); else out.push([m]);
  }
  return out;
}

function groupTable(title, groups, note = "") {
  const rows = groups.filter((g) => g.list.length);
  return `<div class="table-wrap"><table>
    <thead><tr><th>${title}</th><th class="num">J</th><th class="num">V-E-D</th><th class="num">Aprov.</th><th class="num">Gols</th><th class="num">Nota média</th></tr></thead>
    <tbody>${rows.map((g) => { const r = record(g.list);
      return `<tr><td>${g.label}</td><td class="num">${r.n}</td><td class="num">${r.V}-${r.E}-${r.D}</td>
        <td class="num">${pointsPct(g.list)}%</td><td class="num">${r.gf}:${r.ga}</td>
        <td class="num">${ratingTag(avg(g.list.map((m) => avg(Object.values(m.players).map((p) => p.rating)))))}</td></tr>`; }).join("")
      || '<tr><td colspan="6" class="empty">Sem dados.</td></tr>'}</tbody>
  </table>${note ? `<p class="muted" style="font-size:12px;padding:0 12px">${note}</p>` : ""}</div>`;
}

function ourSkillAt(ts) {
  const day = new Date(ts * 1000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const evo = S.evo.filter((e) => e.skillRating);
  const before = evo.filter((e) => e.date <= day).at(-1) ?? evo[0];
  return before?.skillRating ?? (+S.club?.overall?.skillRating || null);
}

function pageAnalysis() {
  const list = matches();
  if (!list.length) { app.innerHTML = '<h1>Análise</h1><p class="empty">Sem partidas ainda.</p>'; return; }

  // ---- força do adversário
  const opps = S.opponents ?? {};
  const withSR = list.map((m) => ({ m, opp: opps[m.opponent.id]?.skillRating, ours: ourSkillAt(m.ts) }))
    .filter((x) => x.opp);
  const band = (x) => {
    if (!x.ours) return null;
    const diff = (x.opp - x.ours) / x.ours;
    return diff > 0.05 ? "forte" : diff < -0.05 ? "fraco" : "parelho";
  };
  const strengthGroups = [
    { label: "💪 Mais fortes (skill rating 5%+ acima do nosso)", list: withSR.filter((x) => band(x) === "forte").map((x) => x.m) },
    { label: "🤝 Parelhos (até 5% de diferença)", list: withSR.filter((x) => band(x) === "parelho").map((x) => x.m) },
    { label: "🐣 Mais fracos (5%+ abaixo)", list: withSR.filter((x) => band(x) === "fraco").map((x) => x.m) },
  ];
  const hasOurs = withSR.some((x) => x.ours);

  // ---- tendências
  const sess = sessions(list);
  const byOrder = [1, 2, 3, 4, 5, 6].map((n) => ({ label: n < 6 ? `${n}º jogo da noite` : "6º jogo em diante",
    list: sess.flatMap((s) => (n < 6 ? s.slice(n - 1, n) : s.slice(5))) }));
  const hourOf = (m) => +new Date(m.ts * 1000).toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }) % 24;
  const periods = [["Madrugada (0h–6h)", 0, 6], ["Manhã (6h–12h)", 6, 12], ["Tarde (12h–18h)", 12, 18], ["Noite (18h–21h)", 18, 21], ["Noite (21h–0h)", 21, 24]];
  const byHour = periods.map(([label, a, b]) => ({ label, list: list.filter((m) => hourOf(m) >= a && hourOf(m) < b) }));
  const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayOf = (m) => WD.indexOf(new Date(m.ts * 1000).toLocaleDateString("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" }));
  const byDay = DAYS.map((label, i) => ({ label, list: list.filter((m) => dayOf(m) === i) }));
  const lastSessions = [...sess].reverse().slice(0, 10);

  app.innerHTML = `
    <h1>Análise</h1>
    <p class="muted">Base: ${list.length} partidas salvas${S.type !== "all" ? " · " + TYPE_LABEL[S.type] : ""}. Com poucos jogos, as diferenças podem ser só acaso.</p>

    <h2>Força do adversário</h2>
    ${withSR.length ? `
      ${hasOurs ? groupTable("Adversário", strengthGroups, `Skill rating do adversário medido pelo coletor logo após o jogo. ${withSR.length} de ${list.length} partidas têm esse dado.`)
        : '<p class="muted">Falta o nosso skill rating (aparece depois da primeira coleta no PC).</p>'}
      <div class="card" style="margin-top:14px"><h3>Skill rating do adversário × saldo de gols</h3><div class="chart-box"><canvas id="ch-strength"></canvas></div></div>`
      : '<div class="card"><p class="empty">O coletor começa a medir a força dos adversários na próxima execução. As partidas que já estão salvas também entram, até 10 adversários por coleta.</p></div>'}

    <h2>Tendências</h2>
    <div class="grid wide">
      <div class="card"><h3>Aproveitamento por jogo da noite</h3><div class="chart-box"><canvas id="ch-order"></canvas></div></div>
      <div class="card"><h3>Aproveitamento por horário</h3><div class="chart-box"><canvas id="ch-hour"></canvas></div></div>
    </div>
    <h3 style="margin-top:20px">Por ordem do jogo na noite <span class="muted">(uma "noite" = jogos com menos de 1h30 de intervalo)</span></h3>
    ${groupTable("Ordem", byOrder)}
    <h3 style="margin-top:20px">Por horário</h3>
    ${groupTable("Horário", byHour)}
    <h3 style="margin-top:20px">Por dia da semana</h3>
    ${groupTable("Dia", byDay)}

    <h2>Últimas noites de jogo</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Noite</th><th class="num">J</th><th>Resultados</th><th class="num">Aprov.</th><th class="num">Gols</th><th>Craque da noite</th></tr></thead>
      <tbody>${lastSessions.map((s) => { const r = record(s); const t = playerTotals(s).filter((x) => x.games >= Math.ceil(s.length / 2)).sort((a, b) => b.rating - a.rating)[0];
        return `<tr><td>${dateFmt(s[0].ts, false)}</td><td class="num">${s.length}</td>
          <td><span class="form">${s.map((m) => `<a href="#/partida/${m.id}">${pill(m.result)}</a>`).join("")}</span></td>
          <td class="num">${pointsPct(s)}%</td><td class="num">${r.gf}:${r.ga}</td>
          <td>${t ? `${playerLink(t.name)} ${ratingTag(+t.rating.toFixed(2))}` : "–"}</td></tr>`; }).join("")}</tbody>
    </table></div>`;

  const barOpts = { scales: { y: { min: 0, max: 100, ticks: { callback: (v) => v + "%" } } }, plugins: { legend: { display: false } } };
  const bars = (id, groups) => {
    const g = groups.filter((x) => x.list.length);
    chart(id, { type: "bar", data: { labels: g.map((x) => x.label.replace(/ \(.*\)/, "")), datasets: [{
      label: "Aproveitamento", data: g.map((x) => pointsPct(x.list)), backgroundColor: "rgba(255,255,255,.85)" }] },
      options: { ...barOpts, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: (c) => `${g[c.dataIndex].list.length} jogos` } } } } });
  };
  bars("ch-order", byOrder);
  bars("ch-hour", byHour);
  if (withSR.length) {
    const color = { V: "#4cc38a", E: "#e5b94a", D: "#e5534b" };
    chart("ch-strength", { type: "scatter", data: { datasets: ["V", "E", "D"].map((res) => ({
      label: RES_LABEL[res], backgroundColor: color[res], pointRadius: 6,
      data: withSR.filter((x) => x.m.result === res).map((x) => ({ x: x.opp, y: x.m.gf - x.m.ga, name: x.m.opponent.name })) })) },
      options: { interaction: { mode: "nearest", intersect: true }, scales: { x: { title: { display: true, text: "Skill rating do adversário" } },
        y: { title: { display: true, text: "Saldo de gols" }, ticks: { stepSize: 1 } } },
        plugins: { tooltip: { callbacks: { label: (c) => `${c.raw.name}: SR ${c.raw.x}, saldo ${c.raw.y > 0 ? "+" : ""}${c.raw.y}` } } } } });
  }
}

// ------------------------------------------------------------------ status do coletor

function renderStatus() {
  const el = document.getElementById("status-banner");
  const st = S.status;
  if (!el || !st?.lastRun) return;
  const hours = (iso) => (Date.now() - new Date(iso).getTime()) / 36e5;
  const ago = (iso) => { const h = hours(iso); return h < 1 ? "há menos de 1 h" : h < 48 ? `há ${Math.floor(h)} h` : `há ${Math.floor(h / 24)} dias`; };
  const when = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  let msg = "";
  if (st.errors?.length && (!st.lastSuccess || hours(st.lastSuccess) > 2)) {
    msg = `⚠️ O coletor está com erro${st.lastSuccess ? ` desde ${when(st.lastSuccess)}` : ""}: <code>${esc(st.errors[0]).slice(0, 140)}</code>. Partidas novas podem não aparecer.`;
  } else if (hours(st.lastRun) > 24) {
    msg = `⚠️ O coletor não roda ${ago(st.lastRun)} (última vez em ${when(st.lastRun)}). O PC dele está desligado? Partidas jogadas nesse período só entram quando ele voltar.`;
  }
  el.hidden = !msg;
  el.innerHTML = msg;
}
