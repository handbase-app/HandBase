-- Nextar : entrer dans la vraie base hand avec son COMPTE NEXTAR, et demandes d'accès (17/12, maquette 70 « Qui a accès à
-- quoi », propositions 1 à 5 acceptées par Geoffroy).
-- À exécuter APRÈS 086_compte_neuf.sql, sur la base qui reçoit la fonction « compte-nextar » (pile club d'abord : la vraie
-- base hand). Rejouable (create … if not exists, create or replace, drop policy if exists). ADDITIF : deux tables et quatre
-- fonctions ; aucune table existante, aucune règle de lecture, aucune donnée ne change.
--
-- Le compte Nextar (Google, code par e-mail) se crée depuis n'importe quelle appli de la suite, sur le serveur des comptes.
-- L'ACCÈS à la base hand, lui, n'existe qu'après l'accord d'un administrateur :
--   1. la personne touche « Continuer avec ton compte Nextar » ; l'appli passe par la porte (partage/compte-nextar/porte.js)
--      et remet le jeton de son compte Nextar à la fonction « compte-nextar » (supabase/functions/compte-nextar), qui le
--      vérifie hors ligne puis appelle hb_compte_nextar_entrer :
--        - compte de la base déjà relié à ce compte Nextar (hb_comptes_nextar), sinon compte de la base à la même adresse
--          e-mail (le lien est alors gardé) → la fonction ouvre une session pour ce compte ;
--        - sinon : « Tu n'as pas encore accès » (écran C de la maquette) ;
--   2. « Demander l'accès » : hb_compte_nextar_demander enregistre la demande (hb_demandes_acces, une par compte Nextar et
--      par appli ; redemander la remet en attente) et prévient les administrateurs (notification « acces », si leur
--      téléphone est abonné) ;
--   3. un administrateur voit les demandes en haut de Réglages → Utilisateurs (écran A) : « Accepter » (fenêtre : rôle
--      encadrant ou observateur, unités de la structure qu'il voit, secteur) appelle hb_accepter_demande ; « Plus tard »
--      appelle hb_ignorer_demande.
--
-- hb_accepter_demande crée le membre comme hb_create_member (014/015/051 : compte confirmé d'office, identité « email »,
-- profil, journal), avec ces différences :
--   - AUCUN mot de passe utilisable (encrypted_password vide), pas de mot de passe provisoire : la personne entre par son
--     compte Nextar (ou par Google, ou par un code), jamais par mot de passe tant qu'elle n'en a pas choisi un ;
--   - rôle encadrant (« preparateur ») ou observateur SEULEMENT : jamais administrateur, jamais joueur (v1 : le staff) ;
--   - affectations aux unités choisies (hb_assignments, par hb_upsert : mêmes contrôles et même journal que Réglages →
--     Structure ; sans affectation, un encadrant ne voit AUCUN joueur, 046) ; secteur (départements) comme hb_create_member ;
--   - le lien compte Nextar ↔ compte de la base est posé tout de suite.
-- Un compte de la base qui existe déjà à cette adresse n'est pas touché (ni rôle, ni secteur) : la demande est marquée
-- acceptée et reliée, la personne entre avec son compte d'avant.
--
-- DROITS :
--   - hb_demandes_acces : lecture et mise à jour par les administrateurs seulement (règles RLS) ; écriture par la fonction
--     (clé de service) ; les comptes ne passent en pratique que par hb_accepter_demande / hb_ignorer_demande ;
--   - hb_comptes_nextar : lecture par les administrateurs ; écriture par la fonction et par hb_accepter_demande ;
--   - hb_compte_nextar_entrer, hb_compte_nextar_demander : clé de service SEULEMENT (la fonction) ; jamais l'appli ;
--   - hb_accepter_demande, hb_ignorer_demande : comptes connectés, contrôle « administrateur » à l'intérieur.
-- Un prochain script qui reprend la liste des fonctions de l'appli (boucle « v_app » de 046) doit y ajouter
-- hb_accepter_demande et hb_ignorer_demande, et laisser les deux autres à la clé de service.
-- Rien de nominatif n'est journalisé par la fonction ; le journal de l'appli (hb_audit) garde la création du membre comme
-- hb_create_member.
-- Annulation : section « RETOUR ARRIÈRE » à la fin (commentée).

-- ---------- 1. Tables ----------

create table if not exists public.hb_demandes_acces (
  id uuid primary key default gen_random_uuid(),
  -- Identifiant du compte Nextar (« sub » du serveur des comptes) : le même dans toute la suite.
  sub uuid not null,
  email text not null,
  nom text,
  appli text not null default 'hand',
  statut text not null default 'en_attente',
  demandee_le timestamptz not null default now(),
  mise_a_jour_le timestamptz not null default now(),
  traitee_le timestamptz,
  traitee_par uuid references auth.users (id) on delete set null,
  -- Compte de la base ouvert (ou retrouvé) à l'acceptation.
  user_id uuid references auth.users (id) on delete set null,
  constraint hb_demandes_acces_appli check (appli in ('hand')),
  constraint hb_demandes_acces_statut check (statut in ('en_attente', 'acceptee', 'ignoree')),
  constraint hb_demandes_acces_email check (length(email) <= 254 and email = lower(email)),
  constraint hb_demandes_acces_nom check (nom is null or length(nom) <= 80),
  constraint hb_demandes_acces_une unique (sub, appli)
);
create index if not exists hb_demandes_acces_attente on public.hb_demandes_acces (statut, demandee_le);

-- Lien compte Nextar ↔ compte de la base : posé à la première entrée par la même adresse, ou à l'acceptation.
create table if not exists public.hb_comptes_nextar (
  sub uuid primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  lie_le timestamptz not null default now(),
  vu_le timestamptz
);

alter table public.hb_demandes_acces enable row level security;
alter table public.hb_comptes_nextar enable row level security;

drop policy if exists "admin_read" on public.hb_demandes_acces;
create policy "admin_read" on public.hb_demandes_acces for select to authenticated using ((select public.hb_is_admin()));
drop policy if exists "admin_update" on public.hb_demandes_acces;
create policy "admin_update" on public.hb_demandes_acces for update to authenticated
  using ((select public.hb_is_admin())) with check ((select public.hb_is_admin()));
drop policy if exists "admin_read" on public.hb_comptes_nextar;
create policy "admin_read" on public.hb_comptes_nextar for select to authenticated using ((select public.hb_is_admin()));

revoke all on public.hb_demandes_acces from public, anon, authenticated;
revoke all on public.hb_comptes_nextar from public, anon, authenticated;
grant select on public.hb_demandes_acces to authenticated;
grant update (statut, traitee_le, traitee_par, mise_a_jour_le) on public.hb_demandes_acces to authenticated;
grant select on public.hb_comptes_nextar to authenticated;
grant all on public.hb_demandes_acces, public.hb_comptes_nextar to service_role;

-- ---------- 2. Outils internes ----------

-- Compte de la base relié à ce compte Nextar, sinon à la même adresse (comptes non supprimés) ; null : aucun.
create or replace function public.hb_compte_nextar_compte(p_sub uuid, p_email text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select coalesce(
    (select l.user_id from public.hb_comptes_nextar l join auth.users u on u.id = l.user_id
      where l.sub = p_sub and u.deleted_at is null),
    (select u.id from auth.users u
      where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null
      order by u.created_at limit 1))
$$;

-- Pose (ou déplace) le lien compte Nextar ↔ compte de la base : un compte de la base n'a qu'un compte Nextar.
create or replace function public.hb_compte_nextar_lier(p_sub uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.hb_comptes_nextar where user_id = p_user and sub <> p_sub;
  insert into public.hb_comptes_nextar (sub, user_id, lie_le, vu_le) values (p_sub, p_user, now(), now())
  on conflict (sub) do update
    set user_id = excluded.user_id,
        lie_le = case when public.hb_comptes_nextar.user_id = excluded.user_id then public.hb_comptes_nextar.lie_le else now() end,
        vu_le = now();
end $$;

-- ---------- 3. Fonction « compte-nextar » (clé de service seulement) ----------

-- « Entrer » : { statut: 'ok', user_id, email } ou { statut: 'pas_acces', demande_envoyee }.
-- Le jeton a déjà été vérifié par la fonction : sub et adresse sont ceux du compte Nextar.
create or replace function public.hb_compte_nextar_entrer(p_sub uuid, p_email text, p_nom text default null) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  v_user uuid;
  v_email text;
begin
  if p_sub is null or coalesce(btrim(p_email), '') = '' then raise exception 'demande'; end if;
  v_user := public.hb_compte_nextar_compte(p_sub, p_email);
  if v_user is null then
    return jsonb_build_object('statut', 'pas_acces', 'demande_envoyee',
      exists (select 1 from public.hb_demandes_acces where sub = p_sub and appli = 'hand' and statut = 'en_attente'));
  end if;
  perform public.hb_compte_nextar_lier(p_sub, v_user);
  -- Une demande restée en attente (compte créé à la main entre-temps) : elle est servie.
  update public.hb_demandes_acces
     set statut = 'acceptee', traitee_le = now(), mise_a_jour_le = now(), user_id = v_user
   where sub = p_sub and statut = 'en_attente';
  select email into v_email from auth.users where id = v_user;
  return jsonb_build_object('statut', 'ok', 'user_id', v_user, 'email', v_email);
end $$;

-- « Demander l'accès » : { statut: 'demande_envoyee' } ou { statut: 'deja_acces' } (compte déjà ouvert : l'appli refait
-- « entrer »). Redemander remet en attente une demande ignorée ; les administrateurs sont prévenus quand une demande
-- (re)passe en attente, pas à chaque fois qu'on retouche le bouton.
create or replace function public.hb_compte_nextar_demander(p_sub uuid, p_email text, p_nom text default null, p_appli text default 'hand')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_nom text := nullif(left(btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:]]+', ' ', 'g')), 80), '');
  v_avant text;
  v_admin uuid;
begin
  if p_sub is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'demande'; end if;
  if coalesce(p_appli, '') <> 'hand' then raise exception 'appli'; end if;
  if public.hb_compte_nextar_compte(p_sub, v_email) is not null then
    return jsonb_build_object('statut', 'deja_acces');
  end if;
  select statut into v_avant from public.hb_demandes_acces where sub = p_sub and appli = p_appli for update;
  insert into public.hb_demandes_acces (sub, email, nom, appli) values (p_sub, v_email, v_nom, p_appli)
  on conflict (sub, appli) do update
    set email = excluded.email,
        nom = coalesce(excluded.nom, public.hb_demandes_acces.nom),
        statut = 'en_attente',
        demandee_le = case when public.hb_demandes_acces.statut = 'en_attente' then public.hb_demandes_acces.demandee_le else now() end,
        mise_a_jour_le = now(),
        traitee_le = null,
        traitee_par = null,
        user_id = null;
  if v_avant is distinct from 'en_attente' and to_regprocedure('public.hb_notify(uuid, text, text, text, text, text, text)') is not null then
    for v_admin in select user_id from public.hb_profiles where role = 'admin' loop
      perform public.hb_notify(v_admin, 'acces', 'acces', 'Demande d’accès',
        coalesce(v_nom, 'Quelqu’un') || ' demande l’accès à l’appli', 'demandes d’accès', '/parametres?ouvrir=membres');
    end loop;
  end if;
  return jsonb_build_object('statut', 'demande_envoyee');
end $$;

-- ---------- 4. Administrateurs : accepter, plus tard ----------

-- Accepte une demande : crée le membre (encadrant ou observateur, sans mot de passe), l'affecte aux unités choisies, pose
-- son secteur, relie son compte Nextar. Rend { user_id, deja } (deja : un compte existait déjà à cette adresse, inchangé).
create or replace function public.hb_accepter_demande(
  p_id uuid, p_role text, p_unites text[] default '{}', p_departements text[] default '{}', p_nom text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  d public.hb_demandes_acces;
  v_id uuid;
  v_name text;
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_unit text;
  v_ligne text;
  v_rows jsonb := '[]'::jsonb;
  v_rejected jsonb;
begin
  perform public.hb_member_guard(null); -- administrateurs seulement
  if p_role is null or p_role not in ('preparateur', 'observateur') then
    raise exception 'Depuis une demande d’accès, on ouvre seulement un accès encadrant ou observateur';
  end if;
  select * into d from public.hb_demandes_acces where id = p_id for update;
  if not found then raise exception 'Demande introuvable'; end if;
  if d.statut = 'acceptee' then raise exception 'Demande déjà acceptée'; end if;
  v_name := coalesce(nullif(btrim(p_nom), ''), d.nom, split_part(d.email, '@', 1));
  perform public.hb_member_check(d.email, null, v_name);

  -- Un compte existe déjà (relié, ou à cette adresse) : rien n'est changé sur lui ; la demande est servie et reliée.
  v_id := public.hb_compte_nextar_compte(d.sub, d.email);
  if v_id is not null then
    perform public.hb_compte_nextar_lier(d.sub, v_id);
    update public.hb_demandes_acces
       set statut = 'acceptee', traitee_le = now(), traitee_par = auth.uid(), mise_a_jour_le = now(), user_id = v_id
     where id = p_id;
    return jsonb_build_object('user_id', v_id, 'deja', true);
  end if;

  v_id := gen_random_uuid();
  -- Comme hb_create_member : compte confirmé d'office, jetons vides (et non NULL) attendus par le service des comptes. Mot de
  -- passe VIDE (aucun mot de passe ne le valide) et pas de must_change_password : il entre par son compte Nextar.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', d.email, '', now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('full_name', v_name), now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id,
          jsonb_build_object('sub', v_id::text, 'email', d.email, 'email_verified', true),
          'email', null, now(), now());

  -- Le profil est créé par le déclencheur de 002_roles.sql ; on y met le rôle et le secteur.
  update public.hb_profiles
     set role = p_role, full_name = v_name, email = d.email,
         departments = coalesce((select array_agg(distinct upper(btrim(x)) order by upper(btrim(x)))
                                   from unnest(coalesce(p_departements, '{}')) x where btrim(x) <> ''), '{}')
   where user_id = v_id;

  perform public.hb_compte_nextar_lier(d.sub, v_id);
  perform public.hb_member_log(v_id, 'création', v_name,
    jsonb_build_object('email', jsonb_build_array(null, d.email), 'role', jsonb_build_array(null, p_role),
                       'origine', jsonb_build_array(null, 'demande d’accès (compte Nextar)')));

  -- Affectations (périmètre, 046) : par hb_upsert, comme Réglages → Structure (contrôles hb_structure_ok, nom posé par le
  -- serveur, journal). Une unité inconnue ou supprimée : tout est annulé.
  for v_unit in select distinct btrim(u) from unnest(coalesce(p_unites, '{}')) u where btrim(u) <> '' loop
    v_ligne := gen_random_uuid()::text;
    -- Même forme que l'appli (src/sync.ts) : la ligne entière dans « data », identifiant compris.
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'id', v_ligne,
      'data', jsonb_build_object('id', v_ligne, 'userId', v_id::text, 'unitId', v_unit, 'role', p_role, 'updatedAt', v_now),
      'updated_at_client', v_now,
      'deleted', false));
  end loop;
  if jsonb_array_length(v_rows) > 0 then
    v_rejected := public.hb_upsert('assignments', v_rows);
    if jsonb_array_length(coalesce(v_rejected, '[]'::jsonb)) > 0 then
      raise exception 'Unité introuvable : rien n’a été créé';
    end if;
  end if;

  update public.hb_demandes_acces
     set statut = 'acceptee', traitee_le = now(), traitee_par = auth.uid(), mise_a_jour_le = now(), user_id = v_id
   where id = p_id;
  return jsonb_build_object('user_id', v_id, 'deja', false);
