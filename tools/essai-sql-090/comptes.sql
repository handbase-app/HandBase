-- Essais de supabase/091_comptes_gestion.sql (lancer.sh) : la clé, puis chaque action. Comptes fictifs (exemple.test).
\set ON_ERROR_STOP 1
insert into public.hb_comptes_gestion_cles (empreinte, note) values (encode(sha256(convert_to('cle-d-essai-de-plus-de-trente-deux-signes', 'UTF8')), 'hex'), 'essai');
create or replace function essai.gestion(p_action text, p jsonb, p_cle text default 'cle-d-essai-de-plus-de-trente-deux-signes') returns jsonb
language plpgsql as $$
declare v text := essai.vu(null, format('select public.hb_comptes_gestion(%L, %L, %L)::text', p_cle, p_action, p));
begin return case when v like 'ERR%' then to_jsonb(v) else v::jsonb end; end $$;
create or replace function essai.compte(p_email text) returns text language sql volatile security definer as $$ select id::text from auth.users where email = p_email || '@exemple.test' $$;

select essai.attendu('mauvaise clé, clé courte, clé vide : refusé', essai.gestion('etat', '{}', 'une-autre-cle-d-essai-de-plus-de-32-signes')::text || essai.gestion('etat', '{}', 'court')::text || essai.gestion('etat', '{}', '')::text, '"ERR 42501 refuse""ERR 42501 refuse""ERR 42501 refuse"');
select essai.attendu('un compte connecté n''y a pas droit, même avec la clé', left(essai.vu('admin', $q$select public.hb_comptes_gestion('cle-d-essai-de-plus-de-trente-deux-signes', 'etat', '{}')::text$q$), 9), 'ERR 42501');
select essai.attendu('les empreintes ne se lisent pas', left(essai.vu(null, 'select count(*)::text from public.hb_comptes_gestion_cles'), 9) || left(essai.vu('admin', 'select count(*)::text from public.hb_comptes_gestion_cles'), 9), 'ERR 42501ERR 42501');
select essai.attendu('ouvrir : compte neuf', essai.gestion('ouvrir', '{"email":" Compte@Exemple.test ","nom":"Compte E."}') ->> 'neuf', 'true');
select essai.attendu('ouvrir : aucun mot de passe utilisable, aucune colonne texte à NULL',
  (select (encrypted_password = '')::text || (confirmation_token = '' and recovery_token = '' and email_change = '')::text || (raw_user_meta_data ->> 'full_name') from auth.users where email = 'compte@exemple.test'), 'truetrueCompte E.');
select essai.attendu('ouvrir : aucun rôle dans l''appli de cette base', coalesce((select role from public.hb_profiles where user_id = essai.compte('compte')::uuid), 'aucun'), 'aucun');
select essai.attendu('ouvrir deux fois : le même compte, inchangé', (select (r ->> 'neuf') || ((r ->> 'sub') = essai.compte('compte'))::text || (select raw_user_meta_data ->> 'full_name' from auth.users where email = 'compte@exemple.test') from (select essai.gestion('ouvrir', '{"email":"compte@exemple.test","nom":"Autre"}') r) x), 'falsetrueCompte E.');
select essai.attendu('ouvrir : adresse illisible', essai.gestion('ouvrir', '{"email":"compte","nom":"X"}')::text, '"ERR P0001 demande"');
insert into auth.sessions (id, user_id, user_agent, refreshed_at) values ('00000000-0000-0000-0000-0000000006a1', essai.compte('compte')::uuid, 'Téléphone', now() at time zone 'UTC'), ('00000000-0000-0000-0000-0000000006a2', essai.compte('compte')::uuid, 'Ordinateur', (now() - interval '1 day') at time zone 'UTC');
insert into auth.mfa_amr_claims (session_id, created_at, updated_at, authentication_method) values ('00000000-0000-0000-0000-0000000006a1', now(), now(), 'otp');
insert into auth.webauthn_credentials (user_id, friendly_name) values (essai.compte('compte')::uuid, 'Téléphone');
select essai.attendu('état : façon, clés, appareils (le plus récent d''abord)',
  (select (e ->> 'derniere') || ' ' || jsonb_array_length(e -> 'cles') || ' ' || (e -> 'appareils' -> 0 ->> 'agent') || ' ' || jsonb_array_length(e -> 'appareils') || ' ' || (e -> 'fournisseurs')::text from (select essai.gestion('etat', jsonb_build_object('sub', essai.compte('compte'))) e) x), 'code 1 Téléphone 2 ["email"]');
select essai.attendu('un appareil d''un autre compte n''est pas touché', essai.gestion('deconnecter', jsonb_build_object('sub', essai.compte('tout'), 'session', '00000000-0000-0000-0000-0000000006a1')) ->> 'appareils', '0');
select essai.attendu('déconnecter un appareil', essai.gestion('deconnecter', jsonb_build_object('sub', essai.compte('compte'), 'session', '00000000-0000-0000-0000-0000000006a2')) ->> 'appareils', '1');
select essai.attendu('nommer', (essai.gestion('nommer', jsonb_build_object('sub', essai.compte('compte'), 'nom', 'Pseudo')) ->> 'existe') || essai.lu($q$select raw_user_meta_data ->> 'full_name' from auth.users where email = 'compte@exemple.test'$q$), 'truePseudo');
select essai.attendu('annuler : refusé, il a des appareils', essai.gestion('annuler', jsonb_build_object('sub', essai.compte('compte'))) ->> 'annule', 'false');
select essai.attendu('rétablir : clés et appareils retirés, compte gardé', (essai.gestion('retablir', jsonb_build_object('sub', essai.compte('compte'))) ->> 'appareils') || essai.lu('select count(*)::text from auth.webauthn_credentials') || essai.lu($q$select count(*)::text from auth.sessions where user_id = essai.compte('compte')::uuid$q$) || (essai.compte('compte') is not null)::text, '100true');
select essai.attendu('annuler : compte ouvert d''ici, jamais utilisé', (essai.gestion('annuler', jsonb_build_object('sub', essai.compte('compte'))) ->> 'annule') || coalesce(essai.compte('compte'), ' parti'), 'true parti');
select essai.attendu('annuler : jamais un autre compte', (essai.gestion('annuler', jsonb_build_object('sub', essai.compte('vide'))) ->> 'annule') || (essai.compte('vide') is not null)::text, 'falsetrue');
select essai.attendu('administrateur de la base : ni rétabli, ni tout déconnecté, ni renommé',
  essai.gestion('retablir', jsonb_build_object('sub', essai.compte('admin')))::text || essai.gestion('deconnecter', jsonb_build_object('sub', essai.compte('admin')))::text || essai.gestion('nommer', jsonb_build_object('sub', essai.compte('admin'), 'nom', 'X'))::text,
  '"ERR P0001 administrateur""ERR P0001 administrateur""ERR P0001 demande"');
select essai.attendu('identifiant illisible ou inconnu', essai.gestion('etat', '{"sub":"n''importe quoi"}')::text || essai.gestion('etat', '{}')::text, '{"existe": false}{"existe": false}');
select essai.attendu('action inconnue', essai.gestion('role', jsonb_build_object('sub', essai.compte('tout')))::text, '"ERR P0001 action"');
