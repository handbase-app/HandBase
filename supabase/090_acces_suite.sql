-- Nextar : PAGE « ACCÈS » (22/12, maquette 80, section 8) : une personne = un compte Nextar = UN nom affiché, et ses droits
-- dans chaque appli de la suite (l'appli Nextar, Studio, MyMove, Training, NEXTAR LIVE, Partenaires).
-- À exécuter APRÈS 089_acces_equipes.sql, sur la base de l'appli (la vraie base hand) ; base de test d'abord (essai complet :
-- tools/essai-sql-090/lancer.sh). Rejouable. ADDITIF : cinq tables, des fonctions, deux déclencheurs ; aucune règle de
-- lecture ni donnée existante ne change. LA MISE EN SERVICE NE COUPE PERSONNE : une appli dont l'accès n'a jamais été réglé
-- ici répond « regle: false », et chaque appli garde alors son comportement d'avant.
--
-- CE QUI EST RÉUTILISÉ (pas de deuxième système) :
--   - l'appli Nextar : le rôle reste hb_profiles.role et les équipes restent sur les affectations (hb_assignments, 089). La page
--     les règle par les fonctions existantes (hb_set_role, hb_accepter_demande) ; couper = rôle retiré (029 : un compte sans
--     rôle ne lit ni n'écrit rien), l'ancien rôle est gardé pour le rouvrir ;
--   - le lien compte Nextar ↔ compte de la base : hb_comptes_nextar (087) ; les demandes d'accès : hb_demandes_acces (087) ;
--   - la clé d'une équipe : son nom sans la saison, hb_equipe_cle (089) ;
--   - le journal : hb_audit (004), table_name « acces ».
--   Les GROUPES DE TRAVAIL (hb_teams, 034) ne servent PAS de staffs : ils sont privés (l'administrateur ne les voit pas) et leur
--   auteur, n'importe quel encadrant, y met qui il veut ; un droit ne peut pas en dépendre.
--
-- TABLES (RLS allumée, AUCUNE règle et aucun droit pour les comptes : tout passe par les fonctions ci-dessous) :
--   hb_acces_personnes   une personne : nom affiché, adresse, sub (compte Nextar), user_id (compte de cette base) ;
--   hb_acces_applis      une ligne par appli RÉGLÉE : ouverte ou coupée, réglages ; pas de ligne : jamais réglée ;
--   hb_staffs, hb_staff_membres   les staffs (calques de Studio) : responsable, sequenceur, lecteur ;
--   hb_staff_demandes    « il manque quelqu'un » : demande d'un responsable à l'administrateur.
--
-- QUI PEUT QUOI (vérifié ici, jamais seulement dans la page) :
--   - administrateur : tout, sauf toucher à un administrateur (comme 014 : un administrateur se nomme et se retire seulement
--     par le SQL Editor). Un administrateur a toujours ses six applis : il ne peut ni se couper, ni être coupé ;
--   - responsable d'un staff : voit SES staffs, y ajoute une personne qui existe déjà (par son adresse), en séquenceur ou
--     lecteur, change ces deux rôles, retire ces membres ; jamais un responsable, jamais lui-même, jamais une appli, jamais un
--     compte. Quelqu'un d'inconnu : une demande à l'administrateur ;
--   - tous les autres : rien ;
--   - clé de service (fonction « acces ») : lire les droits pour les autres applis, relier un compte Nextar.
--   Le dernier administrateur ne peut pas disparaître par une action de l'appli (déclencheur hb_dernier_admin).
-- Annulation : section « RETOUR ARRIÈRE » à la fin (commentée).

-- ---------- 1. Tables ----------

create table if not exists public.hb_acces_personnes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  email text not null,
  qualite text,
  sub uuid unique,
  user_id uuid unique references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  cree_par uuid references auth.users (id) on delete set null,
  cree_par_nom text,
  -- Créée depuis la page Accès (sinon : membre de l'appli d'avant la page).
  par_acces boolean not null default false,
  -- Dernière connexion connue du compte Nextar, façon de se connecter et nombre de clés d'accès (posés par la fonction).
  vue_le timestamptz,
  connexion text,
  cles integer,
  constraint hb_acces_personnes_nom check (length(btrim(nom)) between 1 and 80),
  constraint hb_acces_personnes_email check (length(email) <= 254 and email = lower(email)),
  constraint hb_acces_personnes_qualite check (qualite is null or length(qualite) <= 60),
  constraint hb_acces_personnes_connexion check (connexion is null or connexion in ('google', 'code'))
);
create unique index if not exists hb_acces_personnes_email_une on public.hb_acces_personnes (email);

create table if not exists public.hb_acces_applis (
  personne_id uuid not null references public.hb_acces_personnes (id) on delete cascade,
  appli text not null,
  ouvert boolean not null,
  reglages jsonb not null default '{}'::jsonb,
  regle_le timestamptz not null default now(),
  regle_par uuid references auth.users (id) on delete set null,
  primary key (personne_id, appli),
  constraint hb_acces_applis_appli check (appli in ('nextar', 'studio', 'mymove', 'training', 'live', 'partenaires'))
);

-- Identifiant : même forme que le calque d'un staff dans Studio (« s_ » puis 6 à 40 lettres ou chiffres).
create table if not exists public.hb_staffs (
  id text primary key default ('s_' || replace(gen_random_uuid()::text, '-', '')),
  nom text not null,
  equipes text[] not null default '{}',
  cree_le timestamptz not null default now(),
  constraint hb_staffs_id check (id ~ '^s_[A-Za-z0-9]{6,40}$'),
  constraint hb_staffs_nom check (length(btrim(nom)) between 1 and 60)
);
create unique index if not exists hb_staffs_nom_un on public.hb_staffs (lower(nom));

create table if not exists public.hb_staff_membres (
  staff_id text not null references public.hb_staffs (id) on delete cascade,
  personne_id uuid not null references public.hb_acces_personnes (id) on delete cascade,
  role text not null,
  ajoute_le timestamptz not null default now(),
  primary key (staff_id, personne_id),
  constraint hb_staff_membres_role check (role in ('responsable', 'sequenceur', 'lecteur'))
);
create index if not exists hb_staff_membres_personne on public.hb_staff_membres (personne_id);

create table if not exists public.hb_staff_demandes (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references public.hb_staffs (id) on delete cascade,
  nom text not null,
  email text not null,
  role text not null,
  statut text not null default 'en_attente',
  demandee_le timestamptz not null default now(),
  demandee_par uuid references auth.users (id) on delete set null,
  demandee_par_nom text,
  traitee_le timestamptz,
  constraint hb_staff_demandes_role check (role in ('sequenceur', 'lecteur')),
  constraint hb_staff_demandes_statut check (statut in ('en_attente', 'acceptee', 'ignoree')),
  constraint hb_staff_demandes_nom check (length(btrim(nom)) between 1 and 80),
  constraint hb_staff_demandes_email check (length(email) <= 254 and email = lower(email)),
  constraint hb_staff_demandes_une unique (staff_id, email)
);

do $$
declare t text;
begin
  foreach t in array array['hb_acces_personnes', 'hb_acces_applis', 'hb_staffs', 'hb_staff_membres', 'hb_staff_demandes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ---------- 2. Outils internes ----------

create or replace function public.hb_acces_est_admin(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.hb_profiles where user_id = p_uid and role = 'admin')
$$;

create or replace function public.hb_acces_garde() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.hb_acces_est_admin(auth.uid()) then
    raise exception 'Réservé à l’administrateur du club' using errcode = '42501', hint = 'reserve';
  end if;
end $$;

-- Journal (hb_audit) : qui, quoi, avant et après.
create or replace function public.hb_acces_noter_journal(p_ligne text, p_action text, p_resume text, p_changes jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from public.hb_actor();
  insert into public.hb_audit (user_id, user_name, user_role, table_name, row_id, action, summary, changes)
  values (a.uid, a.name, a.role, 'acces', p_ligne, p_action, p_resume, p_changes);
end $$;

-- Une ligne par membre de l'appli (profil) qui n'en a pas encore ; le lien compte Nextar (087) est repris. Aucun droit créé.
create or replace function public.hb_acces_synchroniser() returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Personne déjà connue par son adresse (créée ici avant d'avoir un compte dans la base) : reliée à ce compte.
  update public.hb_acces_personnes a set user_id = p.user_id
    from public.hb_profiles p
   where a.user_id is null and lower(btrim(p.email)) = a.email
     and not exists (select 1 from public.hb_acces_personnes x where x.user_id = p.user_id);
  insert into public.hb_acces_personnes (nom, email, user_id, cree_le)
  select left(coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)), 80), lower(btrim(p.email)), p.user_id, coalesce(p.created_at, now())
    from public.hb_profiles p
   where coalesce(btrim(p.email), '') <> ''
     and not exists (select 1 from public.hb_acces_personnes x where x.user_id = p.user_id)
  on conflict do nothing;
  update public.hb_acces_personnes a set sub = l.sub
    from public.hb_comptes_nextar l
   where l.user_id = a.user_id and a.sub is null
     and not exists (select 1 from public.hb_acces_personnes x where x.sub = l.sub);
end $$;

-- Le nom et l'adresse d'un membre changent (Réglages → Utilisateurs) : la page Accès suit. Un compte = un nom.
create or replace function public.hb_acces_suivre_profil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.hb_acces_personnes a
     set nom = left(coalesce(nullif(btrim(new.full_name), ''), a.nom), 80),
         email = case when coalesce(btrim(new.email), '') = '' or lower(btrim(new.email)) = a.email
                        or exists (select 1 from public.hb_acces_personnes x where x.email = lower(btrim(new.email)) and x.id <> a.id)
                      then a.email else lower(btrim(new.email)) end
   where a.user_id = new.user_id;
  return null;
end $$;
drop trigger if exists hb_acces_suivre_profil on public.hb_profiles;
create trigger hb_acces_suivre_profil after update of full_name, email on public.hb_profiles
  for each row when (old.full_name is distinct from new.full_name or old.email is distinct from new.email)
  execute function public.hb_acces_suivre_profil();

-- Le dernier administrateur ne peut pas disparaître par une action d'un compte connecté (le SQL Editor garde la main).
create or replace function public.hb_dernier_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.role = 'admin' and (tg_op = 'DELETE' or new.role is distinct from 'admin') then
    -- Un seul à la fois : deux administrateurs qui se retireraient au même instant ne passent pas tous les deux.
    perform pg_advisory_xact_lock(hashtext('hb_dernier_admin'));
    if not exists (select 1 from public.hb_profiles where role = 'admin' and user_id <> old.user_id) then
      raise exception 'Il faut toujours au moins un administrateur' using errcode = 'P0001', hint = 'dernier_admin';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists hb_dernier_admin on public.hb_profiles;
create trigger hb_dernier_admin before delete or update of role on public.hb_profiles
  for each row execute function public.hb_dernier_admin();

-- Équipes d'un réglage : null (toutes) ou une liste de noms propres, sans doublon (même clé, 089).
create or replace function public.hb_acces_equipes(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare v jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'array' then raise exception 'Équipes illisibles' using hint = 'reglage'; end if;
  select coalesce(jsonb_agg(nom order by nom), '[]'::jsonb) into v
    from (select distinct on (public.hb_equipe_cle(x)) left(btrim(x), 100) as nom
            from jsonb_array_elements_text(p) x where public.hb_equipe_cle(x) is not null
           order by public.hb_equipe_cle(x), x) s;
  if jsonb_array_length(v) > 50 then raise exception 'Trop d’équipes' using hint = 'reglage'; end if;
  return v;
end $$;

-- Réglages d'une appli, contrôlés et complétés : rien d'inconnu n'est gardé.
create or replace function public.hb_acces_reglages(p_appli text, p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  r jsonb := coalesce(p, '{}'::jsonb);
  v_niveau text;
  v_role text;
begin
  if jsonb_typeof(r) <> 'object' then raise exception 'Réglage illisible' using hint = 'reglage'; end if;
  if p_appli = 'studio' then
    v_niveau := coalesce(r ->> 'niveau', 'regarder');
    if v_niveau not in ('regarder', 'modifier') then raise exception 'Niveau inconnu' using hint = 'reglage'; end if;
    return jsonb_build_object('niveau', v_niveau, 'calque', coalesce(r -> 'calque' <> 'false'::jsonb, true),
                              'equipes', public.hb_acces_equipes(r -> 'equipes'));
  elsif p_appli = 'mymove' then
    v_role := coalesce(r ->> 'role', 'joueur');
    if v_role not in ('joueur', 'staff') then raise exception 'Rôle inconnu' using hint = 'reglage'; end if;
    return jsonb_build_object('role', v_role, 'equipes', coalesce(public.hb_acces_equipes(r -> 'equipes'), '[]'::jsonb));
  elsif p_appli = 'training' then
    return jsonb_build_object('equipes', public.hb_acces_equipes(r -> 'equipes'));
  end if;
  return '{}'::jsonb; -- NEXTAR LIVE, Partenaires : ouvert ou coupé, rien d'autre
end $$;

-- Rôles de cette personne dans ses staffs : [{ id, nom, role, equipes }].
create or replace function public.hb_acces_staffs_de(p_personne uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom, 'role', m.role, 'equipes', to_jsonb(s.equipes)) order by s.nom), '[]'::jsonb)
    from public.hb_staff_membres m join public.hb_staffs s on s.id = m.staff_id
   where m.personne_id = p_personne
$$;

-- ---------- 3. Lire la page ----------

-- Ce que le compte connecté peut faire ici : { admin, responsable }. Présente : la page existe sur ce serveur.
create or replace function public.hb_acces_moi() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'admin', public.hb_acces_est_admin(auth.uid()),
    'responsable', exists (select 1 from public.hb_staff_membres m join public.hb_acces_personnes p on p.id = m.personne_id
                            where p.user_id = auth.uid() and m.role = 'responsable'))
$$;

-- Une personne telle que la montre la page (administrateur seulement : appelée par hb_acces_liste et hb_acces_fiche).
create or replace function public.hb_acces_vue(p_personne uuid) returns jsonb
language sql stable security definer set search_path = public, auth as $$
  select jsonb_build_object(
    'id', a.id, 'nom', a.nom, 'email', a.email, 'qualite', a.qualite, 'user_id', a.user_id, 'relie', a.sub is not null,
    'moi', a.user_id is not null and a.user_id = auth.uid(),
    'administrateur', coalesce(p.role = 'admin', false),
    'cree_le', a.cree_le, 'cree_par', a.cree_par_nom, 'par_acces', a.par_acces,
    'vue_le', greatest(a.vue_le, u.last_sign_in_at),
    'connexion', a.connexion, 'cles', a.cles,
    'applis', coalesce((select jsonb_object_agg(x.appli, jsonb_build_object('ouvert', x.ouvert, 'reglages', x.reglages, 'regle_le', x.regle_le))
                          from public.hb_acces_applis x where x.personne_id = a.id and x.appli <> 'nextar'), '{}'::jsonb)
      -- L'appli Nextar : l'état vrai est le rôle du profil ; coupée, l'ancien rôle est rappelé.
      || jsonb_build_object('nextar', jsonb_build_object('ouvert', p.role is not null, 'reglages', jsonb_build_object(
           'role', coalesce(p.role, (select x.reglages ->> 'role_avant' from public.hb_acces_applis x where x.personne_id = a.id and x.appli = 'nextar')),
           'equipes', (select case when bool_and(public.hb_affectation_equipes(s.data))
                                   then jsonb_agg(distinct e.nom) filter (where e.nom is not null) end
                         from public.hb_assignments s
                         left join lateral jsonb_array_elements_text(public.hb_arr(s.data -> 'equipes')) e(nom) on true
                        where not s.deleted and s.data ->> 'userId' = a.user_id::text)))),
    'staffs', public.hb_acces_staffs_de(a.id))
    from public.hb_acces_personnes a
    left join public.hb_profiles p on p.user_id = a.user_id
    left join auth.users u on u.id = a.user_id
   where a.id = p_personne
$$;

create or replace function public.hb_acces_liste() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.hb_acces_garde();
  perform public.hb_acces_synchroniser();
  return jsonb_build_object(
    'personnes', coalesce((select jsonb_agg(public.hb_acces_vue(a.id) order by coalesce(p.role = 'admin', false) desc, lower(a.nom), a.id)
                             from public.hb_acces_personnes a left join public.hb_profiles p on p.user_id = a.user_id), '[]'::jsonb),
    'staffs', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom, 'equipes', to_jsonb(s.equipes)) order by s.nom) from public.hb_staffs s), '[]'::jsonb),
    'equipes', coalesce((select jsonb_agg(e.nom order by e.nom) from (
        select distinct on (g.cle) btrim(regexp_replace(h.data ->> 'name', '\(?\s*(saison\s*)?(19|20)[0-9]{2}\s*[-/–]\s*((19|20)?[0-9]{2})\s*\)?', ' ', 'gi')) as nom
          from public.hb_groupes_equipes() g join public.hb_groups h on h.id = g.id order by g.cle, h.data ->> 'name' desc) e), '[]'::jsonb),
    'demandes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'nom', d.nom, 'email', d.email, 'role', d.role, 'staff_id', d.staff_id,
                                           'staff', s.nom, 'par', d.demandee_par_nom, 'le', d.demandee_le) order by d.demandee_le)
                            from public.hb_staff_demandes d join public.hb_staffs s on s.id = d.staff_id where d.statut = 'en_attente'), '[]'::jsonb));
