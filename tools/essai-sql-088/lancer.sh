#!/bin/bash
# Essai de supabase/088_compte_nextar_preuve.sql sur un Postgres JETABLE (Docker, conteneur hbpg-essai-088, supprimé à la
# fin) : bouchons des schémas Supabase (../essai-sql-057/bouchons.sql) complétés des colonnes et tables de GoTrue v2.197
# que lit hb_compte_preuve (sessions.oauth_client_id, sessions.refreshed_at, mfa_amr_claims, session_id du jeton), 088
# deux fois (relançable), sa requête de contrôle, les essais (essais.sql), puis le retour arrière. Comptes fictifs
# (adresses exemple.test) ; rien n'est envoyé à une base distante.
#
#   bash tools/essai-sql-088/lancer.sh
set -eo pipefail
D=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$D/../.." && pwd)
C=${CONTENEUR:-hbpg-essai-088}
IMG=${PG_IMAGE:-postgres:16}
trap 'docker rm -fv $C >/dev/null 2>&1 || true' EXIT
docker rm -fv $C >/dev/null 2>&1 || true
docker run -d --name $C -e POSTGRES_PASSWORD=essai -e POSTGRES_DB=hb "$IMG" -c jit=off >/dev/null
for i in $(seq 1 30); do docker exec $C pg_isready -U postgres -d hb >/dev/null 2>&1 && break; sleep 1; done
sleep 2
P="docker exec -i $C psql -U postgres -d hb -v ON_ERROR_STOP=1 -q"
$P < "$REPO/tools/essai-sql-057/bouchons.sql" 2>/dev/null
$P >/dev/null <<'SQL'
alter table auth.sessions add column if not exists oauth_client_id uuid, add column if not exists refreshed_at timestamp;
create table auth.mfa_amr_claims (id uuid primary key default gen_random_uuid(), session_id uuid not null references auth.sessions(id) on delete cascade,
  created_at timestamptz not null, updated_at timestamptz not null, authentication_method text not null, unique (session_id, authentication_method));
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('sub', auth.uid(), 'role', auth.role(), 'session_id', nullif(current_setting('test.session', true), '')) $$;
SQL
$P < "$REPO/supabase/088_compte_nextar_preuve.sql" >/dev/null
$P < "$REPO/supabase/088_compte_nextar_preuve.sql" >/dev/null
echo "contrôle de 088 (fonction, authenticated, anon refusé) : $(sed -n '/^-- ---------- Vérification/,/^-- ---------- RETOUR ARRIÈRE/p' "$REPO/supabase/088_compte_nextar_preuve.sql" | grep -v '^--' | $P -F ' ' -tA)"
SORTIE=$($P < "$D/essais.sql" 2>&1) || { echo "$SORTIE" | grep -E 'NOTICE|ERROR|ÉCHEC'; echo "ÉCHEC : essais de 088"; exit 1; }
echo "$SORTIE" | grep -E 'NOTICE' | sed 's/^psql:[^ ]* NOTICE:  /  /'
echo "  $(echo "$SORTIE" | grep -c 'NOTICE:  ok') vérifications passées"
sed -n '/^-- ---------- RETOUR ARRIÈRE/,$p' "$REPO/supabase/088_compte_nextar_preuve.sql" | grep -E '^-- drop' | sed 's/^-- //' | $P >/dev/null
echo "après retour arrière : fonction $($P -tA -c "select count(*) from pg_proc where proname = 'hb_compte_preuve'")"
