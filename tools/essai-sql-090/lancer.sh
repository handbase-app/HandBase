#!/bin/bash
# Essai de supabase/090_acces_suite.sql (page « Accès ») et 091_comptes_gestion.sql (serveur des comptes) sur un Postgres JETABLE
# (Docker, conteneur hbpg-essai-090, sans port ouvert, supprimé à la fin) : bouchons des schémas Supabase (../essai-sql-057),
# colonnes de GoTrue v2.197 que lisent les deux scripts, schema.sql puis 002 → 089 (sauf 078 et 079 : données de la démo), le
# jeu FICTIF de 089 ; empreinte de ce que lit chaque compte AVANT, 090 et 091 deux fois (relançables), empreinte APRÈS
# (identique pour tous : la mise en service ne coupe personne), les essais (essais.sql, comptes.sql), puis le retour arrière.
# Rien n'est envoyé à une base distante.
#
#   bash tools/essai-sql-090/lancer.sh        PG_IMAGE=postgres:17 … : autre image (défaut postgres:16)
set -eo pipefail
D=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$D/../.." && pwd)
C=${CONTENEUR:-hbpg-essai-090}
IMG=${PG_IMAGE:-postgres:16}
ERR=$(mktemp)
trap 'docker rm -fv $C >/dev/null 2>&1 || true; rm -f "$ERR"' EXIT
docker rm -fv $C >/dev/null 2>&1 || true
docker run -d --name $C --memory 2g -e POSTGRES_PASSWORD=essai -e POSTGRES_DB=hb "$IMG" -c jit=off >/dev/null
for i in $(seq 1 30); do docker exec $C pg_isready -U postgres -d hb >/dev/null 2>&1 && break; sleep 1; done
sleep 2
echo "Postgres : $(docker exec $C psql -U postgres -d hb -tA -c 'show server_version')"
P="docker exec -i $C psql -U postgres -d hb -v ON_ERROR_STOP=1 -q"
$P < "$REPO/tools/essai-sql-057/bouchons.sql" 2>/dev/null
$P >/dev/null <<'SQL'
alter table auth.users add column if not exists email_change_token_current text, add column if not exists phone_change text,
  add column if not exists phone_change_token text, add column if not exists reauthentication_token text;
alter table cron.job add column if not exists username text default current_user, add column if not exists active boolean default true, add column if not exists database text default current_database();
create or replace function cron.unschedule(a bigint) returns boolean language sql as 'select true';
alter table auth.sessions add column if not exists oauth_client_id uuid, add column if not exists refreshed_at timestamp, add column if not exists user_agent text;
alter table auth.sessions add constraint sessions_user foreign key (user_id) references auth.users (id) on delete cascade;
create table auth.mfa_amr_claims (id uuid primary key default gen_random_uuid(), session_id uuid not null references auth.sessions(id) on delete cascade,
  created_at timestamptz not null, updated_at timestamptz not null, authentication_method text not null, unique (session_id, authentication_method));
create table auth.webauthn_credentials (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade,
  friendly_name text not null default '', created_at timestamptz not null default now(), last_used_at timestamptz);
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('sub', auth.uid(), 'role', auth.role(), 'session_id', nullif(current_setting('test.session', true), '')) $$;
SQL
apply() { sed -E 's/create extension if not exists (pg_cron|pg_net)[^;]*;/select 1;/I' | $P >/dev/null 2>"$ERR" || { echo "ÉCHEC $1"; cat "$ERR"; exit 1; }; }
apply schema.sql < "$REPO/supabase/schema.sql"
for f in "$REPO"/supabase/0[0-9][0-9]_*.sql; do
  n=$(basename "$f" | cut -c1-3)
  case $n in 078 | 079) continue ;; esac
  if [ $((10#$n)) -lt 90 ]; then apply "$(basename "$f")" < "$f"; fi
done
apply jeu.sql < "$REPO/tools/essai-sql-089/jeu.sql"
REGLES="select md5(string_agg(tablename || '.' || policyname || coalesce(qual, ''), ',' order by tablename, policyname)) from pg_policies where schemaname = 'public'"
FONCTIONS="select md5(string_agg(p.oid::regprocedure::text || coalesce(p.proacl::text, '') || md5(p.prosrc), ',' order by p.oid::regprocedure::text)) from pg_proc p where p.pronamespace = 'public'::regnamespace"
R1=$($P -tA -c "$REGLES"); F1=$($P -tA -c "$FONCTIONS")
vus() { for u in admin tout obs limite vide; do echo "$u $($P -tA -c "select essai.empreinte('$u')")"; done; }
AVANT=$(vus)
for passage in 1 2; do
  apply "090 (passage $passage)" < "$REPO/supabase/090_acces_suite.sql"
  apply "091 (passage $passage)" < "$REPO/supabase/091_comptes_gestion.sql"
done
controle() { sed -n '/^-- ---------- Vérification/,/^-- ---------- RETOUR ARRIÈRE/p' "$1" | grep -v '^--' | $P -F ' ' -tA; }
V=$(controle "$REPO/supabase/090_acces_suite.sql")
echo "contrôle de 090 (tables, fonctions de l'appli, du service, anonyme, applis réglées) : $V"
[ "$V" = "5 18 5 0 0" ] || { echo "ÉCHEC : contrôle de 090"; exit 1; }
echo "contrôle de 091 (fonction, clés fermées, clés posées) : $(controle "$REPO/supabase/091_comptes_gestion.sql")"
APRES=$(vus)
[ "$AVANT" = "$APRES" ] && echo "ok : la mise en service ne change rien à ce que lit chaque compte (5 comptes, ligne pour ligne)" || { echo "ÉCHEC : un compte lit autre chose après 090"; exit 1; }
[ "$R1" = "$($P -tA -c "$REGLES")" ] && echo "ok : règles de lecture inchangées" || { echo "ÉCHEC : règles changées"; exit 1; }
for f in essais comptes; do
  echo "--- $f ---"
  SORTIE=$($P < "$D/$f.sql" 2>&1) || { echo "$SORTIE" | grep -E 'NOTICE|ERROR|CONTEXT|ÉCHEC' | sed 's/^psql:[^ ]* NOTICE:  /  /;s/^NOTICE:  /  /'; echo "ÉCHEC : $f"; exit 1; }
  echo "$SORTIE" | grep -E 'NOTICE' | sed 's/^psql:[^ ]* NOTICE:  /  /;s/^NOTICE:  /  /'
  echo "  $(echo "$SORTIE" | grep -c 'NOTICE:  ok') vérifications passées"
done
echo "--- retour arrière ---"
sed -n '/^-- drop trigger if exists hb_acces_suivre_profil/,$p' "$REPO/supabase/090_acces_suite.sql" | sed 's/^-- //' | $P >/dev/null
sed -n '/^-- ---------- RETOUR ARRIÈRE/,$p' "$REPO/supabase/091_comptes_gestion.sql" | grep -E '^-- drop' | sed 's/^-- //' | $P >/dev/null
[ "$F1" = "$($P -tA -c "$FONCTIONS")" ] && echo "ok : fonctions d'avant retrouvées à l'identique (droits compris)" || { echo "ÉCHEC : fonctions différentes après retour arrière"; exit 1; }
[ "$($P -tA -c "select count(*) from pg_class where relnamespace = 'public'::regnamespace and (relname like 'hb\_acces%' or relname like 'hb\_staff%' or relname like 'hb\_comptes\_gestion%')")" = 0 ] && echo "ok : tables retirées" || { echo "ÉCHEC : tables restantes"; exit 1; }
