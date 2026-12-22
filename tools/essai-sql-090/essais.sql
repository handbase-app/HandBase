-- Essais de supabase/090_acces_suite.sql (lancer.sh), sur le jeu FICTIF de 089, APRÈS 090. Toute erreur arrête.
\set ON_ERROR_STOP 1

-- id d'une personne par son adresse (lu en superutilisateur).
create or replace function essai.p(p_email text) returns text language sql volatile security definer as $$
  select id::text from public.hb_acces_personnes where email = p_email || '@exemple.test' $$;
create or replace function essai.staff(p_nom text) returns text language sql volatile security definer as $$
  select id from public.hb_staffs where nom = p_nom $$;
-- Appel de la clé de service.
create or replace function essai.service(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  set local role service_role;
  begin execute p_sql into v; exception when others then reset role; return 'ERR ' || sqlstate || ' ' || sqlerrm; end;
  reset role;
  return v;
end $$;
-- « refuse » si l'appel est refusé (droit ou contrôle), sinon la valeur.
create or replace function essai.refus(p text, p_sql text) returns text language sql as $$
  select case when v like 'ERR 42501%' then 'refuse' when v like 'ERR %' then v else 'ACCEPTÉ ' || coalesce(v, 'null') end from (select essai.vu(p, p_sql) as v) x $$;
-- Lecture directe (propriétaire) de l'état du moment, dans la même instruction qu'un changement.
create or replace function essai.lu(p_sql text) returns text language plpgsql volatile as $$
declare v text; begin execute p_sql into v; return v; end $$;
grant execute on all functions in schema essai to anon, authenticated, service_role;

-- ---------- Personne sans droit : rien ----------
do $$
declare
  c text; q text;
  v_appels text[] := array[
    'select public.hb_acces_liste()::text', 'select public.hb_acces_fiche(gen_random_uuid())::text', 'select public.hb_acces_journal()::text',
    'select public.hb_acces_verifier(''a@exemple.test'', ''A B.'')::text', 'select public.hb_acces_creer(''a@exemple.test'', ''A B.'')::text',
    'select public.hb_acces_renommer(gen_random_uuid(), ''A B.'')::text', 'select public.hb_acces_annuler(gen_random_uuid())::text',
    'select public.hb_acces_regler(gen_random_uuid(), ''studio'', true)::text', 'select public.hb_staff_poser(null, ''Staff'')::text',
    'select public.hb_staff_role(''s_inconnu1'', gen_random_uuid(), ''responsable'')::text', 'select public.hb_staff_ajouter(''s_inconnu1'', ''a@exemple.test'', ''lecteur'')::text',
    'select public.hb_staff_demander(''s_inconnu1'', ''A'', ''a@exemple.test'', ''lecteur'')::text', 'select public.hb_staff_demande_traiter(gen_random_uuid(), true)::text',
    'select public.hb_acces_appareils(gen_random_uuid())::text', 'select public.hb_acces_deconnecter(gen_random_uuid())::text', 'select public.hb_acces_retablir(gen_random_uuid())::text',
    'select count(*)::text from public.hb_acces_personnes', 'select count(*)::text from public.hb_acces_applis', 'select count(*)::text from public.hb_staffs',
    'select count(*)::text from public.hb_staff_membres', 'select count(*)::text from public.hb_staff_demandes',
    'select public.hb_acces_droits(gen_random_uuid(), ''a@exemple.test'', true, ''studio'')::text', 'select public.hb_acces_registre(''studio'')::text',
    'select public.hb_acces_relier(gen_random_uuid(), gen_random_uuid())::text', 'select public.hb_acces_cible(gen_random_uuid())::text',
    'select public.hb_acces_vue(gen_random_uuid())::text', 'select public.hb_acces_synchroniser()::text', 'select public.hb_acces_noter_journal(''x'', ''x'', ''x'', null)::text'];
begin
  foreach c in array array['tout', 'obs', 'limite', 'vide', null] loop
    foreach q in array v_appels loop
      if essai.refus(c, q) <> 'refuse' then raise exception 'ÉCHEC : % a pu faire « % » : %', coalesce(c, 'anonyme'), q, essai.refus(c, q); end if;
    end loop;
    raise notice 'ok : % : les % actions de la page et du service sont refusées', coalesce(c, 'anonyme'), cardinality(v_appels);
  end loop;
end $$;
select essai.attendu('encadrant : ni administrateur ni responsable', essai.vu('tout', 'select public.hb_acces_moi()::text'), '{"admin": false, "responsable": false}');
select essai.attendu('administrateur : reconnu', essai.vu('admin', 'select public.hb_acces_moi()::text'), '{"admin": true, "responsable": false}');
select essai.attendu('administrateur : ni les tables, ni le service, directement',
  essai.refus('admin', 'select count(*)::text from public.hb_acces_applis') || ' ' || essai.refus('admin', 'select public.hb_acces_registre(''studio'')::text'), 'refuse refuse');

-- ---------- Liste ----------
select essai.attendu('liste : les cinq membres, l''administrateur en tête',
  essai.vu('admin', $q$select string_agg(p ->> 'nom', ',') from jsonb_array_elements(public.hb_acces_liste() -> 'personnes') p$q$),
  'Admin Fictif,Encadrant Club,Encadrant Sans Equipe,Entraineur Nationale,Observateur Club');
select essai.attendu('liste : aucune appli réglée d''avance, sauf l''état vrai de l''appli Nextar',
  essai.vu('admin', $q$select string_agg(distinct k, ',') from jsonb_array_elements(public.hb_acces_liste() -> 'personnes') p, jsonb_object_keys(p -> 'applis') k$q$), 'nextar');
select essai.attendu('liste : rôle et équipes lus dans l''existant (089)',
  essai.vu('admin', $q$select string_agg((p ->> 'nom') || '=' || (p -> 'applis' -> 'nextar' -> 'reglages')::text, ' ; ') from jsonb_array_elements(public.hb_acces_liste() -> 'personnes') p where p ->> 'nom' ~ '^E'$q$),
  'Encadrant Club={"role": "preparateur", "equipes": null} ; Encadrant Sans Equipe={"role": "preparateur", "equipes": null} ; Entraineur Nationale={"role": "preparateur", "equipes": ["N1 Club Fictif"]}');
select essai.attendu('liste : équipes proposées = groupes d''un administrateur, sans la saison',
  essai.vu('admin', $q$select (public.hb_acces_liste() -> 'equipes')::text$q$), '["N1 Club Fictif", "U18 Club Fictif"]');

-- ---------- Jamais réglé : comportement d'avant ----------
insert into public.hb_comptes_nextar (sub, user_id) values ('00000000-0000-0000-0000-00000000c0f1', essai.uid('tout')::uuid), ('00000000-0000-0000-0000-00000000c0a1', essai.uid('admin')::uuid);
select essai.attendu('contrat : inconnu → non réglé', essai.service($q$select public.hb_acces_droits(gen_random_uuid(), 'personne@exemple.test', true, 'studio')::text$q$), '{"regle": false}');
do $$
declare a text;
begin
  foreach a in array array['studio', 'mymove', 'training', 'live', 'partenaires'] loop
    if essai.service(format($q$select (public.hb_acces_droits('00000000-0000-0000-0000-00000000c0f1', 'tout@exemple.test', true, %L) ->> 'regle')$q$, a)) <> 'false' then raise exception 'ÉCHEC : % réglée d''avance', a; end if;
  end loop;
  raise notice 'ok : contrat : un membre jamais réglé → « regle: false » dans les cinq autres applis';
end $$;
select essai.attendu('contrat : l''appli Nextar dit le rôle vrai',
  essai.service($q$select (d ->> 'acces') || ' ' || (d ->> 'role') from (select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0f1', 'tout@exemple.test', true, 'nextar') d) x$q$), 'true preparateur');
select essai.attendu('contrat : administrateur → tout, sans aucun réglage',
  essai.service($q$select (d ->> 'regle') || ' ' || (d ->> 'acces') || ' ' || (d ->> 'niveau') || ' ' || (d ->> 'administrateur') from (select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0a1', null, true, 'studio') d) x$q$), 'true true modifier true');
select essai.attendu('registre de Studio : seulement l''administrateur au départ',
  essai.service($q$select string_agg(p ->> 'nom', ',') from jsonb_array_elements(public.hb_acces_registre('studio') -> 'personnes') p$q$), 'Admin Fictif');

-- ---------- Régler Studio ----------
select essai.attendu('studio ouvert en « regarder », équipes nettoyées',
  essai.vu('admin', format($q$select (public.hb_acces_regler(%L, 'studio', true, '{"niveau":"regarder","equipes":["U18 Club Fictif 2026-2027","U18  Club Fictif",""],"intrus":"x"}') -> 'applis' -> 'studio' -> 'reglages')::text$q$, essai.p('tout'))),
  '{"calque": true, "niveau": "regarder", "equipes": ["U18  Club Fictif"]}');
select essai.attendu('studio : modifier un seul réglage garde les autres',
  essai.vu('admin', format($q$select (public.hb_acces_regler(%L, 'studio', true, '{"niveau":"modifier"}') -> 'applis' -> 'studio' -> 'reglages')::text$q$, essai.p('tout'))),
  '{"calque": true, "niveau": "modifier", "equipes": ["U18  Club Fictif"]}');
select essai.attendu('studio coupé : « acces: false »',
  essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'studio', false) -> 'applis' -> 'studio' ->> 'ouvert'$q$, essai.p('tout'))) || ' ' ||
  essai.service($q$select (d ->> 'regle') || ' ' || (d ->> 'acces') || ' ' || coalesce(d ->> 'niveau', '-') from (select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0f1', null, true, 'studio') d) x$q$), 'false true false -');
select essai.attendu('studio rouvert : ses réglages sont retrouvés',
  essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'studio', true) -> 'applis' -> 'studio' -> 'reglages' ->> 'niveau'$q$, essai.p('tout'))), 'modifier');
select essai.attendu('réglage inconnu refusé',
  left(essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'studio', true, '{"niveau":"tout"}')::text$q$, essai.p('tout'))), 24), 'ERR P0001 Niveau inconnu');
select essai.attendu('appli inconnue refusée',
  left(essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'autre', true)::text$q$, essai.p('tout'))), 23), 'ERR P0001 Appli inconnu');

