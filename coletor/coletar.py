"""Coletor do AI CREDO FC.

Busca na EA todos os dados de Pro Clubs do clube, salva em docs/data/ e
(opcionalmente) publica com git push. Rode a cada hora pelo Agendador de Tarefas.

    python coletor/coletar.py              # coleta e dá git push
    python coletor/coletar.py --sem-push   # só coleta
    python coletor/coletar.py --importar resultado.json --sem-push

As partidas nunca são apagadas: cada uma vira docs/data/partidas/<matchId>.json
e entra no índice docs/data/indice.json.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional
from zoneinfo import ZoneInfo

from fc_clubs_api import FC27API, FC27APIError
from fc_clubs_api.assets import (
    club_crest_url,
    division_crest_url,
    kit_color_hex,
    reputation_tier_url,
)
from fc_clubs_api.events import decode_events

CLUB_ID = 2557372
CLUB_NAME = "AI CREDO FC"
MATCH_TYPES = ("leagueMatch", "playoffMatch", "friendlyMatch")
TZ = ZoneInfo("America/Sao_Paulo")

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "docs" / "data"

# Campos numéricos do jogador que vão para o índice (resumo por partida).
PLAYER_FIELDS = (
    "rating", "goals", "assists", "mom", "passesmade", "passattempts", "shots",
    "tacklesmade", "tackleattempts", "redcards", "saves", "secondsPlayed",
    "cleansheetsany", "cleansheetsdef", "cleansheetsgk", "goalsconceded",
)


# ----------------------------------------------------------------- utilidades


def now_iso() -> str:
    return dt.datetime.now(TZ).isoformat(timespec="seconds")


def num(value: Any) -> float:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return 0
    return int(n) if n.is_integer() else n


def read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(path)


def safe(fn: Callable[[], Any]) -> Any:
    try:
        return fn()
    except Exception:  # noqa: BLE001 - nunca derrubar a página por causa de um link
        return None


def crest_for(club: Mapping[str, Any]) -> Optional[str]:
    """URL do escudo a partir de clubs[id] de uma partida ou de clubs/info."""
    info = club.get("details") or club
    kit = info.get("customKit") or {}
    return safe(lambda: club_crest_url(
        team=club.get("TEAM"),
        team_id=info.get("teamId"),
        crest_asset_id=kit.get("crestAssetId"),
        selected_kit_type=kit.get("selectedKitType"),
    ))


def kit_colors(info: Mapping[str, Any]) -> Dict[str, List[str]]:
    kit = info.get("customKit") or {}
    out: Dict[str, List[str]] = {}
    for label, prefix in (("home", "kitColor"), ("away", "kitAColor"), ("third", "kitThrdColor")):
        colors = [safe(lambda i=i: kit_color_hex(kit[f"{prefix}{i}"])) for i in range(1, 5)]
        out[label] = [c for c in colors if c]
    return out


# ----------------------------------------------------------------- partidas


def nonzero_events(player: Mapping[str, Any]) -> Dict[str, int]:
    return {k: v for k, v in decode_events(player).items() if v}


def match_result(us: Mapping[str, Any]) -> str:
    """V/E/D do ponto de vista de `us` (clubs[id] da partida)."""
    if us.get("wins") == "1":
        return "V"
    if us.get("losses") == "1":
        return "D"
    if us.get("ties") == "1":
        return "E"
    gf, ga = num(us.get("goals")), num(us.get("goalsAgainst"))
    return "V" if gf > ga else "D" if gf < ga else "E"


def enrich_match(match: Dict[str, Any], match_type: str) -> Dict[str, Any]:
    """Partida crua da EA + tipo, escudos e eventos decodificados (os dois times)."""
    m = dict(match)
    m["matchType"] = match_type
    m["crests"] = {cid: crest_for(c) for cid, c in (m.get("clubs") or {}).items()}
    m["events"] = {
        cid: {pid: nonzero_events(p) for pid, p in players.items()}
        for cid, players in (m.get("players") or {}).items()
    }
    return m


def summarize_player(pid: str, p: Mapping[str, Any], events: Mapping[str, int]) -> Dict[str, Any]:
    row = {"pid": pid, "pos": p.get("pos"), "archetype": num(p.get("archetypeid"))}
    row.update({f: num(p.get(f)) for f in PLAYER_FIELDS})
    row["events"] = dict(events)
    return row


def summarize_match(m: Mapping[str, Any], club_id: int = CLUB_ID) -> Dict[str, Any]:
    """Resumo leve para o índice (lista de partidas + gráficos dos jogadores)."""
    our = str(club_id)
    clubs = m.get("clubs") or {}
    us = clubs.get(our, {})
    opp_id = next((cid for cid in clubs if cid != our), None)
    them = clubs.get(opp_id, {}) if opp_id else {}
    events = m.get("events") or {}

    def team_players(cid: Optional[str]) -> Dict[str, Any]:
        players = (m.get("players") or {}).get(cid or "", {})
        return {
            p.get("playername") or pid: summarize_player(pid, p, events.get(cid, {}).get(pid, {}))
            for pid, p in players.items()
        }

    opp_players = team_players(opp_id)
    return {
        "id": str(m.get("matchId")),
        "ts": num(m.get("timestamp")),
        "type": m.get("matchType"),
        "result": match_result(us),
        "dnf": us.get("winnerByDnf") == "1" or them.get("winnerByDnf") == "1",
        "gf": num(us.get("goals")),
        "ga": num(us.get("goalsAgainst")),
        "opponent": {
            "id": opp_id,
            "name": (them.get("details") or {}).get("name") or f"Clube {opp_id}",
            "crest": (m.get("crests") or {}).get(opp_id),
            "players": len(opp_players),
            "avgRating": round(sum(p["rating"] for p in opp_players.values()) / len(opp_players), 2)
            if opp_players else None,
        },
        "players": team_players(our),
    }


def merge_matches(raw_by_type: Mapping[str, List[Dict[str, Any]]], data_dir: Path = DATA_DIR,
                  club_id: int = CLUB_ID) -> int:
    """Salva partidas novas e atualiza o índice. Retorna quantas eram novas."""
    index_path = data_dir / "indice.json"
    index = read_json(index_path, {"clubId": club_id, "matches": []})
    known = {m["id"] for m in index["matches"]}
    new = 0
    for match_type, matches in raw_by_type.items():
        for raw in matches or []:
            match_id = str(raw.get("matchId"))
            if not match_id or match_id in known:
                continue
            enriched = enrich_match(raw, match_type)
            write_json(data_dir / "partidas" / f"{match_id}.json", enriched)
            index["matches"].append(summarize_match(enriched, club_id))
            known.add(match_id)
            new += 1
    if new or not index_path.exists():
        index["matches"].sort(key=lambda m: m["ts"], reverse=True)
        index["updatedAt"] = now_iso()
        write_json(index_path, index)
    return new


# ----------------------------------------------------------------- clube


def build_club(raw: Mapping[str, Any], club_id: int = CLUB_ID) -> Dict[str, Any]:
    """Junta todos os endpoints do clube num só arquivo, com URLs de imagens."""
    key = str(club_id)
    info = (raw.get("info") or {}).get(key) or {}

    def find(rows: Any) -> Optional[Dict[str, Any]]:
        for row in rows or []:
            if str(row.get("clubId")) == key:
                return row
        return None

    overall = find(raw.get("overall"))
    lb_all = find(raw.get("leaderboardAllTime"))
    lb_season = find(raw.get("leaderboardSeason"))
    if not info and lb_all:
        info = lb_all.get("clubInfo") or {}

    division = (lb_season or lb_all or {}).get("currentDivision")
    reputation = (lb_season or lb_all or overall or {}).get("reputationtier")
    return {
        "clubId": club_id,
        "name": info.get("name") or CLUB_NAME,
        "updatedAt": now_iso(),
        "crest": crest_for(info) if info else None,
        "stadium": (info.get("customKit") or {}).get("stadName"),
        "kitColors": kit_colors(info) if info else {},
        "division": num(division) if division else None,
        "divisionCrest": safe(lambda: division_crest_url(division)),
        "reputationTier": num(reputation) if reputation is not None else None,
        "reputationIcon": safe(lambda: reputation_tier_url(reputation)),
        "info": info,
        "overall": overall,
        "leaderboardAllTime": lb_all,
        "leaderboardSeason": lb_season,
        "members": raw.get("members"),
        "career": raw.get("career"),
        "playoffAchievements": raw.get("playoffAchievements"),
        "errors": raw.get("errors", []),
    }


def merge_club(new: Dict[str, Any], data_dir: Path = DATA_DIR) -> Dict[str, Any]:
    """Mantém o último valor bom de cada parte quando um endpoint falha."""
    old = read_json(data_dir / "clube.json", {})
    for k, v in old.items():
        if new.get(k) in (None, {}, []) and v not in (None, {}, []) and k != "errors":
            new[k] = v
    same = {k: v for k, v in new.items() if k != "updatedAt"} == {k: v for k, v in old.items() if k != "updatedAt"}
    if not same:  # só regrava (e gera commit) quando algo mudou de verdade
        write_json(data_dir / "clube.json", new)
    return new


def update_evolution(club: Mapping[str, Any], data_dir: Path = DATA_DIR,
                     today: Optional[str] = None) -> None:
    """Um registro por dia: overall/nota de cada membro, skill rating, divisão."""
    path = data_dir / "evolucao.json"
    history: List[Dict[str, Any]] = read_json(path, [])
    members = ((club.get("members") or {}).get("members")) or []
    overall = club.get("overall") or {}
    season = club.get("leaderboardSeason") or {}
    entry = {
        "date": today or dt.datetime.now(TZ).date().isoformat(),
        "skillRating": num(overall.get("skillRating")) if overall.get("skillRating") else None,
        "division": club.get("division"),
        "points": num(season.get("points")) if season.get("points") else None,
        "members": {
            m["name"]: {
                "overall": num(m.get("proOverall")),
                "rating": num(m.get("ratingAve")),
                "games": num(m.get("gamesPlayed")),
                "goals": num(m.get("goals")),
                "assists": num(m.get("assists")),
            }
            for m in members if m.get("name")
        },
    }
    if history and history[-1] == entry:
        return
    history = [h for h in history if h.get("date") != entry["date"]] + [entry]
    write_json(path, history)


# ----------------------------------------------------------------- coleta


def fetch_all(api: Any, club_id: int = CLUB_ID, pause: float = 1.0) -> Dict[str, Any]:
    """Chama todos os endpoints. Um endpoint com erro não derruba os outros."""
    calls = {
        "info": ("clubs/info", {"clubIds": club_id}),
        "overall": ("clubs/overallStats", {"clubIds": club_id}),
        "leaderboardAllTime": ("allTimeLeaderboard/search", {"clubName": CLUB_NAME}),
        "leaderboardSeason": ("currentSeasonLeaderboard/search", {"clubName": CLUB_NAME}),
        "members": ("members/stats", {"clubId": club_id}),
        "career": ("members/career/stats", {"clubId": club_id}),
        "playoffAchievements": ("club/playoffAchievements", {"clubId": club_id}),
    }
    for t in MATCH_TYPES:
        calls[f"matches:{t}"] = ("clubs/matches", {"clubIds": club_id, "matchType": t, "maxResultCount": 10})

    out: Dict[str, Any] = {"errors": []}
    for key, (endpoint, params) in calls.items():
        try:
            out[key] = api.get_json(endpoint, params)
        except FC27APIError as e:
            out[key] = None
            out["errors"].append(f"{endpoint}: {e}")
            print(f"  ! {endpoint}: {e}")
        time.sleep(pause)
    return out


def update_opponents(api: Any, data_dir: Path = DATA_DIR, limit: int = 10, pause: float = 1.0) -> int:
    """Guarda o skill rating de cada adversário (medido na primeira coleta após o jogo).

    Uma chamada por adversário novo, no máximo `limit` por execução.
    """
    path = data_dir / "adversarios.json"
    known: Dict[str, Any] = read_json(path, {})
    index = read_json(data_dir / "indice.json", {"matches": []})
    pending: List[str] = []
    for m in index["matches"]:  # mais recentes primeiro
        opp = m.get("opponent") or {}
        oid = str(opp.get("id") or "")
        if oid and oid not in known and oid not in pending:
            pending.append(oid)
    added = 0
    for oid in pending[:limit]:
        try:
            rows = api.get_json("clubs/overallStats", {"clubIds": oid}) or []
        except FC27APIError as e:
            print(f"  ! adversário {oid}: {e}")
            continue
        row = next((r for r in rows if str(r.get("clubId")) == oid), rows[0] if rows else {})
        known[oid] = {
            "skillRating": num(row.get("skillRating")) if row.get("skillRating") else None,
            "reputationTier": num(row.get("reputationtier")) if row.get("reputationtier") is not None else None,
            "gamesPlayed": num(row.get("gamesPlayed")) if row.get("gamesPlayed") else None,
            "fetchedAt": now_iso(),
        }
        added += 1
        time.sleep(pause)
    if added:
        write_json(path, known)
    return added


def write_status(data_dir: Path, new: int, errors: List[str], fatal: Optional[str] = None,
                 heartbeat_hours: float = 6) -> bool:
    """Registra quando o coletor rodou, para o site avisar se ele parar.

    Só regrava quando algo muda ou a cada `heartbeat_hours`, para não gerar commits à toa.
    """
    path = data_dir / "status.json"
    old = read_json(path, {})
    now = dt.datetime.now(TZ)
    all_errors = ([fatal] if fatal else []) + list(errors)
    matches_ok = not fatal and not any(e.startswith("clubs/matches") for e in errors)
    status = {
        "lastRun": now.isoformat(timespec="seconds"),
        "lastSuccess": now.isoformat(timespec="seconds") if matches_ok else old.get("lastSuccess"),
        "lastNewMatch": now.isoformat(timespec="seconds") if new else old.get("lastNewMatch"),
        "errors": all_errors,
    }
    try:
        age_h = (now - dt.datetime.fromisoformat(old["lastRun"])).total_seconds() / 3600
    except (KeyError, ValueError, TypeError):
        age_h = float("inf")
    if new or all_errors != old.get("errors") or age_h >= heartbeat_hours:
        write_json(path, status)
        return True
    return False


def collect(api: Any, data_dir: Path = DATA_DIR, club_id: int = CLUB_ID, pause: float = 1.0) -> Dict[str, Any]:
    raw = fetch_all(api, club_id, pause)
    matches = {t: raw.get(f"matches:{t}") or [] for t in MATCH_TYPES}
    new = merge_matches(matches, data_dir, club_id)
    club = merge_club(build_club(raw, club_id), data_dir)
    update_evolution(club, data_dir)
    update_opponents(api, data_dir, pause=pause)
    write_status(data_dir, new, raw["errors"])
    return {"new": new, "errors": raw["errors"]}


def import_file(path: Path, data_dir: Path = DATA_DIR, club_id: int = CLUB_ID) -> int:
    """Importa o resultado.json do teste (partidas + membros)."""
    data = read_json(path, {})
    new = merge_matches({t: data.get(t) or [] for t in MATCH_TYPES}, data_dir, club_id)
    if data.get("members"):
        raw: Dict[str, Any] = {"members": data["members"]}
        for t in MATCH_TYPES:  # info do clube a partir da partida mais recente
            for m in data.get(t) or []:
                details = ((m.get("clubs") or {}).get(str(club_id)) or {}).get("details")
                if details:
                    raw["info"] = {str(club_id): details}
                    break
            if "info" in raw:
                break
        club = merge_club(build_club(raw, club_id), data_dir)
        update_evolution(club, data_dir)
    return new


def git_publish(root: Path, message: str) -> None:
    # No Windows, rodando via pythonw, evita abrir janelas de console a cada hora.
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)

    def git(*args: str) -> subprocess.CompletedProcess:
        return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, creationflags=flags)

    git("pull", "--rebase", "--autostash")
    git("add", "docs/data")
    if git("diff", "--cached", "--quiet").returncode == 0:
        print("Nada novo para publicar.")
        return
    commit = git("commit", "-m", message)
    if commit.returncode != 0:
        print(commit.stdout, commit.stderr)
        return
    push = git("push")
    print("Publicado." if push.returncode == 0 else f"Falha no push: {push.stderr}")


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Coletor de dados do AI CREDO FC")
    parser.add_argument("--sem-push", action="store_true", help="não faz git commit/push")
    parser.add_argument("--importar", type=Path, help="importa um resultado.json em vez de chamar a EA")
    parser.add_argument("--log", action="store_true", help="escreve a saída em coletor/coletor.log")
    args = parser.parse_args(argv)
    if args.log:
        log = (ROOT / "coletor" / "coletor.log").open("a", encoding="utf-8")
        sys.stdout = sys.stderr = log

    print(f"[{now_iso()}] Coletando {CLUB_NAME}...")
    if args.importar:
        new = import_file(args.importar)
        errors: List[str] = []
    else:
        try:
            result = collect(FC27API(timeout=20))
        except Exception as e:  # noqa: BLE001 - registra no log e tenta de novo na próxima hora
            print(f"  ERRO: {e!r}")
            if write_status(DATA_DIR, 0, [], fatal=repr(e)) and not args.sem_push:
                git_publish(ROOT, f"status: erro no coletor {dt.datetime.now(TZ):%d/%m %H:%M}")
            return 1
        new, errors = result["new"], result["errors"]
    print(f"  partidas novas: {new}" + (f" | endpoints com erro: {len(errors)}" if errors else ""))

    if not args.sem_push:
        git_publish(ROOT, f"dados: +{new} partida(s) {dt.datetime.now(TZ):%d/%m %H:%M}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