end $$;

create or replace function public.hb_acces_fiche(p_personne uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public.hb_acces_garde();
  return public.hb_acces_vue(p_personne);
end $$;

-- Historique : la page Accès (toutes les personnes, ou une seule avec les changements de son compte dans l'appli).
create or replace function public.hb_acces_journal(p_personne uuid default null, p_limite integer default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_user text;
begin
  perform public.hb_acces_garde();
  select user_id::text into v_user from public.hb_acces_personnes where id = p_personne;
  return coalesce((select jsonb_agg(jsonb_build_object('le', j.at, 'qui', j.user_name, 'action', j.action, 'resume', j.summary, 'changements', j.changes) order by j.id desc)
    from (select * from public.hb_audit
           where case when p_personne is null then table_name = 'acces'
                      else (table_name = 'acces' and row_id = p_personne::text) or (table_name = 'profiles' and row_id = v_user) end
           order by id desc limit least(greatest(coalesce(p_limite, 100), 1), 300)) j), '[]'::jsonb);
end $$;

-- ---------- 4. Administrateur : personnes ----------

-- Contrôle d'une création, avant de toucher au serveur des comptes : { existe } (personne déjà connue à cette adresse) ou
-- une erreur claire (nom déjà pris : un compte = un nom).
create or replace function public.hb_acces_verifier(p_email text, p_nom text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_nom text := btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  v_id uuid;
begin
  perform public.hb_acces_garde();
  perform public.hb_acces_synchroniser();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'Adresse e-mail à vérifier' using hint = 'email'; end if;
  if length(v_nom) not between 1 and 40 then raise exception 'Le nom est à compléter' using hint = 'nom'; end if;
  select id into v_id from public.hb_acces_personnes where email = v_email;
  if v_id is not null then return jsonb_build_object('existe', v_id); end if;
  if exists (select 1 from public.hb_acces_personnes where lower(nom) = lower(v_nom)) then
    raise exception 'Ce nom est déjà pris : ajoute une lettre, ou choisis un pseudo' using hint = 'nom_pris';
  end if;
  return jsonb_build_object('nom', v_nom, 'email', v_email);
end $$;

-- Pose la fiche (sans aucun droit). Le compte Nextar est relié ensuite par la fonction (hb_acces_relier).
create or replace function public.hb_acces_creer(p_email text, p_nom text, p_qualite text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := public.hb_acces_verifier(p_email, p_nom); -- administrateur contrôlé ici
  v_id uuid;
begin
  if v ? 'existe' then raise exception 'Cette personne est déjà dans la liste' using hint = 'existe', detail = v ->> 'existe'; end if;
  insert into public.hb_acces_personnes (nom, email, qualite, cree_par, cree_par_nom, par_acces)
  values (v ->> 'nom', v ->> 'email', nullif(left(btrim(coalesce(p_qualite, '')), 60), ''), auth.uid(),
          (select full_name from public.hb_profiles where user_id = auth.uid()), true)
  returning id into v_id;
  perform public.hb_acces_noter_journal(v_id::text, 'création', v ->> 'nom', jsonb_build_object('email', jsonb_build_array(null, v ->> 'email')));
  return v_id;
end $$;

-- Nom affiché (repris par toutes les applis) et ce qu'elle fait. Rend { nom, sub } : la fonction reporte le nom sur le compte.
create or replace function public.hb_acces_renommer(p_personne uuid, p_nom text, p_qualite text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hb_acces_personnes;
  v_nom text := btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  v_qualite text := nullif(left(btrim(coalesce(p_qualite, '')), 60), '');
begin
  perform public.hb_acces_garde();
  select * into a from public.hb_acces_personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  if v_nom is distinct from a.nom then
    if length(v_nom) not between 1 and 40 then raise exception 'Le nom est à compléter' using hint = 'nom'; end if;
    if public.hb_acces_est_admin(a.user_id) then
      raise exception 'Le nom d’un administrateur se change dans le SQL Editor' using hint = 'administrateur';
    end if;
    if exists (select 1 from public.hb_acces_personnes where lower(nom) = lower(v_nom) and id <> a.id) then
      raise exception 'Ce nom est déjà pris : ajoute une lettre, ou choisis un pseudo' using hint = 'nom_pris';
    end if;
    -- Membre de l'appli : son nom y change aussi, avis et mesures compris (015) ; le déclencheur reporte le nom ici.
    if exists (select 1 from public.hb_profiles where user_id = a.user_id) then
      perform public.hb_update_member(p_user => a.user_id, p_full_name => v_nom);
    end if;
  end if;
  update public.hb_acces_personnes set nom = v_nom, qualite = v_qualite where id = a.id;
  if v_nom is distinct from a.nom or v_qualite is distinct from a.qualite then
    perform public.hb_acces_noter_journal(a.id::text, 'modification', v_nom,
      jsonb_strip_nulls(jsonb_build_object(
        'nom', case when v_nom is distinct from a.nom then jsonb_build_array(a.nom, v_nom) end,
        'qualite', case when v_qualite is distinct from a.qualite then jsonb_build_array(a.qualite, v_qualite) end)));
  end if;
  return jsonb_build_object('nom', v_nom, 'sub', a.sub);
end $$;

-- Annuler une création (mauvaise adresse…) : seulement une fiche créée ici, jamais connectée, sans compte dans la base.
create or replace function public.hb_acces_annuler(p_personne uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.hb_acces_personnes;
begin
  perform public.hb_acces_garde();
  select * into a from public.hb_acces_personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  if not a.par_acces or a.vue_le is not null or a.user_id is not null then
    raise exception 'Cette personne s’est déjà connectée, ou est membre de l’appli : coupe plutôt ses applis' using hint = 'deja_connectee';
  end if;
  delete from public.hb_acces_personnes where id = a.id;
  perform public.hb_acces_noter_journal(a.id::text, 'suppression', a.nom, jsonb_build_object('email', jsonb_build_array(a.email, null)));
end $$;

-- ---------- 5. Administrateur : une appli, un interrupteur ----------

-- Ouvre, coupe ou règle une appli. L'appli Nextar : reglages { role: preparateur | observateur, equipes (seulement à
-- l'ouverture d'un nouveau membre) }. Rend la personne à jour. Couper ne supprime rien.
create or replace function public.hb_acces_regler(p_personne uuid, p_appli text, p_ouvert boolean, p_reglages jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hb_acces_personnes;
  x public.hb_acces_applis;
  v_role text;
  v_voulu text;
  v_avant jsonb;
  v_reglages jsonb;
  v_demande uuid;
  v_equipes text[];
  v_rep jsonb;
begin
  perform public.hb_acces_garde();
  if p_appli is null or p_appli not in ('nextar', 'studio', 'mymove', 'training', 'live', 'partenaires') or p_ouvert is null then
    raise exception 'Appli inconnue' using hint = 'reglage';
  end if;
  select * into a from public.hb_acces_personnes where id = p_personne for update;
  if not found then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  -- Ni soi-même, ni un autre administrateur : il garde toujours ses six applis (personne ne s'enferme dehors).
  if public.hb_acces_est_admin(a.user_id) then
    raise exception 'Un administrateur du club garde toutes ses applis' using hint = 'administrateur';
  end if;
  select * into x from public.hb_acces_applis where personne_id = a.id and appli = p_appli;

  if p_appli = 'nextar' then
    select role into v_role from public.hb_profiles where user_id = a.user_id;
    v_voulu := coalesce(p_reglages ->> 'role', v_role, x.reglages ->> 'role_avant', 'observateur');
    -- Jamais administrateur depuis l'appli. « joueur » : seulement retrouvé (l'espace joueur se crée depuis la fiche du jeune).
    if v_voulu not in ('preparateur', 'observateur') and not (v_voulu = 'joueur' and 'joueur' in (coalesce(v_role, ''), coalesce(x.reglages ->> 'role_avant', ''))) then
      raise exception 'Rôle inconnu' using hint = 'reglage';
    end if;
    v_avant := to_jsonb(v_role);
    if p_ouvert and a.user_id is null then
      -- Pas encore de compte dans cette base : même chemin qu'une demande acceptée (087, 089). Il faut son compte Nextar.
      if a.sub is null then raise exception 'Son compte Nextar n’est pas encore relié' using hint = 'pas_relie'; end if;
      if jsonb_typeof(coalesce(p_reglages -> 'equipes', 'null'::jsonb)) = 'array' then
        v_equipes := array(select jsonb_array_elements_text(public.hb_acces_equipes(p_reglages -> 'equipes')));
        if cardinality(v_equipes) = 0 then raise exception 'Choisis au moins une équipe' using hint = 'equipes'; end if;
      end if;
      insert into public.hb_demandes_acces (sub, email, nom, appli) values (a.sub, a.email, a.nom, 'hand')
      on conflict (sub, appli) do update set email = excluded.email, nom = excluded.nom, statut = 'en_attente', mise_a_jour_le = now(),
                                             traitee_le = null, traitee_par = null, user_id = null
      returning id into v_demande;
      -- Tout le club : l'unité racine (comme 089 pour des équipes) ; sans elle, la liste des joueurs resterait vide.
      v_rep := public.hb_accepter_demande(p_id => v_demande, p_role => v_voulu, p_nom => a.nom, p_equipes => v_equipes,
        p_unites => array(select u.id from public.hb_units u where not u.deleted and coalesce(u.data ->> 'parentId', '') = ''
                           order by (coalesce(btrim(u.data ->> 'clubNumber'), '') = ''), u.data ->> 'name', u.id limit 1));
      update public.hb_acces_personnes set user_id = (v_rep ->> 'user_id')::uuid where id = a.id;
    elsif p_ouvert then
      if v_role is null and v_voulu = coalesce(x.reglages ->> 'role_avant', '') then
        update public.hb_profiles set role = v_voulu where user_id = a.user_id; -- retrouvé tel quel (fiche d'un joueur comprise)
      elsif v_voulu is distinct from v_role then
        perform public.hb_set_role(a.user_id, v_voulu);
      end if;
    elsif v_role is not null then
      update public.hb_profiles set role = null where user_id = a.user_id;
    end if;
    v_reglages := jsonb_strip_nulls(jsonb_build_object('role_avant', case when p_ouvert then v_voulu else coalesce(v_role, x.reglages ->> 'role_avant') end));
    -- Droits du direct (061) recalculés : une appli coupée ne reçoit plus rien.
    if to_regprocedure('public.hb_droits_invalider()') is not null then perform public.hb_droits_invalider(); end if;
    perform public.hb_acces_noter_journal(a.id::text, case when p_ouvert then 'nextar : ouvert' else 'nextar : coupé' end, a.nom,
      jsonb_build_object('role', jsonb_build_array(v_avant, case when p_ouvert then v_voulu end)));
  else
    -- Couper garde les réglages d'avant : rouvrir les retrouve.
    v_reglages := public.hb_acces_reglages(p_appli, case when p_reglages is null then x.reglages else coalesce(x.reglages, '{}'::jsonb) || p_reglages end);
    if x.ouvert is not distinct from p_ouvert and x.reglages is not distinct from v_reglages then return public.hb_acces_vue(a.id); end if;
    perform public.hb_acces_noter_journal(a.id::text,
      p_appli || case when x.ouvert is not distinct from p_ouvert then ' : réglé' when p_ouvert then ' : ouvert' else ' : coupé' end, a.nom,
      jsonb_build_object(p_appli, jsonb_build_array(case when x.personne_id is null then null else jsonb_build_object('ouvert', x.ouvert) || x.reglages end,
                                                    jsonb_build_object('ouvert', p_ouvert) || v_reglages)));
  end if;

  insert into public.hb_acces_applis (personne_id, appli, ouvert, reglages, regle_le, regle_par)
  values (a.id, p_appli, p_ouvert, v_reglages, now(), auth.uid())
  on conflict (personne_id, appli) do update
    set ouvert = excluded.ouvert, reglages = excluded.reglages, regle_le = excluded.regle_le, regle_par = excluded.regle_par;
  return public.hb_acces_vue(a.id);
end $$;

-- ---------- 6. Staffs ----------

-- Créer (p_staff null) ou modifier un staff : administrateur.
create or replace function public.hb_staff_poser(p_staff text, p_nom text, p_equipes text[] default '{}') returns text
language plpgsql security definer set search_path = public as $$
declare
  s public.hb_staffs;
  v_nom text := btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  v_eq text[] := array(select jsonb_array_elements_text(public.hb_acces_equipes(to_jsonb(coalesce(p_equipes, '{}')))));
begin
  perform public.hb_acces_garde();
  if length(v_nom) not between 1 and 60 then raise exception 'Le nom du staff est à compléter' using hint = 'nom'; end if;
  if exists (select 1 from public.hb_staffs where lower(nom) = lower(v_nom) and id is distinct from p_staff) then
    raise exception 'Un staff porte déjà ce nom' using hint = 'nom_pris';
  end if;
  if p_staff is null then
    insert into public.hb_staffs (nom, equipes) values (v_nom, v_eq) returning * into s;
    perform public.hb_acces_noter_journal(s.id, 'création', v_nom, jsonb_build_object('equipes', jsonb_build_array(null, to_jsonb(v_eq))));
    return s.id;
  end if;
  select * into s from public.hb_staffs where id = p_staff for update;
  if not found then raise exception 'Staff introuvable' using hint = 'introuvable'; end if;
  update public.hb_staffs set nom = v_nom, equipes = v_eq where id = s.id;
  perform public.hb_acces_noter_journal(s.id, 'modification', v_nom,
    jsonb_build_object('nom', jsonb_build_array(s.nom, v_nom), 'equipes', jsonb_build_array(to_jsonb(s.equipes), to_jsonb(v_eq))));
  return s.id;
end $$;

-- Le compte connecté est-il responsable de ce staff (administrateur compris) ?
create or replace function public.hb_staff_garde(p_staff text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.hb_acces_est_admin(auth.uid()) then
    if not exists (select 1 from public.hb_staffs where id = p_staff) then raise exception 'Staff introuvable' using hint = 'introuvable'; end if;
    return;
  end if;
  if auth.uid() is null or not exists (
    select 1 from public.hb_staff_membres m join public.hb_acces_personnes p on p.id = m.personne_id
     where m.staff_id = p_staff and m.role = 'responsable' and p.user_id = auth.uid()) then
    -- Même réponse que le staff existe ou non : rien n'est dit d'un autre staff.
    raise exception 'Réservé au responsable de ce staff' using errcode = '42501', hint = 'reserve';
  end if;
end $$;

-- Rôle d'une personne dans un staff ; null : retirée. Un responsable qui n'est pas administrateur ne touche ni à un
-- responsable (donc ni à lui-même), ni au rôle de responsable : personne n'augmente ses propres droits.
create or replace function public.hb_staff_role(p_staff text, p_personne uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean := public.hb_acces_est_admin(auth.uid());
  v_avant text;
  v_nom text;
  v_staff text;
begin
  perform public.hb_staff_garde(p_staff);
  if p_role is not null and p_role not in ('responsable', 'sequenceur', 'lecteur') then raise exception 'Rôle inconnu' using hint = 'reglage'; end if;
  select role into v_avant from public.hb_staff_membres where staff_id = p_staff and personne_id = p_personne for update;
  if not v_admin then
    -- Par ce chemin, un responsable ne voit que ses membres : ajouter passe par hb_staff_ajouter.
    if v_avant is null then raise exception 'Cette personne n’est pas dans ton staff' using hint = 'introuvable'; end if;
    if v_avant = 'responsable' or p_role = 'responsable' then
      raise exception 'Un responsable se nomme ou se retire par l’administrateur du club' using errcode = '42501', hint = 'reserve';
    end if;
  end if;
  select nom into v_nom from public.hb_acces_personnes where id = p_personne;
  if v_nom is null then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  if v_avant is not distinct from p_role then return; end if;
  select nom into v_staff from public.hb_staffs where id = p_staff;
  if p_role is null then
    delete from public.hb_staff_membres where staff_id = p_staff and personne_id = p_personne;
  else
    insert into public.hb_staff_membres (staff_id, personne_id, role) values (p_staff, p_personne, p_role)
    on conflict (staff_id, personne_id) do update set role = excluded.role;
  end if;
  perform public.hb_acces_noter_journal(p_personne::text, 'staff', v_nom, jsonb_build_object(v_staff, jsonb_build_array(v_avant, p_role)));
end $$;

-- Ajouter une personne qui existe déjà, par son adresse exacte : { statut: ajoute | deja | inconnu, nom? }. Aucun compte
-- n'est créé et aucune appli n'est ouverte : être dans un staff ne donne pas Studio.
create or replace function public.hb_staff_ajouter(p_staff text, p_email text, p_role text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.hb_acces_personnes;
begin
  perform public.hb_staff_garde(p_staff);
  if p_role is null or p_role not in ('sequenceur', 'lecteur') then
    raise exception 'Un responsable se nomme par l’administrateur du club' using errcode = '42501', hint = 'reserve';
  end if;
  perform public.hb_acces_synchroniser();
  select * into a from public.hb_acces_personnes where email = lower(btrim(coalesce(p_email, '')));
  if not found then return jsonb_build_object('statut', 'inconnu'); end if;
  if exists (select 1 from public.hb_staff_membres where staff_id = p_staff and personne_id = a.id) then
    return jsonb_build_object('statut', 'deja', 'nom', a.nom);
  end if;
  insert into public.hb_staff_membres (staff_id, personne_id, role) values (p_staff, a.id, p_role);
  perform public.hb_acces_noter_journal(a.id::text, 'staff', a.nom,
    jsonb_build_object((select nom from public.hb_staffs where id = p_staff), jsonb_build_array(null, p_role)));
  return jsonb_build_object('statut', 'ajoute', 'nom', a.nom);
end $$;

-- « Demander son compte » : la demande arrive en haut de la page Accès de l'administrateur.
create or replace function public.hb_staff_demander(p_staff text, p_nom text, p_email text, p_role text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_nom text := left(btrim(regexp_replace(coalesce(p_nom, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), 40);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_moi text := (select full_name from public.hb_profiles where user_id = auth.uid());
  v_id uuid;
  v_admin uuid;
begin
  perform public.hb_staff_garde(p_staff);
  if p_role is null or p_role not in ('sequenceur', 'lecteur') then raise exception 'Rôle inconnu' using hint = 'reglage'; end if;
  if v_nom = '' then raise exception 'Le nom est à compléter' using hint = 'nom'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'Adresse e-mail à vérifier' using hint = 'email'; end if;
  if (select count(*) from public.hb_staff_demandes where staff_id = p_staff and statut = 'en_attente') >= 30 then
    raise exception 'Beaucoup de demandes attendent déjà une réponse' using hint = 'trop';
  end if;
  insert into public.hb_staff_demandes (staff_id, nom, email, role, demandee_par, demandee_par_nom) values (p_staff, v_nom, v_email, p_role, auth.uid(), v_moi)
  on conflict (staff_id, email) do update set nom = excluded.nom, role = excluded.role, statut = 'en_attente', demandee_le = now(),
    demandee_par = excluded.demandee_par, demandee_par_nom = excluded.demandee_par_nom, traitee_le = null
  returning id into v_id;
  for v_admin in select user_id from public.hb_profiles where role = 'admin' loop
    perform public.hb_notify(v_admin, 'acces', 'acces', 'Demande de compte',
      coalesce(v_moi, 'Un responsable') || ' demande un compte pour ' || v_nom, 'demandes d’accès', '/acces');
  end loop;
  return v_id;
end $$;

-- L'administrateur a répondu : acceptée (la personne, créée entre-temps, entre dans le staff) ou mise de côté.
create or replace function public.hb_staff_demande_traiter(p_id uuid, p_accepter boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  d public.hb_staff_demandes;
  v_personne uuid;
begin
  perform public.hb_acces_garde();
  select * into d from public.hb_staff_demandes where id = p_id for update;
  if not found or d.statut <> 'en_attente' then raise exception 'Demande introuvable ou déjà traitée' using hint = 'introuvable'; end if;
  if p_accepter then
    select id into v_personne from public.hb_acces_personnes where email = d.email;
    if v_personne is null then raise exception 'Crée d’abord son compte' using hint = 'pas_de_compte'; end if;
    if not exists (select 1 from public.hb_staff_membres where staff_id = d.staff_id and personne_id = v_personne) then
      perform public.hb_staff_role(d.staff_id, v_personne, d.role);
    end if;
  end if;
  update public.hb_staff_demandes set statut = case when p_accepter then 'acceptee' else 'ignoree' end, traitee_le = now() where id = p_id;
end $$;

-- Les staffs du responsable connecté (administrateur : tous), avec leurs membres : nom, rôle, Studio ouvert ou non. Pas
-- d'adresse, pas d'autre appli : il ne voit que ce qui concerne son staff.
create or replace function public.hb_staff_mes() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nom', s.nom, 'equipes', to_jsonb(s.equipes),
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom, 'qualite', p.qualite, 'role', m.role, 'moi', coalesce(p.user_id = auth.uid(), false),
                        'studio', case when public.hb_acces_est_admin(p.user_id) then 'ouvert'
                                       when x.ouvert is null then 'jamais' when x.ouvert then 'ouvert' else 'coupe' end)
                      order by case m.role when 'responsable' then 0 when 'sequenceur' then 1 else 2 end, lower(p.nom)), '[]'::jsonb)
                  from public.hb_staff_membres m join public.hb_acces_personnes p on p.id = m.personne_id
                  left join public.hb_acces_applis x on x.personne_id = p.id and x.appli = 'studio'
                 where m.staff_id = s.id),
    'demandes', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nom', d.nom, 'role', d.role, 'le', d.demandee_le) order by d.demandee_le), '[]'::jsonb)
                   from public.hb_staff_demandes d where d.staff_id = s.id and d.statut = 'en_attente')) order by s.nom), '[]'::jsonb)
    from public.hb_staffs s
   where public.hb_acces_est_admin(auth.uid())
      or exists (select 1 from public.hb_staff_membres m join public.hb_acces_personnes p on p.id = m.personne_id
                  where m.staff_id = s.id and m.role = 'responsable' and p.user_id = auth.uid())
$$;

-- ---------- 7. Appareils connectés à cette base ----------

create or replace function public.hb_acces_appareils(p_personne uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare v_user uuid;
begin
  perform public.hb_acces_garde();
  select user_id into v_user from public.hb_acces_personnes where id = p_personne;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'agent', left(s.user_agent, 300),
                                    -- refreshed_at : heure UTC sans fuseau (service des comptes).
                                    'vu_le', coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at), 'ici', s.id::text = coalesce(auth.jwt() ->> 'session_id', ''))
                              order by coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at) desc)
                     from auth.sessions s where s.user_id = v_user and (s.not_after is null or s.not_after > now())), '[]'::jsonb);
end $$;

-- Déconnecte un appareil (p_session) ou tous. L'appareil d'où l'on agit n'est jamais déconnecté ; un AUTRE administrateur non plus.
create or replace function public.hb_acces_deconnecter(p_personne uuid, p_session uuid default null) returns integer
language plpgsql security definer set search_path = public, auth as $$
declare
  a public.hb_acces_personnes;
  n integer;
begin
  perform public.hb_acces_garde();
  select * into a from public.hb_acces_personnes where id = p_personne;
  if not found then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  if a.user_id is distinct from auth.uid() and public.hb_acces_est_admin(a.user_id) then
    raise exception 'Un autre administrateur gère lui-même ses appareils' using hint = 'administrateur';
  end if;
  delete from auth.sessions s
   where s.user_id = a.user_id and (p_session is null or s.id = p_session)
     and s.id::text is distinct from (auth.jwt() ->> 'session_id');
  get diagnostics n = row_count;
  -- Noté même si l'appareil n'est connecté qu'au compte Nextar : la fonction « acces » le déconnecte là-bas juste après.
  perform public.hb_acces_noter_journal(a.id::text, case when p_session is null then 'appareils déconnectés' else 'appareil déconnecté' end, a.nom, null);
  return n;
end $$;

-- « Rétablir l'accès » (téléphone ou clé perdus) : tous ses appareils déconnectés de cette base ; la fonction « acces » retire
-- ensuite ses clés d'accès et ses appareils sur le compte Nextar. Applis, staffs et travail ne changent pas. Jamais sur un
-- administrateur (lui-même compris) : personne ne s'enferme dehors.
create or replace function public.hb_acces_retablir(p_personne uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
declare a public.hb_acces_personnes;
begin
  perform public.hb_acces_garde();
  select * into a from public.hb_acces_personnes where id = p_personne;
  if not found then raise exception 'Personne introuvable' using hint = 'introuvable'; end if;
  if public.hb_acces_est_admin(a.user_id) then
    raise exception 'L’accès d’un administrateur se rétablit depuis le serveur' using hint = 'administrateur';
  end if;
  delete from auth.sessions where user_id = a.user_id;
  update public.hb_acces_personnes set cles = case when cles is null then null else 0 end where id = a.id;
  perform public.hb_acces_noter_journal(a.id::text, 'accès rétabli', a.nom, null);
end $$;

-- ---------- 8. Clé de service : la fonction « acces » ----------

-- Relie une personne à son compte Nextar. Un compte déjà relié à quelqu'un d'autre : refusé.
create or replace function public.hb_acces_relier(p_personne uuid, p_sub uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.hb_acces_personnes where sub = p_sub and id <> p_personne) then
    raise exception 'Ce compte Nextar est déjà celui de quelqu’un d’autre' using hint = 'sub_pris';
  end if;
  update public.hb_acces_personnes set sub = p_sub where id = p_personne and (sub is null or sub = p_sub);
  if not found then raise exception 'Cette personne a déjà un autre compte Nextar' using hint = 'sub_autre'; end if;
end $$;

-- Ce que la fonction doit savoir pour agir sur le compte d'une personne : { sub, nom, email, administrateur, user_id }.
create or replace function public.hb_acces_cible(p_personne uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('sub', a.sub, 'nom', a.nom, 'email', a.email, 'administrateur', public.hb_acces_est_admin(a.user_id), 'user_id', a.user_id)
    from public.hb_acces_personnes a where a.id = p_personne
$$;

create or replace function public.hb_acces_noter_vue(p_personne uuid, p_vue timestamptz, p_connexion text, p_cles integer) returns void
language sql security definer set search_path = public as $$
  update public.hb_acces_personnes
     set vue_le = greatest(vue_le, p_vue), connexion = coalesce(case when p_connexion in ('google', 'code') then p_connexion end, connexion), cles = coalesce(p_cles, cles)
   where id = p_personne
$$;

-- LE CONTRAT : droits d'une personne dans une appli. Appli jamais réglée (ou personne inconnue) : { regle: false } → l'appli
-- garde son comportement d'avant. Sinon { regle: true, acces, … } (voir docs/acces-suite.md).
create or replace function public.hb_acces_droits_de(p_personne uuid, p_appli text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('personne', a.id, 'nom', a.nom, 'administrateur', d.admin, 'staffs', public.hb_acces_staffs_de(a.id),
      'cle', jsonb_build_object('exigee', d.admin or exists (select 1 from public.hb_staff_membres where personne_id = a.id and role = 'responsable'),
                                'enregistrees', a.cles))
    || case
      -- Un administrateur du club a toujours tout.
      when d.admin then jsonb_build_object('regle', true, 'acces', true) || case p_appli
          when 'studio' then '{"niveau":"modifier","calque":true,"equipes":null}'::jsonb
          when 'mymove' then '{"role":"staff","equipes":null}'::jsonb
          when 'nextar' then '{"role":"admin"}'::jsonb
          when 'training' then '{"equipes":null}'::jsonb else '{}'::jsonb end
      when p_appli = 'nextar' then jsonb_build_object('regle', true, 'acces', pr.role is not null, 'role', pr.role)
      when x.personne_id is null then jsonb_build_object('regle', false)
      when x.ouvert then jsonb_build_object('regle', true, 'acces', true) || x.reglages
      else jsonb_build_object('regle', true, 'acces', false) end
    from public.hb_acces_personnes a
    left join public.hb_profiles pr on pr.user_id = a.user_id
    left join public.hb_acces_applis x on x.personne_id = a.id and x.appli = p_appli
    cross join lateral (select public.hb_acces_est_admin(a.user_id) as admin) d
   where a.id = p_personne
$$;

-- Droits d'un compte Nextar (jeton déjà vérifié par la fonction). p_preuve : la boîte mail a été prouvée (088).
create or replace function public.hb_acces_droits(p_sub uuid, p_email text, p_preuve boolean, p_appli text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.hb_acces_personnes;
  v jsonb;
begin
  if p_appli is null or p_appli not in ('nextar', 'studio', 'mymove', 'training', 'live', 'partenaires') then raise exception 'appli'; end if;
  select * into a from public.hb_acces_personnes where sub = p_sub;
  if not found then
    perform public.hb_acces_synchroniser();
    select * into a from public.hb_acces_personnes where sub = p_sub;
  end if;
  if a.id is null then
    -- Pas encore reliée : par son adresse, et seulement si la connexion en cours a prouvé la boîte mail.
    select * into a from public.hb_acces_personnes where email = lower(btrim(coalesce(p_email, ''))) and sub is null;
    if a.id is null then return jsonb_build_object('regle', false); end if;
    if not coalesce(p_preuve, false) then
      v := public.hb_acces_droits_de(a.id, p_appli);
      -- Une coupure vaut aussi sans preuve ; une ouverture, non.
      if (v ->> 'regle')::boolean then return jsonb_build_object('regle', true, 'acces', false, 'raison', 'preuve_requise'); end if;
      return jsonb_build_object('regle', false);
    end if;
    update public.hb_acces_personnes set sub = p_sub where id = a.id;
  end if;
  update public.hb_acces_personnes set vue_le = now() where id = a.id and (vue_le is null or vue_le < now() - interval '5 minutes');
  return public.hb_acces_droits_de(a.id, p_appli);
end $$;

-- Registre d'une appli, pour son serveur : toutes les personnes RÉGLÉES pour elle et reliées à un compte (ouvertes et coupées).
create or replace function public.hb_acces_registre(p_appli text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_appli is null or p_appli not in ('nextar', 'studio', 'mymove', 'training', 'live', 'partenaires') then raise exception 'appli'; end if;
  perform public.hb_acces_synchroniser();
  return jsonb_build_object('appli', p_appli, 'le', now(),
    'personnes', coalesce((select jsonb_agg(d.v || jsonb_build_object('sub', a.sub) order by a.nom)
                             from public.hb_acces_personnes a cross join lateral (select public.hb_acces_droits_de(a.id, p_appli) as v) d
                            where a.sub is not null and (d.v ->> 'regle')::boolean), '[]'::jsonb));
end $$;

-- ---------- 9. Droits des fonctions ----------
-- Un prochain script qui reprend la liste des fonctions de l'appli (boucle « v_app » de 046) doit garder celles de v_app ici.
do $$
declare
  f record;
  v_app text[] := array['hb_acces_moi', 'hb_acces_liste', 'hb_acces_fiche', 'hb_acces_journal', 'hb_acces_verifier', 'hb_acces_creer', 'hb_acces_renommer',
                        'hb_acces_annuler', 'hb_acces_regler', 'hb_staff_poser', 'hb_staff_role', 'hb_staff_ajouter', 'hb_staff_demander',
                        'hb_staff_demande_traiter', 'hb_staff_mes', 'hb_acces_appareils', 'hb_acces_deconnecter', 'hb_acces_retablir'];
  v_service text[] := array['hb_acces_relier', 'hb_acces_cible', 'hb_acces_noter_vue', 'hb_acces_droits', 'hb_acces_registre'];
  -- Outils internes : personne, sauf le serveur. (Liste écrite en entier : hb_staff_reads_player, 052, n'est pas d'ici.)
  v_internes text[] := array['hb_acces_est_admin', 'hb_acces_garde', 'hb_acces_noter_journal', 'hb_acces_synchroniser', 'hb_acces_suivre_profil',
                             'hb_dernier_admin', 'hb_acces_equipes', 'hb_acces_reglages', 'hb_acces_staffs_de', 'hb_acces_vue', 'hb_staff_garde',
                             'hb_acces_droits_de'];
begin
  for f in
    select p.oid::regprocedure as sig, p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = any (v_app || v_service || v_internes)
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname = any (v_app) then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.proname = any (v_service) then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------- Vérification (attendu : 5, 18, 5, 0, puis le nombre d'applis déjà réglées : 0 à la première pose) ----------
select (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
          and relname in ('hb_acces_personnes', 'hb_acces_applis', 'hb_staffs', 'hb_staff_membres', 'hb_staff_demandes')) as tables_fermees_5,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as fonctions_appli_18,
       count(*) filter (where has_function_privilege('service_role', p.oid, 'execute')) as fonctions_service_5,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as anonyme_0,
       (select count(*) from public.hb_acces_applis) as applis_deja_reglees
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname <> 'hb_staff_reads_player'
   and (p.proname like 'hb\_acces\_%' or p.proname like 'hb\_staff\_%' or p.proname = 'hb_dernier_admin');

-- ---------- RETOUR ARRIÈRE (à décommenter) ----------
-- L'appli Nextar coupée depuis la page (rôle retiré) RESTE coupée : à rouvrir dans Réglages → Utilisateurs. Pour voir qui :
--   select a.nom, x.reglages ->> 'role_avant' as role_avant from public.hb_acces_applis x
--     join public.hb_acces_personnes a on a.id = x.personne_id where x.appli = 'nextar' and not x.ouvert;
-- ATTENTION : sans ce script, les autres applis reviennent à leur comportement d'avant, y compris pour quelqu'un de coupé ici.
-- drop trigger if exists hb_acces_suivre_profil on public.hb_profiles;
-- drop trigger if exists hb_dernier_admin on public.hb_profiles;
-- do $$
-- declare f record;
-- begin
--   for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace
--     and p.proname <> 'hb_staff_reads_player' -- 052 : pas d'ici
--     and (p.proname like 'hb\_acces\_%' or p.proname like 'hb\_staff\_%' or p.proname = 'hb_dernier_admin')
--   loop execute format('drop function if exists %s', f.sig); end loop;
-- end $$;
-- drop table if exists public.hb_staff_demandes, public.hb_staff_membres, public.hb_staffs, public.hb_acces_applis, public.hb_acces_personnes;
-- notify pgrst, 'reload schema';