-- ---------- Administrateurs : jamais enfermés dehors ----------
do $$
declare a text; v text;
begin
  foreach a in array array['nextar', 'studio', 'mymove', 'training', 'live', 'partenaires'] loop
    v := essai.vu('admin', format('select public.hb_acces_regler(%L, %L, false)::text', essai.p('admin'), a));
    if v not like 'ERR P0001 Un administrateur du club garde%' then raise exception 'ÉCHEC : administrateur coupé de % : %', a, v; end if;
  end loop;
  raise notice 'ok : un administrateur ne peut couper aucune de ses six applis';
end $$;
do $$
declare v text := 'ACCEPTÉ';
begin
  -- Par une fonction du serveur (propriétaire), auth.uid() = l'administrateur lui-même.
  perform set_config('test.uid', essai.uid('admin'), true);
  begin
    update public.hb_profiles set role = 'observateur' where user_id = essai.uid('admin')::uuid;
  exception when others then v := sqlerrm; end;
  if v not like 'Il faut toujours au moins un administrateur' then raise exception 'ÉCHEC : dernier administrateur retiré : %', v; end if;
  v := 'ACCEPTÉ';
  begin
    delete from public.hb_profiles where user_id = essai.uid('admin')::uuid;
  exception when others then v := sqlerrm; end;
  perform set_config('test.uid', '', true);
  if v not like 'Il faut toujours au moins un administrateur' then raise exception 'ÉCHEC : dernier administrateur supprimé : %', v; end if;
  raise notice 'ok : le dernier administrateur ne peut être ni retiré ni supprimé par un compte connecté';
