"""Teste: a EA responde a partir dos servidores do GitHub Actions?"""
import json
import sys
import time

from fc_clubs_api import FC27API, FC27APIError

CLUBE = "AI CREDO FC"
api = FC27API(timezone="America/Sao_Paulo", timeout=20)

try:
    print(f"Buscando clube '{CLUBE}'...")
    clubes = api.search_club_by_name(CLUBE)
    for c in clubes:
        print(f"  encontrado: {c.get('clubName')} (id {c.get('clubId')})")
    club_id = api.find_club_id(CLUBE)
    time.sleep(1)

    saida = {"clubId": club_id}
    for tipo in ("leagueMatch", "playoffMatch", "friendlyMatch"):
        partidas = api.get_club_matches(club_id, match_type=tipo, count=10, output="raw")
        saida[tipo] = partidas
        print(f"  {tipo}: {len(partidas)} partidas")
        time.sleep(1)

    jogadores = api.get_member_stats(club_id)
    print(f"  membros: {len(jogadores)}")
    for j in jogadores:
        print(f"    {j.get('name')}: {j.get('gamesPlayed')} jogos, nota {j.get('averageRating')}")
    saida["members"] = api.get_member_stats(club_id, output="raw")

    with open("resultado.json", "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, indent=2, default=str)
    print("\nOK: a EA respondeu do GitHub Actions. Plano A funciona.")
except FC27APIError as e:
    print(f"\nFALHOU: a EA bloqueou ou não respondeu -> {e}")
    sys.exit(1)
