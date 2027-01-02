-- Essais de supabase/088_compte_nextar_preuve.sql (lancer.sh). Comptes FICTIFS (exemple.test). Pour chaque cas : une
-- session de l'appli Nextar (connexion à la porte, méthode amr) puis la session de l'appli hand (échange du code, T) ; la
-- preuve est demandée avec le jeton de cette dernière (test.uid, test.session).
\set ON_ERROR_STOP 1
create schema if not exists essai;
create or replace function essai.preuve(p_uid uuid, p_session uuid) returns text language plpgsql as $$
declare v jsonb;
begin
  perform set_config('test.uid', coalesce(p_uid::text, ''), true);
  perform set_config('test.session', coalesce(p_session::text, ''), true);
  if p_uid is null then set local role anon; else set local role authenticated; end if;
  begin
    v := public.hb_compte_preuve();
  exception when others then
    reset role;
    return 'ERR ' || sqlstate;
  end;
  reset role;
  if v ? 'sub' and (v ->> 'sub')::uuid is distinct from p_uid then return 'ERR sub'; end if;
  return v ->> 'preuve';
end $$;
create or replace function essai.attendu(p_quoi text, p_vu text, p_attendu text) returns void language plpgsql as $$
begin
  if p_vu is distinct from p_attendu then raise exception 'ÉCHEC % : % au lieu de %', p_quoi, p_vu, p_attendu; end if;
  raise notice 'ok : %', p_quoi;
end $$;
grant usage on schema essai to anon, authenticated;
grant execute on all functions in schema essai to anon, authenticated;