end $$;

-- ---------- L'appli Nextar : couper et rouvrir ----------
select essai.attendu('avant coupure : l''observateur lit des joueurs', (essai.vu('obs', 'select count(*)::text from public.hb_players')::int > 0)::text, 'true');
select essai.attendu('appli Nextar coupée', essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'nextar', false) -> 'applis' -> 'nextar' ->> 'ouvert'$q$, essai.p('obs'))), 'false');
select essai.attendu('coupé : ne lit plus rien, son compte et ses affectations restent',
  essai.vu('obs', 'select count(*)::text from public.hb_players') || ' ' || (select count(*) from auth.users where id = essai.uid('obs')::uuid) || ' ' ||
  (select count(*) from public.hb_assignments where not deleted and data ->> 'userId' = essai.uid('obs')), '0 1 1');
select essai.attendu('rouvert : ancien rôle retrouvé, il relit ses joueurs',
  essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'nextar', true) -> 'applis' -> 'nextar' -> 'reglages' ->> 'role'$q$, essai.p('obs'))) || ' ' ||
  (essai.vu('obs', 'select count(*)::text from public.hb_players')::int > 0)::text, 'observateur true');
select essai.attendu('jamais administrateur depuis la page',
  left(essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'nextar', true, '{"role":"admin"}')::text$q$, essai.p('obs'))), 22), 'ERR P0001 Rôle inconnu');

