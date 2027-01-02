-- Jeu FICTIF de l'essai de 089 (lancer.sh), posé AVANT 089. Noms, clubs, adresses inventés (exemple.test).
--   Club Fictif (n° 6383999) : N1 = n1, n2, n3 et d ; U18 = u1, u2, u3 et d (d joue dans les deux) ;
--   adversaires de la N1 : o1, o2 (club 6306001) ; adversaire des U18 : p1 (club 6313001) ; x : un autre joueur du club,
--   dans aucune équipe ni aucun match.
--   Comptes : admin (administrateur), tout (encadrant, affecté au club), obs (observateur, affecté au club), limite (encadrant,
--   affecté au club avec les équipes ["N1 Club Fictif"]), vide (encadrant, affecté au club avec des équipes vides).
\set ON_ERROR_STOP 1

create schema if not exists essai;

-- Comptes (identifiants fixes).
create or replace function essai.uid(p text) returns text language sql immutable as $$
  select case p
    when 'admin' then '00000000-0000-0000-0000-0000000000a1'
    when 'tout' then '00000000-0000-0000-0000-0000000000f1'
    when 'obs' then '00000000-0000-0000-0000-0000000000b1'
    when 'limite' then '00000000-0000-0000-0000-0000000000e1'
    when 'vide' then '00000000-0000-0000-0000-0000000000e2'
    else p end
$$;

-- Valeur d'une requête lue comme le compte p (nom court ou identifiant ; null : anon) ; « ERR code message ». Les caches de
-- transaction (périmètre, équipes) sont vidés avant : chaque appel voit l'état du moment.
create or replace function essai.vu(p text, p_sql text) returns text
language plpgsql as $$
declare v text;
begin
  perform set_config('hb.scope_cache', '', true);
  perform set_config('hb.equipes_cache', '', true);
  perform set_config('test.uid', coalesce(essai.uid(p), ''), true);
  if p is null then set local role anon; else set local role authenticated; end if;
  begin
    execute p_sql into v;
  exception when others then
    reset role;
    perform set_config('test.uid', '', true);
    return 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('test.uid', '', true);
  perform set_config('hb.scope_cache', '', true);
  perform set_config('hb.equipes_cache', '', true);
  return v;
end $$;

create or replace function essai.attendu(p_quoi text, p_vu text, p_attendu text) returns void
language plpgsql as $$
begin
  if p_vu is distinct from p_attendu then raise exception 'ÉCHEC % : % au lieu de %', p_quoi, p_vu, p_attendu; end if;
  raise notice 'ok : %', p_quoi;
end $$;

-- Identifiants lus par le compte p dans une table (triés, séparés par des virgules).
create or replace function essai.ids(p text, p_table text) returns text
language sql as $$
  select essai.vu(p, format('select coalesce(string_agg(id, %L order by id), %L) from public.%I', ',', '', 'hb_' || p_table))
$$;

-- Empreinte de tout ce que lit un compte : chaque table synchronisée qui touche aux joueurs (ligne entière et heure serveur),
-- son périmètre, ses canaux du direct, la lecture par périmètre (058).
create or replace function essai.empreinte(p text) returns text
language plpgsql as $$
declare
  t text;
  v_out text := '';
begin
  foreach t in array array['players', 'measurements', 'evaluations', 'seen', 'rewatch', 'videos', 'events', 'groups', 'follows'] loop
    v_out := v_out || t || '=' || essai.vu(p, format(
      'select count(*) || '':'' || coalesce(md5(string_agg(id || data::text || server_updated_at::text, '','' order by id)), '''') from public.%I', 'hb_' || t)) || ';';
  end loop;
  foreach t in array array['players', 'measurements', 'evaluations', 'seen'] loop
    v_out := v_out || 'lire_' || t || '=' || essai.vu(p, format(
      'select count(*) || '':'' || coalesce(md5(string_agg(id, '','' order by id)), '''') from public.hb_lire_perimetre(%L, null, 1000)', t)) || ';';
  end loop;
  v_out := v_out || 'perimetre=' || essai.vu(p, 'select public.hb_my_perimeter()::text') || ';';
  v_out := v_out || 'canaux=' || essai.vu(p, 'select array_to_string(public.hb_mes_canaux(), '','')');
  return v_out;