end $$;

-- « Plus tard » : la demande quitte la liste. La personne peut redemander (elle repasse alors en attente).
create or replace function public.hb_ignorer_demande(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.hb_member_guard(null);
  update public.hb_demandes_acces
     set statut = 'ignoree', traitee_le = now(), traitee_par = auth.uid(), mise_a_jour_le = now()
   where id = p_id and statut = 'en_attente';
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;

-- ---------- 5. Droits des fonctions ----------

revoke all on function public.hb_compte_nextar_compte(uuid, text) from public, anon, authenticated;
revoke all on function public.hb_compte_nextar_lier(uuid, uuid) from public, anon, authenticated;
revoke all on function public.hb_compte_nextar_entrer(uuid, text, text) from public, anon, authenticated;
revoke all on function public.hb_compte_nextar_demander(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.hb_accepter_demande(uuid, text, text[], text[], text) from public, anon;
revoke all on function public.hb_ignorer_demande(uuid) from public, anon;
grant execute on function public.hb_compte_nextar_entrer(uuid, text, text) to service_role;
grant execute on function public.hb_compte_nextar_demander(uuid, text, text, text) to service_role;
grant execute on function public.hb_accepter_demande(uuid, text, text[], text[], text) to authenticated;
grant execute on function public.hb_ignorer_demande(uuid) to authenticated;

-- ---------- Vérification ----------
select to_regclass('public.hb_demandes_acces') is not null as table_demandes,
       to_regclass('public.hb_comptes_nextar') is not null as table_liens,
       (select count(*) from pg_policies where schemaname = 'public' and tablename in ('hb_demandes_acces', 'hb_comptes_nextar')) as regles_sur_3,
       has_function_privilege('authenticated', 'public.hb_compte_nextar_entrer(uuid, text, text)', 'execute') as appli_entre_seule_non,
       has_function_privilege('anon', 'public.hb_accepter_demande(uuid, text, text[], text[], text)', 'execute') as anonyme_accepte_non,
       (select count(*) from public.hb_demandes_acces where statut = 'en_attente') as demandes_en_attente;

-- ---------- RETOUR ARRIÈRE (à décommenter) ----------
-- drop function if exists public.hb_ignorer_demande(uuid);
-- drop function if exists public.hb_accepter_demande(uuid, text, text[], text[], text);
-- drop function if exists public.hb_compte_nextar_demander(uuid, text, text, text);
-- drop function if exists public.hb_compte_nextar_entrer(uuid, text, text);
-- drop function if exists public.hb_compte_nextar_lier(uuid, uuid);
-- drop function if exists public.hb_compte_nextar_compte(uuid, text);
-- drop table if exists public.hb_comptes_nextar;
-- drop table if exists public.hb_demandes_acces;
-- (Les comptes créés par hb_accepter_demande restent : ce sont des membres comme les autres, Réglages → Utilisateurs.)