-- ---------- Créer ----------
select essai.attendu('créer : adresse déjà connue annoncée', (essai.vu('admin', $q$select public.hb_acces_verifier('Tout@Exemple.test', 'Autre N.') ? 'existe'$q$))::text, 'true');
select essai.attendu('créer : un nom ne sert qu''une fois', left(essai.vu('admin', $q$select public.hb_acces_verifier('neuf@exemple.test', 'encadrant club')::text$q$), 32), 'ERR P0001 Ce nom est déjà pris :');
select essai.attendu('créer : adresse à vérifier', left(essai.vu('admin', $q$select public.hb_acces_verifier('neuf', 'Neuf N.')::text$q$), 27), 'ERR P0001 Adresse e-mail à ');
do $$ begin perform essai.vu('admin', $q$select public.hb_acces_creer(' Neuf@Exemple.test', ' Neuf   N. ')::text$q$); end $$;
select essai.attendu('créer : fiche sans aucun droit',
  essai.vu('admin', format($q$select (f ->> 'nom') || '|' || (f ->> 'email') || '|' || (f -> 'applis' -> 'nextar' ->> 'ouvert') || '|' || coalesce(f ->> 'vue_le', 'jamais') || '|' || (f ->> 'cree_par') from (select public.hb_acces_fiche(%L) f) x$q$, essai.p('neuf'))),
  'Neuf N.|neuf@exemple.test|false|jamais|Admin Fictif');
select essai.attendu('ouvrir l''appli Nextar sans compte relié : refusé clairement',
  essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'nextar', true)::text$q$, essai.p('neuf'))), 'ERR P0001 Son compte Nextar n’est pas encore relié');
select essai.service(format($q$select public.hb_acces_relier(%L, '00000000-0000-0000-0000-00000000c0e9')::text$q$, essai.p('neuf')));
select essai.attendu('relier : un compte Nextar n''est qu''à une personne',
  left(essai.service(format($q$select public.hb_acces_relier(%L, '00000000-0000-0000-0000-00000000c0e9')::text$q$, essai.p('obs'))), 40), 'ERR P0001 Ce compte Nextar est déjà celu');
select essai.attendu('ouvrir l''appli Nextar pour une seule équipe',
  essai.vu('admin', format($q$select (public.hb_acces_regler(%L, 'nextar', true, '{"role":"observateur","equipes":["U18 Club Fictif"]}') -> 'applis' -> 'nextar')::text$q$, essai.p('neuf'))),
  '{"ouvert": true, "reglages": {"role": "observateur", "equipes": ["U18 Club Fictif"]}}');
select essai.attendu('la personne ne lit que cette équipe (089)',
  essai.vu((select user_id::text from public.hb_acces_personnes where email = 'neuf@exemple.test'), $q$select string_agg(id, ',' order by id) from public.hb_players$q$), 'j-d,j-p1,j-u1,j-u2,j-u3');
select essai.attendu('reliée au même compte Nextar (087)', (select l.sub::text from public.hb_comptes_nextar l join public.hb_acces_personnes a on a.user_id = l.user_id where a.email = 'neuf@exemple.test'), '00000000-0000-0000-0000-00000000c0e9');
select essai.attendu('annuler une création après ouverture : refusé', left(essai.vu('admin', format('select public.hb_acces_annuler(%L)::text', essai.p('neuf'))), 24), 'ERR P0001 Cette personne');
do $$ begin perform essai.vu('admin', $q$select public.hb_acces_creer('erreur@exemple.test', 'Erreur D.')::text$q$); end $$;
select essai.attendu('annuler une création toute neuve', essai.vu('admin', format('select public.hb_acces_annuler(%L)::text', essai.p('erreur'))) || coalesce(essai.p('erreur'), 'partie'), 'partie');

-- ---------- Un compte = un nom ----------
select essai.attendu('renommer : le nom suit dans l''appli',
  essai.vu('admin', format($q$select public.hb_acces_renommer(%L, 'Obs V.', 'Analyste') ->> 'nom'$q$, essai.p('obs'))) || ' ' || essai.lu($q$select full_name from public.hb_profiles where user_id = essai.uid('obs')::uuid$q$), 'Obs V. Obs V.');
