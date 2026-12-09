import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "coletor"))
import coletar  # noqa: E402
from fc_clubs_api import FC27HTTPError  # noqa: E402

REAL = json.loads((Path(__file__).parent / "resultado_real.json").read_text(encoding="utf-8"))
CID = coletar.CLUB_ID


class FakeAPI:
    def __init__(self, fail=()):
        self.fail = set(fail)

    def get_json(self, endpoint, params):
        if endpoint in self.fail:
            raise FC27HTTPError(403, endpoint)
        if endpoint == "clubs/matches":
            return REAL.get(params["matchType"], [])
        if endpoint == "members/stats":
            return REAL["members"]
        if endpoint == "members/career/stats":
            return {"members": [{"name": "desigod99", "gamesPlayed": "30", "goals": "20"}]}
        if endpoint == "clubs/info":
            info = REAL["leagueMatch"][0]["clubs"][str(CID)]["details"]
            return {str(CID): info}
        if endpoint == "clubs/overallStats":
            cid = str(params["clubIds"])
            sr = "1234" if cid == str(CID) else str(1000 + int(cid) % 500)
            return [{"clubId": cid, "skillRating": sr, "wins": "4", "reputationtier": "1"}]
        if endpoint.endswith("Leaderboard/search"):
            return [{"clubId": str(CID), "points": "15", "currentDivision": "6", "reputationtier": "1"},
                    {"clubId": "999", "points": "99"}]
        return []


def test_collect_all_and_idempotent(tmp_path):
    r = coletar.collect(FakeAPI(), tmp_path, pause=0)
    assert r["new"] == 10 and r["errors"] == []
    idx = json.loads((tmp_path / "indice.json").read_text(encoding="utf-8"))
    assert len(idx["matches"]) == 10
    assert idx["matches"][0]["ts"] >= idx["matches"][-1]["ts"]
    first = next(m for m in idx["matches"] if m["id"] == "241274879890420")
    assert (first["gf"], first["ga"], first["result"]) == (2, 4, "D")
    assert first["opponent"]["name"] == "Buraco do Tatu"
    assert first["players"]["otaviolorenzatto"]["rating"] == 7.1
    assert first["players"]["otaviolorenzatto"]["events"]["passesCompleted"] == 27
    draw = next(m for m in idx["matches"] if m["id"] == "241290800180052")
    assert draw["result"] == "E"
    full = json.loads((tmp_path / "partidas" / "241274879890420.json").read_text(encoding="utf-8"))
    assert set(full["events"]) == {"232056", str(CID)}  # adversário também
    assert full["players"]["232056"]["216931614"]["playername"] == "glaucobl"
    club = json.loads((tmp_path / "clube.json").read_text(encoding="utf-8"))
    assert club["division"] == 6 and club["leaderboardSeason"]["points"] == "15"
    assert club["crest"].startswith("https://") and club["kitColors"]["home"]
    evo = json.loads((tmp_path / "evolucao.json").read_text(encoding="utf-8"))
    assert evo[-1]["members"]["desigod99"]["overall"] == 82 and evo[-1]["skillRating"] == 1234
    # segunda coleta: nada novo, sem duplicar
    assert coletar.collect(FakeAPI(), tmp_path, pause=0)["new"] == 0
    assert len(json.loads((tmp_path / "indice.json").read_text(encoding="utf-8"))["matches"]) == 10
    assert len(json.loads((tmp_path / "evolucao.json").read_text(encoding="utf-8"))) == 1


def test_endpoint_failure_keeps_old_values(tmp_path):
    coletar.collect(FakeAPI(), tmp_path, pause=0)
    r = coletar.collect(FakeAPI(fail={"clubs/overallStats", "members/stats"}), tmp_path, pause=0)
    assert len(r["errors"]) == 2
    club = json.loads((tmp_path / "clube.json").read_text(encoding="utf-8"))
    assert club["overall"]["skillRating"] == "1234" and club["members"]["members"]


def test_import_file(tmp_path):
    assert coletar.import_file(Path(__file__).parent / "resultado_real.json", tmp_path) == 10
    club = json.loads((tmp_path / "clube.json").read_text(encoding="utf-8"))
    assert len(club["members"]["members"]) == 6


def test_no_rewrite_when_nothing_changed(tmp_path):
    coletar.collect(FakeAPI(), tmp_path, pause=0)
    mtimes = {f.name: f.stat().st_mtime_ns for f in tmp_path.glob("*.json")}
    import time; time.sleep(1.1)
    coletar.collect(FakeAPI(), tmp_path, pause=0)
    assert mtimes == {f.name: f.stat().st_mtime_ns for f in tmp_path.glob("*.json")}


def test_opponents_and_status(tmp_path):
    coletar.collect(FakeAPI(), tmp_path, pause=0)
    opps = json.loads((tmp_path / "adversarios.json").read_text(encoding="utf-8"))
    assert len(opps) == 10 and opps["232056"]["skillRating"] == 1000 + 232056 % 500
    st = json.loads((tmp_path / "status.json").read_text(encoding="utf-8"))
    assert st["lastSuccess"] and st["errors"] == []
    # sem mudança e dentro de 6h: não regrava
    assert coletar.write_status(tmp_path, 0, []) is False
    # erro nas partidas: regrava, mantém lastSuccess antigo
    assert coletar.write_status(tmp_path, 0, ["clubs/matches: 403"]) is True
    st2 = json.loads((tmp_path / "status.json").read_text(encoding="utf-8"))
    assert st2["lastSuccess"] == st["lastSuccess"] and st2["errors"] == ["clubs/matches: 403"]
