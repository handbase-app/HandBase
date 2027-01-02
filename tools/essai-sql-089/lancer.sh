#!/bin/bash
# Essai de supabase/089_acces_equipes.sql sur un Postgres JETABLE (Docker, conteneur hbpg-essai-089, supprimé à la fin) :
# bouchons des schémas Supabase (../essai-sql-057/bouchons.sql), schema.sql puis 002 → 088 (sauf 078 et 079 : données de la
# démo), jeu FICTIF (jeu.sql : un club, une N1, des U18, un joueur dans les deux, des adversaires, des avis, mesures, vidéos ;
# un compte administrateur, un encadrant et un observateur « tout le club », un encadrant limité à la N1, un encadrant aux
# équipes vides), empreinte de ce que lit chaque compte AVANT 089, 089 deux fois (relançable), sa requête de contrôle,
# empreinte APRÈS : identique pour les comptes « tout le club » ; puis les essais (essais.sql) ; enfin le retour arrière
# (règles d'avant retrouvées à l'identique). Rien n'est envoyé à une base distante.
#
#   bash tools/essai-sql-089/lancer.sh
#   PG_IMAGE=postgres:17 bash tools/essai-sql-089/lancer.sh    autre image (défaut postgres:16)
set -eo pipefail
D=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$D/../.." && pwd)
C=${CONTENEUR:-hbpg-essai-089}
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
  case $n in 078 | 079) continue ;; esac
  if [ $((10#$n)) -lt 89 ]; then apply "$(basename "$f")" < "$f"; fi
done
apply jeu.sql < "$D/jeu.sql"
REGLES="select md5(string_agg(tablename || '.' || policyname || coalesce(qual, ''), ',' order by tablename, policyname)) from pg_policies where schemaname = 'public'"
R1=$($P -tA -c "$REGLES")
vus() { for u in admin tout obs limite vide; do echo "$u $($P -tA -c "select essai.empreinte('$u')")"; done; }
AVANT=$(vus)
apply 089 < "$REPO/supabase/089_acces_equipes.sql"
apply "089 (relancé)" < "$REPO/supabase/089_acces_equipes.sql"
CONTROLE="$(sed -n '/^-- ---------- Vérification/,/^-- Équipes proposées/p' "$REPO/supabase/089_acces_equipes.sql" | grep -v '^--')"
echo "contrôle de 089 (fonctions, règles, clé suit la saison, affectations avec équipes, groupes équipes) : $(echo "$CONTROLE" | $P -F ' ' -tA)"
APRES=$(vus)
echo "--- ce que lit chaque compte, avant / après 089 ---"
for u in admin tout obs vide limite; do
  a=$(echo "$AVANT" | grep "^$u ") ; b=$(echo "$APRES" | grep "^$u ")
  case $u in
    limite | vide) [ "$a" != "$b" ] && echo "ok : $u : change (ses équipes seulement)" || { echo "ÉCHEC : $u ne change pas"; exit 1; } ;;
    *) [ "$a" = "$b" ] && echo "ok : $u : identique, ligne pour ligne (joueurs, avis, mesures, vu, à revoir, vidéos, événements, groupes, périmètre, canaux)" || { echo "ÉCHEC : $u a changé"; diff <(echo "$a" | tr ';' '\n') <(echo "$b" | tr ';' '\n'); exit 1; } ;;
  esac
done
echo "--- essais de 089 ---"
SORTIE=$($P < "$D/essais.sql" 2>&1) || { echo "$SORTIE" | grep -E 'NOTICE|ERROR|CONTEXT|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /'; echo "ÉCHEC : essais de 089"; exit 1; }
echo "$SORTIE" | grep -E 'NOTICE|ERROR|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "  $(echo "$SORTIE" | grep -c 'NOTICE:  ok') vérifications passées"
echo "--- retour arrière ---"
sed -n '/^-- create temporary table t089_retour/,$p' "$REPO/supabase/089_acces_equipes.sql" | sed 's/^-- //' | $P >/dev/null
R2=$($P -tA -c "$REGLES")
[ "$R1" = "$R2" ] && echo "ok : règles de lecture d'avant retrouvées à l'identique" || { echo "ÉCHEC : règles différentes après retour arrière"; exit 1; }
N=$($P -tA -c "select count(*) from public.hb_assignments where not deleted and public.hb_affectation_equipes(data)")
[ "$N" = 0 ] && echo "ok : affectations avec équipes après retour arrière : supprimées (aucune encore active)" || { echo "ÉCHEC : $N affectations avec équipes encore actives"; exit 1; }
# Jamais élargi : le compte limité ne voit plus rien (pas « tout le club »), et ses affectations ont une heure serveur relevée.
V=$($P -tA -c "select essai.vu((select user_id::text from public.hb_profiles where email = 'nouveau@exemple.test'), 'select count(*)::text from public.hb_players')")
[ "$V" = 0 ] && echo "ok : retour arrière : le compte limité ne voit plus aucun joueur (jamais tout le club)" || { echo "ÉCHEC : le compte limité voit $V joueurs après retour arrière"; exit 1; }
H=$($P -tA -c "select bool_and(server_updated_at > now() - interval '1 minute') from public.hb_assignments where deleted and public.hb_affectation_equipes(data)")
[ "$H" = t ] && echo "ok : retour arrière : heure serveur relevée (les appareils relisent)" || { echo "ÉCHEC : heure serveur non relevée"; exit 1; }