select essai.attendu('renommer : adresse, rôle gardés', (select email || ' ' || role from public.hb_profiles where user_id = essai.uid('obs')::uuid), 'obs@exemple.test observateur');
select essai.attendu('renommer depuis Réglages → Utilisateurs : la page suit',
  coalesce(essai.vu('admin', format($q$select public.hb_update_member(p_user => %L, p_full_name => 'Observateur Club')::text$q$, essai.uid('obs'))), '') || essai.vu('admin', format($q$select public.hb_acces_fiche(%L) ->> 'nom'$q$, essai.p('obs'))), 'Observateur Club');
select essai.attendu('renommer : un nom pris est refusé', left(essai.vu('admin', format($q$select public.hb_acces_renommer(%L, 'Neuf n.')::text$q$, essai.p('obs'))), 32), 'ERR P0001 Ce nom est déjà pris :');

-- ---------- Staffs et responsable ----------
do $$ begin
  perform essai.vu('admin', $q$select public.hb_staff_poser(null, 'Staff U18', array['U18 Club Fictif'])$q$);
  perform essai.vu('admin', $q$select public.hb_staff_poser(null, 'Staff N1', array['N1 Club Fictif'])$q$);
  perform essai.vu('admin', format($q$select public.hb_staff_role(%L, %L, 'responsable')$q$, essai.staff('Staff U18'), essai.p('tout')));
  perform essai.vu('admin', format($q$select public.hb_staff_role(%L, %L, 'responsable')$q$, essai.staff('Staff N1'), essai.p('limite')));
end $$;
select essai.attendu('identifiant de staff à la forme de Studio', (select bool_and(id ~ '^s_[A-Za-z0-9]{6,40}$')::text from public.hb_staffs), 'true');
select essai.attendu('responsable reconnu', essai.vu('tout', 'select public.hb_acces_moi()::text'), '{"admin": false, "responsable": true}');
select essai.attendu('responsable : la liste du club reste fermée', essai.refus('tout', 'select public.hb_acces_liste()::text'), 'refuse');
select essai.attendu('responsable : ne voit que son staff', essai.vu('tout', $q$select string_agg(s ->> 'nom', ',') from jsonb_array_elements(public.hb_staff_mes()) s$q$), 'Staff U18');
select essai.attendu('un simple membre ne voit aucun staff', essai.vu('obs', 'select public.hb_staff_mes()::text'), '[]');
select essai.attendu('responsable : ajoute une personne qui existe', essai.vu('tout', format($q$select public.hb_staff_ajouter(%L, 'OBS@exemple.test', 'sequenceur') ->> 'statut'$q$, essai.staff('Staff U18'))), 'ajoute');
select essai.attendu('… sans lui ouvrir Studio', essai.vu('tout', $q$select string_agg((m ->> 'nom') || ':' || (m ->> 'studio'), ',') from jsonb_array_elements(public.hb_staff_mes() -> 0 -> 'membres') m$q$), 'Encadrant Club:ouvert,Observateur Club:jamais');
select essai.attendu('responsable : aucune adresse ne sort', (essai.vu('tout', 'select public.hb_staff_mes()::text') like '%@%')::text, 'false');
select essai.attendu('personne inconnue : rien n''est créé', essai.vu('tout', format($q$select public.hb_staff_ajouter(%L, 'inconnu@exemple.test', 'lecteur')::text$q$, essai.staff('Staff U18'))) || coalesce(essai.p('inconnu'), ''), '{"statut": "inconnu"}');
select essai.attendu('responsable : pas dans un autre staff (ajouter)', essai.refus('tout', format($q$select public.hb_staff_ajouter(%L, 'obs@exemple.test', 'lecteur')::text$q$, essai.staff('Staff N1'))), 'refuse');
select essai.attendu('responsable : pas dans un autre staff (demander)', essai.refus('tout', format($q$select public.hb_staff_demander(%L, 'X', 'x@exemple.test', 'lecteur')::text$q$, essai.staff('Staff N1'))), 'refuse');
select essai.attendu('responsable : pas dans un autre staff (rôle)', essai.refus('tout', format($q$select public.hb_staff_role(%L, %L, 'lecteur')::text$q$, essai.staff('Staff N1'), essai.p('limite'))), 'refuse');
select essai.attendu('responsable : ne nomme pas un responsable', essai.refus('tout', format($q$select public.hb_staff_role(%L, %L, 'responsable')::text$q$, essai.staff('Staff U18'), essai.p('obs'))) || ' ' ||
  essai.refus('tout', format($q$select public.hb_staff_ajouter(%L, 'vide@exemple.test', 'responsable')::text$q$, essai.staff('Staff U18'))), 'refuse refuse');
