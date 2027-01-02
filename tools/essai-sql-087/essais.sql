-- Essais de supabase/087_compte_nextar_club.sql (lancer.sh). Comptes, unité et adresses FICTIFS (exemple.test). Toute erreur
-- arrête. Parcours : entrer sans accès → demander (une notification aux administrateurs, pas deux) → entrer (demande
-- envoyée) → accepter (rôle, affectation par hb_upsert, secteur, lien, aucun mot de passe) → entrer (ok, par le lien même si
-- l'adresse change) ; compte existant retrouvé par l'adresse ; « Plus tard » puis redemande ; refus : rôle administrateur
-- ou joueur, non-administrateur, unité inconnue (rien de créé), demande déjà acceptée ; droits : l'appli n'appelle jamais
-- entrer / demander, un compte qui n'est pas administrateur ne lit pas les demandes.
\set ON_ERROR_STOP 1

create schema if not exists essai;
-- Valeur d'une expression calculée comme le compte p_uid (« service » : la clé de service ; null : anon) ; « ERR code message ».
create or replace function essai.vu(p_uid text, p_sql text) returns text
language plpgsql as $$
declare v text;
begin
  perform set_config('test.uid', case when p_uid is null or p_uid = 'service' then '' else p_uid end, true);
  if p_uid is null then set local role anon;
  elsif p_uid = 'service' then set local role service_role;
  else set local role authenticated; end if;
  begin
    execute p_sql into v;
  exception when others then
    reset role;
    perform set_config('test.uid', '', true);
    return 'ERR ' || sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('test.uid', '', true);
  return v;
end $$;
create or replace function essai.attendu(p_quoi text, p_vu text, p_attendu text) returns void
language plpgsql as $$
begin
  if p_vu is distinct from p_attendu then raise exception 'ÉCHEC % : % au lieu de %', p_quoi, p_vu, p_attendu; end if;
  raise notice 'ok : %', p_quoi;
end $$;
grant usage on schema essai to anon, authenticated, service_role;
grant execute on all functions in schema essai to anon, authenticated, service_role;

-- Comptes : un administrateur (téléphone abonné aux notifications), un observateur, un encadrant existant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@exemple.test', '{"full_name":"Admin Fictif"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'obs@exemple.test', '{"full_name":"Obs Fictif"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'deja@exemple.test', '{"full_name":"Deja Fictif"}');
update public.hb_profiles set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000a1';
update public.hb_profiles set role = 'observateur' where user_id = '00000000-0000-0000-0000-0000000000b1';
update public.hb_profiles set role = 'preparateur' where user_id = '00000000-0000-0000-0000-0000000000c1';
insert into public.hb_push_subs (endpoint, user_id, p256dh, auth) values ('https://push.exemple.test/1', '00000000-0000-0000-0000-0000000000a1', 'p', 'a');

do $$
declare
  a1 text := '00000000-0000-0000-0000-0000000000a1';
  b1 text := '00000000-0000-0000-0000-0000000000b1';
  s1 text := '10000000-0000-4000-8000-000000000001'; -- compte Nextar sans accès
  s2 text := '10000000-0000-4000-8000-000000000002'; -- compte Nextar de « deja »
  s3 text := '10000000-0000-4000-8000-000000000003'; -- « Plus tard »
  s4 text := '10000000-0000-4000-8000-000000000004'; -- unité inconnue
  entrer text := 'select public.hb_compte_nextar_entrer(%L, %L, %L)::text';
  demander text := 'select public.hb_compte_nextar_demander(%L, %L, %L)::text';
  accepter text := 'select public.hb_accepter_demande(%L, %L, %L::text[], %L::text[])::text';
  d1 uuid;
  d3 uuid;
  d4 uuid;
  u1 uuid;
begin
  -- Une unité de la structure (comme Réglages → Structure).
  perform essai.attendu('unité créée par l''administrateur', essai.vu(a1, $q$select public.hb_upsert('units', '[{"id":"unite-1","data":{"id":"unite-1","levelId":"niveau-club","name":"Club fictif","clubNumber":"6383015","updatedAt":1},"updated_at_client":1,"deleted":false}]')::text$q$), '[]');

  -- ---------- Entrer sans accès, demander ----------
  perform essai.attendu('entrer sans accès', essai.vu('service', format(entrer, s1, 'Nouveau@Exemple.test', 'Camille Nouveau')), '{"statut": "pas_acces", "demande_envoyee": false}');
  perform essai.attendu('demander', essai.vu('service', format(demander, s1, 'Nouveau@Exemple.test', 'Camille  Nouveau')), '{"statut": "demande_envoyee"}');
  perform essai.attendu('… une demande en attente, adresse en minuscules', (select statut || ' ' || email from public.hb_demandes_acces where sub = s1::uuid), 'en_attente nouveau@exemple.test');
  perform essai.attendu('… l''administrateur est prévenu', (select count(*)::text from public.hb_notifications where user_id = a1::uuid and kind = 'acces'), '1');
  perform essai.attendu('redemander : toujours une seule demande', essai.vu('service', format(demander, s1, 'nouveau@exemple.test', null)), '{"statut": "demande_envoyee"}');
  perform essai.attendu('… et pas de deuxième notification', (select count(*)::text from public.hb_notifications where user_id = a1::uuid and kind = 'acces'), '1');
  perform essai.attendu('… le nom gardé', (select nom from public.hb_demandes_acces where sub = s1::uuid), 'Camille  Nouveau');
  perform essai.attendu('entrer : demande déjà envoyée', essai.vu('service', format(entrer, s1, 'nouveau@exemple.test', null)), '{"statut": "pas_acces", "demande_envoyee": true}');

  -- ---------- Droits ----------
  perform essai.attendu('l''appli n''appelle pas « entrer »', essai.vu(a1, format(entrer, s1, 'nouveau@exemple.test', null)), 'ERR 42501 permission denied for function hb_compte_nextar_entrer');
  perform essai.attendu('l''appli n''appelle pas « demander »', essai.vu(b1, format(demander, s1, 'nouveau@exemple.test', null)), 'ERR 42501 permission denied for function hb_compte_nextar_demander');
  perform essai.attendu('anon n''appelle pas « entrer »', essai.vu(null, format(entrer, s1, 'nouveau@exemple.test', null)), 'ERR 42501 permission denied for function hb_compte_nextar_entrer');
  perform essai.attendu('l''administrateur lit la demande', essai.vu(a1, 'select count(*)::text from public.hb_demandes_acces'), '1');
  perform essai.attendu('l''observateur ne la lit pas', essai.vu(b1, 'select count(*)::text from public.hb_demandes_acces'), '0');
  perform essai.attendu('anon ne la lit pas', essai.vu(null, 'select count(*)::text from public.hb_demandes_acces'), 'ERR 42501 permission denied for table hb_demandes_acces');
  perform essai.attendu('l''observateur ne lit pas les liens', essai.vu(b1, 'select count(*)::text from public.hb_comptes_nextar'), '0');
  perform essai.attendu('pas d''insertion directe (administrateur)', essai.vu(a1, $q$insert into public.hb_demandes_acces (sub, email) values (gen_random_uuid(), 'x@exemple.test') returning 'x'$q$), 'ERR 42501 permission denied for table hb_demandes_acces');

  select id into d1 from public.hb_demandes_acces where sub = s1::uuid;
  perform essai.attendu('accepter : refusé à l''observateur', essai.vu(b1, format(accepter, d1, 'observateur', '{}', '{}')), 'ERR P0001 Réservé aux administrateurs');
  perform essai.attendu('accepter : jamais administrateur', essai.vu(a1, format(accepter, d1, 'admin', '{}', '{}')), 'ERR P0001 Depuis une demande d’accès, on ouvre seulement un accès encadrant ou observateur');
  perform essai.attendu('accepter : pas joueur (v1)', essai.vu(a1, format(accepter, d1, 'joueur', '{}', '{}')), 'ERR P0001 Depuis une demande d’accès, on ouvre seulement un accès encadrant ou observateur');
  perform essai.attendu('accepter : refusé à anon', essai.vu(null, format(accepter, d1, 'observateur', '{}', '{}')), 'ERR 42501 permission denied for function hb_accepter_demande');

  -- ---------- Accepter ----------
  perform essai.attendu('accepter en encadrant, unité et secteur', (essai.vu(a1, format(accepter, d1, 'preparateur', '{unite-1}', '{83, 2a}')) like '{"deja": false, "user_id": %')::text, 'true');
  select user_id into u1 from public.hb_demandes_acces where id = d1;
  perform essai.attendu('… demande acceptée, par l''administrateur', (select statut || ' ' || (traitee_par = a1::uuid)::text from public.hb_demandes_acces where id = d1), 'acceptee true');
  perform essai.attendu('… profil : rôle, nom, adresse, secteur', (select role || ' ' || full_name || ' ' || email || ' ' || departments::text from public.hb_profiles where user_id = u1), 'preparateur Camille  Nouveau nouveau@exemple.test {2A,83}');
  perform essai.attendu('… aucun mot de passe, rien à changer', (select (encrypted_password = '')::text || ' ' || coalesce(raw_user_meta_data ->> 'must_change_password', 'absent') || ' ' || (email_confirmed_at is not null)::text from auth.users where id = u1), 'true absent true');
  perform essai.attendu('… identité « email »', (select provider || ' ' || (identity_data ->> 'email') from auth.identities where user_id = u1), 'email nouveau@exemple.test');
  perform essai.attendu('… affectation par hb_upsert, nom posé par le serveur', (select (data ->> 'role') || ' ' || (data ->> 'userName') from public.hb_assignments where data ->> 'userId' = u1::text and data ->> 'unitId' = 'unite-1'), 'preparateur Camille  Nouveau');
  perform essai.attendu('… lien compte Nextar posé', (select (user_id = u1)::text from public.hb_comptes_nextar where sub = s1::uuid), 'true');
  perform essai.attendu('… journal : création', (select count(*)::text from public.hb_audit where row_id = u1::text and action = 'création'), '1');
  perform essai.attendu('accepter deux fois : refusé', essai.vu(a1, format(accepter, d1, 'observateur', '{}', '{}')), 'ERR P0001 Demande déjà acceptée');
  perform essai.attendu('entrer : ok, avec l''adresse du compte', (essai.vu('service', format(entrer, s1, 'nouveau@exemple.test', null)) = jsonb_build_object('statut', 'ok', 'user_id', u1, 'email', 'nouveau@exemple.test')::text)::text, 'true');
  perform essai.attendu('entrer par le lien même si l''adresse du compte Nextar change', (essai.vu('service', format(entrer, s1, 'autre@exemple.test', null)) like '{"email": "nouveau@exemple.test", "statut": "ok"%')::text, 'true');
  perform essai.attendu('demander avec l''accès : deja_acces', essai.vu('service', format(demander, s1, 'nouveau@exemple.test', null)), '{"statut": "deja_acces"}');

  -- ---------- Compte existant retrouvé par l'adresse ----------
  perform essai.attendu('entrer : compte existant à la même adresse', (essai.vu('service', format(entrer, s2, 'DEJA@exemple.test', null)) like '{"email": "deja@exemple.test", "statut": "ok"%')::text, 'true');
  perform essai.attendu('… lien gardé', (select user_id::text from public.hb_comptes_nextar where sub = s2::uuid), '00000000-0000-0000-0000-0000000000c1');
  perform essai.attendu('… rôle inchangé', (select role from public.hb_profiles where user_id = '00000000-0000-0000-0000-0000000000c1'), 'preparateur');

  -- ---------- Plus tard, puis redemande ----------
  perform essai.attendu('demande 3', essai.vu('service', format(demander, s3, 'trois@exemple.test', 'Trois Fictif')), '{"statut": "demande_envoyee"}');
  select id into d3 from public.hb_demandes_acces where sub = s3::uuid;
  perform essai.attendu('« Plus tard » refusé à l''observateur', essai.vu(b1, format('select public.hb_ignorer_demande(%L)::text', d3)), 'ERR P0001 Réservé aux administrateurs');
  perform essai.attendu('« Plus tard »', essai.vu(a1, format('select public.hb_ignorer_demande(%L)::text', d3)), '');
  perform essai.attendu('… ignorée', (select statut from public.hb_demandes_acces where id = d3), 'ignoree');
  perform essai.attendu('« Plus tard » deux fois : refusé', essai.vu(a1, format('select public.hb_ignorer_demande(%L)::text', d3)), 'ERR P0001 Demande introuvable ou déjà traitée');
  perform essai.attendu('entrer après « Plus tard » : pas de demande en cours', essai.vu('service', format(entrer, s3, 'trois@exemple.test', null)), '{"statut": "pas_acces", "demande_envoyee": false}');
  perform essai.attendu('redemander', essai.vu('service', format(demander, s3, 'trois@exemple.test', null)), '{"statut": "demande_envoyee"}');
  perform essai.attendu('… de nouveau en attente, plus de trace du « Plus tard »', (select statut || ' ' || (traitee_le is null)::text from public.hb_demandes_acces where id = d3), 'en_attente true');
  perform essai.attendu('… nouvelle notification', (select count(*)::text from public.hb_notifications where user_id = a1::uuid and kind = 'acces'), '3');

  -- ---------- Unité inconnue : rien de créé ----------
  perform essai.attendu('demande 4', essai.vu('service', format(demander, s4, 'quatre@exemple.test', 'Quatre Fictif')), '{"statut": "demande_envoyee"}');
  select id into d4 from public.hb_demandes_acces where sub = s4::uuid;
  perform essai.attendu('accepter avec une unité inconnue : refusé', essai.vu(a1, format(accepter, d4, 'observateur', '{unite-404}', '{}')), 'ERR P0001 Unité introuvable : rien n’a été créé');
  perform essai.attendu('… aucun compte créé, demande toujours en attente', (select count(*)::text from auth.users where email = 'quatre@exemple.test') || ' ' || (select statut from public.hb_demandes_acces where id = d4), '0 en_attente');
  perform essai.attendu('accepter en observateur sans unité', (essai.vu(a1, format(accepter, d4, 'observateur', '{}', '{}')) like '{"deja": false, %')::text, 'true');
  perform essai.attendu('… observateur, nom de la demande', (select role || ' ' || full_name from public.hb_profiles where email = 'quatre@exemple.test'), 'observateur Quatre Fictif');

  -- ---------- Demandes invalides ----------
  perform essai.attendu('demander : adresse invalide', essai.vu('service', format(demander, s4, 'pas une adresse', null)), 'ERR P0001 demande');
  perform essai.attendu('demander : autre appli', essai.vu('service', format('select public.hb_compte_nextar_demander(%L, %L, null, ''studio'')::text', gen_random_uuid(), 'cinq@exemple.test')), 'ERR P0001 appli');
end $$;
