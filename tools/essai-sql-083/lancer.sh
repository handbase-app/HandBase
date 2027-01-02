#!/bin/bash
# Essai de supabase/083_voeu_realise.sql sur un Postgres JETABLE (Docker, conteneur hbpg-essai-083, supprimé à la fin) :
# bouchons des schémas Supabase (../essai-sql-057/bouchons.sql), schema.sql puis 002 → 073, 074, empreintes (hb_upsert,
# hb_upsert_lignes, hb_stamp, hb_log, hb_touch, structure des tables synchronisées, hb_lampe_coach / hb_lampe_voeux, et
# hb_lampe_moi / hb_lampe_groupe de 074), 083 deux fois (relançable), sa requête de contrôle, les essais de 074 TELS QUELS
# (tools/essai-sql-074/essais.sql : 074 marche toujours avec 083), les essais de 083 (essais.sql), les empreintes à nouveau,
# puis le retour arrière (hb_lampe_moi et hb_lampe_groupe relancées depuis 074 : revenues à l'identique). Données fictives
# seulement ; rien n'est envoyé à une base distante.
#
#   bash tools/essai-sql-083/lancer.sh
#   PG_IMAGE=postgres:17 bash tools/essai-sql-083/lancer.sh    autre image (défaut postgres:16)
set -eo pipefail
D=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$D/../.." && pwd)
C=${CONTENEUR:-hbpg-essai-083}
IMG=${PG_IMAGE:-postgres:16}
trap 'docker rm -fv $C >/dev/null 2>&1 || true; rm -f "$D/.erreur.txt"' EXIT
docker rm -fv $C >/dev/null 2>&1 || true
docker run -d --name $C -e POSTGRES_PASSWORD=essai -e POSTGRES_DB=hb "$IMG" -c jit=off >/dev/null
for i in $(seq 1 30); do docker exec $C pg_isready -U postgres -d hb >/dev/null 2>&1 && break; sleep 1; done
sleep 2
echo "Postgres : $(docker exec $C psql -U postgres -d hb -tA -c 'show server_version')"
P="docker exec -i $C psql -U postgres -d hb -v ON_ERROR_STOP=1 -q"
$P < "$REPO/tools/essai-sql-057/bouchons.sql" 2>/dev/null
apply() { sed -E 's/create extension if not exists (pg_cron|pg_net)[^;]*;/select 1;/I' | $P >/dev/null 2>"$D/.erreur.txt" || { echo "ÉCHEC $1"; cat "$D/.erreur.txt"; exit 1; }; }
apply schema.sql < "$REPO/supabase/schema.sql"
for f in "$REPO"/supabase/0[0-9][0-9]_*.sql; do
  n=$(basename "$f" | cut -c1-3)
  if [ $((10#$n)) -lt 74 ]; then apply "$(basename "$f")" < "$f"; fi
done
apply 074 < "$REPO/supabase/074_lampe.sql"
EMPREINTES="select md5(string_agg(p.proname || ':' || md5(p.prosrc) || ':' || coalesce(array_to_string(p.proconfig, ','), ''), '|' order by p.proname))
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('hb_upsert', 'hb_upsert_lignes', 'hb_stamp', 'hb_log', 'hb_touch')"
STRUCTURE="select md5(string_agg(x, ',' order by x)) from (select table_name || '.' || column_name x from information_schema.columns
  where table_schema = 'public' and table_name in ('hb_measurements', 'hb_evaluations', 'hb_seen', 'hb_players', 'hb_events', 'hb_groups', 'hb_config')
  union all select indexdef from pg_indexes where schemaname = 'public' and tablename in ('hb_measurements', 'hb_evaluations', 'hb_seen', 'hb_players', 'hb_events', 'hb_groups', 'hb_config')
  union all select policyname || qual from pg_policies where tablename in ('hb_measurements', 'hb_evaluations', 'hb_seen', 'hb_players', 'hb_events', 'hb_groups', 'hb_config')) y"
fonctions() { echo "select md5(string_agg(proname || ':' || md5(prosrc) || ':' || coalesce(array_to_string(proconfig, ','), ''), '|' order by proname)) from pg_proc
  where pronamespace = 'public'::regnamespace and proname in ($1)"; }
ECRIT=$(fonctions "'hb_lampe_coach', 'hb_lampe_voeux', 'hb_cahier_enregistrer', 'hb_lampe_forget'")
LECTURES=$(fonctions "'hb_lampe_moi', 'hb_lampe_groupe'")
E1=$($P -tA -c "$EMPREINTES"); K1=$($P -tA -c "$STRUCTURE"); W1=$($P -tA -c "$ECRIT"); L1=$($P -tA -c "$LECTURES")
apply 083 < "$REPO/supabase/083_voeu_realise.sql"
apply "083 (relancé)" < "$REPO/supabase/083_voeu_realise.sql"
CONTROLE="$(sed -n '/^-- ---------- Vérification/,/^-- ---------- RETOUR ARRIÈRE/p' "$REPO/supabase/083_voeu_realise.sql" | grep -v '^--')"
echo "contrôle de 083 (colonnes, forme, appli, anon, lectures, vœux réalisés) : $(echo "$CONTROLE" | $P -F ' ' -tA)"
L2=$($P -tA -c "$LECTURES")
[ "$L1" != "$L2" ] && echo "ok : hb_lampe_moi et hb_lampe_groupe reprises par 083" || { echo "ÉCHEC : lectures pas reprises"; exit 1; }
echo "--- essais de 074, tels quels, avec 083 en place ---"
SORTIE=$($P < "$REPO/tools/essai-sql-074/essais.sql" 2>&1) || { echo "$SORTIE" | grep -E 'ERROR|CONTEXT|ÉCHEC'; echo "ÉCHEC : essais de 074 avec 083"; exit 1; }
echo "  $(echo "$SORTIE" | grep -c 'NOTICE:  ok') vérifications de 074 passées, aucune erreur"
echo "--- essais de 083 ---"
$P < "$D/essais.sql" 2>&1 | grep -E 'NOTICE|ERROR|CONTEXT|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /'
E2=$($P -tA -c "$EMPREINTES"); K2=$($P -tA -c "$STRUCTURE"); W2=$($P -tA -c "$ECRIT")
[ "$E1" = "$E2" ] && echo "ok : hb_upsert, hb_upsert_lignes, hb_stamp, hb_log, hb_touch inchangés ($E1)" || { echo "ÉCHEC : fonctions de synchronisation modifiées"; exit 1; }
[ "$K1" = "$K2" ] && echo "ok : ni colonne, ni index, ni règle ajoutés aux tables synchronisées" || { echo "ÉCHEC : structure des tables synchronisées modifiée"; exit 1; }
[ "$W1" = "$W2" ] && echo "ok : hb_lampe_coach, hb_lampe_voeux, hb_cahier_enregistrer, hb_lampe_forget inchangées" || { echo "ÉCHEC : fonctions d'écriture de 074 modifiées"; exit 1; }
echo "--- retour arrière ---"
# D'abord hb_lampe_moi et hb_lampe_groupe relancées depuis 074 (de « create or replace function public.hb_lampe_moi » à
# hb_lampe_voeux non compris, et de hb_lampe_groupe à hb_lampe_coach non compris), puis les lignes commentées de 083.
awk '/^create or replace function public.hb_lampe_moi\(\)/{on=1} /^create or replace function public.hb_lampe_voeux/{on=0} on{print}' "$REPO/supabase/074_lampe.sql" | $P >/dev/null
awk '/^create or replace function public.hb_lampe_groupe/{on=1} /^create or replace function public.hb_lampe_coach/{on=0} on{print}' "$REPO/supabase/074_lampe.sql" | $P >/dev/null
sed -n '/^-- ---------- RETOUR ARRIÈRE/,$p' "$REPO/supabase/083_voeu_realise.sql" | grep -E '^-- (drop|alter)' | sed 's/^-- //' | $P >/dev/null
L3=$($P -tA -c "$LECTURES")
[ "$L1" = "$L3" ] && echo "ok : hb_lampe_moi et hb_lampe_groupe revenues à 074" || { echo "ÉCHEC : lectures pas revenues à 074"; exit 1; }
echo "après retour arrière : colonnes $($P -tA -c "select count(*) from information_schema.columns where table_name = 'hb_lampe' and column_name like 'realise%'"), fonction $($P -tA -c "select count(*) from pg_proc where proname = 'hb_lampe_realise'"), lignes hb_lampe gardées $($P -tA -c "select count(*) from public.hb_lampe")"