select essai.attendu('responsable : ne se touche pas lui-même', essai.refus('tout', format($q$select public.hb_staff_role(%L, %L, null)::text$q$, essai.staff('Staff U18'), essai.p('tout'))), 'refuse');
select essai.attendu('responsable : ne s''ouvre aucune appli', essai.refus('tout', format($q$select public.hb_acces_regler(%L, 'partenaires', true)::text$q$, essai.p('tout'))), 'refuse');
select essai.attendu('responsable : ne change pas les équipes de son staff', essai.refus('tout', format($q$select public.hb_staff_poser(%L, 'Staff U18', array['N1 Club Fictif'])::text$q$, essai.staff('Staff U18'))), 'refuse');
select essai.attendu('responsable : une personne hors du staff ne passe pas par son identifiant',
  essai.vu('tout', format($q$select public.hb_staff_role(%L, %L, 'lecteur')::text$q$, essai.staff('Staff U18'), essai.p('vide'))), 'ERR P0001 Cette personne n’est pas dans ton staff');
select essai.attendu('séquenceur : ne peut rien régler', essai.refus('obs', format($q$select public.hb_staff_role(%L, %L, 'responsable')::text$q$, essai.staff('Staff U18'), essai.p('obs'))), 'refuse');
select essai.attendu('responsable : change séquenceur en lecteur, puis retire',
  coalesce(essai.vu('tout', format($q$select public.hb_staff_role(%L, %L, 'lecteur')::text$q$, essai.staff('Staff U18'), essai.p('obs'))), '') || essai.lu($q$select role from public.hb_staff_membres where personne_id = essai.p('obs')::uuid$q$) ||
  coalesce(essai.vu('tout', format($q$select public.hb_staff_role(%L, %L, null)::text$q$, essai.staff('Staff U18'), essai.p('obs'))), ''), 'lecteur');
select essai.attendu('retiré du staff, son compte reste', (select count(*) from public.hb_staff_membres where personne_id = essai.p('obs')::uuid)::text || (essai.p('obs') is not null)::text, '0true');

-- ---------- Demande d'un responsable ----------
select essai.attendu('demande posée', (essai.vu('tout', format($q$select public.hb_staff_demander(%L, 'Ici N.', 'ici@exemple.test', 'sequenceur')::text$q$, essai.staff('Staff U18'))) ~ '^[0-9a-f-]{36}$')::text, 'true');
select essai.attendu('demande vue par l''administrateur', essai.vu('admin', $q$select (d ->> 'nom') || ' ' || (d ->> 'staff') || ' ' || (d ->> 'par') from jsonb_array_elements(public.hb_acces_liste() -> 'demandes') d$q$), 'Ici N. Staff U18 Encadrant Club');
select essai.attendu('accepter avant d''avoir créé le compte : refusé', essai.vu('admin', $q$select public.hb_staff_demande_traiter((public.hb_acces_liste() -> 'demandes' -> 0 ->> 'id')::uuid, true)::text$q$), 'ERR P0001 Crée d’abord son compte');
do $$ begin perform essai.vu('admin', $q$select public.hb_acces_creer('ici@exemple.test', 'Ici N.')::text$q$); end $$;
select essai.attendu('compte créé, demande acceptée : dans le staff', coalesce(essai.vu('admin', $q$select public.hb_staff_demande_traiter((public.hb_acces_liste() -> 'demandes' -> 0 ->> 'id')::uuid, true)::text$q$), '') ||
  essai.lu($q$select role from public.hb_staff_membres where personne_id = essai.p('ici')::uuid$q$) || essai.lu($q$select count(*)::text from public.hb_staff_demandes where statut = 'en_attente'$q$), 'sequenceur0');

