#!/bin/bash
# Essai de supabase/087_compte_nextar_club.sql sur un Postgres JETABLE (Docker, conteneur hbpg-essai-087, supprimé à la fin) :
# bouchons des schémas Supabase (../essai-sql-057/bouchons.sql, plus les colonnes de auth.users qu'écrit hb_create_member),
# schema.sql puis 002 → 086 (sauf 078 et 079 : données de la démo), empreintes (hb_upsert, hb_create_member, hb_stamp, hb_log, hb_touch, règles des tables
# synchronisées), 087 deux fois (relançable), sa requête de contrôle, les essais (essais.sql : entrer, demander, accepter,
# plus tard, droits), les empreintes à nouveau, puis le retour arrière. Données fictives seulement (adresses exemple.test) ;
# rien n'est envoyé à une base distante.
#
#   bash tools/essai-sql-087/lancer.sh
#   PG_IMAGE=postgres:17 bash tools/essai-sql-087/lancer.sh    autre image (défaut postgres:16)
set -eo pipefail
D=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$D/../.." && pwd)
C=${CONTENEUR:-hbpg-essai-087}
IMG=${PG_IMAGE:-postgres:16}
trap 'docker rm -fv $C >/dev/null 2>&1 || true; rm -f "$D/.erreur.txt"' EXIT
docker rm -fv $C >/dev/null 2>&1 || true
docker run -d --name $C -e POSTGRES_PASSWORD=essai -e POSTGRES_DB=hb "$IMG" -c jit=off >/dev/null
for i in $(seq 1 30); do docker exec $C pg_isready -U postgres -d hb >/dev/null 2>&1 && break; sleep 1; done
sleep 2
echo "Postgres : $(docker exec $C psql -U postgres -d hb -tA -c 'show server_version')"
P="docker exec -i $C psql -U postgres -d hb -v ON_ERROR_STOP=1 -q"
$P < "$REPO/tools/essai-sql-057/bouchons.sql" 2>/dev/null
$P -c "alter table auth.users add column if not exists email_change_token_current text, add column if not exists phone_change text,
  add column if not exists phone_change_token text, add column if not exists reauthentication_token text;
  alter table cron.job add column if not exists username text default current_user, add column if not exists active boolean default true, add column if not exists database text default current_database();
  create or replace function cron.unschedule(a bigint) returns boolean language sql as 'select true'" >/dev/null
apply() { sed -E 's/create extension if not exists (pg_cron|pg_net)[^;]*;/select 1;/I' | $P >/dev/null 2>"$D/.erreur.txt" || { echo "ÉCHEC $1"; cat "$D/.erreur.txt"; exit 1; }; }
apply schema.sql < "$REPO/supabase/schema.sql"
for f in "$REPO"/supabase/0[0-9][0-9]_*.sql; do
  n=$(basename "$f" | cut -c1-3)
  # 078 et 079 : données de la DÉMO seulement (joueurs fictifs de la base hand-démo), sans objet ici.
  case $n in 078 | 079) continue ;; esac
  if [ $((10#$n)) -lt 87 ]; then apply "$(basename "$f")" < "$f"; fi
done
EMPREINTES="select md5(string_agg(p.proname || ':' || md5(p.prosrc) || ':' || coalesce(array_to_string(p.proconfig, ','), ''), '|' order by p.proname))
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('hb_upsert', 'hb_upsert_lignes', 'hb_stamp', 'hb_log', 'hb_touch', 'hb_create_member', 'hb_member_guard', 'hb_notify', 'hb_temp_password')"
REGLES="select md5(string_agg(tablename || '.' || policyname || coalesce(qual, ''), ',' order by tablename, policyname)) from pg_policies
  where schemaname = 'public' and tablename not in ('hb_demandes_acces', 'hb_comptes_nextar')"
E1=$($P -tA -c "$EMPREINTES"); R1=$($P -tA -c "$REGLES")
apply 087 < "$REPO/supabase/087_compte_nextar_club.sql"
apply "087 (relancé)" < "$REPO/supabase/087_compte_nextar_club.sql"
CONTROLE="$(sed -n '/^-- ---------- Vérification/,/^-- ---------- RETOUR ARRIÈRE/p' "$REPO/supabase/087_compte_nextar_club.sql" | grep -v '^--')"
echo "contrôle de 087 (table demandes, table liens, règles, appli entre seule, anonyme accepte, en attente) : $(echo "$CONTROLE" | $P -F ' ' -tA)"
echo "--- essais de 087 ---"
SORTIE=$($P < "$D/essais.sql" 2>&1) || { echo "$SORTIE" | grep -E 'NOTICE|ERROR|CONTEXT|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /'; echo "ÉCHEC : essais de 087"; exit 1; }
echo "$SORTIE" | grep -E 'NOTICE|ERROR|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "  $(echo "$SORTIE" | grep -c 'NOTICE:  ok') vérifications passées"
E2=$($P -tA -c "$EMPREINTES"); R2=$($P -tA -c "$REGLES")
[ "$E1" = "$E2" ] && echo "ok : hb_upsert, hb_create_member, hb_stamp, hb_log, hb_notify… inchangés" || { echo "ÉCHEC : fonctions existantes modifiées"; exit 1; }
[ "$R1" = "$R2" ] && echo "ok : aucune règle de lecture existante modifiée" || { echo "ÉCHEC : règles existantes modifiées"; exit 1; }
echo "--- retour arrière ---"
sed -n '/^-- ---------- RETOUR ARRIÈRE/,$p' "$REPO/supabase/087_compte_nextar_club.sql" | grep -E '^-- drop' | sed 's/^-- //' | $P >/dev/null
echo "après retour arrière : tables $($P -tA -c "select count(*) from pg_class where relname in ('hb_demandes_acces', 'hb_comptes_nextar')"), fonctions $($P -tA -c "select count(*) from pg_proc where proname like 'hb_compte_nextar%' or proname in ('hb_accepter_demande', 'hb_ignorer_demande')"), membre créé gardé $($P -tA -c "select count(*) from public.hb_profiles where email = 'nouveau@exemple.test'")"