end $$;

grant usage on schema essai to anon, authenticated, service_role;
grant execute on all functions in schema essai to anon, authenticated, service_role;

-- Ligne écrite comme le compte p (signature hb_stamp, contrôles du déclencheur hb_scope).
create or replace function essai.ligne(p text, p_table text, p_id text, p_data jsonb) returns void
language plpgsql as $$
begin
  perform set_config('test.uid', coalesce(essai.uid(p), ''), true);
  execute format('insert into public.%I (id, data, updated_at_client) values ($1, $2, 1)', 'hb_' || p_table)
    using p_id, jsonb_build_object('id', p_id, 'updatedAt', 1) || p_data;
  perform set_config('test.uid', '', true);
end $$;

-- ---------- Comptes et structure ----------

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@exemple.test', '{"full_name":"Admin Fictif"}'),
  ('00000000-0000-0000-0000-0000000000f1', 'tout@exemple.test', '{"full_name":"Encadrant Club"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'obs@exemple.test', '{"full_name":"Observateur Club"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'limite@exemple.test', '{"full_name":"Entraineur Nationale"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'vide@exemple.test', '{"full_name":"Encadrant Sans Equipe"}');
update public.hb_profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000a1';
update public.hb_profiles set role = 'preparateur' where user_id in ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2');
update public.hb_profiles set role = 'observateur' where user_id = '00000000-0000-0000-0000-0000000000b1';

select essai.ligne('admin', 'units', 'unite-club', '{"levelId":"niveau-club","name":"Club Fictif","clubNumber":"6383999"}');
select essai.ligne('admin', 'assignments', 'aff-tout', jsonb_build_object('userId', essai.uid('tout'), 'unitId', 'unite-club', 'role', 'preparateur'));
select essai.ligne('admin', 'assignments', 'aff-obs', jsonb_build_object('userId', essai.uid('obs'), 'unitId', 'unite-club', 'role', 'observateur'));
-- Avant 089, « equipes » n'est lu par personne : ces deux comptes voient tout le club.
select essai.ligne('admin', 'assignments', 'aff-limite', jsonb_build_object('userId', essai.uid('limite'), 'unitId', 'unite-club', 'role', 'preparateur', 'equipes', jsonb_build_array('N1 Club Fictif')));
select essai.ligne('admin', 'assignments', 'aff-vide', jsonb_build_object('userId', essai.uid('vide'), 'unitId', 'unite-club', 'role', 'preparateur', 'equipes', '[]'::jsonb));

-- ---------- Joueurs ----------

select essai.ligne('admin', 'players', x.id, jsonb_build_object('firstName', x.prenom, 'lastName', 'Fictif', 'clubCode', x.club, 'sex', 'M'))
  from (values ('j-n1', 'Alpha', '6383999'), ('j-n2', 'Bravo', '6383999'), ('j-n3', 'Charlie', '6383999'), ('j-d', 'Delta', '6383999'),
               ('j-u1', 'Echo', '6383999'), ('j-u2', 'Foxtrot', '6383999'), ('j-u3', 'Golf', '6383999'), ('j-x', 'Hotel', '6383999'),
               ('j-o1', 'India', '6306001'), ('j-o2', 'Juliett', '6306001'), ('j-p1', 'Kilo', '6313001')) x(id, prenom, club);

-- ---------- Groupes (équipes) ----------

select essai.ligne('admin', 'groups', 'g-n1', '{"name":"N1 Club Fictif 2026-2027","playerIds":["j-n1","j-n2","j-n3","j-d"]}');
select essai.ligne('admin', 'groups', 'g-u18', '{"name":"U18 Club Fictif 2026-2027","playerIds":["j-u1","j-u2","j-u3","j-d"]}');
-- Saison passée, archivée : ne compte plus.
select essai.ligne('admin', 'groups', 'g-n1-ancien', '{"name":"N1 Club Fictif 2025-2026","playerIds":["j-u3"],"archived":true}');
-- Même nom, mais créé par un encadrant : ne compte pas.
select essai.ligne('tout', 'groups', 'g-faux', '{"name":"N1 Club Fictif (saison 2026-2027)","playerIds":["j-u2"]}');
-- Privé de l'administrateur : ne compte pas.
select essai.ligne('admin', 'groups', 'g-prive', '{"name":"N1 Club Fictif","playerIds":["j-u1"],"private":true}');

-- ---------- Événements ----------

select essai.ligne('admin', 'events', 'e-n1', '{"name":"Club Fictif – Adversaire Un","type":"match","date":"2026-10-03","playerIds":["j-n1","j-n2","j-n3","j-d","j-o1","j-o2"]}');
select essai.ligne('admin', 'events', 'e-u18', '{"name":"Adversaire Deux – Club Fictif","type":"match","date":"2026-10-04","playerIds":["j-u1","j-u2","j-u3","j-d","j-p1"]}');
select essai.ligne('admin', 'events', 'e-entr', '{"name":"Entraînement","type":"entrainement","date":"2026-10-05","playerIds":["j-u1","j-u2","j-n1"]}');
select essai.ligne('admin', 'events', 'e-vide', '{"name":"Réunion","type":"observation","date":"2026-10-06","playerIds":[]}');

-- ---------- Avis, mesures, vu, vidéos ----------

select essai.ligne('tout', 'evaluations', 'av-d-n1', '{"playerId":"j-d","eventId":"e-n1","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-03","scores":{}}');
select essai.ligne('tout', 'evaluations', 'av-d-u18', '{"playerId":"j-d","eventId":"e-u18","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-04","scores":{}}');
select essai.ligne('tout', 'evaluations', 'av-d-spontane', '{"playerId":"j-d","contextType":"club","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-06","scores":{}}');
select essai.ligne('tout', 'evaluations', 'av-u1-u18', '{"playerId":"j-u1","eventId":"e-u18","observer":"Encadrant Club","observerId":"00000000-0000-0000-0000-0000000000f1","date":"2026-10-04","scores":{}}');
select essai.ligne('admin', 'measurements', 'm-d', '{"playerId":"j-d","criterionId":"taille","value":181,"date":"2026-10-01"}');
select essai.ligne('admin', 'measurements', 'm-u1', '{"playerId":"j-u1","criterionId":"taille","value":176,"date":"2026-10-01"}');
select essai.ligne('admin', 'measurements', 'm-o1', '{"playerId":"j-o1","criterionId":"taille","value":190,"date":"2026-10-03"}');
select essai.ligne('tout', 'seen', 's-u2', '{"playerId":"j-u2","date":"2026-10-04"}');
select essai.ligne('tout', 'seen', 's-n2', '{"playerId":"j-n2","date":"2026-10-03"}');
select essai.ligne('admin', 'videos', 'v-e-n1', '{"targetKind":"event","targetId":"e-n1","url":"https://video.exemple.test/1"}');
select essai.ligne('admin', 'videos', 'v-e-u18', '{"targetKind":"event","targetId":"e-u18","url":"https://video.exemple.test/2"}');
select essai.ligne('admin', 'videos', 'v-j-u1', '{"targetKind":"player","targetId":"j-u1","url":"https://video.exemple.test/3"}');
select essai.ligne('admin', 'videos', 'v-j-n1', '{"targetKind":"player","targetId":"j-n1","url":"https://video.exemple.test/4"}');