-- ---------- Contrat : lien par l'adresse ----------
do $$ begin perform essai.vu('admin', format($q$select public.hb_acces_regler(%L, 'training', true, '{"equipes":["U18 Club Fictif"]}')::text$q$, essai.p('ici'))); end $$;
select essai.attendu('adresse connue mais boîte mail non prouvée : pas d''ouverture', essai.service($q$select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0b7', 'ici@exemple.test', false, 'training')::text$q$), '{"acces": false, "regle": true, "raison": "preuve_requise"}');
select essai.attendu('boîte mail prouvée : relié et ouvert', essai.service($q$select (d ->> 'acces') || ' ' || (d -> 'equipes')::text from (select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0b7', 'ici@exemple.test', true, 'training') d) x$q$), 'true ["U18 Club Fictif"]');
select essai.attendu('… et sa 1re connexion est notée', (select (vue_le is not null)::text || ' ' || sub::text from public.hb_acces_personnes where email = 'ici@exemple.test'), 'true 00000000-0000-0000-0000-00000000c0b7');
select essai.attendu('un autre compte à la même adresse n''hérite de rien', essai.service($q$select public.hb_acces_droits('00000000-0000-0000-0000-00000000c0b8', 'ici@exemple.test', true, 'training')::text$q$), '{"regle": false}');
select essai.attendu('registre : aucune adresse e-mail', (essai.service($q$select public.hb_acces_registre('training')::text$q$) like '%@%')::text, 'false');
select essai.attendu('registre : staffs et clé attendue du responsable',
  essai.service($q$select (p -> 'cle' ->> 'exigee') || ' ' || (p -> 'staffs' -> 0 ->> 'role') from jsonb_array_elements(public.hb_acces_registre('studio') -> 'personnes') p where p ->> 'nom' = 'Encadrant Club'$q$), 'true responsable');

-- ---------- Appareils ----------
insert into auth.sessions (id, user_id, user_agent, updated_at) values
  ('00000000-0000-0000-0000-0000000005a1', essai.uid('admin')::uuid, 'Ici', now()), ('00000000-0000-0000-0000-0000000005a2', essai.uid('admin')::uuid, 'Autre', now()),
  ('00000000-0000-0000-0000-0000000005b1', essai.uid('obs')::uuid, 'Un', now()), ('00000000-0000-0000-0000-0000000005b2', essai.uid('obs')::uuid, 'Deux', now());
do $$
declare v text;
begin
  perform set_config('test.session', '00000000-0000-0000-0000-0000000005a1', true);
  v := essai.vu('admin', format('select public.hb_acces_deconnecter(%L, ''00000000-0000-0000-0000-0000000005b1'')::text', essai.p('obs')));
  perform essai.attendu('déconnecter un appareil', v || essai.lu($q$select count(*)::text from auth.sessions where user_id = essai.uid('obs')::uuid$q$), '11');
  v := essai.vu('admin', format('select public.hb_acces_deconnecter(%L)::text', essai.p('obs')));
  perform essai.attendu('déconnecter tous ses appareils', v || essai.lu($q$select count(*)::text from auth.sessions where user_id = essai.uid('obs')::uuid$q$), '10');
  v := essai.vu('admin', format('select public.hb_acces_deconnecter(%L)::text', essai.p('admin')));
  perform essai.attendu('soi-même : l''appareil d''où l''on agit reste connecté', v || (select string_agg(user_agent, ',') from auth.sessions where user_id = essai.uid('admin')::uuid), '1Ici');
end $$;

insert into auth.sessions (user_id, user_agent) values (essai.uid('obs')::uuid, 'Perdu');
select essai.attendu('rétablir : appareils déconnectés, applis et rôle gardés',
  coalesce(essai.vu('admin', format('select public.hb_acces_retablir(%L)::text', essai.p('obs'))), '') || essai.lu($q$select (select count(*) from auth.sessions where user_id = essai.uid('obs')::uuid) || (select role from public.hb_profiles where user_id = essai.uid('obs')::uuid)$q$), '0observateur');
select essai.attendu('rétablir un administrateur : refusé', left(essai.vu('admin', format('select public.hb_acces_retablir(%L)::text', essai.p('admin'))), 26), 'ERR P0001 L’accès d’un adm');

-- ---------- Journal ----------
select essai.attendu('journal : qui, quoi, avant et après', essai.vu('admin', format($q$select (j ->> 'qui') || ' ' || (j ->> 'action') from jsonb_array_elements(public.hb_acces_journal(%L)) j where j ->> 'action' like 'studio%%' limit 1$q$, essai.p('tout'))), 'Admin Fictif studio : ouvert');
select essai.attendu('journal : l''action d''un responsable porte son nom', (select count(*) > 0 from public.hb_audit where table_name = 'acces' and action = 'staff' and user_name = 'Encadrant Club')::text, 'true');