-- Une connexion à l'appli Nextar (session sans appli) avec la méthode m, il y a `il_y_a` ; puis l'échange du code
-- (session de l'appli hand) maintenant. Renvoie l'id de la session de l'appli hand.
create or replace function essai.parcours(p_uid uuid, p_methode text, p_il_y_a interval, p_expiree boolean default false) returns uuid
language plpgsql as $$
declare s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
begin
  insert into auth.sessions (id, user_id, created_at, not_after) values (s1, p_uid, now() - p_il_y_a, case when p_expiree then now() - interval '1 minute' end);
  insert into auth.mfa_amr_claims (session_id, created_at, updated_at, authentication_method) values (s1, now() - p_il_y_a, now() - p_il_y_a, p_methode);
  insert into auth.sessions (id, user_id, created_at, oauth_client_id) values (s2, p_uid, now(), '0b7e4c1a-2f3d-4e5f-8a9b-0c1d2e3f4a5b');
  insert into auth.mfa_amr_claims (session_id, created_at, updated_at, authentication_method) values (s2, now(), now(), 'oauth_provider/authorization_code');
  return s2;
end $$;

insert into auth.users (id, email) values
  ('a0000000-0000-4000-8000-000000000001', 'google@exemple.test'),
  ('a0000000-0000-4000-8000-000000000002', 'code@exemple.test'),
  ('a0000000-0000-4000-8000-000000000003', 'mdp@exemple.test'),
  ('a0000000-0000-4000-8000-000000000004', 'admin@exemple.test'),
  ('a0000000-0000-4000-8000-000000000005', 'autre-google@exemple.test'),
  ('a0000000-0000-4000-8000-000000000006', 'lien@exemple.test'),
  ('a0000000-0000-4000-8000-000000000007', 'melange@exemple.test'),
  ('a0000000-0000-4000-8000-000000000008', 'expire@exemple.test');
-- Identités : google (adresse vérifiée par Google) pour 1 et 7 ; pour 5, google à une AUTRE adresse ; « email » partout
-- avec email_verified (ce que pose un administrateur : ne prouve rien).
insert into auth.identities (user_id, provider, provider_id, identity_data) values
  ('a0000000-0000-4000-8000-000000000001', 'google', 'g1', '{"email": "Google@Exemple.test", "email_verified": true}'),
  ('a0000000-0000-4000-8000-000000000005', 'google', 'g5', '{"email": "pas-la-meme@exemple.test", "email_verified": true}'),
  ('a0000000-0000-4000-8000-000000000007', 'google', 'g7', '{"email": "melange@exemple.test", "email_verified": true}');
insert into auth.identities (user_id, provider, provider_id, identity_data)
  select id, 'email', id::text, jsonb_build_object('email', email, 'email_verified', true) from auth.users;
-- 4 = un administrateur de hand-démo (rôle sans effet sur la règle : seule compte la façon de se connecter).
update auth.users set raw_app_meta_data = '{"role_essai": "admin"}' where id = 'a0000000-0000-4000-8000-000000000004';

select essai.attendu('Google à la même adresse : google',
  essai.preuve('a0000000-0000-4000-8000-000000000001', essai.parcours('a0000000-0000-4000-8000-000000000001', 'oauth', '2 minutes')), 'google');
select essai.attendu('code reçu par e-mail (otp) : code',
  essai.preuve('a0000000-0000-4000-8000-000000000002', essai.parcours('a0000000-0000-4000-8000-000000000002', 'otp', '1 minute')), 'code');
select essai.attendu('lien reçu par e-mail (magiclink) : code',
  essai.preuve('a0000000-0000-4000-8000-000000000006', essai.parcours('a0000000-0000-4000-8000-000000000006', 'magiclink', '1 minute')), 'code');
select essai.attendu('mot de passe : refusé (mot_de_passe)',
  essai.preuve('a0000000-0000-4000-8000-000000000003', essai.parcours('a0000000-0000-4000-8000-000000000003', 'password', '1 minute')), 'mot_de_passe');
select essai.attendu('administrateur avec mot de passe : refusé (mot_de_passe)',
  essai.preuve('a0000000-0000-4000-8000-000000000004', essai.parcours('a0000000-0000-4000-8000-000000000004', 'password', '1 minute')), 'mot_de_passe');
select essai.attendu('oauth sans identité google à cette adresse : autre',
  essai.preuve('a0000000-0000-4000-8000-000000000005', essai.parcours('a0000000-0000-4000-8000-000000000005', 'oauth', '1 minute')), 'autre');

-- 7 : Google il y a 3 jours sur un appareil, puis mot de passe il y a 1 minute : la dernière connexion décide.
select essai.parcours('a0000000-0000-4000-8000-000000000007', 'oauth', '3 days') is not null;
select essai.attendu('vieux Google puis mot de passe juste avant la porte : mot_de_passe',
  essai.preuve('a0000000-0000-4000-8000-000000000007', essai.parcours('a0000000-0000-4000-8000-000000000007', 'password', '1 minute')), 'mot_de_passe');
-- Une connexion APRÈS l'échange du code ne compte pas : Google ouvert maintenant + 1 s, après T.
do $$
declare s uuid := gen_random_uuid(); t uuid;
begin
  t := essai.parcours('a0000000-0000-4000-8000-000000000003', 'password', '30 seconds');
  insert into auth.sessions (id, user_id, created_at) values (s, 'a0000000-0000-4000-8000-000000000003', now() + interval '1 second');
  insert into auth.mfa_amr_claims (session_id, created_at, updated_at, authentication_method) values (s, now() + interval '1 second', now() + interval '1 second', 'otp');
  perform essai.attendu('code reçu APRÈS l''échange du code : ne compte pas', essai.preuve('a0000000-0000-4000-8000-000000000003', t), 'mot_de_passe');
end $$;
-- Session de la porte expirée : ignorée (8 n'a que celle-là).
select essai.attendu('connexion à la porte expirée : aucune',
  essai.preuve('a0000000-0000-4000-8000-000000000008', essai.parcours('a0000000-0000-4000-8000-000000000008', 'otp', '1 minute', true)), 'aucune');

-- Jeton sans session, session d'un AUTRE compte, session sans appli (jeton de l'appli Nextar elle-même) : aucune.
select essai.attendu('jeton sans session_id : aucune', essai.preuve('a0000000-0000-4000-8000-000000000002', null), 'aucune');
select essai.attendu('session d''un autre compte : aucune',
  essai.preuve('a0000000-0000-4000-8000-000000000003', essai.parcours('a0000000-0000-4000-8000-000000000002', 'otp', '1 minute')), 'aucune');
select essai.attendu('jeton de l''appli Nextar elle-même (pas d''appli) : aucune',
  essai.preuve('a0000000-0000-4000-8000-000000000002', (select session_id from auth.mfa_amr_claims where authentication_method = 'otp' order by created_at limit 1)), 'aucune');
select essai.attendu('anonyme : refusé', left(essai.preuve(null, null), 9), 'ERR 42501');
