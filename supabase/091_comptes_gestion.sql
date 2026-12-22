-- =====================================================================================================================
-- 091 — GÉRER LES COMPTES NEXTAR depuis la page « Accès » (22/12, maquette 80, section 8). À poser, comme 088, sur la base
-- qui porte le SERVEUR DES COMPTES Nextar ; sans effet ailleurs. Rejouable, additif : une table, une fonction.
--
-- La page Accès vit dans l'appli de la vraie base (090) ; les comptes Nextar, eux, sont sur le serveur des comptes. La fonction
-- « acces » (supabase/functions/acces) vérifie d'abord que la personne connectée est administrateur du club, puis appelle ici
-- hb_comptes_gestion par le passage interne de la VM, avec une CLÉ à elle (32 octets au hasard au moins) dont seule
-- l'empreinte SHA-256 est gardée (hb_comptes_gestion_cles). Ce n'est PAS la clé de service : elle ne sait faire que ceci :
--   ouvrir      { email, nom }      compte à cette adresse, créé s'il n'existe pas (sans mot de passe : la personne entre par
--                                   Google ou par un code reçu à cette adresse) → { sub, neuf } ; un compte qui existe n'est
--                                   changé en rien ;
--   etat        { sub }             façons de se connecter, dernière connexion, clés d'accès, appareils (jamais d'adresse IP) ;
--   nommer      { sub, nom }        nom affiché du compte, le même dans toutes les applis ;
--   deconnecter { sub, session? }   un appareil, ou tous ;
--   retablir    { sub }             clés d'accès retirées et tous les appareils déconnectés ;
--   annuler     { sub }             efface un compte ouvert par « ouvrir » et jamais utilisé, rien d'autre.
-- Un compte administrateur de CETTE base n'est jamais renommé, déconnecté en entier, rétabli ni effacé d'ici.
-- Aucun rôle, aucun mot de passe, aucune adresse ne peut être changé ici : cette clé n'ouvre aucun compte.
--
-- Poser la clé (l'empreinte seulement ; la clé va dans le réglage ACCES_COMPTES_CLE de la fonction) :
--   insert into public.hb_comptes_gestion_cles (empreinte, note) values ('<sha256 en hexadécimal>', 'page Accès');
-- La retirer (coupe aussitôt la gestion) : delete from public.hb_comptes_gestion_cles;
-- =====================================================================================================================

create table if not exists public.hb_comptes_gestion_cles (
  empreinte text primary key check (empreinte ~ '^[0-9a-f]{64}$'),
  note text,
  posee_le timestamptz not null default now()
);
alter table public.hb_comptes_gestion_cles enable row level security;
revoke all on public.hb_comptes_gestion_cles from public, anon, authenticated, service_role;

create or replace function public.hb_comptes_gestion(p_cle text, p_action text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_sub uuid;
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_nom text := btrim(regexp_replace(coalesce(p ->> 'nom', ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  v_admin boolean;
  v_methode text;
  v_cles jsonb := '[]'::jsonb;
  v_possibles boolean := to_regclass('auth.webauthn_credentials') is not null;
  u record;
  n integer := 0;
begin
  if coalesce(length(p_cle), 0) < 32 or not exists (
    select 1 from public.hb_comptes_gestion_cles where empreinte = encode(sha256(convert_to(p_cle, 'UTF8')), 'hex')) then
    raise exception 'refuse' using errcode = '42501';
  end if;

  if p_action = 'ouvrir' then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 or length(v_nom) not between 1 and 80 then
      raise exception 'demande' using errcode = 'P0001';
    end if;
    perform pg_advisory_xact_lock(hashtext('hb_comptes_ouvrir:' || v_email));
    select id into v_sub from auth.users where lower(email) = v_email and deleted_at is null order by created_at limit 1;
    if v_sub is not null then return jsonb_build_object('sub', v_sub, 'neuf', false); end if;
    v_sub := gen_random_uuid();
    -- Comme hb_accepter_demande (087) : confirmé d'office, jetons vides et non NULL, AUCUN mot de passe utilisable.
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', v_sub, 'authenticated', 'authenticated', v_email, '', now(),
      jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'ouvert_par', 'acces'),
      jsonb_build_object('full_name', v_nom), now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_sub::text, v_sub, jsonb_build_object('sub', v_sub::text, 'email', v_email, 'email_verified', true), 'email', null, now(), now());
    return jsonb_build_object('sub', v_sub, 'neuf', true);
  end if;

  begin
    v_sub := (p ->> 'sub')::uuid;
  exception when others then
    v_sub := null;
  end;
  select x.id, x.created_at, x.last_sign_in_at, x.raw_app_meta_data into u from auth.users x where x.id = v_sub and x.deleted_at is null for update;
  if u.id is null then return jsonb_build_object('existe', false); end if;
  v_admin := exists (select 1 from public.hb_profiles where user_id = v_sub and role = 'admin');

  if p_action = 'etat' then
    if v_possibles then
      execute $q$select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nom', friendly_name, 'cree_le', created_at, 'vue_le', last_used_at) order by created_at), '[]'::jsonb)
                   from auth.webauthn_credentials where user_id = $1$q$ into v_cles using v_sub;
    end if;
    select c.authentication_method into v_methode from auth.mfa_amr_claims c join auth.sessions s on s.id = c.session_id
     where s.user_id = v_sub and s.oauth_client_id is null order by c.updated_at desc limit 1;
    return jsonb_build_object('existe', true, 'cree_le', u.created_at, 'vue_le', u.last_sign_in_at,
      'fournisseurs', (select coalesce(jsonb_agg(distinct i.provider), '[]'::jsonb) from auth.identities i where i.user_id = v_sub),
      'derniere', case when v_methode in ('otp', 'magiclink') then 'code' when v_methode = 'oauth' then 'google' when v_methode = 'password' then 'mot_de_passe' end,
      'cles', v_cles,
      'appareils', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'agent', left(s.user_agent, 300), 'client', s.oauth_client_id,
                            'vu_le', coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)) order by coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) desc), '[]'::jsonb)
                      from auth.sessions s where s.user_id = v_sub and (s.not_after is null or s.not_after > now())));
  elsif p_action = 'nommer' then
    if v_admin or length(v_nom) not between 1 and 80 then raise exception 'demande' using errcode = 'P0001'; end if;
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', v_nom), updated_at = now() where id = v_sub;
    return jsonb_build_object('existe', true);
  elsif p_action = 'deconnecter' and p ->> 'session' is not null then
    delete from auth.sessions where user_id = v_sub and id::text = p ->> 'session';
    get diagnostics n = row_count;
    return jsonb_build_object('existe', true, 'appareils', n);
  elsif p_action in ('deconnecter', 'retablir') then
    if v_admin then raise exception 'administrateur' using errcode = 'P0001'; end if;
    if p_action = 'retablir' and v_possibles then
      execute 'delete from auth.webauthn_credentials where user_id = $1' using v_sub;
    end if;
    delete from auth.sessions where user_id = v_sub;
    get diagnostics n = row_count;
    return jsonb_build_object('existe', true, 'appareils', n);
  elsif p_action = 'annuler' then
    if v_admin or u.last_sign_in_at is not null or u.raw_app_meta_data ->> 'ouvert_par' is distinct from 'acces'
       or exists (select 1 from auth.sessions where user_id = v_sub) or exists (select 1 from public.hb_profiles where user_id = v_sub and role is not null) then
      return jsonb_build_object('existe', true, 'annule', false);
    end if;
    delete from auth.users where id = v_sub;
    return jsonb_build_object('existe', false, 'annule', true);
  end if;
  raise exception 'action' using errcode = 'P0001';
end $$;

-- Appelée avec la clé publique (anon) ET la clé de gestion ; un compte connecté n'a rien à y faire.
revoke all on function public.hb_comptes_gestion(text, text, jsonb) from public, authenticated, service_role;
grant execute on function public.hb_comptes_gestion(text, text, jsonb) to anon;
notify pgrst, 'reload schema';

-- ---------- Vérification (attendu : t t, puis le nombre de clés posées) ----------
select to_regprocedure('public.hb_comptes_gestion(text, text, jsonb)') is not null as fonction,
       not has_table_privilege('anon', 'public.hb_comptes_gestion_cles', 'select') as cles_fermees,
       (select count(*) from public.hb_comptes_gestion_cles) as cles;

-- ---------- RETOUR ARRIÈRE (les comptes ouverts restent : ce sont des comptes Nextar comme les autres) ----------
-- drop function if exists public.hb_comptes_gestion(text, text, jsonb);
-- drop table if exists public.hb_comptes_gestion_cles;
